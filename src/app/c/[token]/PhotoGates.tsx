"use client";

// The two required-photo prompts (Dulla, 21 Dec 2026):
//  - BeforePhotosGate: straight after Start, a full-screen prompt that can't be
//    closed until a before photo has saved.
//  - FinishButton: while no after photo exists, Finish opens "Please attach
//    after pictures before finishing" instead of finishing.
// The server enforces the same rule (cleanerFinishJob), so these are the
// friendly version, not the only one.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import PhotoUpload, {
  PHOTO_SAVED_EVENT,
  type PhotoSavedDetail,
} from "./PhotoUpload";

/** True once this phone has saved a photo of `phase` for the job. */
function useSavedHere(bookingId: string, phase: "before" | "after") {
  const [savedHere, setSavedHere] = useState(false);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<PhotoSavedDetail>).detail;
      if (d.bookingId === bookingId && d.phase === phase) setSavedHere(true);
    };
    window.addEventListener(PHOTO_SAVED_EVENT, on);
    return () => window.removeEventListener(PHOTO_SAVED_EVENT, on);
  }, [bookingId, phase]);
  return savedHere;
}

export function BeforePhotosGate({
  token,
  bookingId,
}: {
  token: string;
  bookingId: string;
}) {
  // Closes the moment a before photo saves, not when the refresh lands.
  const savedHere = useSavedHere(bookingId, "before");
  if (savedHere) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="before-gate-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/70 p-4 sm:items-center"
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <p className="text-4xl" aria-hidden>
          📷
        </p>
        <h2
          id="before-gate-title"
          className="mt-2 text-xl font-bold text-slate-900"
        >
          Take your before photos
        </h2>
        <p className="mt-2 text-base text-slate-700">
          Before you start cleaning, take a photo of each room you&apos;re
          cleaning, as you found it.
        </p>
        <div className="mt-5">
          <PhotoUpload
            token={token}
            bookingId={bookingId}
            phase="before"
            saved={0}
            required
          />
        </div>
        <p className="mt-4 text-sm text-slate-600">
          Can&apos;t take photos at this job? Ring the office. They can switch
          photos off for it.
        </p>
      </div>
    </div>
  );
}

export function FinishButton({
  formId,
  token,
  bookingId,
  afterMissing,
  className,
  children,
}: {
  formId: string;
  token: string;
  bookingId: string;
  afterMissing: boolean;
  className: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const savedHere = useSavedHere(bookingId, "after");

  if (!afterMissing || savedHere) {
    return (
      <button type="submit" form={formId} className={className}>
        {children}
      </button>
    );
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {children}
      </button>
      {/* Portalled to <body>: the pinned bottom bar uses backdrop-blur, which
          traps fixed-position children inside it — the prompt rendered in the
          bar's box with the page behind it undimmed. */}
      {open &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="after-gate-title"
            className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/70 p-4 sm:items-center"
          >
            <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
              <h2
                id="after-gate-title"
                className="text-xl font-bold text-slate-900"
              >
                Please attach after pictures before finishing
              </h2>
              <p className="mt-2 text-base text-slate-700">
                Take a photo of each room you cleaned. Then tap Finish job
                again.
              </p>
              <div className="mt-5">
                <PhotoUpload
                  token={token}
                  bookingId={bookingId}
                  phase="after"
                  saved={0}
                  required
                  onSaved={() => setOpen(false)}
                />
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="mt-4 w-full py-3 text-sm font-semibold text-slate-600 hover:text-slate-900"
              >
                Not yet, back to the job
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
