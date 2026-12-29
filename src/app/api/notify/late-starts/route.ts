import { NextRequest, NextResponse } from "next/server";
import { lateStartsToken } from "@/lib/calendarFeed";
import { sendOpsAlertEmail } from "@/lib/email";
import { lateSlot } from "@/lib/officeAlertRules";
import { alertOffice } from "@/lib/officeAlerts";
import { londonWallClock } from "@/lib/scheduling";
import { claimLateAlert, getOfficeAlerts, listAssignedJobsOn, listCleaners } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Supabase pg_cron calls this every 5 minutes (supabase/2026-12-29-office-alerts.sql).
 * Any assigned job 15+ minutes past its booked time with nobody having tapped
 * Start alerts the office, once per slot. Own token, like the Airbnb sync:
 * it sits in the database's job table and can only trigger this check.
 */
export async function POST(req: NextRequest) {
  const expected = await lateStartsToken();
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!expected || got !== expected) return NextResponse.json({ error: "unauthorised" }, { status: 401 });

  const settings = await getOfficeAlerts();
  if (!settings.enabled) return NextResponse.json({ ok: true, enabled: false, alerted: 0 });

  const now = new Date();
  const late = (await listAssignedJobsOn(londonWallClock(now).date)).flatMap((job) => {
    const slot = lateSlot(job, now);
    return slot ? [{ job, slot }] : [];
  });
  if (late.length === 0) return NextResponse.json({ ok: true, enabled: true, alerted: 0 });

  const cleaners = await listCleaners();
  let alerted = 0;
  const errors: string[] = [];
  for (const { job, slot } of late) {
    try {
      // Claimed before sending, and only if still not started, so overlapping
      // runs can't double up and a Start tapped a second ago wins.
      if (!(await claimLateAlert(job.id, slot))) continue;
      const name = cleaners.find((c) => c.id === job.cleaner_id)?.name ?? "Cleaner";
      const r = await alertOffice(name, job, { kind: "late" }, now);
      if (r.ok) {
        alerted++;
        continue;
      }
      // The one alert that needs somebody to act, so it falls back to email.
      errors.push(`${job.reference}: ${r.reason}`);
      await sendOpsAlertEmail({
        subject: `${name} hasn't started: ${job.reference}`,
        heading: "A clean hasn't been started",
        lines: [
          `${name} hasn't tapped Start on ${job.reference} (${job.postcode}), booked for ${slot}.`,
          `This came by email because the phone alert failed: ${r.reason}`,
        ],
      });
    } catch (e) {
      console.error(`[late-starts] ${job.reference}:`, e);
      errors.push(`${job.reference}: ${String(e).slice(0, 120)}`);
    }
  }
  return NextResponse.json({ ok: errors.length === 0, enabled: true, alerted, errors });
}
