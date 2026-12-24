"use client";

// Cookie consent for the Google Ads tag (UK PECR). Ad cookies stay off until
// the visitor says yes; either answer is remembered, and the footer's "Cookie
// settings" reopens this to change it. Styled like the rest of the public site:
// a square white card on a slate ring, rounded-full buttons in brand blue.
//
// Bottom-left card on desktop; full-width sheet on a phone, sitting above the
// mobile StickyQuoteBar (z-40) until it is answered.

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { isPrivatePath } from "@/lib/privatePaths";
import { CONSENT_CHANGED_EVENT, CONSENT_OPEN_EVENT, readConsent, saveConsent, type ConsentChoice } from "@/lib/ads";

// The banner's visibility lives outside React: unanswered in localStorage, or
// reopened from the footer. useSyncExternalStore reads it after hydration, so
// the server HTML never flashes the banner at people who already chose.
const CHANGED = CONSENT_CHANGED_EVENT;
let reopened = false;

function subscribe(onChange: () => void) {
  const reopen = () => {
    reopened = true;
    onChange();
  };
  window.addEventListener(CONSENT_OPEN_EVENT, reopen);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener(CONSENT_OPEN_EVENT, reopen);
    window.removeEventListener(CHANGED, onChange);
  };
}
const isOpen = () => reopened || readConsent() === null;
const closedOnServer = () => false;

export default function CookieBanner() {
  const pathname = usePathname();
  const open = useSyncExternalStore(subscribe, isOpen, closedOnServer);

  // Private pages (admin, cleaner and customer links) load no tracking, so
  // there is nothing to consent to there.
  if (!open || isPrivatePath(pathname)) return null;

  function choose(choice: ConsentChoice) {
    reopened = false;
    saveConsent(choice); // announces the change itself (CONSENT_CHANGED_EVENT)
  }

  return (
    <div
      role="region"
      aria-label="Cookie choices"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-slate-200 bg-white p-5 shadow-lg sm:inset-x-auto sm:bottom-4 sm:left-4 sm:max-w-sm sm:border-0 sm:ring-1 sm:ring-slate-200"
      style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
    >
      <p className="text-sm font-semibold text-slate-900">Cookies, quickly</p>
      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
        We&apos;d like to use Google Ads cookies to see which of our adverts lead to bookings.
        Nothing else, and the site works the same either way.
      </p>
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => choose("denied")}
          className="flex-1 rounded-full border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-slate-900 hover:text-slate-900"
        >
          No thanks
        </button>
        <button
          type="button"
          onClick={() => choose("granted")}
          className="flex-1 rounded-full bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
        >
          Accept
        </button>
      </div>
    </div>
  );
}
