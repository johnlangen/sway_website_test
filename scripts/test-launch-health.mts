/**
 * Checks for the launch-site memberships health panel (lib/ops/launchHealth.ts). Pure functions
 * only: no network, no Mindbody, no Redis.
 *
 *   npx tsx scripts/test-launch-health.mts
 */
import assert from "node:assert/strict";
import { LAUNCH_SITES } from "../lib/launchSites";
import type { LiveLaunchChecks } from "../lib/launchFounding";
import {
  launchActivityFlags,
  launchClicks,
  launchConfigFlags,
  launchPlanStatuses,
  launchUniqueQueries,
  launchWindows,
  uniqueKey,
  type LaunchDay,
} from "../lib/ops/launchHealth";

let n = 0;
const ok = (name: string, fn: () => void) => {
  fn();
  n++;
  console.log(`ok  ${name}`);
};
const site = LAUNCH_SITES["union-market"];
const live = (contractId: number, price: number, startDate: string) =>
  ({ ok: true, contract: { contractId, name: "x", price, startDate, fixedStart: true, terms: "terms" } }) as const;
// Union Market as Mindbody answered on 12/15/2026
const good: LiveLaunchChecks = {
  essential: live(137, 89, "2027-04-01"),
  premier: live(138, 119, "2027-04-01"),
  ultimate: live(139, 149, "2027-04-01"),
  remedy: live(102, 99, "2027-03-05"),
  aescape: live(120, 99, "2027-04-01"),
};
const levels = (flags: { level: string }[]) => flags.map((f) => f.level);

ok("all five plans are listed with contract, price, start and next charge", () => {
  const plans = launchPlanStatuses(site, good);
  assert.deepEqual(plans.map((p) => [p.plan, p.contractId, p.price, p.sellable, p.startDate, p.nextCharge]), [
    ["essential", 137, 89, true, "2027-04-01", "2027-05-01"],
    ["premier", 138, 119, true, "2027-04-01", "2027-05-01"],
    ["ultimate", 139, 149, true, "2027-04-01", "2027-05-01"],
    ["remedy", 102, 99, true, "2027-03-05", "2027-04-05"],
    ["aescape", 120, 99, true, "2027-04-01", "2027-05-01"],
  ]);
});

ok("healthy site: no alarm; the Remedy Room's different start is a note, a stale `opens` a warning", () => {
  const flags = launchConfigFlags(site, launchPlanStatuses(site, good), true);
  assert.ok(!levels(flags).includes("alarm"));
  assert.ok(flags.some((f) => f.level === "note" && /Remedy Room membership starts 2027-03-05; the founding memberships start 2027-04-01/.test(f.text)));
  const stale = site.remedyRoom!.opens !== "2027-03-05";
  assert.equal(flags.some((f) => f.level === "warn" && /Remedy Room membership: Mindbody starts it 2027-03-05/.test(f.text)), stale);
  // Aescape's contract and lib/launchSites.ts agree: nothing said about it
  assert.ok(!flags.some((f) => /Aescape/.test(f.text)));
});

ok("a plan off sale while sales are open is an alarm that names the reason", () => {
  const checks = { ...good, aescape: { ok: false, reason: "price", detail: "Mindbody first $109 / monthly $109, page $99" } } as LiveLaunchChecks;
  const plans = launchPlanStatuses(site, checks);
  assert.equal(plans.find((p) => p.plan === "aescape")!.sellable, false);
  const alarm = launchConfigFlags(site, plans, true).filter((f) => f.level === "alarm");
  assert.equal(alarm.length, 1);
  assert.match(alarm[0].text, /Aescape membership \(contract 120\) is OFF SALE while sales are open: The contract's price is not the page's price\. Mindbody first \$109/);
});

ok("the same plan off sale with the sales switch off is only a note", () => {
  const closed = { ...site, founding: { ...site.founding, salesOpen: false } };
  const checks = { ...good, aescape: { ok: false, reason: "not_online", detail: "not marked sold online" } } as LiveLaunchChecks;
  assert.ok(!levels(launchConfigFlags(closed, launchPlanStatuses(closed, checks), true)).includes("alarm"));
});

