// Tells the office what's happening on a job, as it happens (Dulla, Dec 2026).
//
// Goes by WhatsApp once TWILIO_WHATSAPP_FROM (+44...) and TWILIO_WHATSAPP_ALERT_SID
// (HX..., an approved template) are both set, and by ordinary text until then.
// Template wording to submit, category Utility:
//   Job update from SAAFI: {{1}} at {{2}}. Time: {{3}}. Open your admin for details.
//
// Has its own switch, separate from the customer/cleaner texts: the office can
// want these without texting anybody else.

import { alertSmsBody, alertTemplateVariables, officeAlert, type OfficeAlert, type OfficeEvent } from "./officeAlertRules";
import { sendSms, sendWhatsAppTemplate, whatsAppConfigured } from "./sms";
import { getOfficeAlerts, type BookingRow } from "./supabaseAdmin";

export type AlertResult = { ok: boolean; reason?: string };

export async function deliverOfficeAlert(to: string, alert: OfficeAlert): Promise<AlertResult> {
  if (whatsAppConfigured()) {
    const r = await sendWhatsAppTemplate(to, alertTemplateVariables(alert));
    if (r.ok) return r;
    console.error("[office-alert] WhatsApp refused, sending a text instead:", r.reason);
  }
  return sendSms(to, alertSmsBody(alert));
}

/** Never throws: an alert must not get in the way of a cleaner's button. */
export async function alertOffice(cleanerName: string, booking: BookingRow, event: OfficeEvent, at = new Date()): Promise<AlertResult> {
  try {
    const settings = await getOfficeAlerts();
    if (!settings.enabled || !settings.phone) return { ok: false, reason: "alerts are off" };
    const r = await deliverOfficeAlert(settings.phone, officeAlert(cleanerName, booking, event, at));
    if (!r.ok) console.error(`[office-alert] ${event.kind} ${booking.reference} not sent:`, r.reason);
    return r;
  } catch (e) {
    console.error(`[office-alert] ${event.kind} ${booking.reference} failed:`, e);
    return { ok: false, reason: String(e) };
  }
}
