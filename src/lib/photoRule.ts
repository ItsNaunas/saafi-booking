// Before/after photos are required on every job (Dulla, 21 Dec 2026), unless
// the office ticks "Photos not needed" on that booking. Jobs already under way
// when the rule shipped are left alone, so nobody gets stuck mid-clean.
import type { BookingRow } from "./supabaseAdmin";

export const PHOTO_RULE_FROM = "2026-12-24T00:00:00Z";

export function photosRequired(b: Pick<BookingRow, "started_at" | "photos_not_needed">): boolean {
  if (b.photos_not_needed) return false;
  return !b.started_at || b.started_at >= PHOTO_RULE_FROM;
}

/** What the cleaner still owes before Finish, or null when nothing is missing. */
export function missingPhotos(
  b: Pick<BookingRow, "started_at" | "photos_not_needed">,
  counts: { before: number; after: number }
): "before" | "after" | null {
  if (!photosRequired(b)) return null;
  if (counts.before === 0) return "before";
  if (counts.after === 0) return "after";
  return null;
}
