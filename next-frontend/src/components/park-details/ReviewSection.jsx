import React, { useState, useEffect, useRef } from 'react';
import { AlertCircle, Camera, Edit, MoreVertical, Star, ThumbsUp, Trash2, X } from '@components/icons';
import Spinner from '../common/Spinner';
import { useQueryClient } from '@tanstack/react-query';
import PhotoLightbox from '../common/PhotoLightbox';
import ParkTabSpinner from './ParkTabSpinner';
import reviewService from '../../services/reviewService';
import imageUploadService from '../../services/imageUploadService';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useWebSocket } from '../../hooks/useWebSocket';
import { getBestAvatar } from '../../utils/avatarGenerator';
import { logEvent, logReviewCreate } from '../../utils/analytics';
import ParkTabEmptyState from './ParkTabEmptyState';
import { TabHeading } from './ParkTabParts';

/** Five stars, filled up to `rating`. */
function Stars({ rating }) {
  return (
    <span className="park-stars" role="img" aria-label={`${rating} out of 5 stars`}>
      {[...Array(5)].map((_, i) => (
        <Star key={i} weight={i < rating ? 'fill' : 'regular'} data-off={i < rating ? undefined : ''} />
      ))}
    </span>
  );
}

function ReviewStarPicker({ value, hoverValue = 0, onChange, onHover, onLeave }) {
  const display = hoverValue || value;
  return (
    <div className="flex flex-wrap items-center">
      <div className="park-stars -ml-2">
        {[...Array(5)].map((_, i) => {
          const isActive = i < display;
          return (
            <button
              key={i}
              type="button"
              onClick={() => onChange(i + 1)}
              onMouseEnter={() => onHover?.(i + 1)}
              onMouseLeave={() => onLeave?.()}
              className="grid h-11 w-11 place-items-center"
              aria-label={`Rate ${i + 1} out of 5`}
            >
              <Star
                weight={isActive ? 'fill' : 'regular'}
                data-off={isActive ? undefined : ''}
                style={{ width: 28, height: 28 }}
              />
            </button>
          );
        })}
      </div>
      <span className="park-small ml-2">{display} out of 5 stars</span>
    </div>
  );
}

function ReviewFormField({ label, children, optional = false }) {
  return (
    <div>
      <label className="mb-2 block font-medium" style={{ color: 'var(--text-primary)' }}>
        {label}
        {optional && (
          <span className="ml-1 font-normal" style={{ color: 'var(--text-tertiary)' }}>
            (optional)
          </span>
        )}
      </label>
      {children}
    </div>
  );
}

