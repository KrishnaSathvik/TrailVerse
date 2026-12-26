'use client';

import { useState } from 'react';
import Link from 'next/link';
import Button from '@/components/common/Button';
import { Calendar, Clock, FileText, MessageCircle } from '@/components/icons';
import PageTop from '@/components/common/PageTop';
import { useTrips } from '@/hooks/useTrips';
import { logTripArchiveChanged } from '@/utils/analytics';
import { useToast } from '@/context/ToastContext';
import tripService from '@/services/tripService';
import { selectTravelerOwnedFormData } from '@/lib/formDataProvenance';
import { hasSavedItinerary, hasTripConversation, myTripDestination, myTripPreview, myTripTitle, selectMyTrips, tripConversationHref, tripRecordId, tripWorkspaceHref } from '@/lib/myTrips';

const PAGE_SIZE = 12;
const FILTERS = [['all', 'All'], ['saved', 'Saved trips'], ['conversations', 'Conversations'], ['archived', 'Archived']];
function dateLabel(value) {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime()) ? date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : null;
}

function TripCard({ trip, pending, onAction }) {
  const saved = hasSavedItinerary(trip);
  const destination = myTripDestination(trip);
  const updated = dateLabel(trip.updatedAt || trip.createdAt);
  const dates = selectTravelerOwnedFormData(trip.formData) || {};
  const startDate = dateLabel(dates.startDate);
  const endDate = dateLabel(dates.endDate);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(myTripTitle(trip));
  return (
    <article className="trip-row">
      <h2 className="tv-h3">{myTripTitle(trip)}</h2>
      {saved ? <p className="trip-row__text">{trip.plan.days.length}-day itinerary{destination ? ` · ${destination}` : ''}</p>
        : <p className="trip-row__text line-clamp-2">{myTripPreview(trip) || 'Resume your conversation with Trailie.'}</p>}
      <p className="profile-meta">
        <span>
          {saved
            ? <FileText className="h-4 w-4" style={{ color: 'var(--icon-trailie)' }} aria-hidden="true" />
            : <MessageCircle className="h-4 w-4" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />}
          {saved ? 'Saved itinerary' : 'Conversation'}{trip.status === 'archived' ? ' · Archived' : ''}</span>
        {saved && startDate && <span><Calendar className="h-4 w-4" style={{ color: 'var(--icon-event)' }} aria-hidden="true" />{startDate}{endDate ? ` — ${endDate}` : ''}</span>}
        {updated && <span><Clock className="h-4 w-4" style={{ color: 'var(--icon-travel)' }} aria-hidden="true" />Updated {updated}</span>}
      </p>
      {editing && <form className="trip-row__rename" onSubmit={async event => {
        event.preventDefault();
        if (await onAction('rename', trip, title.trim())) setEditing(false);
      }}>
        <label className="acct-field__label" htmlFor={`title-${tripRecordId(trip)}`}>Trip or conversation title</label>
        <input id={`title-${tripRecordId(trip)}`} type="text" value={title} onChange={event => setTitle(event.target.value)} maxLength={200} required className="acct-field" />
        <button type="submit" disabled={pending || !title.trim()} className="tv-btn tv-btn--go disabled:opacity-50">Save title</button>
        <button type="button" onClick={() => setEditing(false)} className="tv-btn">Cancel</button>
      </form>}
      <div className="trip-row__actions">
        {saved && <Link href={tripWorkspaceHref(trip)} className="tv-btn tv-btn--sm">Open trip</Link>}
        {(!saved || hasTripConversation(trip)) && <Link href={tripConversationHref(trip)} className="tv-btn tv-btn--sm">{saved ? 'Continue chat' : 'Resume conversation'}</Link>}
        <div className="trip-row__manage">
          {[
            ['rename', 'Rename'], ['share', 'Share'],
            [trip.status === 'archived' ? 'restore' : 'archive', trip.status === 'archived' ? 'Restore' : 'Archive'], ['delete', 'Delete'],
          ].map(([action, label]) => <button key={action} type="button" disabled={pending} onClick={() => action === 'rename' ? setEditing(true) : onAction(action, trip)}>{label}</button>)}
        </div>
      </div>
    </article>
  );
}

