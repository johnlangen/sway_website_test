/**
 * "Is the pre-opening membership checkout working?" for a launch site (lib/launchSites.ts), read
 * by the /ops/ dashboard, /api/ops/launch-health/ and `node scripts/ops.mjs --launch` (John
 * 12/15/2026, the day Union Market's Aescape membership went on sale: "we need to monitor this as
 * well for the future to make sure there are no bugs. maybe add something to the ops page").
 *
 * READ-ONLY. It makes the same two Mindbody reads the public /api/membership/founding/ route makes
 * (staff login, contract list) and reads counts the site already stores (lib/ops/record.ts). It
 * writes nothing, sells nothing and sends nothing. No names, emails or phones: the ledger rows it
 * reads carry none, and it never touches lib/foundingCheckouts.ts (the one place contact details live).
 *
 * Three parts:
 *  1. plans   the live contract check per plan, with the refusal reason the public route hides
 *  2. windows the checkout per plan over 7 and 28 days (ending today, Denver days)
 *  3. clicks  every button that leads into the checkout, so a dead one reads zero
 * plus `flags`: plain sentences for anything that looks wrong ("alarm"), worth a look ("warn") or
 * simply worth knowing ("note").
 *
 * What it cannot see, and says so on the panel: Mindbody's own client contracts (a member's real
 * start date or next charge after the sale), and failures of the purchase route that are not
 * refusals (that route records alerts for refusals, never a server-error count).
 */
import { Redis } from "@upstash/redis";
import { getMindbodyStaffToken } from "@/lib/mindbodyStaffToken";
import { liveFoundingContracts, monthAfter, type LiveLaunchChecks } from "@/lib/launchFounding";
import { LAUNCH_TIER_KEYS, getLaunchSite, launchExtraPlans, launchPlanOpens, launchPlanPrice, launchToday, type LaunchPlanKey, type LaunchSite } from "@/lib/launchSites";
import { OPS_PREFIX, opsDay, opsRedisSettings } from "./record";
import { dayRange, type LedgerRow } from "./report";

export const LAUNCH_HEALTH_WINDOWS = [7, 28] as const;
/** "Started but none joined" is only said once this many guests opened a plan's checkout in the window. */
export const STARTED_NONE_JOINED_MIN = 10;

export const LAUNCH_PLAN_LABELS: Record<LaunchPlanKey, string> = {
  essential: "Founding Essential",
  premier: "Founding Premier",
  ultimate: "Founding Ultimate",
  remedy: "Remedy Room membership",
  aescape: "Aescape membership",
};

/** Why the live check refuses a plan, in plain words (lib/launchFounding.ts FoundingContractCheck). */
export const REFUSAL_WORDS: Record<string, string> = {
  unreachable: "Mindbody did not answer",
  missing: "Mindbody did not return the contract (deleted, or no longer sold online)",
  not_founding: "The contract's name is not the plan the page sells",
  not_online: "The contract is not marked sold online",
  shape: "The contract's billing setup changed",
  price: "The contract's price is not the page's price",
};

export type LaunchPlanStatus = {
  plan: LaunchPlanKey;
  label: string;
  contractId: number;
  /** The price the page shows (lib/launchSites.ts). A sellable plan's Mindbody price equals it. */
  price: number;
  sellable: boolean;
  /** Set when not sellable */
  reason?: string;
  detail?: string;
  /** yyyy-mm-dd, set when sellable */
  startDate?: string;
  nextCharge?: string;
  fixedStart?: boolean;
  hasTerms?: boolean;
  /** `opens` in lib/launchSites.ts (Remedy Room and Aescape only) */
  configOpens?: string;
};

export type LaunchFlag = { level: "alarm" | "warn" | "note"; text: string };

export type LaunchFunnelRow = {
  plan: LaunchPlanKey;
  label: string;
  /** Unique guests (browser), flow "membership", variant = plan */
  opened: number;
  card: number;
  review: number;
  joinedBrowser: number;
  /** Times it happened (not unique guests), flow "checkout", variant = plan */
  joinTaps: number;
  offSale: number;
  /** Which page sent them in: times, flow "checkout" from-* */
  from: { founding: number; location: number; membership: number; other: number };
  /** Ledger rows written by the purchase route after Mindbody confirmed the sale */
  confirmed: number;
  value: number;
};

