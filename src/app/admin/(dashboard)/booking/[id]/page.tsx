import { notFound } from "next/navigation";
import {
  getBooking,
  listAdjustmentsForBooking,
  listIssuesForBooking,
  listPhotosForBooking,
  amountDueFor,
  isPaidInFull,
  paidSoFar,
  busyBlocksForDate,
  getCustomer,
  getSuggestionForBooking,
  invoicedReason,
  listCleaners,
  type AdjustmentRow,
} from "@/lib/supabaseAdmin";
import { assignmentConflict, toMinutes, toHHMM, formatTimeRange } from "@/lib/scheduling";
import {
  editBooking,
  approveAdjustment,
  rejectAdjustment,
  createPaymentLink,
  emailPaymentLink,
  setBookingStatus,
  sendCardSetupLink,
  chargeCardNow,
  refundBooking,
  clearSuggestionFlag,
  assignCleaner,
  setPhotosNotNeeded,
} from "@/app/admin/actions";
import CopyButton from "@/components/CopyButton";
import { loadPricingConfig } from "@/lib/pricingServer";
import { stripeConfigured, stripeIsTestMode } from "@/lib/stripe";
import { FREQUENCY_LABEL, formatGBP } from "@/lib/pricing";
import { reasonLabel } from "@/lib/adjustments";
import { outcomeLabel, chargeableJourney } from "@/lib/outcomes";
import { ISSUE_LABEL } from "@/lib/statusLabels";
import { signedPhotoUrl } from "@/lib/storage";
import { DEEP_REASON_LABEL } from "@/lib/deepClean";
import { checklistFor, missingLabels } from "@/lib/checklist";
import { describeCard } from "@/lib/cardOnFile";
import { STATUS_LABEL, STATUS_DOT } from "@/lib/statusLabels";
import { ALLOWED_TRANSITIONS } from "@/lib/statusFlow";

export const dynamic = "force-dynamic";