ok("a failed staff login is an alarm; Mindbody not answering is one warning, not five alarms", () => {
  assert.ok(launchConfigFlags(site, launchPlanStatuses(site, good), false).some((f) => f.level === "alarm" && /staff login/.test(f.text)));
  const down = Object.fromEntries(Object.keys(good).map((k) => [k, { ok: false, reason: "unreachable", detail: "contracts 503" }])) as LiveLaunchChecks;
  const flags = launchConfigFlags(site, launchPlanStatuses(site, down), false);
  assert.deepEqual(levels(flags), ["warn"]);
});

ok("a contract that starts the day it is bought, or founding tiers on different days, is a warning", () => {
  const today = { ok: true, contract: { contractId: 137, name: "x", price: 89, startDate: "2026-12-15", fixedStart: false, terms: "t" } } as const;
  const flags = launchConfigFlags(site, launchPlanStatuses(site, { ...good, essential: today }), true);
  assert.ok(flags.some((f) => f.level === "warn" && /Founding Essential starts the day it is bought/.test(f.text)));
  assert.ok(flags.some((f) => f.level === "warn" && /founding tiers do not start on the same day/.test(f.text)));
});

// ---- stored counts
const days = Array.from({ length: 28 }, (_, i) => new Date(Date.UTC(2026, 10, 18 + i, 12)).toISOString().slice(0, 10));
const blank = (): LaunchDay[] => days.map((day) => ({ day, steps: {}, clicks: {}, shown: {}, ledger: [] }));
const sale = (item: string, value: number, start: string) => ({ at: "2026-12-15T18:00:00.000Z", flow: "membership", location: "union-market", item, value, extra: { start } });

ok("unique-guest keys: only days where the step was recorded, per window", () => {
  const perDay = blank();
  perDay[27].steps["membership|union-market|opened|aescape"] = 3; // today
  perDay[10].steps["membership|union-market|opened|aescape"] = 1; // 17 days ago: 28-day window only
  perDay[27].steps["membership|denver-rino|opened|aescape"] = 9; // another spa: ignored
  const q = Object.fromEntries(launchUniqueQueries(site, perDay).map((x) => [x.key, x.hll]));
  assert.deepEqual(q[uniqueKey(7, "aescape", "opened")], [`sway:ops:v1:sv:${days[27]}:membership:union-market:opened:aescape`]);
  assert.equal(q[uniqueKey(28, "aescape", "opened")].length, 2);
  assert.equal(Object.keys(q).length, 2);
});

