"""
Model-readable tool metadata for the TrailVerse tools.

Written to the OpenAI Apps SDK metadata guidance: each description starts with
"Use this when…", says when NOT to use the tool, and describes only behavior
the code actually has. No steering ("ALWAYS", "FIRST", "prefer over web
search"), no comparative or promotional claims, no instructions about other
plugins. tests/test_tool_metadata.py guards these rules.

Facts behind the wording (verified in code, 2026-10-26):
- Park data comes from the NPS API + OpenWeather through the TrailVerse backend,
  which caches it: alerts 30 min, weather 30 min, park detail responses 5 min,
  park catalog (fees, hours, activities) 7 days, campground/permit listings up
  to 30 days, events feed 24 h–3 days.
- compare_parks returns a Google Maps route link; it does not compute drive time.
- plan_trip writes the itinerary and messages to an anonymous TrailVerse guest
  session (MongoDB, expires 48 h after last activity).
"""

PLAN_TRIP_DESCRIPTION = (
    "Use this when the user wants a day-by-day itinerary for a trip in the United States, "
    "or wants to change an itinerary that plan_trip already returned in this conversation. "
    "Works for National Park Service sites and for other US destinations (state parks, "
    "cities, road trips); for a non-NPS place pass park_name and omit park_code. "
    "New trips need park_code or park_name and number_of_days (1–14; longer trips are "
    "rejected). Dates are optional: pass start_date or travel_month when the user gives "
    "one; without either, Trailie plans a trip that is not tied to a date and lists the "
    "seasonal access and conditions to check, so a date does not need to be requested "
    "just to call this tool. To revise, pass the session_id from the previous plan_trip "
    "result plus revision_request. "
    "Do not use for: facts or current conditions about a park (get_park_details), choosing "
    "between named parks (compare_parks), finding parks (search_parks), only booking or "
    "search links without an itinerary (get_booking_links), making "
    "reservations or bookings, campsite or permit availability, prices (not supported), "
    "or trips outside the US. A plan can include official reservation links and plain "
    "flight, lodging and rental car search links (also listed in structured bookingLinks); "
    "they are searches, never prices, availability or bookings. "
    "Each call sends the request to TrailVerse's Trailie planner and saves the itinerary in "
    "a temporary anonymous TrailVerse session (expires 48 hours after last use) so later "
    "revisions can build on it. Returns Trailie's narrative, a day-by-day summary of the "
    "itinerary, and whether it was saved; the full canonical TripPlan is in structured content. "
    "Times, drive durations, meals and stops appear only where Trailie supplied them."
)

GET_PARK_DETAILS_DESCRIPTION = (
    "Use this when the user asks about one specific National Park Service site: overview, "
    "active alerts and closures, current weather and forecast, entrance fees, operating "
    "hours, activities, campgrounds, or permits (e.g. 'tell me about Glacier', 'is "
    "Going-to-the-Sun Road open?', 'do I need a permit for Half Dome?'). Covers about 470 "
    "NPS units: national parks, monuments, seashores, lakeshores, historic sites, "
    "battlefields, and recreation areas. "
    "Do not use for: state parks, national forests, or other non-NPS places (no data — "
    "plan_trip can still plan a trip there); comparing parks (compare_parks); scheduled "
    "ranger programs (find_events); itineraries (plan_trip); named hikes or other things "
    "to do inside the park (find_things_to_do); whether a specific road, trail or parking "
    "area is open today beyond the NPS alerts (get_live_conditions); campsite availability or "
    "reservations (not supported — the response links to Recreation.gov). "
    "Data comes from the NPS API and OpenWeather through the TrailVerse backend and is "
    "cached: alerts and weather refresh about every 30 minutes; fees, hours, activities, "
    "campground, and permit listings can be several days old. Each alert shows when NPS "
    "posted it, and an alert whose wording may be outdated is marked so. Park nicknames "
    "and common misspellings are recognized; if the name is unknown or matches several "
    "sites, the tool returns an error listing candidate parks instead of guessing."
)

GET_PARK_DETAILS_PARK_CODE = (
    "NPS park code or NPS site name. Examples: 'yose', 'glac', 'Zion', "
    "'Glacier National Park', 'Statue of Liberty'. A name must identify one NPS site; "
    "ambiguous names (e.g. 'Canyon') return an error with candidates."
)

