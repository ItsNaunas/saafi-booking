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
