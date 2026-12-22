"use client";

// Before/after photo upload for the cleaner's phone.
//
// Why this is a client component: the old version posted the raw camera files
// straight to the server action. A phone photo is 2–6 MB, a Next.js server
// action accepts 1 MB by default and Vercel refuses any request over ~4.5 MB,
// so a normal photo was rejected before our code ever ran — and the cleaner
// saw nothing. Production held zero photos on 2026-12-22.
//
// Now each photo is shrunk on the phone (longest edge 1600px, JPEG) and sent
// on its own, and every failure is shown on screen.

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { cleanerUploadPhotos } from "./actions";
import { shrinkPhoto } from "@/lib/shrinkPhoto";

type Status =
  | { kind: "idle" }
  | { kind: "working"; done: number; total: number }
  | { kind: "result"; saved: number; failed: number; message?: string };

export default function PhotoUpload({
  token,
  bookingId,
  phase,
  saved,
}: {
  token: string;
  bookingId: string;
  phase: "before" | "after";
  saved: number;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  async function upload(files: File[]) {
    if (files.length === 0) return;
    let ok = 0;
    let failed = 0;
    let message: string | undefined;
    setStatus({ kind: "working", done: 0, total: files.length });

    // One at a time: keeps each request small, and one bad photo can't sink
    // the rest.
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
    router.refresh();
  }

  const working = status.kind === "working";

  return (
    <div className="bg-white p-2 ring-1 ring-slate-200">
      <label className="block text-center">
        <span className="block text-xs font-semibold text-slate-600">
          📷 {phase === "before" ? "Before" : "After"}
          {saved > 0 && ` · ${saved} saved`}
        </span>
        <input
          ref={input}
          type="file"
          accept="image/*"
          capture="environment"
          multiple
          disabled={working}
          onChange={(e) => upload(Array.from(e.currentTarget.files ?? []))}
          className="mt-1 w-full text-xs text-slate-500 file:mr-2 file:border-0 file:bg-slate-100 file:px-2 file:py-1.5 file:text-xs file:font-semibold file:text-slate-700"
        />
      </label>
      {status.kind === "working" && (
        <p className="mt-1 text-center text-xs text-slate-600" aria-live="polite">
          Uploading {status.done + 1 > status.total ? status.total : status.done + 1} of {status.total}…
        </p>
      )}
      {status.kind === "result" && (
        <p
          className={`mt-1 text-center text-xs ${status.failed ? "font-semibold text-red-700" : "text-green-700"}`}
          aria-live="polite"
        >
          {status.failed === 0
            ? `✓ ${status.saved} saved`
            : `${status.failed} didn't save${status.saved ? ` (${status.saved} did)` : ""}. ${status.message ?? "Check your signal and try again."}`}
        </p>
      )}
    </div>
  );
}
