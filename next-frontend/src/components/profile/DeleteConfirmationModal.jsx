import React, { useState } from 'react';
import Button from '../common/Button';
import { useToast } from '../../context/ToastContext';
import reviewService from '../../services/reviewService';
import ProfileDialog from './ProfileDialog';

const DeleteConfirmationModal = ({ review, isOpen, onClose, onSuccess }) => {
  const { showToast } = useToast();
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async () => {
    try {
      setIsDeleting(true);
      await reviewService.deleteReview(review._id);
      showToast('Review deleted successfully', 'success');
      onSuccess();
      onClose();
    } catch (error) {
      console.error('Error deleting review:', error);
      showToast(
        error.message || 'Failed to delete review',
        'error'
      );
    } finally {
      setIsDeleting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <ProfileDialog
      title="Delete Review"
      closeLabel="Close delete review dialog"
      onClose={onClose}
      closeDisabled={isDeleting}
      actions={(
        <>
          <Button onClick={onClose} disabled={isDeleting} variant="secondary" size="lg">Cancel</Button>
          <Button onClick={handleDelete} disabled={isDeleting} loading={isDeleting} variant="danger" size="lg">
            {isDeleting ? 'Deleting...' : 'Delete Review'}
          </Button>
        </>
      )}
    >
      <div className="acct-text !mb-0">
        <p>
          Are you sure you want to delete your review for{' '}
          <strong>{review?.parkName || `Park ${review?.parkCode}`}</strong>?
        </p>
        <p>This action cannot be undone. Your review and any associated photos will be permanently removed.</p>
      </div>
    </ProfileDialog>
  );
};

export default DeleteConfirmationModal;
