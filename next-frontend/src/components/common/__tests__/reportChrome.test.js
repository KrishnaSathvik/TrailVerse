import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const hrefs = (text) => new Set([...text.matchAll(/(?:href=|path: |reportHref\()\{?["'(]?\(?['"]?(\/[a-z0-9/.-]*)/g)].map((m) => m[1]));

/** The report pages are plain HTML, so their header and footer are written out by hand. */
describe('report page header and footer', () => {
  const header = hrefs(read('src/components/common/Header.jsx'));
  header.add('/discover');
  header.delete('/admin'); // shown to admins only, inside the app
  const footer = hrefs(read('src/components/common/Footer.jsx'));

  for (const page of ['when-to-go', 'national-parks-2025']) {
    const html = read(`public/reports/${page}.html`);
    const part = (tag) => hrefs(html.slice(html.indexOf(`<${tag} class="site-${tag}"`), html.indexOf(`</${tag}>`)));

    it(`${page} links to the same places as the site header`, () => {
      expect([...header].filter((href) => !part('header').has(href))).toEqual([]);
    });
    it(`${page} links to the same places as the site footer`, () => {
      const wanted = [...footer].filter((href) => !href.startsWith('/brand/'));
      expect(wanted.length).toBeGreaterThan(12);
      expect(wanted.filter((href) => !part('footer').has(href))).toEqual([]);
    });
  }
});
