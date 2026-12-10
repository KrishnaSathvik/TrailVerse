import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import MapSeoShell from '@/components/seo/MapSeoShell';
import { SEO_NATIONAL_PARKS, seoParkHref } from '@/lib/seoBrowseHub';
import { slugToParkCode } from '@/utils/parkSlug';

describe('map page hidden national park links', () => {
  it('lists 63 park pages, which cover all 64 national parks', () => {
    expect(SEO_NATIONAL_PARKS).toHaveLength(63);
    // Sequoia and Kings Canyon share one record and one page.
    expect(SEO_NATIONAL_PARKS.map((p) => p.code)).toContain('seki');
  });

  it('includes the parks NPS does not label by designation and the newest park', () => {
    const codes = SEO_NATIONAL_PARKS.map((p) => p.code);
    for (const code of ['npsa', 'redw', 'chir', 'neri', 'jeff']) {
      expect(codes).toContain(code);
    }
  });

  it('leaves out units that only have "national park" in their name', () => {
    const codes = SEO_NATIONAL_PARKS.map((p) => p.code);
    for (const code of ['wotr', 'npnh', 'roca']) {
      expect(codes).not.toContain(code);
    }
  });

  it('links each park to a canonical slug that resolves to its own park', () => {
    const hrefs = SEO_NATIONAL_PARKS.map((p) => seoParkHref(p.name));
    expect(new Set(hrefs).size).toBe(hrefs.length);
    for (const park of SEO_NATIONAL_PARKS) {
      const slug = seoParkHref(park.name).replace('/parks/', '');
      expect(slugToParkCode(slug)).toBe(park.code);
    }
  });

  it('renders every link inside the visually hidden section', () => {
    const html = renderToStaticMarkup(<MapSeoShell />);
    expect(html.startsWith('<section class="sr-only"')).toBe(true);
    for (const park of SEO_NATIONAL_PARKS) {
      expect(html).toContain(`href="${seoParkHref(park.name)}"`);
    }
  });
});
