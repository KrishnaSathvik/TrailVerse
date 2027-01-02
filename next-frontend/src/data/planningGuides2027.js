/**
 * Trip-planning guides added for 2027. Same shape as the guides in guides.js, which lists them.
 *
 * Text may hold internal links written as [label](/path); GuideDetailClient turns them into links.
 * Keep quickAnswer, hubExcerpt, metaDescription and faq plain, because those also feed metadata and schema.
 *
 * Park facts were read on NPS, Interior and Recreation.gov pages on the verifiedAt date.
 * Where a park had not published 2027 details, the guide says so instead of reusing 2026.
 * Day counts are TrailVerse suggestions. Drive times were measured on Google Maps, not estimated.
 */

import parkVisitFacts from './parkVisitFacts.json';

const CHECKED = '2026-12-26';
/** Ocmulgee Mounds added, from its own NPS pages. Nothing else in these guides was checked again. */
const OCMULGEE_ADDED = '2027-01-02';

const park = (label, slug) => `[${label}](/parks/${slug})`;

const ACAD = park('Acadia', 'acadia-national-park');
const NPSA = park('American Samoa', 'national-park-of-american-samoa');
const ARCH = park('Arches', 'arches-national-park');
const BADL = park('Badlands', 'badlands-national-park');
const BIBE = park('Big Bend', 'big-bend-national-park');
const BISC = park('Biscayne', 'biscayne-national-park');
const BLCA = park('Black Canyon of the Gunnison', 'black-canyon-of-the-gunnison-national-park');
const BRCA = park('Bryce Canyon', 'bryce-canyon-national-park');
const CANY = park('Canyonlands', 'canyonlands-national-park');
const CARE = park('Capitol Reef', 'capitol-reef-national-park');
const CAVE = park('Carlsbad Caverns', 'carlsbad-caverns-national-park');
const CHIS = park('Channel Islands', 'channel-islands-national-park');
const CHIR = park('Chiricahua', 'chiricahua-national-park');
const CONG = park('Congaree', 'congaree-national-park');
const CRLA = park('Crater Lake', 'crater-lake-national-park');
const CUVA = park('Cuyahoga Valley', 'cuyahoga-valley-national-park');
const DEVA = park('Death Valley', 'death-valley-national-park');
const DENA = park('Denali', 'denali-national-park-and-preserve');
const DRTO = park('Dry Tortugas', 'dry-tortugas-national-park');
const EVER = park('Everglades', 'everglades-national-park');
const GAAR = park('Gates of the Arctic', 'gates-of-the-arctic-national-park-and-preserve');
const JEFF = park('Gateway Arch', 'gateway-arch-national-park');
const GLAC = park('Glacier', 'glacier-national-park');
const GLBA = park('Glacier Bay', 'glacier-bay-national-park-and-preserve');
const GRCA = park('Grand Canyon', 'grand-canyon-national-park');
const GRTE = park('Grand Teton', 'grand-teton-national-park');
const GRBA = park('Great Basin', 'great-basin-national-park');
const GRSA = park('Great Sand Dunes', 'great-sand-dunes-national-park-and-preserve');
const GRSM = park('Great Smoky Mountains', 'great-smoky-mountains-national-park');
const GUMO = park('Guadalupe Mountains', 'guadalupe-mountains-national-park');
const HALE = park('Haleakalā', 'haleakal-national-park');
const HAVO = park('Hawaiʻi Volcanoes', 'hawaii-volcanoes-national-park');
const HOSP = park('Hot Springs', 'hot-springs-national-park');
const INDU = park('Indiana Dunes', 'indiana-dunes-national-park');
const ISRO = park('Isle Royale', 'isle-royale-national-park');
const JOTR = park('Joshua Tree', 'joshua-tree-national-park');
const KATM = park('Katmai', 'katmai-national-park-and-preserve');
const KEFJ = park('Kenai Fjords', 'kenai-fjords-national-park');
const KOVA = park('Kobuk Valley', 'kobuk-valley-national-park');
const LACL = park('Lake Clark', 'lake-clark-national-park-and-preserve');
const LAVO = park('Lassen Volcanic', 'lassen-volcanic-national-park');
const MACA = park('Mammoth Cave', 'mammoth-cave-national-park');
const MEVE = park('Mesa Verde', 'mesa-verde-national-park');
const MORA = park('Mount Rainier', 'mount-rainier-national-park');
const NERI = park('New River Gorge', 'new-river-gorge-national-park-and-preserve');
const NOCA = park('North Cascades', 'north-cascades-national-park');
const OCMU = park('Ocmulgee Mounds', 'ocmulgee-mounds-national-park');
const OLYM = park('Olympic', 'olympic-national-park');
const PEFO = park('Petrified Forest', 'petrified-forest-national-park');
const PINN = park('Pinnacles', 'pinnacles-national-park');
const REDW = park('Redwood', 'redwood-national-and-state-parks');
const ROMO = park('Rocky Mountain', 'rocky-mountain-national-park');
const SAGU = park('Saguaro', 'saguaro-national-park');
const SEKI = park('Sequoia & Kings Canyon', 'sequoia-and-kings-canyon-national-parks');
const SHEN = park('Shenandoah', 'shenandoah-national-park');
const THRO = park('Theodore Roosevelt', 'theodore-roosevelt-national-park');
const VIIS = park('Virgin Islands', 'virgin-islands-national-park');
const VOYA = park('Voyageurs', 'voyageurs-national-park');
const WHSA = park('White Sands', 'white-sands-national-park');
const WICA = park('Wind Cave', 'wind-cave-national-park');
const WRST = park('Wrangell-St. Elias', 'wrangell-st-elias-national-park-and-preserve');
const YELL = park('Yellowstone', 'yellowstone-national-park');
const YOSE = park('Yosemite', 'yosemite-national-park');
const ZION = park('Zion', 'zion-national-park');

const CAR_35 = '$35 per car, or $20 per person';
const CAR_30 = '$30 per car, or $15 per person';
const CAR_25 = '$25 per car, or $15 per person';

/**
 * What the days get you, for the days needed guide. parkVisitFacts.json says how many days, and so which table a park
 * goes in. The park pages and Trailie's starter question read the same file.
 */
