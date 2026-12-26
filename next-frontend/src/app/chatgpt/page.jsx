import Image from 'next/image';
import IntegrationDetails, { INTEGRATION_DETAILS_CONTENTS } from '@/components/info/IntegrationDetails';
import { INTEGRATION_CAPABILITIES } from '@/data/integrationCapabilities';
import InfoPageHeader from '@/components/info/InfoPageHeader';
import { InfoChapter, InfoChapters, InfoEnd, InfoRow } from '@/components/info/InfoLayout';
import Header from '@/components/common/Header';
import Footer from '@/components/common/Footer';
import { TrackedCtaLink, TrackedOutboundLink } from '@/components/distribution/DistributionTrackedLink';

const DIST_CHANNEL = 'chatgpt';

export const metadata = {
  title: 'TrailVerse for ChatGPT — Trailie NPS Trip Planner',
  description:
    'Install the TrailVerse ChatGPT app — live NPS data for 470+ sites plus AI trip planning for US destinations beyond the NPS catalog. Alerts, weather, compare, search, and events. No TrailVerse account required.',
  openGraph: {
    title: 'TrailVerse for ChatGPT — Trailie NPS Trip Planner',
    description:
      'Trailie in ChatGPT — 470+ NPS sites with live data, plus day-by-day trip planning for US destinations beyond the NPS catalog.',
    url: 'https://www.nationalparksexplorerusa.com/chatgpt',
    type: 'website',
    images: [{ url: '/og-image-trailverse.jpg', width: 1200, height: 630, alt: 'TrailVerse for ChatGPT' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TrailVerse for ChatGPT — Trailie NPS Trip Planner',
    description:
      'Live NPS data and AI trip planning in ChatGPT — 470+ sites plus state parks, cities, and road trips.',
    images: ['/og-image-trailverse.jpg'],
  },
  alternates: {
    canonical: 'https://www.nationalparksexplorerusa.com/chatgpt',
  },
};

const CHATGPT_PLUGIN_DIRECTORY = 'https://chatgpt.com/plugins';
/** Published app page — OpenAI dashboard → View in Directory */
const CHATGPT_APP_URL =
  process.env.NEXT_PUBLIC_CHATGPT_APP_URL ||
  'https://chatgpt.com/plugins/plugin_asdk_app_69e9c67943c08191a37c464b803ebdbe';

const tools = INTEGRATION_CAPABILITIES;

const examplePrompts = [
  'Plan a 5-day trip to Yellowstone in September with my fianc\u00e9e',
  'Is Going-to-the-Sun Road open right now?',
  'Compare Zion and Grand Canyon for a family trip in June',
  'What national parks are in Washington state?',
  'Are there star parties at Bryce this month?',
  'Plan a 3-day photography road trip through Utah\u2019s parks',
];

const contents = [
  { id: 'tools', title: 'Eight tools for your trip' },
  { id: 'install', title: 'Get Started in ChatGPT' },
  { id: 'example-prompts', title: 'Example Prompts' },
  INTEGRATION_DETAILS_CONTENTS,
];

export default function ChatGPTPage() {
  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <Header />

      <main className="info-main">
        <InfoPageHeader
          icon="Globe"
          iconColor="var(--icon-discovery)"
          eyebrow="Integrations"
          title="TrailVerse for ChatGPT"
          soft="for ChatGPT"
          description={<>
            Live data for <strong className="font-medium text-[var(--text-primary)]">470+ NPS parks and sites</strong> inside ChatGPT
            with <strong className="font-medium text-[var(--text-primary)]">Trailie</strong> — plus day-by-day trip planning for{' '}
            <strong className="font-medium text-[var(--text-primary)]">US destinations beyond the NPS catalog</strong>, including state parks, cities,
            and road trips.
          </>}
        >
          <TrackedOutboundLink
            channel={DIST_CHANNEL}
            ctaId="hero_start_chat"
            label="Open in ChatGPT"
            href={CHATGPT_APP_URL}
            className="tv-btn tv-btn--go"
          >
            <Image src="/brand/chatgpt.png" alt="" width={24} height={24} className="rounded bg-white p-0.5" />
            Open in ChatGPT
          </TrackedOutboundLink>
        </InfoPageHeader>

        <InfoChapters contents={contents}>
          <InfoChapter
            id="tools"
            title="Eight tools for your trip"
            soft="for your trip"
            lead="Ask for park information or a trip plan, then refine your dates, pace, or interests. Tool results can use current sources when available; generated answers still need checking before you travel."
          >
            <div className="info-rows">
              {tools.map((tool) => (
                <InfoRow key={tool.title} icon={tool.icon} title={tool.title}>
                  <p>{tool.description}</p>
                </InfoRow>
              ))}
            </div>
          </InfoChapter>

          <InfoChapter
            id="install"
            title="Get Started in ChatGPT"
            soft="in ChatGPT"
            lead={<>No API keys or connectors to configure &mdash; install the app and start asking.</>}
          >
            <div className="info-text">
              <ol className="info-steps">
                <li>
                  Open the{' '}
                  <TrackedOutboundLink
                    channel={DIST_CHANNEL}
                    ctaId="install_step_app_link"
                    label="TrailVerse app on ChatGPT"
                    href={CHATGPT_APP_URL}
                  >
                    TrailVerse app on ChatGPT
                  </TrackedOutboundLink>{' '}
                  (sign in if prompted)
                </li>
                <li>Choose <strong>Install plugin</strong> on the listing, then start a chat</li>
                <li>Ask for a trip plan, park details, a comparison, or upcoming ranger events</li>
                <li>
                  Want saved trips or the full website experience? Continue on{' '}
                  <TrackedCtaLink
                    channel={DIST_CHANNEL}
                    ctaId="install_step_plan_ai"
                    label="Trailie"
                    href="/plan-ai"
                  >
                    Trailie
                  </TrackedCtaLink>
                </li>
              </ol>
              <TrackedOutboundLink
                channel={DIST_CHANNEL}
                ctaId="install_start_chat"
                label="Open in ChatGPT"
                href={CHATGPT_APP_URL}
                className="tv-btn mt-6"
              >
                Open in ChatGPT
              </TrackedOutboundLink>
            </div>
            <div className="info-small mt-6 space-y-3">
              <p>
                Requires a ChatGPT account with app access. Availability can depend on your plan, region, or workspace settings. Website trip history and the plan workspace are separate.
              </p>
              <p>
                <a href="https://help.openai.com/en/articles/11487775-connected-apps-in-chatgpt" target="_blank" rel="noopener noreferrer">ChatGPT app access and data settings</a>
              </p>
              <p>
                Can&rsquo;t open the listing? Browse{' '}
                <TrackedOutboundLink
                  channel={DIST_CHANNEL}
                  ctaId="apps_directory_fallback"
                  label="ChatGPT plugins"
                  href={CHATGPT_PLUGIN_DIRECTORY}
                >
                  ChatGPT plugins
                </TrackedOutboundLink>{' '}
                and search <strong>TrailVerse</strong>, or type <strong>@TrailVerse</strong> in a new chat.
              </p>
              <p>
                Prefer Claude?{' '}
                <TrackedCtaLink
                  channel={DIST_CHANNEL}
                  ctaId="cross_link_mcp"
                  label="Install the Trailie plugin for Claude"
                  href="/mcp"
                >
                  Install the Trailie plugin for Claude
                </TrackedCtaLink>
              </p>
            </div>
          </InfoChapter>

          <InfoChapter id="example-prompts" title="Example Prompts" lead="Once the app is open, try asking ChatGPT any of these.">
            <ul className="info-prompts">
              {examplePrompts.map((prompt) => <li key={prompt}>&ldquo;{prompt}&rdquo;</li>)}
            </ul>
          </InfoChapter>

          <IntegrationDetails host="ChatGPT" />
        </InfoChapters>

        <InfoEnd
          as="h3"
          title="Ready to explore?"
          text={<>
            Open TrailVerse in ChatGPT — live NPS data from 470+ sites and trip planning for
            US destinations beyond the NPS catalog.
          </>}
        >
          <TrackedOutboundLink
            channel={DIST_CHANNEL}
            ctaId="footer_start_chat"
            label="Open in ChatGPT"
            href={CHATGPT_APP_URL}
            className="tv-btn tv-btn--go"
          >
            Open in ChatGPT
          </TrackedOutboundLink>
          <TrackedCtaLink
            channel={DIST_CHANNEL}
            ctaId="footer_explore_parks"
            label="Explore Parks"
            href="/explore"
            className="tv-btn"
          >
            Explore Parks
          </TrackedCtaLink>
        </InfoEnd>
      </main>

      <Footer />
    </div>
  );
}
