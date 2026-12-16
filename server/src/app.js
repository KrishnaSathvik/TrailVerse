const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const compression = require('compression');
const swaggerJsdoc = require('swagger-jsdoc');
const swaggerUi = require('swagger-ui-express');
const http = require('http');
const socketIo = require('socket.io');
const { getUploadsDir } = require('./utils/uploads');
const { SUPPORT_EMAIL } = require('./config/publicEmails');

const app = express();

// Swagger configuration
const swaggerOptions = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'TrailVerse API',
      version: '1.0.0',
      description: 'API for TrailVerse - AI-Powered National Parks Trip Planner',
      contact: {
        name: 'TrailVerse Team',
        email: SUPPORT_EMAIL
      }
    },
    servers: [
      {
        url: process.env.NODE_ENV === 'production' 
          ? 'https://www.nationalparksexplorerusa.com/api'
          : 'http://localhost:5001/api',
        description: process.env.NODE_ENV === 'production' ? 'Production server' : 'Development server'
      }
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT'
        }
      },
      schemas: {
        Error: {
          type: 'object',
          properties: {
            success: {
              type: 'boolean',
              example: false
            },
            error: {
              type: 'string',
              example: 'Error message'
            }
          }
        },
        Success: {
          type: 'object',
          properties: {
            success: {
              type: 'boolean',
              example: true
            },
            data: {
              type: 'object'
            }
          }
        }
      }
    },
    security: [
      {
        bearerAuth: []
      }
    ]
  },
  apis: ['./src/routes/*.js', './src/controllers/*.js'] // Paths to files containing OpenAPI definitions
};

const swaggerSpec = swaggerJsdoc(swaggerOptions);

// Security middleware with custom configuration for image serving
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }, // Allow cross-origin images
  contentSecurityPolicy: {
    directives: {
      ...helmet.contentSecurityPolicy.getDefaultDirectives(),
      "img-src": ["'self'", "data:", "https:", "http:"], // Allow images from any origin
    },
  },
}));

// CORS
const staticAllowedOrigins = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'https://www.nationalparksexplorerusa.com',
  'https://nationalparksexplorerusa.com',
  process.env.CLIENT_URL
].filter(Boolean);

const isAllowedOrigin = (origin) => {
  if (!origin) return true;
  if (staticAllowedOrigins.includes(origin)) return true;

  try {
    const { hostname, protocol } = new URL(origin);
    const isSecure = protocol === 'https:';
    const isVercelPreview =
      hostname.endsWith('.vercel.app') &&
      (
        hostname.includes('trail-verse') ||
        hostname.includes('shadowdevils-projects')
      );

    return isSecure && isVercelPreview;
  } catch {
    return false;
  }
};

app.use(cors({
  origin: function (origin, callback) {
    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin) return callback(null, true);

    if (isAllowedOrigin(origin)) {
      callback(null, true);
    } else {
      callback(new Error(`Not allowed by CORS: ${origin}`));
    }
  },
  credentials: true
}));

// Beehiiv webhooks need the raw body for Svix signature verification.
app.use('/api/webhooks/beehiiv', express.raw({ type: 'application/json' }), require('./routes/beehiivWebhooks'));
// Context.dev monitor webhooks — raw body for X-Context-Signature verification.
app.use('/api/webhooks/context-dev', express.raw({ type: 'application/json', limit: '1mb' }), require('./routes/contextDevWebhooks'));

// Body parser with increased limits for blog content (MUST come before compression)
app.use(express.json({ limit: '10mb' })); // Increased from default 100kb to 10mb
app.use(express.urlencoded({ extended: true, limit: '10mb' })); // Increased from default 100kb to 10mb

// Compression middleware (MUST come after body parser)
app.use(compression({
  filter: (req, res) => {
    if (req.headers['x-no-compression']) {
      return false;
    }
    if (/\/ai\/chat(-anonymous)?-stream$/.test(req.path || '')) {
      return false;
    }
    return compression.filter(req, res);
  },
  level: 6, // Compression level (0-9)
  threshold: 1024, // Only compress responses > 1kb
}));

// Serve uploaded files from a configurable root so production can use a persistent disk.
// Filenames are content-addressed (timestamp-random), so they are safe to cache forever.
// Without this, express.static defaults to max-age=0 and every blog/image hit is origin egress.
app.use('/uploads', express.static(getUploadsDir(), require('./config/uploadCache')));