const DAYS_GET_YOU = {
  acad: [ACAD, 'Park Loop Road, Cadillac Mountain, the carriage roads and the quieter west side. Driving up Cadillac needs a booking in the busy season'],
  arch: [ARCH, 'The scenic drive, The Windows and the hike to Delicate Arch'],
  badl: [BADL, 'Badlands Loop Road, the Door and Window trails and a sunrise or sunset. The Notch Trail has been closed for repairs since August 31, 2026'],
  bibe: [BIBE, 'The Chisos Mountains, Santa Elena Canyon and the desert roads'],
  bisc: [BISC, 'One boat or paddle trip on the bay. Book it before you go'],
  blca: [BLCA, 'The South Rim drive and its overlooks, with short walks to the edge'],
  brca: [BRCA, 'The rim viewpoints and a hike down among the hoodoos'],
  cany: [CANY, 'Island in the Sky on one day and The Needles on the other. They are a long drive apart'],
  care: [CARE, 'The scenic drive, Hickman Bridge and the old orchards at Fruita'],
  cave: [CAVE, 'The walk down the Natural Entrance and the Big Room. Bats fly out at dusk in the warmer months'],
  chis: [CHIS, 'Santa Cruz Island on a day trip, and a second island or a night camping'],
  chir: [CHIR, 'The scenic drive to Massai Point and a hike among the rock columns'],
  cong: [CONG, 'The boardwalk loop through the old forest. Check for flooding first'],
  crla: [CRLA, 'Rim Drive and its viewpoints. The path to the shore and the public boat tours are closed in the summers of 2026, 2027 and 2028'],
  cuva: [CUVA, 'Brandywine Falls, the Ledges and a walk or ride on the Towpath Trail. Parts of it are closed at times in early 2027'],
  deva: [DEVA, 'Zabriskie Point, Badwater Basin, the Mesquite Flat dunes and one far corner. Go in the cooler months'],
  dena: [DENA, 'One long bus trip into the park, one day of short hikes near the entrance, and a spare day in case the mountain is hidden'],
  drto: [DRTO, 'The day ferry or seaplane, Fort Jefferson and snorkeling from South Beach'],
  ever: [EVER, 'The Homestead entrance, Shark Valley and the Gulf Coast side'],
  jeff: [JEFF, 'The tram to the top, the museum and the riverfront. Half a day is enough'],
  grca: [GRCA, 'Rim walks, part of the Bright Angel or South Kaibab Trail, and Desert View Drive. The North Rim is a separate trip, 4½ hours away by road'],
  grte: [GRTE, 'Jenny Lake, a canyon hike and a morning looking for wildlife'],
  grba: [GRBA, 'A Lehman Caves tour, the Wheeler Peak drive in summer, and the night sky'],
  grsa: [GRSA, 'A climb up the dunes, plus Medano Creek when it runs in late spring'],
  grsm: [GRSM, 'Cades Cove, Kuwohi and Cataloochee or the North Carolina side'],
  gumo: [GUMO, 'A day for Guadalupe Peak and a day for McKittrick Canyon'],
  hale: [HALE, 'Sunrise or sunset at the summit, and the coast at Kīpahulu on another day. Sunrise needs a booking'],
  havo: [HAVO, 'The summit craters on one day and Chain of Craters Road on the other'],
  hosp: [HOSP, 'Bathhouse Row, a soak and a walk on the hills behind town'],
  indu: [INDU, 'A beach, the Dune Succession Trail and one inland walk'],
  jotr: [JOTR, 'Hidden Valley, Keys View, Barker Dam and a night under the stars. The Cholla Cactus Garden stop is closed until April 29, 2027'],
  kefj: [KEFJ, 'A full-day boat tour from Seward and a walk at Exit Glacier'],
  lavo: [LAVO, 'Bumpass Hell, Manzanita Lake and Lassen Peak, once the snow is gone'],
  maca: [MACA, 'Two cave tours, with a trail or a paddle on the Green River between them'],
  meve: [MEVE, 'One or two cliff dwelling tours and the Mesa Top Loop. Tours run from spring to October'],
  mora: [MORA, 'Paradise on one day, Sunrise on another, and one for weather'],
  neri: [NERI, 'The bridge overlooks, Long Point and a rafting trip'],
  noca: [NOCA, 'The Highway 20 overlooks, Diablo Lake and a day hike such as Cascade Pass'],
  ocmu: [OCMU, 'The museum, the Earth Lodge and the walk to the Great Temple Mound. Half a day is enough'],
  pefo: [PEFO, 'The park road from the Painted Desert to the petrified logs'],
  pinn: [PINN, 'One side of the park and a loop past the talus caves. No road crosses it'],
  redw: [REDW, 'Lady Bird Johnson Grove, Prairie Creek and Fern Canyon. You need to book parking for Fern Canyon from May 15 to September 15'],
  romo: [ROMO, 'Trail Ridge Road, Bear Lake and one longer lake hike'],
  sagu: [SAGU, 'One district in the morning and the other near sunset, with Tucson between them'],
  seki: [SEKI, 'Giant Forest and the General Sherman Tree, then Grant Grove and Cedar Grove'],
  shen: [SHEN, 'Skyline Drive end to end, Dark Hollow Falls and one summit hike'],
  thro: [THRO, 'The South Unit loop on one day and the North Unit on the other'],
  viis: [VIIS, 'Trunk Bay, a second beach and the Reef Bay Trail'],
  voya: [VOYA, 'A boat tour and a day paddling or on a rental boat'],
  whsa: [WHSA, 'Dunes Drive, sledding and sunset'],
  wica: [WICA, 'A cave tour and a drive to look for bison. You need a tour to go inside'],
  yose: [YOSE, 'The Valley, Glacier Point and Mariposa Grove, and Tioga Road in summer'],
  zion: [ZION, 'The main canyon, a bigger hike, and Kolob Canyons. Angels Landing needs a permit, and The Narrows closes when the river is high'],
};

const daysNeededRows = (section) =>
  Object.entries(DAYS_GET_YOU).filter(([code]) => parkVisitFacts[code].guideSection === section).map(([, row]) => row);

