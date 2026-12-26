import { Fragment } from 'react';
import { ChevronLeft, ChevronRight } from '@components/icons';

/** The current page with its neighbors on wide screens, and what fits one phone row on narrow ones. */
function pageNumbers(page, totalPages) {
  const all = Array.from({ length: totalPages }, (_, i) => i + 1);
  if (totalPages <= 4) return { wide: all, narrow: all };
  const neighbor = page === 1 ? 2 : page === totalPages ? totalPages - 1 : page;
  return {
    wide: all.filter((n) => n === 1 || n === totalPages || Math.abs(n - page) <= 1),
    narrow: all.filter((n) => n === 1 || n === totalPages || n === page || n === neighbor),
  };
}

/** Pages of a list: arrow, numbers, arrow. One centered row on phones. */
export default function BrowsePager({ page, totalPages, onPageChange, disabled = false, summary }) {
  if (totalPages <= 1) return null;
  const { wide, narrow } = pageNumbers(page, totalPages);
  const hasGapBefore = (list, number) => list.includes(number) && number > 1 && !list.includes(number - 1);

  return (
    <div className="browse-pager">
      {summary && <p className="browse-note">{summary}</p>}
      <nav className="browse-pager__nav" aria-label="Pages">
        <button
          type="button"
          className="tv-btn tv-btn--sm browse-pager__step"
          aria-label="Previous page"
          onClick={() => onPageChange(page - 1)}
          disabled={disabled || page <= 1}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span>Previous</span>
        </button>
        <div className="browse-pager__numbers">
          {wide.map((number) => (
            <Fragment key={number}>
              {hasGapBefore(wide, number) && <span className="browse-pager__gap browse-pager__wide" aria-hidden="true">…</span>}
              {hasGapBefore(narrow, number) && <span className="browse-pager__gap browse-pager__narrow" aria-hidden="true">…</span>}
              <button
                type="button"
                className={narrow.includes(number) ? undefined : 'browse-pager__wide'}
                aria-label={`Page ${number}`}
                onClick={() => onPageChange(number)}
                disabled={disabled}
                aria-current={number === page ? 'page' : undefined}
              >
                {number}
              </button>
            </Fragment>
          ))}
        </div>
        <button
          type="button"
          className="tv-btn tv-btn--sm browse-pager__step"
          aria-label="Next page"
          onClick={() => onPageChange(page + 1)}
          disabled={disabled || page >= totalPages}
        >
          <span>Next</span>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </nav>
    </div>
  );
}
