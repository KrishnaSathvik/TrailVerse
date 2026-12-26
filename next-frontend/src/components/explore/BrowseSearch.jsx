import { Search, X } from '@components/icons';

/** Large search field at the top of Explore and Events. */
export default function BrowseSearch({ type = 'text', label, value, onChange, placeholder }) {
  return (
    <div className="browse-search">
      <Search className="h-5 w-5 shrink-0" aria-hidden="true" />
      <input
        type={type}
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
      />
      {value && (
        <button type="button" aria-label="Clear search" onClick={() => onChange('')}>
          <X className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}
