import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{
      userAgent: '*',
      allow: '/',
      disallow: [
        '/api/',
        // Block JSON data routes only — allow /_next/static/ so Googlebot can render pages
        // and read X-Robots-Tag: noindex on chunk URLs (robots.txt block prevents that).
        '/_next/data/',
        '/login',
        '/signup',
        '/forgot-password',
        '/reset-password',
        '/profile',
        '/home',
        '/dashboard',
        '/settings',
        '/admin',
        '/unsubscribe',
        '/chat-history',
        '/offline',
        '/verify-email',
        // Guest chats are private (never opted in to sharing), so crawlers stay
        // out entirely; the page also sends noindex for any URL Google already
        // knows. /plan-ai/shared/ is deliberately NOT blocked: those pages are
        // public by link at the owner's choice, and a robots.txt block would
        // stop Google from reading their noindex (metadata + X-Robots-Tag in
        // next.config.mjs), letting posted links be indexed as bare URLs.
        '/plan-ai/guest/',
      ],
    }, {
      // Supplement the targeted Vercel Firewall block for excessive crawling.
      userAgent: 'meta-externalagent',
      disallow: '/',
    }],
    sitemap: 'https://www.nationalparksexplorerusa.com/sitemap.xml',
  };
}
