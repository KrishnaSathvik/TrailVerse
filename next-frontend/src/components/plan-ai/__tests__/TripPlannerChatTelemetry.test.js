import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';

// TripPlannerChat.jsx cannot be mounted in isolation (see the smoke test in this
// directory), so the analytics wiring is pinned at the source level. The event
// decisions themselves are unit-tested in lib/__tests__/trailieTelemetry.test.js.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SOURCE = fs.readFileSync(path.resolve(__dirname, '../TripPlannerChat.jsx'), 'utf8');

function sendHandlerSource() {
  const start = SOURCE.indexOf('const handleSendMessage = async');
  const end = SOURCE.indexOf('const handleRetry', start) > 0
    ? SOURCE.indexOf('const handleRetry', start)
    : SOURCE.indexOf('Phase 6C / 6C.1', start);
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  return SOURCE.slice(start, end);
}

describe('TripPlannerChat analytics wiring (Phase 1)', () => {
  it('no longer emits the mount-time trailie_chat_started or the legacy outcome helper', () => {
    expect(SOURCE).not.toMatch(/logPlanAiSessionStart/);
    expect(SOURCE).not.toMatch(/logAIChat\(/);
    expect(SOURCE).toMatch(/claimTrailieView\(trailieScopeKey\(/);
    expect(SOURCE).toMatch(/logTrailieViewed\(/);
  });

  it('never reads the response start time from React state (stale closure)', () => {
    expect(SOURCE).not.toMatch(/Date\.now\(\) - thinkingStartTime/);
    expect(sendHandlerSource()).toMatch(/turnTelemetry\.elapsedMs\(\)/);
  });

  it('pairs the submit with one outcome on every terminal path of a send', () => {
    const send = sendHandlerSource();
    expect(send).toMatch(/turnId: clientTurnId/);
    expect(send).toMatch(/createTurnTelemetry\(\{ turnId: clientTurnId, emit: logTrailieResponseOutcome \}\)/);
    // provider unavailable, guest limit, early-delivery success, normal success, catch (abort + failure)
    expect(send).toMatch(/turnTelemetry\.finish\('unavailable'\)/);
    expect(send).toMatch(/turnTelemetry\.finish\('guest_limit'\)/);
    expect((send.match(/turnTelemetry\.finish\(outcomeFromTurnData\(/g) || []).length).toBe(2);
    expect(send).toMatch(/turnTelemetry\.finish\(outcomeFromTurnError\(error/);
    // the outcome is recorded before the abort early-return in the catch block
    const catchIdx = send.indexOf('} catch (error) {');
    const finishInCatch = send.indexOf('turnTelemetry.finish(outcomeFromTurnError', catchIdx);
    const abortReturn = send.indexOf("if (error.name === 'AbortError') {", catchIdx);
    expect(finishInCatch).toBeGreaterThan(catchIdx);
    expect(finishInCatch).toBeLessThan(abortReturn);
  });

  it('detects itineraries from the real response fields, not a non-existent plan key', () => {
    expect(SOURCE).not.toMatch(/data\?\.plan\?\.days/);
    expect(sendHandlerSource()).toMatch(/hasItinerary: turnHasItinerary\(data\)/);
  });

  it('records trip_saved only inside the server-confirmed persisted branch', () => {
    const send = sendHandlerSource();
    const persistedBranch = send.indexOf('if (data.persisted === true && data.tripId) {');
    const saved = send.indexOf('logTripSaved(');
    expect(persistedBranch).toBeGreaterThan(0);
    expect(saved).toBeGreaterThan(persistedBranch);
    expect(send.slice(persistedBranch, saved)).not.toMatch(/\n {6}\}\n/);
  });

  it('first message fires from the send path, not on mount', () => {
    const send = sendHandlerSource();
    expect(send).toMatch(/claimFirstMessage\(\{/);
    expect(send).toMatch(/logTrailieFirstMessage\(\{/);
  });

  it('share and feedback actions are tracked', () => {
    expect(SOURCE).toMatch(/logTripShareCreated\('created'\)/);
    expect(SOURCE).toMatch(/logTripShareCreated\('copy_link'\)/);
    expect(SOURCE).toMatch(/logAIFeedback\(type\)/);
  });

  it('marks the first streamed text as the first response, inside the send handler', () => {
    const send = sendHandlerSource();
    const chunk = send.indexOf('onChunk: (chunk) => {');
    expect(chunk).toBeGreaterThan(0);
    expect(send.slice(chunk, chunk + 120)).toMatch(/turnTelemetry\.markFirstResponse\(\)/);
  });

  it('reports composer visibility through ChatInput, claimed per conversation', () => {
    expect(SOURCE).toMatch(/onVisible=\{handleComposerVisible\}/);
    expect(SOURCE).toMatch(/claimChatVisible\(trailieScopeKey\(/);
    expect(SOURCE).toMatch(/logTrailieChatVisible\(\{/);
  });
});

describe('Other tracking v2 wiring (source level)', () => {
  const read = (rel) => fs.readFileSync(path.resolve(__dirname, rel), 'utf8');

  it('the page tracker syncs replay on every navigation', () => {
    const tracker = read('../../common/AnalyticsPageTracker.jsx');
    expect(tracker).toMatch(/syncReplayForPage\(pathname\)/);
  });

  it('blog posts report halfway reads and in-article TrailVerse links', () => {
    const blog = read('../../../app/blog/[slug]/BlogPostClient.jsx');
    expect(blog).toMatch(/logBlogRead\(\{ slug: postSlug/);
    expect(blog).toMatch(/classifyBlogLink\(link\.getAttribute\('href'\)/);
    expect(blog).toMatch(/article\.contains\(link\)/);
  });

  it('the privacy policy wording follows the replay build flag', () => {
    const privacy = read('../../../app/privacy/PrivacyPageClient.jsx');
    expect(privacy).toMatch(/isReplayConfigured\(\) \? ANALYTICS_PARAGRAPH_WITH_REPLAY : ANALYTICS_PARAGRAPH_NO_REPLAY/);
    expect(privacy).toMatch(/It does not record session replays or form contents/);
  });
});
