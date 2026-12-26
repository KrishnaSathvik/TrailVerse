const { TRAILIE_LIVE_INSTRUCTIONS: voice, TRAILIE_LIVE_BACKEND_INSTRUCTIONS: backend } = require('../voiceLivePrompt');
const { ABOUT_TRAILIE_VOICE, PROMPT_INJECTION_DEFENSE } = require('..');
const { VOICE_MCP_TOOLS } = require('../../services/voiceLiveSession');

test('keeps the shared identity and injection rules', () => {
  expect(voice).toContain(ABOUT_TRAILIE_VOICE);
  expect(voice).toContain(PROMPT_INJECTION_DEFENSE);
  expect(backend).toContain(PROMPT_INJECTION_DEFENSE);
});

test('looks things up instead of saying it has no live information', () => {
  expect(voice).toMatch(/Never tell the traveler that you have no live information/);
  expect(voice).toMatch(/Hand over every question whose answer could have changed/);
});

test('a failed check is said as failed, on both sides', () => {
  expect(voice).toMatch(/A failed check never means "no alerts" or "open"/);
  expect(backend).toMatch(/Never turn a failure into "no alerts", "open" or an estimate/);
});

test('waits for the traveler, stops when interrupted and never guesses a result', () => {
  expect(voice).toMatch(/Stay silent until the traveler speaks/);
  expect(voice).toMatch(/When they interrupt, stop at once/);
  expect(voice).toMatch(/Never guess it/);
});

test('names every lookup the backend has, and only those', () => {
  for (const tool of VOICE_MCP_TOOLS) expect(backend).toContain(tool);
  expect(backend).not.toContain('plan_trip');
  expect(backend).not.toContain('get_booking_links');
});

test('keeps emergencies, bookings and closed areas', () => {
  expect(voice).toMatch(/call 911/);
  expect(voice).toMatch(/cannot book, hold or cancel/);
  expect(voice).toMatch(/entering closed areas/);
});