export default async function BookingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    sent?: string;
    why?: string;
    card?: string;
    url?: string;
    saved?: string;
    refund?: string;
    status_error?: string;
    photos_err?: string;
  }>;
}) {
  const [{ id }, sendResult] = await Promise.all([params, searchParams]);
  const cardResult = sendResult;
  const b = await getBooking(id);
  if (!b) notFound();

  // Tolerate the table not existing yet (pre-migration) rather than 500ing.
  const adjustments = await listAdjustmentsForBooking(id).catch(() => [] as AdjustmentRow[]);
  // Pre-migration tolerance, same as adjustments.
  const issues = await listIssuesForBooking(id).catch(() => []);
  const photos = await listPhotosForBooking(id).catch(() => []);
  const photoUrls = (
    await Promise.all(
      photos.map(async (ph) => ({
        ...ph,
        url: await signedPhotoUrl(ph.path).catch(() => null),
      })),
    )
  ).filter((ph) => ph.url);

  // What the cleaner ticked off, and — the useful half — what they didn't.
  const checklistMissing = b.checklist ? missingLabels(checklistFor(b), b.checklist) : [];

  // Booked from an Airbnb checkout? Surfaces a change on Airbnb since then.
  const turnover = await getSuggestionForBooking(id).catch(() => null);
  // Billed outside the site? Then nothing payment-related goes out by itself.
  const invoiced = await invoicedReason(id).catch(() => null);

  // Tolerate the card columns not existing yet (pre-migration).
  const customer = b.customer_id ? await getCustomer(b.customer_id).catch(() => null) : null;
  const card = describeCard(customer);

  // Who's going, by name, for the summary and the next-step box.
  const cleaners = await listCleaners().catch(() => []);
  const activeCleaners = cleaners.filter(
    (c) => c.active || c.id === b.cleaner_id || c.id === b.second_cleaner_id,
  );
  const nameOf = (id: string | null | undefined) => cleaners.find((c) => c.id === id)?.name ?? null;
  const cleanerNames =
    [nameOf(b.cleaner_id), nameOf(b.second_cleaner_id)].filter(Boolean).join(" + ") || null;

  // The visit minimum, so "0.25h · £48" can say why it's £48.
  const minHours = (await loadPricingConfig().catch(() => null))?.minHours ?? 2;

  // Gaps in the checklist, grouped by room ("Kitchen: Clean splashback").
  const missingByRoom = [
    ...checklistMissing
      .reduce((m, label) => {
        const i = label.indexOf(": ");
        const room = i > 0 ? label.slice(0, i) : "Other";
        m.set(room, [...(m.get(room) ?? []), i > 0 ? label.slice(i + 2) : label]);
        return m;
      }, new Map<string, string[]>())
      .entries(),
  ];

  // Does this job collide with something else in the same cleaner's day? The
  // owner is allowed to do that on purpose, so this only ever warns.
  const startMinutes = b.start_time ? toMinutes(b.start_time) : null;
  const clash =
    b.cleaner_id && startMinutes !== null
      ? assignmentConflict({
          cleanerId: b.cleaner_id,
          start: startMinutes,
          end: startMinutes + Math.round(Number(b.hours) * 60),
          busy: await busyBlocksForDate(b.preferred_date, b.id).catch(() => []),
        })
      : null;

  // Working hours are 8am to 8pm (lib/business). A 23:00 start went through
  // unremarked; this flags it rather than blocking it.
  const endMinutes = startMinutes !== null ? startMinutes + Math.round(Number(b.hours) * 60) : null;
  const outOfHours =
    startMinutes !== null && endMinutes !== null && (startMinutes < 8 * 60 || endMinutes > 20 * 60);

  return (
    <div className="mx-auto max-w-6xl">
      {turnover?.changed_at && (
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 bg-rose-50 px-3 py-2 text-sm text-rose-900 ring-1 ring-rose-200">
          <span className="min-w-0 flex-1">⚠ {turnover.change_note}</span>
          <form action={clearSuggestionFlag}>
            <input type="hidden" name="id" value={turnover.id} />
            <input type="hidden" name="booking_id" value={b.id} />
            <button className="text-xs font-semibold underline">Checked ✓</button>
          </form>
        </div>
      )}
      {/* ---------- summary: who, when, who's going, where it stands ---------- */}
      <header className="mb-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="text-2xl font-bold text-slate-900">{b.customer_name}</h1>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-sm font-semibold text-slate-800 ring-1 ring-slate-300">
            <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${STATUS_DOT[b.status]}`} />
            {STATUS_LABEL[b.status]}
          </span>
          {b.status !== "paid" && isPaidInFull(b) && (
            <span className="rounded-full bg-brand-100 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-brand-800">
              paid up front
            </span>
          )}
          {b.refunded_at && (
            <span className="rounded-full bg-slate-200 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-slate-700">
              refunded
            </span>
          )}
        </div>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
          <div className="bg-white px-4 py-3 ring-1 ring-slate-200">
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-600">When</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">
              {formatLongDate(b.preferred_date)}
              {b.start_time
                ? `, ${formatTimeRange(b.start_time, Number(b.hours))}`
                : ", no time set"}
            </dd>
          </div>
          <div className="bg-white px-4 py-3 ring-1 ring-slate-200">
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-600">Cleaner</dt>
            <dd
              className={`mt-0.5 font-semibold ${cleanerNames ? "text-slate-900" : "text-amber-800"}`}
            >
              {cleanerNames ?? "Nobody assigned yet"}
            </dd>
          </div>
          <div className="bg-white px-4 py-3 ring-1 ring-slate-200">
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-600">Job</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">
              {FREQUENCY_LABEL[b.frequency]} · {b.quoted_hours ?? b.hours}h ·{" "}
              {formatGBP(Number(b.quoted_price))}
              {b.frequency !== "one_off" && !b.recurring_active && (
                <span className="font-normal text-slate-600"> (recurring stopped)</span>
              )}
            </dd>
          </div>
        </dl>
        <p className="mt-2 text-xs text-slate-600">
          {b.reference} · {b.postcode}
        </p>
      </header>

      {sendResult.refund === "needed" && (
        <div className="mb-4 bg-amber-50 p-4 text-sm ring-1 ring-amber-300">
          <p className="font-semibold text-amber-900">
            This booking is paid — cancelling it means giving the money back.
          </p>
          <p className="mt-1 text-amber-800">
            Use the refund button in the payment section below: it refunds {formatGBP(paidSoFar(b))}{" "}
            to their card, cancels the visit, and tells the customer what happened, in one go.
          </p>
        </div>
      )}
      {sendResult.refund === "done" && (
        <div className="mb-4 bg-brand-50 p-4 text-sm font-medium text-brand-800 ring-1 ring-brand-200">
          Refund issued — the money is on its way back to their card.
        </div>
      )}
      {sendResult.refund === "fail" && (
        <div className="mb-4 bg-red-50 p-4 text-sm font-medium text-red-700 ring-1 ring-red-200">
          Refund didn&apos;t go through — {sendResult.why || "unknown problem"}.
        </div>
      )}

      {b.status === "no_access" && b.outcome_reason && (
        <div className="mb-4 bg-rose-50 p-5 text-sm ring-1 ring-rose-200">
          <h2 className="font-semibold text-rose-900">
            This visit didn&apos;t happen — {outcomeLabel(b.outcome_reason).toLowerCase()}
          </h2>
          {b.outcome_note && <p className="mt-1 text-rose-800">&ldquo;{b.outcome_note}&rdquo;</p>}
          <p className="mt-2 text-rose-800">
            Nothing has been charged.{" "}
            {chargeableJourney(b.outcome_reason)
              ? "This one is arguably the customer's to pay for."
              : "This one isn't the customer's fault."}{" "}
            Your call:
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <form action={setBookingStatus}>
              <input type="hidden" name="id" value={b.id} />
              <input type="hidden" name="from" value={b.status} />
              <input type="hidden" name="to" value="cancelled" />
              <button className="border border-rose-300 bg-white px-4 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100">
                Write it off
              </button>
            </form>
            <form action={setBookingStatus}>
              <input type="hidden" name="id" value={b.id} />
              <input type="hidden" name="from" value={b.status} />
              <input type="hidden" name="to" value="completed" />
              <button className="bg-rose-700 px-4 py-2 text-xs font-bold text-white hover:bg-rose-800">
                Charge for the journey
              </button>
            </form>
            <form action={setBookingStatus}>
              <input type="hidden" name="id" value={b.id} />
              <input type="hidden" name="from" value={b.status} />
              <input type="hidden" name="to" value="confirmed" />
              <button className="border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                Put it back on
              </button>
            </form>
          </div>
          <p className="mt-2 text-xs text-rose-700">
            Charging keeps the quoted price — edit it below first if it should be less.
          </p>
        </div>
      )}

      {/* ---------- pending adjustment + schedule clash: urgent, so it comes
          before the money panels and the read-only facts below ---------- */}
      {clash && (
        <p className="mb-4 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 ring-1 ring-amber-200">
          Heads up — this cleaner has another job overlapping{" "}
          {formatTimeRange(toHHMM(clash.start), (clash.end - clash.start) / 60)} on this date.
        </p>
      )}

      <Adjustments rows={adjustments} />

      {sendResult.status_error === "no_cleaner" && (
        <p className="mb-4 bg-amber-50 p-4 text-sm font-semibold text-amber-900 ring-1 ring-amber-300">
          Assign a cleaner before marking this clean done. Completing it emails the customer and
          sends the bill.
        </p>
      )}
      {sendResult.status_error === "paid" && (
        <p className="mb-4 bg-amber-50 p-4 text-sm font-semibold text-amber-900 ring-1 ring-amber-300">
          Money has already come in on this job, so it can&apos;t be reopened here. Refund first, or
          sort it out in Stripe.
        </p>
      )}
      {sendResult.status_error === "early" && (
        <div className="mb-4 bg-amber-50 p-4 text-sm ring-1 ring-amber-300">
          <p className="font-semibold text-amber-900">
            That job hasn&apos;t happened yet &mdash; it&apos;s booked for {b.preferred_date}.
          </p>
          <p className="mt-1 text-amber-800">
            Mark it complete on the day or after. Marking it done early takes it off the
            cleaner&apos;s list and calendar and stops anyone being assigned to it.
          </p>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        {/* Left: the job itself. Right: what to do and the money. */}
        <div className="order-2 space-y-5 lg:order-1">
          {/* ---------- booking facts ---------- */}
          <div className="bg-white p-5 text-sm shadow-sm ring-1 ring-slate-200">
            <h2 className="mb-2 font-semibold text-slate-900">Booking details</h2>
            <dl>
              <Row k="Contact" v={`${b.customer_phone} · ${b.customer_email}`} />
              {(b.started_lat != null || b.finished_lat != null) && (
                <Row
                  k="Location stamps"
                  v={
                    <>
                      {b.started_lat != null && (
                        <a
                          className="text-brand-700 hover:underline"
                          href={`https://www.google.com/maps?q=${b.started_lat},${b.started_lng}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          start ↗
                        </a>
                      )}
                      {b.started_lat != null && b.finished_lat != null && " · "}
                      {b.finished_lat != null && (
                        <a
                          className="text-brand-700 hover:underline"
                          href={`https://www.google.com/maps?q=${b.finished_lat},${b.finished_lng}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          finish ↗
                        </a>
                      )}
                    </>
                  }
                />
              )}
              {b.service_type === "deep" && (
                <Row
                  k="Service"
                  v={`Deep clean — ${b.cleaners_needed ?? 2} cleaners, priced per room`}
                />
              )}
              {b.deep_reason && (
                <Row k="Why a deep clean" v={DEEP_REASON_LABEL[b.deep_reason] ?? b.deep_reason} />
              )}
              <Row k="Address" v={`${b.address_line}, ${b.postcode}`} />
              <Row
                k="When"
                v={
                  b.start_time ? (
                    <>
                      {b.preferred_date}, {formatTimeRange(b.start_time, Number(b.hours))}
                      {outOfHours && (
                        <span className="mt-0.5 block font-semibold text-amber-800">
                          Outside working hours (8am to 8pm)
                        </span>
                      )}
                    </>
                  ) : (
                    `${b.preferred_date} — no time set`
                  )
                }
              />
              <Row
                k="Rooms"
                v={`${b.bedrooms} bed · ${b.bathrooms} bath · ${b.dining_rooms} dining · ${b.living_rooms} living`}
              />
              <Row
                k="Products"
                v={b.customer_provides_products ? "Customer provides" : "We bring ours"}
              />
              {(b.addons?.length ?? 0) > 0 && (
                <Row k="Extras" v={b.addons.map((a) => `${a.label} (£${a.price})`).join(", ")} />
              )}
              <Row
                k="Quoted"
                v={`${formatGBP(Number(b.quoted_price))} · ${b.quoted_hours ?? b.hours}h`}
              />
              {b.actual_hours != null && (
                <Row
                  k="Actually worked"
                  v={
                    <>
                      {b.actual_hours}h
                      {b.final_price != null && (
                        <>
                          {" "}
                          · charged {formatGBP(Number(b.final_price))}
                          {/* 15 minutes "costing" £48 read like a mistake; it's the minimum. */}
                          {Number(b.actual_hours) < minHours && (
                            <span className="text-slate-600"> ({minHours}-hour minimum)</span>
                          )}
                        </>
                      )}
                    </>
                  }
                />
              )}
              {b.status === "confirmed" && b.cleaner_id && !b.started_at && (
                <Row
                  k={b.second_cleaner_id ? "1st cleaner seen it" : "Cleaner seen it"}
                  v={
                    b.acknowledged_at
                      ? `Yes — ${new Date(b.acknowledged_at).toLocaleString("en-GB")}`
                      : "Not yet — no proof they know about this job"
                  }
                />
              )}
              {b.status === "confirmed" && b.second_cleaner_id && !b.started_at && (
                <Row
                  k="2nd cleaner seen it"
                  v={
                    b.second_acknowledged_at
                      ? `Yes — ${new Date(b.second_acknowledged_at).toLocaleString("en-GB")}`
                      : "Not yet — no proof they know about this job"
                  }
                />
              )}
              <Row k="Booked" v={new Date(b.created_at).toLocaleString("en-GB")} />
            </dl>
          </div>

          {issues.length > 0 && (
            <div className="bg-white p-5 text-sm shadow-sm ring-1 ring-slate-200">
              <h2 className="mb-2 font-semibold text-slate-900">Reported from the job</h2>
              <ul className="space-y-2">
                {issues.map((i) => (
                  <li key={i.id} className="border-l-2 border-amber-300 pl-3">
                    <p className="font-medium text-slate-800">
                      {ISSUE_LABEL[i.category] ?? i.category}
                    </p>
                    {i.note && <p className="text-slate-600">&ldquo;{i.note}&rdquo;</p>}
                    <p className="text-xs text-slate-600">
                      {new Date(i.created_at).toLocaleString("en-GB")}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* ---------- photos: before and after side by side, tap for full size ---------- */}
          <div className="bg-white p-5 text-sm shadow-sm ring-1 ring-slate-200">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="font-semibold text-slate-900">Job photos</h2>
              <form action={setPhotosNotNeeded} className="flex items-center gap-2 text-xs">
                <input type="hidden" name="id" value={b.id} />
                <input type="hidden" name="on" value={b.photos_not_needed ? "0" : "1"} />
                <span className="text-slate-600">
                  {b.photos_not_needed ? "Not needed on this job" : "Required on this job"}
                </span>
                <button className="border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-700 hover:bg-slate-50">
                  {b.photos_not_needed ? "Require photos" : "Photos not needed"}
                </button>
              </form>
            </div>
            {sendResult.photos_err && (
              <p className="mt-2 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">
                Couldn&apos;t save that. The database needs the 2026-12-24 photos update run first.
              </p>
            )}
            {photoUrls.length === 0 ? (
              <p className="mt-2 text-slate-600">No photos yet.</p>
            ) : (
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                {(["before", "after"] as const).map((phase) => {
                  const list = photoUrls.filter((ph) => ph.phase === phase);
                  return (
                    <div key={phase}>
                      <p className="mb-1.5 font-semibold capitalize text-slate-800">
                        {phase} <span className="font-normal text-slate-600">({list.length})</span>
                      </p>
                      {list.length === 0 ? (
                        <p className="text-slate-600">None</p>
                      ) : (
                        <div className="grid grid-cols-2 gap-2">
                          {list.map((ph) => (
                            <a
                              key={ph.id}
                              href={ph.url!}
                              target="_blank"
                              rel="noreferrer"
                              className="block"
                            >
                              {/* Signed, short-lived URLs into a private bucket — next/image
                              can't optimise a URL that expires hourly. */}
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={ph.url!}
                                alt={`${phase} photo taken ${new Date(ph.created_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}`}
                                className="aspect-[4/3] w-full object-cover ring-1 ring-slate-200 hover:opacity-90"
                              />
                              <span className="mt-0.5 block text-xs text-slate-600">
                                {new Date(ph.created_at).toLocaleTimeString("en-GB", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                  timeZone: "Europe/London",
                                })}
                              </span>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* ---------- checklist: a progress line, the gaps behind a click ---------- */}
          {b.checklist && (
            <div className="bg-white p-5 text-sm shadow-sm ring-1 ring-slate-200">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-semibold text-slate-900">Cleaner&apos;s checklist</h2>
                <span className="tnum font-semibold text-slate-800">
                  {b.checklist.done.length} of {b.checklist.total} ticked
                </span>
              </div>
              <div className="mt-2 h-2 w-full bg-slate-100" aria-hidden>
                <div
                  className={`h-2 ${checklistMissing.length === 0 ? "bg-brand-600" : "bg-amber-500"}`}
                  style={{
                    width: `${b.checklist.total ? Math.round((b.checklist.done.length / b.checklist.total) * 100) : 0}%`,
                  }}
                />
              </div>
              {checklistMissing.length === 0 ? (
                <p className="mt-2 text-brand-800">Every item on the SOP list was ticked off.</p>
              ) : (
                <details className="mt-3">
                  <summary className="cursor-pointer font-semibold text-amber-800">
                    {checklistMissing.length} not ticked — show by room
                  </summary>
                  <div className="mt-2 space-y-3">
                    {missingByRoom.map(([room, items]) => (
                      <div key={room}>
                        <p className="font-semibold text-slate-800">
                          {room}{" "}
                          <span className="font-normal text-slate-600">({items.length})</span>
                        </p>
                        <ul className="mt-1 space-y-0.5">
                          {items.map((m) => (
                            <li key={m} className="border-l-2 border-amber-300 pl-3 text-slate-700">
                              {m}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
          )}

          {sendResult.saved === "1" && (
            <p className="bg-brand-50 px-3 py-2 text-sm font-medium text-brand-800 ring-1 ring-brand-200">
              Saved. If you changed the hours and left the price alone, the price was recalculated
              to match.
            </p>
          )}
          {/* Closed by default: it's the least-used thing on the page and used to
          fill the bottom half of it. */}
          <details className="bg-white shadow-sm ring-1 ring-slate-200">
            <summary className="cursor-pointer px-5 py-4 font-semibold text-slate-900">
              Edit booking details
            </summary>
            <form action={editBooking} className="border-t border-slate-100 p-5">
              <input type="hidden" name="id" value={b.id} />

              {/* Contact details — edits this booking's record. The customer list is
            matched by email at insert time and is left alone here. */}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-700">
                    Customer name
                  </span>
                  <input
                    name="customer_name"
                    defaultValue={b.customer_name}
                    className="w-full border border-slate-300 px-3 py-2"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-700">Phone</span>
                  <input
                    name="customer_phone"
                    type="tel"
                    defaultValue={b.customer_phone}
                    className="w-full border border-slate-300 px-3 py-2"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-700">Email</span>
                  <input
                    name="customer_email"
                    type="email"
                    defaultValue={b.customer_email}
                    className="w-full border border-slate-300 px-3 py-2"
                  />
                </label>
                <div className="grid grid-cols-[1fr_7rem] gap-3">
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium text-slate-700">Address</span>
                    <input
                      name="address_line"
                      defaultValue={b.address_line ?? ""}
                      className="w-full border border-slate-300 px-3 py-2"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium text-slate-700">Postcode</span>
                    <input
                      name="postcode"
                      defaultValue={b.postcode ?? ""}
                      className="w-full border border-slate-300 px-3 py-2 uppercase"
                    />
                  </label>
                </div>
              </div>

              <div className="mt-4 grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-700">Date</span>
                  <input
                    type="date"
                    name="preferred_date"
                    defaultValue={b.preferred_date}
                    className="w-full border border-slate-300 px-3 py-2"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-700">
                    Start time{" "}
                    <span className="font-normal text-slate-600">(blank = unscheduled)</span>
                  </span>
                  <input
                    type="time"
                    name="start_time"
                    step="900"
                    defaultValue={startMinutes === null ? "" : toHHMM(startMinutes)}
                    className="w-full border border-slate-300 px-3 py-2"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-700">Hours</span>
                  <input
                    type="number"
                    step="0.5"
                    name="hours"
                    defaultValue={String(b.hours)}
                    className="w-full border border-slate-300 px-3 py-2"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-700">Price (£)</span>
                  <input
                    type="number"
                    step="0.01"
                    name="quoted_price"
                    defaultValue={String(b.quoted_price)}
                    className="w-full border border-slate-300 px-3 py-2"
                  />
                </label>
                <label className="block sm:col-span-3">
                  <span className="mb-1 block text-sm font-medium text-slate-700">Notes</span>
                  <textarea
                    name="notes"
                    rows={2}
                    defaultValue={b.notes ?? ""}
                    className="w-full border border-slate-300 px-3 py-2"
                  />
                </label>
              </div>
              <button className="mt-4 bg-brand-600 px-5 py-2.5 font-semibold text-white hover:bg-brand-700">
                Save changes
              </button>
            </form>
          </details>
        </div>
        <aside className="order-1 space-y-5 lg:sticky lg:top-4 lg:order-2">
          {/* ---------- what happens next, for this status ---------- */}
          <div className="bg-white p-5 text-sm shadow-sm ring-1 ring-brand-200">
            <h2 className="mb-1 text-xs font-bold uppercase tracking-wide text-brand-800">
              Next step
            </h2>
            {b.status === "requested" && (
              <>
                <p className="mb-3 text-base font-semibold text-slate-900">Confirm this booking</p>
                <form action={setBookingStatus}>
                  <input type="hidden" name="id" value={b.id} />
                  <input type="hidden" name="from" value="requested" />
                  <input type="hidden" name="to" value="confirmed" />
                  <button className="w-full bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700">
                    Confirm — emails the customer
                  </button>
                </form>
              </>
            )}
            {(b.status === "requested" || b.status === "confirmed") && (
              <form
                action={assignCleaner}
                className={b.status === "requested" ? "mt-4 border-t border-slate-100 pt-4" : ""}
              >
                <input type="hidden" name="id" value={b.id} />
                {b.status === "confirmed" && (
                  <p className="mb-2 text-base font-semibold text-slate-900">
                    {!b.cleaner_id
                      ? "Assign a cleaner"
                      : b.started_at
                        ? `In progress — started ${new Date(b.started_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}`
                        : `Waiting for ${cleanerNames} to start`}
                  </p>
                )}
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600">
                    {b.cleaner_id ? "Change cleaner" : "Cleaner"}
                  </span>
                  <select
                    name="cleaner_id"
                    defaultValue={b.cleaner_id ?? ""}
                    className="w-full border border-slate-300 bg-white px-2 py-2 text-sm"
                  >
                    <option value="">Unassigned</option>
                    {activeCleaners.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                {b.service_type === "deep" && (
                  <label className="mt-2 block">
                    <span className="mb-1 block text-xs font-medium text-slate-600">
                      2nd cleaner
                    </span>
                    <select
                      name="second_cleaner_id"
                      defaultValue={b.second_cleaner_id ?? ""}
                      className="w-full border border-slate-300 bg-white px-2 py-2 text-sm"
                    >
                      <option value="">None</option>
                      {activeCleaners.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <button className="mt-2 w-full border border-brand-600 px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50">
                  Save cleaner — texts them
                </button>
              </form>
            )}
            {b.status === "completed" && (
              <p className="text-base font-semibold text-slate-900">
                {isPaidInFull(b)
                  ? "Paid — nothing to do"
                  : `Collect ${formatGBP(amountDueFor(b))} — see Payment below`}
              </p>
            )}
            {b.status === "paid" && (
              <p className="text-base font-semibold text-slate-900">All done — cleaned and paid.</p>
            )}
            {b.status === "cancelled" && (
              <p className="text-base font-semibold text-slate-900">Cancelled. Nothing to do.</p>
            )}
            {b.status === "no_access" && (
              <p className="text-base font-semibold text-slate-900">
                Decide what happens — see the red box above.
              </p>
            )}
          </div>

          {/* ---------- payment ---------- */}
          <div className="bg-white p-5 text-sm shadow-sm ring-1 ring-slate-200">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="font-semibold text-slate-900">Payment</h2>
              {stripeIsTestMode() && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-800">
                  Stripe test mode
                </span>
              )}
            </div>

            {invoiced && (
              <p className="mb-3 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 ring-1 ring-amber-200">
                {invoiced === "airbnb" ? "Airbnb clean" : "Invoiced customer"}: you bill this one
                directly. The site won&apos;t send a payment link, a reminder or charge a saved card
                by itself. The buttons below still work if you choose to use them.
              </p>
            )}

            {b.status === "paid" || isPaidInFull(b) ? (
              <>
                <p className="bg-brand-50 px-3 py-2 text-brand-800 ring-1 ring-brand-200">
                  <b>
                    Paid
                    {b.amount_paid != null && ` — ${formatGBP(b.amount_paid)}`}
                  </b>
                  {b.paid_at && (
                    <span className="text-brand-700">
                      {" "}
                      on {new Date(b.paid_at).toLocaleDateString("en-GB")}
                    </span>
                  )}
                  {b.status !== "paid" && (
                    <span className="text-brand-700">
                      {" "}
                      — before the clean; the visit still runs.
                    </span>
                  )}
                </p>
                {b.refunded_at ? (
                  <p className="mt-2 text-xs text-slate-500">
                    Refunded
                    {b.refund_amount != null && ` ${formatGBP(b.refund_amount)}`} on{" "}
                    {new Date(b.refunded_at).toLocaleDateString("en-GB")}.
                  </p>
                ) : (
                  b.stripe_payment_intent &&
                  stripeConfigured() && (
                    <form action={refundBooking} className="mt-3">
                      <input type="hidden" name="id" value={b.id} />
                      <button className="border border-red-300 bg-white px-4 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-50">
                        Refund {formatGBP(paidSoFar(b))}
                        {["requested", "confirmed", "no_access"].includes(b.status)
                          ? " and cancel the visit"
                          : ""}
                      </button>
                    </form>
                  )
                )}
              </>
            ) : !stripeConfigured() ? (
              <p className="text-slate-500">
                Stripe isn&apos;t configured on this environment, so payment links can&apos;t be
                raised here.
              </p>
            ) : b.stripe_payment_link_url ? (
              <>
                <p className="mb-1 font-semibold text-slate-900">
                  {formatGBP(amountDueFor(b))} to pay
                </p>
                <p className="mb-3 text-slate-600">
                  {b.payment_link_sent_at
                    ? `Payment link emailed to ${b.customer_email} on ${new Date(b.payment_link_sent_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}. It stays valid until it's paid.`
                    : "A payment link is ready. It stays valid until it's paid."}
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <CopyButton
                    value={b.stripe_payment_link_url}
                    className="border border-brand-600 px-4 py-2 text-xs font-bold text-brand-700 transition hover:bg-brand-50"
                  />
                  <form action={emailPaymentLink}>
                    <input type="hidden" name="id" value={b.id} />
                    <button className="bg-brand-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-700">
                      {b.payment_link_sent_at ? "Send it again" : "Email it to the customer"}
                    </button>
                  </form>
                  <a
                    href={b.stripe_payment_link_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-semibold text-brand-700 underline underline-offset-2"
                  >
                    Open the payment page
                  </a>
                </div>

                {sendResult.sent === "ok" && (
                  <p className="mt-2 bg-brand-50 px-3 py-2 text-xs font-medium text-brand-800 ring-1 ring-brand-200">
                    Sent.
                  </p>
                )}
                {sendResult.sent === "fail" && (
                  <p className="mt-2 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                    Couldn&apos;t send it — {sendResult.why || "unknown problem"}. The link above
                    still works, so you can copy it across by hand.
                  </p>
                )}
              </>
            ) : (
              <form action={createPaymentLink}>
                <input type="hidden" name="id" value={b.id} />
                <p className="mb-3 text-slate-600">
                  Raise a payment link for <b>{formatGBP(amountDueFor(b))}</b>
                  {b.price_status === "agreed" && b.final_price != null
                    ? " (agreed final price)"
                    : " (quoted price)"}
                  .
                </p>
                <button className="bg-brand-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-brand-700">
                  Create payment link
                </button>
              </form>
            )}
          </div>

          {/* ---------- card on file ---------- */}
          {b.status !== "paid" && stripeConfigured() && (
            <div className="bg-white p-5 text-sm shadow-sm ring-1 ring-slate-200">
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h2 className="font-semibold text-slate-900">Card on file</h2>
                {card && <span className="text-xs font-medium text-brand-700">{card}</span>}
              </div>

              {card ? (
                <>
                  <p className="text-slate-600">
                    Finished cleans settle themselves against this card, for whatever the visit
                    actually came to. Nothing is taken while a price is still pending.
                  </p>
                  <form action={chargeCardNow} className="mt-3">
                    <input type="hidden" name="id" value={b.id} />
                    <button className="bg-brand-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-700">
                      Charge {formatGBP(amountDueFor(b))} now
                    </button>
                  </form>
                </>
              ) : (
                <>
                  <p className="text-slate-600">
                    No card saved. Sending one takes the chasing out of every future clean — they
                    save it once on Stripe&apos;s own page and we never see the details.
                  </p>
                  <form action={sendCardSetupLink} className="mt-3">
                    <input type="hidden" name="id" value={b.id} />
                    <button className="border border-brand-600 px-4 py-2 text-xs font-bold text-brand-700 transition hover:bg-brand-50">
                      Email a card-saving link
                    </button>
                  </form>
                </>
              )}

              {b.charge_error && (
                <p className="mt-3 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Last automatic charge didn&apos;t go through — {b.charge_error}. The payment link
                  below still works.
                </p>
              )}

              {cardResult.card === "sent" && (
                <p className="mt-3 bg-brand-50 px-3 py-2 text-xs font-medium text-brand-800">
                  Sent — they&apos;ve got 24 hours to use it before it expires.
                </p>
              )}
              {cardResult.card === "charged" && (
                <p className="mt-3 bg-brand-50 px-3 py-2 text-xs font-medium text-brand-800">
                  Charged.
                </p>
              )}
              {(cardResult.card === "declined" || cardResult.card === "fail") && (
                <p className="mt-3 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {cardResult.why || "That didn't work"}. Send a payment link instead.
                </p>
              )}
              {cardResult.card === "link" && cardResult.url && (
                <div className="mt-3 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Couldn&apos;t email it — {cardResult.why || "no usable address"}. Send this by
                  hand:
                  <input
                    readOnly
                    value={cardResult.url}
                    className="mt-1 w-full border border-amber-300 bg-white px-2 py-1 font-mono text-[11px]"
                  />
                </div>
              )}
            </div>
          )}

          {/* ---------- status, by hand ----------
          The flow moves this on its own (Confirm, the cleaner's Finish tap,
          the payment webhook), but the office can also set it directly —
          same transition table, same emails, same guards as the buttons. */}
          {ALLOWED_TRANSITIONS[b.status].length > 0 && (
            <details className="bg-white text-sm shadow-sm ring-1 ring-slate-200">
              <summary className="cursor-pointer px-4 py-3 font-semibold text-slate-700">
                Change status by hand
              </summary>
              <form
                action={setBookingStatus}
                className="flex flex-wrap items-center gap-2 border-t border-slate-100 p-4"
              >
                <input type="hidden" name="id" value={b.id} />
                <input type="hidden" name="from" value={b.status} />
                <label htmlFor="status-to" className="sr-only">
                  New status
                </label>
                <select
                  id="status-to"
                  name="to"
                  // Starts on "Choose…": defaulting to the next step put "Paid" one
                  // click from Set (how a test job got marked paid with no money).
                  defaultValue=""
                  required
                  className="border border-slate-300 px-2 py-1.5 text-sm text-slate-700"
                >
                  <option value="" disabled>
                    Choose…
                  </option>
                  {ALLOWED_TRANSITIONS[b.status].map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </option>
                  ))}
                </select>
                <button className="bg-brand-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-700">
                  Set
                </button>
                <span className="basis-full text-xs text-slate-500">
                  Currently <b>{STATUS_LABEL[b.status]}</b>. Cancelling a paid booking goes through
                  the refund instead; completing a job before its date is blocked.
                </span>
              </form>
            </details>
          )}
        </aside>
      </div>
    </div>
  );
}

