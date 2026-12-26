import React, { useState, useEffect } from 'react';
import { Heart, Bookmark } from '@components/icons';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import blogService from '../../services/blogService';

const LikeFavorite = ({ post, onUpdate }) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [isLiked, setIsLiked] = useState(false);
  const [isFavorited, setIsFavorited] = useState(false);
  const [likesCount, setLikesCount] = useState(0);
  const [favoritesCount, setFavoritesCount] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (post) {
      if (user) {
        const userId = String(user._id || user.id || '');
        const liked = (post.likes || []).some((id) => String(id) === userId);
        const favorited = (post.favorites || []).some((id) => String(id) === userId);
        setIsLiked(liked);
        setIsFavorited(favorited);
      } else {
        setIsLiked(false);
        setIsFavorited(false);
      }
      setLikesCount(post.likes?.length || 0);
      setFavoritesCount(post.favorites?.length || 0);
    }
  }, [post, user]);

  const handleLike = async () => {
    setLoading(true);
    try {
      const result = await blogService.toggleLike(post._id);
      setIsLiked(result.isLiked);
      setLikesCount(result.likesCount);
      
      if (onUpdate) {
        const userId = String(user?._id || user?.id || '');
        onUpdate({
          ...post,
          likes: result.isLiked 
            ? [...(post.likes || []), userId]
            : (post.likes || []).filter((id) => String(id) !== userId)
        });
      }
    } catch (error) {
      console.error('Error toggling like:', error);
      showToast('Failed to update like', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleFavorite = async () => {
    setLoading(true);
    try {
      const result = await blogService.toggleFavorite(post._id);
      setIsFavorited(result.isFavorited);
      setFavoritesCount(result.favoritesCount);
      
      if (onUpdate) {
        const userId = String(user?._id || user?.id || '');
        onUpdate({
          ...post,
          favorites: result.isFavorited 
            ? [...(post.favorites || []), userId]
            : (post.favorites || []).filter((id) => String(id) !== userId)
        });
      }
    } catch (error) {
      console.error('Error toggling favorite:', error);
      showToast('Failed to update favorite', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Always show likes/comments, but disable interaction for non-logged-in users

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={handleLike} disabled={loading} aria-pressed={isLiked} className="tv-btn tv-btn--sm disabled:opacity-50">
        <Heart size={18} weight={isLiked ? 'fill' : 'regular'} style={isLiked ? { color: 'var(--error-red)' } : undefined} />
        <span>Love</span>
        <span style={{ color: 'var(--text-tertiary)' }}>{likesCount}</span>
      </button>

      <button type="button" onClick={handleFavorite} disabled={loading} aria-pressed={isFavorited} className="tv-btn tv-btn--sm disabled:opacity-50">
        <Bookmark size={18} weight={isFavorited ? 'fill' : 'regular'} style={isFavorited ? { color: 'var(--accent-blue)' } : undefined} />
        <span>Save</span>
        <span style={{ color: 'var(--text-tertiary)' }}>{favoritesCount}</span>
      </button>
    </div>
  );
};

export default LikeFavorite;
