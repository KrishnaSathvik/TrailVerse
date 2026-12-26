import InfoPageHeader from '@/components/info/InfoPageHeader';
import Link from 'next/link';
import Header from '@/components/common/Header';
import Footer from '@/components/common/Footer';
import IconGlyph from '@/components/common/IconGlyph';
import { InfoEnd, InfoRow, InfoSection } from '@/components/info/InfoLayout';
import { VOYAGEMICHIGAN_ABOUT_BODY, VOYAGEMICHIGAN_URL } from '@/data/pressMentions';
import { NPS_DISCLAIMER } from '@/lib/npsDisclaimer';
import { HELLO_EMAIL } from '@/lib/publicEmails';

export const metadata = {
  title: 'About Krishna — The Story Behind TrailVerse',
  description:
    'TrailVerse was built by Krishna, a traveler and photographer inspired by national park adventures. Learn the story behind the platform and the experience that shaped it.',
  openGraph: {
    title: 'About Krishna — The Story Behind TrailVerse',
    description: 'TrailVerse was built by Krishna, a traveler and photographer inspired by national park adventures. Learn the story behind the platform.',
    url: 'https://www.nationalparksexplorerusa.com/about',
    type: 'website',
    images: [{ url: '/og-image-trailverse.jpg', width: 1200, height: 630, alt: 'TrailVerse — About' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'About Krishna — The Story Behind TrailVerse',
    description: 'TrailVerse was built by Krishna, a traveler and photographer inspired by national park adventures.',
    images: ['/og-image-trailverse.jpg'],
  },
  alternates: {
    canonical: 'https://www.nationalparksexplorerusa.com/about',
  },
};

const contactEmail = process.env.NEXT_PUBLIC_CONTACT_EMAIL || HELLO_EMAIL;

const skills = [
  {
    icon: 'Camera',
    title: 'Astrophotography',
    description: 'Nikon Z6ii photographer specializing in night sky and landscape photography'
  },
  {
    icon: 'MapPin',
    title: 'Travel Expert',
    description: 'Sharing practical reviews and photographs from personal travels'
  },
  {
    icon: 'Mountain',
    title: 'National Parks',
    description: 'Exploring national parks and sharing what helps travelers prepare'
  },
  {
    icon: 'Sparkles',
    title: 'Content Creation',
    description: 'Sharing park experiences through photography and detailed reviews'
  }
];

const socialLinks = [
  ['Globe', 'Astro by Krishna', 'https://www.astrobykrishna.com', 'Astrophotography Portfolio'],
  ['Instagram', 'TrailVerse Instagram', 'https://www.instagram.com/trailverseapp/', '@trailverseapp'],
  ['Instagram', 'Instagram', 'https://instagram.com/astrobykrishna', '@astrobykrishna'],
  ['Facebook', 'Facebook', 'https://www.facebook.com/travelswithkrishna/', 'Travel Community'],
  ['Camera', 'Pexels', 'https://www.pexels.com/@astrobykrishna/', 'Free Photography'],
  ['Image', '500px', 'https://500px.com/p/astrobykrishna?view=photos', 'Photography Portfolio'],
  ['Image', 'Unsplash', 'https://unsplash.com/@astrobykrishna', 'Astrophotography collection'],
  ['Play', 'TikTok', 'https://www.tiktok.com/@travelswithkrishna', '@travelswithkrishna'],
  ['Pinterest', 'Pinterest', 'https://pin.it/2N6K1Iz', 'Travel Inspiration'],
  ['Map', 'Google Maps', 'https://www.google.com/maps/contrib/118219629305553937668', 'Travel reviews and photographs'],
  ['Mail', 'Email', `mailto:${contactEmail}`, contactEmail],
];

const productHighlights = [
  ['Sparkles', 'Trailie Trip Planning', 'Build itineraries around your dates, pace, interests, and travel style. When signed in, your saved chat history lets you return to a plan and keep refining it instead of starting over.'],
  ['MapPin', 'Interactive Maps', 'Explore parks visually, compare destinations, and find nearby essentials without bouncing between separate map tools and park pages.'],
  ['Calendar', 'Live Events & Weather', 'Check NPS events, available weather forecasts, and official alerts together. Confirm closures, permits, and schedules with the park before traveling.'],
  ['Mountain', 'Community Reviews & Blog', 'Read practical guides, browse real reviews, and learn from actual visits instead of relying only on generic roundup articles.'],
  ['Camera', 'Smart Features & Tracking', 'Keep favorite parks and signed-in trip history in your account. Event bookmarks stay in the browser where you saved them.'],
  ['Globe', 'Prepare for the Road', 'Download an itinerary PDF before leaving. The installable web app caches some resources, but chat and current conditions need a connection.'],
];

const facts = [
  ['MapPin', '470+', 'Parks & Sites'],
  ['Sparkles', 'Smart', 'Trip Planning'],
  ['Calendar', 'Real-time', 'Weather & Events'],
  ['Award', 'Community', 'Driven Reviews'],
];

export default function AboutPage() {
  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <Header />

      <main className="info-main">
        <InfoPageHeader
          eyebrow="About TrailVerse"
          icon="Mountain"
          iconColor="var(--icon-nature)"
          title="Hey, I’m Krishna"
          soft="I’m Krishna"
          description="I built TrailVerse to help travelers avoid the messy part of park planning: scattered tabs, outdated conditions, confusing alerts, and half-finished itineraries."
        >
          <div className="flex flex-wrap gap-2">
            <Link href="/plan-ai" className="tv-btn tv-btn--go"><IconGlyph name="Sparkles" className="h-5 w-5" />Try Trailie</Link>
            <Link href="/explore" className="tv-btn"><IconGlyph name="Compass" className="h-5 w-5" style={{ color: 'var(--icon-discovery)' }} />Explore Parks</Link>
            <Link href="https://www.instagram.com/travelswithkrishna/" target="_blank" rel="noopener noreferrer" className="tv-btn"><IconGlyph name="Instagram" className="h-5 w-5" style={{ color: 'var(--icon-event)' }} />Follow Me</Link>
          </div>
        </InfoPageHeader>

        <InfoSection title="My Story">
          <div className="info-text info-text--first">
            <p>I&apos;m Krishna, an astrophotographer and traveler who enjoys exploring national parks. TrailVerse is the all-in-one trip planning tool I always wished existed while planning my own park adventures.</p>
            <p>TrailVerse started from the way I already travel: planning deeply, documenting everything, and sharing what actually helps once you&apos;re on the road. Over time, that turned into thousands of Google Maps contributions, park visits across the country, and a clearer idea of what travelers really need in one place.</p>
            <p>As a traveler and reviewer, I&apos;ve spent years writing detailed reviews, sharing photos, and leaving practical notes about what&apos;s worth your time. That experience shaped TrailVerse into something grounded in real visits, not just scraped data or generic travel advice.</p>
            <p>I built TrailVerse to make national park planning feel modern and useful: Trailie outdoor trip planning, interactive maps, saved chats, live NPS events, weather, blogs, and community reviews all working together. The goal is simple: help you spend less time juggling tabs and more time planning a trip you&apos;re actually excited about.</p>
            <p>The best outcome is when someone opens TrailVerse, finds the right park, builds a better itinerary, and heads out feeling more prepared and more inspired than they would have otherwise.</p>
            <p className="info-small">{NPS_DISCLAIMER}</p>
          </div>
        </InfoSection>

        <InfoSection title="Featured in VoyageMichigan" soft="in VoyageMichigan" headingId="featured-story-heading" aria-labelledby="featured-story-heading">
          <p className="info-text">{VOYAGEMICHIGAN_ABOUT_BODY}</p>
          <a href={VOYAGEMICHIGAN_URL} target="_blank" rel="noopener noreferrer" className="tv-more mt-2">
            Read the interview
            <IconGlyph name="ArrowRight" className="h-4 w-4" />
          </a>
        </InfoSection>

        <InfoSection title="What I Do" lead="The mix of travel experience, photography, and product building behind TrailVerse">
          <div className="info-rows">
            {skills.map((skill) => (
              <InfoRow key={skill.title} icon={skill.icon} title={skill.title}>
                <p>{skill.description}</p>
              </InfoRow>
            ))}
          </div>
        </InfoSection>

        <InfoSection as="h3" title="Connect With Me" lead="Follow my adventures and connect with me across platforms">
          <div className="info-pairs">
            {socialLinks.map(([icon, label, href, description]) => (
              <a
                key={label}
                href={href}
                target={href.startsWith('mailto:') ? undefined : '_blank'}
                rel={href.startsWith('mailto:') ? undefined : 'noopener noreferrer'}
              >
                <div className="info-pairs__name flex items-center gap-2.5">
                  <IconGlyph name={icon} className="h-5 w-5" style={{ color: 'var(--icon-nature)' }} />
                  {label}
                </div>
                <div className="pl-[30px]">{description}</div>
              </a>
            ))}
          </div>
        </InfoSection>

        <InfoSection title="Why I Built TrailVerse" soft="TrailVerse">
          <div className="info-text info-text--first">
            <p>TrailVerse is my attempt to turn real travel experience into a better planning product for people who love parks, road trips, and meaningful outdoor travel.</p>
          </div>
          <h3 className="tv-h3 mb-3 mt-10">Making trip planning feel less fragmented</h3>
          <div className="info-text">
            <p>While visiting parks and sharing reviews and photos, I kept running into the same problem: trip planning was scattered across too many apps and too many tabs.</p>
            <p>TrailVerse brings those pieces together with AI planning, maps, weather, events, reviews, and saved history so you can go from idea to itinerary without losing context.</p>
          </div>
          <dl className="info-facts">
            {facts.map(([icon, value, label]) => (
              <div key={label}>
                <dt className="flex items-start gap-1.5">
                  <IconGlyph name={icon} className="mt-[3px] h-4 w-4" style={{ color: 'var(--icon-trailie)' }} />
                  {label}
                </dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </InfoSection>

        <InfoSection
          as="h3"
          title="Why TrailVerse?"
          lead="Built by a traveler, for travelers. The strongest parts of TrailVerse are the ones I wanted myself while planning park trips."
        >
          <div className="info-rows">
            {productHighlights.map(([icon, title, description]) => (
              <InfoRow key={title} icon={icon} as="h4" title={title}>
                <p>{description}</p>
              </InfoRow>
            ))}
          </div>
        </InfoSection>

        <InfoEnd
          as="h3"
          title="Ready to plan your next trip?"
          soft="your next trip?"
          text="Start with TrailVerse AI if you want help shaping an itinerary, or jump into Explore if you want to compare parks first."
        >
          <Link href="/plan-ai" className="tv-btn tv-btn--go"><IconGlyph name="Sparkles" className="h-5 w-5" />Try Trailie</Link>
          <Link href="/explore" className="tv-btn"><IconGlyph name="Compass" className="h-5 w-5" style={{ color: 'var(--icon-discovery)' }} />Start Exploring Parks</Link>
          <Link href="/magazine" className="tv-btn"><IconGlyph name="Mountain" className="h-5 w-5" style={{ color: 'var(--icon-nature)' }} />Read the Magazine</Link>
        </InfoEnd>
      </main>

      <Footer />
    </div>
  );
}
