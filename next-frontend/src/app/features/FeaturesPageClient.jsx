import Link from 'next/link';
import IconGlyph from '@/components/common/IconGlyph';
import InfoPageHeader from '@/components/info/InfoPageHeader';
import { InfoChapter, InfoChapters, InfoEnd, InfoRow } from '@/components/info/InfoLayout';

const outcomeSections = [
  {
    id: 'choose-a-park',
    category: 'Choose the right park',
    description: 'Search and filter on Explore, browse by activity on Explore by Activity, then compare finalists before you book.',
    items: [
      {
        icon: 'MapPin',
        title: 'Park Explorer with Filters',
        description: 'Search the full NPS catalog on Explore with state filters and a National Parks toggle. Every park page pulls together photos, weather, alerts, and reviews.',
        benefits: ['State & search filters', 'Rich park pages', 'Browse by topic', 'Activity browse hub'],
      },
      {
        icon: 'Globe',
        title: 'Interactive Map',
        description: 'See parks, campgrounds, and places on one map. Click any marker for a preview or open the full park page.',
        benefits: ['Nationwide markers', 'Park name search', 'Campground & place layers', 'Park detail links'],
      },
      {
        icon: 'ArrowsLeftRight',
        title: 'Park Comparison Tool',
        description: 'Compare up to four parks side by side on fees, crowds, weather, parking, and activities.',
        benefits: ['Up to 4 parks', 'Side-by-side metrics', 'Popular matchups', 'Decision support'],
      },
    ],
  },
  {
    id: 'conditions',
    category: 'Check available conditions',
    description: 'Check available forecasts and official alerts, then confirm critical details with the park before leaving.',
    items: [
      {
        icon: 'Cloud',
        title: 'Real-Time Weather & Alerts',
        description: 'Current conditions and 5-day forecasts from OpenWeather, plus official NPS alerts for closures, safety warnings, and conditions.',
        benefits: ['Current conditions', '5-day forecasts', 'NPS alerts', 'Safety warnings'],
      },
      {
        icon: 'Calendar',
        title: 'Live NPS Events',
        description: 'Browse ranger programs, tours, and special events pulled from National Park Service data.',
        benefits: ['Ranger programs', 'Month & category filters', 'Bookmark on this device', 'Official NPS links'],
      },
    ],
  },
  {
    id: 'itinerary',
    category: 'Build your itinerary with Trailie',
    description: 'Turn a rough trip idea into a practical day-by-day plan. Guests get 5 completed Trailie messages in a 48-hour window. Plan U.S. park and city trips with relevant research when available; sign in for saved trips and history.',
    items: [
      {
        icon: 'Bot',
        title: 'One Trailie assistant',
        description: 'One Trailie assistant for every message — quick tips and structured day-by-day itineraries alike. No model toggles required.',
        benefits: ['5 guest messages / 48 hours', 'No model selection needed', 'Streaming when signed in', 'Trip history when signed in'],
      },
      {
        icon: 'Route',
        title: 'Trailie day-by-day itineraries',
        description: 'Trailie builds day-by-day U.S. trip plans around your dates, budget, group size, fitness level, and interests. Coverage is strongest for NPS parks; broader destinations depend on available sources.',
        benefits: ['Personalized preferences', 'Pace & budget preferences', 'Day-by-day structure', 'Broader U.S. destinations'],
      },
      {
        icon: 'Mountain',
        title: 'Live NPS data in Trailie',
        description: 'Trailie can look up park details, closures, events, weather, and other relevant information. Available sources vary by destination; confirm essential arrangements before traveling.',
        benefits: ['NPS park information', 'Relevant web research', 'U.S. destination planning', 'Available visitor center hours'],
      },
      {
        icon: 'ArchiveRestore',
        title: 'My Trips & Conversations',
        description: 'Find saved itineraries and previous conversations in My Trips. Open a trip, continue planning, or archive it for later.',
        benefits: ['Auto-save when signed in', 'Archive & restore', 'Saved conversation history', 'Organized by trip'],
      },
      {
        icon: 'Microphone',
        title: 'Talk to Trailie (Voice)',
        description: 'Hands-free voice planning on most pages. Ask about weather, alerts, park picks, or comparisons — Trailie uses live NPS tools while you browse.',
        benefits: ['Hands-free on site', 'Park details & search', 'Compare & events tools', '3 guest sessions / 24 hours'],
      },
    ],
  },
  {
    id: 'save-and-share',
    category: 'Save, export, and share',
    description: 'Keep your plan usable offline and easy to share with travel companions.',
    items: [
      {
        icon: 'GripVertical',
        title: 'Itinerary Workspace',
        description: 'Open a saved trip to view its day-by-day itinerary and map. Add or remove days, add places by name, and move stops between days.',
        benefits: ['Itinerary & map views', 'Add places by name', 'Move stops between days', 'Add or remove days'],
      },
      {
        icon: 'Download',
        title: 'PDF Export',
        description: 'Download a generated itinerary as a printable PDF for offline reference on the road.',
        benefits: ['Print-ready format', 'Day-by-day layout', 'Offline reference', 'One-click export'],
      },
      {
        icon: 'Share2',
        title: 'Trip Sharing',
        description: 'Generate a public share link from a saved trip so friends can view your plan without signing in.',
        benefits: ['Public share URLs', 'No login to view', 'Itinerary & chat visible', 'Account required to share'],
      },
    ],
  },
  {
    id: 'park-journey',
    category: 'Track your park journey',
    description: 'Save favorites, log visits, and learn from real traveler reviews.',
    items: [
      {
        icon: 'Heart',
        title: 'Favorites & Collections',
        description: 'Save parks and blog posts to your profile. Bookmark events on the Events page for quick access on this device.',
        benefits: ['Favorite parks', 'Saved blog posts', 'Visited parks tracker', 'Organized profile'],
      },
      {
        icon: 'CheckCircle',
        title: 'Visited Parks Tracker',
        description: 'Mark parks visited with dates and notes to build your personal park passport.',
        benefits: ['Mark parks visited', 'Add visit dates', 'Memory notes', 'Progress tracking'],
      },
      {
        icon: 'Star',
        title: 'Photo Reviews & Guides',
        description: 'Read and write park reviews with photos, plus browse expert guides and blog categories.',
        benefits: ['Photo reviews', 'Star ratings', 'Travel guides', 'Community tips'],
      },
      {
        icon: 'Globe',
        title: 'Installable Web App',
        description: 'Install TrailVerse for app-like access. Some assets and park data may be cached, but chat, account requests, and current conditions need a connection. Download your itinerary before traveling.',
        benefits: ['Install on device', 'Limited local caching', 'Online account features', 'App-like experience'],
      },
    ],
  },
];

