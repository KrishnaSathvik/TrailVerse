import Link from 'next/link';
import { InfoChapter, InfoRow } from './InfoLayout';

export const INTEGRATION_DETAILS_CONTENTS = { id: 'integration-details', title: 'Access, follow-ups, and your data' };

export default function IntegrationDetails({ host }) {
  return (
    <InfoChapter headingId="integration-details" title="Access, follow-ups, and your data" soft="and your data">
      <div className="info-rows">
        <InfoRow title="What the connection can do">
          <p>The eight tools retrieve park information, official pages, and plain booking searches, and generate plans. They do not book campsites, buy permits, or access your TrailVerse account favorites. Follow-up planning uses a temporary session; ask for a fresh plan if that session expires.</p>
        </InfoRow>
        <InfoRow title="What is sent and stored">
          <p>{host} sends tool parameters such as destinations, dates, preferences, and planning requests. Planning context goes to our backend and AI providers. Tool diagnostics and backend session records may be stored. Temporary follow-up context expires after about two hours; backend records and logs have separate retention periods. Avoid sensitive information.</p>
        </InfoRow>
        <InfoRow title="Limits and availability">
          <p>No TrailVerse account is needed for these tools. Host-app access rules and usage limits apply, alongside TrailVerse rate limits. Current data depends on the destination and source; a generated plan can still contain errors.</p>
        </InfoRow>
        <InfoRow title="Saving and sharing">
          <p>For account-linked trips, the editable workspace, and website sharing, use <Link href="/plan-ai">Trailie on TrailVerse</Link>. Connected-app conversations do not automatically appear in your website trip history. See our <Link href="/privacy">Privacy Policy</Link> and <Link href="/terms">Terms</Link>.</p>
        </InfoRow>
      </div>
    </InfoChapter>
  );
}
