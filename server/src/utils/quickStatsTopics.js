/**
 * What the daily Home writer is asked to cover under "At a glance".
 * Elevation and crowds are only asked for, and only allowed, when the park record carries them.
 */
const OPTIONAL_TOPICS = [
  {
    field: 'elevation',
    subject: 'elevation',
    fact: 'Elevation',
    ask: "**Elevation Impact**: How the park's elevation affects the experience today",
  },
  {
    field: 'crowdLevel',
    subject: 'crowds',
    fact: 'Usual crowds this month (from past visitor numbers, not live)',
    ask: '**Crowd Analysis**: What the usual crowds this month mean for your visit and timing',
  },
];

const ALWAYS = [
  '**Optimal Timing**: Why the recommended time is best based on current conditions',
  "**Park Scale**: How the park's size affects planning and what you can realistically see",
];

const known = (park, { field }) => Boolean(park?.[field]);

function quickStatsTopics(park) {
  const topics = [...OPTIONAL_TOPICS.filter((topic) => known(park, topic)).map((topic) => topic.ask), ...ALWAYS];
  return { count: topics.length, list: topics.map((topic, index) => `${index + 1}. ${topic}`).join('\n    ') };
}

/** Lines for the prompt's park data, empty when nothing is known. */
function knownParkFacts(park) {
  return OPTIONAL_TOPICS.filter((topic) => known(park, topic))
    .map((topic) => `\n    - ${topic.fact}: ${park[topic.field]}`)
    .join('');
}

/** Tells the writer what it was given no data about, so it doesn't guess. Empty when all is known. */
function missingDataRule(park) {
  const missing = OPTIONAL_TOPICS.filter((topic) => !known(park, topic)).map((topic) => topic.subject);
  return missing.length ? `\n    Do not mention ${missing.join(' or ')}: no data was provided.` : '';
}

module.exports = { quickStatsTopics, knownParkFacts, missingDataRule };
