// Assertion harness for office job alerts: `npx tsx scripts/office-alerts-check.ts`
import { alertSmsBody, alertTemplateVariables, lateSlot, officeAlert } from "../src/lib/officeAlertRules";

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = actual === expected;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
}

const winter = (t: string) => new Date(`2026-12-30T${t}:00Z`);
const job = { postcode: "OX4 2AB", start_time: "10:00:00" };
const text = (e: Parameters<typeof officeAlert>[2], t: string) => alertSmsBody(officeAlert("Maria Silva", job, e, winter(t)));

check("started", text({ kind: "started" }, "10:02"), "SAAFI: Maria started\nOX4 2AB\n10:02am (booked 10am)");
check("finished", text({ kind: "finished", actualHours: 3, bookedHours: 2.5 }, "13:05"), "SAAFI: Maria finished\nOX4 2AB\n1:05pm, 3 hours (booked 2.5 hours)");
check("one hour is singular", text({ kind: "finished", actualHours: 1, bookedHours: 1 }, "11:00"), "SAAFI: Maria finished\nOX4 2AB\n11am, 1 hour (booked 1 hour)");
check("failed", text({ kind: "failed", reason: "no_access" }, "10:20"), "SAAFI: Maria couldn't do the clean\nOX4 2AB\n10:20am, couldn't get in");
check("late", text({ kind: "late" }, "10:15"), "SAAFI: Maria hasn't started\nOX4 2AB\nbooked 10am, now 10:15am");
check(
  "summer time shows London time",
  officeAlert("Maria", job, { kind: "started" }, new Date("2026-07-01T09:02:00Z")).detail,
  "10:02am (booked 10am)"
);
check("template values never contain a line break", alertTemplateVariables({ headline: "a\nb", postcode: "", detail: "c" })["1"], "a b");
check("template values are never empty", alertTemplateVariables({ headline: "a", postcode: "", detail: "c" })["2"], "-");

const late = {
  status: "confirmed",
  cleaner_id: "c1",
  preferred_date: "2026-12-30",
  start_time: "10:00:00",
  started_at: null as string | null,
  late_alert_for: null as string | null,
};
const slot = "2026-12-30 10:00";
check("14 minutes is not late", lateSlot(late, winter("10:14")), null);
check("15 minutes is late", lateSlot(late, winter("10:15")), slot);
check("2 hours still alerts", lateSlot(late, winter("12:00")), slot);
check("after 2 hours it's old news", lateSlot(late, winter("12:01")), null);
check("started jobs never alert", lateSlot({ ...late, started_at: "2026-12-30T10:01:00Z" }, winter("10:20")), null);
check("cancelled jobs never alert", lateSlot({ ...late, status: "cancelled" }, winter("10:20")), null);
check("unassigned jobs never alert", lateSlot({ ...late, cleaner_id: null }, winter("10:20")), null);
check("no booked time never alerts", lateSlot({ ...late, start_time: null }, winter("10:20")), null);
check("another day never alerts", lateSlot({ ...late, preferred_date: "2026-12-31" }, winter("10:20")), null);
check("only once per slot", lateSlot({ ...late, late_alert_for: slot }, winter("10:20")), null);
check("moving the job re-arms it", lateSlot({ ...late, start_time: "14:00:00", late_alert_for: slot }, winter("14:20")), "2026-12-30 14:00");
check("summer time late check", lateSlot({ ...late, preferred_date: "2026-07-01" }, new Date("2026-07-01T09:15:00Z")), "2026-07-01 10:00");

if (failed) {
  console.error(`\n${failed} check(s) FAILED`);
  process.exit(1);
}
console.log("\nAll office alert checks passed.");
