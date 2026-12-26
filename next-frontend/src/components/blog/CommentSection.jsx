import React, { useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import commentService, { getCommentRequestErrorMessage } from '../../services/commentService';
import { getBestAvatar } from '../../utils/avatarGenerator';
import { ThumbsUp, Reply, Trash2, MessageSquare, Lock, X } from '@components/icons';

const LOGIN_PROMPT_MESSAGE = 'Sign in to post a comment';

function currentUserId(user) {
  return user?._id || user?.id || null;
}

function userLikedComment(comment, user) {
  const uid = String(currentUserId(user) || '');
  if (!uid) return false;
  return (comment.likes || []).some((id) => String(id) === uid);
}

function updateCommentTree(comments, commentId, updater) {
  return comments.map((comment) => {
    if (String(comment._id) === String(commentId)) {
      return updater(comment);
    }
    if (comment.replies?.length) {
      return {
        ...comment,
        replies: updateCommentTree(comment.replies, commentId, updater),
      };
    }
    return comment;
  });
}

function removeFromCommentTree(comments, commentId) {
  return comments
    .filter((c) => String(c._id) !== String(commentId))
    .map((c) => ({
      ...c,
      replies: c.replies ? removeFromCommentTree(c.replies, commentId) : [],
    }));
}

const CommentSection = ({
  postId,
  comments: initialComments = [],
}) => {
  const { user, isAuthenticated, showLoginPrompt } = useAuth();
  const { showToast } = useToast();
  const [comments, setComments] = useState(initialComments);
  const [newComment, setNewComment] = useState('');
  const [replyTo, setReplyTo] = useState(null); // { id, userName }
  const [submitting, setSubmitting] = useState(false);
  const replyTextareaRef = useRef(null);
  const commentFieldId = useId();

  useEffect(() => {
    if (!initialComments.length && postId) {
      fetchComments();
    }
  }, [postId, initialComments.length]);

  useEffect(() => {
    if (replyTo && replyTextareaRef.current) {
      replyTextareaRef.current.focus();
    }
  }, [replyTo]);

  const fetchComments = async () => {
    try {
      const data = await commentService.getComments(postId);
      setComments(data);
    } catch (error) {
      console.error('Error fetching comments:', error);
      showToast(
        getCommentRequestErrorMessage(error, 'Failed to load comments'),
        'error'
      );
    }
  };

  const promptSignIn = (message = LOGIN_PROMPT_MESSAGE) => {
    showLoginPrompt(message);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!isAuthenticated) {
      promptSignIn();
      return;
    }

    const content = newComment.trim();
    if (!content) return;

    setSubmitting(true);
    try {
      const comment = await commentService.createComment(
        postId,
        content,
        replyTo?.id || null
      );

      if (replyTo?.id) {
        setComments((prev) =>
          updateCommentTree(prev, replyTo.id, (parent) => ({
            ...parent,
            replies: [...(parent.replies || []), { ...comment, replies: [] }],
          }))
        );
        setReplyTo(null);
      } else {
        setComments((prev) => [{ ...comment, replies: [] }, ...prev]);
      }

      setNewComment('');
      showToast(replyTo ? 'Reply posted!' : 'Comment posted successfully!', 'success');
    } catch (error) {
      showToast(
        getCommentRequestErrorMessage(error, 'Failed to post comment'),
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (commentId) => {
    if (!window.confirm('Delete this comment?')) return;

    try {
      await commentService.deleteComment(commentId);
      setComments((prev) => removeFromCommentTree(prev, commentId));
      if (replyTo && String(replyTo.id) === String(commentId)) {
        setReplyTo(null);
      }
      showToast('Comment deleted successfully', 'success');
    } catch (error) {
      showToast(
        getCommentRequestErrorMessage(error, 'Failed to delete comment'),
        'error'
      );
    }
  };

  const handleLike = async (commentId) => {
    if (!isAuthenticated) {
      promptSignIn('Sign in to like comments');
      return;
    }

    try {
      const updatedComment = await commentService.likeComment(commentId);
      setComments((prev) =>
        updateCommentTree(prev, commentId, (existing) => ({
          ...existing,
          ...updatedComment,
          replies: updatedComment.replies?.length
            ? updatedComment.replies
            : existing.replies || [],
        }))
      );
    } catch (error) {
      showToast(
        getCommentRequestErrorMessage(error, 'Failed to like comment'),
        'error'
      );
    }
  };

  const startReply = (comment) => {
    if (!isAuthenticated) {
      promptSignIn('Sign in to reply');
      return;
    }
    setReplyTo({ id: comment._id, userName: comment.userName });
  };

  const cancelReply = () => setReplyTo(null);

  const label = `Comment${comments.length > 0 ? ` · ${comments.length}` : ''}`;

  return (
    <div>
      {isAuthenticated ? (
        <form onSubmit={handleSubmit}>
          <label htmlFor={commentFieldId} className="tv-h3 block">{label}</label>
          {replyTo && (
            <div className="mt-2 flex items-center justify-between gap-2 text-[0.9375rem]" style={{ color: 'var(--text-secondary)' }}>
              <span>
                Replying to <strong className="font-medium" style={{ color: 'var(--text-primary)' }}>{replyTo.userName}</strong>
              </span>
              <button
                type="button"
                onClick={cancelReply}
                className="inline-flex min-h-11 items-center gap-1.5 hover:text-[var(--text-primary)]"
                aria-label="Cancel reply"
              >
                <X className="h-4 w-4" />
                Cancel
              </button>
            </div>
          )}
          <textarea
            id={commentFieldId}
            ref={replyTextareaRef}
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            placeholder={replyTo ? `Reply to ${replyTo.userName}…` : 'Share your thoughts...'}
            rows={4}
            maxLength={500}
            className="article-field my-3 resize-y"
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-[0.9375rem]" style={{ color: 'var(--text-tertiary)' }}>
              {newComment.length}/500
            </span>
            <button
              type="submit"
              disabled={submitting || !newComment.trim()}
              className="tv-btn tv-btn--sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Posting...' : replyTo ? 'Post reply' : 'Post comment'}
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="tv-h3">{label}</p>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <p style={{ color: 'var(--text-secondary)' }}>Sign in to join the discussion</p>
            <button type="button" onClick={() => promptSignIn()} className="tv-btn tv-btn--sm">
              <Lock className="h-4 w-4" style={{ color: 'var(--icon-travel)' }} aria-hidden="true" />
              Sign in to comment
            </button>
          </div>
        </>
      )}

      {comments.length === 0 ? (
        <p className="mt-4 flex items-center gap-2 text-[0.9375rem]" style={{ color: 'var(--text-tertiary)' }}>
          <MessageSquare className="h-5 w-5" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
          No comments yet.
        </p>
      ) : (
        <div className="mt-6">
          {comments.map((comment) => (
            <Comment
              key={comment._id}
              comment={comment}
              user={user}
              onReply={startReply}
              onDelete={handleDelete}
              onLike={handleLike}
              activeReplyId={replyTo?.id}
            />
          ))}
        </div>
      )}
    </div>
  );
};

const Comment = ({
  comment,
  user,
  onReply,
  onDelete,
  onLike,
  isReply = false,
  activeReplyId = null,
}) => {
  const liked = userLikedComment(comment, user);
  const canDelete =
    String(currentUserId(user) || '') === String(comment.user?._id || comment.user || '') ||
    user?.role === 'admin';
  const isActiveReplyTarget = activeReplyId && String(activeReplyId) === String(comment._id);

  return (
    <div className={`flex gap-3 sm:gap-4 ${isReply ? 'pt-5' : 'border-t border-[var(--border)] py-5'}`}>
      <img
        src={comment.user?.avatar || getBestAvatar(comment.user || { userName: comment.userName }, {}, 'travel')}
        alt={comment.userName}
        className="h-10 w-10 flex-shrink-0 rounded-full"
      />
      <div className="min-w-0 flex-1">
        <h4 className="font-medium" style={{ color: 'var(--text-primary)' }}>
          {comment.userName}
        </h4>
        <p className="mt-1 break-words" style={{ color: 'var(--text-secondary)' }}>
          {comment.content}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 text-[0.9375rem]" style={{ color: 'var(--text-tertiary)' }}>
          <span className="tabular-nums">
            {new Date(comment.createdAt).toLocaleDateString()}
          </span>

          <button
            type="button"
            onClick={() => onLike(comment._id)}
            aria-pressed={liked}
            aria-label={liked ? 'Unlike comment' : 'Like comment'}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 hover:text-[var(--text-primary)]"
            style={liked ? { color: 'var(--link)' } : undefined}
          >
            <ThumbsUp className="h-4 w-4" weight={liked ? 'fill' : 'regular'} />
            {(comment.likes?.length > 0) && <span>{comment.likes.length}</span>}
          </button>

          {!isReply && (
            <button
              type="button"
              onClick={() => onReply(comment)}
              aria-label={`Reply to ${comment.userName}`}
              className="inline-flex min-h-11 items-center gap-1.5 hover:text-[var(--text-primary)]"
              style={isActiveReplyTarget ? { color: 'var(--link)' } : undefined}
            >
              <Reply className="h-4 w-4" />
              <span>Reply</span>
            </button>
          )}

          {canDelete && (
            <button
              type="button"
              onClick={() => onDelete(comment._id)}
              aria-label="Delete comment"
              className="inline-flex min-h-11 items-center gap-1.5 hover:text-[var(--error-red)]"
            >
              <Trash2 className="h-4 w-4" />
              <span className="hidden sm:inline">Delete</span>
            </button>
          )}
        </div>

        {comment.replies?.length > 0 && comment.replies.map((reply) => (
          <Comment
            key={reply._id}
            comment={reply}
            user={user}
            onReply={onReply}
            onDelete={onDelete}
            onLike={onLike}
            isReply
            activeReplyId={activeReplyId}
          />
        ))}
      </div>
    </div>
  );
};

export default CommentSection;
