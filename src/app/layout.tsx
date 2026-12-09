import type { Metadata } from "next";
import localFont from "next/font/local";
import Script from "next/script";
import "./globals.css";
import { site } from "@/lib/business";
import { CONSENT_KEY, GOOGLE_ADS_ID, META_DOMAIN_VERIFICATION } from "@/lib/ads";
import CookieBanner from "@/components/CookieBanner";
import MetaPixel from "@/components/MetaPixel";

/**
 * Self-hosted so the site never depends on a third-party font host at render
 * time. Both faces are Fontshare (ITF Free Font License, commercial use OK).
 */
const generalSans = localFont({
  src: [
    { path: "./fonts/GeneralSans-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/GeneralSans-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/GeneralSans-600.woff2", weight: "600", style: "normal" },
    { path: "./fonts/GeneralSans-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-sans",
  display: "swap",
  fallback: ["ui-sans-serif", "system-ui", "Segoe UI", "Roboto", "sans-serif"],
});

const cabinetGrotesk = localFont({
  src: [
    { path: "./fonts/CabinetGrotesk-700.woff2", weight: "700", style: "normal" },
    { path: "./fonts/CabinetGrotesk-800.woff2", weight: "800", style: "normal" },
  ],
  variable: "--font-display",
  display: "swap",
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
});

export const metadata: Metadata = {
  // metadataBase is what lets the generated OG image resolve to an absolute
  // URL. Without it, shares render as a grey box — which matters more than
  // usual here, because this business shares its own link over WhatsApp.
  metadataBase: new URL(site.url),
  title: "SAAFI Cleaning Service — house cleaners in Oxfordshire",
  description:
    "Family-run home cleaning across Oxfordshire. Get an instant quote and book your home clean in minutes.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: site.name,
    locale: "en_GB",
    url: site.url,
    title: "SAAFI Cleaning Service — house cleaners in Oxford & Oxfordshire",
    description:
      "Family-run home cleaning across Oxfordshire. See your price online in under a minute — clear per-visit prices, no hidden extras, and pay securely online when you book.",
  },
  twitter: { card: "summary_large_image" },
  // Meta Business domain verification. Not tracking: sets nothing, so it
  // loads for everyone. The pixel itself waits for consent (MetaPixel).
  other: { "facebook-domain-verification": META_DOMAIN_VERIFICATION },
  // Search Console ownership, verified from SAAFI's own Google account. The
  // code lives in Vercel env so it can be set without a commit; unset, no tag.
  ...(process.env.GOOGLE_SITE_VERIFICATION && {
    verification: { google: process.env.GOOGLE_SITE_VERIFICATION },
  }),
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${generalSans.variable} ${cabinetGrotesk.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        {children}
        <CookieBanner />
        <MetaPixel />
        {/* Google tag (Google Ads) — on every page so ad clicks are attributed
            when a booking converts later on /quote. Consent Mode v2: ad
            cookies are denied until the visitor accepts in the banner; a
            stored "yes" is applied here, before config, so it counts from the
            first page view. While denied, Google gets cookieless pings only. */}
        <Script
          src={`https://www.googletagmanager.com/gtag/js?id=${GOOGLE_ADS_ID}`}
          strategy="afterInteractive"
        />
        <Script id="google-tag" strategy="afterInteractive">
          {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('consent', 'default', {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  analytics_storage: 'denied'
});
try {
  if (localStorage.getItem('${CONSENT_KEY}') === 'granted') {
    gtag('consent', 'update', {
      ad_storage: 'granted',
      ad_user_data: 'granted',
      ad_personalization: 'granted',
      analytics_storage: 'granted'
    });
  }
} catch (e) {}
gtag('set', 'ads_data_redaction', true);
gtag('set', 'url_passthrough', true);
gtag('js', new Date());
gtag('config', '${GOOGLE_ADS_ID}');`}
        </Script>
      </body>
    </html>
  );
}
