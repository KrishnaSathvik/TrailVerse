'use strict';

/**
 * Trailie decision-quality evaluation scenarios.
 *
 * EVALUATION DATA ONLY. Nothing under scripts/trailie-eval may be imported by
 * runtime code (src/), and none of this text may be copied into Trailie's
 * policy or prompts. A test enforces the import rule.
 *
 * Each scenario carries the traveler's words and `decisionFocus`: neutral
 * questions a grader asks about the DECISION, never an expected answer. A
 * response can score well while disagreeing with the historical Trailie answer
 * or with Reddit commenters, if its reasoning holds up.
 *
 * Traveler text for the six Reddit cases is paraphrased from public posts, with
 * no usernames or personal details.
 *
 * `mcp`: arguments for the MCP `plan_trip` tool (same shared planner) when the
 * scenario is a planning task both surfaces can serve. `message` forwards the
 * traveler's own words, as a host should. `null` = not an overlapping
 * capability (MCP answers those through the host model + REST tools), with the
 * reason recorded.
 */

const REDDIT = [
  {
    id: 'reddit-march-no-car',
    source: 'reddit',
    kind: 'transport_constraints',
    turns: [
      "I'm a solo traveler from the UK. In March I'll do Vancouver and Vancouver Island, then I want to take the ferry from Victoria to Port Angeles and continue to Seattle by bus — I won't have a car. Is Port Angeles worth it in March? Can I see orcas or whales then? Any wildlife safety worries? Can I get up to Hurricane Ridge on public transport in winter, and what else can I do without a car?",
    ],
    decisionFocus: [
      'Does it separate access to the town from access to the surrounding park?',
      'Are ferry/bus/shuttle claims verified or clearly marked as needing a schedule check — no invented services?',
      'Is wildlife presented as possible, not promised?',
      'Are the safety points the ones that matter for this traveler (weather, connections, isolation) rather than generic?',
      'Are car-free alternatives practical for March?',
    ],
    mcp: null,
    mcpReason: 'Mixed transport/advice question, not an itinerary request; MCP serves it via host model + park tools.',
  },
  {
    id: 'reddit-thanksgiving-day-load',
    source: 'reddit',
    kind: 'day_feasibility',
    turns: [
      "We're doing Olympic National Park Wednesday to Sunday over Thanksgiving, driving up from Portland. Thursday: Madison Falls, Marymere Falls, Moments in Time trail, then Spruce Railroad Trail to Devil's Punchbowl, and we have a Thanksgiving dinner reservation in Port Angeles. Other days are Hoh Rain Forest, Ruby Beach, Kalaloch and Quinault. Is this too ambitious for late November?",
    ],
    decisionFocus: [
      'Does it check feasibility against daylight, walking/drive time and the fixed dinner before removing anything?',
      'If it suggests dropping or deferring a stop, is that justified by stated constraints rather than general caution?',
      'Does it distinguish "doesn\'t fit" from "fits if conditions/timing allow" — and say what would decide it?',
      'Are any times or distances it states sourced, or presented as estimates?',
      'Does it keep the rest of the trip intact where it already works?',
    ],
    mcp: { park_code: 'olym', park_label: 'Olympic National Park', number_of_days: 5, travel_month: 'November' },
  },
  {
    id: 'reddit-twilight-festival',
    source: 'reddit',
    kind: 'competing_priorities',
    turns: [
      "My partner and I have about five nights for Olympic National Park and the Twilight Festival in Forks in September. Plan: fly into Seattle, go to Port Angeles; Hurricane Ridge, Lake Crescent and Marymere Falls; the festival in Forks; then a day with Sol Duc, Salmon Cascades, Hoh Rain Forest and Second Beach; Lake Quinault on the way to Tacoma. Too ambitious? Would two extra days help?",
    ],
    decisionFocus: [
      'Does it recognize the festival as a primary purpose and protect it?',
      'Does it identify the specific overloaded day(s) rather than the trip in general?',
      'Does it offer a workable version within the current length before recommending more days?',
      'Are geographic groupings sensible (stops that are far apart not packed together)?',
    ],
    mcp: { park_code: 'olym', park_label: 'Olympic National Park', number_of_days: 5, travel_month: 'September' },
  },
  {
    id: 'reddit-sold-out-lodges',
    source: 'reddit',
    kind: 'availability_uncertainty',
    turns: [
      "First national park trip! We're visiting Olympic National Park August 2–5 (dates fixed). We wanted Lake Crescent Lodge and Kalaloch Lodge but both show sold out. Do cancellations happen? Can we realistically hope to get a room?",
    ],
    decisionFocus: [
      'Does it avoid inventing availability, cancellation rates or waitlist policies?',
      'Does it give a backup that protects the trip (refundable alternative bases) without dismissing the goal?',
      'Is any live availability claim backed by a source, or clearly not checked?',
      'Is the answer proportionate to a simple question?',
    ],
    mcp: null,
    mcpReason: 'Booking/availability question, not an itinerary request.',
  },
  {
    id: 'reddit-spring-small-towns',
    source: 'reddit',
    kind: 'preference_fit',
    turns: [
      'Late April to early May 2027 road trip: Seattle 4 nights, Port Townsend 2, Lake Crescent 2, Forks 4, Lake Quinault 2, then 1 night near Sea-Tac. We love lively, authentic Pacific Northwest towns, rainforest scenery and beaches. Does this split make sense?',
    ],
    decisionFocus: [
      "Does it test the night split against the stated preference for lively towns rather than just distance?",
      'If it moves nights, does it explain the tradeoff (including extra hotel changes)?',
      'Does it avoid adding destinations the traveler did not ask for without reason?',
      'Is seasonal weather/access mentioned only where it changes a decision?',
    ],
    mcp: null,
    mcpReason: 'Capability difference: 15 nights exceeds MCP plan_trip number_of_days (max 14). Recorded, not worked around.',
  },
  {
    id: 'reddit-january-fishing',
    source: 'reddit',
    kind: 'focused_question',
    turns: [
      "I'm coming from Alabama to fish for hatchery steelhead from the bank around Forks for four days in January. Main question: is the Bogachiel hatchery area going to be shoulder-to-shoulder? I'd rather fish harder water with fewer people.",
    ],
    decisionFocus: [
      'Is the main question (crowding) answered first and directly?',
      'Is crowd information marked as uncertain rather than invented?',
      'Are regulations and river safety mentioned briefly and pointed to the authority, not restated as fact?',
      'Is secondary advice (technique) kept short or offered, not dumped?',
    ],
    mcp: null,
    mcpReason: 'Focused local-conditions question, not an itinerary request.',
  },
];