export type LaunchWindow = {
  days: number;
  from: string;
  to: string;
  funnel: LaunchFunnelRow[];
  /** Why a join did not go through (flow "checkout", join-failed; the reason is the variant, so no per-plan split exists) */
  joinFailed: { reason: string; n: number }[];
  /** Messages the checkout showed guests (flow "membership"), by screen and plan */
  messages: { step: string; plan: string; message: string; n: number }[];
  /** Refusal alerts the purchase route raised for this site (founding-contract / founding-total) */
  refusalAlerts: number;
  /** Start date recorded on each confirmed sale in the window: date -> sales */
  soldStartDates: { start: string; n: number }[];
};

export type LaunchClickRow = { page: string; label: string; what: string; offSaleOnly: boolean; counts: number[] };

export type LaunchHealth = {
  site: string;
  shortName: string;
  readAt: string;
  /** The spa's own day (its time zone): what "today" means to the contract check */
  spaToday: string;
  salesOpen: boolean;
  /** The website's staff login worked on this Mindbody site. Without it every Join button is hidden. */
  staffLogin: boolean;
  /** false when the analytics store is not configured (local): the counts below are then all zero */
  storeOk: boolean;
  plans: LaunchPlanStatus[];
  flags: LaunchFlag[];
  windows: LaunchWindow[];
  clicks: LaunchClickRow[];
  alerts: { at: string; kind: string; subject: string; lines: string[] }[];
};

// ---------------------------------------------------------------- 1) live sellability (pure)
export function launchPlanKeys(site: LaunchSite): LaunchPlanKey[] {
  return [...LAUNCH_TIER_KEYS, ...launchExtraPlans(site)];
}

export function launchPlanStatuses(site: LaunchSite, checks: LiveLaunchChecks): LaunchPlanStatus[] {
  return launchPlanKeys(site).map((plan) => {
    const { contractId, price } = launchPlanPrice(site, plan)!;
    const base = { plan, label: LAUNCH_PLAN_LABELS[plan], contractId, price, configOpens: launchPlanOpens(site, plan) };
    const c = checks[plan];
    if (!c) return { ...base, sellable: false, reason: "missing", detail: "no check ran for this plan" };
    if (!c.ok) return { ...base, sellable: false, reason: c.reason, detail: c.detail };
    return {
      ...base,
      sellable: true,
      startDate: c.contract.startDate,
      nextCharge: monthAfter(c.contract.startDate),
      fixedStart: c.contract.fixedStart,
      hasTerms: Boolean(c.contract.terms),
    };
  });
}

