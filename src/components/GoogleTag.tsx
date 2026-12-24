"use client";

// Google tag (Google Ads), on public pages only — never on the private pages
// in lib/privatePaths, whose addresses are credentials. Consent Mode v2: ad
// cookies are denied until the visitor accepts in the banner; a stored "yes"
// is applied before config, so it counts from the first page view. While
// denied, Google gets cookieless pings only.

import Script from "next/script";
import { usePathname } from "next/navigation";
import { CONSENT_KEY, GOOGLE_ADS_ID } from "@/lib/ads";
import { isPrivatePath } from "@/lib/privatePaths";

export default function GoogleTag() {
  const pathname = usePathname();
  if (isPrivatePath(pathname)) return null;
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${GOOGLE_ADS_ID}`} strategy="afterInteractive" />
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
    </>
  );
}