COMPARE_PARKS_DESCRIPTION = (
    "Use this when the user is choosing between 2–4 specific NPS sites (e.g. 'Zion or "
    "Bryce?', 'compare Yellowstone, Grand Teton and Glacier'). Returns a side-by-side table "
    "of current temperature, estimated crowd level, entrance fee, top activities, and "
    "state; a note when exactly one park is less crowded or warmer than all the others; "
    "straight-line miles between the parks; and a Google Maps route link (drive times are "
    "not calculated). "
    "Do not use for: a single park (get_park_details), open-ended discovery without named "
    "parks (search_parks), itineraries (plan_trip), or non-NPS places. "
    "Every requested park must match an NPS site: unmatched names are listed in the "
    "result, and if fewer than 2 match the tool returns an error instead of a comparison."
)

COMPARE_PARK_CODES = (
    "2 to 4 NPS park codes or NPS site names. Examples: ['zion', 'brca'], "
    "['Yellowstone', 'Grand Teton', 'Glacier']."
)

SEARCH_PARKS_DESCRIPTION = (
    "Use this when the user wants to find or shortlist NPS sites by state, activity, trait, "
    "or trip style without naming one park (e.g. 'national parks in Utah', 'dark-sky "
    "parks', 'parks for fall color', 'quiet parks for beginners'). Returns a ranked list "
    "from TrailVerse's catalog of about 470 NPS sites: with a text query, results are "
    "ordered by match strength; with only state or activity filters, national parks are "
    "listed first, then monuments and other units. "
    "For 'parks near <city>' put the phrase in query (e.g. 'national parks near Denver', "
    "'parks within 200 miles of Las Vegas'): results are ranked by straight-line distance "
    "from that US city and show the distance in miles (driving distances are longer). Do "
    "not replace a 'near <city>' request with a state filter. An unknown city returns an "
    "error, and an ambiguous one lists the candidate cities, instead of a guess. Park "
    "nicknames and common "
    "misspellings (e.g. 'the Smokies', 'Yelowstone') are recognized, and a park named inside a "
    "longer query leads the results. "
    "Do not use for: details about one named park (get_park_details), hikes or things to do "
    "inside one park (find_things_to_do), non-NPS places, or destinations outside the US. Provide at least one of query, state, or activity; "
    "combine them when the user gives several."
)

SEARCH_QUERY = (
    "Free-text keywords or trip intent matched against NPS site names, descriptions, and "
    "traits, or a 'near <US city>' phrase for a distance-ranked list. Examples: 'dark sky', "
    "'waterfalls', 'fall color', 'Acadia', 'national parks near Denver'. Omit when "
    "filtering only by state or activity."
)

STATE_FILTER = (
    "US state or territory as a two-letter code or full name. Examples: 'UT', 'CA', "
    "'Arizona', 'New Mexico'. Units that span several states match each of them."
)

ACTIVITY_FILTER = (
    "NPS activity name. Examples: 'hiking', 'camping', 'stargazing', 'fishing', 'kayaking'."
)

SEARCH_LIMIT = "Maximum number of parks to return, 1–50. Default 20."

FIND_EVENTS_DESCRIPTION = (
    "Use this when the user asks about scheduled ranger programs, guided tours, talks, "
    "astronomy or star-party nights, Junior Ranger activities, or special events at NPS "
    "sites (e.g. 'ranger programs at Yellowstone', 'star parties at Bryce this month'). "
    "Returns upcoming listings from the NPS events feed (via TrailVerse; the feed is cached "
    "and can be up to a few days old) with dates, times, locations, and registration links "
    "when provided. "
    "Do not use for: general park information, conditions, or closures (get_park_details); "
    "itineraries (plan_trip); registering or booking (not supported). When the NPS feed "
    "lists nothing for a named park, passages about programs from the park's own official "
    "pages are added, with their links. An empty result means no events are listed, not "
    "that the park is closed."
)

EVENTS_PARK_CODE = (
    "Optional NPS park code or site name to filter by. Examples: 'yell', 'Bryce Canyon'. "
    "Unknown or ambiguous names return an error with candidates."
)

EVENTS_CATEGORY = (
    "Optional exact category for TrailVerse-curated events (e.g. 'ranger-program', "
    "'guided-tour', 'festival'). NPS feed events are not filtered by category, so leave "
    "this empty unless the user asks for a specific category."
)

EVENTS_LIMIT = "Maximum number of events to return, 1–20. Default 10."


