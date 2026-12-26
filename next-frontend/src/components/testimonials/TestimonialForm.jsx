import React, { useEffect, useId, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import testimonialService from '../../services/testimonialService';
import { Star } from '@components/icons';

const emptyFormState = (name = '') => ({
  name,
  content: '',
  rating: 5
});

const TestimonialForm = ({
  onSuccess,
  onCancel,
  resetOnSuccess = false,
  initialData = null,
  showHeading = false
}) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState(() => {
    if (initialData) {
      return {
        name: initialData.name || '',
        content: initialData.content || '',
        rating: initialData.rating || 5
      };
    }
    return emptyFormState(user?.name || '');
  });

  useEffect(() => {
    if (initialData) {
      setFormData({
        name: initialData.name || '',
        content: initialData.content || '',
        rating: initialData.rating || 5
      });
      return;
    }
    if (user?.name) {
      setFormData((prev) => (prev.name ? prev : { ...prev, name: user.name }));
    }
  }, [user?.name, initialData]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value
    }));
  };

  const handleRatingChange = (rating) => {
    setFormData((prev) => ({
      ...prev,
      rating
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.name.trim()) {
      showToast('Please enter your name', 'error');
      return;
    }

    if (!formData.content.trim()) {
      showToast('Please write your review', 'error');
      return;
    }

    if (formData.content.length < 50) {
      showToast('Review must be at least 50 characters', 'error');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        name: formData.name.trim(),
        content: formData.content.trim(),
        rating: formData.rating
      };

      if (initialData?._id) {
        await testimonialService.updateTestimonial(initialData._id, payload);
        showToast('Testimonial updated', 'success');
      } else {
        await testimonialService.createTestimonial(payload);
        showToast('Thanks! Your review will be checked before it goes live.', 'success');
      }

      if (resetOnSuccess) {
        setFormData(emptyFormState(user?.name || ''));
      }
      if (onSuccess) onSuccess();
    } catch (error) {
      showToast(error.response?.data?.error || 'Failed to submit testimonial', 'error');
    } finally {
      setLoading(false);
    }
  };

  const fieldId = useId();

  return (
    <div className="tv-panel">
      {showHeading && <h3 className="tv-h3 mb-6">Share your experience</h3>}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div>
          <label htmlFor={`${fieldId}-name`} className="info-field-label">Name *</label>
          <input
            id={`${fieldId}-name`}
            type="text"
            name="name"
            value={formData.name}
            onChange={handleChange}
            required
            className="info-field"
            placeholder="Your name"
          />
        </div>

        <div role="group" aria-labelledby={`${fieldId}-rating`}>
          <p id={`${fieldId}-rating`} className="info-field-label !mb-0">Rating *</p>
          <div className="-ml-2 flex items-center">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => handleRatingChange(star)}
                className="grid h-11 w-11 place-items-center"
                style={{ color: star <= formData.rating ? 'var(--icon-travel)' : 'var(--border-hover)' }}
                aria-label={`Rate ${star} out of 5`}
              >
                <Star weight={star <= formData.rating ? 'fill' : 'regular'} className="h-6 w-6" />
              </button>
            ))}
            <span className="info-small ml-2">{formData.rating}/5</span>
          </div>
        </div>

        <div>
          <label htmlFor={`${fieldId}-content`} className="info-field-label">Your review *</label>
          <textarea
            id={`${fieldId}-content`}
            name="content"
            value={formData.content}
            onChange={handleChange}
            required
            rows={5}
            maxLength={1000}
            className="info-field resize-none"
            placeholder="How did TrailVerse help you plan or explore national parks? (at least 50 characters)"
          />
          <div className="info-small mt-2 flex items-center justify-between">
            <p>At least 50 characters</p>
            <p>{formData.content.length}/1000</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={loading || formData.content.length < 50 || !formData.name.trim()}
            className="tv-btn tv-btn--go disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                Submitting...
              </>
            ) : (
              initialData?._id ? 'Save changes' : 'Submit review'
            )}
          </button>

          {onCancel && (
            <button type="button" onClick={onCancel} className="tv-btn">Cancel</button>
          )}
        </div>

        <p className="info-small">Reviews are moderated before they appear on the site.</p>
      </form>
    </div>
  );
};

export default TestimonialForm;