/** @type {import('./guides').Guide[]} */
export const PLANNING_GUIDES_2027 = [
  {
    slug: 'national-park-entrance-fees-2027',
    title: 'National Park Entrance Fees in 2027: What All 65 Parks Charge',
    metadataTitle: 'National Park Entrance Fees 2027: All 65 Parks | TrailVerse',
    metaDescription:
      'What each of the 65 national parks charges in 2027, the 25 with no entrance fee, the $80 and $250 passes, and the five fee-free days.',
    hubExcerpt:
      'The entrance fee at every park, the 25 that charge nothing, who pays the extra $100, and when a pass saves you money.',
    category: 'Fees and passes',
    quickAnswer:
      'Most national parks that charge an entrance fee ask for $30 or $35 per car, and that covers everyone inside. Of the 65 parks, 25 have no entrance fee at all. The annual pass costs $80 for US residents and $250 for everyone else. If you live outside the US and do not have a pass, you also pay $100 per person aged 16 or older at 11 of the busiest parks. Five days in 2027 are free for US residents.',
    updatedAt: OCMULGEE_ADDED,
    verifiedAt: CHECKED,
    verifiedSources: [
      'NPS Entrance Fees by Park',
      'Department of the Interior releases, December 4, 14 and 24, 2026',
      'NPS nonresident fee page, updated December 4, 2026',
    ],
    sections: [
      {
        id: 'fees-by-park',
        heading: 'The entrance fee at every park that charges one',
        paragraphs: [
          'A car fee covers the driver and everyone riding along. Where you see both prices, the per person one is for people who arrive on foot or by bike. At most parks the fee is good for seven days, so you can leave and come back.',
          'The Interior Department says the 2026 fee rules carry on through 2027. A single park can still change its own price, so look at its fee page before you leave.',
        ],
        table: {
          headers: ['Park', 'Entrance fee'],
          rows: [
            [ACAD, CAR_35],
            [ARCH, CAR_30],
            [BADL, CAR_30],
            [BIBE, CAR_30],
            [BLCA, CAR_30],
            [BRCA, CAR_35],
            [CANY, CAR_30],
            [CARE, '$20 per car, or $10 per person'],
            [CAVE, '$15 per person, plus a $1 timed ticket to go into the cavern'],
            [CRLA, '$30 per car, or $15 per person. Cars pay $20 from November 1 to May 21'],
            [DEVA, CAR_30],
            [DENA, '$15 per person'],
            [DRTO, '$15 per person. The ferry or seaplane is separate'],
            [EVER, CAR_35],
            [GLAC, `${CAR_35}. From November to April it is $25 per car or $15 per person`],
            [GRCA, CAR_35],
            [GRTE, CAR_35],
            [GRSA, CAR_25],
            [GUMO, '$10 per person'],
            [HALE, CAR_30],
            [HAVO, CAR_30],
            [INDU, CAR_25],
            [ISRO, '$7 per person for each day, April 16 to October 31. The boat or seaplane is separate'],
            [JOTR, CAR_30],
            [LAVO, `${CAR_30}. From December 1 to April 15, either one is $10`],
            [MEVE, `${CAR_30}. Cars pay $20 from November to April`],
            [MORA, CAR_30],
            [OLYM, CAR_30],
            [PEFO, CAR_25],
            [PINN, CAR_30],
            [ROMO, '$35 per car, or $20 per person, for seven days. One day is $30 per car or $15 per person'],
            [SAGU, CAR_25],
            [SEKI, '$35 per car, or $20 per person. One fee covers both parks'],
            [SHEN, CAR_30],
            [THRO, CAR_30],
            [WHSA, CAR_25],
            [YELL, CAR_35],
            [YOSE, CAR_35],
            [ZION, CAR_35],
          ],
        },
      },
      {
        id: 'free-parks',
        heading: 'The 25 parks with no entrance fee',
        paragraphs: [
          'You can walk or drive into these without paying at a gate. Some still cost money once you are there, because you need a boat, a plane, a tour ticket or a parking tag.',
        ],
        table: {
          headers: ['Park', 'What you may still pay for'],
          rows: [
            [NPSA, 'Flights to Pago Pago'],
            [BISC, 'Boat tours, camping and docking. Most of the park is water'],
            [CHIS, 'The boat to the islands'],
            [CHIR, 'Camping'],
            [CONG, 'Camping'],
            [CUVA, 'Scenic train tickets, if you want the ride'],
            [GAAR, 'The small plane in'],
            [JEFF, 'Tickets for the tram to the top and the film'],
            [GLBA, 'The flight or ferry to Gustavus, and the boat tour'],
            [GRBA, 'Lehman Caves tours'],
            [GRSM, 'A parking tag if you park longer than 15 minutes: $5 a day, $15 a week or $40 a year. Park passes do not cover it'],
            [HOSP, 'A bath at one of the bathhouses, and camping'],
            [KATM, 'The flights in'],
            [KEFJ, 'Boat tours to the fjords'],
            [KOVA, 'The small plane in'],
            [LACL, 'The small plane in'],
            [MACA, 'Cave tours. You need one to go inside'],
            [NERI, 'Guided rafting and climbing trips'],
            [NOCA, 'Camping, and the boat if you go to Stehekin'],
            [OCMU, 'Nothing for a normal visit'],
            [REDW, 'Camping, and some state park day-use areas'],
            [VIIS, 'The ferry to St. John, and $5 per person at Trunk Bay'],
            [VOYA, 'Boat tours or a boat rental'],
            [WICA, 'Cave tours. You need one to go inside'],
            [WRST, 'Shuttles or flights, if you do not drive in'],
          ],
        },
      },
      {
        id: 'passes',
        heading: 'Which pass makes sense',
        table: {
          headers: ['Pass', 'Price and who it is for'],
          rows: [
            ['Annual pass, US residents', '$80. You need a US passport, a US driver’s license or state ID, or a green card'],
            ['Annual pass, everyone else', '$250. It covers a whole carload and the $100 per person fee'],
            ['Senior pass, one year', '$20 for US citizens and permanent residents aged 62 or older'],
            ['Senior pass, lifetime', '$80 for US citizens and permanent residents aged 62 or older'],
          ],
        },
        paragraphs: [
          'For a US household, two $35 parks cost $70, so the $80 pass pays for itself at the third park. If you are only going to one or two, pay at the gate.',
          'Many parks also sell their own annual pass. It costs $70 at the parks that charge $35 per car and $55 at most of the parks that charge $30. That only helps if you keep going back to the same park.',
          'We did a longer version of this sum in [is the annual pass worth it](/blog/is-the-national-park-annual-pass-worth-it-the-honest-math-2025).',
        ],
      },
      {
        id: 'nonresident-fee',
        heading: 'The extra $100 for visitors from outside the US',
        paragraphs: [
          'If you do not live in the US and do not have an annual pass, each person aged 16 or older pays $100 on top of the normal entrance fee at 11 parks. The fee is charged at each of those parks, so it adds up fast on a road trip.',
          'Those parks are Acadia, Bryce Canyon, Everglades, Glacier, Grand Canyon, Grand Teton, Rocky Mountain, Sequoia & Kings Canyon, Yellowstone, Yosemite and Zion. The government counts Sequoia & Kings Canyon as one.',
          'Take two adults driving into Zion. They pay $35 for the car and $200 in nonresident fees, which is $235. Add Bryce Canyon and it is $470. The $250 pass covers both of them at both parks.',
          'Going with a tour company? The rules are not clear yet. Interior said on December 4 that passes stop covering the $100 for bus and van tour passengers from January 1, 2027. Its December 24 release says pass holders on commercial tours are not charged. Ask your tour company what is included before you buy a pass for the tour.',
        ],
      },
      {
        id: 'free-days',
        heading: 'The five fee-free days in 2027',
        paragraphs: [
          'On these days US residents do not pay to enter. Visitors from other countries still pay. Camping, tours and reservations cost the same as any other day.',
        ],
        bullets: [
          'Monday, February 15: Presidents Day',
          'Monday, June 14: Flag Day',
          'Wednesday, August 25: the National Park Service’s birthday',
          'Wednesday, October 27: Theodore Roosevelt’s birthday',
          'Thursday, November 11: Veterans Day',
        ],
      },
    ],
    faq: [
      {
        q: 'How much does it cost to get into a national park in 2027?',
        a: 'It depends on the park. The most common prices are $30 or $35 per car, which covers everyone inside. A few parks charge per person instead, from $7 to $15, and 25 of the 65 parks have no entrance fee.',
      },
      {
        q: 'Does the $80 pass cover everyone in my car?',
        a: 'Yes, at parks that charge per car. At parks that charge per person, it covers the pass holder and up to three other adults. Children under 16 are free.',
      },
      {
        q: 'Do children pay the $100 nonresident fee?',
        a: 'No. It applies to visitors aged 16 or older.',
      },
      {
        q: 'Does the entrance fee include campgrounds or timed tickets?',
        a: 'No. Campsites, cave tours, shuttle tickets, permits and timed-entry bookings are paid separately, even with a pass or on a fee-free day.',
      },
    ],
    relatedSlugs: [
      'when-to-book-national-parks-2027',
      'how-many-days-in-each-national-park',
      'national-park-road-trips',
      'national-parks-without-a-car',
    ],
  },
  {
    slug: 'when-to-book-national-parks-2027',
    title: 'When to Book National Parks for 2027: Lodges, Camping and Permits',
    metadataTitle: 'When to Book National Parks for 2027, Month by Month | TrailVerse',
    metaDescription:
      'Dates for 2027 lodges, campgrounds, shuttle tickets and permit lotteries, from Angels Landing and Half Dome to Glacier and Yellowstone.',
    hubExcerpt:
      'Which month each lottery, campground and lodge opens, so you know what to book first and what has not been announced.',
    category: 'Trip planning',
    quickAnswer:
      'Book the lodge first, because rooms at Yellowstone, Glacier, Grand Canyon and Yosemite open about a year ahead. Popular campgrounds usually open five or six months ahead. Then watch the lotteries: Angels Landing opens on January 1, April 1, July 1 and October 1, and the main Half Dome lottery runs through March. Glacier will not need a vehicle reservation in 2027. Rocky Mountain and Acadia had not posted their 2027 rules when we checked on December 26, 2026.',
    updatedAt: CHECKED,
    verifiedAt: CHECKED,
    verifiedSources: ['NPS park pages and news releases', 'Recreation.gov listings', 'Park lodging company booking pages'],
    sections: [
      {
        id: 'month-by-month',
        heading: 'What opens each month in 2027',
        paragraphs: [
          'Times are local to the park. Set a reminder for the day before, because the best dates can go within minutes.',
        ],
        table: {
          headers: ['When', 'What you can book'],
          rows: [
            ['January 1 to 20', 'Angels Landing lottery for hikes from March to May. Opens at 8 am. No permits are given out for April 19 to 22 because of trail work'],
            ['January 7', 'Brooks Camp campground at Katmai for May and June. Opens at 8 am'],
            ['January 11', 'Grand Teton backcountry camping for May 1 to October 31. Opens at 8 am'],
            ['January 15', 'Yosemite’s main campgrounds, except North Pines, for May 15 to June 14. Opens at 7 am. Brooks Camp campground for July and August opens the same day at 8 am'],
            ['January 19', 'Brooks Camp campground for September and October. Opens at 8 am'],
            ['February', 'Mount Rainier’s wilderness lottery opens. Shenandoah’s Old Rag tickets for March onward go on sale in the first week'],
            ['February 15', 'Yosemite’s main campgrounds for June 15 to July 14, and the North Pines sites left after its lottery for April 15 to July 14. Opens at 7 am'],
            ['March 1 to 31', 'The main Half Dome lottery. Results come out in mid-April'],
            ['March 15', 'Yosemite’s main campgrounds for July 15 to August 14. Opens at 7 am'],
            ['April 1 to 20', 'Angels Landing lottery for hikes from June to August'],
            ['April 15', 'Yosemite’s main campgrounds for August 15 to September 14. Opens at 7 am'],
            ['April 25', 'Mount Rainier wilderness permits left after the lottery, for June 1 to October 10'],
            ['Late April', 'Great Smoky Mountains firefly lottery. The park gives the dates in the week of April 19 and plans to open it the week after'],
            ['June 7', 'Glacier’s Logan Pass shuttle tickets, up to 30 days ahead. $1 each, opens at 8 am'],
            ['July 1 to 20', 'Angels Landing lottery for hikes from September to November'],
            ['July 6', 'Glacier’s next-day shuttle tickets start, every evening at 7 pm'],
            ['October 1 to 20', 'Angels Landing lottery for hikes from December to February'],
            ['November', 'Yellowstone summer 2028 tours usually open around November 5'],
          ],
        },
      },
      {
        id: 'lodges',
        heading: 'Lodges inside the parks',
        paragraphs: [
          'These sell out first, and the good rooms go on the day they open. If your 2027 dates are already gone, keep looking. People cancel, and the room goes back on the same website.',
        ],
        table: {
          headers: ['Park', 'When rooms open'],
          rows: [
            [YELL, 'The 5th of each month, for the whole of that month next year. On May 5, 2027 you can book all of May 2028'],
            [GLAC, 'The 1st of each month, up to 13 months ahead'],
            [GRCA, 'The 1st of each month, 13 months ahead. Phantom Ranch, at the bottom of the canyon, normally uses its own lottery. It has been closed since August 29, 2026 after flooding, with no reopening date'],
            [YOSE, 'Every day, 366 days ahead'],
            [KATM, 'Brooks Lodge gives out rooms by lottery. The deadline for 2028 was December 30, 2026, and any rooms left open to everyone on February 11, 2027'],
          ],
        },
      },
      {
        id: 'campgrounds',
        heading: 'Campgrounds',
        bullets: [
          `${YOSE}: Upper and Lower Pines, Wawona and Hodgdon Meadow open on the 15th at 7 am, a month of dates at a time. North Pines had a lottery for 2027, and what is left goes on sale from February 15. Most other campgrounds open two weeks ahead, and Camp 4 opens one week ahead`,
          `${ROMO}: up to 6 months ahead`,
          `${ZION}: Watchman opens 6 months ahead. South and Lava Point open 14 days ahead`,
          `${YELL}: the larger campgrounds for summer 2027 opened on December 8, 2026. More dates open on the 5th of each month`,
          `${KATM}: Brooks Camp opens in three batches, on January 7, 15 and 19. July is the famous month for bears, so January 15 is the one to watch`,
        ],
      },
      {
        id: 'permits',
        heading: 'Hikes and permits that use a lottery',
        bullets: [
          'Angels Landing in Zion: $6 to apply for up to six people, then $3 per person if you win. Miss the seasonal lottery and you can still try the one the day before, which closes at 3 pm',
          'Half Dome in Yosemite: $10 to apply, then $10 per person. A daily lottery also runs two days before each hiking date while the cables are up, from late May to mid-October',
          'Grand Canyon backcountry camping: for each month, the first lottery opens on the 16th, five months before, and closes on the 1st, four months before. For a June hike, apply between January 16 and February 1',
          'Great Smoky Mountains fireflies: apply in late April, hear back in early May, and go in late May or early June (it was May 20 to 27 in 2026)',
          'Old Rag in Shenandoah is not a lottery, but you need a $2 ticket from March 1 to November 30. Half go on sale 30 days ahead and half five days ahead',
        ],
      },
      {
        id: 'tours-and-tickets',
        heading: 'Tours and timed tickets',
        bullets: [
          `${CAVE}: a $1 timed ticket is needed all year to go into the cavern`,
          `${HALE}: sunrise at the summit needs a booking. They open 60 days ahead at 7 am, and a few more open two days ahead`,
          `${MEVE}: cliff dwelling tours open 14 days ahead at 8 am. The 2027 season dates are due early in the year`,
          `${WICA}: the main cave tours open 120 days ahead. The candlelight and crawling tours are booked by phone, up to a month ahead`,
          `${MACA}: tours sell out, so book as soon as your date appears`,
          `${DENA}: 2027 bus tickets have been on sale since December 1, 2026. Most run from May 20 to September 16`,
        ],
      },
      {
        id: 'entry-rules',
        heading: 'Do you need a reservation to drive in?',
        paragraphs: [
          'This is what each park had said about 2027 by December 26, 2026. Check again in spring if you are going to one that has not decided.',
        ],
        table: {
          headers: ['Park', 'Driving in during 2027'],
          rows: [
            [GLAC, 'No vehicle reservations. Parking at Logan Pass is limited to three hours from July 7 to September 12, and the shuttle needs a ticket'],
            [ROMO, 'Not announced. In 2026 you needed a timed entry from late May to mid-October'],
            [ACAD, 'Not announced for Cadillac Summit Road. In 2026 cars needed a booking from May 20 to October 25'],
            [YOSE, 'Not announced. No reservation was needed in 2026'],
            [ARCH, 'Not announced. No reservation was needed in 2026'],
            [MORA, 'Not announced. No reservation was needed in 2026'],
          ],
        },
      },
      {
        id: 'more-help',
        heading: 'If you are not sure what your park needs',
        paragraphs: [
          'Open the park’s page here and look at its permits section. Our guide on [how to find permits and reservations](/guides/how-to-find-national-park-permits-and-reservations) shows where each type lives, and [what changed in 2026](/blog/national-park-reservations-2026-timed-entry-permits-what-changed) covers last year’s rules in detail.',
        ],
      },
    ],
    faq: [
      {
        q: 'Do I need a reservation for Glacier National Park in 2027?',
        a: 'Not to drive in. The park said in December 2026 that there will be no vehicle reservations in 2027. You do need a $1 ticket for the Logan Pass shuttle, and parking at Logan Pass is limited to three hours from July 7 to September 12.',
      },
      {
        q: 'When does the Angels Landing lottery open for 2027?',
        a: 'It opens on January 1, April 1, July 1 and October 1 at 8 am Mountain Time and closes on the 20th of the same month. Results come out on the 25th. There is also a lottery the day before each hiking date.',
      },
      {
        q: 'When is the Half Dome lottery in 2027?',
        a: 'The main lottery runs from March 1 to March 31, with results in mid-April. A smaller daily lottery runs two days before each hiking date while the cables are up.',
      },
      {
        q: 'Will Rocky Mountain National Park need timed entry in 2027?',
        a: 'The park had not published its 2027 plan when we checked on December 26, 2026. In 2026, timed entry ran from late May to mid-October.',
      },
      {
        q: 'What should I book first?',
        a: 'Start with whatever is hardest to replace. That is usually a room inside the park or a lottery permit. Then book campgrounds, then tours, then flights.',
      },
    ],
    relatedSlugs: [
      'how-to-find-national-park-permits-and-reservations',
      'national-park-entrance-fees-2027',
      'national-park-road-trips',
      'how-many-days-in-each-national-park',
    ],
  },
  {
    slug: 'national-park-road-trips',
    title: 'National Park Road Trips: 10 Routes That Fit Together',
    metadataTitle: '10 National Park Road Trips With Real Drive Times | TrailVerse',
    metaDescription:
      'Ten road trips that link two to five national parks, with the order to drive them, the time between each stop, and how many days to allow.',
    hubExcerpt:
      'Ten routes that link parks close enough to share a trip, with the driving order, the hours between stops and the days to allow.',
    category: 'Road trips',
    quickAnswer:
      'The easiest first road trip is Las Vegas to Zion, Bryce Canyon and the Grand Canyon and back, which takes about a week. If you have less time, Badlands and Wind Cave fit into three days from Rapid City, and Yellowstone and Grand Teton sit right next to each other. Try to keep long drives to one every two or three days, and give each park at least one full day with no packing up.',
    updatedAt: CHECKED,
    verifiedAt: CHECKED,
    verifiedSources: ['Google Maps driving directions, December 26, 2026', 'NPS road and season pages'],
    sections: [
      {
        id: 'before-you-pick',
        heading: 'How to read these routes',
        paragraphs: [
          'We looked up every drive on Google Maps on December 26, 2026. The times are for driving only. Add time for fuel, food, photo stops and summer traffic.',
          'The number of days is our suggestion. You can shorten a trip by dropping a park, which works better than rushing all of them.',
        ],
      },
      {
        id: 'las-vegas-loop',
        heading: 'Las Vegas loop: Zion, Bryce Canyon and the Grand Canyon',
        paragraphs: [
          `Allow 6 to 7 days. ${ZION} and ${BRCA} are close together, and the South Rim of the ${GRCA} is one longer drive away. Roads and weather are easiest from April to October, which is also the busiest time. For fewer people, go in November. The South Rim stays open all year.`,
          'Not sure about the first two? See [Zion vs Bryce Canyon](/compare/zion-vs-bryce).',
        ],
        table: {
          headers: ['Drive', 'Distance and time'],
          rows: [
            ['Las Vegas to Zion', '171 miles, 2 hours 46 minutes'],
            ['Zion to Bryce Canyon', '85 miles, 1 hour 50 minutes'],
            ['Bryce Canyon to the South Rim', '286 miles, 5 hours 3 minutes'],
            ['South Rim to Las Vegas', '276 miles, 4 hours 27 minutes'],
          ],
        },
      },
      {
        id: 'utah-five',
        heading: 'Utah: all five parks in one line',
        paragraphs: [
          `Allow 7 to 9 days. Go from ${ZION} to ${BRCA}, ${CARE}, ${ARCH} and ${CANY}. Fly into Las Vegas and home from Grand Junction or Salt Lake City, so you do not have to drive all the way back.`,
          'Spring and fall are more comfortable than summer. May is the busiest month at three of the five, and November is quieter. Our [7-day Utah itinerary](/itineraries/utah-mighty-5-7-day) shows it day by day.',
        ],
        table: {
          headers: ['Drive', 'Distance and time'],
          rows: [
            ['Las Vegas to Zion', '171 miles, 2 hours 46 minutes'],
            ['Zion to Bryce Canyon', '85 miles, 1 hour 50 minutes'],
            ['Bryce Canyon to Capitol Reef', '119 miles, 2 hours 20 minutes'],
            ['Capitol Reef to Arches', '141 miles, 2 hours 19 minutes'],
            ['Arches to Canyonlands, Island in the Sky', '29 miles, 36 minutes'],
          ],
        },
      },
      {
        id: 'yellowstone-grand-teton',
        heading: 'Yellowstone and Grand Teton',
        paragraphs: [
          `Allow 6 to 7 days, with 4 for ${YELL} and 2 or 3 for ${GRTE}. The parks are joined by one road, so there is no long drive between them. Fly into Bozeman and out of Jackson Hole, or use one airport for both.`,
          'Go between late May and early October. The road between the two parks is closed to cars in winter. In 2027 it is due to open on May 14 and close after October 31.',
          'Start with our [3-day Yellowstone itinerary](/itineraries/yellowstone-3-day), or read [Yellowstone vs Grand Teton](/compare/yellowstone-vs-grand-teton) if you only have time for one.',
        ],
      },
      {
        id: 'colorado',
        heading: 'Colorado: four parks from Denver',
        paragraphs: [
          `Allow 8 days. This loop links ${ROMO}, ${GRSA}, ${MEVE} and ${BLCA}. The drives are long and cross mountain passes, so stop for the night between parks if you can.`,
          'September and early October are best. There are fewer people than in summer, and the sand at Great Sand Dunes is cooler. Mesa Verde’s cliff dwelling tours usually run from May to October.',
        ],
        table: {
          headers: ['Drive', 'Distance and time'],
          rows: [
            ['Denver airport to Rocky Mountain', '76 miles, 1 hour 26 minutes'],
            ['Rocky Mountain to Great Sand Dunes', 'About 5 hours. The shortest route shown was 277 miles'],
            ['Great Sand Dunes to Mesa Verde', '203 miles, 3 hours 54 minutes'],
            ['Mesa Verde to Black Canyon, South Rim', '156 miles, 3 hours 9 minutes'],
            ['Black Canyon to Denver airport', '283 miles, 5 hours 7 minutes'],
          ],
        },
      },
      {
        id: 'south-dakota',
        heading: 'South Dakota: Badlands and Wind Cave',
        paragraphs: [
          `Allow 3 days. ${BADL} and ${WICA} are an easy long weekend from Rapid City, and Mount Rushmore and Custer State Park are in the same area. May and September are best, because June to August is the busiest time.`,
        ],
        table: {
          headers: ['Drive', 'Distance and time'],
          rows: [
            ['Rapid City airport to Badlands', '68 miles, 1 hour 7 minutes'],
            ['Badlands to Wind Cave', '129 miles, 2 hours 13 minutes'],
            ['Wind Cave to Rapid City airport', '63 miles, 1 hour 11 minutes'],
          ],
        },
      },
      {
        id: 'desert-southwest',
        heading: 'Desert Southwest: Tucson to El Paso',
        paragraphs: [
          `Allow 7 to 8 days. Start with ${SAGU}, which sits on both sides of Tucson, then drive east to ${CHIR}, ${WHSA}, ${CAVE} and ${GUMO}. Fly home from El Paso.`,
          'November to February is best. Summer is very hot, and March is the busiest month at most of these parks. White Sands sometimes closes for a few hours during missile tests, so check the day before.',
        ],
        table: {
          headers: ['Drive', 'Distance and time'],
          rows: [
            ['Tucson airport to Chiricahua', '114 miles, 1 hour 52 minutes'],
            ['Chiricahua to White Sands', '261 miles, 4 hours 13 minutes'],
            ['White Sands to Carlsbad Caverns', '188 miles, 3 hours 31 minutes'],
            ['Carlsbad Caverns to Guadalupe Mountains', '42 miles, 46 minutes'],
            ['Guadalupe Mountains to El Paso airport', '104 miles, 1 hour 39 minutes'],
          ],
        },
      },
      {
        id: 'california-sierra',
        heading: 'California: Yosemite, Kings Canyon and Sequoia',
        paragraphs: [
          `Allow 6 days, with 3 for ${YOSE} and 2 for ${SEKI}. Fly into San Francisco and home from Fresno, which is much closer to the last stop.`,
          'June to October is when every mountain road is usually open, and October is the quietest of those months. Snow can close mountain roads or mean tire chains in the colder months. We have a [3-day Yosemite itinerary](/itineraries/yosemite-3-day) and a page on [Yosemite vs Sequoia](/compare/yosemite-vs-sequoia).',
        ],
        table: {
          headers: ['Drive', 'Distance and time'],
          rows: [
            ['San Francisco airport to Yosemite Valley', '195 miles, 3 hours 45 minutes'],
            ['Yosemite Valley to Grant Grove, Kings Canyon', '148 miles, 3 hours 20 minutes'],
            ['Grant Grove to Giant Forest, Sequoia', '30 miles, 56 minutes'],
          ],
        },
      },
      {
        id: 'washington',
        heading: 'Washington: Mount Rainier, Olympic and North Cascades',
        paragraphs: [
          `Allow 7 to 8 days. ${MORA}, ${OLYM} and ${NOCA} make a loop from Seattle. Olympic needs the most time because its mountains, rainforest and beaches are far apart.`,
          'September is best, with fewer people than July and August. Winter road closures were sending some of these routes a longer way when we checked, so look again before you go. Our [7-day Washington itinerary](/itineraries/washington-parks-7-day) covers all three.',
        ],
        table: {
          headers: ['Drive', 'Distance and time'],
          rows: [
            ['Seattle airport to Mount Rainier, Longmire', '88 miles, 1 hour 51 minutes'],
            ['Longmire to Olympic, Port Angeles', '168 miles, 3 hours 22 minutes'],
            ['Port Angeles to North Cascades', '176 miles, 3 hours 55 minutes'],
            ['North Cascades to Seattle airport', '129 miles, 2 hours 24 minutes'],
          ],
        },
      },
      {
        id: 'south-florida',
        heading: 'South Florida: Everglades, Biscayne and Dry Tortugas',
        paragraphs: [
          `Allow 5 days. ${EVER} and ${BISC} are close to Miami. For ${DRTO} you drive to Key West and take a day trip by ferry or seaplane, so book that part first.`,
          'December to April is best, when it is drier and there are fewer mosquitoes. December is the quietest of those months in the Everglades. Our [South Florida road trip](/blog/florida-national-parks-road-trip-everglades-biscayne-dry-tortugas-in-5-days) has the full plan.',
        ],
        table: {
          headers: ['Drive', 'Distance and time'],
          rows: [
            ['Miami airport to Everglades, Homestead entrance', '43 miles, 46 minutes'],
            ['Everglades to Biscayne visitor center', '19 miles, 32 minutes'],
            ['Biscayne to the Key West ferry', '137 miles, 2 hours 51 minutes'],
          ],
        },
      },
      {
        id: 'appalachians',
        heading: 'Appalachians: Shenandoah to Mammoth Cave',
        paragraphs: [
          `Allow 8 to 9 days. This one-way trip links ${SHEN}, ${NERI}, ${GRSM} and ${MACA}. Fly into Washington Dulles and home from Nashville or Louisville.`,
          'October is the busiest month at Shenandoah and Great Smoky Mountains, because of the fall color. Late April and May are quieter and full of wildflowers.',
        ],
        table: {
          headers: ['Drive', 'Distance and time'],
          rows: [
            ['Shenandoah, north end, to New River Gorge', '237 miles, 4 hours 11 minutes'],
            ['New River Gorge to Great Smoky Mountains', '281 miles, 4 hours 32 minutes'],
            ['Great Smoky Mountains to Mammoth Cave', '243 miles, 4 hours 26 minutes'],
          ],
        },
      },
    ],
    faq: [
      {
        q: 'What is the best national park road trip for a first visit?',
        a: 'Las Vegas to Zion, Bryce Canyon and the Grand Canyon is a good first choice. Flights to Las Vegas are easy to find, the parks look nothing like each other, and only one of the drives between parks takes most of a day.',
      },
      {
        q: 'Can you visit all five Utah parks in a week?',
        a: 'Yes, if you keep moving. Seven days gives you about one full day in each park plus the drives. Nine days is more relaxed.',
      },
      {
        q: 'Which national parks are closest together?',
        a: 'Arches and Canyonlands are 36 minutes apart, Everglades and Biscayne 32 minutes, and Carlsbad Caverns and Guadalupe Mountains 46 minutes. Yellowstone and Grand Teton are joined by one road.',
      },
      {
        q: 'How many hours should I drive in a day?',
        a: 'We suggest staying under four or five hours on a day when you also want to see a park. For anything longer, treat it as a travel day.',
      },
    ],
    relatedSlugs: [
      'how-many-days-in-each-national-park',
      'best-airports-for-national-parks',
      'when-to-book-national-parks-2027',
      'national-park-entrance-fees-2027',
    ],
  },
  {
    slug: 'how-many-days-in-each-national-park',
    title: 'How Many Days Do You Need in Each National Park?',
    metadataTitle: 'How Many Days in Each National Park? All 65 Parks | TrailVerse',
    metaDescription:
      'Our suggested number of days for all 65 national parks, from half-day stops to week-long trips, with what each amount of time gets you.',
    hubExcerpt:
      'Our suggested stay for all 65 parks and what that time gets you, from quick stops to places that need most of a week.',
    category: 'Trip planning',
    quickAnswer:
      'Two days is enough for the main sights in many national parks. Plan three for bigger ones such as Zion, Yosemite, Acadia and the Grand Canyon, and four or more for Yellowstone, Glacier and Olympic. Smaller parks such as White Sands, Congaree and Pinnacles work well as a one-day stop. Some Alaska and island parks depend on boats or small planes, so leave a spare day for the weather.',
    updatedAt: OCMULGEE_ADDED,
    verifiedAt: CHECKED,
    verifiedSources: ['NPS park pages for access, seasons and closures'],
    sections: [
      {
        id: 'how-we-chose',
        heading: 'How we picked these numbers',
        paragraphs: [
          'These are our suggestions, not official rules. They count full days in the park for a first visit, with the main viewpoints and one or two walks. Travel days are extra.',
          'Add a day if you want long hikes, slow mornings or time for bad weather. Take one off if you mostly want the scenic drive.',
        ],
      },
      {
        id: 'one-day',
        heading: 'One day',
        paragraphs: ['Good stops on a longer trip. Arrive early and you can see the best of them before dinner.'],
        table: {
          headers: ['Park', 'What one day gets you'],
          rows: daysNeededRows('one-day'),
        },
      },
      {
        id: 'two-days',
        heading: 'Two days',
        paragraphs: ['One day for the main road and viewpoints, and one for a longer walk, a tour or the quieter side of the park.'],
        table: {
          headers: ['Park', 'What two days get you'],
          rows: daysNeededRows('two-days'),
        },
      },
      {
        id: 'three-days',
        heading: 'Three days',
        paragraphs: ['These are big enough that you will want to stay in two different areas, or give one day to a hard hike.'],
        table: {
          headers: ['Park', 'What three days get you'],
          rows: daysNeededRows('three-days'),
        },
      },
      {
        id: 'four-days',
        heading: 'Four days or more',
        paragraphs: [
          'You can see the highlights of these in less time, but you will spend most of it in the car.',
          'Our day-by-day plans show how the time fits together: [3 days in Yellowstone](/itineraries/yellowstone-3-day), [5 days in Glacier](/itineraries/glacier-5-day) and [4 days in Olympic](/itineraries/olympic-4-day).',
        ],
        table: {
          headers: ['Park', 'Days, and what they get you'],
          rows: [
            [YELL, '4 days. Two for the geysers and Grand Prismatic, one for the canyon and one for wildlife in Lamar Valley. Three works if you skip the long walks'],
            [GLAC, '4 to 5 days. Going-to-the-Sun Road, Many Glacier, Two Medicine and a day for weather. Check the road work at Two Medicine, which runs to late 2027'],
            [OLYM, '4 days. Hurricane Ridge, the Hoh Rain Forest, the beaches and Lake Crescent'],
          ],
        },
      },
      {
        id: 'boat-and-plane-parks',
        heading: 'Parks where the boat or plane decides',
        paragraphs: ['Weather can hold up flights and boats here. Leave a spare day before your flight home.'],
        table: {
          headers: ['Park', 'Days to allow'],
          rows: [
            [NPSA, '3 days on Tutuila, and longer if you want the outer islands. Flights are limited'],
            [GAAR, '1 day for a flight tour with a landing, or a week or more for a backpacking or river trip'],
            [GLBA, '2 to 3 days from Gustavus, with one for the day boat to the glaciers'],
            [ISRO, '3 to 4 days. Boats take from 1½ to 6 hours each way, depending on where you leave from, and most people stay to hike or paddle. Open April 16 to October 31'],
            [KATM, '1 day for a bear-viewing trip, or 3 if you get a bed or campsite at Brooks Camp'],
            [KOVA, '1 day for a flight to the dunes from Kotzebue, or several to camp'],
            [LACL, '1 day for bears by small plane, or 3 around Port Alsworth'],
            [WRST, '3 days, because McCarthy and Kennecott are at the end of a long gravel road'],
          ],
        },
      },
    ],
    faq: [
      {
        q: 'Is one day enough for Yellowstone?',
        a: 'You can see Old Faithful, Grand Prismatic and the canyon in one long summer day, but most of it will be driving. We suggest four days, or three at the least.',
      },
      {
        q: 'How many days do you need in Zion?',
        a: 'Three is comfortable: one for the main canyon, one for a big hike and one for Kolob Canyons or a slower day. Two is fine if you are also going to Bryce Canyon.',
      },
      {
        q: 'How many days do you need at the Grand Canyon?',
        a: 'One day covers the main South Rim viewpoints. Three days gives you time to hike below the rim, drive to Desert View and see both sunrise and sunset.',
      },
      {
        q: 'Which national parks can you see in one day?',
        a: 'White Sands, Congaree, Petrified Forest, Pinnacles, Gateway Arch, Hot Springs and Saguaro all work in a day. We list 16 one-day parks in this guide.',
      },
    ],
    relatedSlugs: [
      'national-park-road-trips',
      'best-airports-for-national-parks',
      'yosemite-vs-yellowstone-first-timers',
      'when-to-book-national-parks-2027',
    ],
  },
  {
    slug: 'best-airports-for-national-parks',
    title: 'Which Airport to Fly Into for Every National Park',
    metadataTitle: 'Best Airports for All 65 National Parks | TrailVerse',
    metaDescription:
      'The best airport and a backup for each of the 65 national parks, the airports that reach several parks, and the parks you reach by boat or small plane.',
    hubExcerpt:
      'The best airport and a backup for every park, plus the airports that put several parks within reach on one trip.',
    category: 'Getting there',
    quickAnswer:
      'The closest airport is not always the best one. Small airports near the parks save driving, but they have fewer flights and often cost more. Salt Lake City and Las Vegas are the most useful big airports, because each one reaches five or more parks. For Alaska, start with Anchorage. A few parks have no road in, so your last leg is a boat or a small plane.',
    updatedAt: OCMULGEE_ADDED,
    verifiedAt: CHECKED,
    verifiedSources: ['TrailVerse park gateway list', 'NPS directions pages'],
    sections: [
      {
        id: 'several-parks',
        heading: 'Airports that reach several parks',
        paragraphs: ['If you want more than one park in a trip, start here. Some of these drives take most of a day, so check the distance before you book.'],
        table: {
          headers: ['Airport', 'Parks it works for'],
          rows: [
            ['Salt Lake City (SLC)', 'Arches, Canyonlands, Capitol Reef, Bryce Canyon, Zion, Great Basin, Grand Teton and Yellowstone'],
            ['Las Vegas (LAS)', 'Zion, Bryce Canyon, Grand Canyon, Death Valley, Capitol Reef and Great Basin'],
            ['Anchorage (ANC)', 'Kenai Fjords, Denali, Wrangell-St. Elias, and flights to Katmai, Lake Clark and Kobuk Valley'],
            ['Denver (DEN)', 'Rocky Mountain, Great Sand Dunes and Black Canyon of the Gunnison'],
            ['Seattle (SEA)', 'Mount Rainier, Olympic and North Cascades'],
            ['El Paso (ELP)', 'Guadalupe Mountains, Carlsbad Caverns, White Sands and Big Bend'],
            ['Phoenix (PHX)', 'Grand Canyon, Petrified Forest, Saguaro and Chiricahua'],
            ['Los Angeles (LAX)', 'Channel Islands, Joshua Tree, Sequoia & Kings Canyon and Death Valley'],
            ['Miami (MIA)', 'Everglades, Biscayne and Dry Tortugas'],
            ['Rapid City (RAP)', 'Badlands and Wind Cave'],
          ],
        },
      },
      {
        id: 'southwest',
        heading: 'Utah, Arizona, Nevada, New Mexico and Texas',
        table: {
          headers: ['Park', 'Where to fly'],
          rows: [
            [ARCH, 'Moab (CNY) is nearest, with one to three flights a day, fewest in January and February. Grand Junction (GJT) is the backup, and Salt Lake City (SLC) has the most flights'],
            [BIBE, 'Midland (MAF) is nearest. El Paso (ELP) is the backup. Both are long drives'],
            [BRCA, 'Las Vegas (LAS), especially with Zion. Cedar City (CDC) is small but close'],
            [CANY, 'Moab (CNY) is nearest, with one to three flights a day, fewest in January and February. Grand Junction (GJT) is the backup, and Salt Lake City (SLC) has the most flights'],
            [CARE, 'Salt Lake City (SLC). Grand Junction (GJT) is the backup'],
            [CAVE, 'El Paso (ELP). Midland (MAF) is the backup'],
            [CHIR, 'Tucson (TUS). Phoenix (PHX) has more flights'],
            [GRCA, 'Phoenix (PHX) for flight choice. Flagstaff (FLG) is small but closer to the South Rim'],
            [GRBA, 'Salt Lake City (SLC). Las Vegas (LAS) is the backup'],
            [GUMO, 'El Paso (ELP). Midland (MAF) is the backup'],
            [PEFO, 'Phoenix (PHX). Albuquerque (ABQ) works if you are coming from the east'],
            [SAGU, 'Tucson (TUS), which is close to both halves of the park'],
            [WHSA, 'El Paso (ELP). Albuquerque (ABQ) is the backup'],
            [ZION, 'Las Vegas (LAS) for flight choice. St. George (SGU) is small but closest'],
          ],
        },
      },
      {
        id: 'rockies-plains',
        heading: 'Rockies and Great Plains',
        table: {
          headers: ['Park', 'Where to fly'],
          rows: [
            [BADL, 'Rapid City (RAP)'],
            [BLCA, 'Montrose (MTJ) is nearest. Grand Junction (GJT) is the backup'],
            [GLAC, 'Kalispell (FCA), near West Glacier. Missoula (MSO) is farther, and Great Falls (GTF) suits the east side'],
            [GRTE, 'Jackson Hole (JAC), which is inside the park. Idaho Falls (IDA) can cost less'],
            [GRSA, 'Colorado Springs (COS). Denver (DEN) has more flights'],
            [MEVE, 'Durango (DRO)'],
            [ROMO, 'Denver (DEN)'],
            [THRO, 'Bismarck (BIS). Dickinson (DIK) is much closer but has few flights'],
            [WICA, 'Rapid City (RAP)'],
            [YELL, 'Bozeman (BZN) for the north and west entrances. Jackson Hole (JAC) for the south, Cody (COD) for the east'],
          ],
        },
      },
      {
        id: 'west-coast',
        heading: 'California, Oregon and Washington',
        table: {
          headers: ['Park', 'Where to fly'],
          rows: [
            [CHIS, 'Los Angeles (LAX) or Santa Barbara (SBA), then a boat from Ventura or Oxnard'],
            [CRLA, 'Medford (MFR). Redmond (RDM) is the backup'],
            [DEVA, 'Las Vegas (LAS)'],
            [JOTR, 'Palm Springs (PSP) is closest. Ontario (ONT) is the backup'],
            [LAVO, 'Redding (RDD) is closest. Reno (RNO) and Sacramento (SMF) have more flights'],
            [MORA, 'Seattle (SEA). Portland (PDX) works for the south side'],
            [NOCA, 'Seattle (SEA). Bellingham (BLI) is closer but smaller'],
            [OLYM, 'Seattle (SEA)'],
            [PINN, 'San Jose (SJC) for the east entrance. Monterey (MRY) for the west'],
            [REDW, 'Arcata-Eureka (ACV). Medford (MFR) is the backup'],
            [SEKI, 'Fresno (FAT). Los Angeles (LAX) has more flights'],
            [YOSE, 'Fresno (FAT) is the easiest small airport. Merced (MCE) is nearer to the valley but has few flights. San Francisco (SFO) has the most'],
          ],
        },
      },
      {
        id: 'east-midwest-south',
        heading: 'East, Midwest and South',
        table: {
          headers: ['Park', 'Where to fly'],
          rows: [
            [ACAD, 'Bangor (BGR). Portland (PWM) and Boston (BOS) have more flights but are farther'],
            [BISC, 'Miami (MIA). Fort Lauderdale (FLL) is the backup'],
            [CONG, 'Columbia (CAE). Charlotte (CLT) has more flights'],
            [CUVA, 'Cleveland (CLE). Akron-Canton (CAK) is the backup'],
            [EVER, 'Miami (MIA). Fort Myers (RSW) suits the Gulf Coast side'],
            [JEFF, 'St. Louis (STL). You can take the train from the airport'],
            [GRSM, 'Knoxville (TYS) for Tennessee. Asheville (AVL) for North Carolina'],
            [HOSP, 'Little Rock (LIT)'],
            [INDU, 'Chicago O’Hare (ORD) or Midway (MDW)'],
            [MACA, 'Nashville (BNA) or Louisville (SDF)'],
            [NERI, 'Charleston, West Virginia (CRW). Roanoke (ROA) is the backup'],
            [OCMU, 'Atlanta (ATL) has the most flights. Macon (MCN) is in the same city as the park but flies to only a few places'],
            [SHEN, 'Washington Dulles (IAD) for the north end. Charlottesville (CHO) for the south end'],
          ],
        },
      },
      {
        id: 'alaska-islands-boats',
        heading: 'Alaska, islands and parks you reach by boat',
        table: {
          headers: ['Park', 'How you get there'],
          rows: [
            [NPSA, 'Fly to Pago Pago (PPG), mostly through Honolulu. There are only a few flights a week'],
            [DENA, 'Anchorage (ANC) or Fairbanks (FAI), then drive or take the train'],
            [DRTO, 'Key West (EYW), then the ferry or seaplane'],
            [GAAR, 'Fairbanks (FAI), then a small plane. There are no roads in'],
            [GLBA, 'Juneau (JNU), then a flight or ferry to Gustavus'],
            [HALE, 'Kahului, Maui (OGG)'],
            [HAVO, 'Hilo (ITO) is closest. Kona (KOA) is on the other side of the island'],
            [ISRO, 'Houghton (CMX) for the Michigan boats and seaplane, or Duluth (DLH) for the Minnesota boats'],
            [KATM, 'Anchorage (ANC), then King Salmon (AKN), then a floatplane or boat to Brooks Camp'],
            [KEFJ, 'Anchorage (ANC), then drive or take the train to Seward'],
            [KOVA, 'Anchorage (ANC), then Kotzebue (OTZ), then a small plane'],
            [LACL, 'Anchorage (ANC), then a small plane'],
            [VIIS, 'St. Thomas (STT), then the ferry to St. John'],
            [VOYA, 'International Falls (INL) is closest. Duluth (DLH) or Minneapolis (MSP) have more flights'],
            [WRST, 'Anchorage (ANC), then a long drive. Many rental companies do not allow the gravel McCarthy Road, so ask first'],
          ],
        },
      },
      {
        id: 'choosing',
        heading: 'How to choose between two airports',
        bullets: [
          'Add the whole cost: flights, rental car, fuel and any extra night on the road',
          'Look at one-way rentals if your parks run in a line, and compare the drop-off fee with the drive back',
          'Check that the small airport has flights in your month. Some only run in summer',
          'If you land late, stay near the airport and drive in the morning. Animals are on the roads after dark',
        ],
      },
    ],
    faq: [
      {
        q: 'What airport is best for Yellowstone?',
        a: 'Bozeman has the most flights and is a good base for the north and west entrances. Use Jackson Hole if you are also visiting Grand Teton.',
      },
      {
        q: 'What is the closest airport to Zion?',
        a: 'St. George is the closest, but Las Vegas has far more flights. Las Vegas is 171 miles from the park, about 2 hours 46 minutes by car.',
      },
      {
        q: 'Which national parks can you not drive to?',
        a: 'Gates of the Arctic, Kobuk Valley, Katmai and Lake Clark have no road in, and Glacier Bay is reached by plane or boat. Isle Royale, Dry Tortugas and the Channel Islands need a boat, seaplane or small plane.',
      },
      {
        q: 'Which airport is best for several national parks?',
        a: 'Salt Lake City and Las Vegas. Las Vegas is better for Zion, Bryce Canyon and the Grand Canyon. Salt Lake City also reaches Arches, Canyonlands, Grand Teton and Yellowstone.',
      },
    ],
    relatedSlugs: [
      'national-park-road-trips',
      'national-parks-without-a-car',
      'how-many-days-in-each-national-park',
      'when-to-book-national-parks-2027',
    ],
  },
  {
    slug: 'national-parks-without-a-car',
    title: 'National Parks You Can Visit Without a Car',
    metadataTitle: 'National Parks Without a Car: Trains, Buses & Shuttles | TrailVerse',
    metaDescription:
      'National parks you can reach by train, bus or ferry, how you get around once you arrive, and where you would still need a tour.',
    hubExcerpt:
      'The parks you can reach by train, bus or ferry, what you can see from the shuttle, and where a tour fills the gap.',
    category: 'Getting there',
    quickAnswer:
      'Yosemite, Zion, the Grand Canyon’s South Rim, Acadia and Denali are the easiest big parks without a car, because each one has a way in by bus or train and shuttles once you arrive. Gateway Arch and Indiana Dunes are simple day trips by train. Check the season first. Many shuttles only run in the warmer months, and several parks had not posted their 2027 dates when we checked.',
    updatedAt: CHECKED,
    verifiedAt: CHECKED,
    verifiedSources: ['NPS transportation and directions pages', 'City of Homestead trolley page', 'Greater Zion bus page'],
    sections: [
      {
        id: 'at-a-glance',
        heading: 'The parks at a glance',
        table: {
          headers: ['Park', 'How you get in'],
          rows: [
            [YOSE, 'Train or bus to Merced, then the YARTS bus. All year'],
            [ZION, 'Bus from St. George to Springdale, Monday to Saturday, then the free shuttle'],
            [GRCA, 'Train from Williams, or a bus from Flagstaff, to the South Rim'],
            [ACAD, 'Free Island Explorer bus around Bar Harbor, in the warmer months'],
            [DENA, 'Train from Anchorage or Fairbanks, in summer'],
            [KEFJ, 'Train from Anchorage to Seward, in summer'],
            [GLAC, 'Amtrak to West Glacier or East Glacier'],
            [ROMO, 'Bus from Denver, on weekends and holidays in summer'],
            [JEFF, 'Light rail from the airport or downtown St. Louis'],
            [INDU, 'South Shore Line train from Chicago'],
            [NERI, 'Amtrak, three days a week'],
            [CHIS, 'Amtrak to Ventura or Oxnard, then the boat'],
            [DRTO, 'Ferry or seaplane from Key West'],
            [VIIS, 'Ferry from St. Thomas, then shared taxis'],
            [`${EVER} and ${BISC}`, 'Free trolley from Homestead on winter weekends'],
            [SEKI, 'Shuttle from Visalia to Sequoia, in summer'],
          ],
        },
      },
      {
        id: 'easiest',
        heading: 'The easiest big parks',
        paragraphs: [
          `${YOSE}: YARTS buses run from Merced all year, and Merced has both Amtrak and Greyhound. The bus takes you into Yosemite Valley, where a free shuttle runs from 7 am to 10 pm. That covers the main valley sights, including the start of the walk to Mirror Lake. Tuolumne Meadows and Glacier Point need a seasonal bus or a tour.`,
          `${ZION}: the bus from St. George costs $5 and stops in Springdale, the town at the park entrance. The free park shuttle usually runs every day from March through November, and over the late December holidays. It needs no ticket, and it is how everyone sees the main canyon in those months. On Sundays the bus does not go as far as St. George.`,
          `${GRCA}: the Grand Canyon Railway runs from Williams to the South Rim every day except December 25. You can also take Amtrak to Flagstaff and a bus from there. Free shuttles run all year in the village and to the South Kaibab trailhead. The one to Hermits Rest stops from December through February. The North Rim is not practical without a car.`,
          `${ACAD}: the Island Explorer is free and links Bar Harbor, the airport, campgrounds and many trailheads. You still need a park pass. In 2026 it ran until mid-October. The 2027 dates were not posted. It does not go up Cadillac Mountain, so take a tour or a taxi for that.`,
          `${DENA}: the Alaska Railroad stops about five minutes on foot from the main visitor center. Private cars can only drive the first 15 miles anyway, so most people see the park by bus. Those buses are booked separately. See our [Denali 2027 bus guide](/blog/denali-national-park-2027-road-reopening-bus-guide-what-s-changed).`,
        ],
      },
      {
        id: 'day-trips',
        heading: 'Good day trips from a city',
        paragraphs: [
          `${JEFF}: take MetroLink to 8th & Pine or Laclede’s Landing and walk about 10 minutes. From the airport the train takes around 28 minutes.`,
          `${INDU}: the South Shore Line stops at Dune Park, Beverly Shores and other stations inside or beside the park. Lake View Beach is about a mile on foot from Beverly Shores.`,
          `${EVER} and ${BISC}: the city of Homestead runs a free trolley to both parks. It runs on Saturdays and Sundays from January 2 to March 28, 2027. Riders get into the parks free. It goes as far as Royal Palm and the Anhinga Trail, which is one of the best places to see alligators.`,
        ],
      },
      {
        id: 'train-parks',
        heading: 'Parks with a train station nearby',
        paragraphs: [
          `${GLAC}: Amtrak’s Empire Builder stops at West Glacier and Essex all year, and at East Glacier in season. Paid lodge shuttles meet guests in summer if you book ahead. In 2027 the Logan Pass shuttle needs a $1 ticket, sold on Recreation.gov from June 7.`,
          `${NERI}: Amtrak’s Cardinal runs three days a week and stops at Hinton and Prince. It also stops at Thurmond if you have a ticket for it. There is no park shuttle, so book a rafting company or stay somewhere that will pick you up.`,
          `${CHIS}: get off at Ventura or Oxnard and take a taxi to the harbor. The boats are run by Island Packers. There are no cars, shuttles or bikes on the islands, so everyone walks.`,
          `${ROMO}: in 2026 the Bustang bus ran from Denver to Estes Park and the park on weekends and holidays, from late May to late September. The Hiker Shuttle from Estes Park ran daily in summer and needed a $2 booking. The 2027 schedule is due in spring.`,
        ],
      },
      {
        id: 'boat-parks',
        heading: 'Parks where nobody drives',
        paragraphs: [
          `${DRTO}: everyone arrives by ferry or seaplane from Key West, so not having a car makes no difference. The fort and the beaches are a short walk from the dock.`,
          `${VIIS}: ferries run about every hour from Red Hook on St. Thomas to Cruz Bay. Shared taxis go to the main beaches on the north shore.`,
          `${KATM}: you fly in, and Brooks Camp is small enough to walk around. Our [Brooks Falls guide](/blog/brooks-falls-from-anchorage-the-complete-2027-bear-viewing-guide) covers the flights.`,
        ],
      },
      {
        id: 'part-way',
        heading: 'Parks where you will need some help',
        bullets: [
          `${SEKI}: a shuttle from Visalia goes to Sequoia in summer for $15 round trip, and free shuttles run inside Sequoia at busy times. Nothing runs in Kings Canyon`,
          `${BRCA}: the free shuttle usually runs from April to mid-October, but you still have to get to the park. Book a tour from Las Vegas or Springdale`,
          `${KEFJ}: the train from Anchorage runs to Seward daily from May 14 to September 12, 2027. Boat tours leave from the harbor there, and local shuttles go to Exit Glacier`,
          `${CUVA}: the scenic train runs through the park, but it is a ride and not a way to get there from Cleveland. Its 2027 dates were not posted`,
        ],
      },
      {
        id: 'before-you-go',
        heading: 'Before you go',
        bullets: [
          'Check the first and last day of every shuttle you need, not only the month',
          'Write down the last bus back. Phone signal is weak in many parks',
          'Stay inside the park or in the nearest town, even for one night. It saves the most time',
          'Do not count on a rideshare to get you home. Drivers may not come out to the park',
        ],
      },
    ],
    faq: [
      {
        q: 'What is the easiest national park to visit without a car?',
        a: 'For a big park, Yosemite. You can take a train or bus to Merced and a YARTS bus into the valley at any time of year, then use the free shuttle. For a day trip, Gateway Arch is a short walk from the light rail.',
      },
      {
        q: 'Can you visit Zion without a car?',
        a: 'Yes. A bus runs from St. George to Springdale from Monday to Saturday, and the free park shuttle covers the main canyon when it is running, usually from March through November and over the late December holidays.',
      },
      {
        q: 'Can you visit the Grand Canyon by train?',
        a: 'Yes. The Grand Canyon Railway runs every day except December 25 from Williams, Arizona, to the South Rim. Amtrak goes to Flagstaff, where you change to a bus.',
      },
      {
        q: 'Can you visit Yellowstone without a car?',
        a: 'Not easily. We found no public shuttle that covers the park, so plan on a guided tour from a town such as West Yellowstone, Gardiner or Jackson.',
      },
    ],
    relatedSlugs: [
      'best-airports-for-national-parks',
      'how-many-days-in-each-national-park',
      'when-to-book-national-parks-2027',
      'national-park-road-trips',
    ],
  },
];