function ReviewImageUpload({
  fileInputRef,
  selectedCount,
  maxImages,
  maxFileSize,
  imageErrors,
  imagePreviews,
  onSelect,
  onRemove,
}) {
  return (
    <ReviewFormField label={`Photos (${selectedCount}/${maxImages})`}>
      <div
        className="cursor-pointer rounded-2xl border border-dashed p-6 hover:border-[var(--link)]"
        style={{ borderColor: 'var(--border-hover)', backgroundColor: 'var(--bg-primary)' }}
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => e.key === 'Enter' && fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*"
          onChange={(e) => onSelect(e.target.files)}
          className="hidden"
        />
        <Camera className="mb-2 h-5 w-5" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
        <p style={{ color: 'var(--text-primary)' }}>
          {selectedCount >= maxImages
            ? 'Maximum images reached'
            : 'Click to upload photos or drag and drop'}
        </p>
        <p className="park-small">PNG, JPG, GIF up to {maxFileSize / (1024 * 1024)}MB each</p>
      </div>

      {imageErrors.length > 0 && (
        <div className="park-bad mt-3 flex items-start gap-2 text-[0.9375rem]" role="alert">
          <AlertCircle className="h-5 w-5" aria-hidden="true" />
          <div className="min-w-0">
            {imageErrors.map((error, index) => (
              <p key={index}>{error}</p>
            ))}
          </div>
        </div>
      )}

      {imagePreviews.length > 0 && (
        <div className="park-gallery mt-4">
          {imagePreviews.map((preview, index) => (
            <div key={preview.id} className="tv-pic">
              <img src={preview.preview} alt={`Preview ${index + 1}`} />
              <button
                type="button"
                onClick={() => onRemove(index)}
                className="absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-full"
                style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
                aria-label="Remove image"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </ReviewFormField>
  );
}

/** Submit and Cancel. Without `onSubmit` the main button submits the form around it. */
function ReviewFormActions({ uploading, submitLabel, busyLabel, onSubmit, onCancel }) {
  return (
    <div className="flex flex-wrap items-center gap-2 pt-2">
      <button
        type={onSubmit ? 'button' : 'submit'}
        onClick={onSubmit}
        disabled={uploading}
        className="tv-btn tv-btn--go disabled:cursor-not-allowed disabled:opacity-50"
      >
        {uploading ? (
          <>
            <Spinner size={16} />
            <span>{busyLabel}</span>
          </>
        ) : (
          <span>{submitLabel}</span>
        )}
      </button>
      <button type="button" onClick={onCancel} disabled={uploading} className="tv-btn disabled:opacity-50">
        Cancel
      </button>
    </div>
  );
}

function ReviewPhotos({ photos, onOpen }) {
  return (
    <div className="park-gallery mt-5">
      {photos.map((photo, index) => (
        <button key={index} type="button" className="tv-pic" onClick={() => onOpen(photos, index)}>
          <img src={photo.url || photo} alt={photo.caption || `Review image ${index + 1}`} loading="lazy" />
        </button>
      ))}
    </div>
  );
}

const ReviewSection = ({
  parkCode,
  parkName,
  prefetchedReviews = null,
  onCountChange,
  initialOpenForm = false,
  onFormOpened,
  onReviewSubmitted,
}) => {
  const { isAuthenticated, user, showLoginPrompt } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const { subscribe, unsubscribe, subscribeToReviews } = useWebSocket();
  const [reviews, setReviews] = useState([]);
  const [averageRating, setAverageRating] = useState(0);
  const [totalReviews, setTotalReviews] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showReviewForm, setShowReviewForm] = useState(initialOpenForm);
  const [newReview, setNewReview] = useState({
    rating: 5,
    title: '',
    comment: '',
    visitYear: new Date().getFullYear(),
    userName: ''
  });
  const [hoveredRating, setHoveredRating] = useState(0);
  
  // Edit/Delete states
  const [openMenuId, setOpenMenuId] = useState(null);
  const [editingReviewId, setEditingReviewId] = useState(null);
  const [editedReview, setEditedReview] = useState({
    rating: 5,
    title: '',
    comment: '',
    visitYear: new Date().getFullYear()
  });
  const [editHoveredRating, setEditHoveredRating] = useState(0);

  // Image upload states
  const fileInputRef = useRef(null);
  const [selectedImages, setSelectedImages] = useState([]);
  const [imagePreviews, setImagePreviews] = useState([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [imageErrors, setImageErrors] = useState([]);
  const maxImages = 5;
  const maxFileSize = 10 * 1024 * 1024; // 10MB

  // Lightbox state for review images
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxImages, setLightboxImages] = useState([]);
  const [lightboxIndex, setLightboxIndex] = useState(0);

  const openLightbox = (images, index) => {
    const formatted = images.map((img, i) => ({
      url: typeof img === 'string' ? img : (img.url || img),
      altText: typeof img === 'string' ? `Review image ${i + 1}` : (img.caption || `Review image ${i + 1}`)
    }));
    setLightboxImages(formatted);
    setLightboxIndex(index);
    setLightboxOpen(true);
  };

  const applyReviewPayload = (response) => {
    const list = response?.list ?? response?.data ?? [];
    setReviews(list);
    if (response?.stats) {
      setAverageRating(response.stats.averageRating || 0);
      setTotalReviews(response.stats.totalReviews || 0);
    } else {
      setAverageRating(response?.averageRating || 0);
      setTotalReviews(
        response?.count
        ?? response?.total
        ?? response?.pagination?.totalReviews
        ?? list.length
      );
    }
  };

  const fetchReviews = async () => {
    try {
      setLoading(true);
      const response = await reviewService.getParkReviews(parkCode);
      applyReviewPayload({
        list: response.data || [],
        stats: response.stats,
        averageRating: response.averageRating,
        total: response.total,
        pagination: response.pagination,
      });
    } catch (error) {
      console.error('Error fetching reviews:', error);
      showToast('Failed to load reviews', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (prefetchedReviews != null) {
      applyReviewPayload(prefetchedReviews);
      setLoading(false);
      return;
    }
    fetchReviews();
  }, [parkCode, prefetchedReviews]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!initialOpenForm) return;
    setShowReviewForm(true);
    onFormOpened?.();
  }, [initialOpenForm]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync review count back to parent tab badge
  useEffect(() => {
    if (onCountChange) onCountChange(totalReviews);
  }, [totalReviews, onCountChange]);

  // Setup WebSocket real-time sync for reviews
  useEffect(() => {
    if (!parkCode) return;

    // Subscribe to reviews channel
    subscribeToReviews();

    // Handle review added from another device/tab
    const handleReviewAdded = (review) => {
      console.log('[Real-Time] Review added:', review);
      if (review.parkCode === parkCode) {
        setReviews(prev => {
          // Avoid duplicates
          if (prev.some(r => r._id === review._id)) return prev;
          return [review, ...prev];
        });
        setTotalReviews(prev => prev + 1);
        // Recalculate average rating
        setAverageRating(prev => {
          const total = reviews.reduce((sum, r) => sum + r.rating, review.rating);
          return total / (reviews.length + 1);
        });
      }
    };

    // Handle review updated from another device/tab
    const handleReviewUpdated = (review) => {
      console.log('[Real-Time] Review updated:', review);
      if (review.parkCode === parkCode) {
        setReviews(prev => prev.map(r => r._id === review._id ? review : r));
        // Recalculate average rating
        const updatedReviews = reviews.map(r => r._id === review._id ? review : r);
        const total = updatedReviews.reduce((sum, r) => sum + r.rating, 0);
        setAverageRating(updatedReviews.length > 0 ? total / updatedReviews.length : 0);
      }
    };

    // Subscribe to WebSocket events
    subscribe('reviewAdded', handleReviewAdded);
    subscribe('reviewUpdated', handleReviewUpdated);

    // Cleanup
    return () => {
      unsubscribe('reviewAdded', handleReviewAdded);
      unsubscribe('reviewUpdated', handleReviewUpdated);
    };
  }, [parkCode, reviews.length, subscribe, unsubscribe, subscribeToReviews]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (openMenuId && !event.target.closest('.relative')) {
        setOpenMenuId(null);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [openMenuId]);

  // Handle image selection
  const handleImageSelect = async (files) => {
    const fileArray = Array.from(files);
    const validFiles = [];
    const errors = [];

    // Validate files
    fileArray.forEach((file, index) => {
      // Check file type
      if (!file.type.startsWith('image/')) {
        errors.push(`File ${index + 1}: Only image files are allowed`);
        return;
      }

      // Check file size
      if (file.size > maxFileSize) {
        errors.push(`File ${index + 1}: File size must be less than 10MB`);
        return;
      }

      // Check total image count
      if (selectedImages.length + validFiles.length >= maxImages) {
        errors.push(`Maximum ${maxImages} images allowed`);
        return;
      }

      validFiles.push(file);
    });

    if (errors.length > 0) {
      setImageErrors(errors);
      showToast('Some images could not be added', 'error');
      return;
    }

    setImageErrors([]);

    // Create previews
    const newPreviews = [];
    for (const file of validFiles) {
      try {
        const preview = await imageUploadService.createImagePreview(file);
        newPreviews.push({
          file,
          preview,
          id: Date.now() + Math.random()
        });
      } catch (error) {
        console.error('Error creating preview:', error);
      }
    }

    setSelectedImages(prev => [...prev, ...validFiles]);
    setImagePreviews(prev => [...prev, ...newPreviews]);
  };

  // Remove image
  const removeImage = (index) => {
    setSelectedImages(prev => prev.filter((_, i) => i !== index));
    setImagePreviews(prev => prev.filter((_, i) => i !== index));
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();

    try {
      setUploadingImages(true);
      
      // Create review with images
      await reviewService.createReview(parkCode, {
        ...newReview
      }, selectedImages);
      
      showToast('Review submitted successfully!', 'success');
      logReviewCreate(parkCode, null, selectedImages.length > 0);
      setShowReviewForm(false);
      setNewReview({ rating: 5, title: '', comment: '', visitYear: new Date().getFullYear(), userName: '' });
      setSelectedImages([]);
      setImagePreviews([]);
      setImageErrors([]);
      onReviewSubmitted?.();
      fetchReviews(); // Refresh reviews
      
      // Invalidate parkRatings cache so explore page shows updated ratings
      queryClient.invalidateQueries(['parkRatings']);
      queryClient.refetchQueries(['parkRatings']);
    } catch (error) {
      console.error('Error submitting review:', error);
      const serverMessage = error.response?.data?.error || error.response?.data?.details;
      showToast(
        serverMessage || error.message || 'Failed to submit review',
        'error'
      );
    } finally {
      setUploadingImages(false);
    }
  };

  const handleMarkHelpful = async (reviewId) => {
    if (!isAuthenticated) {
      showLoginPrompt('Log in to rate reviews as helpful');
      return;
    }

    try {
      const userIdToCheck = user?.id || user?._id;
      const review = reviews.find(r => r._id === reviewId);
      const hasVoted = review?.helpfulUsers?.some(id => id === userIdToCheck || id.toString() === userIdToCheck);
      
      console.log('[ReviewSection] Toggling helpful vote for review:', reviewId, 'hasVoted:', hasVoted);
      
      // Optimistic update
      setReviews(prevReviews => 
        prevReviews.map(r => {
          if (r._id === reviewId) {
            if (hasVoted) {
              // Remove vote
              return { 
                ...r, 
                helpfulVotes: Math.max(0, (r.helpfulVotes || 0) - 1),
                helpfulUsers: (r.helpfulUsers || []).filter(id => 
                  id !== userIdToCheck && id.toString() !== userIdToCheck
                )
              };
            } else {
              // Add vote
              return { 
                ...r, 
                helpfulVotes: (r.helpfulVotes || 0) + 1,
                helpfulUsers: [...(r.helpfulUsers || []), userIdToCheck]
              };
            }
          }
          return r;
        })
      );
      
      // Make API call
      const result = await reviewService.markHelpful(reviewId);
      console.log('[ReviewSection] Vote result:', result);
      
      if (result.action === 'added') {
        logEvent('Review', 'mark_helpful', parkCode);
        showToast('Marked as helpful!', 'success');
      } else if (result.action === 'removed') {
        logEvent('Review', 'unmark_helpful', parkCode);
        showToast('Vote removed', 'success');
      }
      
      // Refresh to get server data and sync
      setTimeout(() => fetchReviews(), 500);
    } catch (error) {
      console.error('Error toggling helpful vote:', error);
      showToast('Failed to update vote', 'error');
      // Rollback on error
      fetchReviews();
    }
  };

  const handleEditClick = (review) => {
    setEditingReviewId(review._id);
    setEditedReview({
      rating: review.rating,
      title: review.title,
      comment: review.comment || review.content,
      visitYear: review.visitYear || new Date().getFullYear()
    });
    setOpenMenuId(null);
  };

  const handleCancelEdit = () => {
    setEditingReviewId(null);
    setEditedReview({
      rating: 5,
      title: '',
      comment: '',
      visitYear: new Date().getFullYear()
    });
    setEditHoveredRating(0);
    setSelectedImages([]);
    setImagePreviews([]);
    setImageErrors([]);
  };

  const handleUpdateReview = async (reviewId) => {
    try {
      setUploadingImages(true);
      
      // Update review with new images
      await reviewService.updateReview(reviewId, editedReview, selectedImages);
      
      showToast('Review updated successfully!', 'success');
      setEditingReviewId(null);
      setSelectedImages([]);
      setImagePreviews([]);
      setImageErrors([]);
      fetchReviews();
      
      // Invalidate parkRatings cache so explore page shows updated ratings
      queryClient.invalidateQueries(['parkRatings']);
      queryClient.refetchQueries(['parkRatings']);
    } catch (error) {
      console.error('Error updating review:', error);
      showToast(error.message || 'Failed to update review', 'error');
    } finally {
      setUploadingImages(false);
    }
  };

  const handleDeleteReview = async (reviewId) => {
    if (!window.confirm('Are you sure you want to delete this review?')) {
      return;
    }

    try {
      await reviewService.deleteReview(reviewId);
      logEvent('Review', 'delete', parkCode);
      showToast('Review deleted successfully!', 'success');
      setOpenMenuId(null);
      fetchReviews();
      
      // Invalidate parkRatings cache so explore page shows updated ratings
      queryClient.invalidateQueries(['parkRatings']);
      queryClient.refetchQueries(['parkRatings']);
    } catch (error) {
      console.error('Error deleting review:', error);
      showToast('Failed to delete review', 'error');
    }
  };

  const isReviewOwner = (review) => {
    if (!user) return false;
    const reviewUserId = review.userId?._id || review.userId?.id || review.userId;
    const currentUserId = user._id || user.id;
    return reviewUserId === currentUserId;
  };

  const resetNewReviewForm = () => {
    setShowReviewForm(false);
    setSelectedImages([]);
    setImagePreviews([]);
    setImageErrors([]);
    setNewReview({
      rating: 5,
      title: '',
      comment: '',
      visitYear: new Date().getFullYear(),
      userName: '',
    });
  };

  const visitYearOptions = Array.from({ length: 10 }, (_, i) => new Date().getFullYear() - i);

  if (loading) {
    return <ParkTabSpinner />;
  }

  return (
    <div>
      <TabHeading count={totalReviews}>Reviews</TabHeading>

      <div className="mb-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        {/* One or two reviews are read below; an average of them says little */}
        {totalReviews >= 3 ? <div className="flex items-center gap-4">
          <div
            className="text-5xl font-medium leading-none tracking-tighter tabular-nums"
            style={{ color: 'var(--text-primary)' }}
          >
            {averageRating.toFixed(1)}
          </div>
          <div>
            <Stars rating={Math.floor(averageRating)} />
            <p className="park-small">
              From {totalReviews} reviews
            </p>
          </div>
        </div> : <div />}

        {!showReviewForm && (
          <button type="button" onClick={() => setShowReviewForm(true)} className="tv-btn tv-btn--go">
            Write a Review
          </button>
        )}
      </div>

      {showReviewForm && (
        <div className="tv-panel mb-10">
          <h3 className="park-sub">Write a Review</h3>
          <form onSubmit={handleSubmitReview} className="space-y-6">
            <ReviewFormField label="Rating">
              <ReviewStarPicker
                value={newReview.rating}
                hoverValue={hoveredRating}
                onChange={(rating) => setNewReview({ ...newReview, rating })}
                onHover={setHoveredRating}
                onLeave={() => setHoveredRating(0)}
              />
            </ReviewFormField>

            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              {!isAuthenticated && (
                <ReviewFormField label="Name" optional>
                  <input
                    type="text"
                    value={newReview.userName || ''}
                    onChange={(e) => setNewReview({ ...newReview, userName: e.target.value })}
                    className="park-input"
                    placeholder="Guest Explorer"
                    maxLength="50"
                  />
                </ReviewFormField>
              )}

              <ReviewFormField label="Visit Year">
                <select
                  value={newReview.visitYear}
                  onChange={(e) => setNewReview({ ...newReview, visitYear: parseInt(e.target.value, 10) })}
                  className="park-input"
                  required
                >
                  {visitYearOptions.map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
              </ReviewFormField>
            </div>

            <ReviewFormField label="Title">
              <input
                type="text"
                value={newReview.title}
                onChange={(e) => setNewReview({ ...newReview, title: e.target.value })}
                className="park-input"
                placeholder="Give your review a title (5-100 characters)"
                required
                minLength="5"
                maxLength="100"
              />
            </ReviewFormField>

            <ReviewFormField label="Review">
              <textarea
                value={newReview.comment}
                onChange={(e) => setNewReview({ ...newReview, comment: e.target.value })}
                className="park-input resize-none"
                rows="5"
                placeholder="Share your experience... (minimum 10 characters)"
                required
                minLength="10"
                maxLength="2000"
              />
              <p className="park-small mt-1 text-right">{newReview.comment.length}/2000</p>
            </ReviewFormField>

            {isAuthenticated && (
              <ReviewImageUpload
                fileInputRef={fileInputRef}
                selectedCount={selectedImages.length}
                maxImages={maxImages}
                maxFileSize={maxFileSize}
                imageErrors={imageErrors}
                imagePreviews={imagePreviews}
                onSelect={handleImageSelect}
                onRemove={removeImage}
              />
            )}

            <ReviewFormActions
              uploading={uploadingImages}
              submitLabel="Submit Review"
              busyLabel="Uploading..."
              onCancel={resetNewReviewForm}
            />
          </form>
        </div>
      )}

      {reviews.length > 0 ? (
        <div className="park-rows">
          {reviews.map((review) => {
            if (editingReviewId === review._id) {
              return (
                <div key={review._id} className="space-y-6">
                  <h3 className="tv-h3">Edit Review</h3>

                  <ReviewFormField label="Rating">
                    <ReviewStarPicker
                      value={editedReview.rating}
                      hoverValue={editHoveredRating}
                      onChange={(rating) => setEditedReview({ ...editedReview, rating })}
                      onHover={setEditHoveredRating}
                      onLeave={() => setEditHoveredRating(0)}
                    />
                  </ReviewFormField>

                  <ReviewFormField label="Title">
                    <input
                      type="text"
                      value={editedReview.title}
                      onChange={(e) => setEditedReview({ ...editedReview, title: e.target.value })}
                      className="park-input"
                      required
                    />
                  </ReviewFormField>

                  <ReviewFormField label="Review">
                    <textarea
                      value={editedReview.comment}
                      onChange={(e) => setEditedReview({ ...editedReview, comment: e.target.value })}
                      className="park-input resize-none"
                      rows="5"
                      required
                    />
                  </ReviewFormField>

                  <ReviewFormField label="Visit Year">
                    <select
                      value={editedReview.visitYear}
                      onChange={(e) => setEditedReview({ ...editedReview, visitYear: parseInt(e.target.value, 10) })}
                      className="park-input"
                    >
                      {visitYearOptions.map((year) => (
                        <option key={year} value={year}>
                          {year}
                        </option>
                      ))}
                    </select>
                  </ReviewFormField>

                  <ReviewImageUpload
                    fileInputRef={fileInputRef}
                    selectedCount={selectedImages.length}
                    maxImages={maxImages}
                    maxFileSize={maxFileSize}
                    imageErrors={imageErrors}
                    imagePreviews={imagePreviews}
                    onSelect={handleImageSelect}
                    onRemove={removeImage}
                  />

                  <ReviewFormActions
                    uploading={uploadingImages}
                    submitLabel="Update Review"
                    busyLabel="Updating..."
                    onSubmit={() => handleUpdateReview(review._id)}
                    onCancel={handleCancelEdit}
                  />
                </div>
              );
            }

            const authorName = review.userName || review.userId?.name;
            const userIdToCheck = user?.id || user?._id;
            const hasUserVoted = review.helpfulUsers?.some((id) =>
              id === userIdToCheck || id.toString() === userIdToCheck
            );

            return (
              <div key={review._id}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 gap-3">
                    <img
                      src={review.userId?.avatar || getBestAvatar(review.userId || { userName: review.userName }, {}, 'travel')}
                      alt={`${authorName || 'User'}'s avatar`}
                      className="h-11 w-11 shrink-0 rounded-full object-cover"
                      onError={(e) => {
                        e.target.style.display = 'none';
                        e.target.nextSibling.style.display = 'flex';
                      }}
                    />
                    <div
                      className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-full font-medium text-white"
                      style={{ backgroundColor: 'var(--accent-green)' }}
                    >
                      {authorName?.charAt(0)?.toUpperCase() || 'U'}
                    </div>
                    <div className="min-w-0">
                      <h4 className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                        {authorName || 'Anonymous'}
                      </h4>
                      <div className="park-facts mt-0 items-center">
                        <Stars rating={review.rating} />
                        {review.visitYear && <span>Visited {review.visitYear}</span>}
                        <span>{new Date(review.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>

                  {isReviewOwner(review) && (
                    <div className="relative shrink-0">
                      <button
                        type="button"
                        onClick={() => setOpenMenuId(openMenuId === review._id ? null : review._id)}
                        className="grid h-11 w-11 place-items-center rounded-full hover:bg-[var(--surface-hover)]"
                        style={{ color: 'var(--text-tertiary)' }}
                        aria-label="Review options"
                        aria-expanded={openMenuId === review._id}
                      >
                        <MoreVertical className="h-5 w-5" />
                      </button>

                      {openMenuId === review._id && (
                        <div className="header-menu absolute right-0 top-full z-30 mt-1">
                          <button type="button" onClick={() => handleEditClick(review)} className="header-menu__item">
                            <Edit className="h-4 w-4" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />
                            Edit Review
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteReview(review._id)}
                            className="header-menu__item park-bad"
                          >
                            <Trash2 className="h-4 w-4" style={{ color: 'var(--error-red)' }} aria-hidden="true" />
                            Delete Review
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <h5 className="mt-4 text-lg font-medium leading-snug" style={{ color: 'var(--text-primary)' }}>
                  {review.title}
                </h5>
                <p className="park-item__text mt-1 whitespace-pre-line">{review.comment || review.content}</p>

                {review.photos?.length > 0 && <ReviewPhotos photos={review.photos} onOpen={openLightbox} />}
                {review.images?.length > 0 && !review.photos && (
                  <ReviewPhotos photos={review.images} onOpen={openLightbox} />
                )}

                <button
                  type="button"
                  onClick={() => handleMarkHelpful(review._id)}
                  className="tv-btn tv-btn--sm mt-5"
                  style={hasUserVoted ? { color: 'var(--link)' } : undefined}
                >
                  <ThumbsUp className="h-4 w-4" weight={hasUserVoted ? 'fill' : 'regular'} />
                  <span>{hasUserVoted ? 'Helpful' : 'Mark as helpful'}{review.helpfulVotes > 0 ? ` (${review.helpfulVotes})` : ''}</span>
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        !showReviewForm && (
          <ParkTabEmptyState message="No reviews yet. Be the first to share your experience." />
        )
      )}

      {/* Review Image Lightbox */}
      {lightboxOpen && lightboxImages.length > 0 && (
        <PhotoLightbox
          images={lightboxImages}
          initialIndex={lightboxIndex}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  );
};

export default ReviewSection;
