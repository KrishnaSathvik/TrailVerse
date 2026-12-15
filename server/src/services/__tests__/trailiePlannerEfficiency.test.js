'use strict';

const { withPromptCache, createSimpleModel } = require('../trailieSimpleModel');
const { validateSimpleMutation } = require('../trailieSimpleGuard');
const { INSTRUCTIONS } = require('../trailieSimpleRuntime');

describe('explicit prompt caching for the shared planner', () => {
  const prefix = 'STATIC TRAILIE INSTRUCTIONS';
  const base = { model: 'gpt-6.1-sol', instructions: `${prefix}\nToday is Monday.\nSaved context`, input: [{ role: 'user', content: 'hi' }] };

  test('static text becomes a cached developer message; dynamic text follows unchanged', () => {
    const body = withPromptCache(base, base.instructions, prefix, {});
    expect(body.instructions).toBeUndefined();
    expect(body.prompt_cache_options).toEqual({ mode: 'explicit', ttl: '30m' });
    expect(body.input[0]).toEqual({ role: 'developer', content: [{ type: 'input_text', text: prefix, prompt_cache_breakpoint: { mode: 'explicit' } }] });
    expect(body.input[1]).toEqual({ role: 'developer', content: [{ type: 'input_text', text: 'Today is Monday.\nSaved context' }] });
    expect(body.input[2]).toEqual({ role: 'user', content: 'hi' });
    // Same words, same order as before.
    expect(`${body.input[0].content[0].text}\n${body.input[1].content[0].text}`).toBe(base.instructions);
  });

  test('kill switch and mismatched prefixes leave the request exactly as before', () => {
    expect(withPromptCache(base, base.instructions, prefix, { TRAILIE_PROMPT_CACHE: 'off' })).toBe(base);
    expect(withPromptCache(base, base.instructions, 'OTHER', {})).toBe(base);
    expect(withPromptCache(base, base.instructions, null, {})).toBe(base);
  });

  test('the planner model sends the breakpoint on every round', async () => {
    const sent = [];
    const client = { responses: { create: (body) => { sent.push(body); return Promise.resolve({ output: [], output_text: 'ok', usage: { input_tokens: 10, output_tokens: 2, input_tokens_details: { cached_tokens: 0 } } }); } } };
    const model = createSimpleModel({ client });
    const instructions = `${INSTRUCTIONS}\nToday is Monday.`;
    await model({ input: [{ role: 'user', content: 'Plan Zion' }], instructions, tools: [], cachedPrefix: INSTRUCTIONS }).catch(() => {});
    expect(sent).toHaveLength(1);
    expect(sent[0].prompt_cache_options).toEqual({ mode: 'explicit', ttl: '30m' });
    expect(sent[0].input[0].content[0].prompt_cache_breakpoint).toEqual({ mode: 'explicit' });
    expect(sent[0].input.at(-1)).toEqual({ role: 'user', content: 'Plan Zion' });
  });
});

describe('schema failures name the field that broke', () => {
  test('a wrong type deep in the plan is reported by path and rule, without values', () => {
    const verdict = validateSimpleMutation({ proposal: { response: 'Here is your trip', plan: { days: [{ dayNumber: 'one' }] } }, message: 'plan it' });
    expect(verdict.ok).toBe(false);
    expect(verdict.issues).toEqual(['mutation_schema_invalid']);
    expect(verdict.schemaFindings[0]).toMatch(/^proposal\.plan[.\[]/);
    expect(verdict.schemaFindings[0]).not.toContain('one');
  });

  test('an unexpected field is named only when it is a plain key', () => {
    const plain = validateSimpleMutation({ proposal: { response: 'ok', extra: 1 }, message: 'x' });
    expect(plain.schemaFindings).toEqual([expect.stringMatching(/:(unexpected_field)$/)]);
    const odd = validateSimpleMutation({ proposal: { response: 'ok', 'drop table; --': 1 }, message: 'x' });
    expect(odd.schemaFindings[0]).toContain('<unknown_key>');
    expect(odd.schemaFindings[0]).not.toContain('drop');
  });

  test('an empty response is reported as such', () => {
    const verdict = validateSimpleMutation({ proposal: { response: '   ' }, message: 'x' });
    expect(verdict.schemaFindings).toEqual(['proposal.response:empty']);
  });
});
