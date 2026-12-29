// Text messages via Twilio's REST API — plain fetch, no SDK, same shape as
// the Resend mailer. Every function here is best-effort and a silent no-op
// until TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM are set, so
// the code can ship ahead of the account and simply wake up.
//
// Why SMS at all: the cleaners live on their phones, not in an inbox — two of
// the three real ones were added without an email address at all, which made
// every "you've got a job" email a quiet no-op. A text is the thing that
// actually gets read.
//
// TWILIO_FROM is either an alphanumeric sender ID ("SAAFI" — reads as the
// business, free, but the recipient CANNOT reply) or a leased UK number in
// E.164 ("+447…", ~$2.50/month, two-way). UK alphanumeric IDs need Twilio's
// registration process first — start it early.
//
// These are transactional messages to people who booked or work here, which
// PECR allows without marketing consent. Nothing promotional goes through
// this file.

import { secret } from "./env";
import { contact, site } from "./business";
import { formatTime } from "./scheduling";
import { cleanerSmsOk, customerSmsOk, getSmsEnabled, type BookingRow } from "./supabaseAdmin";

type Cleaner = { name: string; phone: string; token: string };

export function smsConfigured(): boolean {
  return Boolean(secret("TWILIO_ACCOUNT_SID") && secret("TWILIO_AUTH_TOKEN") && secret("TWILIO_FROM"));
}

/**
 * UK numbers as people type them ("07864 161387", "07864161387",
 * "+44 7864 161387", "447864161387") to E.164. Anything that isn't
 * recognisably a UK mobile is returned null rather than guessed at.
 */
export function toE164Uk(raw: string): string | null {
  const digits = raw.replace(/[^\d+]/g, "");
  if (/^\+447\d{9}$/.test(digits)) return digits;
  if (/^447\d{9}$/.test(digits)) return `+${digits}`;
  if (/^07\d{9}$/.test(digits)) return `+44${digits.slice(1)}`;
  return null;
}

const first = (name: string) => name.split(" ")[0];
const base = () => process.env.NEXT_PUBLIC_SITE_URL ?? site.url;

/** "Tue 15 Sep": short enough for a text, unambiguous enough for a diary. */
function shortDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" }).format(
    new Date(`${iso}T12:00:00Z`)
  );
}

function when(b: BookingRow): string {
  return b.start_time ? `${shortDate(b.preferred_date)}, ${formatTime(b.start_time)}` : `${shortDate(b.preferred_date)}, time TBC`;
}

const hoursLabel = (h: number | string) => `${h} hour${Number(h) === 1 ? "" : "s"}`;

/**
 * Plain GSM-7 only. One em dash or curly quote switches the whole text to
 * UCS-2, which drops a part from 160 characters to 70 and roughly doubles
 * the cost, so anything fancy is swapped for its plain twin before sending.
 */
export function gsmSafe(body: string): string {
  return body
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u00A0/g, " ");
}

/*
 * Every text, as pure functions of plain details (2026-12-01 layout pass):
 * a short headline, the facts on their own lines, then the link on its own
 * line so it's easy to tap. The send functions below and the admin's
 * "send me every template" button both build from these, so the preview is
 * exactly what people get.
 */
type Job = { when: string; postcode: string; hours: number | string; link: string };

