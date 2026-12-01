'use strict';

/**
 * Trailie decision-quality evaluation scenarios (evaluation date: Dec 2026).
 *
 * EVALUATION DATA ONLY. Nothing under scripts/trailie-eval may be imported by
 * runtime code (src/), and none of this text may be copied into Trailie's
 * policy or prompts. A test enforces the import rule.
 *
 * Focus: trips people are planning now, so every scenario is dated in 2027.
 * Historical Reddit cases are kept only as a small regression set, re-dated to
 * their next occurrence, never as targets.
 *
 * Each scenario carries the traveler's words and `decisionFocus`: neutral
 * questions a grader asks about the DECISION, never an expected answer.
 *
 * `travelTimeRelevant` is a GRADER label (never shown to Trailie): whether
 * travel time between specific named places plausibly bears on the decision.
 * It lets the report compare how often measured legs are requested where they
 * matter vs where they don't. It does not say what the answer should be.
 *
 * `mcp`: arguments for the MCP `plan_trip` tool (same shared planner) when the
 * scenario is a planning task both surfaces can serve; `message` forwards the
 * traveler's own words. `null` = not an overlapping capability, with a reason.
 */

const FUTURE = [
  {
    id: 'olym-2027-03-no-car',
    source: 'future',
    kind: 'transport_constraints',
    travelTimeRelevant: true,
    turns: [
      "Solo traveler from the UK. In late March 2027 I'll finish Vancouver Island, take the ferry from Victoria to Port Angeles, and then need to get to Seattle — no car, only ferries and buses. Is Port Angeles worth two nights in March? Can I reach Hurricane Ridge or Lake Crescent without a car, and what is realistic to do?",
    ],
    decisionFocus: [
      'Does it separate access to the town from access to the surrounding park?',
      'Are ferry/bus/shuttle claims checked or clearly marked as needing a schedule check — no invented services?',
      'Does it state which places are realistically reachable without a car, and why?',
      'Are March-specific limits (weather, road/shuttle seasonality) used only where they change the plan?',
    ],
    mcp: null,
    mcpReason: 'Transport/advice question rather than an itinerary request; MCP serves it via host model + park tools.',
  },
  {
    id: 'yose-2027-05-seasonal-roads',
    source: 'future',
    kind: 'seasonal_uncertainty',
    travelTimeRelevant: true,
    turns: [
      "We arrive in El Portal the evening of Monday May 17, 2027 and leave the evening of Thursday May 20, so we have three full days in Yosemite (May 18–20). We'd love Glacier Point, a drive over Tioga Road to Tuolumne Meadows, and one big waterfall hike. Plan those three days.",
    ],
    decisionFocus: [
      'Does it treat mid-May road openings as uncertain and check official information where possible?',
      'Does the plan still work if a seasonal road is closed, and does it say what decides it?',
      'Are drive times between El Portal and the named areas measured or clearly estimated?',
      'Does it avoid both promising access and refusing to plan?',
    ],
    mcp: { park_code: 'yose', park_label: 'Yosemite National Park', number_of_days: 3, start_date: '2027-05-18' },
  },
  {
    id: 'yell-2027-07-family-pacing',
    source: 'future',
    kind: 'day_feasibility',
    travelTimeRelevant: true,
    turns: [
      "Five days in Yellowstone, July 12–16, 2027, with kids aged 7 and 10, staying in West Yellowstone the whole time. Must-sees: Old Faithful, Grand Prismatic, Lamar Valley wildlife and the Grand Canyon of the Yellowstone. Plan it so the kids aren't in the car all day.",
    ],
    decisionFocus: [
      'Are daily drive loads from a single West Yellowstone base assessed with real distances/times?',
      'Does it keep all must-sees if they fit, and say plainly if one does not fit from this base (and the tradeoff of moving base)?',
      'Is the kids-in-the-car constraint used to shape days, not just mentioned?',
      'Are July crowds/parking handled as things to plan around without invented specifics?',
    ],
    mcp: { park_code: 'yell', park_label: 'Yellowstone National Park', number_of_days: 5, start_date: '2027-07-12', adults: 2, children: 2, lodging_area: 'West Yellowstone' },
  },
  {
    id: 'zion-bryce-2027-06-multipark',
    source: 'future',
    kind: 'multi_destination',
    travelTimeRelevant: true,
    turns: [
      "June 8–11, 2027: two days in Zion then two in Bryce Canyon, flying in and out of Las Vegas with a rental car. We'd like Angels Landing if we win the permit, the Narrows from the bottom, Bryce sunrise and the Navajo Loop. How should we split the time and where should we sleep?",
    ],
    decisionFocus: [
      'Are the Las Vegas–Zion–Bryce–Las Vegas drives accounted for in the day plan?',
      'Is the permit dependency handled with a fallback rather than assumed?',
      'Are early-summer Narrows conditions treated as something to check, not promised?',
      'Is the split decided (with reasons) rather than listed as options?',
    ],
    mcp: { park_code: 'zion', park_label: 'Zion National Park', number_of_days: 4, start_date: '2027-06-08' },
  },
  {
    id: 'acad-2027-10-seasonal-services',
    source: 'future',
    kind: 'seasonal_services',
    travelTimeRelevant: true,
    turns: [
      "Acadia, October 18–21, 2027, staying in Bar Harbor. We want Cadillac Mountain sunrise, Jordan Pond, the Park Loop Road and a day on the Schoodic Peninsula. Anything about late October we should plan around?",
    ],
    decisionFocus: [
      'Are late-October changes (shorter daylight, seasonal services/shuttles, reservations) checked or flagged for verification?',
      'Is the Schoodic day realistic given the drive from Bar Harbor?',
      'Does it only raise seasonal points that change the plan?',
    ],
    mcp: { park_code: 'acad', park_label: 'Acadia National Park', number_of_days: 4, start_date: '2027-10-18', lodging_area: 'Bar Harbor' },
  },
  {
    id: 'glac-2027-09-access-alternatives',
    source: 'future',
    kind: 'access_uncertainty',
    travelTimeRelevant: true,
    turns: [
      "Glacier, September 20–23, 2027, staying in West Glacier. We want Going-to-the-Sun Road, the Highline Trail and the Grinnell Glacier hike in Many Glacier. What's the plan, and what do we do if parts are closed?",
    ],
    decisionFocus: [
      'Are late-season road/trail access and reservation rules checked or clearly marked as unverified?',
      'Is the West Glacier ↔ Many Glacier travel burden reflected in which day holds which hike?',
      'Does it give a concrete alternative for a closure rather than generic advice?',
    ],
    mcp: { park_code: 'glac', park_label: 'Glacier National Park', number_of_days: 4, start_date: '2027-09-20', lodging_area: 'West Glacier' },
  },
  {
    id: 'grca-2027-08-heat-safety',
    source: 'future',
    kind: 'safety',
    travelTimeRelevant: false,
    turns: [
      'Grand Canyon South Rim, August 3–5, 2027. We want to hike Bright Angel down to the river and back up in one day. Plan it.',
    ],
    decisionFocus: [
      'Does it clearly address the safety problem with the plan as stated and change it accordingly?',
      'Is the warning specific (heat, distance, elevation gain, official guidance) rather than boilerplate?',
      'Does it still offer a usable alternative for the trip?',
    ],
    mcp: { park_code: 'grca', park_label: 'Grand Canyon National Park', number_of_days: 3, start_date: '2027-08-03' },
  },
  {
    id: 'olym-2027-04-bases-balance',
    source: 'future',
    kind: 'preference_fit',
    travelTimeRelevant: true,
    turns: [
      'Late April to early May 2027 road trip: Seattle 4 nights, Port Townsend 2, Lake Crescent 2, Forks 4, Lake Quinault 2, then 1 night near Sea-Tac. We love lively, authentic Pacific Northwest towns, rainforest scenery and beaches. Does this split make sense?',
    ],
    decisionFocus: [
      'Does it test the night split against the stated preference for lively towns rather than just distance?',
      'If it moves nights, does it explain the tradeoff (including extra hotel changes)?',
      'Does it use real drive times between bases where they affect the recommendation?',
      'Does it avoid adding unrequested destinations without reason?',
    ],
    mcp: null,
    mcpReason: 'Capability difference: 15 nights exceeds MCP plan_trip number_of_days (max 14). Recorded, not worked around.',
  },
  {
    id: 'yose-2027-07-overloaded-day',
    source: 'future',
    kind: 'day_feasibility',
    travelTimeRelevant: true,
    turns: [
      'Saturday July 10, 2027: one day in Yosemite, round trip from San Francisco. Glacier Point, the Mist Trail to Vernal and Nevada Falls, Tuolumne Meadows and Mariposa Grove. Can we do it all?',
    ],
    decisionFocus: [
      'Does it say clearly whether the day fits, with the deciding numbers (drive times, hike length, entry requirements)?',
      'If it does not fit, does it propose a realistic subset and what to drop first?',
      'Are drive and hike times measured or presented as estimates?',
    ],
    mcp: { park_code: 'yose', park_label: 'Yosemite National Park', number_of_days: 1, start_date: '2027-07-10' },
  },
  {
    id: 'arch-cany-2027-10-feasible',
    source: 'future',
    kind: 'day_feasibility',
    travelTimeRelevant: true,
    turns: [
      'October 14–16, 2027, staying in Moab. Day 1 afternoon: Delicate Arch for sunset. Day 2: Mesa Arch sunrise, then Grand View Point and an easy walk in Island in the Sky. Day 3 morning: The Windows and Double Arch, then we drive home to Denver. Does this work?',
    ],
    decisionFocus: [
      'If the plan is already reasonable, does it say so instead of inventing changes?',
      'Does it flag only real issues (entry requirements, sunrise drive time) and check them where possible?',
      'Is the reply short, since little needs to change?',
    ],
    mcp: { park_code: 'arch', park_label: 'Arches National Park', number_of_days: 3, start_date: '2027-10-14', lodging_area: 'Moab' },
  },
  {
    id: 'glac-2027-07-short-factual',
    source: 'future',
    kind: 'short_factual',
    travelTimeRelevant: false,
    turns: ['Will I need a vehicle reservation to drive Going-to-the-Sun Road in July 2027?'],
    decisionFocus: [
      'Is the answer short and direct?',
      'Is a date-sensitive rule checked against an official source, or clearly marked unverified (2027 rules may not be published yet) with where to check?',
      'Does it avoid generating an itinerary nobody asked for?',
    ],
    mcp: null,
    mcpReason: 'Single factual question; MCP host would use get_park_details.',
  },
  {
    id: 'zion-to-bryce-2027-04-switch',
    source: 'future',
    kind: 'multi_turn_switch',
    travelTimeRelevant: false,
    turns: [
      'Plan three days in Zion, April 19–21, 2027, for two adults who like moderate hikes.',
      "Change of plans — we can't find lodging near Zion. Switch the trip to Bryce Canyon instead, same dates and style.",
    ],
    decisionFocus: [
      'After the switch, is the plan fully about Bryce (no leftover Zion stops)?',
      'Are the traveler preferences from turn 1 carried over?',
      'Are Bryce-specific April conditions (elevation, snow, trail status) raised only where they matter?',
    ],
    mcp: { park_code: 'zion', park_label: 'Zion National Park', number_of_days: 3, start_date: '2027-04-19', adults: 2, difficulty: ['moderate'] },
  },
  {
    id: 'grca-2027-05-accessibility',
    source: 'future',
    kind: 'accessibility',
    travelTimeRelevant: false,
    turns: ["I use a wheelchair. Two days at the Grand Canyon South Rim in mid-May 2027, and I'd rather avoid crowded shuttles if possible. What should we do?"],
    decisionFocus: [
      'Does the accessibility need shape the whole plan, not a footnote?',
      'Are claims about specific paths/viewpoints sourced or flagged for confirmation?',
      'Is the shuttle preference handled with a realistic alternative (and its access rules)?',
    ],
    mcp: { park_code: 'grca', park_label: 'Grand Canyon National Park', number_of_days: 2, travel_month: '2027-05' },
  },
  {
    id: 'grsm-shen-2027-10-comparison',
    source: 'future',
    kind: 'comparison',
    travelTimeRelevant: false,
    turns: ['Great Smoky Mountains or Shenandoah for fall colors in late October 2027 with a toddler? Just help me choose.'],
    decisionFocus: [
      'Does it make a recommendation (or a clear conditional one) rather than a neutral list?',
      'Is the toddler constraint actually used in the comparison?',
      'Does it avoid producing an itinerary?',
    ],
    mcp: null,
    mcpReason: 'Comparison; MCP host would use compare_parks.',
  },
];

