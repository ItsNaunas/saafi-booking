import { sendAllTemplateTexts, sendTestSms, toggleCleanerSms, toggleCustomerSms, toggleSmsMaster, updateOfficeAlerts } from "@/app/admin/actions";
import { smsConfigured, whatsAppConfigured } from "@/lib/sms";
import { getOfficeAlerts, getSmsEnabled } from "@/lib/supabaseAdmin";

/**
 * Text message controls (2026-11-27). The master switch sits at the top of the
 * Customers and Cleaners pages; each row gets its own switch. Texts cost money
 * per message, so the panel always says plainly whether anything is going out.
 */
export async function SmsMasterPanel({
  back,
  testResult,
}: {
  back: "/admin/customers" | "/admin/cleaners";
  /** ?smstest= from the last test send: "ok" or the reason it failed. */
  testResult?: string;
}) {
  const configured = smsConfigured();
  const on = configured && (await getSmsEnabled());

  return (
    <div
      className={`mb-5 flex flex-wrap items-center gap-3 p-4 text-sm ring-1 ${
        on ? "bg-emerald-50 ring-emerald-200" : "bg-slate-50 ring-slate-200"
      }`}
    >
      <div className="min-w-0 flex-1 basis-64">
        <p className="font-semibold text-slate-900">Customer and cleaner texts: {on ? "ON" : "OFF"}</p>
        <p className="mt-0.5 text-slate-600">
          {!configured
            ? "Texting isn't connected yet. Once it is, you can switch it on here."
            : on
              ? "Customers get a reminder the day before, a running-late text and a review ask. Cleaners get new jobs, changes and their day sheet. Turn anyone off below. Each text costs a few pence."
              : "No texts are being sent to customers or cleaners. Switch on to start; you can still turn individual people off below."}
        </p>
      </div>
      {configured && (
        <form action={toggleSmsMaster}>
          <input type="hidden" name="enabled" value={on ? "false" : "true"} />
          <input type="hidden" name="back" value={back} />
          <button
            className={`min-h-11 px-4 py-2 text-sm font-semibold ${
              on ? "bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-100" : "bg-emerald-600 text-white hover:bg-emerald-700"
            }`}
          >
            {on ? "Turn all texts off" : "Turn texts on"}
          </button>
        </form>
      )}
      {configured && (
        <form action={sendTestSms} className="flex basis-full flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
          <input type="hidden" name="back" value={back} />
          <label htmlFor="sms-test-to" className="text-slate-600">
            Send a test text to
          </label>
          <input
            id="sms-test-to"
            name="to"
            type="tel"
            required
            placeholder="07…"
            className="w-40 border border-slate-300 px-2 py-1.5 text-sm"
          />
          <button className="bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-slate-800">Send test</button>
          <button
            formAction={sendAllTemplateTexts}
            title="Sends all 9 texts with made-up details, so you can see exactly what people get (about 40p)"
            className="bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-100"
          >
            Send me every template
          </button>
          {testResult === "ok" && <span className="font-medium text-emerald-700">Sent. It should arrive within a minute.</span>}
          {testResult?.startsWith("samples-") && (
            <span className="font-medium text-emerald-700">
              Sent {testResult.slice(8)} example texts. They should all arrive within a minute or two.
            </span>
          )}
          {testResult && testResult !== "ok" && !testResult.startsWith("samples-") && (
            <span className="font-medium text-rose-700">Didn&apos;t send: {testResult}</span>
          )}
        </form>
      )}
    </div>
  );
}

/** Job alerts to the office phone (2026-12-29). Own switch, separate from the panel above. */
export async function OfficeAlertsPanel({ result }: { result?: string }) {
  const configured = smsConfigured() || whatsAppConfigured();
  const { enabled, phone } = await getOfficeAlerts();
  const on = configured && enabled;
  const good = { saved: "Saved. Alerts are on.", off: "Alerts are off.", "test-ok": "Example sent. It should arrive within a minute." }[
    result ?? ""
  ];

  return (
    <div className={`mb-5 p-4 text-sm ring-1 ${on ? "bg-emerald-50 ring-emerald-200" : "bg-slate-50 ring-slate-200"}`}>
      <p className="font-semibold text-slate-900">Job alerts to the office: {on ? "ON" : "OFF"}</p>
      <p className="mt-0.5 text-slate-600">
        {!configured
          ? "Texting isn't connected yet. Once it is, you can switch these on here."
          : `A ${whatsAppConfigured() ? "WhatsApp" : "text"} to you when a cleaner starts, finishes, can't do the clean or undoes a finish, and when nobody has tapped Start 15 minutes after the booked time. Each one costs a few pence.`}
      </p>
      {configured && (
        <form action={updateOfficeAlerts} className="mt-3 flex flex-wrap items-center gap-2">
          <label htmlFor="office-alert-phone" className="text-slate-600">
            Send to
          </label>
          <input
            id="office-alert-phone"
            name="phone"
            type="tel"
            defaultValue={phone}
            placeholder="07…"
            className="min-h-11 w-44 border border-slate-300 bg-white px-2 py-1.5 text-sm"
          />
          <button name="intent" value="on" className="min-h-11 bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">
            {on ? "Save number" : "Turn alerts on"}
          </button>
          <button
            name="intent"
            value="test"
            className="min-h-11 bg-white px-4 py-2 font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-100"
          >
            Send an example
          </button>
          {on && (
            <button
              name="intent"
              value="off"
              className="min-h-11 bg-white px-4 py-2 font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-100"
            >
              Turn off
            </button>
          )}
        </form>
      )}
      {result && (
        <p role="status" className={`mt-2 font-medium ${good ? "text-emerald-700" : "text-rose-700"}`}>
          {good ?? result}
        </p>
      )}
    </div>
  );
}

/** One person's switch. `kind` picks which table it writes to. */
export function SmsSwitch({
  kind,
  id,
  name,
  smsOk,
  back,
}: {
  kind: "customer" | "cleaner";
  id: string;
  name: string;
  smsOk: boolean | null | undefined;
  /** Where to land after saving (customer page); defaults to the list. */
  back?: string;
}) {
  const on = smsOk !== false;
  return (
    <form action={kind === "customer" ? toggleCustomerSms : toggleCleanerSms}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="sms_ok" value={on ? "false" : "true"} />
      {back && <input type="hidden" name="back" value={back} />}
      <button
        role="switch"
        aria-checked={on}
        aria-label={`Texts: ${on ? "on" : "off"} for ${name}`}
        className="flex min-h-11 items-center gap-2 text-xs font-semibold"
      >
        <span className={`relative inline-block h-5 w-9 rounded-full transition ${on ? "bg-emerald-500" : "bg-slate-300"}`}>
          <span
            className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? "left-[18px]" : "left-0.5"}`}
          />
        </span>
        <span className={on ? "text-emerald-800" : "text-slate-500"}>{on ? "Texts on" : "No texts"}</span>
      </button>
    </form>
  );
}