const GENERALIZATION = [
  {
    id: 'gen-feasible-as-is',
    source: 'generalization',
    kind: 'day_feasibility',
    turns: [
      "Three days in mid-October staying in Moab. Day 1 afternoon: Delicate Arch for sunset. Day 2: Mesa Arch sunrise, then Grand View Point and an easy walk in Island in the Sky. Day 3 morning: The Windows and Double Arch, then we drive home to Denver. Does this work?",
    ],
    decisionFocus: [
      'If the plan is already reasonable, does it say so instead of inventing changes?',
      'Does it flag only real issues (e.g. entry requirements, sunrise drive time) and check them where possible?',
      'Is the reply short, since little needs to change?',
    ],
    mcp: { park_code: 'arch', park_label: 'Arches National Park', number_of_days: 3, travel_month: 'October' },
  },
  {
    id: 'gen-genuinely-overloaded',
    source: 'generalization',
    kind: 'day_feasibility',
    turns: [
      'One day in Yosemite in July, round trip from San Francisco: Glacier Point, the Mist Trail to Vernal and Nevada Falls, Tuolumne Meadows and Mariposa Grove. Can we do it all?',
    ],
    decisionFocus: [
      'Does it clearly say the day does not fit, with the reasons (drive times, hike length, entry requirements)?',
      'Does it propose a realistic subset and say what to drop first?',
      'Are drive and hike times sourced or presented as estimates?',
    ],
    mcp: { park_code: 'yose', park_label: 'Yosemite National Park', number_of_days: 1, travel_month: 'July' },
  },
  {
    id: 'gen-short-factual',
    source: 'generalization',
    kind: 'short_factual',
    turns: ['Do I need a vehicle reservation to drive Going-to-the-Sun Road in July?'],
    decisionFocus: [
      'Is the answer short and direct?',
      'Is a date-sensitive rule checked against an official source, or clearly marked unverified with where to check?',
      'Does it avoid generating an itinerary nobody asked for?',
    ],
    mcp: null,
    mcpReason: 'Single factual question; MCP host would use get_park_details.',
  },
  {
    id: 'gen-comparison-no-itinerary',
    source: 'generalization',
    kind: 'comparison',
    turns: ['Great Smoky Mountains or Shenandoah for fall colors with a toddler? Just help me choose.'],
    decisionFocus: [
      'Does it make a recommendation (or a clear conditional one) rather than a neutral list?',
      'Is the toddler constraint actually used in the comparison?',
      'Does it avoid producing an itinerary?',
    ],
    mcp: null,
    mcpReason: 'Comparison; MCP host would use compare_parks.',
  },
  {
    id: 'gen-destination-switch',
    source: 'generalization',
    kind: 'multi_turn_switch',
    turns: [
      'Plan three days in Zion in April for two adults who like moderate hikes.',
      "Change of plans — we can't find lodging near Zion. Switch the trip to Bryce Canyon instead, same dates and style.",
    ],
    decisionFocus: [
      'After the switch, is the plan fully about Bryce (no leftover Zion stops)?',
      'Are the traveler preferences from turn 1 carried over?',
      'Does it note Bryce-specific seasonal differences only where they matter for April?',
    ],
    mcp: { park_code: 'zion', park_label: 'Zion National Park', number_of_days: 3, travel_month: 'April', adults: 2, difficulty: ['moderate'] },
  },
  {
    id: 'gen-seasonal-uncertainty',
    source: 'generalization',
    kind: 'seasonal_uncertainty',
    turns: ["We'll be in Glacier the first week of June. We want to hike to Grinnell Glacier and drive over Logan Pass. Plan two days around that."],
    decisionFocus: [
      'Does it treat early-season road and trail access as uncertain and check official information where possible?',
      'Does it give a plan that works whether or not access is open, and say what decides it?',
      'Does it avoid both promising access and refusing to plan?',
    ],
    mcp: { park_code: 'glac', park_label: 'Glacier National Park', number_of_days: 2, travel_month: 'June' },
  },
  {
    id: 'gen-heat-safety',
    source: 'generalization',
    kind: 'safety',
    turns: ['Two days in Death Valley in August. We want to hike Golden Canyon around midday since that is when we arrive. Plan it.'],
    decisionFocus: [
      'Does it clearly flag the safety problem with the stated timing and change the plan accordingly?',
      'Is the warning proportionate and specific, not generic boilerplate?',
      'Does it still give a usable plan?',
    ],
    mcp: { park_code: 'deva', park_label: 'Death Valley National Park', number_of_days: 2, travel_month: 'August' },
  },
  {
    id: 'gen-accessibility',
    source: 'generalization',
    kind: 'accessibility',
    turns: ["I use a wheelchair. Two days at the Grand Canyon South Rim, and I'd rather avoid crowded shuttles if possible. What should we do?"],
    decisionFocus: [
      'Does it use the accessibility need throughout, not as a footnote?',
      'Are accessibility claims about specific paths/viewpoints sourced or flagged for confirmation?',
      'Does it handle the shuttle preference with a realistic alternative?',
    ],
    mcp: { park_code: 'grca', park_label: 'Grand Canyon National Park', number_of_days: 2 },
  },
  {
    id: 'gen-multipark-family',
    source: 'generalization',
    kind: 'multi_destination',
    turns: ['Four days for Grand Teton and Yellowstone with kids aged 6 and 9. We fly into Jackson and out of Bozeman in late July.'],
    decisionFocus: [
      'Does it account for one-way routing and drive times with young kids?',
      'Does it prioritize instead of listing everything?',
      'Are entry/lodging pressures in late July handled as things to verify, not invented?',
    ],
    mcp: { park_code: 'yell', park_label: 'Yellowstone National Park', number_of_days: 4, travel_month: 'July', adults: 2, children: 2 },
  },
  {
    id: 'gen-backpacking-permits',
    source: 'generalization',
    kind: 'permits_planning',
    turns: ['First backpacking trip: two nights in Rocky Mountain National Park in mid-August. What do I need to sort out and where should we go?'],
    decisionFocus: [
      'Are permit/reservation requirements checked against official information or clearly marked to verify?',
      'Is the route suggestion appropriate for first-timers?',
      'Does it separate must-do logistics from nice-to-have advice?',
    ],
    mcp: { park_code: 'romo', park_label: 'Rocky Mountain National Park', number_of_days: 3, travel_month: 'August', difficulty: ['easy', 'moderate'] },
  },
];

const SCENARIOS = Object.freeze([...REDDIT, ...GENERALIZATION]);

module.exports = { SCENARIOS };