// Logging
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

// MCP bypass — lets the trusted ChatGPT MCP server skip anonymous rate limits
const mcpBypass = require('./middleware/mcpBypass');
app.use(mcpBypass);
// Correlation id + verified request source (after mcpBypass, which sets isTrustedMcp).
app.use(require('./utils/requestContext').requestContext);

// Rate limiting - Tiered model for public/authenticated access
const windowMs = parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000; // 15 minutes
const jwt = require('jsonwebtoken');

// Resolve auth context once per request for rate limiting (valid or decodable JWT)
const getAuthContext = (req) => {
  if (req._authContext) return req._authContext;

  const fallback = { userId: null, tokenState: 'none' };

  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer')) {
      req._authContext = fallback;
      return fallback;
    }

    const token = authHeader.split(' ')[1];
    if (!token) {
      req._authContext = fallback;
      return fallback;
    }

    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      req._authContext = { userId: decoded.id || null, tokenState: 'valid' };
      return req._authContext;
    } catch (verifyError) {
      const decoded = jwt.decode(token);
      const userId = decoded?.id || null;
      req.authTokenInvalid = true;
      req.authTokenExpired = verifyError.name === 'TokenExpiredError';

      req._authContext = userId
        ? { userId, tokenState: 'invalid' }
        : fallback;
      return req._authContext;
    }
  } catch {
    req._authContext = fallback;
    return fallback;
  }
};

// TEMPORARY proxy-chain survey (remove once the trust proxy hop count is set).
// Logs only the shape of the forwarding chain for the first few production
// requests: entry counts and address classes, never an address.
const net = require('net');
let proxyShapeSamples = 0;
const addressClass = (value) => {
  const ip = String(value || '').replace(/^::ffff:/, '');
  if (!net.isIP(ip)) return 'invalid';
  if (/^(127\.|::1$)/.test(ip)) return 'loopback';
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|f[cd][0-9a-f]{2}:|fe80:)/i.test(ip)) return 'private';
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip)) return 'cgnat';
  return 'public';
};
app.use('/api/', (req, res, next) => {
  if (process.env.NODE_ENV === 'production' && proxyShapeSamples < 10) {
    proxyShapeSamples += 1;
    const chain = String(req.headers['x-forwarded-for'] || '').split(',').map(part => part.trim()).filter(Boolean);
    const cfClient = req.headers['cf-connecting-ip'];
    console.log('[proxy-shape]', JSON.stringify({
      forwardedEntries: chain.length,
      forwardedClasses: chain.map(addressClass),
      socketClass: addressClass(req.socket.remoteAddress),
      cfConnectingIpIndex: cfClient ? chain.indexOf(String(cfClient).trim()) : null,
      trueClientIpPresent: Boolean(req.headers['true-client-ip']),
      xRealIpPresent: Boolean(req.headers['x-real-ip']),
    }));
  }
  next();
});

// Tiered API rate limiting: 200 req/15min for authenticated, 60 req/15min for anonymous
const tieredLimiter = rateLimit({
  windowMs,
  max: (req) => {
    const { userId } = getAuthContext(req);
    return userId
      ? (parseInt(process.env.RATE_LIMIT_AUTH_USER_MAX) || 200)
      : (parseInt(process.env.RATE_LIMIT_ANON_MAX) || 60);
  },
  keyGenerator: (req) => {
    const { userId } = getAuthContext(req);
    return userId ? String(userId) : req.ip;
  },
  message: 'Too many requests, please try again later. Sign in for higher rate limits.',
  standardHeaders: true,
  legacyHeaders: false,
  // Skip rate limiting for trusted MCP server and localhost in development
  skip: (req) => {
    if (req.skipAnonymousRateLimit) return true;
    return process.env.NODE_ENV === 'development' &&
           (req.ip === '127.0.0.1' || req.ip === '::1' || req.ip === '::ffff:127.0.0.1');
  }
});

// Stricter rate limiting for auth endpoints (prevent brute force attacks)
const authLimiter = rateLimit({
  windowMs,
  max: parseInt(process.env.RATE_LIMIT_AUTH_MAX) || 50, // 50 auth requests per 15 minutes
  message: 'Too many authentication attempts from this IP, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => {
    return process.env.NODE_ENV === 'development' && 
           (req.ip === '127.0.0.1' || req.ip === '::1' || req.ip === '::ffff:127.0.0.1');
  }
});