/** "Thu 24 Dec" from an ISO date, read as a calendar day (no timezone shift). */
function formatLongDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-slate-100 py-1.5 last:border-0">
      <dt className="text-slate-500">{k}</dt>
      <dd className="text-right font-medium text-slate-800">{v}</dd>
    </div>
  );
}

function Adjustments({ rows }: { rows: AdjustmentRow[] }) {
  if (rows.length === 0) return null;
  return (
    <div id="adjustment" className="mb-4 space-y-3">
      {rows.map((a) => {
        const longer = Number(a.to_hours) > Number(a.from_hours);
        const delta = Math.round((Number(a.to_hours) - Number(a.from_hours)) * 100) / 100;
        const pending = a.status === "pending";
        return (
          <div
            key={a.id}
            className={` p-5 text-sm shadow-sm ring-1 ${
              pending ? "bg-amber-50 ring-amber-300" : "bg-white ring-slate-200"
            }`}
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-semibold text-slate-900">
                {pending ? "Price change needs your OK" : "Time logged"}
              </span>
              <span className="text-xs uppercase tracking-wide text-slate-500">{a.status}</span>
            </div>

            <p className="mt-1 text-slate-700">
              {a.from_hours}h booked, {a.to_hours}h worked ({longer ? "+" : ""}
              {delta}h) · {reasonLabel(a.reason_code)}
            </p>
            {a.note && <p className="mt-1 italic text-slate-500">&ldquo;{a.note}&rdquo;</p>}

            {a.chargeable ? (
              <p className="mt-2 font-medium text-slate-900">
                {formatGBP(Number(a.from_price))} → {formatGBP(Number(a.to_price))}
              </p>
            ) : (
              <p className="mt-2 text-slate-600">
                Not billable to the customer — price stays at {formatGBP(Number(a.from_price))}.
              </p>
            )}

            {pending && (
              <div className="mt-3 flex gap-2">
                <form action={approveAdjustment}>
                  <input type="hidden" name="adjustment_id" value={a.id} />
                  <button className="bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-700">
                    Approve {formatGBP(Number(a.to_price))}
                  </button>
                </form>
                <form action={rejectAdjustment}>
                  <input type="hidden" name="adjustment_id" value={a.id} />
                  <button className="bg-white px-4 py-2 font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">
                    Keep {formatGBP(Number(a.from_price))}
                  </button>
                </form>
              </div>
            )}
            {pending && (
              <p className="mt-2 text-xs text-slate-500">
                Approving emails the customer the new total and the reason.
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
