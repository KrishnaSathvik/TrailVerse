import Link from 'next/link';
import IconGlyph from '@/components/common/IconGlyph';
import TrailieAvatar from '@/components/plan-ai/TrailieAvatar';

const ASKS = ['3 days in Zion?', 'What about May?', 'Easy and moderate hikes', 'Save time for sunset photos'];
const DAYS = [
  'Watchman hike and riverside sunset',
  'An easier day inside Zion Canyon',
  'Canyon Overlook and flexible final light',
];
const TRIP_PROMPT = 'Plan 3 days in Zion in May with easy and moderate hikes. Save time for sunset photos.';

/** Four short questions flow through Trailie into one trip. */
export default function DemoFlow() {
  return (
    <div className="demo-flow">
      <h2 className="tv-h2">
        <span className="tv-soft">Start with a question.</span><br />
        Trailie makes it a trip.
      </h2>
      <div className="demo-flow__stage">
        <div className="demo-flow__asks">
          <ul>
            {ASKS.map((ask) => <li key={ask}>{ask}</li>)}
          </ul>
          {/* Starts at each question's right end (see trailie.css) and ends at Trailie. */}
          <svg aria-hidden="true" viewBox="0 0 147 262" width="147" height="262">
            <path d="M72 26C110 26 110 131 147 131" />
            <path d="M8 96C78 96 78 131 147 131" />
            <path d="M28 166C88 166 88 131 147 131" />
            <path d="M84 236C116 236 116 131 147 131" />
          </svg>
        </div>
        <div className="demo-flow__trailie">
          <TrailieAvatar className="!h-full !w-full" />
        </div>
        <article className="demo-flow__trip">
          <div className="tv-pic" style={{ aspectRatio: '2 / 1' }}>
            <img src="/trailie-demo/zion-canyon.webp" alt="Zion canyon walls at sunset" width={900} height={364} loading="lazy" decoding="async" />
          </div>
          <div className="demo-flow__trip-text">
            <h3 className="tv-h3">Zion National Park <span className="tv-soft">3 days in May</span></h3>
            <ol>
              {DAYS.map((day, index) => (
                <li key={day}><span>Day {index + 1}</span>{day}</li>
              ))}
            </ol>
            <Link href={`/plan-ai?entry=new-trip&ask=${encodeURIComponent(TRIP_PROMPT)}`} className="tv-btn tv-btn--go w-full !justify-between">
              Plan a trip like this
              <span className="tv-btn__arrow"><IconGlyph name="ArrowRight" className="h-5 w-5" /></span>
            </Link>
          </div>
        </article>
      </div>
    </div>
  );
}