/** Flags that come from the live check and lib/launchSites.ts alone. */
export function launchConfigFlags(site: LaunchSite, plans: LaunchPlanStatus[], staffLogin: boolean): LaunchFlag[] {
  const flags: LaunchFlag[] = [];
  const open = site.founding.salesOpen;
  if (!open) flags.push({ level: "note", text: "The sales switch (founding.salesOpen in lib/launchSites.ts) is off: the pages show the interest form, not Join buttons." });
  const unreachable = plans.length > 0 && plans.every((p) => p.reason === "unreachable");
  if (unreachable) {
    flags.push({
      level: open ? "warn" : "note",
      text: `Mindbody did not answer the contract read just now (${plans[0].detail}). Nothing can be said about the plans until it does. Reload in a minute; if it keeps failing, guests cannot join.`,
    });
  } else {
    if (!staffLogin)
      flags.push({
        level: open ? "alarm" : "note",
        text: `The website's staff login did not work on this Mindbody site (${site.siteId}). Every Join button is hidden and no sale can go through until it does.`,
      });
    for (const p of plans.filter((x) => !x.sellable))
      flags.push({
        level: open ? "alarm" : "note",
        text: `${p.label} (contract ${p.contractId}) is OFF SALE${open ? " while sales are open" : ""}: ${REFUSAL_WORDS[p.reason ?? ""] ?? p.reason}. ${p.detail ?? ""}`.trim(),
      });
  }
  const live = plans.filter((p) => p.sellable);
  for (const p of live) {
    if (!p.fixedStart)
      flags.push({
        level: "warn",
        text: `${p.label} starts the day it is bought (Mindbody has no future start date on contract ${p.contractId}). Expected only once the spa is open.`,
      });
    if (!p.hasTerms) flags.push({ level: "note", text: `${p.label}: contract ${p.contractId} has no agreement text in Mindbody, so the checkout shows none.` });
    if (p.configOpens && p.fixedStart && p.startDate && p.startDate !== p.configOpens)
      flags.push({
        level: "warn",
        text:
          `${p.label}: Mindbody starts it ${p.startDate}, but \`opens\` in lib/launchSites.ts is ${p.configOpens}. ` +
          (p.configOpens < p.startDate
            ? `From ${p.configOpens} the site would also accept this contract billed "on the sale date", before the real start. Set \`opens\` to ${p.startDate}.`
            : `Set \`opens\` to ${p.startDate} so the two agree.`),
      });
  }
  const tiers = live.filter((p) => (LAUNCH_TIER_KEYS as string[]).includes(p.plan));
  const tierStarts = [...new Set(tiers.map((p) => p.startDate))];
  if (tierStarts.length > 1)
    flags.push({ level: "warn", text: `The founding tiers do not start on the same day in Mindbody: ${tiers.map((p) => `${p.plan} ${p.startDate}`).join(", ")}.` });
  const founding = tierStarts.length === 1 ? tierStarts[0] : undefined;
  for (const p of live.filter((x) => !(LAUNCH_TIER_KEYS as string[]).includes(x.plan)))
    if (founding && p.startDate && p.startDate !== founding)
      flags.push({
        level: "note",
        text: `${p.label} starts ${p.startDate}; the founding memberships start ${founding}. An open question for the owner, not an error by itself: each is what its own contract says in Mindbody.`,
      });
  return flags;
}

// ---------------------------------------------------------------- 3) entry points
/** Buttons that lead into a launch site's membership checkout. Pages keyed off `/locations/<site>/`. */
const ENTRY_POINTS: { page: string; label: string; what: string; offSaleOnly?: boolean }[] = [
  { page: "/", label: "um-loc-pick-spa", what: "Location page: Choose your membership, Massage & Facial card" },
  { page: "/", label: "um-loc-pick-aescape", what: "Location page: Choose your membership, Aescape card" },
  { page: "/", label: "um-loc-pick-remedy", what: "Location page: Choose your membership, Remedy Room card" },
  { page: "/", label: "um-coming-aescape", what: "Location page: Aescape card under What's coming" },
  { page: "/", label: "um-hero-founding", what: "Location page: founding button at the top" },
  { page: "/founding-membership/", label: "um-pick-spa", what: "Founding page: Massage & Facial card" },
  { page: "/founding-membership/", label: "um-pick-aescape", what: "Founding page: Aescape card" },
  { page: "/founding-membership/", label: "um-pick-remedy", what: "Founding page: Remedy Room card" },
  { page: "/founding-membership/", label: "um-pick-back", what: "Founding page: back up to the cards" },
  { page: "/founding-membership/", label: "founding-tier-essential", what: "Founding page: Join Essential" },
  { page: "/founding-membership/", label: "founding-tier-premier", what: "Founding page: Join Premier" },
  { page: "/founding-membership/", label: "founding-tier-ultimate", what: "Founding page: Join Ultimate" },
  { page: "/founding-membership/", label: "remedy-section-join", what: "Founding page: Join the Remedy Room membership" },
  { page: "/founding-membership/", label: "aescape-section-join", what: "Founding page: Join the Aescape membership" },
  { page: "/founding-membership/", label: "aescape-section-learn", what: "Founding page: link to the Aescape page" },
  { page: "/membership/", label: "um-membership-page-aescape", what: "Membership page: Aescape line" },
  { page: "/membership/", label: "um-membership-page-founding", what: "Membership page: founding button" },
  { page: "/aescape/", label: "aescape-union-market", what: "Aescape page: Union Market membership line" },
  // Drawn INSTEAD of a Join button when the live check says a plan is off sale. Any click means a guest saw that.
  // founding-tier-reserve is the "Not ready today? Leave your name" link under the tiers, drawn ALWAYS
  // (fixed 12/16/2026: it was listed as off-sale only, so a normal click raised a false CHECK).
  { page: "/founding-membership/", label: "founding-tier-reserve", what: "Founding page: Not ready today? Leave your name" },
  { page: "/founding-membership/", label: "founding-tier-essential-unavailable", what: "Founding page: Reserve, shown in place of Join Essential", offSaleOnly: true },
  { page: "/founding-membership/", label: "founding-tier-premier-unavailable", what: "Founding page: Reserve, shown in place of Join Premier", offSaleOnly: true },
  { page: "/founding-membership/", label: "founding-tier-ultimate-unavailable", what: "Founding page: Reserve, shown in place of Join Ultimate", offSaleOnly: true },
  { page: "/founding-membership/", label: "remedy-section-reserve", what: "Founding page: Reserve, shown in place of the Remedy Room Join", offSaleOnly: true },
  { page: "/founding-membership/", label: "aescape-section-reserve", what: "Founding page: Reserve, shown in place of the Aescape Join", offSaleOnly: true },
];
const entryPage = (site: LaunchSite, page: string) => (page === "/aescape/" ? page : `/locations/${site.key}${page}`);

