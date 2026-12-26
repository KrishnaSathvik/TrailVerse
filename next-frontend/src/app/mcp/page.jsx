import Image from 'next/image';
import IntegrationDetails, { INTEGRATION_DETAILS_CONTENTS } from '@/components/info/IntegrationDetails';
import { INTEGRATION_CAPABILITIES } from '@/data/integrationCapabilities';
import InfoPageHeader from '@/components/info/InfoPageHeader';
import { InfoChapter, InfoChapters, InfoEnd, InfoRow } from '@/components/info/InfoLayout';
import Header from '@/components/common/Header';
import Footer from '@/components/common/Footer';
import {
  McpConnectorCopyButton,
  TrackedCtaLink,
} from '@/components/distribution/DistributionTrackedLink';

const DIST_CHANNEL = 'mcp';
const CLAUDE_PLUGIN_URL = 'https://claude.ai/plugins/id/plugin_01Uid9Ec7HAobmrYnE1jKLQZ?via=directory';

export const metadata = {
  title: 'TrailVerse for Claude — Trailie plugin',
  description:
    'Connect Claude to TrailVerse — live NPS data for 470+ sites plus AI trip planning for US destinations beyond the NPS catalog. Alerts, weather, compare, search, and events via MCP.',
  openGraph: {
    title: 'TrailVerse for Claude — Trailie plugin',
    description:
      'Trailie in Claude — 470+ NPS sites with live data, plus day-by-day trip planning for US destinations beyond the NPS catalog.',
    url: 'https://www.nationalparksexplorerusa.com/mcp',
    type: 'website',
    images: [{ url: '/og-image-trailverse.jpg', width: 1200, height: 630, alt: 'Trailie plugin for Claude' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TrailVerse for Claude — Trailie plugin',
    description:
      'Live NPS data and AI trip planning in Claude — 470+ sites plus state parks, cities, and road trips.',
    images: ['/og-image-trailverse.jpg'],
  },
  alternates: {
    canonical: 'https://www.nationalparksexplorerusa.com/mcp',
  },
};

const tools = INTEGRATION_CAPABILITIES;

const examplePrompts = [
  'Plan a 5-day trip to Yellowstone in September with my fianc\u00e9e',
  'Plan a 3-day Valley of Fire State Park trip for easy hikes and photography',
  'Compare Zion and Grand Canyon for a family trip in June',
  'What national parks are in Washington state?',
  'Are there star parties at Bryce this month?',
  'Plan a San Diego weekend with beach time and a day in Joshua Tree',
];

const MCP_URL = 'https://mcp.nationalparksexplorerusa.com/mcp';

const contents = [
  { id: 'tools', title: 'Eight tools for your trip' },
  { id: 'install', title: 'Connect TrailVerse' },
  { id: 'example-prompts', title: 'Example Prompts' },
  INTEGRATION_DETAILS_CONTENTS,
];

export default function MCPPage() {
  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <Header />

      <main className="info-main">
        <InfoPageHeader
          icon="Globe"
          iconColor="var(--icon-discovery)"
          eyebrow="Integrations"
          title="TrailVerse for Claude"
          soft="for Claude"
          description={<>
            Connect Claude to live National Park Service data for all 470+ NPS sites &mdash; plus
            day-by-day trip planning for US destinations beyond the NPS catalog.
          </>}
        >
          <TrackedCtaLink
            channel={DIST_CHANNEL}
            ctaId="hero_install"
            label="Install in Claude"
            href={CLAUDE_PLUGIN_URL}
            className="tv-btn tv-btn--go"
          >
            <Image src="/brand/claude.svg" alt="" width={24} height={24} unoptimized className="rounded bg-white p-0.5" />
            Install in Claude
          </TrackedCtaLink>
        </InfoPageHeader>

        <InfoChapters contents={contents}>
          <InfoChapter
            id="tools"
            title="Eight tools for your trip"
            soft="for your trip"
            lead={<>
              Eight MCP tools on the same server as the ChatGPT app. Park details, search, compare,
              events, booking links, live conditions, and things to do cover the <strong>NPS catalog</strong>; Plan a trip also works for{' '}
              <strong>state parks, cities, and road trips</strong> using relevant sources when available. Coverage varies, and generated details need checking.
            </>}
          >
            <div className="info-rows">
              {tools.map((tool) => (
                <InfoRow key={tool.title} icon={tool.icon} title={tool.title}>
                  <p>{tool.description}</p>
                </InfoRow>
              ))}
            </div>
          </InfoChapter>

          <InfoChapter id="install" title="Connect TrailVerse" soft="TrailVerse">
            <div className="info-text mb-8">
              <p>The quickest way is the <a href={CLAUDE_PLUGIN_URL} target="_blank" rel="noopener noreferrer">public Trailie plugin in Claude&rsquo;s directory</a>, which adds TrailVerse as a connector for you. To do it yourself, add it as a custom connector or in Claude Code, as below.</p>
              <p>Setup labels and access can change. <a href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp" target="_blank" rel="noopener noreferrer">Claude’s official connector guide</a> has the current instructions. No TrailVerse account or personal API key is required.</p>
            </div>

            <div>
              <InfoRow title="Claude.ai" sub="Claude web and desktop">
                <ol className="info-steps">
                  <li>Open <strong>Customize</strong> &rarr; <strong>Connectors</strong></li>
                  <li>Choose <strong>Add</strong>, then <strong>Add custom connector</strong></li>
                  <li>Name: <strong>TrailVerse</strong>, URL: paste from below</li>
                  <li>Complete setup, then enable TrailVerse for the conversation. Managed workspaces may require an owner to add it first.</li>
                </ol>
                <div className="info-code">{MCP_URL}</div>
                <McpConnectorCopyButton mcpUrl={MCP_URL} className="tv-btn tv-btn--sm">
                  Copy connector URL
                </McpConnectorCopyButton>
                <p className="info-small">
                  Claude currently supports remote custom connectors on Free and paid plans; Free is limited to one custom connector. Workspace permissions can restrict access. See the official setup guide above.
                </p>
              </InfoRow>

              <InfoRow title="Claude Code" sub="CLI">
                <p>Run this command in your terminal to add TrailVerse as a user-scoped MCP server:</p>
                <div className="info-code">claude mcp add --transport http trailverse {MCP_URL} --scope user</div>
                <p>
                  Tool availability depends on the scope you choose when adding the server and your Claude Code permissions.
                  You can verify with:
                </p>
                <div className="info-code">claude mcp list</div>
              </InfoRow>
            </div>

            <p className="info-small">
              TrailVerse tool usage is rate-limited; your host app’s access rules also apply. Save trips and use the Plan Workspace on{' '}
              <TrackedCtaLink
                channel={DIST_CHANNEL}
                ctaId="install_plan_ai"
                label="TrailVerse"
                href="/plan-ai"
              >
                TrailVerse
              </TrackedCtaLink>
              . Using ChatGPT instead?{' '}
              <TrackedCtaLink
                channel={DIST_CHANNEL}
                ctaId="cross_link_chatgpt"
                label="Open the TrailVerse ChatGPT app"
                href="/chatgpt"
              >
                Open the TrailVerse ChatGPT app
              </TrackedCtaLink>
            </p>
          </InfoChapter>

          <InfoChapter id="example-prompts" title="Example Prompts" lead="Once installed, try asking Claude any of these.">
            <ul className="info-prompts">
              {examplePrompts.map((prompt) => <li key={prompt}>&ldquo;{prompt}&rdquo;</li>)}
            </ul>
          </InfoChapter>

          <IntegrationDetails host="Claude" />
        </InfoChapters>

        <InfoEnd
          as="h3"
          title="Ready to explore?"
          text={<>
            Install TrailVerse in Claude — live NPS data from 470+ sites and trip planning for
            US destinations beyond the NPS catalog.
          </>}
          note={<>
            Using ChatGPT instead?{' '}
            <TrackedCtaLink
              channel={DIST_CHANNEL}
              ctaId="footer_cross_link_chatgpt"
              label="Open the TrailVerse ChatGPT app"
              href="/chatgpt"
            >
              Open the TrailVerse ChatGPT app
            </TrackedCtaLink>
          </>}
        >
          <TrackedCtaLink
            channel={DIST_CHANNEL}
            ctaId="footer_install"
            label="Install Now"
            href="#install"
            className="tv-btn tv-btn--go"
          >
            <Image src="/brand/claude.svg" alt="" width={24} height={24} unoptimized className="rounded bg-white p-0.5" />
            Install Now
          </TrackedCtaLink>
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