GET_BOOKING_LINKS_DESCRIPTION = (
    "Use this when the user wants to search flights, places to stay or rental cars for a trip "
    "to one NPS site, or asks which airport or town to use, without asking for a day-by-day "
    "itinerary (e.g. 'where should we stay near Zion in May?', 'which airport for Glacier?'). "
    "Returns the park's gateway airports and towns from TrailVerse's catalog with plain search "
    "links (Google Flights, Booking.com and Airbnb, and KAYAK or Expedia for cars) filled in "
    "with the "
    "dates, travelers and departure city the user gave, plus the park's official campground "
    "and permit pages on Recreation.gov. The links are searches: they show no prices or "
    "availability and book nothing. "
    "Do not use for: a day-by-day itinerary (plan_trip, which can include the same links), "
    "park facts or conditions (get_park_details, get_live_conditions), prices or availability "
    "(not supported), or non-NPS places."
)

BOOKING_PARK_CODE = (
    "NPS park code or NPS site name. Examples: 'zion', 'Glacier', 'Rocky Mountain National Park'."
)
BOOKING_START_DATE = "Optional trip start date, YYYY-MM-DD, only when the user gave one."
BOOKING_END_DATE = "Optional trip end date, YYYY-MM-DD, only when the user gave one."
BOOKING_TRAVEL_MONTH = "Optional travel month when the user gave a month but no dates. Examples: 'July', '7'."
BOOKING_ADULTS = "Optional number of adults, 1–20, only when the user said."
BOOKING_CHILDREN = "Optional number of children, 0–20, only when the user said."
BOOKING_FROM_CITY = (
    "Optional city the user is traveling from, only when the user named it. Leave empty "
    "otherwise; it is never guessed."
)
BOOKING_TRAVEL_MODE = (
    "Optional: 'fly' or 'drive'. 'drive' means the user drives their own vehicle, so flight "
    "and rental car searches are left out."
)
BOOKING_LODGING = (
    "Optional: 'camping' when the user is camping (no hotel search), 'booked' when lodging "
    "is already booked."
)
BOOKING_CATEGORIES = (
    "Optional subset of 'flights', 'lodging', 'rental_car' to return only what the user asked "
    "about. Default: all that apply."
)

GET_LIVE_CONDITIONS_DESCRIPTION = (
    "Use this when the user asks whether a specific road, trail, parking area or vehicle route "
    "at one NPS site is open, closed, full or restricted now (e.g. 'is Trail Ridge Road open?', "
    "'does the Bear Lake lot fill up?', 'can a 30-foot RV drive Going-to-the-Sun Road?'), or "
    "when get_park_details shows no alert about it. Searches the web for the park's own "
    "official pages (nps.gov, recreation.gov and other official operators only) and returns "
    "passages copied from those pages, each with its link and the time it was read. Takes "
    "several seconds. "
    "Do not use for: general park information, weather or NPS alerts (get_park_details), "
    "itineraries (plan_trip), events (find_events), or non-NPS places. A topic with no "
    "passage is unknown, not open or closed."
)

LIVE_PARK_CODE = BOOKING_PARK_CODE
LIVE_QUESTION = (
    "The user's question in their own words, including any road, trail or parking area they "
    "named. Example: 'Is Trail Ridge Road open?'"
)
LIVE_TOPICS = (
    "Optional subset of 'roads', 'parking', 'trail_conditions', 'vehicle_restrictions', "
    "'alerts_closures' (at most 3). Default: chosen from the question."
)

FIND_THINGS_TO_DO_DESCRIPTION = (
    "Use this when the user wants specific hikes, walks, viewpoints, tours or other things to "
    "do inside one NPS site (e.g. 'easy hikes in Rocky Mountain', 'short walks at Zion with "
    "kids', 'tours at Mammoth Cave'). Returns named entries from the NPS things-to-do records "
    "for that park via TrailVerse (cached; can be several days old): title, short "
    "description, duration, season, whether a reservation or fee applies, and the NPS page. "
    "NPS gives durations, not difficulty ratings, so 'easy' or 'short' requests list the "
    "shortest matches first. "
    "Do not use for: choosing which park to visit (search_parks), whether a trail is open "
    "today (get_live_conditions), day-by-day plans (plan_trip), or non-NPS places."
)

THINGS_PARK_CODE = BOOKING_PARK_CODE
THINGS_QUERY = (
    "Optional keywords in the user's words. Examples: 'easy hikes', 'waterfalls', 'scenic "
    "drives', 'kids'. Omit to list the park's things to do."
)
THINGS_MAX_HOURS = "Optional maximum duration in hours, when the user gave a time limit. Example: 2."
THINGS_LIMIT = "Maximum number of results, 1–20. Default 10."