export default function MyTrips() {
  const { trips, loading, error, archiveTrip, restoreTrip, deleteTrip, refreshTrips } = useTrips();
  const { showToast } = useToast();
  const [kind, setKind] = useState('all');
  const archived = kind === 'archived';
  const [count, setCount] = useState(PAGE_SIZE);
  const [pending, setPending] = useState(null);
  const records = selectMyTrips(trips, { kind, archived });
  const visible = records.slice(0, count);
  const change = (setter, value) => { setter(value); setCount(PAGE_SIZE); };
  const action = async (type, trip, title) => {
    const id = tripRecordId(trip);
    if (type === 'delete' && !window.confirm(`Delete “${myTripTitle(trip)}” and its saved conversation? This cannot be undone.`)) return false;
    setPending(id);
    try {
      if (type === 'archive') await archiveTrip(id);
      if (type === 'restore') await restoreTrip(id);
      if (type === 'delete') await deleteTrip(id);
      if (type === 'rename') { await tripService.updateTripMetadata(id, { title }); await refreshTrips(); }
      if (type === 'share') {
        const response = await tripService.shareTrip(id);
        const shareId = response.shareId || response.data?.shareId;
        if (!shareId) throw new Error('Share link unavailable');
        const url = `${window.location.origin}/plan-ai/shared/${shareId}`;
        if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
        else {
          const field = document.createElement('textarea');
          field.value = url;
          document.body.appendChild(field);
          field.select();
          const copied = document.execCommand('copy');
          field.remove();
          if (!copied) throw new Error('Could not copy share link');
        }
      }
      if (type === 'archive' || type === 'restore' || type === 'delete') logTripArchiveChanged(type === 'delete' ? 'deleted' : type);
      showToast({ archive: 'Archived', restore: 'Restored', delete: 'Deleted', rename: 'Title updated', share: 'Share link copied' }[type], 'success');
      return true;
    } catch {
      showToast(`Could not ${type}. Please try again.`, 'error');
      return false;
    } finally { setPending(null); }
  };
  const emptyTitle = archived ? 'Nothing archived here yet'
      : kind === 'saved' ? 'No saved trips yet'
        : kind === 'conversations' ? 'No conversation-only history yet' : 'Your next trip starts here';
  const emptyText = kind === 'saved' ? 'When you create an itinerary with Trailie, it will appear here. Your earlier conversations are still available under All or Conversations.'
    : kind === 'conversations' ? 'Chats without a saved itinerary appear here. You can continue a saved trip’s chat from All or Saved trips.'
      : archived ? 'Use Archive on a card to move it here. Choose Restore to bring it back to your main list.'
        : 'Start planning with Trailie. Your saved trips and conversations will appear here.';

  let list;
  if (loading) {
    list = <p role="status" className="profile-wait">Loading your trips and conversations…</p>;
  } else if (error) {
    list = (
      <div role="alert" className="tv-panel">
        <h2 className="tv-h3">Could not load your trips</h2>
        <p className="trip-row__text mb-5">Please try again.</p>
        <Button onClick={refreshTrips}>Try again</Button>
      </div>
    );
  } else if (records.length === 0) {
    list = <section className="tv-panel"><h2 className="tv-h3">{emptyTitle}</h2><p className="trip-row__text">{emptyText}</p></section>;
  } else {
    list = (
      <>
        <p role="status" className="mb-4 text-[0.9375rem]" style={{ color: 'var(--text-tertiary)' }}>Showing {visible.length} of {records.length}</p>
        <div className="profile-rows profile-rows--wide">
          {visible.map(trip => <TripCard key={tripRecordId(trip)} trip={trip} pending={pending !== null} onAction={action} />)}
        </div>
        {count < records.length && <Button className="mt-8" size="lg" onClick={() => setCount(previous => previous + PAGE_SIZE)}>Load more ({records.length - count} remaining)</Button>}
      </>
    );
  }

  return <>
    <PageTop
      shell={false}
      read
      title="My Trips"
      description="Your trips and conversations with Trailie, all in one place."
      actions={<Link href="/plan-ai?entry=new-trip" className="tv-btn tv-btn--go">Plan with Trailie</Link>}
    />
    <div className="profile-body">
      <div className="profile-tabs">
        <div className="profile-tabs__row" role="group" aria-label="Filter trips and conversations">
          {FILTERS.map(([value, label]) => <button key={value} type="button" aria-pressed={kind === value} onClick={() => change(setKind, value)}
            className="tv-chip">{label} ({selectMyTrips(trips, { kind: value, archived: value === 'archived' }).length})</button>)}
        </div>
      </div>
      <div className="min-w-0">{list}</div>
    </div>
  </>;
}
