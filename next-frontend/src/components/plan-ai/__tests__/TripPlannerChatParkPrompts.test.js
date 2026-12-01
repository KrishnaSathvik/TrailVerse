import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';

// TripPlannerChat.jsx cannot be mounted in isolation, so the park-chip wiring is
// pinned at the source level. Chip content is unit-tested in
// lib/__tests__/parkStarterPrompts.test.js; park validation in
// app/plan-ai/__tests__/planAiParkEntryValidation.test.jsx.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SOURCE = fs.readFileSync(path.resolve(__dirname, '../TripPlannerChat.jsx'), 'utf8');

function eligibilityBlock() {
  const start = SOURCE.indexOf('const parkChipsEligible = Boolean(');
  const end = SOURCE.indexOf(');', start);
  expect(start).toBeGreaterThan(0);
  return SOURCE.slice(start, end);
}

describe('TripPlannerChat park-aware welcome chips (Phase 2)', () => {
  it('uses the canonical entryPark prop, never the URL park name', () => {
    expect(SOURCE).toMatch(/entryPark = null,/);
    expect(SOURCE).toMatch(/getParkStarterPrompts\(entryPark, parkDetailsQuery\.data \|\| null\)/);
    expect(SOURCE).not.toMatch(/getParkStarterPrompts\([^)]*parkName/);
  });

  it('only applies to a fresh park-entry conversation', () => {
    const block = eligibilityBlock();
    for (const guard of ['entryPark?.parkCode', '!isPersonalized', '!isNewChat', '!existingTripId', '!fromChatHistory', 'sessionEntryMode === PLAN_AI_ENTRY.PARK']) {
      expect(block).toContain(guard);
    }
  });

  it('fetches the park record only when eligible (no model call, no fetch otherwise)', () => {
    expect(SOURCE).toMatch(/usePark\(parkChipsEligible \? entryPark\.parkCode : null\)/);
  });

  it('shows no chips while a park link is still being verified', () => {
    expect(SOURCE).toMatch(/entryParkPending = false,/);
    expect(SOURCE).toMatch(/: entryParkPending \? \[\] : \(parkStarterPrompts \|\| TRAILIE_DEMO_PROMPTS\)/);
  });

  it('keeps the general and personalized sets as the fallbacks', () => {
    expect(SOURCE).toMatch(/isPersonalized\s*\?\s*TRAILIE_PERSONALIZED_PROMPTS/);
    expect(SOURCE).toMatch(/prompts=\{welcomePrompts\}/);
  });

  it('a chip only fills the composer; it never sends', () => {
    const start = SOURCE.indexOf('prompts={welcomePrompts}');
    const block = SOURCE.slice(start, SOURCE.indexOf('title=', start));
    expect(block).toMatch(/setComposerDraft\(\{ text \}\)/);
    expect(block).not.toMatch(/handleSendMessage/);
    expect(block).toMatch(/logTrailieSuggestionSelected\(/);
  });

  it('chips still render only in the welcome state (never on a resumed conversation)', () => {
    const welcome = SOURCE.indexOf('{isWelcomeState && (\n                <div className="mx-auto w-full max-w-[var(--public-rich-width)]');
    const chips = SOURCE.indexOf('prompts={welcomePrompts}');
    expect(welcome).toBeGreaterThan(0);
    expect(chips).toBeGreaterThan(welcome);
  });
});
