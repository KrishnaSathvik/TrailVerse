'use client';

import React, { useMemo, useState } from 'react';
import {
  DIFFICULTY_ORDER,
  difficultyLabel,
  difficultyLevel,
  findDifficultyColumn,
  sortValue,
} from '@/lib/blogWidgets';

const chipStyle = (active) => ({
  padding: '0.3rem 0.85rem',
  borderRadius: '999px',
  fontSize: '0.85rem',
  fontWeight: 600,
  border: `1px solid ${active ? 'var(--accent-green)' : 'var(--border)'}`,
  backgroundColor: active ? 'var(--accent-green)' : 'var(--surface)',
  color: active ? 'white' : 'var(--text-primary)',
  cursor: 'pointer',
});

function compareCells(a, b) {
  const na = sortValue(a.text);
  const nb = sortValue(b.text);
  if (na !== null && nb !== null) return na - nb;
  if (na !== null) return -1;
  if (nb !== null) return 1;
  return a.text.localeCompare(b.text, 'en', { sensitivity: 'base' });
}

/**
 * {{tv:trails}}: the post's own table, with column sorting and, when the
 * table has a Difficulty column, easy / moderate / strenuous filters. The
 * cells are the post's text; nothing is fetched or added.
 */
export default function TrailTableWidget({ table }) {
  const [sort, setSort] = useState({ column: null, direction: 'asc' });
  const [level, setLevel] = useState('all');

  const difficultyColumn = useMemo(() => (table ? findDifficultyColumn(table.headers) : -1), [table]);
  const rows = useMemo(
    () => (table?.rows || []).map((cells, index) => ({
      cells,
      index,
      level: difficultyColumn >= 0 ? difficultyLevel(cells[difficultyColumn]?.text) : null,
    })),
    [table, difficultyColumn]
  );
  const levels = useMemo(
    () => DIFFICULTY_ORDER.filter((key) => rows.some((row) => row.level === key)),
    [rows]
  );

  const visible = useMemo(() => {
    const filtered = level === 'all' ? rows : rows.filter((row) => row.level === level);
    if (sort.column === null) return filtered;
    const sorted = [...filtered].sort((a, b) => {
      if (sort.column === difficultyColumn) {
        const diff = DIFFICULTY_ORDER.indexOf(a.level) - DIFFICULTY_ORDER.indexOf(b.level);
        if (diff) return diff;
      }
      return compareCells(a.cells[sort.column], b.cells[sort.column]) || a.index - b.index;
    });
    return sort.direction === 'desc' ? sorted.reverse() : sorted;
  }, [rows, level, sort, difficultyColumn]);

  if (!table) return null;

  const toggleSort = (column) => {
    setSort((prev) => (prev.column === column
      ? { column, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
      : { column, direction: 'asc' }));
  };

  const sticky = table.headers.length >= 3;

  return (
    <div className="tv-blog-widget tv-trail-table" style={{ margin: '2rem 0' }}>
      {levels.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2 mb-3" role="group" aria-label="Filter by difficulty">
          <span className="text-sm" style={{ color: 'var(--text-secondary)', marginRight: '0.25rem' }}>Show:</span>
          <button type="button" style={chipStyle(level === 'all')} aria-pressed={level === 'all'} onClick={() => setLevel('all')}>
            All
          </button>
          {levels.map((key) => (
            <button
              key={key}
              type="button"
              style={chipStyle(level === key)}
              aria-pressed={level === key}
              onClick={() => setLevel(key)}
            >
              {difficultyLabel(key)}
            </button>
          ))}
        </div>
      ) : null}
      <div className={sticky ? 'blog-table-wrap blog-table-wrap--sticky' : 'blog-table-wrap'} style={{ margin: 0 }}>
        <table className={sticky ? 'blog-table-sticky' : 'blog-table-scroll'}>
          <thead>
            <tr className="blog-table-header-row">
              {table.headers.map((header, column) => {
                const active = sort.column === column;
                const ariaSort = active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none';
                return (
                  <th key={column} aria-sort={ariaSort} scope="col">
                    <button
                      type="button"
                      onClick={() => toggleSort(column)}
                      title={`Sort by ${header.text}`}
                      style={{
                        all: 'unset',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                      }}
                    >
                      <span dangerouslySetInnerHTML={{ __html: header.html }} />
                      <span aria-hidden="true" style={{ opacity: active ? 1 : 0.35, fontSize: '0.75em' }}>
                        {active ? (sort.direction === 'asc' ? '▲' : '▼') : '↕'}
                      </span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.index}>
                {row.cells.map((cell, column) => (
                  <td key={column} dangerouslySetInnerHTML={{ __html: cell.html }} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 text-xs" style={{ color: 'var(--text-tertiary)' }}>
        {level === 'all'
          ? `${visible.length} ${visible.length === 1 ? 'trail' : 'trails'}. Tap a column heading to sort.`
          : `${visible.length} of ${rows.length} trails shown. Tap a column heading to sort.`}
      </div>
    </div>
  );
}
