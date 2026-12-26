import Link from 'next/link';

export default function ParkNotFound() {
  return (
    <div className="public-shell shell-read tv-section min-h-[60vh]">
      <h1 className="tv-h1">404</h1>
      <h2 className="tv-h2 tv-soft">Park Not Found</h2>
      <p className="tv-lead mt-5">
        We couldn&apos;t find that park. It may have moved or the URL might be incorrect.
      </p>
      <Link href="/explore" className="tv-btn tv-btn--go mt-8">
        Browse All Parks
      </Link>
    </div>
  );
}
