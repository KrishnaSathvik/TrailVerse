import { describe, expect, test } from 'vitest';
import { describePostErrors, findPostErrors, readSaveFailure } from '../blogPostChecks';

const form = (overrides = {}) => ({
  title: 'Zion in winter', excerpt: 'Short.', content: '<p>Words</p>', category: 'seasonal', metaDescription: '',
  isScheduled: false, scheduledAt: '', ...overrides,
});
const EMPTY = { excerpt: '', content: '<p></p>', category: '' };

describe('what a post still needs', () => {
  test('a draft needs only a title', () => {
    expect(findPostErrors(form(EMPTY), { draft: true })).toEqual({});
    const errors = findPostErrors(form({ ...EMPTY, title: ' ' }), { draft: true });
    expect(describePostErrors(errors, { draft: true })).toBe('To save a draft, add a title.');
  });

  test('publishing names everything that is missing', () => {
    const errors = findPostErrors(form(EMPTY), { draft: false });
    expect(Object.keys(errors).sort()).toEqual(['category', 'content', 'excerpt']);
    expect(describePostErrors(errors, { draft: false }))
      .toBe('Before this can go out, add an excerpt, the article text and a category.');
  });

  test("a category that isn't in the list counts as missing", () => {
    expect(findPostErrors(form({ category: '"national-parks"' }), { draft: false })).toHaveProperty('category');
  });

  test('too long is said with the numbers, for drafts too', () => {
    const errors = findPostErrors(form({ metaDescription: 'x'.repeat(172) }), { draft: true });
    expect(describePostErrors(errors, { draft: true })).toBe('The meta description is 172 characters. The limit is 160.');
  });

  test('a schedule needs a time ahead', () => {
    expect(findPostErrors(form({ isScheduled: true }), { draft: false }).scheduledAt).toBe('Pick a date and time');
    expect(findPostErrors(form({ isScheduled: true, scheduledAt: '2020-01-01T10:00' }), { draft: false }).scheduledAt)
      .toBe('Pick a time in the future');
  });
});

describe('when the server says no', () => {
  const failure = (status, data) => readSaveFailure({ response: { status, data } });

  test('names the fields of a 400', () => {
    const result = failure(400, { code: 'schema_validation_failed', fields: ['category', 'excerpt'] });
    expect(result.message).toBe("The server can't save this yet. Check the category and the excerpt.");
    expect(Object.keys(result.errors)).toEqual(['category', 'excerpt']);
  });

  test('explains a taken slug, a lost sign-in and no connection', () => {
    expect(failure(409, {}).errors).toHaveProperty('slug');
    expect(failure(401, {}).message).toMatch(/sign-in has expired/);
    expect(readSaveFailure(new Error('Network Error')).message).toMatch(/Couldn't reach the server/);
  });
});
