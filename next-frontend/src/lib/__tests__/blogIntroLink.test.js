import { describe, expect, it } from 'vitest';
import { insertIntroLink } from '../blogIntroLink';

const ask = { label: 'Ask Trailie to plan a 3-day Denali trip', href: '/plan-ai?entry=new-trip&ask=Plan%20a%203-day%20Denali%20trip.' };
const long = (name) => `<p>${name} is a full sentence that runs well past a short lead-in line of text.</p>`;
const LINK = '<div class="blog-intro-link">';

/** The HTML before the link. */
const before = (html) => insertIntroLink(html, ask).split(LINK)[0];

describe('insertIntroLink', () => {
  it('adds one plain nofollow link after the opening paragraphs, before the callout', () => {
    const html = `${long('One')}${long('Two')}<blockquote><p>Live alerts are on the park page.</p></blockquote><h2>At a glance</h2>`;
    const out = insertIntroLink(html, ask);
    expect(before(html)).toBe(`${long('One')}${long('Two')}`);
    expect(out.split(LINK)).toHaveLength(2);
    expect(out).toContain('<a href="/plan-ai?entry=new-trip&amp;ask=Plan%20a%203-day%20Denali%20trip." rel="nofollow" data-placement="intro">Ask Trailie to plan a 3&#8209;day Denali trip&nbsp;→</a>');
    expect(out.replace(/<div class="blog-intro-link">.*?<\/div>/, '')).toBe(html);
  });

  it('goes first when a post opens with a heading', () => {
    expect(before(`<h2>Best days</h2>${long('One')}`)).toBe('');
  });

  it('stops at a bold line used as a heading', () => {
    expect(before(`${long('One')}<p><strong>2026: The North Rim Reopened</strong></p>${long('Two')}`)).toBe(long('One'));
  });

  it('keeps a caption with its image and a lead-in with what it introduces', () => {
    expect(before(`${long('One')}${long('Caption')}<img src="/a.webp" alt="">`)).toBe(long('One'));
    expect(before(`${long('One')}<p>Here is what matters before you go.</p><h3>Leave early</h3>`)).toBe(long('One'));
    expect(before(`${long('One')}<p>These are the four things we would book first, in this order, before anything else:</p><ul><li>Bus</li></ul>`)).toBe(long('One'));
  });

  it('stays near the top of a long post with no headings', () => {
    const html = Array.from({ length: 12 }, (_, i) => long(`Paragraph ${i}`)).join('');
    expect(before(html).match(/<\/p>/g)).toHaveLength(5);
  });

  it('adds nothing when the intro already links Trailie, but ignores links further down', () => {
    const own = '<p>Want a plan for this trip? <a href="https://www.nationalparksexplorerusa.com/plan-ai?park=dena">Ask Trailie</a> and it will build one.</p>';
    expect(insertIntroLink(`${own}<h2>Next</h2>`, ask)).toBe(`${own}<h2>Next</h2>`);
    expect(insertIntroLink(`${long('One')}<h2>Next</h2>${own}`, ask)).toContain(LINK);
  });

  it('leaves content alone with no question or no content', () => {
    expect(insertIntroLink(long('One'), null)).toBe(long('One'));
    expect(insertIntroLink('', ask)).toBe('');
  });
});
