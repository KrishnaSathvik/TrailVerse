export const VOYAGEMICHIGAN_URL =
  'https://voyagemichigan.com/interview/check-out-krishna-ms-story/';

export const VOYAGEMICHIGAN_ABOUT_BODY =
  'I shared the story behind TrailVerse — how my love for national parks and astrophotography led to building a simpler way to discover and plan outdoor trips.';

/**
 * The home page's three mentions. A quote is copied word for word from the page
 * it links to: never reword one, and never add a rating the source didn't give.
 */
export const LANDING_MENTIONS = [
  {
    name: 'Sam Singleton',
    detail: 'PCWorld',
    quote:
      'My favorite national park planning tool, TrailVerse, pulls all of that together into one clean, free hub.',
    url: 'https://www.pcworld.com/article/3141689/i-found-a-better-way-to-explore-americas-national-parks-online.html',
    linkLabel: 'Read the article',
  },
  {
    name: 'National Stem Cell Foundation',
    detail: 'Shared on LinkedIn',
    quote:
      'Check out this site which features 470+ parks and sites with real-time weather, interactive maps, community reviews, and smart trip planning.',
    url: 'https://www.linkedin.com/company/nationalstemcellfoundation/',
    linkLabel: 'See them on LinkedIn',
  },
  {
    name: 'Featured in VoyageMichigan',
    detail: 'Interview with Krishna',
    text: VOYAGEMICHIGAN_ABOUT_BODY,
    url: VOYAGEMICHIGAN_URL,
    linkLabel: 'Read the interview',
  },
];
