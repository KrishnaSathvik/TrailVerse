import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { slugToParkCode } from '@/utils/parkSlug';

const read = (file) => fs.readFileSync(path.join(process.cwd(), 'public/reports', file), 'utf8');

/** The crowd calendar is a plain HTML page, so it is checked the way a browser runs it. */
describe('crowd calendar page', () => {
  let page;

  beforeAll(() => {
    const html = read('when-to-go.html');
    document.body.innerHTML = html.slice(html.indexOf('<main>'), html.indexOf('</main>'));
    Element.prototype.scrollIntoView = () => {};
    global.fetch = () => Promise.resolve({ ok: true });
    const script = html.slice(html.indexOf('<script>\nconst MONTHS') + 8);
    page = new Function(
      `${read('park_data.js')}\n${script.slice(0, script.indexOf('</script>'))}\nreturn { PARKS, renderPark, answerFor, monthDetail };`
    )();
  });

  it('covers all 64 parks and links each one to a park page that exists', () => {
    const parks = Object.entries(page.PARKS);
    expect(parks).toHaveLength(64);
    expect(parks.filter(([, park]) => !slugToParkCode(park.slug)).map(([code]) => code)).toEqual([]);
  });

  it('says what every flagged month needs, and gives every park a photo and a rule', () => {
    for (const [code, park] of Object.entries(page.PARKS)) {
      expect(park.permitMonths, code).toHaveLength(12);
      expect(Boolean(park.permitLabel), code).toBe(park.permitMonths.includes(1));
      expect(park.permitSystem, code).toMatch(/\.$/);
      expect(park.photo, code).toMatch(/^[0-9A-F-]+\.jpe?g$/);
      expect(park.photoAlt, code).not.toBe('');
    }
  });

  it('does not call the ticket-free Zion shuttle a permit', () => {
    const { permitLabel, permitMonths } = page.PARKS.ZION;
    expect(permitLabel).toBe('Permit needed to hike Angels Landing');
    expect(permitMonths.every((month) => month === 1)).toBe(true);
  });

  it('names a busiest and a quietest month that match the numbers in the chart', () => {
    for (const [code, park] of Object.entries(page.PARKS)) {
      const { picks, peak, text } = page.answerFor(park);
      expect(park.raw[peak], code).toBe(Math.max(...park.raw));
      expect(picks.length, code).toBeGreaterThan(0);
      expect(picks, code).not.toContain(peak);
      expect(text, code).not.toMatch(/undefined|NaN/);
    }
  });

  it('shows twelve months, and one month at a time when tapped', () => {
    page.renderPark('SHEN');
    const months = [...document.querySelectorAll('.month')];
    expect(months).toHaveLength(12);
    months[9].click();
    months[3].click();
    expect(document.querySelectorAll('.month-more')).toHaveLength(1);
    expect(document.querySelector('.month-more').textContent).toContain('Ticket needed to hike Old Rag');
    expect(months[9].getAttribute('aria-expanded')).toBe('false');
    months[3].click();
    expect(document.querySelector('.month-more')).toBeNull();
  });
});
