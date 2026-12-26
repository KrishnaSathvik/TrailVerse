'use client';

import { Mountain, Plus } from '@components/icons';
import { compareParkName } from '@/lib/compareFacts';
import { stateListLabel } from '@/utils/stateNames';
import { ComparePhoto } from './CompareTable';

/** What Compare shows until there are two parks: the park already picked and an open spot. */
export default function CompareStart({ parks, isLoading, onAdd, onRemove }) {
  return (
    <div className="cmp cmp--start" style={{ '--n': 2 }}>
      <div className="cmp-row cmp-photos">
        <div className="cmp-label cmp-key" role="status">
          {isLoading ? (
            <p>Loading comparison…</p>
          ) : (
            <>
              <Mountain className="mb-2 h-5 w-5" style={{ color: 'var(--icon-nature)' }} aria-hidden="true" />
              <p><b>{parks.length === 1 ? 'Add one more park to compare' : 'Select at least 2 parks to compare'}</b></p>
              <p>{parks.length === 1 ? 'Add one more park to unlock side-by-side comparison' : 'Click the + button above to add parks'}</p>
            </>
          )}
        </div>
        {[0, 1].map((slot) => {
          const park = parks[slot];
          if (isLoading) return <div key={slot} className="tv-pic cmp-photo animate-pulse motion-reduce:animate-none" aria-hidden="true" />;
          if (!park) {
            return (
              <button key={slot} type="button" className="cmp-photo cmp-slot" onClick={onAdd}>
                <Plus className="h-6 w-6" aria-hidden />
                Add park
              </button>
            );
          }
          return (
            <div key={park.parkCode}>
              <ComparePhoto park={park} onRemove={onRemove} />
              <h3 className="tv-h3 mt-4">
                {compareParkName(park.fullName)} <span className="tv-soft">{stateListLabel(park.states)}</span>
              </h3>
            </div>
          );
        })}
      </div>
    </div>
  );
}