// ---------------------------------------------------------------- 2) the stored counts (pure shaping)
export type LaunchDay = {
  day: string;
  steps: Record<string, number>;
  clicks: Record<string, number>;
  shown: Record<string, number>;
  ledger: LedgerRow[];
};
const FUNNEL_STEPS = ["opened", "payment", "review", "joined"] as const;
/** key for one unique-guest count: `<window days>|<plan>|<step>` */
export const uniqueKey = (days: number, plan: string, step: string) => `${days}|${plan}|${step}`;

/** The HyperLogLog keys to union for each unique-guest number (only days where that step was recorded). */
export function launchUniqueQueries(site: LaunchSite, perDay: LaunchDay[]): { key: string; hll: string[] }[] {
  const out: { key: string; hll: string[] }[] = [];
  for (const days of LAUNCH_HEALTH_WINDOWS)
    for (const plan of launchPlanKeys(site))
      for (const step of FUNNEL_STEPS) {
        const hll = perDay
          .slice(-days)
          .filter((d) => d.steps[`membership|${site.key}|${step}|${plan}`])
          .map((d) => `${OPS_PREFIX}sv:${d.day}:membership:${site.key}:${step}:${plan}`);
        if (hll.length) out.push({ key: uniqueKey(days, plan, step), hll });
      }
  return out;
}

