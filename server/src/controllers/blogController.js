const BlogPost = require('../models/BlogPost');
const User = require('../models/User');
const emailService = require('../services/resendEmailService');
const subscriberService = require('../services/subscriberService');
const { getScheduledPostsInfo } = require('../services/schedulerService');
const { clearCache } = require('../middleware/cache');
const {
  normalizeBlogCategory,
  blogCategoryLabel,
  categoryValuesForSlug,
} = require('../utils/blogCategories');

// @desc    Get all blog posts with pagination
// @route   GET /api/blogs
// @access  Public
exports.getAllPosts = async (req, res, next) => {
  try {
    const {
      page = 1,
      limit = 12,
      category,
      tag,
      search,
      status = 'published',
      featured,
      sortBy = 'publishedAt'
    } = req.query;

    const skip = (page - 1) * limit;

    // Build query
    const query = { status };

    if (category) {
      const values = categoryValuesForSlug(category);
      query.category = values.length === 1 ? values[0] : { $in: values };
    }

    if (tag) {
      query.tags = { $regex: new RegExp(`^${tag}$`, 'i') };
    }

    if (search) {
      query.$text = { $search: search };
    }

    if (featured) {
      query.featured = featured === 'true';
    }

    // Build sort object — text search prefers relevance, else publishedAt/views
    let sort = {};
    let select = '-content'; // Exclude heavy content field
    if (search) {
      select = { content: 0, score: { $meta: 'textScore' } };
      sort = { score: { $meta: 'textScore' }, publishedAt: -1 };
    } else if (sortBy === 'views') {
      sort = { views: -1 };
    } else {
      sort = { publishedAt: -1 };
    }

    // Execute query with pagination
    const [posts, total] = await Promise.all([
      BlogPost.find(query)
        .select(select)
        .sort(sort)
        .limit(parseInt(limit))
        .skip(skip)
        .lean(), // Convert to plain JS objects (faster)
      BlogPost.countDocuments(query)
    ]);

    res.status(200).json({
      success: true,
      count: posts.length,
      total,
      page: parseInt(page),
      pages: Math.ceil(total / limit),
      data: posts
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single blog post by slug
// @route   GET /api/blogs/:slug
// @access  Public
exports.getPostBySlug = async (req, res, next) => {
  try {
    const post = await BlogPost.findOne({ slug: req.params.slug });

    if (!post) {
      return res.status(404).json({
        success: false,
        error: 'Blog post not found'
      });
    }

    res.status(200).json({
      success: true,
      data: post
    });
  } catch (error) {
    next(error);
  }
}

// @desc    Map legacy blog slugs to current slug (for 301 redirects)
// @route   GET /api/blogs/slug-redirects
// @access  Public
exports.getSlugRedirects = async (req, res, next) => {
  try {
    const posts = await BlogPost.find(
      { previousSlugs: { $exists: true, $ne: [] } },
      { slug: 1, previousSlugs: 1 }
    ).lean();

    const redirects = {};
    for (const post of posts) {
      for (const legacySlug of post.previousSlugs || []) {
        if (legacySlug && legacySlug !== post.slug) {
          redirects[legacySlug] = post.slug;
        }
      }
    }

    res.status(200).json({ success: true, data: redirects });
  } catch (error) {
    next(error);
  }
};

// @desc    Track a blog post view
// @route   POST /api/blogs/:slug/view
// @access  Public
exports.trackView = async (req, res, next) => {
  try {
    const post = await BlogPost.findOneAndUpdate(
      { slug: req.params.slug },
      { $inc: { views: 1 } },
      // Views are operational: never advance updatedAt (or contentUpdatedAt).
      { returnDocument: 'after', select: 'views slug', timestamps: false }
    );

    if (!post) {
      return res.status(404).json({ success: false, error: 'Blog post not found' });
    }

    res.status(200).json({ success: true, data: { views: post.views } });
  } catch (error) {
    next(error);
  }
}

// @desc    Get single blog post by ID (for admin editing)
// @route   GET /api/blogs/id/:id
// @access  Private/Admin
exports.getPostById = async (req, res, next) => {
  try {
    const post = await BlogPost.findById(req.params.id);
    
    if (!post) {
      return res.status(404).json({
        success: false,
        error: 'Blog post not found'
      });
    }
    
    res.status(200).json({
      success: true,
      data: post
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create blog post
// @route   POST /api/blogs
// @access  Private/Admin
exports.createPost = async (req, res, next) => {
  try {
    const {
      title,
      slug,
      excerpt,
      metaDescription,
      seoNoindex,
      content,
      featuredImage,
      author,
      category,
      tags,
      status,
      featured,
      scheduledAt,
      seoSchema,
      readTime
    } = req.body;
    
    console.log('📝 Creating blog post with data:', {
      title,
      excerpt,
      content: content ? `${content.substring(0, 100)}...` : 'No content',
      contentLength: content ? content.length : 0,
      featuredImage,
      author,
      category,
      tags,
      status,
      featured,
      scheduledAt
    });
    
    // Log request size
    const requestSize = JSON.stringify(req.body).length;
    console.log(`📊 Request size: ${requestSize} bytes (${(requestSize / 1024).toFixed(2)} KB)`);
    
    // Handle scheduling logic
    let finalStatus = status;
    let finalScheduledAt = null;
    let finalPublishedAt = null;

    if (scheduledAt && new Date(scheduledAt) > new Date()) {
      // If scheduled for future, set status to scheduled
      finalStatus = 'scheduled';
      finalScheduledAt = new Date(scheduledAt);
    } else if (status === 'published') {
      // If publishing now, set publishedAt
      finalPublishedAt = new Date();
    }

    const post = await BlogPost.create({
      title,
      slug: typeof slug === 'string' ? slug.trim().toLowerCase() : undefined,
      excerpt,
      metaDescription: metaDescription || null,
      seoNoindex: Boolean(seoNoindex),
      content,
      featuredImage,
      author,
      category,
      tags,
      status: finalStatus,
      featured,
      scheduledAt: finalScheduledAt,
      publishedAt: finalPublishedAt,
      seoSchema,
      readTime
    });
    
    console.log('✅ Blog post created successfully:', post._id);
    
    // Clear server cache for blog posts
    clearCache('blogs');
    
    // Send email notifications if published (only once per post)
    if (status === 'published' && !post.notificationSentAt) {
      sendBlogNotifications(post).catch(err =>
        console.error('Failed to send blog notifications:', err)
      );
    }

    res.status(201).json({
      success: true,
      data: post
    });
  } catch (error) {
    console.error('❌ Error creating blog post:', error);
    next(error);
  }
};

// @desc    Update blog post
// @route   PUT /api/blogs/:id
// @access  Private/Admin
exports.updatePost = async (req, res, next) => {
  try {
    const post = await BlogPost.findById(req.params.id);
    
    if (!post) {
      return res.status(404).json({
        success: false,
        error: 'Blog post not found'
      });
    }
    
    console.log('📝 Updating blog post with data:', {
      postId: req.params.id,
      requestBody: req.body,
      featured: req.body.featured
    });

    // Older posts went out before the notification date was kept, so its absence does not make a post new
    const neverPublished = !post.publishedAt;
    const previousSlug = post.slug;
    const nextSlug = typeof req.body.slug === 'string' ? req.body.slug.trim().toLowerCase() : null;

    if (nextSlug && nextSlug !== previousSlug) {
      const history = new Set(post.previousSlugs || []);
      history.add(previousSlug);
      post.previousSlugs = Array.from(history);
      post.slug = nextSlug;
    }

    // Handle scheduling logic for updates
    const { scheduledAt, status } = req.body;

    // Always apply field updates from req.body first.
    // Lifecycle timestamps (publishedAt, contentUpdatedAt, …) are server-owned and
    // never client-settable: publishedAt is set once, on first publication.
    const SERVER_OWNED_KEYS = new Set([
      'scheduledAt', 'status', 'slug', 'publishedAt',
      '_id', '__v', 'createdAt', 'updatedAt', 'contentUpdatedAt', 'lastPublicEditorialHash'
    ]);
    Object.keys(req.body).forEach(key => {
      if (SERVER_OWNED_KEYS.has(key)) {
        return;
      }
      post[key] = req.body[key];
    });

    // Then handle status/scheduling logic. A request without `status` and
    // `scheduledAt` (e.g. an autosave) leaves the lifecycle untouched.
    // publishedAt is the date of FIRST publication: scheduling, unpublishing and
    // re-publishing all keep an existing value (public queries filter on status).
    if (scheduledAt && new Date(scheduledAt) > new Date()) {
      post.status = 'scheduled';
      post.scheduledAt = new Date(scheduledAt);
    } else if (status === 'published' && post.status !== 'published') {
      post.status = 'published';
      post.publishedAt = post.publishedAt || new Date();
      post.scheduledAt = null;
    } else if (status) {
      post.status = status;
      if (status !== 'scheduled') post.scheduledAt = null;
    }
    
    await post.save();
    
    // Clear server cache for blog posts
    clearCache('blogs');
    
    // Email subscribers only when the post goes out for the first time, never for an edit to one that is already out
    if (neverPublished && post.status === 'published' && !post.notificationSentAt) {
      sendBlogNotifications(post).catch(err =>
        console.error('Failed to send blog notifications:', err)
      );
    }
    
    res.status(200).json({
      success: true,
      data: post
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete blog post
// @route   DELETE /api/blogs/:id
// @access  Private/Admin
exports.deletePost = async (req, res, next) => {
  try {
    const post = await BlogPost.findByIdAndDelete(req.params.id);
    
    if (!post) {
      return res.status(404).json({
        success: false,
        error: 'Blog post not found'
      });
    }
    
    // Clear server cache for blog posts
    clearCache('blogs');
    
    res.status(200).json({
      success: true,
      message: 'Blog post deleted'
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get blog categories
// @route   GET /api/blogs/categories
// @access  Public
exports.getBlogCategories = async (req, res, next) => {
  try {
    const [rawCategories, totalCount] = await Promise.all([
      BlogPost.aggregate([
        { $match: { status: 'published' } },
        { $group: { _id: '$category', count: { $sum: 1 } } },
      ]),
      BlogPost.countDocuments({ status: 'published' }),
    ]);

    const merged = new Map();
    for (const row of rawCategories) {
      const slug = normalizeBlogCategory(row._id);
      const existing = merged.get(slug);
      if (existing) {
        existing.count += row.count;
      } else {
        merged.set(slug, {
          _id: slug,
          label: blogCategoryLabel(row._id),
          count: row.count,
        });
      }
    }

    const categories = [...merged.values()].sort((a, b) => b.count - a.count);

    res.status(200).json({
      success: true,
      data: categories,
      totalCount,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Publish scheduled posts
// @route   POST /api/blogs/publish-scheduled
// @access  Private/Admin
exports.publishScheduledPosts = async (req, res, next) => {
  try {
    const now = new Date();
    
    // Find posts that are scheduled and should be published now
    const scheduledPosts = await BlogPost.find({
      status: 'scheduled',
      scheduledAt: { $lte: now }
    });
    
    console.log(`📅 Found ${scheduledPosts.length} scheduled posts to publish`);
    
    const publishedPosts = [];
    
    for (const post of scheduledPosts) {
      post.status = 'published';
      post.publishedAt = post.publishedAt || new Date();
      post.scheduledAt = null;
      await post.save();
      
      publishedPosts.push(post);
      
      // Send email notifications (only once per post)
      if (!post.notificationSentAt) {
        sendBlogNotifications(post).catch(err =>
          console.error(`Failed to send notifications for post ${post._id}:`, err)
        );
      }
      
      console.log(`✅ Published scheduled post: ${post.title}`);
    }
    
    res.status(200).json({
      success: true,
      message: `Published ${publishedPosts.length} scheduled posts`,
      data: publishedPosts
    });
  } catch (error) {
    console.error('❌ Error publishing scheduled posts:', error);
    next(error);
  }
};

// @desc    Get scheduled posts information
// @route   GET /api/blogs/scheduled
// @access  Private/Admin
exports.getScheduledPosts = async (req, res, next) => {
  try {
    const result = await getScheduledPostsInfo();
    
    if (result.success) {
      res.status(200).json({
        success: true,
        data: result.data
      });
    } else {
      res.status(500).json({
        success: false,
        error: result.message
      });
    }
  } catch (error) {
    console.error('❌ Error getting scheduled posts:', error);
    next(error);
  }
};

// @desc    Get blog tags
// @route   GET /api/blogs/tags
// @access  Public
exports.getBlogTags = async (req, res, next) => {
  try {
    const tags = await BlogPost.aggregate([
      { $match: { status: 'published' } },
      { $unwind: '$tags' },
      { $group: { _id: '$tags', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 20 }
    ]);
    
    res.status(200).json({
      success: true,
      data: tags
    });
  } catch (error) {
    next(error);
  }
};

// Helper function to send blog notifications
async function sendBlogNotifications(post) {
  try {
    // Mark notification as sent atomically to prevent duplicate sends
    const result = await BlogPost.updateOne(
      { _id: post._id, notificationSentAt: null },
      { notificationSentAt: new Date() },
      // Notification bookkeeping is operational, not a content modification.
      { timestamps: false }
    );
    if (result.modifiedCount === 0) {
      console.log('⚠️ Blog notification already sent for this post, skipping');
      return;
    }

    // Check if Resend is properly configured
    if (!process.env.RESEND_API_KEY) {
      console.error('❌ RESEND_API_KEY not found in environment variables');
      return;
    }

    if (!process.env.EMAIL_FROM_ADDRESS) {
      console.error('❌ EMAIL_FROM_ADDRESS not found in environment variables');
      return;
    }

    // Get all subscribed users (emailNotifications can be boolean true or object with blogNotifications: true)
    const users = await User.find({
      $or: [
        { emailNotifications: true },
        { 'emailNotifications.blogNotifications': true }
      ]
    }).select('email name firstName');
    
    // Accounts come first: someone on both lists gets the account email only.
    const accountEmails = new Set(users.map(user => String(user.email || '').toLowerCase()));
    const subscribers = (await subscriberService.findBlogEmailSubscribers())
      .filter(subscriber => !accountEmails.has(subscriber.email));

    const recipients = [...users, ...subscribers];
    console.log(`📧 Sending blog notification to ${users.length} accounts and ${subscribers.length} newsletter signups`);

    // Send emails sequentially with delay to respect Resend rate limit (2/sec)
    let sentCount = 0;
    for (const [index, recipient] of recipients.entries()) {
      // 600ms between attempts, failed ones included: they count toward the limit too
      if (index > 0) await new Promise(r => setTimeout(r, 600));
      try {
        await emailService.sendBlogNotification(recipient, post);
        sentCount++;
      } catch (error) {
        console.error(`Failed to send blog notification to ${recipient.email}:`, error.message);
      }
    }

    console.log(`✅ Blog notifications sent to ${sentCount} of ${recipients.length} recipients`);
  } catch (error) {
    console.error('Error sending blog notifications:', error);
  }
}

// Export for use by schedulerService
exports.sendBlogNotifications = sendBlogNotifications;

// @desc    Like/Unlike a blog post
// @route   POST /api/blogs/:id/like
// @access  Public (optional auth)
exports.toggleLike = async (req, res, next) => {
  try {
    const post = await BlogPost.findById(req.params.id);
    
    if (!post) {
      return res.status(404).json({
        success: false,
        error: 'Blog post not found'
      });
    }
    
    // For anonymous users, use IP address as identifier
    const identifier = req.user ? (req.user.id || req.user._id) : req.ip;
    const isLiked = post.likes.includes(identifier);
    
    if (isLiked) {
      // Unlike
      post.likes = post.likes.filter(like => like.toString() !== identifier);
    } else {
      // Like
      post.likes.push(identifier);
    }
    
    // Reactions are operational: keep updatedAt/contentUpdatedAt untouched.
    await post.save({ timestamps: false });
    
    res.status(200).json({
      success: true,
      data: {
        isLiked: !isLiked,
        likesCount: post.likes.length
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Favorite/Unfavorite a blog post
// @route   POST /api/blogs/:id/favorite
// @access  Public (optional auth)
exports.toggleFavorite = async (req, res, next) => {
  try {
    const post = await BlogPost.findById(req.params.id);
    
    if (!post) {
      return res.status(404).json({
        success: false,
        error: 'Blog post not found'
      });
    }
    
    // For anonymous users, use IP address as identifier
    const identifier = req.user ? (req.user.id || req.user._id) : req.ip;
    const isFavorited = post.favorites.includes(identifier);
    
    if (isFavorited) {
      // Unfavorite
      post.favorites = post.favorites.filter(fav => fav.toString() !== identifier);
    } else {
      // Favorite
      post.favorites.push(identifier);
    }
    
    // Reactions are operational: keep updatedAt/contentUpdatedAt untouched.
    await post.save({ timestamps: false });
    
    // Notify via WebSocket (only for authenticated users)
    if (req.user) {
      const wsService = req.app.get('wsService');
      if (wsService) {
        if (isFavorited) {
          wsService.sendToUserChannel(identifier, 'blogs', 'blog_unfavorited', { 
            blogId: post._id,
            isFavorited: false,
            favoritesCount: post.favorites.length
          });
        } else {
          wsService.sendToUserChannel(identifier, 'blogs', 'blog_favorited', { 
            blogId: post._id,
            isFavorited: true,
            favoritesCount: post.favorites.length
          });
        }
      }
    }
    
    res.status(200).json({
      success: true,
      data: {
        isFavorited: !isFavorited,
        favoritesCount: post.favorites.length
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get user's favorited blog posts
// @route   GET /api/blogs/favorites
// @access  Private
exports.getFavoritedPosts = async (req, res, next) => {
  try {
    const userId = req.user.id || req.user._id;
    const { page = 1, limit = 10 } = req.query;
    const skip = (page - 1) * limit;
    
    const posts = await BlogPost.find({ 
      favorites: userId,
      status: 'published'
    })
    .select('-content')
    .sort({ updatedAt: -1 })
    .limit(parseInt(limit))
    .skip(skip)
    .lean();
    
    const total = await BlogPost.countDocuments({ 
      favorites: userId,
      status: 'published'
    });
    
    res.status(200).json({
      success: true,
      count: posts.length,
      total,
      page: parseInt(page),
      pages: Math.ceil(total / limit),
      data: posts
    });
  } catch (error) {
    next(error);
  }
};
