'use strict';
/**
 * Contract the ChatGPT MCP server relies on (mcp-server/server/conversations.py):
 * it sends a guest id it derived from its own session id to /plan-itinerary,
 * and after a restart reads the conversation back from /session-status with
 * that same id. Also: an undated MCP request reaches the shared planner.
 */
const express = require('express');
const request = require('supertest');
const AnonymousSession = require('../../models/AnonymousSession');
const { stubMemoryVerifier } = require('../../../tests/helpers/memoryAuthority');

const mockVerifyMemory = jest.fn();
const mockModel = jest.fn();
const mockExecute = jest.fn();
const mockDependencies = jest.fn(() => ({ model: mockModel, verifyMemory: mockVerifyMemory,
  travelTools: { definitions: [], execute: mockExecute } }));
jest.mock('../modelFirstTrailie', () => {
  const actual = jest.requireActual('../modelFirstTrailie');
  return { ...actual, createModelFirstRouter: () => actual.createModelFirstRouter({
    dependencies: mockDependencies, observe: () => {} }) };
});
const ai = require('../ai');
const app = express(); app.use(express.json()); app.use('/api/ai', ai);
const answer = content => ({ completionStatus: 'completed', outputText: content, toolCalls: [],
  provider: 'openai', model: 'gpt-6-sol', costStatus: 'priced', costUsd: 0 });

// Produced by guest_session_id_for("mcp-" + "A" * 32) in the MCP server (no key).
const MCP_DERIVED_GUEST_ID = 'guest_v2_728651c5-38e6-44bc-a1ea-bc962a233609';

beforeEach(() => {
  process.env.TRAILIE_RUNTIME = 'model_first';
  mockModel.mockReset().mockResolvedValue(answer('Here is a plan to start from.'));
  mockVerifyMemory.mockReset().mockImplementation(stubMemoryVerifier());
  mockExecute.mockReset().mockResolvedValue({ status: 'fulfilled', evidence: [] });
});
afterEach(() => { delete process.env.TRAILIE_RUNTIME; });

test('an MCP-derived guest id is kept and its conversation can be read back by that id alone', async () => {
  const message = 'Plan a 3-day itinerary for Zion National Park starting 2027-05-01.';
  const res = await request(app).post('/api/ai/plan-itinerary').send({
    messages: [{ role: 'user', content: message }], anonymousId: MCP_DERIVED_GUEST_ID,
    metadata: { source: 'mcp', skipUserContext: true, formData: { days: 3, startDate: '2027-05-01' } },
  });
  expect(res.status).toBe(200);
  expect(res.body.data.anonymousId).toBe(MCP_DERIVED_GUEST_ID);

  const status = await request(app).get(`/api/ai/session-status/${MCP_DERIVED_GUEST_ID}`);
  expect(status.status).toBe(200);
  const history = status.body.authoritativeMessages.map(m => [m.role, m.content]);
  expect(history).toEqual([['user', message], ['assistant', res.body.data.content]]);

  // Another valid-looking id reaches nothing.
  const other = await request(app).get('/api/ai/session-status/guest_v2_00000000-0000-4000-8000-000000000000');
  expect(other.status).toBe(404);
  expect(other.body.authoritativeMessages).toBeUndefined();
});

test('an undated MCP request reaches the shared planner with no date supplied', async () => {
  const res = await request(app).post('/api/ai/plan-itinerary').send({
    messages: [{ role: 'user', content: 'Plan a 3-day itinerary for Zion National Park.' }],
    metadata: { source: 'mcp', skipUserContext: true, parkCode: 'zion', formData: { days: 3, numDays: 3 } },
  });
  expect(res.status).toBe(200);
  expect(res.body.success).toBe(true);
  expect(mockModel).toHaveBeenCalled();
  const session = await AnonymousSession.findOne({ anonymousId: res.body.data.anonymousId }).lean();
  expect(session.messages.map(m => m.role)).toEqual(['user', 'assistant']);
  const formData = session.formData || {};
  expect(formData.startDate).toBeUndefined();
  expect(formData.travelMonth).toBeUndefined();
});
