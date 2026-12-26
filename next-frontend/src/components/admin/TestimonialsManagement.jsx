'use client';

import React, { useState, useEffect } from 'react';
import { useToast } from '@/context/ToastContext';
import api from '@/services/api';
import { Calendar, MapPin, MessageSquare, Star } from '@components/icons';
import {
  AdminSearchInput,
  AdminTabs,
  AdminEmptyState,
  AdminSection,
  AdminBadge,
  AdminDialog,
  AdminLoading,
} from '@components/admin/AdminUI';

const TestimonialsManagement = ({ embedded = false, refreshKey = 0, onStatsChange }) => {
  const { showToast } = useToast();
  const [testimonials, setTestimonials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all'); // all, pending, approved, featured
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTestimonial, setSelectedTestimonial] = useState(null);
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    fetchTestimonials();
  }, [refreshKey]);

  const fetchTestimonials = async () => {
    try {
      setLoading(true);
      // Single fetch with no approved filter — gets ALL testimonials
      const response = await api.get('/testimonials?approved=&limit=200');
      setTestimonials(response.data.data || []);
    } catch (error) {
      console.error('Error fetching testimonials:', error);
      showToast('Failed to load testimonials', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (id) => {
    try {
      await api.put(`/testimonials/${id}/approve`);
      showToast('Testimonial approved successfully', 'success');
      fetchTestimonials();
      onStatsChange?.();
    } catch (error) {
      console.error('Error approving testimonial:', error);
      showToast('Failed to approve testimonial', 'error');
    }
  };

  const handleReject = async (id) => {
    try {
      await api.delete(`/testimonials/${id}`);
      showToast('Testimonial rejected and deleted', 'success');
      fetchTestimonials();
      onStatsChange?.();
    } catch (error) {
      console.error('Error rejecting testimonial:', error);
      showToast('Failed to reject testimonial', 'error');
    }
  };

  const handleFeature = async (id, featured) => {
    try {
      await api.put(`/testimonials/${id}/feature`, { featured: !featured });
      showToast(featured ? 'Testimonial unfeatured' : 'Testimonial featured', 'success');
      fetchTestimonials();
      onStatsChange?.();
    } catch (error) {
      console.error('Error toggling feature:', error);
      showToast('Failed to update testimonial', 'error');
    }
  };

  const filteredTestimonials = testimonials.filter(testimonial => {
    const matchesFilter =
      filter === 'all' ||
      (filter === 'pending' && !testimonial.approved) ||
      (filter === 'approved' && testimonial.approved) ||
      (filter === 'featured' && testimonial.featured);

    const matchesSearch =
      testimonial.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      testimonial.content.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (testimonial.parkName && testimonial.parkName.toLowerCase().includes(searchTerm.toLowerCase()));

    return matchesFilter && matchesSearch;
  });

  const getStatusBadge = (testimonial) => {
    if (testimonial.featured) return <AdminBadge tone="featured">Featured</AdminBadge>;
    if (testimonial.approved) return <AdminBadge tone="success">Approved</AdminBadge>;
    return <AdminBadge tone="warning">Pending</AdminBadge>;
  };

  const renderStars = (rating) => (
    <span className="flex gap-0.5" role="img" aria-label={`${rating}/5`}>
      {Array.from({ length: 5 }, (_, i) => (
        <Star
          key={i}
          className="h-4 w-4"
          weight={i < rating ? 'fill' : 'regular'}
          style={{ color: i < rating ? 'var(--icon-travel)' : 'var(--text-tertiary)' }}
        />
      ))}
    </span>
  );

  const renderDecision = (testimonial, onDone) => (testimonial.approved ? (
    <button
      type="button"
      onClick={() => {
        handleFeature(testimonial._id, testimonial.featured);
        onDone?.();
      }}
      className="tv-btn tv-btn--sm"
    >
      {testimonial.featured ? 'Unfeature' : 'Feature'}
    </button>
  ) : (
    <>
      <button
        type="button"
        onClick={() => {
          handleApprove(testimonial._id);
          onDone?.();
        }}
        className="tv-btn tv-btn--sm tv-btn--go"
      >
        Approve
      </button>
      <button
        type="button"
        onClick={() => {
          handleReject(testimonial._id);
          onDone?.();
        }}
        className="tv-btn tv-btn--sm admin-danger"
      >
        Reject
      </button>
    </>
  ));

  const filterTabs = [
    { id: 'all', label: 'All', count: testimonials.length },
    { id: 'pending', label: 'Pending', count: testimonials.filter((t) => !t.approved).length },
    { id: 'approved', label: 'Approved', count: testimonials.filter((t) => t.approved && !t.featured).length },
    { id: 'featured', label: 'Featured', count: testimonials.filter((t) => t.featured).length },
  ];

  if (loading) {
    return <AdminLoading label="Loading testimonials…" />;
  }

  return (
    <div>
      {!embedded && (
        <div className="mb-5">
          <h2 className="tv-h3">Testimonials</h2>
          <p className="admin-meta">Review and manage user stories</p>
        </div>
      )}

      <div className="mb-8 grid gap-3 min-[1280px]:grid-cols-[minmax(0,1fr)_auto]">
        <AdminSearchInput
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search by name, park, or quote…"
        />
        <AdminTabs tabs={filterTabs} active={filter} onChange={setFilter} />
      </div>

      <AdminSection title={`${filteredTestimonials.length} result${filteredTestimonials.length === 1 ? '' : 's'}`}>
        {filteredTestimonials.length === 0 ? (
          <AdminEmptyState
            icon={MessageSquare}
            title="No testimonials found"
            description={searchTerm ? 'Try a different search term.' : 'Nothing matches this filter yet.'}
          />
        ) : (
          filteredTestimonials.map((testimonial) => (
            <div
              key={testimonial._id}
              className="admin-row grid gap-x-8 gap-y-3 min-[761px]:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] min-[1280px]:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]"
            >
              <div className="flex items-start gap-3">
                <span className="admin-initial" aria-hidden="true">{testimonial.name.charAt(0)}</span>
                <div className="min-w-0">
                  <h4 className="font-medium">{testimonial.name}</h4>
                  <p className="admin-meta">{testimonial.role}</p>
                </div>
              </div>

              <div className="min-w-0">
                <div className="admin-meta mb-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                  {getStatusBadge(testimonial)}
                  {renderStars(testimonial.rating)}
                  {testimonial.parkName && <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />{testimonial.parkName}</span>}
                  <span className="inline-flex items-center gap-1.5"><Calendar className="h-4 w-4" style={{ color: 'var(--icon-event)' }} aria-hidden="true" />{new Date(testimonial.submittedAt).toLocaleDateString()}</span>
                </div>
                <p className="break-words leading-relaxed">{testimonial.content}</p>
              </div>

              <div className="flex flex-wrap items-start gap-2 min-[761px]:col-start-2 min-[1280px]:col-start-3 min-[1280px]:w-56 min-[1280px]:justify-end">
                {renderDecision(testimonial)}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTestimonial(testimonial);
                    setShowModal(true);
                  }}
                  className="tv-btn tv-btn--sm"
                >
                  View Details
                </button>
              </div>
            </div>
          ))
        )}
      </AdminSection>

      {showModal && selectedTestimonial && (
        <AdminDialog title="Testimonial Details" onClose={() => setShowModal(false)}>
          <div className="flex items-center gap-3">
            <span className="admin-initial" aria-hidden="true">{selectedTestimonial.name.charAt(0)}</span>
            <div className="min-w-0">
              <h4 className="font-medium">{selectedTestimonial.name}</h4>
              <p className="admin-meta">{selectedTestimonial.role}</p>
            </div>
          </div>

          <div className="admin-meta mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {renderStars(selectedTestimonial.rating)}
            <span>{selectedTestimonial.rating}/5</span>
            {selectedTestimonial.parkName && <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />{selectedTestimonial.parkName}</span>}
          </div>

          <h5 className="mt-5 font-medium">Testimonial Content:</h5>
          <p className="mt-1 break-words leading-relaxed">{selectedTestimonial.content}</p>

          <div className="admin-facts mt-5">
            <div>
              <span>Submitted:</span>
              <p>{new Date(selectedTestimonial.submittedAt).toLocaleString()}</p>
            </div>
            {selectedTestimonial.approvedAt && (
              <div>
                <span>Approved:</span>
                <p>{new Date(selectedTestimonial.approvedAt).toLocaleString()}</p>
              </div>
            )}
          </div>

          <div className="admin-dialog__actions">
            {renderDecision(selectedTestimonial, () => setShowModal(false))}
          </div>
        </AdminDialog>
      )}
    </div>
  );
};

export default TestimonialsManagement;
