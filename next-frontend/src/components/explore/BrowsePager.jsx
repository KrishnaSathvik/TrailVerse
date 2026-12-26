import { ChevronLeft, ChevronRight } from '@components/icons';

/** Page numbers as pills: first, last and the pages around the current one. */
export default function BrowsePager({ page, totalPages, onPageChange, disabled = false, summary }) {
  if (totalPages <= 1) return null;
  const numbers = Array.from({ length: totalPages }, (_, i) => i + 1);

  return (
    <div className="browse-pager">
      {summary && <p className="browse-note">{summary}</p>}
      <nav className="browse-pager__nav" aria-label="Pages">
        <button
          type="button"
          className="tv-btn tv-btn--sm"
          onClick={() => onPageChange(page - 1)}
          disabled={disabled || page <= 1}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Previous
        </button>
        <div className="browse-pager__numbers">
          {numbers.map((number) => {
            if (number === 1 || number === totalPages || Math.abs(number - page) <= 1) {
              return (
                <button
                  key={number}
                  type="button"
                  onClick={() => onPageChange(number)}
                  disabled={disabled}
                  aria-current={number === page ? 'page' : undefined}
                >
                  {number}
                </button>
              );
            }
            if (Math.abs(number - page) === 2) return <span key={number} className="browse-note">…</span>;
            return null;
          })}
        </div>
        <button
          type="button"
          className="tv-btn tv-btn--sm"
          onClick={() => onPageChange(page + 1)}
          disabled={disabled || page >= totalPages}
        >
          Next
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </nav>
    </div>
  );
}
