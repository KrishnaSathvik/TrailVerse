import { describe, expect, it } from 'vitest';
import { SEO_NATIONAL_PARKS } from '@/lib/seoBrowseHub';
import { parksInTitle, trailieAskForPost } from '../trailieAsk';

const post = (title, extra = {}) => ({ slug: 'a-post', title, category: 'national-parks', tags: [], publishedAt: '2026-06-01T00:00:00Z', ...extra });

describe('trailieAskForPost', () => {
  it.each([
    ['Joshua Tree National Park: The Ultimate 2-Day Itinerary & Travel Guide', {}, 'Ask Trailie to plan a 2-day Joshua Tree trip', /^Plan a 2-day Joshua Tree trip /],
    ['Acadia 2026: Record Crowds, New Transit Hub & Cadillac Reservations', {}, 'Ask Trailie to plan a 3-day Acadia trip', /^Plan a 3-day Acadia trip /],
    ['Glacier 2026: No Reservations, New Shuttle & Logan Pass Rules', {}, 'Ask Trailie to plan a 4-day Glacier trip', /^Plan a 4-day Glacier National Park trip /],
    ['Ocmulgee Mounds Is the 65th National Park: What to See', {}, 'Ask Trailie to plan a half-day Ocmulgee Mounds trip', /^Plan a half-day Ocmulgee Mounds trip /],
    ['Congaree National Park: What to Know', {}, 'Ask Trailie to plan a 1-day Congaree trip', /^Plan a 1-day Congaree trip /],
    ['Yosemite Ends Timed Entry for 2026: Waits & What Changed', { category: 'Travel Tips' }, 'Ask Trailie to plan a 3-day Yosemite trip', /Yosemite/],
    ['Arches Astrophotography 2026: Bortle 2 Skies, Milky Way & Z6II Settings', { category: 'astrophotography' }, 'Ask Trailie to plan an Arches astrophotography trip', /Arches National Park astrophotography trip around a new moon/],
    ['Geminid Meteor Shower 2026: 10 Best National Parks for Stargazing', { category: 'astrophotography' }, 'Ask Trailie to plan a stargazing trip to a dark-sky park', /dark-sky national park/],
    ['Florida National Parks Road Trip: Everglades, Biscayne & Dry Tortugas in 5 Days', {}, 'Ask Trailie to plan a 5-day trip to Everglades, Biscayne and Dry Tortugas', /realistic travel times/],
    ['7-Day Alaska National Parks Itinerary 2027: Kenai Fjords, Denali & Katmai', {}, 'Ask Trailie to plan a 7-day trip to Kenai Fjords, Denali and Katmai', / in 2027, /],
    ['Alaska National Parks Packing List: What to Bring for Kenai Fjords, Denali & Katmai', {}, 'Ask Trailie to plan a trip and packing list for Kenai Fjords, Denali and Katmai', /packing list/],
    ['Alaska National Parks Weather: Best Time to Visit Kenai Fjords, Denali & Katmai (2027)', {}, 'Ask Trailie to find the best time to visit Kenai Fjords, Denali and Katmai', /in 2027/],
    ['10 Best National Parks for Christmas & New Year 2026', {}, 'Ask Trailie to plan a Christmas or New Year park trip', /Christmas or New Year/],
    ['Memorial Day 2026: Park Crowds, Gas & Traffic', { tags: ['yosemite', 'zion'] }, 'Ask Trailie to plan a long weekend in a national park', /3-day holiday weekend/],
    ['Thanksgiving Flying — One-Page Checklist (Print-Friendly)', {}, 'Ask Trailie to plan a Thanksgiving park trip', /Thanksgiving weekend/],
    ['National Park Reservations 2026: Timed Entry, Permits & What Changed', {}, 'Ask Trailie to plan a trip and list what to book first', /reservations or permits/],
    ['Best National Parks for First-Timers (2026)', { publishedAt: '2025-10-17' }, 'Ask Trailie to pick your first national park', /first visit/],
    ['Fall Foliage Road Trips: 3 Best Routes', {}, 'Ask Trailie to plan a fall foliage road trip', /foliage/],
    ['Best National Parks for Fall (Fewer Crowds)', {}, 'Ask Trailie to plan a fall national park trip', /fall trip/],
    ['National Park Week 2026: Dates, Free Entrance Day & 10 Places to Go', {}, 'Ask Trailie to pick a park and plan your trip', /Help me pick a national park/],
  ])('%s', (title, extra, label, prompt) => {
    const ask = trailieAskForPost(post(title, extra));
    expect(ask.label).toBe(label);
    expect(ask.prompt).toMatch(prompt);
  });

  it('puts the exact question in an ?ask= link that starts a new trip', () => {
    const ask = trailieAskForPost(post('Zion 2026: Crowds, Shuttles & What First-Timers Should Know'));
    const url = new URL(ask.href, 'https://example.com');
    expect(url.pathname).toBe('/plan-ai');
    expect(url.searchParams.get('entry')).toBe('new-trip');
    expect(url.searchParams.get('ask')).toBe(ask.prompt);
  });

  it('uses the one tagged park when the title names none, and a general question when tags name several', () => {
    expect(trailieAskForPost(post('Half Dome Lottery Tips', { tags: ['yosemite', 'california'] })).label).toBe('Ask Trailie to plan a 3-day Yosemite trip');
    expect(trailieAskForPost(post('Our Favorite Overlooks', { tags: ['zionnationalpark', 'grandcanyon'] })).label).toBe('Ask Trailie to pick a park and plan your trip');
  });

  it('always has a question, even for a post with no title or tags', () => {
    expect(trailieAskForPost({}).label).toMatch(/^Ask Trailie to /);
    expect(trailieAskForPost(null).prompt).toMatch(/national park/);
  });

  it('writes a or an to match', () => {
    expect(trailieAskForPost(post('Zion and Bryce Canyon in 8 Days')).prompt).toMatch(/^Plan an 8-day trip to Zion and Bryce Canyon,/);
    expect(trailieAskForPost(post('Olympic National Park at Night: Stargazing Guide')).label).toBe('Ask Trailie to plan an Olympic astrophotography trip');
  });
});

describe('parksInTitle', () => {
  it('finds every national park in the catalog by its full name', () => {
    const missed = SEO_NATIONAL_PARKS.filter(({ name }) => !parksInTitle(`${name}: What to Know`).length);
    expect(missed).toEqual([]);
  });

  it('does not take ordinary words or canyons inside other parks for a park', () => {
    expect(parksInTitle('5 Glacier Hikes in Alaska')).toEqual([]);
    expect(parksInTitle('Best Hot Springs Near Yellowstone')).toEqual(['Yellowstone']);
    expect(parksInTitle('Grand Canyon of the Yellowstone: Best Overlooks')).toEqual(['Yellowstone']);
    expect(parksInTitle('Glacier Bay by Cruise Ship')).toEqual(['Glacier Bay']);
  });
});
