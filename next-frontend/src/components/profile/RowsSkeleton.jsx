/** Holds the room of a few rows while reviews or testimonials load. */
export default function RowsSkeleton() {
  return (
    <div className="profile-rows profile-rows--wide animate-pulse" aria-hidden="true">
      {[0, 1, 2].map((row) => (
        <div key={row} className="space-y-3">
          {['w-1/2', 'w-1/3', 'w-full'].map((width) => (
            <div key={width} className={`h-4 rounded-full ${width}`} style={{ backgroundColor: 'var(--skeleton)' }} />
          ))}
        </div>
      ))}
    </div>
  );
}
