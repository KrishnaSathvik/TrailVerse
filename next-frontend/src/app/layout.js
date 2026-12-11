import "./globals.css";

import Script from "next/script";
import { Bricolage_Grotesque, Geist } from "next/font/google";
import Providers from "../components/Providers";
import GoogleMapsLoader from "../components/maps/GoogleMapsLoader";
import { indexablePageRobots } from "@/lib/seo";

/** Brand fonts — exposed as CSS variables consumed by --font-sans / --font-display in globals.css. */
const geist = Geist({ subsets: ["latin"], display: "swap", variable: "--font-geist" });
const bricolage = Bricolage_Grotesque({ subsets: ["latin"], display: "swap", variable: "--font-bricolage" });

const JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'TrailVerse',
  url: 'https://www.nationalparksexplorerusa.com',
  description:
    "Explore 470+ U.S. parks, monuments, and historic sites with live weather, alerts, maps, park comparison, events, and Trailie outdoor trip planning. Free to explore — no account needed.",
  // No SearchAction: Google retired the sitelinks search box, and its target
  // (/explore?q=) is a noindexed query variant.
};

/** JSON-LD safe for inline HTML (no closing-tag injection). */
const JSON_LD_HTML = JSON.stringify(JSON_LD).replace(/</g, '\\u003c');

/** System-aware chrome colors — root layout stays cacheable (no request cookies). */
export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0A0E0F" },
    { media: "(prefers-color-scheme: light)", color: "#FEFCF9" },
  ],
};

export const metadata = {
  title: "TrailVerse — Explore 470+ U.S. Parks, Monuments & Historic Sites",
  applicationName: "TrailVerse",
  description: "Explore 470+ U.S. parks, monuments, and historic sites with live weather, alerts, maps, park comparison, events, and Trailie outdoor trip planning. Free to explore — no account needed.",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/android-chrome-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/android-chrome-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
  metadataBase: new URL("https://www.nationalparksexplorerusa.com"),
  robots: indexablePageRobots,
  appleWebApp: {
    capable: true,
    title: "TrailVerse",
    statusBarStyle: "default",
  },
  openGraph: {
    title: "TrailVerse — Explore 470+ U.S. Parks, Monuments & Historic Sites",
    description: "Explore 470+ U.S. parks, monuments, and historic sites with live weather, alerts, maps, park comparison, events, and Trailie outdoor trip planning. Free to explore — no account needed.",
    url: "https://www.nationalparksexplorerusa.com",
    siteName: "TrailVerse",
    type: "website",
    images: [
      {
        url: "/og-image-trailverse.jpg",
        width: 1200,
        height: 630,
        alt: "TrailVerse — Explore U.S. parks and public lands",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "TrailVerse — Explore 470+ U.S. Parks, Monuments & Historic Sites",
    description: "Explore 470+ U.S. parks, monuments, and historic sites with live weather, alerts, maps, park comparison, events, and Trailie outdoor trip planning.",
    images: ["/og-image-trailverse.jpg"],
  },
};

export default function RootLayout({ children }) {
  const gaId = process.env.NEXT_PUBLIC_GA_TRACKING_ID;

  return (
    <html lang="en" className={`${geist.variable} ${bricolage.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full flex flex-col font-sans" suppressHydrationWarning>
        {/* beforeInteractive theme bootstrap — keeps root layout cacheable */}
        <Script id="theme-init" src="/theme-init.js" strategy="beforeInteractive" />
        {/* Inline so crawlers get it in the server HTML (next/script with
            afterInteractive injected it only after hydration). */}
        <script
          id="json-ld"
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON_LD_HTML }}
        />
        {gaId && (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`}
              strategy="afterInteractive"
            />
            <Script
              id="google-analytics"
              strategy="afterInteractive"
              dangerouslySetInnerHTML={{
                __html: `
                  window.dataLayer = window.dataLayer || [];
                  function gtag(){dataLayer.push(arguments);}
                  gtag('js', new Date());
                  gtag('config', '${gaId}', { send_page_view: false });
                `
              }}
            />
          </>
        )}
        <Script
          id="suppress-console"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `
              if (window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
                console.log = function () {};
                console.info = function () {};
                console.debug = function () {};
              }
            `
          }}
        />
        <GoogleMapsLoader />
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  );
}
