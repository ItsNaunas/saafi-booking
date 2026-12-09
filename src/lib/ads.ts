/**
 * Google Ads conversion tracking.
 *
 * The Google tag itself loads on every page from the root layout. The
 * "Booking form submitted" conversion is fired from the quote form only once
 * /api/bookings has actually saved the booking — never on a price alone.
 *
 * The conversion label (the part after the slash in send_to) comes from
 * Google Ads account 735-865-5817 → Goals → Conversions →
 * "Booking form submitted" → Tag setup.
 */
export const GOOGLE_ADS_ID = "AW-18607395207";

/**
 * Cookie consent (UK PECR + Google Consent Mode v2). Ad cookies default to
 * denied until the visitor accepts in the banner; the choice is kept in
 * localStorage under this key as "granted" or "denied". The root layout's
 * inline tag script reads it before the tag configures, so a returning
 * visitor who accepted is counted from their first page view.
 */
export const CONSENT_KEY = "saafi-cookie-consent";
/** Fired on window to reopen the banner (the footer's "Cookie settings"). */
export const CONSENT_OPEN_EVENT = "saafi:cookie-settings";

export type ConsentChoice = "granted" | "denied";

export function readConsent(): ConsentChoice | null {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === "granted" || v === "denied" ? v : null;
  } catch {
    return null;
  }
}

export function saveConsent(choice: ConsentChoice) {
  try {
    localStorage.setItem(CONSENT_KEY, choice);
  } catch {}
  const gtag = (window as unknown as { gtag?: Gtag }).gtag;
  if (typeof gtag === "function") {
    gtag("consent", "update", {
      ad_storage: choice,
      ad_user_data: choice,
      ad_personalization: choice,
      analytics_storage: choice,
    });
  }
  // Meta: a "yes" loads the pixel (MetaPixel listens for this and sends the
  // PageView); a "no" after an earlier "yes" revokes it for the rest of the visit.
  if (choice === "denied") metaFbq()?.("consent", "revoke");
  window.dispatchEvent(new Event(CONSENT_CHANGED_EVENT));
}

/** Fired on window whenever the visitor answers the banner. */
export const CONSENT_CHANGED_EVENT = "saafi:cookie-consent-changed";

/* ---------- Meta (Facebook / Instagram) pixel ---------- */

/**
 * Meta pixel, dataset "Saafi Website". Unlike the Google tag there is no
 * cookieless mode, so the script is not even downloaded until the visitor
 * accepts in the banner. The domain-verification meta tag is separate (in the
 * root layout's metadata) and loads for everyone, as it sets nothing.
 */
export const META_PIXEL_ID = "1492228599533703";
export const META_DOMAIN_VERIFICATION = "upz3bddm0rwuxo0j3sfint8v74xt5j";

type Fbq = ((...args: unknown[]) => void) & { callMethod?: unknown; queue?: unknown[] };

function metaFbq(): Fbq | null {
  if (typeof window === "undefined") return null;
  const f = (window as unknown as { fbq?: Fbq }).fbq;
  return typeof f === "function" ? f : null;
}

/**
 * Meta's standard base code, run only once consent is granted. Idempotent: a
 * second call (another accept, a client-side navigation) does nothing.
 */
export function loadMetaPixel(): boolean {
  if (typeof window === "undefined" || readConsent() !== "granted") return false;
  const existing = metaFbq();
  if (existing) {
    // Accepted again after a revoke earlier in the same visit.
    existing("consent", "grant");
    return true;
  }
  /* eslint-disable */
  // prettier-ignore
  (function(f: any,b: any,e: any,v: any,n?: any,t?: any,s?: any){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
  n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
  n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
  t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)})(window,
  document,'script','https://connect.facebook.net/en_US/fbevents.js');
  /* eslint-enable */
  // No automatic events: left on, Meta logs every button click (with page
  // form details), including the click on "No thanks" in the cookie banner.
  // We send only the events we chose: PageView, ViewContent,
  // InitiateCheckout and Lead.
  metaFbq()?.("set", "autoConfig", false, META_PIXEL_ID);
  metaFbq()?.("init", META_PIXEL_ID);
  return true;
}

/** Sends a Meta event only if the visitor accepted and the pixel is loaded. */
export function trackMeta(
  event: "PageView" | "ViewContent" | "InitiateCheckout" | "Lead",
  params?: Record<string, unknown>,
  opts?: { eventID: string }
) {
  if (readConsent() !== "granted") return;
  const fbq = metaFbq();
  if (!fbq) return;
  if (opts) fbq("track", event, params ?? {}, opts);
  else if (params) fbq("track", event, params);
  else fbq("track", event);
}

const CONVERSION_LABEL = "nZU0CJf2gsQdEIej2ahF";

type Gtag = (...args: unknown[]) => void;

export function trackBookingConversion(opts: {
  reference: string;
  value: number | null;
}) {
  if (typeof window === "undefined") return;
  const gtag = (window as unknown as { gtag?: Gtag }).gtag;
  if (typeof gtag !== "function") return;
  gtag("event", "conversion", {
    send_to: `${GOOGLE_ADS_ID}/${CONVERSION_LABEL}`,
    ...(opts.value != null && { value: opts.value, currency: "GBP" }),
    // Google de-duplicates on this, so a refresh or double-submit with the
    // same booking reference is only counted once.
    transaction_id: opts.reference,
  });
}

/**
 * Meta "Lead": the same moment as the Google conversion, a booking actually
 * saved. eventID is the booking reference, so a later Conversions API event
 * sent with the same reference is de-duplicated, not double counted.
 */
export function trackMetaLead(opts: { reference: string; value: number | null }) {
  trackMeta(
    "Lead",
    opts.value != null ? { value: opts.value, currency: "GBP" } : {},
    { eventID: opts.reference }
  );
}
