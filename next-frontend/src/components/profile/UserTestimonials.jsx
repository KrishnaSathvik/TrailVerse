import React, { useState, useEffect } from 'react';
import Image from 'next/image';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import testimonialService from '../../services/testimonialService';
import TestimonialForm from '../testimonials/TestimonialForm';
import { Award, CheckCircle, Clock, Edit, MapPin, Trash2 } from '@components/icons';
import { ProfileEmpty } from './ProfilePanel';
import ProfileStars from './ProfileStars';
import RowsSkeleton from './RowsSkeleton';

const UserTestimonials = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [testimonials, setTestimonials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingTestimonial, setEditingTestimonial] = useState(null);

  useEffect(() => {
    loadUserTestimonials();
    
    // Listen for custom events
    const handleOpenForm = () => {
      setShowForm(true);
    };
    
    const handleRefresh = () => {

      loadUserTestimonials();
    };
    
    window.addEventListener('openTestimonialForm', handleOpenForm);
    window.addEventListener('refreshTestimonials', handleRefresh);
    
    return () => {
      window.removeEventListener('openTestimonialForm', handleOpenForm);
      window.removeEventListener('refreshTestimonials', handleRefresh);
    };
  }, []);

  // Visibility-based refresh (polling removed for better performance - using WebSocket for real-time updates)
  useEffect(() => {
    if (!user) return;

    // Refresh when page becomes visible (user returns to tab)
    const handleVisibilityChange = () => {
      if (!document.hidden && user) {

        loadUserTestimonials();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [user]);

  const loadUserTestimonials = async () => {
    try {
      setLoading(true);
      // Get all testimonials for the current user
      const response = await testimonialService.getTestimonials({ 
        user: user?.id,
        limit: 50 
      });
      setTestimonials(response.data || []);
    } catch (error) {
      console.error('Error loading user testimonials:', error);
      showToast('Failed to load your testimonials', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = async () => {
    try {
      await loadUserTestimonials();
      showToast('Testimonials refreshed', 'success');
    } catch (error) {
      console.error('Error refreshing testimonials:', error);
      showToast('Failed to refresh testimonials', 'error');
    }
  };

  const handleDeleteTestimonial = async (testimonialId) => {
    if (!window.confirm('Are you sure you want to delete this testimonial?')) {
      return;
    }

    try {
      await testimonialService.deleteTestimonial(testimonialId);
      setTestimonials(testimonials.filter(t => t._id !== testimonialId));
      showToast('Testimonial deleted successfully', 'success');
    } catch (error) {
      showToast('Failed to delete testimonial', 'error');
    }
  };

  const handleEditTestimonial = (testimonial) => {
    setEditingTestimonial(testimonial);
    setShowForm(true);
  };

  const handleFormSuccess = () => {
    setShowForm(false);
    setEditingTestimonial(null);
    loadUserTestimonials();
  };

  const handleFormCancel = () => {
    setShowForm(false);
    setEditingTestimonial(null);
  };

  return (
    <div>
      {showForm && (
        <div className="mb-10">
          <h4 className="tv-h3 mb-4">
            {editingTestimonial ? 'Edit Testimonial' : 'Submit New Testimonial'}
          </h4>
          <TestimonialForm
            onSuccess={handleFormSuccess}
            onCancel={handleFormCancel}
            initialData={editingTestimonial}
          />
        </div>
      )}

      {loading ? (
        <RowsSkeleton />
      ) : testimonials.length === 0 ? (
        <ProfileEmpty as="h4" icon={Award} iconColor="var(--icon-travel)" title="No Testimonials Yet">
          Use the &quot;Submit Testimonial&quot; button above to share your National Parks experience with the community
        </ProfileEmpty>
      ) : (
        <>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <h3 className="tv-h3">Your Testimonials ({testimonials.length})</h3>
            <button type="button" onClick={handleRefresh} disabled={loading} className="tv-btn tv-btn--sm">Refresh</button>
          </div>

          <div className="profile-rows profile-rows--wide">
            {testimonials.map((testimonial) => (
              <article key={testimonial._id} className="profile-review">
                <div className="profile-review__head">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="profile-face">
                      {testimonial.avatar ? (
                        <Image src={testimonial.avatar} alt={testimonial.name} width={44} height={44} unoptimized />
                      ) : (
                        testimonial.name.charAt(0).toUpperCase()
                      )}
                    </span>
                    <div className="min-w-0">
                      <h4>{testimonial.name}</h4>
                      {testimonial.role && <p className="profile-meta !mt-0">{testimonial.role}</p>}
                    </div>
                  </div>
                  <div className="flex">
                    <button
                      type="button"
                      onClick={() => handleEditTestimonial(testimonial)}
                      className="profile-icon"
                      title="Edit testimonial"
                      aria-label="Edit testimonial"
                    >
                      <Edit className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTestimonial(testimonial._id)}
                      className="profile-icon"
                      title="Delete testimonial"
                      aria-label="Delete testimonial"
                    >
                      <Trash2 className="h-5 w-5" />
                    </button>
                  </div>
                </div>
                <p>&quot;{testimonial.content}&quot;</p>
                <div className="profile-meta">
                  <ProfileStars rating={testimonial.rating} />
                  {testimonial.parkName && <span><MapPin className="h-4 w-4" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />{testimonial.parkName}</span>}
                  <span className={testimonial.approved ? 'profile-good' : undefined}>
                    {testimonial.approved
                      ? <><CheckCircle className="h-4 w-4" style={{ color: 'var(--icon-success)' }} aria-hidden="true" />Published</>
                      : <><Clock className="h-4 w-4" style={{ color: 'var(--icon-event)' }} aria-hidden="true" />Pending Review</>}
                  </span>
                  {testimonial.featured && <span className="profile-good"><Award className="h-4 w-4" style={{ color: 'var(--icon-travel)' }} aria-hidden="true" />Featured</span>}
                  <span>Submitted {new Date(testimonial.submittedAt).toLocaleDateString()}</span>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

export default UserTestimonials;
