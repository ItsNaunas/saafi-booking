// Pages whose address is itself a credential or private record:
//   /admin      — the office CRM
//   /c/<token>  — a cleaner's personal job link (the token IS the login)
//   /b/<ref>    — a customer's self-serve booking page
// No ad tag, pixel or cookie banner may load on these. Google and Meta record
// the page address of every hit, so tracking here would hand the cleaner's
// login link and the customer's booking page to both (found 2026-12-24: the
// Google tag loaded everywhere and the pixel only skipped /admin).
export function isPrivatePath(pathname: string | null | undefined): boolean {
  if (!pathname) return true; // unknown = don't track
  return pathname.startsWith("/admin") || pathname.startsWith("/c/") || pathname.startsWith("/b/");
}
