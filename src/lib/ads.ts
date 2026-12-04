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
