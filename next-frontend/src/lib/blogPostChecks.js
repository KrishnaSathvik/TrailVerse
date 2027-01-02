/**
 * What a blog post still needs before it can be saved, in words for the admin editor.
 * A draft only needs a title. Publishing or scheduling needs the whole post.
 * Limits match server/src/models/BlogPost.js.
 */
import { toKnownBlogCategory } from './blogCategories';

export const TITLE_MAX = 200;
export const EXCERPT_MAX = 300;
export const META_MAX = 160;

const FIELD_NAMES = {
  title: 'a title',
  slug: 'a URL slug',
  excerpt: 'an excerpt',
  content: 'the article text',
  category: 'a category',
};

const isBlankHtml = (html) => !/<(img|table|hr)\b/i.test(html) && !html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').trim();

function joinNames(names) {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Problems per field, keyed by the form's field names. Empty when the post can be saved. */
export function findPostErrors(form, { draft }) {
  const errors = {};
  const tooLong = (label, value, max) => `${label} is ${value.length} characters. The limit is ${max}.`;

  if (!form.title.trim()) errors.title = 'Add a title';
  else if (form.title.trim().length > TITLE_MAX) errors.title = tooLong('The title', form.title.trim(), TITLE_MAX);

  if (form.excerpt.trim().length > EXCERPT_MAX) errors.excerpt = tooLong('The excerpt', form.excerpt.trim(), EXCERPT_MAX);
  if (form.metaDescription.trim().length > META_MAX) {
    errors.metaDescription = tooLong('The meta description', form.metaDescription.trim(), META_MAX);
  }
  if (draft) return errors;

  if (!form.excerpt.trim()) errors.excerpt = 'Add an excerpt';
  if (isBlankHtml(form.content)) errors.content = 'Add the article text';
  if (!toKnownBlogCategory(form.category)) errors.category = 'Pick a category';
  if (form.isScheduled && !form.scheduledAt) errors.scheduledAt = 'Pick a date and time';
  else if (form.isScheduled && new Date(form.scheduledAt) <= new Date()) errors.scheduledAt = 'Pick a time in the future';
  return errors;
}

/** One sentence for the note beside the buttons. */
export function describePostErrors(errors, { draft }) {
  const missing = Object.keys(errors).filter((field) => FIELD_NAMES[field] && /^(Add|Pick)/.test(errors[field]));
  const rest = Object.keys(errors).filter((field) => !missing.includes(field)).map((field) => `${errors[field].replace(/\.$/, '')}.`);
  const first = missing.length
    ? `${draft ? 'To save a draft' : 'Before this can go out'}, add ${joinNames(missing.map((field) => FIELD_NAMES[field]))}.`
    : '';
  return [first, ...rest].filter(Boolean).join(' ');
}

/** What the server said, as { message, errors } for the note and the fields. */
export function readSaveFailure(error) {
  const status = error?.response?.status;
  const data = error?.response?.data || {};

  if (!error?.response) {
    return { message: "Couldn't reach the server. Your text is still here, so try again in a moment.", errors: {} };
  }
  if (status === 401 || status === 403) {
    return { message: 'Your sign-in has expired. Log in again in another tab, then save here.', errors: {} };
  }
  if (status === 409) {
    return {
      message: 'Another post already uses this URL slug. Change it, then save again.',
      errors: { slug: 'Another post already uses this slug' },
    };
  }
  const fields = (data.fields || []).filter((field) => FIELD_NAMES[field]);
  if (fields.length) {
    return {
      message: `The server can't save this yet. Check ${joinNames(fields.map((field) => FIELD_NAMES[field].replace(/^(an?|the) /, 'the ')))}.`,
      errors: Object.fromEntries(fields.map((field) => [field, 'Check this one'])),
    };
  }
  return { message: data.error || "Couldn't save the post. Your text is still here, so try again.", errors: {} };
}