const alsoAvailable = [
  {
    icon: 'MessageSquare',
    title: 'TrailVerse for ChatGPT',
    description: 'Use eight tools inside ChatGPT to plan trips, find NPS sites, events and things to do, compare parks, check live conditions, and get booking links. Planning can use relevant web evidence beyond the NPS catalog. No TrailVerse account is required.',
    href: 'https://chatgpt.com/plugins/plugin_asdk_app_69e9c67943c08191a37c464b803ebdbe',
    cta: 'Open in ChatGPT',
    benefits: ['8 MCP tools (NPS-focused)', 'Multi-turn planning', 'Live NPS catalog data', 'Broader planning when evidence is available'],
  },
  {
    icon: 'Bot',
    title: 'Trailie plugin for Claude',
    description: 'Add the Trailie plugin to Claude for the same live park data — plan trips, compare parks, and pull real-time conditions without leaving Claude.',
    href: 'https://claude.ai/plugins/id/plugin_01Uid9Ec7HAobmrYnE1jKLQZ?via=directory',
    cta: 'Install in Claude',
    benefits: ['Trailie plugin or custom connector', 'Same 8 tools as ChatGPT', 'Live weather & alerts', 'Public plugin in Claude\'s directory'],
  },
];

const planningNotes = [
  { icon: 'Cloud', title: 'Conditions can change', description: 'Forecasts, closures, fees, and schedules depend on the source and its update time. Crowd guidance is not a live visitor count.', comparison: 'Confirm critical details with official park sources.' },
  { icon: 'GripVertical', title: 'Take a copy with you', description: 'Use the workspace to refine your itinerary and download a PDF before losing reception. Installing the app does not make every feature available offline.', comparison: 'Chat and current conditions need internet access.' },
  { icon: 'Share2', title: 'Share deliberately', description: 'A public trip link lets anyone with the link view the shared itinerary and conversation. Check the content before sending it.', comparison: 'Keep sensitive information out of shared trips.' },
  { icon: 'MessageCircle', title: 'Choose where to plan', description: 'Website guest chat, signed-in planning, voice, and connected apps have different access and usage limits. External chats do not automatically sync to website history.', comparison: 'Use a website account for saved trips and the workspace.' },
];

