import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { BookOpen, Calendar, Clock, Heart, User } from '@components/icons';
import Spinner from '../common/Spinner';
import { ProfileEmpty } from './ProfilePanel';
import blogService from '../../services/blogService';
import { useToast } from '../../context/ToastContext';
import { useWebSocket } from '../../hooks/useWebSocket';
import { useAuth } from '../../context/AuthContext';
import cacheService from '../../services/cacheService';
import { blogCategoryLabel } from '@/lib/blogCategories';

const FavoriteBlogs = ({ onCountChange }) => {
  const { showToast } = useToast();
  const { user, isAuthenticated } = useAuth();
  const { subscribe, unsubscribe, subscribeToBlogs } = useWebSocket();
  const [blogs, setBlogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);

  useEffect(() => {
    fetchFavoriteBlogs();
  }, []);

  // Setup WebSocket real-time sync for blog favorites
  useEffect(() => {
    if (!user || !isAuthenticated) return;

    subscribeToBlogs();

    const handleBlogFavorited = (data) => {
      console.log('[Real-Time] Blog favorited:', data);
      cacheService.clearByType('blogPosts');
      fetchFavoriteBlogs(1);
    };

    const handleBlogUnfavorited = (data) => {
      console.log('[Real-Time] Blog unfavorited:', data);
      cacheService.clearByType('blogPosts');
      setBlogs(prevBlogs => prevBlogs.filter(blog => blog._id !== data.blogId));
    };

    subscribe('blogFavorited', handleBlogFavorited);
    subscribe('blogUnfavorited', handleBlogUnfavorited);

    return () => {
      unsubscribe('blogFavorited', handleBlogFavorited);
      unsubscribe('blogUnfavorited', handleBlogUnfavorited);
    };
  }, [user, isAuthenticated, subscribe, unsubscribe, subscribeToBlogs, onCountChange]);

  const fetchFavoriteBlogs = async (pageNum = 1) => {
    try {
      setLoading(true);
      const result = await blogService.getFavoritedPosts({
        page: pageNum,
        limit: 10
      });

      const blogsData = result?.data || [];

      if (pageNum === 1) {
        setBlogs(blogsData);
      } else {
        setBlogs(prev => [...prev, ...blogsData]);
      }

      setHasMore(blogsData.length === 10);
    } catch (error) {
      console.error('Error fetching favorite blogs:', error);
      showToast('Failed to load favorite blogs', 'error');
      if (pageNum === 1) {
        setBlogs([]);
      }
      setHasMore(false);
    } finally {
      setLoading(false);
    }
  };

  // Notify parent of count changes
  useEffect(() => {
    if (onCountChange) {
      onCountChange(blogs.length);
    }
  }, [blogs.length, onCountChange]);

  const loadMore = () => {
    const nextPage = page + 1;
    setPage(nextPage);
    fetchFavoriteBlogs(nextPage);
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  // Listen for visibility changes and refresh
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!document.hidden && isAuthenticated) {
        fetchFavoriteBlogs(1);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isAuthenticated]);

  const handleRemoveFavorite = async (blogId) => {
    try {
      await blogService.toggleFavorite(blogId);
      setBlogs(prevBlogs => prevBlogs.filter(blog => blog._id !== blogId));
      showToast('Removed from favorites', 'success');
    } catch (error) {
      console.error('Error removing favorite blog:', error);
      showToast('Failed to remove from favorites', 'error');
    }
  };

  if (loading && (!blogs || blogs.length === 0)) {
    return <p className="profile-wait"><Spinner size={24} />Loading your favorite blogs...</p>;
  }

  if (!blogs || blogs.length === 0) {
    return (
      <ProfileEmpty icon={BookOpen} iconColor="var(--icon-discovery)" title="No favorite blogs yet">
        Start exploring our blog posts and favorite the ones you love!
      </ProfileEmpty>
    );
  }

  return (
    <>
      <div className="profile-rows profile-rows--wide">
        {blogs.map((blog) => (
          <article key={blog._id} className="profile-post">
            {blog.featuredImage && (
              <Link href={`/blog/${blog.slug}`} className="block" tabIndex={-1} aria-hidden="true">
                <div className="tv-pic">
                  <Image src={blog.featuredImage} alt="" fill sizes="(max-width: 640px) 100vw, 240px" />
                </div>
              </Link>
            )}
            <div className="min-w-0">
              <h4 className="tv-h3"><Link href={`/blog/${blog.slug}`}>{blog.title}</Link></h4>
              {(blog.excerpt || blog.description) && <p className="profile-post__text">{blog.excerpt || blog.description}</p>}
              <p className="profile-meta">
                {blog.category && <span>{blogCategoryLabel(blog.category)}</span>}
                {(blog.publishedAt || blog.createdAt) && <span><Calendar className="h-4 w-4" style={{ color: 'var(--icon-event)' }} aria-hidden="true" />{formatDate(blog.publishedAt || blog.createdAt)}</span>}
                {blog.readTime && <span><Clock className="h-4 w-4" style={{ color: 'var(--icon-travel)' }} aria-hidden="true" />{blog.readTime}</span>}
                {blog.author?.name && <span><User className="h-4 w-4" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />{blog.author.name}</span>}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleRemoveFavorite(blog._id)}
              className="profile-icon" style={{ color: 'var(--error)' }}
              title="Remove from favorites"
              aria-label="Remove from favorites"
            >
              <Heart className="h-5 w-5" weight="fill" />
            </button>
          </article>
        ))}
      </div>

      {hasMore && (
        <button type="button" onClick={loadMore} disabled={loading} className="tv-btn mt-8 disabled:cursor-not-allowed disabled:opacity-50">
          {loading ? 'Loading...' : 'Load More'}
        </button>
      )}
    </>
  );
};

export default FavoriteBlogs;
