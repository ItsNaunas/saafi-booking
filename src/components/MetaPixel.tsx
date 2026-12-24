"use client";

// Meta pixel, loaded only after the visitor accepts cookies (see lib/ads.ts).
// Sends PageView on every page, client-side navigations included, plus
// ViewContent on the service pages. Nothing on the private pages (lib/privatePaths).

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { CONSENT_CHANGED_EVENT, loadMetaPixel, trackMeta } from "@/lib/ads";
import { isPrivatePath } from "@/lib/privatePaths";

/** Service pages → the content_name Meta sees for ViewContent. */
const SERVICE_PAGES: Record<string, string> = {
  "/regular-cleaning": "Regular cleaning",
  "/one-off-cleaning": "One-off cleaning",
  "/deep-cleaning": "Deep cleaning",
  "/end-of-tenancy-cleaning": "End of tenancy cleaning",
  "/airbnb-cleaning": "Airbnb cleaning",
};

function track(pathname: string | null) {
  if (!pathname || isPrivatePath(pathname)) return;
  if (!loadMetaPixel()) return;
  trackMeta("PageView");
  const service = SERVICE_PAGES[pathname.replace(/\/$/, "")];
  if (service) trackMeta("ViewContent", { content_name: service });
}

export default function MetaPixel() {
  const pathname = usePathname();

  // Every page view, as long as consent was already given.
  useEffect(() => {
    track(pathname);
  }, [pathname]);

  // Accepting in the banner counts the page they are on right then.
  useEffect(() => {
    const onChange = () => track(window.location.pathname);
    window.addEventListener(CONSENT_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(CONSENT_CHANGED_EVENT, onChange);
  }, []);

  return null;
}
