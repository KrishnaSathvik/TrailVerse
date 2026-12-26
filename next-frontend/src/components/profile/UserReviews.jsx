import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { Calendar, MessageSquare, Trash2 } from '@components/icons';
import { useAllParksLite } from '../../hooks/useParks';
import { parkToSlug } from '../../utils/parkSlug';
import DeleteConfirmationModal from './DeleteConfirmationModal';
import { ProfileEmpty } from './ProfilePanel';
import ProfileStars from './ProfileStars';
import RowsSkeleton from './RowsSkeleton';

const UserReviews = ({ reviews, isLoading, error, onRefresh }) => {
  const { data: allParksData, isLoading: parksLoading } = useAllParksLite(false);
  const parksData = allParksData?.data;
  const [deletingReview, setDeletingReview] = useState(null);

  // Create a mapping from parkCode to fullName
  const parkNameMap = useMemo(() => {
    if (!parksData) return {};
    return parksData.reduce((map, park) => {
      map[park.parkCode] = park.fullName;
      return map;
    }, {});
  }, [parksData]);


  const handleDeleteReview = (review) => {
    setDeletingReview(review);
  };

  const handleDeleteSuccess = () => {
    onRefresh();
    setDeletingReview(null);
  };

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric',
      year: 'numeric'
    });
  };

  if (isLoading || parksLoading) return <RowsSkeleton />;

  if (error) {
    return <ProfileEmpty icon={MessageSquare} iconColor="var(--error)" title="Error loading reviews">Unable to load your reviews. Please try again later.</ProfileEmpty>;
  }

  if (reviews.length === 0) {
    return (
      <ProfileEmpty icon={MessageSquare} iconColor="var(--icon-discovery)" title="No reviews yet">
        You haven&apos;t written any reviews yet. Visit a park and share your experience!
      </ProfileEmpty>
    );
  }

  return (
    <>
      <div className="profile-rows profile-rows--wide">
        {reviews.map((review) => (
          <article key={review._id} className="profile-review">
            <div className="profile-review__head">
              <div className="min-w-0">
                <Link
                  href={`/parks/${parkToSlug(parkNameMap[review.parkCode]) || review.parkCode}`}
                  className="tv-h3 hover:underline"
                >
                  {parkNameMap[review.parkCode] || review.parkName || `Park ${review.parkCode}`}
                </Link>
                <div className="profile-meta">
                  <ProfileStars rating={review.rating} />
                  <span><Calendar className="h-4 w-4" style={{ color: 'var(--icon-event)' }} aria-hidden="true" />Visited {review.visitYear || 'Unknown Year'}</span>
                  <span>Posted {formatDate(review.createdAt)}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteReview(review)}
                className="profile-icon"
                title="Delete review"
                aria-label="Delete review"
              >
                <Trash2 className="h-5 w-5" />
              </button>
            </div>
            <h3>{review.title}</h3>
            <p>{review.comment || review.content}</p>
            {review.helpfulVotes > 0 && (
              <p className="profile-meta">
                {review.helpfulVotes} {review.helpfulVotes === 1 ? 'person' : 'people'} found this helpful
              </p>
            )}
          </article>
        ))}
      </div>

      <DeleteConfirmationModal
        review={deletingReview}
        isOpen={!!deletingReview}
        onClose={() => setDeletingReview(null)}
        onSuccess={handleDeleteSuccess}
      />
    </>
  );
};

export default UserReviews;
