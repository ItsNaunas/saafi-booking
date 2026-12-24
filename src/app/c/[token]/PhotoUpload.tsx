"use client";

// Before/after photo upload for the cleaner's phone.
//
// Each photo is shrunk on the phone (lib/shrinkPhoto) and sent on its own: a
// raw 2–6 MB camera file is over the 1 MB server-action limit, which is why no
// photo had ever saved before 2026-12-24. Every failure is shown on screen.

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { cleanerUploadPhotos } from "./actions";
import { shrinkPhoto } from "@/lib/shrinkPhoto";

type Status =
  | { kind: "idle" }
  | { kind: "working"; done: number; total: number }
  | { kind: "result"; saved: number; failed: number; message?: string };

export type SavedPhoto = { id: string; url: string | null };

/**
 * Fired on every successful save, so other parts of the page (the Finish
 * buttons, the step uploader behind a prompt) update at once instead of
 * waiting for the server refresh. Without it, a Finish tapped in the second
 * before the refresh landed re-opened "attach after pictures".
 */
export const PHOTO_SAVED_EVENT = "saafi:photo-saved";
export type PhotoSavedDetail = { bookingId: string; phase: "before" | "after"; count: number };

export default function PhotoUpload({
  token,
  bookingId,
  phase,
  saved,
  thumbs = [],
  required = false,
  onSaved,
}: {
  token: string;
  bookingId: string;
  phase: "before" | "after";
  saved: number;
  thumbs?: SavedPhoto[];
  required?: boolean;
  /** Called after at least one photo saved (the photo gates close on it). */
  onSaved?: () => void;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  // Saved as far as this phone knows, ahead of the server refresh. Max with the
  // server's count so the two never double up.
  const [known, setKnown] = useState(0);
  const count = Math.max(saved, known);

  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<PhotoSavedDetail>).detail;
      if (d.bookingId === bookingId && d.phase === phase) setKnown((k) => Math.max(k, d.count));
    };
    window.addEventListener(PHOTO_SAVED_EVENT, on);
    return () => window.removeEventListener(PHOTO_SAVED_EVENT, on);
  }, [bookingId, phase]);

  async function upload(files: File[]) {
    if (files.length === 0) return;
    let ok = 0;
    let failed = 0;
    let message: string | undefined;
    setStatus({ kind: "working", done: 0, total: files.length });

    // One at a time: keeps each request small, and one bad photo can't sink the rest.
    for (const [i, file] of files.entries()) {
      try {
        const blob = await shrinkPhoto(file);
        const fd = new FormData();
        fd.set("token", token);
        fd.set("booking_id", bookingId);
        fd.set("phase", phase);
        fd.append("photos", blob, `${phase}-${i}.jpg`);
        const res = await cleanerUploadPhotos(fd);
        if (res.saved > 0) ok += 1;
        else {
          failed += 1;
          message = res.error;
        }
      } catch {
        failed += 1;
        message = "We couldn't read that photo. Try taking it again.";
      }
      setStatus({ kind: "working", done: i + 1, total: files.length });
    }

    setStatus({ kind: "result", saved: ok, failed, message });
    if (input.current) input.current.value = "";
    if (ok > 0) {
      const detail: PhotoSavedDetail = { bookingId, phase, count: count + ok };
      window.dispatchEvent(new CustomEvent(PHOTO_SAVED_EVENT, { detail }));
      onSaved?.();
    }
    router.refresh();
  }

  const working = status.kind === "working";
  const word = phase === "before" ? "before" : "after";
  const has = count > 0;

  return (
    <div>
      <label
        className={`flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-3 text-base font-semibold transition ${
          working
            ? "bg-slate-200 text-slate-600"
            : has
              ? "border-2 border-brand-600 bg-white text-brand-700 hover:bg-brand-50"
              : "bg-brand-600 text-white hover:bg-brand-700"
        }`}
      >
        <span aria-hidden>📷</span>
        {working
          ? `Uploading ${Math.min(status.done + 1, status.total)} of ${status.total}…`
          : has
            ? `Add more ${word} photos`
            : `Take ${word} photos`}
        <input
          ref={input}
          type="file"
          accept="image/*"
          capture="environment"
          multiple
          disabled={working}
          onChange={(e) => upload(Array.from(e.currentTarget.files ?? []))}
          className="sr-only"
        />
      </label>

      <p className="mt-2 text-center text-sm" aria-live="polite">
        {status.kind === "result" && status.failed > 0 ? (
          <span className="font-semibold text-red-700">
            {status.failed} didn&apos;t save{status.saved ? ` (${status.saved} did)` : ""}.{" "}
            {status.message ?? "Check your signal and try again."}
          </span>
        ) : has ? (
          <span className="font-semibold text-brand-700">
            ✓ {count} {word} photo{count === 1 ? "" : "s"} saved
          </span>
        ) : (
          <span className="text-slate-600">
            {required ? `At least 1 ${word} photo needed` : `No ${word} photos yet`}
          </span>
        )}
      </p>

      {thumbs.length > 0 && (
        <div className="mt-2 grid grid-cols-4 gap-1.5">
          {thumbs.map((t) =>
            t.url ? (
              // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs, not optimisable
              <img key={t.id} src={t.url} alt={`${word} photo`} className="aspect-square w-full object-cover ring-1 ring-slate-200" />
            ) : (
              <div key={t.id} className="aspect-square w-full bg-slate-100 ring-1 ring-slate-200" />
            )
          )}
        </div>
      )}
    </div>
  );
}
