import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import parkCrowdFacts from '@/data/parkCrowdFacts.json';
import { getParkPlanningSnapshot } from '@/lib/parkPlanningContent';
import { slugToParkCode } from '@/utils/parkSlug';

const read = (file) => fs.readFileSync(path.join(process.cwd(), 'public/reports', file), 'utf8');

const MONTHS = 'January February March April May June July August September October November December'.split(' ');

/** "November to January" → [0, 10, 11] */
const monthsIn = (text) => text.split(', ').flatMap((run) => {
  const [first, last = first] = run.split(' to ').map((month) => MONTHS.indexOf(month));
  return Array.from({ length: ((last - first + 12) % 12) + 1 }, (_, i) => (first + i) % 12);
}).sort((a, b) => a - b);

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

  it('covers all 65 parks and links each one to a park page that exists', () => {
    const parks = Object.entries(page.PARKS);
    expect(parks).toHaveLength(65);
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

  it('never picks a month left out for heat, storms or closed roads, and says why', () => {
    const skipped = Object.entries(page.PARKS).filter(([, park]) => park.skips);
    expect(skipped.map(([code]) => code)).toEqual([
      'ARCH', 'BIBE', 'BISC', 'CANY', 'CARE', 'CHIR', 'CONG', 'CRLA', 'DEVA', 'DRTO', 'EVER', 'GLAC', 'GLBA', 'GRBA',
      'GRSA', 'GUMO', 'HAVO', 'JEFF', 'JOTR', 'KICA', 'KOVA', 'LAVO', 'MEVE', 'MORA', 'NPSA', 'OCMU', 'PINN', 'REDW', 'ROMO',
      'SAGU', 'SEQU', 'VIIS', 'WHSA', 'ZION',
    ]);
    for (const [code, park] of skipped) {
      const { picks, skipped: line } = page.answerFor(park);
      expect(picks.length, code).toBeGreaterThan(0);
      for (const skip of park.skips) expect(line, code).toContain(`because of ${skip.for}. ${skip.why}`);
      const out = park.skips.flatMap((skip) => skip.months);
      expect(new Set(out).size, code).toBe(out.length);
      park.raw.forEach((_, month) => {
        if (out.includes(month)) expect(picks, code).not.toContain(month);
        const detail = page.monthDetail(park, month);
        expect(detail.includes('We leave this month out'), `${code} ${month}`).toBe(out.includes(month));
        expect(/best months? for fewer people/.test(detail), `${code} ${month}`).toBe(picks.includes(month));
      });
    }
  });

  it('picks only months with about a quarter fewer visits or less, unless every one of those is left out', () => {
    const over = Object.entries(page.PARKS)
      .filter(([, park]) => park.bestMonths.some((month) => park.scores[month] > 7.5));
    expect(over.map(([code]) => code)).toEqual(['KOVA', 'VIIS']);
  });

  it('says what can be closed in the months it picks', () => {
    page.renderPark('YOSE');
    expect(document.querySelector('#answer-open').textContent).toMatch(/^Good to know: Tioga Road is usually closed/);
    page.renderPark('BADL');
    expect(document.querySelector('#answer-open').hidden).toBe(true);
  });

  it('gives Death Valley cool months, and clears the line for the next park', () => {
    page.renderPark('DEVA');
    expect(document.querySelector('#answer-line').textContent).toBe('Best months for fewer people: January, November and December');
    expect(document.querySelector('#answer-skipped').textContent).toMatch(/^We leave out April to October because of the heat\./);
    page.renderPark('BADL');
    expect(document.querySelector('#answer-skipped').hidden).toBe(true);
    expect(document.querySelector('#answer-skipped').textContent).toBe('');
  });

  it('picks the quietest month outside hurricane season when nothing else is left', () => {
    page.renderPark('VIIS');
    expect(document.querySelector('#answer-line').textContent).toBe('Best month for fewer people: May');
    expect(document.querySelector('#answer-skipped').textContent).toMatch(/^We leave out June to November because of hurricane season\./);
  });

  it('names the same best and busiest months as the park pages, on the site and on the server', () => {
    const server = JSON.parse(fs.readFileSync(path.join(process.cwd(), '../server/src/data/parkCrowdFacts.json'), 'utf8'));
    expect(server).toEqual(parkCrowdFacts);
    for (const [code, park] of Object.entries(page.PARKS)) {
      const { bestTime, peakMonth, visits2025, reservations, monthCrowds, goodToKnow } = parkCrowdFacts[code.toLowerCase()];
      expect(monthsIn(bestTime), code).toEqual(page.answerFor(park).picks);
      expect(page.answerFor(park).text, code).toMatch(new RegExp(`^${peakMonth} is the busiest month`));
      expect(visits2025, code).toBe(park.visits2025);
      expect(reservations, code).toBe(park.permitSystem);
      expect(goodToKnow, code).toBe(park.openNote || '');
      page.renderPark(code);
      expect([...document.querySelectorAll('.month-level')].map((level) => level.textContent), code).toEqual(monthCrowds);
    }
  });

  it('gives park pages and Compare the calendar months in words, over the new year too', () => {
    const bestTime = (code) => getParkPlanningSnapshot({ parkCode: code, fullName: 'Test National Park' }).bestTime;
    expect(bestTime('deva')).toBe('November to January');
    expect(bestTime('jotr')).toBe('January, May, October');
    expect(bestTime('cong')).toBe('September to October');
    expect(bestTime('drto')).toBe('February');
    expect(bestTime('xxxx')).toBe('Spring and fall shoulder seasons');
  });

  it('gives the page Sequoia and Kings Canyon share the months that suit both', () => {
    const { SEQU, KICA } = page.PARKS;
    const both = SEQU.bestMonths.filter((month) => KICA.bestMonths.includes(month));
    expect(monthsIn(parkCrowdFacts.seki.bestTime)).toEqual(both);
    expect(parkCrowdFacts.seki.bestTime).toBe('May, October');
    expect(parkCrowdFacts.seki.visits2025).toBe(SEQU.visits2025 + KICA.visits2025);
  });

  it('says so on the calendar when a park shares its page, and opens for the shared code', () => {
    page.renderPark('KICA');
    expect(document.querySelector('#answer-open').textContent).toContain('For Sequoia and Kings Canyon together, go in May and October.');
    expect(read('when-to-go.html')).toContain(".replace('SEKI', 'SEQU')");
  });

  it('does not promise simple entry where you need a boat or a plane', () => {
    for (const code of ['CHIS', 'DRTO', 'GAAR', 'GLBA', 'ISRO', 'KATM', 'KOVA', 'LACL']) {
      expect(page.PARKS[code].permitSystem, code).toMatch(/boat|air taxi/);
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