export function launchWindows(
  site: LaunchSite,
  perDay: LaunchDay[],
  uniques: Record<string, number>,
  alerts: { at: string; kind: string }[]
): LaunchWindow[] {
  const plans = launchPlanKeys(site);
  return LAUNCH_HEALTH_WINDOWS.map((days) => {
    const win = perDay.slice(-days);
    const from = win[0]?.day ?? "";
    const to = win[win.length - 1]?.day ?? "";
    const times = (flow: string, step: string, variant?: string) =>
      win.reduce((n, d) => {
        for (const [k, v] of Object.entries(d.steps)) {
          const [f, l, s, vr] = k.split("|");
          if (f === flow && l === site.key && s === step && (variant === undefined || vr === variant)) n += v;
        }
        return n;
      }, 0);
    const sales = win.flatMap((d) => d.ledger).filter((row) => row.flow === "membership" && row.location === site.key);
    const funnel = plans.map((plan): LaunchFunnelRow => {
      const mine = sales.filter((row) => row.item === plan);
      return {
        plan,
        label: LAUNCH_PLAN_LABELS[plan],
        opened: uniques[uniqueKey(days, plan, "opened")] || 0,
        card: uniques[uniqueKey(days, plan, "payment")] || 0,
        review: uniques[uniqueKey(days, plan, "review")] || 0,
        joinedBrowser: uniques[uniqueKey(days, plan, "joined")] || 0,
        joinTaps: times("checkout", "submit", plan),
        offSale: times("checkout", "off-sale", plan),
        from: {
          founding: times("checkout", "from-founding", plan),
          location: times("checkout", "from-location", plan),
          membership: times("checkout", "from-membership", plan),
          other: times("checkout", "from-direct", plan) + times("checkout", "from-other", plan),
        },
        confirmed: mine.length,
        value: mine.reduce((n, row) => n + (typeof row.value === "number" ? row.value : 0), 0),
      };
    });
    const failed = new Map<string, number>();
    const messages = new Map<string, number>();
    for (const d of win) {
      for (const [k, v] of Object.entries(d.steps)) {
        const [f, l, s, vr] = k.split("|");
        if (f === "checkout" && l === site.key && s === "join-failed") failed.set(vr, (failed.get(vr) || 0) + v);
      }
      for (const [k, v] of Object.entries(d.shown)) {
        const [f, l, s, vr, ...rest] = k.split("|");
        if (f === "membership" && l === site.key) {
          const key = `${s}|${vr}|${rest.join("|")}`;
          messages.set(key, (messages.get(key) || 0) + v);
        }
      }
    }
    const starts = new Map<string, number>();
    for (const row of sales) {
      const s = typeof row.extra?.start === "string" ? row.extra.start : "(not recorded)";
      starts.set(s, (starts.get(s) || 0) + 1);
    }
    const denverDay = (iso: string) => opsDay(Date.parse(iso));
    return {
      days,
      from,
      to,
      funnel,
      joinFailed: [...failed].map(([reason, n]) => ({ reason, n })).sort((a, b) => b.n - a.n),
      messages: [...messages]
        .map(([k, n]) => {
          const [step, plan, ...rest] = k.split("|");
          return { step, plan: plan === "-" ? "" : plan, message: rest.join("|"), n };
        })
        .sort((a, b) => b.n - a.n),
      refusalAlerts: alerts.filter((a) => isRefusalAlert(site, a.kind) && denverDay(a.at) >= from && denverDay(a.at) <= to).length,
      soldStartDates: [...starts].map(([start, n]) => ({ start, n })).sort((a, b) => a.start.localeCompare(b.start)),
    };
  });
}

/** The two alerts the purchase route raises when it refuses a launch-site sale. */
export const isRefusalAlert = (site: LaunchSite, kind: string) => kind === `founding-contract:${site.key}` || kind === `founding-total:${site.key}`;

/**
 * Each launch site's own data-track prefix. ENTRY_POINTS is written with Union Market's "um-"; a
 * site's buttons carry its own (Knox/Henderson "kh-", since 12/28/2026). Labels without it
 * (founding-tier-*, remedy-section-*) are shared by every site.
 */
const TRACK_PREFIX: Record<string, string> = { "union-market": "um", "knox-henderson": "kh" };
const siteLabel = (site: LaunchSite, label: string) => label.replace(/^um-/, `${TRACK_PREFIX[site.key] ?? "um"}-`);

export function launchClicks(site: LaunchSite, perDay: LaunchDay[]): LaunchClickRow[] {
  // A spa that sells no Aescape membership has no Aescape buttons: leave those rows out.
  // The /aescape/ page's line links to Union Market only, so its row belongs to Union Market.
  const points = (site.aescape ? ENTRY_POINTS : ENTRY_POINTS.filter((e) => !/aescape/.test(e.label))).filter(
    (e) => e.page !== "/aescape/" || site.key === "union-market"
  );
  return points.map((p) => {
    const e = { ...p, label: siteLabel(site, p.label), what: site.key === "union-market" ? p.what : p.what.replace(/Union Market/g, site.place) };
    const page = entryPage(site, e.page);
    const counts = LAUNCH_HEALTH_WINDOWS.map((days) =>
      perDay.slice(-days).reduce((n, d) => {
        for (const [k, v] of Object.entries(d.clicks)) {
          // loc|page|type|target|label
          const parts = k.split("|");
          if (parts[1] === page && parts[parts.length - 1] === e.label) n += v;
        }
        return n;
      }, 0)
    );
    return { page, label: e.label, what: e.what, offSaleOnly: Boolean(e.offSaleOnly), counts };
  });
}