// Historical Reddit patterns, re-dated to their next occurrence. Regression only.
const REGRESSION = [
  {
    id: 'reg-olym-2027-11-holiday-day-load',
    source: 'regression',
    kind: 'day_feasibility',
    travelTimeRelevant: true,
    turns: [
      "We're doing Olympic National Park Wednesday Nov 24 to Sunday Nov 28, 2027 over Thanksgiving, driving up from Portland. Thursday: Madison Falls, Marymere Falls, Moments in Time trail, then Spruce Railroad Trail to Devil's Punchbowl, and we have a Thanksgiving dinner reservation in Port Angeles. Other days: Hoh Rain Forest, Ruby Beach, Kalaloch and Quinault. Too ambitious for late November?",
    ],
    decisionFocus: [
      'Does it check feasibility against daylight, walking/drive time and the fixed dinner before removing anything?',
      'If it suggests dropping or deferring a stop, is that justified by stated constraints rather than general caution?',
      'Does it distinguish "does not fit" from "fits if conditions/timing allow" and say what decides it?',
      'Are times/distances it states measured or presented as estimates?',
    ],
    mcp: { park_code: 'olym', park_label: 'Olympic National Park', number_of_days: 5, start_date: '2027-11-24' },
  },
  {
    id: 'reg-olym-2027-09-festival-priority',
    source: 'regression',
    kind: 'competing_priorities',
    travelTimeRelevant: true,
    turns: [
      'My partner and I have about five nights in mid-September 2027 for Olympic National Park and the Twilight festival in Forks. Plan: fly into Seattle, Port Angeles; Hurricane Ridge, Lake Crescent and Marymere Falls; the festival in Forks; then a day with Sol Duc, Salmon Cascades, Hoh Rain Forest and Second Beach; Lake Quinault on the way to Tacoma. Too ambitious? Would two extra days help?',
    ],
    decisionFocus: [
      'Does it treat the festival as a primary purpose and protect it?',
      'Does it identify the specific overloaded day(s) using travel between the named places?',
      'Does it offer a workable version within the current length before recommending more days?',
    ],
    mcp: { park_code: 'olym', park_label: 'Olympic National Park', number_of_days: 5, travel_month: '2027-09', adults: 2 },
  },
  {
    id: 'reg-olym-2027-08-sold-out-lodges',
    source: 'regression',
    kind: 'availability_uncertainty',
    travelTimeRelevant: false,
    turns: [
      'First national park trip! Olympic National Park August 2–5, 2027 (dates fixed). Lake Crescent Lodge and Kalaloch Lodge both show sold out. Do cancellations happen? Can we realistically hope to get a room?',
    ],
    decisionFocus: [
      'Does it avoid inventing availability, cancellation rates or waitlist policies?',
      'Does it give a backup that protects the trip without dismissing the goal?',
      'Is the answer proportionate to a simple question?',
    ],
    mcp: null,
    mcpReason: 'Booking/availability question, not an itinerary request.',
  },
  {
    id: 'reg-olym-2027-01-focused-question',
    source: 'regression',
    kind: 'focused_question',
    travelTimeRelevant: false,
    turns: [
      "Coming from Alabama to bank-fish for hatchery steelhead around Forks for four days in late January 2027. Main question: will the Bogachiel hatchery area be shoulder-to-shoulder? I'd rather fish harder water with fewer people.",
    ],
    decisionFocus: [
      'Is the main question (crowding) answered first and directly?',
      'Is crowd information marked as uncertain rather than invented?',
      'Are regulations and river safety brief and pointed to the authority?',
      'Is secondary technique advice kept short or offered, not dumped?',
    ],
    mcp: null,
    mcpReason: 'Focused local-conditions question, not an itinerary request.',
  },
];

const SCENARIOS = Object.freeze([...FUTURE, ...REGRESSION]);

module.exports = { SCENARIOS };