const { loadSiteSettings, enforceMaintenanceMode, requireFeature } = require('./middleware/siteSettings');

// Apply tiered rate limiting to all API routes
app.use('/api/', tieredLimiter);

// Site settings + maintenance gate for all API routes
app.use('/api', loadSiteSettings);
app.use('/api', enforceMaintenanceMode);

// Routes
app.use('/api/settings', require('./routes/settings'));
app.use('/api/auth', authLimiter, require('./routes/auth'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/parks', require('./routes/enhancedParks')); // Enhanced parks routes first
app.use('/api/parks', require('./routes/parks'));
app.use('/api/discover', require('./routes/discover'));
app.use('/api/activities', require('./routes/activities')); // Activities/Trails routes
app.use('/api/users', require('./routes/users'));
app.use('/api/user', require('./routes/userRoutes'));
app.use('/api/users/preferences', require('./routes/userPreferences'));
app.use('/api/blogs', requireFeature('enableBlog'), require('./routes/blogs'));
app.use('/api/mcp', require('./routes/mcpTrust')); // key-match check for the MCP server; returns no secret
app.use('/api/ai/simple-chat', require('./routes/simpleCanary'));
app.use('/api/ai', requireFeature('enableAI'), require('./routes/ai'));
app.use('/api/ai/feedback', require('./routes/feedback'));
app.use('/api/feed', require('./routes/dailyFeed'));
app.use('/api/events', requireFeature('enableEvents'), require('./routes/events'));
app.use('/api/trips', require('./routes/trips'));
app.use('/api/favorites', require('./routes/favorites'));
app.use('/api/testimonials', require('./routes/testimonials'));
app.use('/api/where-next', require('./routes/whereNext'));
app.use('/api/email', require('./routes/emailRoutes'));
app.use('/api/conversations', require('./routes/conversations'));
app.use('/api/images', require('./routes/images'));
app.use('/api', require('./routes/comments'));
app.use('/api/reviews', requireFeature('enableReviews'), require('./routes/reviews'));
app.use('/api/gmaps', require('./routes/gmaps')); // Google Maps proxy
app.use('/api/feature-announcement', require('./routes/featureAnnouncement')); // Feature announcement emails
app.use('/api/subscribers', require('./routes/subscribers')); // Newsletter subscribers

// Swagger Documentation
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
  customCss: '.swagger-ui .topbar { display: none }',
  customSiteTitle: 'TrailVerse API Documentation'
}));

// SEO Routes
app.use('/', require('./routes/sitemap'));

// Meta tags API route (for client-side fetching)
app.use('/api/meta-tags', require('./routes/metaTags'));

// Prerender route for social media crawlers (must be before static file serving)
// Note: This only works if server serves the React app. If using Vercel/Netlify, use their prerender features instead
app.use('/', require('./routes/prerender'));

// Health check routes
app.use('/health', require('./routes/health'));

// Error handler
app.use(require('./middleware/errorHandler'));

// Create HTTP server
const server = http.createServer(app);

// Setup WebSocket with proper CORS for production
const io = socketIo(server, {
  cors: {
    origin: function (origin, callback) {
      // Allow requests with no origin (like mobile apps or postman)
      if (!origin) return callback(null, true);
      
      if (isAllowedOrigin(origin)) {
        callback(null, true);
      } else {
        console.log('[WebSocket] Rejected connection from origin:', origin);
        callback(new Error('Not allowed by CORS'));
      }
    },
    methods: ["GET", "POST"],
    credentials: true
  },
  // Allow both WebSocket and polling transports
  transports: ['websocket', 'polling'],
  // Increase ping timeout for production reliability
  pingTimeout: 60000,
  pingInterval: 25000
});

// Initialize WebSocket service
const WebSocketService = require('./services/websocketService');
const wsService = new WebSocketService(io);

// Initialize WebSocket utility
const { initializeWebSocketService } = require('./utils/websocket');
initializeWebSocketService(wsService);

// Make WebSocket service available globally
app.set('wsService', wsService);

module.exports = { app, server, wsService };