export const SMS_TEMPLATES = {
  cleanerAssigned: (j: Job) =>
    `SAAFI: New job\n${j.when}\n${j.postcode} (${hoursLabel(j.hours)})\n\nTap to see it and press Got it:\n${j.link}`,
  cleanerMoved: (j: Job) => `SAAFI: Job MOVED\nNow ${j.when}\n${j.postcode}\n\nDetails:\n${j.link}`,
  cleanerCancelled: (j: Job) =>
    `SAAFI: Job CANCELLED\n${j.when}\n${j.postcode}\n\nDon't travel. Details:\n${j.link}`,
  cleanerReassigned: (j: Job) =>
    `SAAFI: You're off this job\n${j.when}\n${j.postcode}\n\nNo action needed.\n${j.link}`,
  cleanerDaySheet: (jobs: { time: string; postcode: string }[], link: string) =>
    `SAAFI: ${jobs.length === 1 ? "1 clean" : `${jobs.length} cleans`} today\n${jobs
      .map((j) => `${j.time}  ${j.postcode}`)
      .join("\n")}\n\nDetails:\n${link}`,
  cleanerNudge: (j: Job) =>
    `SAAFI: Please confirm\nYou're on tomorrow, ${j.when}\n${j.postcode}\n\nPress Got it so we know you've seen it:\n${j.link}`,
  customerReminder: (whenText: string) =>
    `SAAFI Cleaning: See you tomorrow!\n${whenText}\n\nPlease make sure we can get in as agreed.\nNeed to change it? Ring ${contact.phoneDisplay}`,
  customerReview: (url: string) =>
    `SAAFI Cleaning: Thanks for having us yesterday!\n\nIf you have a minute, a quick Google review really helps a small local business:\n${url}`,
  customerRunningLate: (cleanerFirstName: string, minutes: number) =>
    `SAAFI Cleaning: Running a little late\n${cleanerFirstName} is on the way, about ${minutes} minutes behind. Sorry!\n\nNo need to do anything.`,
};

/** All nine with made-up details, for the admin preview button. */
export function sampleTexts(): string[] {
  const link = `${base()}/c/example`;
  const job: Job = { when: "Wed 16 Dec, 10:30am", postcode: "OX4 1AA", hours: 2.5, link };
  const t = SMS_TEMPLATES;
  return [
    t.customerReminder("Wed 16 Dec, 10:30am"),
    t.customerRunningLate("Jessica", 15),
    t.customerReview("https://g.page/r/saafi-review-link"),
    t.cleanerAssigned(job),
    t.cleanerMoved({ ...job, when: "Thu 17 Dec, 11:00am" }),
    t.cleanerCancelled(job),
    t.cleanerReassigned(job),
    t.cleanerDaySheet(
      [
        { time: "10:30am", postcode: "OX4 1AA" },
        { time: "2:00pm", postcode: "OX3 7HZ" },
      ],
      link
    ),
    t.cleanerNudge(job),
  ];
}

export async function sendSms(to: string, body: string): Promise<{ ok: boolean; reason?: string }> {
  return postMessage(to, secret("TWILIO_FROM"), (e164) => ({ To: e164, Body: gsmSafe(body) }));
}

export function whatsAppConfigured(): boolean {
  return Boolean(
    secret("TWILIO_ACCOUNT_SID") &&
      secret("TWILIO_AUTH_TOKEN") &&
      secret("TWILIO_WHATSAPP_FROM") &&
      secret("TWILIO_WHATSAPP_ALERT_SID")
  );
}

/** Outside a 24-hour chat WhatsApp only accepts an approved template, never free text. */
export async function sendWhatsAppTemplate(
  to: string,
  variables: Record<string, string>
): Promise<{ ok: boolean; reason?: string }> {
  const from = secret("TWILIO_WHATSAPP_FROM");
  return postMessage(to, from && `whatsapp:${from}`, (e164) => ({
    To: `whatsapp:${e164}`,
    ContentSid: secret("TWILIO_WHATSAPP_ALERT_SID") ?? "",
    ContentVariables: JSON.stringify(variables),
  }));
}

async function postMessage(
  to: string,
  from: string | undefined,
  fields: (e164: string) => Record<string, string>
): Promise<{ ok: boolean; reason?: string }> {
  const sid = secret("TWILIO_ACCOUNT_SID");
  const token = secret("TWILIO_AUTH_TOKEN");
  if (!sid || !token || !from) return { ok: false, reason: "sms isn't configured" };
  const e164 = toE164Uk(to);
  if (!e164) return { ok: false, reason: `not a UK mobile: ${to}` };

  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ From: from, ...fields(e164) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const text = await res.text();
      console.error(`[sms] to ${e164} rejected:`, res.status, text.slice(0, 200));
      // Twilio's own sentence ("unverified number", "invalid From") is what
      // tells the office what to fix, so pass it through.
      let detail = "";
      try {
        detail = String((JSON.parse(text) as { message?: string }).message ?? "");
      } catch {}
      return { ok: false, reason: `Twilio ${res.status}${detail ? `: ${detail.slice(0, 160)}` : ""}` };
    }
    return { ok: true };
  } catch (e) {
    console.error(`[sms] to ${e164} failed:`, e);
    return { ok: false, reason: "network" };
  }
}