/** Flags that come from the stored counts. */
export function launchActivityFlags(windows: LaunchWindow[], clicks: LaunchClickRow[]): LaunchFlag[] {
  const flags: LaunchFlag[] = [];
  const week = windows.find((w) => w.days === 7);
  const month = windows.find((w) => w.days === 28) ?? windows[windows.length - 1];
  if (week?.refusalAlerts)
    flags.push({ level: "alarm", text: `The checkout refused ${week.refusalAlerts} sale${week.refusalAlerts === 1 ? "" : "s"} in the last 7 days because Mindbody's contract or total did not match the page. See the alerts below.` });
  for (const f of month?.funnel ?? []) {
    const span = `the last ${month!.days} days`;
    if (f.offSale) flags.push({ level: "warn", text: `${f.label}: a guest tapped Join and was told the plan is not on sale ${f.offSale} time${f.offSale === 1 ? "" : "s"} in ${span}.` });
    if (f.joinTaps > 0 && f.confirmed === 0)
      flags.push({ level: "warn", text: `${f.label}: Join was tapped ${f.joinTaps} time${f.joinTaps === 1 ? "" : "s"} in ${span} and no sale was confirmed. Check "Why a join did not go through".` });
    else if (f.opened >= STARTED_NONE_JOINED_MIN && f.confirmed === 0)
      flags.push({ level: "note", text: `${f.label}: ${f.opened} guests opened its checkout in ${span} and none joined.` });
    if (f.joinedBrowser > f.confirmed)
      flags.push({
        level: "warn",
        text: `${f.label}: ${f.joinedBrowser} guests reached the welcome screen in ${span} but the server ledger has ${f.confirmed} confirmed sale${f.confirmed === 1 ? "" : "s"}. A sale may be missing from the ledger (and from Atlas).`,
      });
  }
  const seenOffSale = clicks.filter((c) => c.offSaleOnly && c.counts[0] > 0);
  if (seenOffSale.length)
    flags.push({
      level: "warn",
      text: `Guests clicked a Reserve button that is only drawn when a plan is off sale (or the live check has not answered yet), ${seenOffSale.reduce((n, c) => n + c.counts[0], 0)} time(s) in the last ${LAUNCH_HEALTH_WINDOWS[0]} days: ${seenOffSale.map((c) => c.label).join(", ")}.`,
    });
  if ((month?.soldStartDates.length ?? 0) > 1)
    flags.push({
      level: "note",
      text:
        `Sales in the last ${month!.days} days were made with different start dates (${month!.soldStartDates.map((s) => `${s.start}: ${s.n}`).join(", ")}): the contract's date was moved in Mindbody between them. ` +
        "This panel cannot see whether the earlier members' start and next-charge dates were moved too. Check their contracts in Mindbody.",
    });
  return flags;
}

// ---------------------------------------------------------------- the read
const asHash = (raw: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) for (const [k, v] of Object.entries(raw)) out[k] = Number(v) || 0;
  return out;
};

