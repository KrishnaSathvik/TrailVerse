import { describe, expect, test } from 'vitest';
import { createSlug, markdownBodyToHtml, parseMarkdownArticle } from '../blogMarkdownImport';

const ARTICLE = `---
title: "Ocmulgee Mounds Is America's 65th National Park: What Changed"
slug: "ocmulgee-mounds-national-park"
metaDescription: "The 65th national park. What changed, and why it's still free."
excerpt: "It's free, and you can see it in half a day."
category: "national-parks"
tags: ["ocmulgee-mounds", "georgia", "macon, ga"]
publishDate: 2027-01-02
---

# Ocmulgee Mounds Is America's 65th National Park: What Changed

Ocmulgee is now a **national park**.
`;

describe('importing a .md article', () => {
  test('fills every detail the form has, without the quote marks', () => {
    const post = parseMarkdownArticle(ARTICLE);
    expect(post).toMatchObject({
      title: "Ocmulgee Mounds Is America's 65th National Park: What Changed",
      slug: 'ocmulgee-mounds-national-park',
      metaDescription: "The 65th national park. What changed, and why it's still free.",
      excerpt: "It's free, and you can see it in half a day.",
      category: 'national-parks',
      tags: ['ocmulgee-mounds', 'georgia', 'macon, ga'],
      featuredImage: '',
      featured: null,
      seoNoindex: null,
    });
    expect(post).not.toHaveProperty('scheduledAt');
  });

  test('drops the heading that repeats the title', () => {
    expect(parseMarkdownArticle(ARTICLE).content).toBe('<p>Ocmulgee is now a <strong>national park</strong>.</p>');
  });

  test('reads Windows line endings, single quotes, lists on their own lines and text blocks', () => {
    const post = parseMarkdownArticle([
      '---', "title: 'It''s Zion'", 'category: Seasonal Guides', 'tags:', '  - zion', '  - "utah"',
      'excerpt: >', '  First line', '  second line', 'featured: true', 'noindex: yes', 'image: https://example.com/a_b_c.jpg', '---', 'Text',
    ].join('\r\n'));
    expect(post).toMatchObject({
      title: "It's Zion", slug: 'its-zion', category: 'seasonal', tags: ['zion', 'utah'], excerpt: 'First line second line',
      featured: true, seoNoindex: true, featuredImage: 'https://example.com/a_b_c.jpg', content: '<p>Text</p>',
    });
  });

  test('tells a setting turned off in the file from one the file leaves out', () => {
    expect(parseMarkdownArticle('---\ntitle: A\nfeatured: false\nseoNoindex: no\n---\nx')).toMatchObject({ featured: false, seoNoindex: false });
    expect(parseMarkdownArticle('---\ntitle: A\n---\nx')).toMatchObject({ featured: null, seoNoindex: null });
  });

  test('uses a description as the excerpt, or as the meta description beside an excerpt', () => {
    expect(parseMarkdownArticle('---\ntitle: A\ndescription: D\n---\nx')).toMatchObject({ excerpt: 'D', metaDescription: '' });
    expect(parseMarkdownArticle('---\ntitle: A\nexcerpt: E\ndescription: D\n---\nx')).toMatchObject({ excerpt: 'E', metaDescription: 'D' });
  });

  test("leaves the category empty when it isn't one of ours, and says which it was", () => {
    expect(parseMarkdownArticle('---\ntitle: A\ncategory: Road food\n---\nx')).toMatchObject({ category: '', categoryInFile: 'Road food' });
    expect(parseMarkdownArticle('# Only a heading\n\nx')).toMatchObject({ title: 'Only a heading', category: '', content: '<p>x</p>' });
  });

  test('keeps images, addresses with underscores and numbered steps', () => {
    expect(markdownBodyToHtml('![Mound](https://nps.gov/structured_data/a_b.jpg)'))
      .toBe('<p><img src="https://nps.gov/structured_data/a_b.jpg" alt="Mound" /></p>');
    expect(markdownBodyToHtml('1. One\n2. Two\n\n- A\n- B'))
      .toBe('<ol><li>One</li>\n<li>Two</li></ol>\n<ul><li>A</li>\n<li>B</li></ul>');
  });

  test('turns a table into rows and cells', () => {
    expect(markdownBodyToHtml('| Q | A |\n|---|---|\n| Cost? | Free |'))
      .toBe('<table><thead><tr><th>Q</th><th>A</th></tr></thead><tbody><tr><td>Cost?</td><td>Free</td></tr></tbody></table>');
  });

  test('a slug has no stray letters where an apostrophe was', () => {
    expect(createSlug("America's 65th Park — What’s New")).toBe('americas-65th-park-whats-new');
  });
});