/**
 * Who may be texted (2026-11-27): Twilio set up, the admin master switch on,
 * and the person's own switch not turned off. Every send goes through one of
 * these, so a cost SAAFI didn't choose can't happen.
 */
async function cleanerMayText(c: Cleaner): Promise<boolean> {
  if (!smsConfigured() || !(await getSmsEnabled())) return false;
  return cleanerSmsOk(c.token);
}

async function customerMayText(b: BookingRow): Promise<boolean> {
  if (!smsConfigured() || !(await getSmsEnabled())) return false;
  return customerSmsOk(b.customer_email);
}

/* ------------------------------------------------------------------ *
 *  Cleaner texts: the same moments as the cleaner emails.
 * ------------------------------------------------------------------ */

const jobOf = (cleaner: Cleaner, b: BookingRow): Job => ({
  when: when(b),
  postcode: b.postcode,
  hours: b.hours,
  link: `${base()}/c/${cleaner.token}`,
});

export async function smsCleanerAssigned(cleaner: Cleaner, b: BookingRow): Promise<void> {
  if (!(await cleanerMayText(cleaner))) return;
  await sendSms(cleaner.phone, SMS_TEMPLATES.cleanerAssigned(jobOf(cleaner, b)));
}

export async function smsCleanerJobChanged(
  cleaner: Cleaner,
  b: BookingRow,
  kind: "moved" | "cancelled" | "reassigned"
): Promise<void> {
  if (!(await cleanerMayText(cleaner))) return;
  const j = jobOf(cleaner, b);
  const body = {
    moved: SMS_TEMPLATES.cleanerMoved(j),
    cancelled: SMS_TEMPLATES.cleanerCancelled(j),
    reassigned: SMS_TEMPLATES.cleanerReassigned(j),
  }[kind];
  await sendSms(cleaner.phone, body);
}

export async function smsCleanerDaySheet(cleaner: Cleaner, jobs: BookingRow[]): Promise<void> {
  if (jobs.length === 0 || !(await cleanerMayText(cleaner))) return;
  await sendSms(
    cleaner.phone,
    SMS_TEMPLATES.cleanerDaySheet(
      jobs.map((j) => ({ time: j.start_time ? formatTime(j.start_time) : "TBC", postcode: j.postcode })),
      `${base()}/c/${cleaner.token}`
    )
  );
}

/** The day-before chase for a job nobody has tapped "Got it" on. */
export async function smsCleanerNudge(cleaner: Cleaner, b: BookingRow): Promise<void> {
  if (!(await cleanerMayText(cleaner))) return;
  await sendSms(cleaner.phone, SMS_TEMPLATES.cleanerNudge(jobOf(cleaner, b)));
}

/* ------------------------------------------------------------------ *
 *  Customer texts: only the time-critical ones.
 * ------------------------------------------------------------------ */

export async function smsCustomerReminder(b: BookingRow): Promise<void> {
  if (!(await customerMayText(b))) return;
  await sendSms(b.customer_phone, SMS_TEMPLATES.customerReminder(when(b)));
}

export async function smsCustomerReviewRequest(b: BookingRow, reviewUrl: string): Promise<void> {
  if (!(await customerMayText(b))) return;
  await sendSms(b.customer_phone, SMS_TEMPLATES.customerReview(reviewUrl));
}

export async function smsCustomerRunningLate(b: BookingRow, cleanerName: string, minutes: number): Promise<void> {
  if (!(await customerMayText(b))) return;
  await sendSms(b.customer_phone, SMS_TEMPLATES.customerRunningLate(first(cleanerName), minutes));
}