ok("the funnel per plan: browser steps, Join taps, refusals, who sent them, confirmed sales", () => {
  const perDay = blank();
  const d = perDay[27];
  d.steps["checkout|union-market|submit|aescape"] = 2;
  d.steps["checkout|union-market|off-sale|aescape"] = 1;
  d.steps["checkout|union-market|from-founding|aescape"] = 5;
  d.steps["checkout|union-market|from-location|aescape"] = 1;
  d.steps["checkout|union-market|join-failed|card_failed"] = 2;
  d.steps["checkout|denver-larimer|submit|aescape"] = 50; // Larimer has a plan called aescape too? never counted
  d.shown["membership|union-market|review|aescape|We couldn't complete your membership."] = 1;
  d.ledger.push(sale("premier", 119, "2027-04-01"));
  perDay[5].ledger.push(sale("premier", 119, "2027-03-05"), sale("remedy", 99, "2027-03-05"));
  const alerts = [
    { at: "2026-12-15T18:00:00.000Z", kind: "founding-contract:union-market" },
    { at: "2026-12-15T18:00:00.000Z", kind: "gift-bounced:abc" },
    { at: "2026-11-20T18:00:00.000Z", kind: "founding-total:union-market" },
  ];
  const [week, month] = launchWindows(site, perDay, { [uniqueKey(7, "aescape", "opened")]: 4, [uniqueKey(28, "aescape", "opened")]: 4 }, alerts);
  const a = week.funnel.find((f) => f.plan === "aescape")!;
  assert.deepEqual([a.opened, a.joinTaps, a.offSale, a.confirmed, a.from.founding, a.from.location], [4, 2, 1, 0, 5, 1]);
  assert.deepEqual(week.joinFailed, [{ reason: "card_failed", n: 2 }]);
  assert.deepEqual(week.messages, [{ step: "review", plan: "aescape", message: "We couldn't complete your membership.", n: 1 }]);
  assert.equal(week.refusalAlerts, 1);
  assert.equal(month.refusalAlerts, 2);
  assert.equal(week.funnel.find((f) => f.plan === "premier")!.confirmed, 1);
  const p = month.funnel.find((f) => f.plan === "premier")!;
  assert.deepEqual([p.confirmed, p.value], [2, 238]);
  assert.deepEqual(month.soldStartDates, [{ start: "2027-03-05", n: 2 }, { start: "2027-04-01", n: 1 }]);

  const flags = launchActivityFlags([week, month], launchClicks(site, perDay));
  assert.ok(flags.some((f) => f.level === "alarm" && /refused 1 sale in the last 7 days/.test(f.text)));
  assert.ok(flags.some((f) => f.level === "warn" && /Aescape membership: Join was tapped 2 times .* no sale was confirmed/.test(f.text)));
  assert.ok(flags.some((f) => f.level === "warn" && /Aescape membership: a guest tapped Join and was told the plan is not on sale 1 time/.test(f.text)));
  assert.ok(flags.some((f) => f.level === "note" && /different start dates \(2027-03-05: 2, 2027-04-01: 1\)/.test(f.text)));
});

ok("quiet weeks say nothing; many starts with no sale is a note; a welcome screen with no ledger row is a warning", () => {
  assert.deepEqual(launchActivityFlags(launchWindows(site, blank(), {}, []), launchClicks(site, blank())), []);
  const many = launchWindows(site, blank(), { [uniqueKey(28, "remedy", "opened")]: 12, [uniqueKey(28, "premier", "joined")]: 1 }, []);
  const flags = launchActivityFlags(many, []);
  assert.ok(flags.some((f) => f.level === "note" && /Remedy Room membership: 12 guests opened its checkout .* none joined/.test(f.text)));
  assert.ok(flags.some((f) => f.level === "warn" && /Founding Premier: 1 guests reached the welcome screen .* 0 confirmed sales/.test(f.text)));
});

ok("entry buttons: counted by page and label, a dead one reads zero, Reserve clicks are flagged", () => {
  const perDay = blank();
  perDay[27].clicks["union-market|/locations/union-market/founding-membership/|button|-|um-pick-aescape"] = 6;
  perDay[2].clicks["union-market|/locations/union-market/founding-membership/|button|-|um-pick-aescape"] = 1;
  perDay[27].clicks["denver-larimer|/aescape/|membership|/locations/union-market/founding-membership/|aescape-union-market"] = 2;
  perDay[27].clicks["union-market|/locations/union-market/founding-membership/|button|-|aescape-section-reserve"] = 3;
  perDay[27].clicks["denver-rino|/locations/denver-rino/|button|-|um-pick-aescape"] = 40; // wrong page: ignored
  const rows = Object.fromEntries(launchClicks(site, perDay).map((c) => [c.label, c.counts]));
  assert.deepEqual(rows["um-pick-aescape"], [6, 7]);
  assert.deepEqual(rows["aescape-union-market"], [2, 2]);
  assert.deepEqual(rows["um-loc-pick-aescape"], [0, 0]);
  const flags = launchActivityFlags(launchWindows(site, perDay, {}, []), launchClicks(site, perDay));
  assert.ok(flags.some((f) => f.level === "warn" && /Reserve button .* 3 time\(s\) .* aescape-section-reserve/.test(f.text)));
});

console.log(`\n${n} checks passed`);
