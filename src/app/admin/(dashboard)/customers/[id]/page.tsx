import Link from "next/link";
import { notFound } from "next/navigation";
import { getCustomer, listBookingsForCustomer } from "@/lib/supabaseAdmin";
import { saveCustomerDetails, toggleCustomerInvoiced } from "@/app/admin/actions";
import { formatGBP } from "@/lib/pricing";
import { SmsSwitch } from "../../SmsControls";

export const dynamic = "force-dynamic";

const UPCOMING = new Set(["requested", "confirmed"]);
const STATUS_LABEL: Record<string, string> = {
  requested: "Requested",
  confirmed: "Confirmed",
  completed: "Done",
  paid: "Paid",
  cancelled: "Cancelled",
  no_access: "No access",
};

const fmtDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(
    new Date(`${iso}T12:00:00Z`)
  );

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string; sms?: string; invoiced?: string }>;
}) {
  const [{ id }, q] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [c, bookings] = await Promise.all([getCustomer(id), listBookingsForCustomer(id).catch(() => [])]);
  if (!c) notFound();

  const today = new Date().toISOString().slice(0, 10);
  const upcoming = bookings.filter((b) => b.preferred_date >= today && UPCOMING.has(b.status)).reverse();
  const past = bookings.filter((b) => !(b.preferred_date >= today && UPCOMING.has(b.status)));
  const phoneOnly = c.email.endsWith("@phone.saafi");
  const page = `/admin/customers/${c.id}`;
  const field = "w-full border border-slate-300 px-3 py-2 text-sm";

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/admin/customers" className="text-sm text-slate-500 hover:text-slate-900">
        ← Customers
      </Link>
      <h1 className="mb-1 mt-2 text-2xl font-bold text-slate-900">{c.name}</h1>
      <p className="mb-5 text-sm text-slate-500">
        Customer since {new Date(c.created_at).toLocaleDateString("en-GB")} · {bookings.length} booking
        {bookings.length === 1 ? "" : "s"}
      </p>

      {q.saved !== undefined && (
        <p className="mb-4 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200">
          Saved.
          {Number(q.saved) > 0 &&
            ` ${q.saved} upcoming booking${q.saved === "1" ? "" : "s"} updated too, so reminders go to the new details.`}
        </p>
      )}
      {q.error && (
        <p className="mb-4 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-800 ring-1 ring-rose-200">{q.error}</p>
      )}
      {(q.sms === "fail" || q.invoiced === "fail") && (
        <p className="mb-4 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-800 ring-1 ring-rose-200">
          That switch didn&apos;t save. Try again.
        </p>
      )}

      {/* details */}
      <form action={saveCustomerDetails} className="bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <input type="hidden" name="id" value={c.id} />
        <h2 className="mb-4 font-semibold text-slate-900">Details</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Name</span>
            <input name="name" required defaultValue={c.name} className={field} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Phone</span>
            <input name="phone" type="tel" required defaultValue={c.phone} className={field} />
          </label>
          <label className="block text-sm sm:col-span-2">
            <span className="mb-1 block text-slate-600">Email</span>
            <input
              name="email"
              type="email"
              defaultValue={phoneOnly ? "" : c.email}
              placeholder={phoneOnly ? "No email yet (phone booking)" : ""}
              className={field}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Address</span>
            <input name="address_line" defaultValue={c.address_line ?? ""} className={field} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Postcode</span>
            <input name="postcode" defaultValue={c.postcode ?? ""} className={field} />
          </label>
        </div>
        <label className="mt-4 flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" name="sync_upcoming" defaultChecked className="mt-0.5 size-4" />
          <span>
            Also update their upcoming bookings ({upcoming.length})
            <span className="block text-xs text-slate-500">
              Reminders and texts use the details on each booking. Past bookings are left as they were.
            </span>
          </span>
        </label>
        <button className="mt-4 bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800">
          Save details
        </button>
      </form>

      {/* switches */}
      <div className="mt-5 flex flex-wrap items-center gap-6 bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Texts</p>
          <SmsSwitch kind="customer" id={c.id} name={c.name} smsOk={c.sms_ok} back={page} />
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Payment</p>
          <form action={toggleCustomerInvoiced}>
            <input type="hidden" name="id" value={c.id} />
            <input type="hidden" name="back" value={page} />
            <input type="hidden" name="invoiced" value={c.invoiced ? "false" : "true"} />
            <button
              role="switch"
              aria-checked={Boolean(c.invoiced)}
              aria-label={`Invoiced: ${c.invoiced ? "on" : "off"} for ${c.name}`}
              className="flex min-h-11 items-center gap-2 text-xs font-semibold"
            >
              <span className={`relative inline-block h-5 w-9 rounded-full transition ${c.invoiced ? "bg-amber-500" : "bg-slate-300"}`}>
                <span
                  className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${
                    c.invoiced ? "left-[18px]" : "left-0.5"
                  }`}
                />
              </span>
              <span className={c.invoiced ? "text-amber-800" : "text-slate-500"}>
                {c.invoiced ? "Invoiced" : "Pays online"}
              </span>
            </button>
          </form>
        </div>
      </div>

      {/* bookings */}
      {[
        { title: "Upcoming", rows: upcoming },
        { title: "Past & cancelled", rows: past },
      ].map(({ title, rows }) => (
        <section key={title} className="mt-6">
          <h2 className="mb-2 font-semibold text-slate-900">
            {title} <span className="font-normal text-slate-400">({rows.length})</span>
          </h2>
          {rows.length === 0 ? (
            <p className="text-sm text-slate-500">None.</p>
          ) : (
            <ul className="divide-y divide-slate-100 bg-white shadow-sm ring-1 ring-slate-200">
              {rows.map((b) => (
                <li key={b.id}>
                  <Link
                    href={`/admin/booking/${b.id}`}
                    className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm hover:bg-slate-50"
                  >
                    <span className="w-36 font-medium text-slate-900">{fmtDate(b.preferred_date)}</span>
                    <span className="text-slate-500">{b.reference}</span>
                    <span className="text-slate-500">{STATUS_LABEL[b.status] ?? b.status}</span>
                    <span className="ml-auto font-semibold text-slate-800">
                      {formatGBP(Number(b.final_price ?? b.quoted_price))}
                    </span>
                    {b.customer_phone !== c.phone && (
                      <span className="basis-full text-xs text-amber-700">Phone on this booking: {b.customer_phone}</span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
