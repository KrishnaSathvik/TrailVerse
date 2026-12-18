// The eight tools registered in mcp-server/server/main.py.
export const INTEGRATION_CAPABILITIES = [
  { icon: 'Map', title: 'Plan a trip', description: 'Build or revise a day-by-day itinerary using your destination, dates, and preferences. NPS and relevant web evidence can be used when available; coverage varies outside the NPS catalog.' },
  { icon: 'Mountain', title: 'Park details', description: 'Look up NPS park information, available weather, alerts, fees, hours, campgrounds, permits, and activities. Not every source has every field.' },
  { icon: 'ArrowsLeftRight', title: 'Compare parks', description: 'Compare two to four NPS parks using available fees, weather, activities, and crowd information. Crowd information is guidance, not a live attendance count.' },
  { icon: 'Search', title: 'Search parks', description: 'Find NPS sites by name, state, or activity. This searches the park catalog, not a complete directory of every US destination.' },
  { icon: 'Calendar', title: 'Find events', description: 'Find NPS ranger programs, tours, and other events with available dates and locations. Check the official listing for changes and registration.' },
  { icon: 'Bookmark', title: 'Booking links', description: 'Get official Recreation.gov campground and permit pages, plus plain searches for flights, Booking.com and Airbnb stays, and rental cars with your trip details filled in. These are searches, not prices or bookings.' },
  { icon: 'Route', title: 'Live conditions', description: 'Check roads, parking, and trail conditions, quoted from the park\u2019s official pages with links and the time they were read. If nothing official is found, the answer says so instead of guessing.' },
  { icon: 'Compass', title: 'Things to do', description: 'Find NPS-listed hikes and activities for a park, filtered by what you want and how long you have. Durations come from NPS records, which do not rate difficulty.' },
];