const contents = [
  ...outcomeSections.map(({ id, category }) => ({ id, title: category })),
  { id: 'other-apps', title: 'Also Available Outside the Website' },
  { id: 'know-before', title: 'Know before you plan' },
];

function Benefits({ items }) {
  return (
    <ul className="info-points">
      {items.map((benefit) => (
        <li key={benefit} className="flex items-start gap-2">
          <IconGlyph name="CheckCircle" className="mt-[3px] h-4 w-4" style={{ color: 'var(--icon-nature)' }} />
          {benefit}
        </li>
      ))}
    </ul>
  );
}

export default function FeaturesPage() {
  return (
    <main className="info-main">
      <InfoPageHeader
        eyebrow="Features"
        icon="Sparkles"
        iconColor="var(--icon-trailie)"
        title="Plan national park trips without juggling a dozen tabs"
        soft="without juggling a dozen tabs"
        description={<>
          TrailVerse covers 470+ NPS parks and sites — research, live conditions, and Trailie in one place.
          Browse without an account; sign in to save trips and keep your planning history.
        </>}
      >
        <p className="info-small">
          <strong className="font-medium" style={{ color: 'var(--text-primary)' }}>Trailie on the website:</strong>{' '}
          Guests get 5 completed messages in a 48-hour window. Trailie supports U.S. trip advice and planning,
          with the deepest coverage for NPS parks. Sign in to keep your trips and use the plan workspace.
        </p>
      </InfoPageHeader>

      <InfoChapters contents={contents}>
        {outcomeSections.map((section) => (
          <InfoChapter key={section.id} id={section.id} title={section.category} lead={section.description}>
            <div className="info-rows">
              {section.items.map((item) => (
                <InfoRow key={item.title} icon={item.icon} title={item.title}>
                  <p>{item.description}</p>
                  <Benefits items={item.benefits} />
                </InfoRow>
              ))}
            </div>
          </InfoChapter>
        ))}

        <InfoChapter
          id="other-apps"
          title="Also Available Outside the Website"
          soft="Outside the Website"
          lead="The same NPS-focused Trailie tools power ChatGPT and Claude — handy when you already live in those apps. Connected-app planning can also use relevant web evidence. Website account history and the editable workspace are separate."
        >
          <div className="info-rows">
            {alsoAvailable.map((item) => (
              <InfoRow key={item.href} icon={item.icon} title={item.title}>
                <p>{item.description}</p>
                <Benefits items={item.benefits} />
                <Link href={item.href} className="tv-btn tv-btn--sm">
                  {item.cta}
                  <IconGlyph name="ArrowRight" className="h-4 w-4" />
                </Link>
              </InfoRow>
            ))}
          </div>
        </InfoChapter>

        <InfoChapter
          id="know-before"
          title="Know before you plan"
          soft="before you plan"
          lead="Useful planning tools, with clear limits on data, access, and sharing."
        >
          <div className="info-rows">
            {planningNotes.map((note) => (
              <InfoRow key={note.title} icon={note.icon} title={note.title}>
                <p>{note.description}</p>
                <p style={{ color: 'var(--text-primary)' }}>{note.comparison}</p>
              </InfoRow>
            ))}
          </div>
        </InfoChapter>
      </InfoChapters>

      <InfoEnd
        title="Ready to plan your next trip?"
        soft="your next trip?"
        text="Start with Trailie or explore the park directory. Free account, no credit card."
      >
        <Link href="/plan-ai" className="tv-btn tv-btn--go">
          <IconGlyph name="Sparkles" className="h-5 w-5" />
          Try Trailie
        </Link>
        <Link href="/explore" className="tv-btn">
          <IconGlyph name="Compass" className="h-5 w-5" style={{ color: 'var(--icon-discovery)' }} />
          Explore Parks
        </Link>
      </InfoEnd>
    </main>
  );
}
