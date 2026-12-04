"use client";

import { CONSENT_OPEN_EVENT } from "@/lib/ads";

/** Footer link that reopens the cookie banner, so a choice can be changed. */
export default function CookieSettingsButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(CONSENT_OPEN_EVENT))}
      className={className}
    >
      Cookie settings
    </button>
  );
}
