'use strict';

/**
 * Practical gateways for national parks, used to build plain booking search links.
 *
 * Keyed by NPS park code. The park catalog (NPS records, filtered with
 * utils/nationalParks.isNationalParkRecord) decides which parks exist; this table
 * only adds travel knowledge where the nearest airport is not the practical one.
 * A national park with no entry here still gets links from the generic fallback
 * in utils/travelSearchLinks.js (nearest large airports by straight-line distance
 * and a lodging search near the park), so a newly designated park needs no code.
 *
 * Fields
 *   airports   ordered, most practical first. role: primary | alternative | regional.
 *              note says which side of the park or which trip it suits (no drive
 *              times: those are measured, never estimated here).
 *              months: commercial service is seasonal; listed months only.
 *   towns      lodging search places ("Town, State"), main gateway first.
  townSides  optional, per town: side (a short key, so towns on different sides
             can be offered together) and note (which side of the park or which
             entrance the town serves). Stable access knowledge only.
 *   access     drive | boat | fly_in | island | urban
 *   rentalCar  whether a rental car from the arrival airport is normally useful.
 *   note       one line on how people actually get in, when it is not by road.
 *
 * Facts here are stable access knowledge, not schedules, prices or availability.
 */
const PARK_GATEWAYS = {
  acad: { airports: [
    { code: 'BGR', name: 'Bangor', role: 'primary', note: 'Closest airport with regular jet service' },
    { code: 'BHB', name: 'Hancock County-Bar Harbor', role: 'regional', note: 'Small airport near the park with limited commuter flights' },
    { code: 'PWM', name: 'Portland, Maine', role: 'alternative', note: 'More flight choices, farther from the park' },
    { code: 'BOS', name: 'Boston Logan', role: 'alternative', note: 'Largest choice of flights; a long drive to the park' },
  ], towns: ['Bar Harbor, Maine', 'Ellsworth, Maine', 'Southwest Harbor, Maine'], access: 'drive', rentalCar: true },
  arch: { airports: [
    { code: 'GJT', name: 'Grand Junction', role: 'primary', note: 'Nearest airport with regular service' },
    { code: 'SLC', name: 'Salt Lake City', role: 'alternative', note: 'Major hub; often cheaper, a longer drive' },
  ], towns: ['Moab, Utah'], access: 'drive', rentalCar: true },
  badl: { airports: [
    { code: 'RAP', name: 'Rapid City', role: 'primary', note: 'Nearest airport; also serves Wind Cave and the Black Hills' },
  ], towns: ['Wall, South Dakota', 'Interior, South Dakota', 'Rapid City, South Dakota'], access: 'drive', rentalCar: true },
  bibe: { airports: [
    { code: 'MAF', name: 'Midland', role: 'primary', note: 'Nearest airport with regular service; the park is very remote' },
    { code: 'ELP', name: 'El Paso', role: 'alternative', note: 'More flights; a longer drive' },
  ], towns: ['Terlingua, Texas', 'Alpine, Texas', 'Marathon, Texas'], access: 'drive', rentalCar: true },
  bisc: { airports: [
    { code: 'MIA', name: 'Miami', role: 'primary', note: 'Nearest major airport' },
    { code: 'FLL', name: 'Fort Lauderdale', role: 'alternative', note: 'Alternative South Florida airport' },
  ], towns: ['Homestead, Florida', 'Florida City, Florida'], access: 'boat', rentalCar: true,
  note: 'Most of the park is water: drive to the Dante Fascell Visitor Center, then explore by boat tour, paddle or private boat.' },
  blca: { airports: [
    { code: 'MTJ', name: 'Montrose', role: 'primary', note: 'Nearest airport, close to the South Rim' },
    { code: 'GJT', name: 'Grand Junction', role: 'alternative', note: 'Alternative regional airport' },
    { code: 'DEN', name: 'Denver', role: 'alternative', note: 'Major hub; a long drive' },
  ], towns: ['Montrose, Colorado'], access: 'drive', rentalCar: true },
  brca: { airports: [
    { code: 'CDC', name: 'Cedar City', role: 'regional', note: 'Nearest airport with regular service' },
    { code: 'LAS', name: 'Las Vegas', role: 'primary', note: 'Most flight choices; pairs well with Zion' },
    { code: 'SLC', name: 'Salt Lake City', role: 'alternative', note: 'Major hub north of the park' },
  ], towns: ['Bryce Canyon City, Utah', 'Tropic, Utah', 'Panguitch, Utah'], access: 'drive', rentalCar: true },
  cany: { airports: [
    { code: 'GJT', name: 'Grand Junction', role: 'primary', note: 'Nearest airport with regular service' },
    { code: 'SLC', name: 'Salt Lake City', role: 'alternative', note: 'Major hub; often cheaper, a longer drive' },
  ], towns: ['Moab, Utah', 'Monticello, Utah'],
    townSides: { 'Moab, Utah': { side: 'north', note: 'Island in the Sky district' }, 'Monticello, Utah': { side: 'south', note: 'Needles district' } }, access: 'drive', rentalCar: true,
  note: 'Island in the Sky is reached from Moab and the Needles from Monticello; the districts are not connected by a road inside the park.' },
  care: { airports: [
    { code: 'SLC', name: 'Salt Lake City', role: 'primary', note: 'Major hub; the park has no nearby airport with regular service' },
    { code: 'GJT', name: 'Grand Junction', role: 'alternative', note: 'Regional airport to the east' },
    { code: 'LAS', name: 'Las Vegas', role: 'alternative', note: 'Works for a trip that also covers Zion and Bryce Canyon' },
  ], towns: ['Torrey, Utah'], access: 'drive', rentalCar: true },
  cave: { airports: [
    { code: 'ELP', name: 'El Paso', role: 'primary', note: 'Nearest major airport; also serves Guadalupe Mountains and White Sands' },
    { code: 'MAF', name: 'Midland', role: 'alternative', note: 'Alternative regional airport' },
  ], towns: ['Carlsbad, New Mexico', 'Whites City, New Mexico'], access: 'drive', rentalCar: true },
  chis: { airports: [
    { code: 'LAX', name: 'Los Angeles', role: 'primary', note: 'Most flight choices; drive to the Ventura or Oxnard harbors for the boats' },
    { code: 'SBA', name: 'Santa Barbara', role: 'alternative', note: 'Closest airport to Ventura Harbor' },
  ], towns: ['Ventura, California', 'Oxnard, California'], access: 'boat', rentalCar: true,
  note: 'The islands are reached only by the park concessioner boats or planes, or by private boat; there are no cars on the islands.' },
  chir: { airports: [
    { code: 'TUS', name: 'Tucson', role: 'primary', note: 'Nearest major airport' },
    { code: 'PHX', name: 'Phoenix', role: 'alternative', note: 'Major hub; a longer drive' },
  ], towns: ['Willcox, Arizona'], access: 'drive', rentalCar: true },
  cong: { airports: [
    { code: 'CAE', name: 'Columbia', role: 'primary', note: 'Nearest airport' },
    { code: 'CLT', name: 'Charlotte', role: 'alternative', note: 'Major hub with more flights' },
  ], towns: ['Columbia, South Carolina'], access: 'drive', rentalCar: true },
  crla: { airports: [
    { code: 'MFR', name: 'Medford', role: 'primary', note: 'Nearest airport with regular service' },
    { code: 'RDM', name: 'Redmond (Bend)', role: 'alternative', note: 'Alternative regional airport to the north' },
    { code: 'PDX', name: 'Portland', role: 'alternative', note: 'Major hub; a long drive' },
  ], towns: ['Klamath Falls, Oregon', 'Prospect, Oregon', 'Chiloquin, Oregon'], access: 'drive', rentalCar: true,
  note: 'Heavy snow closes most park roads, including Rim Drive, for much of the year.' },
  cuva: { airports: [
    { code: 'CLE', name: 'Cleveland', role: 'primary', note: 'Nearest major airport' },
    { code: 'CAK', name: 'Akron-Canton', role: 'alternative', note: 'Smaller airport south of the park' },
  ], towns: ['Akron, Ohio', 'Hudson, Ohio', 'Cleveland, Ohio'], access: 'drive', rentalCar: true },
  deva: { airports: [
    { code: 'LAS', name: 'Las Vegas', role: 'primary', note: 'Most practical airport for most visits' },
    { code: 'LAX', name: 'Los Angeles', role: 'alternative', note: 'Works for the west side of the park; a long drive' },
  ], towns: ['Beatty, Nevada', 'Pahrump, Nevada', 'Lone Pine, California'],
    townSides: { 'Beatty, Nevada': { side: 'east', note: 'East side, in Nevada' }, 'Pahrump, Nevada': { side: 'southeast', note: 'Southeast, in Nevada' }, 'Lone Pine, California': { side: 'west', note: 'West side, in California' } }, access: 'drive', rentalCar: true },
  dena: { airports: [
    { code: 'ANC', name: 'Anchorage', role: 'primary', note: 'Main gateway; drive north or take the Alaska Railroad' },
    { code: 'FAI', name: 'Fairbanks', role: 'alternative', note: 'Closer to the park entrance with fewer flights' },
  ], towns: ['Healy, Alaska', 'Denali National Park, Alaska'], access: 'drive', rentalCar: true,
  note: 'Private vehicles may drive only the first part of the park road; travel deeper into the park is by park bus.' },
  drto: { airports: [
    { code: 'EYW', name: 'Key West', role: 'primary', note: 'Closest airport to the ferry and seaplane departures' },
    { code: 'MIA', name: 'Miami', role: 'alternative', note: 'More flights; then a long drive down the Keys' },
  ], towns: ['Key West, Florida'], access: 'boat', rentalCar: false,
  note: 'The park is reached only by the official ferry or seaplane from Key West, or by private boat.' },
  ever: { airports: [
    { code: 'MIA', name: 'Miami', role: 'primary', note: 'Nearest major airport for the Homestead entrance' },
    { code: 'FLL', name: 'Fort Lauderdale', role: 'alternative', note: 'Alternative South Florida airport' },
    { code: 'RSW', name: 'Fort Myers', role: 'alternative', note: 'Best for the Gulf Coast side near Everglades City' },
  ], towns: ['Homestead, Florida', 'Florida City, Florida', 'Everglades City, Florida'],
    townSides: { 'Homestead, Florida': { side: 'east', note: 'East side, near the main entrance' }, 'Florida City, Florida': { side: 'east', note: 'East side, near the main entrance' }, 'Everglades City, Florida': { side: 'gulf', note: 'Gulf Coast side' } }, access: 'drive', rentalCar: true },
  gaar: { airports: [
    { code: 'FAI', name: 'Fairbanks', role: 'primary', note: 'Hub for air taxis to Bettles and the park' },
  ], towns: ['Fairbanks, Alaska'], access: 'fly_in', rentalCar: false,
  note: 'There are no roads into the park; visitors fly in by air taxi, usually from Fairbanks via Bettles.' },
  jeff: { airports: [
    { code: 'STL', name: 'St. Louis Lambert', role: 'primary', note: 'MetroLink light rail connects the airport and downtown' },
  ], towns: ['St. Louis, Missouri'], access: 'urban', rentalCar: false },
  glba: { airports: [
    { code: 'JNU', name: 'Juneau', role: 'primary', note: 'Hub for flights and ferries to Gustavus' },
    { code: 'GST', name: 'Gustavus', role: 'regional', note: 'Next to the park; summer jet service from Juneau', months: [5, 6, 7, 8, 9] },
  ], towns: ['Gustavus, Alaska', 'Juneau, Alaska'], access: 'fly_in', rentalCar: false,
  note: 'No roads reach the park: fly or take a ferry to Gustavus; most of the bay is seen by tour boat or cruise ship.' },
  glac: { airports: [
    { code: 'FCA', name: 'Glacier Park International (Kalispell)', role: 'primary', note: 'Closest airport, near West Glacier' },
    { code: 'MSO', name: 'Missoula', role: 'alternative', note: 'More flights; farther from the park' },
    { code: 'GTF', name: 'Great Falls', role: 'alternative', note: 'Option for the east side (St. Mary and Many Glacier)' },
  ], towns: ['West Glacier, Montana', 'Whitefish, Montana', 'Columbia Falls, Montana', 'St. Mary, Montana', 'East Glacier Park, Montana'],
    townSides: { 'West Glacier, Montana': { side: 'west', note: 'West side, at the West entrance' }, 'Whitefish, Montana': { side: 'west', note: 'West side' }, 'Columbia Falls, Montana': { side: 'west', note: 'West side' }, 'St. Mary, Montana': { side: 'east', note: 'East side, at the St. Mary entrance' }, 'East Glacier Park, Montana': { side: 'east', note: 'East side, near Two Medicine' } }, access: 'drive', rentalCar: true },
  grca: { airports: [
    { code: 'FLG', name: 'Flagstaff', role: 'regional', note: 'Closest airport to the South Rim' },
    { code: 'PHX', name: 'Phoenix', role: 'primary', note: 'Most flight choices for the South Rim' },
    { code: 'LAS', name: 'Las Vegas', role: 'alternative', note: 'Works for the South or North Rim, and for trips with Zion' },
    { code: 'SGU', name: 'St. George', role: 'regional', note: 'Closest airport to the North Rim, which opens only in summer and fall' },
  ], towns: ['Tusayan, Arizona', 'Williams, Arizona', 'Flagstaff, Arizona', 'Kanab, Utah'],
    townSides: { 'Tusayan, Arizona': { side: 'south', note: 'South Rim' }, 'Williams, Arizona': { side: 'south', note: 'South Rim side' }, 'Flagstaff, Arizona': { side: 'south', note: 'South Rim side' }, 'Kanab, Utah': { side: 'north', note: 'North Rim side' } }, access: 'drive', rentalCar: true,
  note: 'The South Rim is open all year; the North Rim is seasonal and far from the South Rim by road.' },
  grte: { airports: [
    { code: 'JAC', name: 'Jackson Hole', role: 'primary', note: 'Inside the park; often pricier' },
    { code: 'IDA', name: 'Idaho Falls', role: 'alternative', note: 'Often cheaper; over Teton Pass' },
    { code: 'SLC', name: 'Salt Lake City', role: 'alternative', note: 'Major hub; a long drive' },
  ], towns: ['Jackson, Wyoming'], access: 'drive', rentalCar: true },
  grba: { airports: [
    { code: 'SLC', name: 'Salt Lake City', role: 'primary', note: 'Nearest major airport; the park is remote' },
    { code: 'LAS', name: 'Las Vegas', role: 'alternative', note: 'Major hub to the south; a long drive' },
  ], towns: ['Baker, Nevada', 'Ely, Nevada'], access: 'drive', rentalCar: true },
  grsa: { airports: [
    { code: 'COS', name: 'Colorado Springs', role: 'primary', note: 'Nearest airport with many flights' },
    { code: 'ALS', name: 'San Luis Valley Regional (Alamosa)', role: 'regional', note: 'Close to the park with limited service' },
    { code: 'DEN', name: 'Denver', role: 'alternative', note: 'Major hub; a long drive' },
  ], towns: ['Alamosa, Colorado', 'Mosca, Colorado'], access: 'drive', rentalCar: true },
  grsm: { airports: [
    { code: 'TYS', name: 'Knoxville', role: 'primary', note: 'Best for the Tennessee side (Gatlinburg, Cades Cove)' },
    { code: 'AVL', name: 'Asheville', role: 'alternative', note: 'Best for the North Carolina side (Cherokee)' },
  ], towns: ['Gatlinburg, Tennessee', 'Pigeon Forge, Tennessee', 'Townsend, Tennessee', 'Cherokee, North Carolina', 'Bryson City, North Carolina'],
    townSides: { 'Gatlinburg, Tennessee': { side: 'tennessee', note: 'Tennessee side' }, 'Pigeon Forge, Tennessee': { side: 'tennessee', note: 'Tennessee side' }, 'Townsend, Tennessee': { side: 'tennessee', note: 'Tennessee side, near Cades Cove' }, 'Cherokee, North Carolina': { side: 'north_carolina', note: 'North Carolina side' }, 'Bryson City, North Carolina': { side: 'north_carolina', note: 'North Carolina side' } }, access: 'drive', rentalCar: true },
  gumo: { airports: [
    { code: 'ELP', name: 'El Paso', role: 'primary', note: 'Nearest major airport' },
    { code: 'MAF', name: 'Midland', role: 'alternative', note: 'Alternative regional airport' },
  ], towns: ['Carlsbad, New Mexico', 'Van Horn, Texas', 'Whites City, New Mexico'], access: 'drive', rentalCar: true,
  note: 'There is no lodging inside the park beyond campgrounds.' },
  hale: { airports: [
    { code: 'OGG', name: 'Kahului (Maui)', role: 'primary', note: "Maui's main airport" },
  ], towns: ['Kula, Hawaii', 'Paia, Hawaii', 'Kahului, Hawaii', 'Hana, Hawaii'],
    townSides: { 'Kula, Hawaii': { side: 'summit', note: 'Summit District side' }, 'Paia, Hawaii': { side: 'summit', note: 'Summit District side' }, 'Kahului, Hawaii': { side: 'summit', note: 'Summit District side' }, 'Hana, Hawaii': { side: 'coast', note: 'Kipahulu District side' } }, access: 'island', rentalCar: true,
  note: 'The summit and the coastal Kipahulu district are reached by separate roads; there is no road between them inside the park.' },
  havo: { airports: [
    { code: 'ITO', name: 'Hilo', role: 'primary', note: 'Closest airport to the park' },
    { code: 'KOA', name: 'Kona', role: 'alternative', note: 'More mainland flights; on the far side of the island' },
  ], towns: ['Volcano, Hawaii', 'Hilo, Hawaii'], access: 'island', rentalCar: true },
  hosp: { airports: [
    { code: 'LIT', name: 'Little Rock', role: 'primary', note: 'Nearest airport with regular service' },
  ], towns: ['Hot Springs, Arkansas'], access: 'drive', rentalCar: true },
  indu: { airports: [
    { code: 'ORD', name: "Chicago O'Hare", role: 'primary', note: 'Most flights; the South Shore Line train also reaches the park area' },
    { code: 'MDW', name: 'Chicago Midway', role: 'alternative', note: 'Closer Chicago airport' },
  ], towns: ['Chesterton, Indiana', 'Michigan City, Indiana', 'Porter, Indiana'], access: 'drive', rentalCar: true },
  isro: { airports: [
    { code: 'CMX', name: 'Houghton County', role: 'regional', note: 'Near the Houghton ferry and seaplane' },
    { code: 'DLH', name: 'Duluth', role: 'alternative', note: 'For the Grand Portage, Minnesota ferries' },
    { code: 'MSP', name: 'Minneapolis-St. Paul', role: 'alternative', note: 'Major hub; a long drive to Grand Portage' },
  ], towns: ['Houghton, Michigan', 'Copper Harbor, Michigan', 'Grand Portage, Minnesota'], access: 'boat', rentalCar: true,
  note: 'The island is reached only by ferry or seaplane from Michigan or Minnesota; a car is useful only to reach the port. The park is closed in winter.' },
  jotr: { airports: [
    { code: 'PSP', name: 'Palm Springs', role: 'primary', note: 'Closest airport' },
    { code: 'ONT', name: 'Ontario', role: 'alternative', note: 'Alternative Southern California airport' },
    { code: 'LAX', name: 'Los Angeles', role: 'alternative', note: 'Most flights; a long drive' },
  ], towns: ['Twentynine Palms, California', 'Yucca Valley, California', 'Joshua Tree, California'], access: 'drive', rentalCar: true },
  katm: { airports: [
    { code: 'ANC', name: 'Anchorage', role: 'primary', note: 'Fly on to King Salmon, then floatplane to Brooks Camp' },
    { code: 'AKN', name: 'King Salmon', role: 'regional', note: 'Floatplanes to Brooks Camp leave from here' },
  ], towns: ['King Salmon, Alaska', 'Anchorage, Alaska'], access: 'fly_in', rentalCar: false,
  note: 'There are no roads to the park; visitors fly in, most often to Brooks Camp by floatplane.' },
  kefj: { airports: [
    { code: 'ANC', name: 'Anchorage', role: 'primary', note: 'Drive or take the Alaska Railroad to Seward' },
  ], towns: ['Seward, Alaska'], access: 'drive', rentalCar: true,
  note: 'Exit Glacier is reached by road from Seward; the fjords are seen by boat tour from Seward.' },
  kova: { airports: [
    { code: 'OTZ', name: 'Kotzebue', role: 'primary', note: 'Hub for air taxis into the park' },
    { code: 'ANC', name: 'Anchorage', role: 'alternative', note: 'Connect here to Kotzebue' },
  ], towns: ['Kotzebue, Alaska'], access: 'fly_in', rentalCar: false,
  note: 'There are no roads to the park; visitors fly in by air taxi, usually from Kotzebue.' },
  lacl: { airports: [
    { code: 'ANC', name: 'Anchorage', role: 'primary', note: 'Air taxis to Port Alsworth and the park leave from the Anchorage area' },
  ], towns: ['Anchorage, Alaska'], access: 'fly_in', rentalCar: false,
  note: 'There are no roads to the park; visitors fly in by small plane, usually from Anchorage.' },
  lavo: { airports: [
    { code: 'RDD', name: 'Redding', role: 'primary', note: 'Closest airport, west of the park' },
    { code: 'RNO', name: 'Reno', role: 'alternative', note: 'More flights, east of the park' },
    { code: 'SMF', name: 'Sacramento', role: 'alternative', note: 'Major airport to the south' },
  ], towns: ['Chester, California', 'Mineral, California', 'Redding, California'], access: 'drive', rentalCar: true,
  note: 'The main park highway closes to through traffic in winter.' },
  maca: { airports: [
    { code: 'BNA', name: 'Nashville', role: 'primary', note: 'Major airport with many flights' },
    { code: 'SDF', name: 'Louisville', role: 'alternative', note: 'Alternative airport to the north' },
  ], towns: ['Cave City, Kentucky', 'Bowling Green, Kentucky'], access: 'drive', rentalCar: true },
  meve: { airports: [
    { code: 'DRO', name: 'Durango', role: 'primary', note: 'Nearest airport with regular service' },
    { code: 'CEZ', name: 'Cortez', role: 'regional', note: 'Very close to the park with limited service' },
  ], towns: ['Cortez, Colorado', 'Mancos, Colorado', 'Durango, Colorado'], access: 'drive', rentalCar: true },
  mora: { airports: [
    { code: 'SEA', name: 'Seattle-Tacoma', role: 'primary', note: 'Nearest major airport' },
    { code: 'PDX', name: 'Portland', role: 'alternative', note: 'Works for the south side of the park' },
  ], towns: ['Ashford, Washington', 'Packwood, Washington', 'Enumclaw, Washington'],
    townSides: { 'Ashford, Washington': { side: 'southwest', note: 'Southwest, at the Nisqually entrance to Paradise' }, 'Packwood, Washington': { side: 'southeast', note: 'Southeast, near the Stevens Canyon entrance' }, 'Enumclaw, Washington': { side: 'northeast', note: 'Northeast, toward Sunrise and White River' } }, access: 'drive', rentalCar: true },
  npsa: { airports: [
    { code: 'PPG', name: 'Pago Pago', role: 'primary', note: 'Reached by limited flights, mainly from Honolulu' },
  ], towns: ['Pago Pago, American Samoa'], access: 'island', rentalCar: false,
  note: 'Flights are infrequent; a car can be rented locally on Tutuila.' },
  neri: { airports: [
    { code: 'CRW', name: 'Charleston, West Virginia', role: 'primary', note: 'Nearest airport with regular service' },
    { code: 'LWB', name: 'Greenbrier Valley', role: 'regional', note: 'Small airport east of the park' },
    { code: 'ROA', name: 'Roanoke', role: 'alternative', note: 'Alternative regional airport' },
  ], towns: ['Fayetteville, West Virginia', 'Beckley, West Virginia', 'Oak Hill, West Virginia'], access: 'drive', rentalCar: true },
  noca: { airports: [
    { code: 'SEA', name: 'Seattle-Tacoma', role: 'primary', note: 'Most flights' },
    { code: 'BLI', name: 'Bellingham', role: 'alternative', note: 'Closer to the west side of the park' },
  ], towns: ['Marblemount, Washington', 'Concrete, Washington', 'Winthrop, Washington', 'Mazama, Washington'],
    townSides: { 'Marblemount, Washington': { side: 'west', note: 'West side, on Highway 20' }, 'Concrete, Washington': { side: 'west', note: 'West side, on Highway 20' }, 'Winthrop, Washington': { side: 'east', note: 'East side, on Highway 20' }, 'Mazama, Washington': { side: 'east', note: 'East side, on Highway 20' } }, access: 'drive', rentalCar: true,
  note: 'The North Cascades Highway closes in winter; Stehekin is reached only by boat, floatplane or trail.' },
  olym: { airports: [
    { code: 'SEA', name: 'Seattle-Tacoma', role: 'primary', note: 'Nearest major airport; some routes use a Puget Sound ferry' },
  ], towns: ['Port Angeles, Washington', 'Forks, Washington', 'Sequim, Washington', 'Quinault, Washington'],
    townSides: { 'Port Angeles, Washington': { side: 'north', note: 'North side, near Hurricane Ridge' }, 'Forks, Washington': { side: 'west', note: 'West side, near the Hoh and the coast' }, 'Sequim, Washington': { side: 'north', note: 'North side, east of Port Angeles' }, 'Quinault, Washington': { side: 'southwest', note: 'Southwest, at the Quinault Rain Forest' } }, access: 'drive', rentalCar: true,
  note: 'The park has no road through its center; the coast, rainforests and Hurricane Ridge are reached separately.' },
  pefo: { airports: [
    { code: 'FLG', name: 'Flagstaff', role: 'regional', note: 'Closest airport' },
    { code: 'PHX', name: 'Phoenix', role: 'primary', note: 'Most flight choices' },
    { code: 'ABQ', name: 'Albuquerque', role: 'alternative', note: 'Major airport to the east' },
  ], towns: ['Holbrook, Arizona'], access: 'drive', rentalCar: true },
  pinn: { airports: [
    { code: 'SJC', name: 'San Jose', role: 'primary', note: 'Best for the east entrance' },
    { code: 'MRY', name: 'Monterey', role: 'alternative', note: 'Best for the west entrance' },
    { code: 'SFO', name: 'San Francisco', role: 'alternative', note: 'Most flights; a longer drive' },
  ], towns: ['Hollister, California', 'Soledad, California', 'King City, California'], access: 'drive', rentalCar: true,
  note: 'No road connects the east and west entrances inside the park.' },
  redw: { airports: [
    { code: 'ACV', name: 'California Redwood Coast-Humboldt County', role: 'primary', note: 'Closest airport with regular service' },
    { code: 'CEC', name: 'Crescent City', role: 'regional', note: 'Very close to the park with limited service' },
    { code: 'MFR', name: 'Medford', role: 'alternative', note: 'Alternative airport in Oregon' },
  ], towns: ['Crescent City, California', 'Orick, California', 'Klamath, California', 'Arcata, California'],
    townSides: { 'Crescent City, California': { side: 'north', note: 'North end' }, 'Klamath, California': { side: 'middle', note: 'Middle of the parks' }, 'Orick, California': { side: 'south', note: 'South end' }, 'Arcata, California': { side: 'south', note: 'South, farther from the parks' } }, access: 'drive', rentalCar: true },
  romo: { airports: [
    { code: 'DEN', name: 'Denver', role: 'primary', note: 'Nearest major airport' },
  ], towns: ['Estes Park, Colorado', 'Grand Lake, Colorado'],
    townSides: { 'Estes Park, Colorado': { side: 'east', note: 'East side, near the Beaver Meadows and Fall River entrances' }, 'Grand Lake, Colorado': { side: 'west', note: 'West side, near the Grand Lake entrance' } }, access: 'drive', rentalCar: true },
  sagu: { airports: [
    { code: 'TUS', name: 'Tucson', role: 'primary', note: 'Close to both park districts' },
    { code: 'PHX', name: 'Phoenix', role: 'alternative', note: 'Major hub to the north' },
  ], towns: ['Tucson, Arizona'], access: 'drive', rentalCar: true },
  seki: { airports: [
    { code: 'FAT', name: 'Fresno Yosemite', role: 'primary', note: 'Nearest airport with regular service' },
    { code: 'LAX', name: 'Los Angeles', role: 'alternative', note: 'Most flights; a long drive' },
  ], towns: ['Three Rivers, California', 'Visalia, California', 'Fresno, California'],
    townSides: { 'Three Rivers, California': { side: 'sequoia', note: 'Sequoia side, on Highway 198' }, 'Visalia, California': { side: 'sequoia', note: 'Sequoia side, on Highway 198' }, 'Fresno, California': { side: 'kings', note: 'Kings Canyon side, on Highway 180' } }, access: 'drive', rentalCar: true },
  shen: { airports: [
    { code: 'IAD', name: 'Washington Dulles', role: 'primary', note: 'Best for the north end near Front Royal' },
    { code: 'CHO', name: 'Charlottesville', role: 'regional', note: 'Best for the south end' },
    { code: 'DCA', name: 'Washington Reagan', role: 'alternative', note: 'Alternative Washington airport' },
  ], towns: ['Luray, Virginia', 'Front Royal, Virginia', 'Waynesboro, Virginia', 'Charlottesville, Virginia'],
    townSides: { 'Front Royal, Virginia': { side: 'north', note: 'North end' }, 'Luray, Virginia': { side: 'central', note: 'Central section' }, 'Waynesboro, Virginia': { side: 'south', note: 'South end' }, 'Charlottesville, Virginia': { side: 'south', note: 'Near the south end' } }, access: 'drive', rentalCar: true },
  thro: { airports: [
    { code: 'BIS', name: 'Bismarck', role: 'primary', note: 'Most practical airport' },
    { code: 'DIK', name: 'Dickinson', role: 'regional', note: 'Close to the South Unit with limited service' },
  ], towns: ['Medora, North Dakota', 'Watford City, North Dakota'], access: 'drive', rentalCar: true,
  note: 'The South Unit (Medora) and North Unit are far apart by road.' },
  viis: { airports: [
    { code: 'STT', name: 'St. Thomas', role: 'primary', note: 'Take a ferry from St. Thomas to Cruz Bay on St. John' },
  ], towns: ['Cruz Bay, St. John, U.S. Virgin Islands'], access: 'island', rentalCar: false,
  note: 'The park is on St. John, reached by ferry from St. Thomas; cars are usually rented on St. John.' },
  voya: { airports: [
    { code: 'INL', name: 'International Falls', role: 'regional', note: 'Closest airport with limited service' },
    { code: 'DLH', name: 'Duluth', role: 'alternative', note: 'Regional airport to the south' },
    { code: 'MSP', name: 'Minneapolis-St. Paul', role: 'primary', note: 'Major hub; a long drive' },
  ], towns: ['International Falls, Minnesota', 'Kabetogama, Minnesota', 'Ash River, Minnesota', 'Crane Lake, Minnesota'], access: 'boat', rentalCar: true,
  note: 'Most of the park is water: drive to a visitor center, then go by boat tour, rental boat or canoe.' },
  whsa: { airports: [
    { code: 'ELP', name: 'El Paso', role: 'primary', note: 'Nearest major airport' },
    { code: 'ABQ', name: 'Albuquerque', role: 'alternative', note: 'Major airport to the north' },
  ], towns: ['Alamogordo, New Mexico', 'Las Cruces, New Mexico'], access: 'drive', rentalCar: true },
  wica: { airports: [
    { code: 'RAP', name: 'Rapid City', role: 'primary', note: 'Nearest airport; also serves Badlands' },
  ], towns: ['Hot Springs, South Dakota', 'Custer, South Dakota'], access: 'drive', rentalCar: true },
  wrst: { airports: [
    { code: 'ANC', name: 'Anchorage', role: 'primary', note: 'Main gateway; a long drive to the park' },
    { code: 'FAI', name: 'Fairbanks', role: 'alternative', note: 'Alternative Alaska gateway' },
  ], towns: ['Copper Center, Alaska', 'Glennallen, Alaska', 'McCarthy, Alaska'], access: 'drive', rentalCar: true,
  note: 'Many rental companies do not allow their cars on the gravel McCarthy Road; check the rental terms.' },
  yell: { airports: [
    { code: 'BZN', name: 'Bozeman Yellowstone', role: 'primary', note: 'Most flights; best for the north and west entrances' },
    { code: 'JAC', name: 'Jackson Hole', role: 'alternative', note: 'Best for the south entrance and a Grand Teton combination' },
    { code: 'WYS', name: 'Yellowstone (West Yellowstone)', role: 'regional', note: 'At the west entrance; summer service only', months: [6, 7, 8, 9] },
    { code: 'COD', name: 'Cody', role: 'regional', note: 'Best for the east entrance' },
    { code: 'SLC', name: 'Salt Lake City', role: 'alternative', note: 'Major hub; often cheaper, a long drive' },
  ], towns: ['West Yellowstone, Montana', 'Gardiner, Montana', 'Cody, Wyoming', 'Jackson, Wyoming'],
    townSides: { 'West Yellowstone, Montana': { side: 'west', note: 'At the West entrance' }, 'Gardiner, Montana': { side: 'north', note: 'At the North entrance' }, 'Cody, Wyoming': { side: 'east', note: 'East, on the road to the East entrance' }, 'Jackson, Wyoming': { side: 'south', note: 'South, through Grand Teton to the South entrance' } }, access: 'drive', rentalCar: true,
  note: 'Most park roads close to cars from early November to spring; in winter only the north road to Cooke City stays open.' },
  yose: { airports: [
    { code: 'FAT', name: 'Fresno Yosemite', role: 'primary', note: 'Nearest airport with regular service; best for the south entrance' },
    { code: 'SFO', name: 'San Francisco', role: 'alternative', note: 'Most flights; a longer drive from the west' },
    { code: 'SMF', name: 'Sacramento', role: 'alternative', note: 'Alternative Northern California airport' },
    { code: 'RNO', name: 'Reno', role: 'alternative', note: 'East side via Tioga Road, which opens only in summer and fall' },
  ], towns: ['Mariposa, California', 'Oakhurst, California', 'El Portal, California', 'Groveland, California'],
    townSides: { 'Mariposa, California': { side: 'west', note: 'West side, on Highway 140 to the Arch Rock entrance' }, 'Oakhurst, California': { side: 'south', note: 'South side, on Highway 41 to the South entrance' }, 'El Portal, California': { side: 'west', note: 'Just outside the Arch Rock entrance on Highway 140' }, 'Groveland, California': { side: 'northwest', note: 'Northwest, on Highway 120 to the Big Oak Flat entrance' } }, access: 'drive', rentalCar: true },
  zion: { airports: [
    { code: 'LAS', name: 'Las Vegas', role: 'primary', note: 'Most flight choices' },
    { code: 'SGU', name: 'St. George', role: 'regional', note: 'Closest airport with regular service' },
    { code: 'CDC', name: 'Cedar City', role: 'regional', note: 'Small airport north of the park' },
    { code: 'SLC', name: 'Salt Lake City', role: 'alternative', note: 'Major hub; a long drive' },
  ], towns: ['Springdale, Utah', 'Hurricane, Utah', 'Kanab, Utah'],
    townSides: { 'Springdale, Utah': { side: 'south', note: 'At the south entrance and Zion Canyon' }, 'Hurricane, Utah': { side: 'southwest', note: 'Southwest, on the road in to the south entrance' }, 'Kanab, Utah': { side: 'southeast', note: 'Southeast, toward the east entrance' } }, access: 'drive', rentalCar: true },
};

module.exports = { PARK_GATEWAYS };
