import path from 'path';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { withSerwist } from '@serwist/turbopack';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Auto-generate redirects from park-slugs.json for ALL 470+ NPS sites
const parkSlugsData = JSON.parse(
  readFileSync(new URL('./src/data/park-slugs.json', import.meta.url), 'utf-8')
);

function nameToSlug(fullName) {
  return fullName
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim();
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  turbopack: {
    root: path.join(__dirname, '..'),
  },
  async redirects() {
    // Short-code → slug redirects for ALL parks (e.g. /parks/yell → /parks/yellowstone-national-park)
    const parkRedirects = parkSlugsData
      .filter(p => p.parkCode && p.fullName)
      .map(p => ({
        source: `/parks/${p.parkCode}`,
        destination: `/parks/${nameToSlug(p.fullName)}`,
        permanent: true,
      }));

    // "&" → "and" in slugs; Google often indexes the variant with "and" dropped
    // (e.g. denali-national-park-preserve → denali-national-park-and-preserve)
    const parkSlugAndRedirects = parkSlugsData
      .filter(p => p.fullName)
      .map(p => {
        const correctSlug = nameToSlug(p.fullName);
        const badSlug = correctSlug.replace(/-and-/g, '-').replace(/-and$/g, '');
        if (badSlug === correctSlug) return null;
        return {
          source: `/parks/${badSlug}`,
          destination: `/parks/${correctSlug}`,
          permanent: true,
        };
      })
      .filter(Boolean);

    return [
      ...parkRedirects,
      ...parkSlugAndRedirects,

      // Legacy route redirects (old Vite-era routes that Google indexed)
      { source: '/park/:slug', destination: '/parks/:slug', permanent: true },
      { source: '/plan', destination: '/plan-ai', permanent: true },
      { source: '/trip-planner', destination: '/plan-ai', permanent: true },
      { source: '/search', destination: '/explore', permanent: true },
      { source: '/parks', destination: '/explore', permanent: true },
      { source: '/activity', destination: '/explore', permanent: true },
      { source: '/testimonials', destination: '/', permanent: true },
      { source: '/blog/', destination: '/blog', permanent: true },

      // Legacy blog category path Google indexed (flat slug is canonical)
      {
        source: '/blog/national-parks/:slug',
        destination: '/blog/:slug',
        permanent: true,
      },

      // Discover type aliases (docs / guessed slugs → catalog slugs)
      {
        source: '/discover/type/national-park',
        destination: '/discover/type/parks',
        permanent: true,
      },
      {
        source: '/discover/type/national-monument',
        destination: '/discover/type/monuments',
        permanent: true,
      },

      // Guide slug rename (2026 metadata pack)
      {
        source: '/guides/national-park-planning-in-chatgpt',
        destination: '/guides/plan-national-parks-in-chatgpt',
        permanent: true,
      },
      {
        source: '/guides/how-to-check-if-a-national-park-is-open',
        destination: '/guides/how-to-compare-national-parks-on-trailverse',
        permanent: true,
      },

      // Crowd calendar — canonical URL without .html
      { source: '/reports/when-to-go', destination: '/reports/when-to-go.html', permanent: true },
      { source: '/reports/when-to-go/', destination: '/reports/when-to-go.html', permanent: true },
      { source: '/reports/national-parks-2025', destination: '/reports/national-parks-2025.html', permanent: true },
      { source: '/reports/national-parks-2025/', destination: '/reports/national-parks-2025.html', permanent: true },

      // Redesignated parks — park-slugs.json regenerates from the live NPS name at
      // build time, so the pre-redesignation slug would otherwise 404.
      { source: '/parks/chiricahua-national-monument', destination: '/parks/chiricahua-national-park', permanent: true },
      { source: '/parks/chiricahua', destination: '/parks/chiricahua-national-park', permanent: true },
      { source: '/parks/ocmulgee-mounds-national-historical-park', destination: '/parks/ocmulgee-mounds-national-park', permanent: true },
      { source: '/parks/ocmulgee-mounds', destination: '/parks/ocmulgee-mounds-national-park', permanent: true },
      { source: '/parks/ocmulgee', destination: '/parks/ocmulgee-mounds-national-park', permanent: true },

      // Partial park name redirects (common searches Google indexed without full slug)
      { source: '/parks/yellowstone', destination: '/parks/yellowstone-national-park', permanent: true },
      { source: '/parks/yosemite', destination: '/parks/yosemite-national-park', permanent: true },
      { source: '/parks/grand-canyon', destination: '/parks/grand-canyon-national-park', permanent: true },
      { source: '/parks/glacier', destination: '/parks/glacier-national-park', permanent: true },
      { source: '/parks/acadia', destination: '/parks/acadia-national-park', permanent: true },
      { source: '/parks/rocky-mountain', destination: '/parks/rocky-mountain-national-park', permanent: true },
      { source: '/parks/olympic', destination: '/parks/olympic-national-park', permanent: true },
      { source: '/parks/denali', destination: '/parks/denali-national-park-and-preserve', permanent: true },
      { source: '/parks/everglades', destination: '/parks/everglades-national-park', permanent: true },
      { source: '/parks/joshua-tree', destination: '/parks/joshua-tree-national-park', permanent: true },
      { source: '/parks/death-valley', destination: '/parks/death-valley-national-park', permanent: true },
      { source: '/parks/bryce-canyon', destination: '/parks/bryce-canyon-national-park', permanent: true },
      { source: '/parks/arches', destination: '/parks/arches-national-park', permanent: true },
      { source: '/parks/mount-rainier', destination: '/parks/mount-rainier-national-park', permanent: true },
      { source: '/parks/sequoia', destination: '/parks/sequoia-national-park', permanent: true },
      { source: '/parks/great-smoky-mountains', destination: '/parks/great-smoky-mountains-national-park', permanent: true },
      { source: '/parks/shenandoah', destination: '/parks/shenandoah-national-park', permanent: true },
      { source: '/parks/badlands', destination: '/parks/badlands-national-park', permanent: true },
      { source: '/parks/big-bend', destination: '/parks/big-bend-national-park', permanent: true },
      { source: '/parks/crater-lake', destination: '/parks/crater-lake-national-park', permanent: true },
      { source: '/parks/canyonlands', destination: '/parks/canyonlands-national-park', permanent: true },
      { source: '/parks/capitol-reef', destination: '/parks/capitol-reef-national-park', permanent: true },
      { source: '/parks/redwood', destination: '/parks/redwood-national-and-state-parks', permanent: true },
      { source: '/parks/mesa-verde', destination: '/parks/mesa-verde-national-park', permanent: true },
      { source: '/parks/carlsbad-caverns', destination: '/parks/carlsbad-caverns-national-park', permanent: true },
      { source: '/parks/channel-islands', destination: '/parks/channel-islands-national-park', permanent: true },
      { source: '/parks/haleakala', destination: '/parks/haleakala-national-park', permanent: true },
      { source: '/parks/hawaii-volcanoes', destination: '/parks/hawaii-volcanoes-national-park', permanent: true },
      { source: '/parks/grand-teton', destination: '/parks/grand-teton-national-park', permanent: true },
      { source: '/parks/white-sands', destination: '/parks/white-sands-national-park', permanent: true },
      { source: '/parks/pinnacles', destination: '/parks/pinnacles-national-park', permanent: true },
      { source: '/parks/hot-springs', destination: '/parks/hot-springs-national-park', permanent: true },
      { source: '/parks/mammoth-cave', destination: '/parks/mammoth-cave-national-park', permanent: true },
      { source: '/parks/wind-cave', destination: '/parks/wind-cave-national-park', permanent: true },
      { source: '/parks/saguaro', destination: '/parks/saguaro-national-park', permanent: true },
      { source: '/parks/congaree', destination: '/parks/congaree-national-park', permanent: true },
      { source: '/parks/indiana-dunes', destination: '/parks/indiana-dunes-national-park', permanent: true },
      { source: '/parks/petrified-forest', destination: '/parks/petrified-forest-national-park', permanent: true },
      { source: '/parks/lassen-volcanic', destination: '/parks/lassen-volcanic-national-park', permanent: true },
    ];
  },
  async headers() {
    const noindex = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }];
    return [
      // Only content-addressed brand assets may receive immutable caching.
      {
        source: '/brand/trailverse-logo-:size(40|80|120).:hash([a-f0-9]{12}).webp',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      // Shared and guest Trailie chats: noindex in the initial response
      // headers, independent of streamed page metadata (see app/robots.ts).
      { source: '/plan-ai/shared/:path*', headers: noindex },
      { source: '/plan-ai/guest/:path*', headers: noindex },
      { source: '/_next/static/:path*', headers: noindex },
      { source: '/_next/image/:path*', headers: noindex },
      { source: '/favicon.ico', headers: noindex },
      { source: '/manifest.json', headers: noindex },
      { source: '/favicon-16x16.png', headers: noindex },
      { source: '/favicon-32x32.png', headers: noindex },
      { source: '/apple-touch-icon.png', headers: noindex },
      { source: '/android-chrome-192x192.png', headers: noindex },
      { source: '/android-chrome-512x512.png', headers: noindex },
    ];
  },
  async rewrites() {
    // Stage 14.8A live retest — an acceptance run must not be able to reach the
    // ordinary backend through a SERVER-SIDE rewrite. That hop never appears in
    // the browser, so a network policy watching the page cannot see it: the
    // request would look same-origin while actually landing on :5001. When the
    // acceptance origin is set, every /api and /uploads path is pinned to it.
    const backendOrigin = process.env.NEXT_ACCEPTANCE_BACKEND_ORIGIN
      || (process.env.NODE_ENV === 'production'
        ? 'https://trailverse.onrender.com'
        : 'http://localhost:5001');

    return [
      {
        source: '/api/:path*',
        destination: `${backendOrigin}/api/:path*`,
      },
      {
        source: '/uploads/:path*',
        destination: `${backendOrigin}/uploads/:path*`,
      },
    ];
  },
  images: {
    // 31 days. The default is 4 hours, after which Vercel converts and bills the
    // same photo again. A photo replaced at the same URL can look old until then;
    // our uploads get a new name each time and public/ files are keyed by content.
    minimumCacheTTL: 2678400,
    remotePatterns: [
      {
        protocol: 'http',
        hostname: 'localhost',
        port: '5001',
      },
      {
        protocol: 'https',
        hostname: 'trailverse.onrender.com',
      },
      {
        protocol: 'https',
        hostname: '*.nps.gov',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'api.dicebear.com',
      },
    ],
  },
};

export default withSerwist(nextConfig);
