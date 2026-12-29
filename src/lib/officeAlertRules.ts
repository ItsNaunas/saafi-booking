// Office job alerts: the wording and the "is this job late?" rule. Pure, so
// scripts/office-alerts-check.ts can assert them without a database or Twilio.

import type { OutcomeReason } from "./outcomes";
import { formatTime, londonWallClock, toHHMM, toMinutes } from "./scheduling";

export const LATE_AFTER_MINUTES = 15;
/** Past this the alert is old news (scheduler was down, alerts just switched on). */
export const LATE_UNTIL_MINUTES = 120;

export type OfficeEvent =
  | { kind: "started" }
  | { kind: "finished"; actualHours: number; bookedHours: number }
  | { kind: "failed"; reason: OutcomeReason }
  | { kind: "undone" }
  | { kind: "late" };

export type OfficeAlert = { headline: string; postcode: string; detail: string };

type AlertJob = { postcode: string; start_time: string | null };

/** The cleaner's own buttons say "turned me away"; the office needs it in the third person. */
const FAILED_BECAUSE: Record<OutcomeReason, string> = {
  no_access: "couldn't get in",
  turned_away: "customer turned them away",
  unsafe: "not safe or fit to clean",
  cleaner_unwell: "cleaner unwell or held up",
};

const hrs = (n: number) => `${n} hour${n === 1 ? "" : "s"}`;

export function officeAlert(cleanerName: string, job: AlertJob, event: OfficeEvent, now: Date): OfficeAlert {
  const who = cleanerName.trim().split(/\s+/)[0] || "Cleaner";
  const at = formatTime(toHHMM(londonWallClock(now).minutes));
  const booked = job.start_time ? `booked ${formatTime(job.start_time)}` : "no booked time";
  const make = (headline: string, detail: string) => ({ headline, postcode: job.postcode, detail });

  switch (event.kind) {
    case "started":
      return make(`${who} started`, `${at} (${booked})`);
    case "finished":
      return make(`${who} finished`, `${at}, ${hrs(event.actualHours)} (booked ${hrs(event.bookedHours)})`);
    case "failed":
      return make(`${who} couldn't do the clean`, `${at}, ${FAILED_BECAUSE[event.reason]}`);
    case "undone":
      return make(`${who} undid their finish`, `${at}, the job is still in progress`);
    case "late":
      return make(`${who} hasn't started`, `${booked}, now ${at}`);
  }
}

export const alertSmsBody = (a: OfficeAlert) => `SAAFI: ${a.headline}\n${a.postcode}\n${a.detail}`;

/** WhatsApp template placeholders {{1}} {{2}} {{3}}. Meta rejects line breaks in them. */
export function alertTemplateVariables(a: OfficeAlert): Record<string, string> {
  const flat = (s: string) => s.replace(/\s+/g, " ").trim() || "-";
  return { "1": flat(a.headline), "2": flat(a.postcode), "3": flat(a.detail) };
}

type LateJob = {
  status: string;
  cleaner_id: string | null;
  preferred_date: string;
  start_time: string | null;
  started_at: string | null;
  late_alert_for?: string | null;
};

/** The slot to alert for ("2026-12-30 10:00"), or null when the job isn't late. */
export function lateSlot(job: LateJob, now: Date): string | null {
  if (job.status !== "confirmed" || !job.cleaner_id || job.started_at || !job.start_time) return null;
  const wall = londonWallClock(now);
  const start = toMinutes(job.start_time);
  if (start === null || job.preferred_date !== wall.date) return null;
  const late = wall.minutes - start;
  if (late < LATE_AFTER_MINUTES || late > LATE_UNTIL_MINUTES) return null;
  const slot = `${job.preferred_date} ${toHHMM(start)}`;
  return job.late_alert_for === slot ? null : slot;
}
