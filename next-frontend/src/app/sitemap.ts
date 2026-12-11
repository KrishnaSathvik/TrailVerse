import type { MetadataRoute } from 'next';
import { getAllParkSlugs } from '@/lib/parkApi';
import { getApiBaseUrl } from '@/lib/apiBase';
import { GUIDES } from '@/data/guides';
import { INTENT_LANDINGS } from '@/data/intentLandings';
import { COMPARE_LANDINGS } from '@/data/compareLandings';

import { PUBLIC_ITINERARIES } from '@/data/publicItineraries';
import { blogCategoryLastModified, blogSitemapEntries, latestBlogDateModified } from '@/lib/blogDates';
import { BLOG_CATEGORY_SLUGS, normalizeBlogCategory } from '@/lib/blogCategories';

const BASE_URL = 'https://www.nationalparksexplorerusa.com';
// Same server-side resolution as every other server fetch (API_URL first; a
// relative NEXT_PUBLIC_API_URL such as /api only works in the browser).
const API_URL = getApiBaseUrl();

/** Editorial date from page data, or nothing when it is missing or unparseable. */
function editorialDate(value?: string | null): { lastModified?: Date } {
  if (!value) return {};
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? {} : { lastModified: date };
}

function newestDate(values: Array<string | undefined>): string | undefined {
  return values.filter(Boolean).sort().at(-1);
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // lastModified is set only from a genuine editorial date (blog posts, guides,
  // intent landings). Every other URL omits it: hand-typed placeholder dates and
  // request-time `new Date()` both send Google false freshness signals.
  // /blog gets the newest blog post date once posts are fetched below; /guides
  // gets the newest guide date.
  const blogHubRoute: MetadataRoute.Sitemap[number] = {
    url: `${BASE_URL}/blog`,
    changeFrequency: 'weekly',
    priority: 0.8,
  };
  const staticRoutes: MetadataRoute.Sitemap = [
    // Daily-changing content
    { url: BASE_URL, changeFrequency: 'daily', priority: 1.0 },
    { url: `${BASE_URL}/events`, changeFrequency: 'daily', priority: 0.8 },
    // Weekly-changing content
    { url: `${BASE_URL}/explore`, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${BASE_URL}/where-next`, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${BASE_URL}/discover`, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${BASE_URL}/discover/activities`, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${BASE_URL}/discover/topics`, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${BASE_URL}/discover/types`, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${BASE_URL}/discover/states`, changeFrequency: 'weekly', priority: 0.85 },
    blogHubRoute,
    { url: `${BASE_URL}/plan-ai`, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${BASE_URL}/trailie-demo`, changeFrequency: 'weekly', priority: 0.75 },
    { url: `${BASE_URL}/testimonials`, changeFrequency: 'weekly', priority: 0.5 },
    // Monthly/rarely-changing content
    { url: `${BASE_URL}/map`, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE_URL}/compare`, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE_URL}/about`, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE_URL}/features`, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE_URL}/mcp`, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE_URL}/chatgpt`, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE_URL}/magazine`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${BASE_URL}/faq`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${BASE_URL}/guides`, ...editorialDate(newestDate(GUIDES.map((guide) => guide.updatedAt))), changeFrequency: 'monthly', priority: 0.75 },
    { url: `${BASE_URL}/itineraries`, changeFrequency: 'weekly', priority: 0.8 },
    {
      url: `${BASE_URL}/reports/when-to-go.html`,
      changeFrequency: 'monthly',
      priority: 0.75,
    },
    { url: `${BASE_URL}/privacy`, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${BASE_URL}/terms`, changeFrequency: 'yearly', priority: 0.3 },
  ];

  // Park routes — content doesn't change at the URL level daily
  let parkRoutes: MetadataRoute.Sitemap = [];
  try {
    const parkSlugs = await getAllParkSlugs();
    // No per-park modification record exists (pages mix NPS data, alerts and
    // weather), so lastModified is omitted rather than invented.
    parkRoutes = parkSlugs.map(({ slug }: { slug: string }) => ({
      url: `${BASE_URL}/parks/${slug}`,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    }));
  } catch (e) {
    console.error('Sitemap: Failed to fetch park slugs', e);
  }

  // Blog routes — editorial date (contentUpdatedAt || publishedAt), never updatedAt
  let blogRoutes: MetadataRoute.Sitemap = [];
  let categoryDates: Map<string, Date | null> | null = null;
  try {
    const res = await fetch(`${API_URL}/blogs?status=published&limit=200`, { next: { revalidate: 3600 } });
    if (res.ok) {
      const json = await res.json();
      const posts = json.data || json.blogs || json || [];
      blogRoutes = blogSitemapEntries(posts, BASE_URL);
      const latest = latestBlogDateModified(posts.filter((post: { seoNoindex?: boolean }) => !post?.seoNoindex));
      if (latest) blogHubRoute.lastModified = latest;
      categoryDates = blogCategoryLastModified(posts, normalizeBlogCategory);
    }
  } catch (e) {
    console.error('Sitemap: Failed to fetch blog posts', e);
  }

  // State aggregation pages — all US states & territories with NPS sites
  const stateRoutes: MetadataRoute.Sitemap = [
    'alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado',
    'connecticut', 'delaware', 'district-of-columbia', 'florida', 'georgia',
    'hawaii', 'idaho', 'illinois', 'indiana', 'iowa', 'kansas', 'kentucky',
    'louisiana', 'maine', 'maryland', 'massachusetts', 'michigan', 'minnesota',
    'mississippi', 'missouri', 'montana', 'nebraska', 'nevada', 'new-hampshire',
    'new-jersey', 'new-mexico', 'new-york', 'north-carolina', 'north-dakota',
    'ohio', 'oklahoma', 'oregon', 'pennsylvania', 'rhode-island',
    'south-carolina', 'south-dakota', 'tennessee', 'texas', 'utah', 'vermont',
    'virginia', 'washington', 'west-virginia', 'wisconsin', 'wyoming',
    'american-samoa', 'guam', 'puerto-rico', 'virgin-islands',
  ].map(stateCode => ({
    url: `${BASE_URL}/parks/state/${stateCode}`,
    changeFrequency: 'weekly' as const,
    priority: 0.7,
  }));

  // Blog category pages — only categories with at least one indexable post
  // (an empty category page is thin), dated by their newest post. If the post
  // fetch failed, keep the long-standing six categories without dates.
  const FALLBACK_CATEGORIES = [
    'trip-planning', 'park-guides', 'gear-packing',
    'seasonal', 'astrophotography', 'budget-travel',
  ];
  const categoryRoutes: MetadataRoute.Sitemap = (categoryDates
    ? BLOG_CATEGORY_SLUGS.filter((cat) => categoryDates!.has(cat))
    : FALLBACK_CATEGORIES
  ).map((cat) => {
    const lastModified = categoryDates?.get(cat) ?? null;
    return {
      url: `${BASE_URL}/blog/category/${cat}`,
      ...(lastModified ? { lastModified } : {}),
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    };
  });

  const guideRoutes: MetadataRoute.Sitemap = GUIDES.map((guide) => ({
    url: `${BASE_URL}/guides/${guide.slug}`,
    ...editorialDate(guide.updatedAt),
    changeFrequency: 'monthly' as const,
    priority: 0.75,
  }));

  const intentRoutes: MetadataRoute.Sitemap = INTENT_LANDINGS.map((landing) => ({
    url: `${BASE_URL}${landing.path}`,
    // IntentLanding typedef in data/intentLandings.js loses updatedAt to a nested @typedef.
    ...editorialDate((landing as { updatedAt?: string }).updatedAt),
    changeFrequency: 'weekly' as const,
    priority: 0.8,
  }));

  const compareRoutes: MetadataRoute.Sitemap = COMPARE_LANDINGS.map((landing) => ({
    url: `${BASE_URL}/compare/${landing.slug}`,
    changeFrequency: 'monthly' as const,
    priority: 0.75,
  }));

  const sampleRoutes: MetadataRoute.Sitemap = PUBLIC_ITINERARIES.map(sample => ({
    url: `${BASE_URL}/itineraries/${sample.slug}`, changeFrequency: 'yearly' as const, priority: 0.75,
  }));

  return [...sampleRoutes, ...staticRoutes, ...compareRoutes, ...parkRoutes, ...stateRoutes, ...blogRoutes, ...categoryRoutes, ...guideRoutes, ...intentRoutes];
}