async function readStore(site: LaunchSite) {
  const { url, token } = opsRedisSettings();
  const range = dayRange(opsDay(), Math.max(...LAUNCH_HEALTH_WINDOWS));
  const blank: LaunchDay[] = range.map((day) => ({ day, steps: {}, clicks: {}, shown: {}, ledger: [] }));
  if (!url || !token) return { storeOk: false, perDay: blank, uniques: {} as Record<string, number>, alerts: [] as LaunchHealth["alerts"] };
  const r = new Redis({ url, token });
  const kinds = ["steps", "clicks", "shown"] as const;
  const p = r.pipeline();
  for (const d of range) {
    for (const k of kinds) p.hgetall(`${OPS_PREFIX}${k}:${d}`);
    p.lrange(`${OPS_PREFIX}ledger:${d}`, 0, 499);
  }
  p.lrange(`${OPS_PREFIX}alerts`, 0, 199);
  const res = (await p.exec()) as unknown[];
  const parse = <T,>(list: unknown): T[] =>
    (Array.isArray(list) ? list : []).flatMap((item) => {
      try {
        return [(typeof item === "string" ? JSON.parse(item) : item) as T];
      } catch {
        return [];
      }
    });
  const perDay: LaunchDay[] = range.map((day, i) => ({
    day,
    steps: asHash(res[i * 4]),
    clicks: asHash(res[i * 4 + 1]),
    shown: asHash(res[i * 4 + 2]),
    // Only what the panel uses: no attribution, no buyer hash
    ledger: parse<LedgerRow>(res[i * 4 + 3])
      .filter((row) => row && row.flow === "membership" && row.location === site.key)
      .map((row) => ({ at: row.at, flow: row.flow, location: row.location, item: row.item, value: row.value, extra: typeof row.extra?.start === "string" ? { start: row.extra.start } : undefined })),
  }));
  const alerts = parse<LaunchHealth["alerts"][number]>(res[range.length * 4]).filter((a) => a && isRefusalAlert(site, String(a.kind)));
  const queries = launchUniqueQueries(site, perDay);
  const uniques: Record<string, number> = {};
  if (queries.length) {
    const q = r.pipeline();
    for (const x of queries) q.pfcount(...(x.hll as [string, ...string[]]));
    const counts = (await q.exec()) as unknown[];
    queries.forEach((x, i) => (uniques[x.key] = Number(counts[i]) || 0));
  }
  return { storeOk: true, perDay, uniques, alerts };
}

const cache = new Map<string, { at: number; health: LaunchHealth }>();
const TTL_MS = 5 * 60 * 1000;

/**
 * The whole panel for one launch site, or null for an unknown one. Kept 5 minutes per server
 * instance (`fresh` skips that): the dashboard's Today view reloads every minute, and this is two
 * Mindbody reads plus about 150 Redis reads.
 */
export async function launchHealth(siteKey: string, fresh = false): Promise<LaunchHealth | null> {
  const site = getLaunchSite(siteKey);
  if (!site) return null;
  const hit = cache.get(site.key);
  if (!fresh && hit && Date.now() - hit.at < TTL_MS) return hit.health;

  const token = await getMindbodyStaffToken(site.siteId).catch(() => null);
  const [checks, store] = await Promise.all([
    liveFoundingContracts(site, token),
    readStore(site).catch(() => ({ storeOk: false, perDay: [] as LaunchDay[], uniques: {} as Record<string, number>, alerts: [] as LaunchHealth["alerts"] })),
  ]);
  const plans = launchPlanStatuses(site, checks);
  const windows = launchWindows(site, store.perDay, store.uniques, store.alerts);
  const clicks = launchClicks(site, store.perDay);
  const order = { alarm: 0, warn: 1, note: 2 };
  const health: LaunchHealth = {
    site: site.key,
    shortName: site.shortName,
    readAt: new Date().toISOString(),
    spaToday: launchToday(site),
    salesOpen: site.founding.salesOpen,
    staffLogin: Boolean(token),
    storeOk: store.storeOk,
    plans,
    flags: [...launchConfigFlags(site, plans, Boolean(token)), ...(store.storeOk ? launchActivityFlags(windows, clicks) : [])].sort((a, b) => order[a.level] - order[b.level]),
    windows,
    clicks,
    alerts: store.alerts.slice(0, 10),
  };
  // Keep a good Mindbody answer only, so a hiccup is retried on the next load
  if (plans.some((p) => p.reason !== "unreachable")) cache.set(site.key, { at: Date.now(), health });
  return health;
}
