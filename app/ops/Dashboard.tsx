// The dashboard's screen, laid out like the Spavia site monitor (spavia-website src/app/ops/Dashboard.tsx)
// in Sway's colors. Everything here is drawn from the report the page reads; nothing in this file
// talks to Redis or Mindbody.
import type { LedgerRow, OpsReport, OpsTrend } from "@/lib/ops/report";
import { FLOW_NAMES, LOCATION_NAMES, itemLabel, variantLabel } from "@/lib/ops/labels";
import OpsControls from "./OpsControls";
import type { LaunchHealth } from "@/lib/ops/launchHealth";
import LaunchHealthPanel, { launchHealthLine } from "./LaunchHealthPanel";
import GiftLookupPanel from "./GiftLookupPanel";

const STEP_NAMES: Record<string, Record<string, string>> = {
  service: {
    welcome: "Opened booking",
    category: "Massage or facial",
    treatment: "Treatment",
    boosts: "Boosts",
    time: "Time",
    account: "Email / account",
    name: "Name & phone",
    confirm: "Review",
    booking: "Tapped Book",
    done: "Booked",
  },
  aescape: { select: "Session", time: "Time", email: "Email", name: "Name & phone", card: "Card", confirm: "Review", booking: "Tapped Book", done: "Booked" },
  remedy_room: { select: "Opened booking", email: "Email", name: "Name & phone", card: "Card", confirm: "Review", booking: "Tapped Book", done: "Booked" },
  remedy_lounge: { select: "Opened booking", sauna: "Sauna add-on", email: "Email", name: "Name & phone", card: "Card", confirm: "Review", booking: "Tapped Book", done: "Booked" },
  // The checkout page's screens (11/23/2026). "already" and "confirm" are the old pop-up's names.
  membership: {
    opened: "Opened checkout",
    plan: "Plan",
    email: "Email",
    code: "Code",
    already: "Already a member (stopped)",
    member: "Already a member (stopped)",
    details: "Details",
    payment: "Card",
    confirm: "Review",
    review: "Review",
    done: "Joined",
    joined: "Joined",
    "from-booking": "Came from booking",
    "joined-from-booking": "Joined, came from booking",
    "from-founding": "Opened founding checkout",
    "founding-joined": "Founding joined",
  },
  maven: { session: "Session", time: "Time", email: "Email", card: "Card", confirm: "Review", booking: "Tapped Book", done: "Booked" },
};
// Screens only some guests see (saved email, members, optional add-ons); drawn quietly and left out of the drop-off
const SIDE_STEPS = new Set([
  "service:account",
  "service:name",
  "aescape:email",
  "aescape:name",
  "aescape:card",
  "remedy_room:email",
  "remedy_room:name",
  "remedy_room:card",
  "remedy_lounge:sauna",
  "remedy_lounge:email",
  "remedy_lounge:name",
  "remedy_lounge:card",
  "maven:email",
  "maven:card",
  "membership:code",
  "membership:already",
]);
const BOOKING_FLOWS = ["service", "aescape", "remedy_room", "remedy_lounge", "maven"];
// Things that happen to some guests inside a booking flow (lib/ops/client.ts useBookingDetail, and the
// "Become a member" taps). Side rows on every booking card, never part of the drop-off.
const BOOKING_DETAIL: Record<string, string> = {
  "join-welcome": "Tapped Become a member",
  "join-click": "Tapped Join membership",
  "guest-new": "New guest (no account)",
  "card-needed": "Has an account, no card",
  "member-found": "Member found",
  "member-missing": "Member not found",
  accounts: "Choose account",
  "card-on-file": "Card on file",
  "card-new": "Entered a new card",
  "book-failed": "Didn't go through",
  "sauna-failed": "Sauna add-on didn't take",
  "already-booked": "Already had a visit then",
  "late-call-shown": "Saw \"closer to closing? call us\"",
  "late-call-tap": "Tapped to call for a late visit",
  "typo-shown": "Email typo hint shown",
  "typo-held": "Typo hint stopped Continue once",
  "typo-used": "Took the suggested email",
  back: "Went back a screen",
  "waitlist-offered": "Saw the waitlist offer",
  "waitlist-start": "Started the waitlist",
  "wl-account": "Waitlist: email",
  "wl-name": "Waitlist: name",
  "wl-confirm": "Waitlist: review",
  "wl-booking": "Waitlist: tapped Join",
  waitlisted: "Joined the waitlist",
};
const stepName = (flow: string, step: string) => STEP_NAMES[flow]?.[step] || (BOOKING_FLOWS.includes(flow) ? BOOKING_DETAIL[step] : "") || step;
const isSide = (flow: string, step: string) => SIDE_STEPS.has(`${flow}:${step}`) || (BOOKING_FLOWS.includes(flow) && step in BOOKING_DETAIL);

// Membership checkout detail (flow "checkout", app/components/MembershipCheckout.tsx): event → plain label
const CHECKOUT_GROUPS: { title: string; steps: [string, string][] }[] = [
  {
    title: "Button that opened the checkout",
    steps: [
      ["from-hero", "Top of the page"],
      ["from-tier", "A tier card"],
      ["from-card", "A membership card"],
      ["from-compare", "Compare section"],
      ["from-final", "Bottom of the page"],
      ["from-sticky", "Sticky bar (phones)"],
      ["from-bar", "Member bar"],
      ["from-founding", "Founding page"],
      ["from-membership", "Membership page"],
      ["from-offer", "Offers page"],
      ["from-location", "Location page"],
      ["from-booking", "Booking flow"],
      ["from-other", "Somewhere else"],
      ["from-direct", "Direct link (no button)"],
    ],
  },
  {
    title: "Who they are",
    steps: [
      ["guest-new", "New guest (no account)"],
      ["guest-returning", "Has an account"],
      ["already-member", "Already a member"],
      ["already-book", "Already a member: went to book"],
      ["already-continue", "Already a member: bought another anyway"],
    ],
  },
  {
    title: "Email code",
    steps: [
      ["code-sent", "Code sent"],
      ["code-resent", "Asked for a new code"],
      ["code-wrong", "Wrong code entered"],
      ["code-ok", "Code accepted"],
      ["email-change", "Went back to change email"],
      ["session-expired", "Confirmation expired, started over"],
    ],
  },
  {
    title: "Card",
    steps: [
      ["card-on-file", "Used the card on file"],
      ["account-created", "New account + card saved"],
      ["card-saved", "Card saved"],
      ["card-invalid", "Card form filled in wrong"],
      ["card-rejected", "Mindbody rejected the card"],
      ["card-change", "Chose a different card at review"],
    ],
  },
  {
    title: "Review and join",
    steps: [
      ["plan-change-open", "Tapped Change plan"],
      ["plan-switch", "Switched plan"],
      ["terms-open", "Opened the agreement"],
      ["agree-checked", "Ticked the agreement"],
      ["submit", "Tapped Join"],
      ["declined", "Card declined at join"],
      ["off-sale", "Plan not on sale (refused)"],
      ["uncertain", "Not confirmed yet"],
    ],
  },
];
const CHECKOUT_SCREENS: [string, string][] = [
  ["plan", "Plan"],
  ["email", "Email"],
  ["code", "Code"],
  ["member", "Already a member"],
  ["details", "Details"],
  ["payment", "Card"],
  ["review", "Review"],
];
const TIME_BUCKETS: [string, string][] = [
  ["under-10s", "Under 10s"],
  ["10-30s", "10–30s"],
  ["30-60s", "30–60s"],
  ["1-3m", "1–3 min"],
  ["over-3m", "Over 3 min"],
];
const JOIN_FAIL: Record<string, string> = {
  card_failed: "Card declined",
  no_card: "No card on file",
  off_sale: "Plan not on sale",
  in_progress: "Second tap while joining",
  uncertain: "Mindbody didn't confirm",
  other: "Other",
};

const time = (iso: unknown) =>
  new Date(String(iso)).toLocaleTimeString("en-US", { timeZone: "America/Denver", hour: "numeric", minute: "2-digit", second: "2-digit" });
const mtDay = (iso: unknown) => new Date(String(iso)).toLocaleDateString("en-CA", { timeZone: "America/Denver" });
const shortTime = (iso: unknown) =>
  new Date(String(iso)).toLocaleTimeString("en-US", { timeZone: "America/Denver", hour: "numeric", minute: "2-digit" });
const prettyDay = (day: string, opts: Intl.DateTimeFormatOptions = { weekday: "long", month: "long", day: "numeric" }) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const fmt = (n: number) => n.toLocaleString("en-US");
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");
const locName = (l: string) => LOCATION_NAMES[l] ?? l;
const touch = (row: LedgerRow) => {
  const t = row.last ?? row.first;
  return t ? `${t.source} / ${t.medium}${t.campaign ? ` · ${t.campaign}` : ""}` : "direct / untagged";
};

const card = "rounded-2xl border border-[#e7e1d6] bg-white shadow-[0_1px_2px_rgba(36,40,35,0.04)]";
const th = "border-b border-[#ece7dd] px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8a8478]";
const td = "border-b border-[#f1ede5] px-3 py-2 align-top text-sm";

function Panel({ title, note, children, right }: { title: string; note?: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className={`${card} p-5 sm:p-6`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-recoleta text-xl text-[#242823]">{title}</h2>
        {right}
      </div>
      {note && <p className="mt-1 text-sm text-[#7a756b]">{note}</p>}
      <div className="mt-4 overflow-x-auto">{children}</div>
    </section>
  );
}

/** A collapsed panel for detail you read now and then */
function Detail({ title, summary, children }: { title: string; summary?: string; children: React.ReactNode }) {
  return (
    <details className={`${card} group`}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 sm:px-6">
        <span>
          <span className="font-semibold text-[#242823]">{title}</span>
          {summary && <span className="ml-2 text-sm text-[#7a756b]">{summary}</span>}
        </span>
        <span aria-hidden="true" className="text-[#b38a5f] transition-transform group-open:rotate-90">›</span>
      </summary>
      <div className="overflow-x-auto px-5 pb-5 sm:px-6">{children}</div>
    </details>
  );
}

type FunnelRow = { label: string; n: number; side?: boolean; done?: boolean };

/** One funnel card: bars against the widest step, drop-off from the previous main step, side screens quiet. */
function FunnelCard({
  title,
  note,
  rows,
  confirmed,
  finish,
  finishLabel = "finish",
  children,
}: {
  title: string;
  note?: string;
  rows: FunnelRow[];
  confirmed?: { n: number; value: number };
  finish: string;
  finishLabel?: string;
  children?: React.ReactNode;
}) {
  const top = Math.max(0, ...rows.map((x) => x.n));
  let prev: number | undefined;
  return (
    <section className={`${card} p-5`}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-recoleta text-lg">{title}</h2>
        <span className="text-sm tabular-nums text-[#7a756b]">{top ? `${finish} ${finishLabel}` : "no visits"}</span>
      </div>
      {note && <p className="text-xs text-[#7a756b]">{note}</p>}
      <ul className="mt-4 space-y-2">
        {rows.map((x) => {
          const lost = !x.side && prev !== undefined && prev > x.n ? prev - x.n : 0;
          if (!x.side) prev = x.n;
          return (
            <li key={x.label} className={x.side ? "pl-4" : ""}>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className={x.side ? "text-xs italic text-[#7a756b]" : ""}>{x.label}</span>
                <span className="tabular-nums">
                  {lost > 0 && <span className="mr-2 text-xs text-[#b4532a]">−{fmt(lost)}</span>}
                  <span className="font-semibold">{fmt(x.n)}</span>
                </span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-[#f0ebe2]">
                <div
                  className={`h-1.5 rounded-full ${x.side ? "bg-[#cfc6b6]" : x.done ? "bg-emerald-500" : "bg-[#b38a5f]"}`}
                  style={{ width: `${top ? (x.n / top) * 100 : 0}%` }}
                />
              </div>
            </li>
          );
        })}
        {confirmed && (
          <li>
            <div className="flex items-baseline justify-between gap-2 border-t border-[#ece7dd] pt-2 text-sm">
              <span className="font-semibold">Confirmed by Mindbody</span>
              <span className="tabular-nums">
                {confirmed.value > 0 && <span className="mr-2 text-xs text-[#7a756b]">{money(confirmed.value)}</span>}
                <span className="font-semibold text-[#1f5c35]">{fmt(confirmed.n)}</span>
              </span>
            </div>
          </li>
        )}
      </ul>
      {children}
    </section>
  );
}

function Options({ variants, verb }: { variants: { variant: string; first: number; done: number; completed: number }[]; verb: string }) {
  return (
    <details className="mt-4">
      <summary className="cursor-pointer text-sm font-semibold text-[#b38a5f]">By option picked ({variants.length})</summary>
      <ul className="mt-2 space-y-1 text-sm">
        {variants.map((v) => (
          <li key={v.variant} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate">{variantLabel(v.variant)}</span>
            <span className="shrink-0 tabular-nums text-[#7a756b]">
              {v.first} started · {v.done} done · <strong className="text-[#242823]">{v.completed}</strong> {verb}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Empty({ children = "None." }: { children?: React.ReactNode }) {
  return <p className="text-sm text-[#7a756b]">{children}</p>;
}

function Table({ head, rows, empty }: { head: string[]; rows: React.ReactNode[][]; empty?: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <table className="w-full">
      <thead>
        <tr>
          {head.map((h) => (
            <th key={h} className={th}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {r.map((c, j) => (
              <td key={j} className={`${td} ${typeof c === "number" ? "tabular-nums" : "break-words"}`}>
                {typeof c === "number" ? fmt(c) : c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Dashboard({
  report: r,
  trend,
  launch = [],
  launchUnread = [],
  giftLocs = [],
  day,
  today,
  days,
  loc,
  page,
  ranges,
  locs,
}: {
  report: OpsReport;
  trend: OpsTrend;
  /** Launch-site membership health (lib/ops/launchHealth.ts): always "now", whatever day is shown */
  launch?: LaunchHealth[];
  /** The locations that sell gift cards on the site, for the Gift cards lookup (app/ops/GiftLookupPanel.tsx) */
  giftLocs?: { slug: string; name: string }[];
  /** Launch sites whose health could not be read at all */
  launchUnread?: string[];
  day: string;
  today: string;
  days: number;
  loc: string;
  page: string;
  ranges: { days: number; label: string }[];
  locs: { slug: string; name: string }[];
}) {
  const link = (params: Record<string, string>) => {
    const q = new URLSearchParams(
      Object.entries({ to: day === today ? "" : day, days: days === 1 ? "" : String(days), loc, page, ...params }).filter(([, v]) => v)
    ).toString();
    return `/ops/${q ? `?${q}` : ""}`;
  };
  const isLive = day === today && days === 1;
  const flow = (f: string) => r.funnels.find((x) => x.flow === f);
  const completedOf = (fs: string[]) => r.completions.filter((c) => fs.includes(c.flow)).reduce((n, c) => n + c.n, 0);
  const bookings = completedOf(BOOKING_FLOWS);
  const memberships = completedOf(["membership"]);
  const leads = completedOf(["lead"]);
  const gifts = completedOf(["gift"]);
  // Completed value per flow, from the ledger's attribution rows (membership = monthly price, gift = amount paid)
  const valueOf = (f: string) => r.bySource.filter((x) => x.flow === f).reduce((n, x) => n + x.value, 0);
  const giftStep = (step: string) => flow("gift")?.steps.find((s) => s.step === step)?.visitors || 0;
  const started = BOOKING_FLOWS.reduce((n, f) => n + (flow(f)?.steps[0]?.visitors || 0), 0);
  const bookedValue = BOOKING_FLOWS.reduce((n, f) => n + (flow(f)?.bookedValue || 0), 0);
  const messages = r.shown.reduce((n, s) => n + s.n, 0);
  const serverErrors = r.serverErrors.reduce((n, e) => n + e.n, 0);
  // Alerts in the range shown (Mountain days)
  const rangeAlerts = r.alerts.filter((a) => {
    const d = mtDay(a.at);
    return d >= r.range.from && d <= day;
  });
  const stageOf = (step: string) => BOOKING_FLOWS.reduce((n, f) => n + (flow(f)?.steps.find((s) => s.step === step)?.visitors || 0), 0);
  const stepOf = (f: string, step: string) => flow(f)?.steps.find((s) => s.step === step)?.visitors || 0;
  // Aescape, the Remedy Room, the Remedy Lounge and the Maven page sell one thing: opening them IS choosing the treatment
  const singleProductStarts = ["aescape", "remedy_room", "remedy_lounge", "maven"].reduce((n, f) => n + (flow(f)?.steps[0]?.visitors || 0), 0);
  const memberStep = (step: string) => flow("membership")?.steps.find((s) => s.step === step)?.visitors || 0;
  // Detail events from the checkout page (flow "checkout"): guests who hit one, and how often each happened
  const checkoutGuests = (step: string) => flow("checkout")?.steps.find((s) => s.step === step)?.visitors || 0;
  const checkoutCount = (step: string, variant?: string) =>
    r.checkout.filter((x) => x.step === step && (variant === undefined || x.variant === variant)).reduce((n, x) => n + x.n, 0);
  const checkoutVariants = (step: string) => r.checkout.filter((x) => x.step === step && x.n > 0).sort((a, b) => b.n - a.n);
  // The checkout page reports "opened"; the old pop-up's first screen was its email screen
  const memberOpened = Math.max(memberStep("opened"), memberStep("email"));
  const memberJoined = Math.max(memberStep("joined"), memberStep("done"));
  // Page visitors are unique per page; a guest who opens two of these pages counts twice
  const membershipPageVisitors = r.pages.filter((p) => /\/(founding-)?membership\/$/.test(p.page)).reduce((n, p) => n + p.visitors, 0);
  const giftPageVisitors = r.pages.filter((p) => /gift-cards\/$/.test(p.page)).reduce((n, p) => n + p.visitors, 0);
  const giftTaps = r.clickTypes.find((c) => c.type === "gift_card_purchase")?.n || 0;
  const treatmentFlows = r.funnels.filter((f) => BOOKING_FLOWS.includes(f.flow) && f.steps.length);
  const notConfirmed = BOOKING_FLOWS.reduce((n, f) => {
    const x = flow(f);
    const tapped = x?.steps.find((s) => s.step === "booking")?.visitors || 0;
    return n + Math.max(0, tapped - (x?.completed || 0));
  }, 0);
  const launchLines = launch.map(launchHealthLine);
  const issues =
    serverErrors + r.gifts.settling + r.gifts.emailsPending + rangeAlerts.filter((a) => !/settled, nothing to do/i.test(a.subject)).length + notConfirmed +
    launchLines.reduce((n, l) => n + l.alarms, 0);

  // The 14-day bars: completed bookings by height, the day's numbers on hover, each one opens its day
  const peak = Math.max(1, ...trend.map((t) => t.bookings));
  const yesterday = trend.length > 1 ? trend[trend.length - 2] : undefined;
  const topValue = Math.max(1, ...r.byLocation.map((x) => x.bookedValue));
  const rangeLabel = days === 1 ? prettyDay(day) : `${prettyDay(r.range.from, { month: "short", day: "numeric" })} – ${prettyDay(day, { month: "short", day: "numeric" })}`;
  const when = days === 1 ? (day === today ? "today" : "that day") : `these ${days} days`;

  return (
    <div className="ops-monitor min-h-screen bg-[#f4f1ea] pb-16 text-[#242823]">
      {/* ===== Header: status, pickers, the 14-day bars ===== */}
      <div className="bg-[#1d201c] pt-14 text-white">
        <div className="mx-auto max-w-7xl px-4 pb-6 pt-8 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.25em] text-[#d4b48c]">
                {isLive ? (
                  <>
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                    </span>
                    Live · updated {time(new Date().toISOString())} MT
                  </>
                ) : (
                  <>{days === 1 ? "Past day" : `${days} days`} · read {time(new Date().toISOString())} MT</>
                )}
              </p>
              <h1 className="mt-2 font-recoleta text-3xl sm:text-4xl">{rangeLabel}</h1>
              <p className="mt-1 text-sm text-white/60">
                Site monitor ·{" "}
                {loc ? (
                  <>
                    showing <span className="text-white">{loc}</span> ·{" "}
                    <a className="underline decoration-white/30 underline-offset-2 hover:text-white" href={link({ loc: "" })}>
                      all spas
                    </a>
                  </>
                ) : (
                  "all spas"
                )}
                {page ? (
                  <>
                    {" "}· clicks on <span className="text-white">{page}</span>
                  </>
                ) : null}
              </p>
            </div>
            <OpsControls day={day} today={today} days={days} loc={loc} ranges={ranges} locs={locs} />
          </div>

          <div className="mt-8">
            <div className="flex items-baseline justify-between text-[11px] uppercase tracking-[0.2em] text-white/45">
              <span>Bookings, last 14 days</span>
              <span className="hidden sm:inline">Tap a day to open it</span>
            </div>
            <ol className="mt-3 grid h-36 items-end gap-1.5 sm:gap-2" style={{ gridTemplateColumns: `repeat(${trend.length}, minmax(0, 1fr))` }}>
              {trend.map((t) => {
                const selected = t.day === day && days === 1;
                return (
                  <li key={t.day} className="flex h-full flex-col justify-end">
                    <a
                      href={link({ to: t.day === today ? "" : t.day, days: "" })}
                      title={`${prettyDay(t.day, { weekday: "short", month: "short", day: "numeric" })}: ${t.bookings} bookings · ${money(t.bookedValue)} booked · ${t.memberships} memberships · ${t.leads} leads`}
                      aria-current={selected ? "date" : undefined}
                      className="group flex h-full flex-col items-center justify-end gap-1"
                    >
                      <span className={`text-[10px] tabular-nums ${selected ? "text-white" : "text-white/0 group-hover:text-white/70"}`}>{t.bookings}</span>
                      <span
                        className={`w-full rounded-t-md transition-colors ${selected ? "bg-[#d4b48c]" : t.bookings ? "bg-white/25 group-hover:bg-white/45" : "bg-white/10"}`}
                        style={{ height: `${Math.max(4, (t.bookings / peak) * 100)}%` }}
                      />
                    </a>
                  </li>
                );
              })}
            </ol>
            <ol className="mt-2 grid gap-1.5 sm:gap-2" style={{ gridTemplateColumns: `repeat(${trend.length}, minmax(0, 1fr))` }}>
              {trend.map((t) => (
                <li key={t.day} className={`text-center text-[10px] leading-tight ${t.day === day && days === 1 ? "font-semibold text-[#d4b48c]" : "text-white/45"}`}>
                  <span className="block">{prettyDay(t.day, { weekday: "narrow" })}</span>
                  <span className="block tabular-nums">{Number(t.day.slice(8))}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl space-y-6 px-4 sm:px-6">
        {/* ===== Health ===== */}
        <div
          className={`-mt-px flex flex-wrap items-center gap-x-6 gap-y-2 rounded-b-2xl px-5 py-3 text-sm ${
            issues ? "bg-[#fbe9e4] text-[#8a2b17]" : "bg-[#e5f2e9] text-[#1f5c35]"
          }`}
        >
          <span className="font-semibold">{issues ? "Needs a look" : "All clear"}</span>
          <span>{serverErrors} server errors</span>
          <span>{r.gifts.settling} gift purchases settling</span>
          <span>{r.gifts.emailsPending} gift emails pending</span>
          <span>{rangeAlerts.length} alerts</span>
          <span>{notConfirmed} tapped Book but not confirmed</span>
          <span>{messages} messages guests saw</span>
          {launchLines.map((l) => (
            <span key={l.text} className={l.alarms ? "font-semibold" : ""}>{l.text}</span>
          ))}
        </div>

        {/* ===== The day in numbers ===== */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {[
            {
              label: "Bookings",
              value: String(bookings),
              sub: `${money(bookedValue)} booked`,
              trend: yesterday && isLive ? `${yesterday.bookings} yesterday` : "",
            },
            { label: "Gift cards", value: String(gifts), sub: gifts ? money(valueOf("gift")) : "bought on the site" },
            { label: "Memberships", value: String(memberships), sub: memberships ? `${money(valueOf("membership"))}/mo` : "joined online" },
            {
              label: "Booking conversion",
              value: pct(bookings, started),
              sub: `${bookings} of ${fmt(started)} who opened booking`,
            },
            {
              label: "Total value",
              value: money(bookedValue + valueOf("gift") + valueOf("membership")),
              sub: `${r.byLocation.filter((x) => x.bookings + x.gifts + x.memberships > 0).length} spas with a sale`,
            },
            { label: "Leads", value: String(leads), sub: "enter-to-win, waitlist, founding" },
          ].map((k) => (
            <div key={k.label} className={`${card} p-4 sm:p-5`}>
              <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-[#7a756b]">{k.label}</p>
              <p className="mt-2 font-recoleta text-4xl tabular-nums leading-none">{k.value}</p>
              <p className="mt-2 text-xs text-[#7a756b]">{k.sub}</p>
              {k.trend && <p className="text-xs text-[#7a756b]">{k.trend}</p>}
            </div>
          ))}
        </div>

        {/* ===== Alerts that need a person (emailed too) ===== */}
        {rangeAlerts.length > 0 && (
          <Detail title="Alerts" summary={`${rangeAlerts.length} ${when} · emailed when a person needs to act`}>
            <ul className="space-y-3">
              {rangeAlerts.slice(0, 20).map((a, i) => (
                <li
                  key={i}
                  className={`rounded-r-lg border-l-4 bg-[#faf8f4] px-4 py-3 ${/settled, nothing to do/i.test(a.subject) ? "border-emerald-400" : "border-[#c2410c]"}`}
                >
                  <p className="text-xs tabular-nums text-[#7a756b]">
                    {mtDay(a.at).slice(5)} {shortTime(a.at)} MT
                  </p>
                  <p className="mt-0.5 font-semibold">{a.subject}</p>
                  {a.lines?.map((l, j) => (
                    <p key={j} className="mt-0.5 text-sm text-[#55524b]">
                      {l}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          </Detail>
        )}

        {/* ===== Launch-site memberships sold before opening: is the checkout working right now ===== */}
        {launch.map((h) => (
          <LaunchHealthPanel key={h.site} h={h} />
        ))}
        {launchUnread.map((k) => (
          <Panel key={k} title={`${locName(k)} memberships health`}>
            <Empty>Could not be read just now. Reload in a minute.</Empty>
          </Panel>
        ))}

        {/* ===== Gift cards: find an order, send its emails again, correct a scheduled or bounced one (12/15/2026) ===== */}
        <GiftLookupPanel locs={giftLocs} />

        {/* ===== The three funnels (as on the Spavia monitor) ===== */}
        <div className="grid gap-6 lg:grid-cols-3">
          <FunnelCard
            title="Booking"
            note="All treatments together"
            rows={[
              { label: "Opened booking", n: started },
              { label: "Tapped Become a member", n: stageOf("join-welcome"), side: true },
              { label: "Treatment", n: stageOf("treatment") + singleProductStarts },
              { label: "Boosts or add-ons", n: stageOf("boosts") + stageOf("sauna"), side: true },
              { label: "Time", n: stageOf("time") + stepOf("remedy_room", "select") + stepOf("remedy_lounge", "select") },
              { label: "Email", n: stageOf("account") + stageOf("email"), side: true },
              { label: "New guest (no account)", n: stageOf("guest-new"), side: true },
              { label: "Member not found", n: stageOf("member-missing"), side: true },
              { label: "Tapped Join membership", n: stageOf("join-click"), side: true },
              { label: "Choose account", n: stageOf("accounts"), side: true },
              { label: "Card on file", n: stageOf("card-on-file"), side: true },
              { label: "Entered a new card", n: stageOf("card-new"), side: true },
              { label: "Review", n: stageOf("confirm") },
              { label: "Tapped Book", n: stageOf("booking") },
              { label: "Booked", n: stageOf("done"), done: true },
              { label: "Didn't go through", n: stageOf("book-failed"), side: true },
              { label: "Went back a screen", n: stageOf("back"), side: true },
            ]}
            confirmed={{ n: bookings, value: bookedValue }}
            finish={pct(bookings, started)}
          />
          <FunnelCard
            title="Membership join"
            rows={[
              { label: "Viewed a membership page", n: membershipPageVisitors },
              { label: "Opened checkout", n: memberOpened },
              { label: "Came from booking", n: memberStep("from-booking"), side: true },
              { label: "Opened founding checkout (launch spa)", n: memberStep("from-founding"), side: true },
              { label: "Plan (no plan picked yet, or changed it)", n: memberStep("plan"), side: true },
              { label: "Email", n: memberStep("email") },
              { label: "Code (has an account)", n: memberStep("code"), side: true },
              { label: "Already a member (stopped)", n: memberStep("member") + memberStep("already"), side: true },
              { label: "Details (name and phone)", n: memberStep("details"), side: true },
              { label: "Card (no card on file)", n: memberStep("payment"), side: true },
              { label: "Review", n: memberStep("review") + memberStep("confirm") },
              { label: "Joined", n: memberJoined, done: true },
              { label: "Didn't go through (card or refusal)", n: checkoutGuests("join-failed"), side: true },
              { label: "Not confirmed yet", n: checkoutGuests("uncertain"), side: true },
              { label: "Joined, came from booking", n: memberStep("joined-from-booking"), side: true },
              { label: "Founding joined (launch spa)", n: memberStep("founding-joined"), side: true },
            ]}
            confirmed={{ n: memberships, value: valueOf("membership") }}
            finish={pct(memberships, memberOpened)}
          >
            {(flow("membership")?.variants.length || 0) > 0 && (
              <Options variants={flow("membership")!.variants} verb="joined" />
            )}
          </FunnelCard>
          <FunnelCard
            title="Gift card checkout"
            rows={[
              { label: "Viewed a gift card page", n: giftPageVisitors },
              { label: "Opened", n: Math.max(giftStep("loading"), giftStep("gift")) },
              { label: "Amount", n: giftStep("gift") },
              { label: "Delivery", n: giftStep("delivery") },
              { label: "Email", n: giftStep("email"), side: true },
              { label: "Code", n: giftStep("code"), side: true },
              { label: "Choose account", n: giftStep("profiles"), side: true },
              { label: "Profile (new guest)", n: giftStep("profile"), side: true },
              { label: "Payment", n: giftStep("payment") },
              { label: "Review", n: giftStep("review") },
              { label: "Purchased", n: Math.max(giftStep("result-purchased"), giftStep("done") - giftStep("result-pending") - giftStep("result-unconfirmed") - giftStep("result-released")), done: true },
              { label: "Not confirmed yet", n: giftStep("result-pending") + giftStep("result-unconfirmed"), side: true },
              { label: "Didn't go through (released)", n: giftStep("result-released"), side: true },
              { label: "Tapped Buy on Mindbody instead", n: giftTaps, side: true },
            ]}
            confirmed={{ n: gifts, value: valueOf("gift") }}
            finish={pct(gifts, giftStep("gift"))}
          >
            <p className="mt-4 text-xs text-[#7a756b]">Mindbody taps are clicks, not unique guests; sales made on Mindbody&apos;s page aren&apos;t counted here.</p>
          </FunnelCard>
        </div>

        {/* ===== Membership checkout, in detail (the checkout page's own events) ===== */}
        <Detail
          title="Membership checkout detail"
          summary={r.checkout.length ? `${fmt(checkoutCount("submit"))} tapped Join ${when} · entry button, card trouble, time per screen, where they left` : `nothing ${when} yet`}
        >
          {r.checkout.length === 0 ? (
            <Empty>No one has used the membership checkout page {when}.</Empty>
          ) : (
            <div className="space-y-6">
              <p className="text-xs text-[#7a756b]">Counts are how many times each thing happened, not unique guests. Test runs (?memtest) are never counted.</p>
              <div className="grid gap-6 md:grid-cols-2">
                {CHECKOUT_GROUPS.map((g) => {
                  const rows = g.steps.map(([step, label]) => [label, checkoutCount(step)] as [string, number]).filter(([, n]) => n > 0);
                  return (
                    <div key={g.title}>
                      <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.15em] text-[#7a756b]">{g.title}</p>
                      <Table head={["", "Times"]} rows={rows.map(([label, n]) => [label, fmt(n)])} empty="None." />
                    </div>
                  );
                })}
                <div>
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.15em] text-[#7a756b]">Card field that stopped them</p>
                  <Table head={["Field", "Times"]} rows={checkoutVariants("card-invalid").map((x) => [x.variant || "(unknown)", fmt(x.n)])} empty="None." />
                </div>
                <div>
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.15em] text-[#7a756b]">Why a join didn&apos;t go through</p>
                  <Table head={["Reason", "Times"]} rows={checkoutVariants("join-failed").map((x) => [JOIN_FAIL[x.variant] ?? x.variant ?? "other", fmt(x.n)])} empty="None." />
                </div>
              </div>
              {(["time", "left"] as const).map((kind) => (
                <div key={kind}>
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.15em] text-[#7a756b]">
                    {kind === "time" ? "Time on each screen before moving on" : "Left the checkout from this screen, after this long"}
                  </p>
                  <Table
                    head={["Screen", ...TIME_BUCKETS.map(([, label]) => label)]}
                    rows={CHECKOUT_SCREENS.map(([screen, label]) => [label, ...TIME_BUCKETS.map(([b]) => fmt(checkoutCount(`${kind}-${screen}`, b)))])}
                  />
                </div>
              ))}
            </div>
          )}
        </Detail>

        {/* ===== Each treatment's own funnel ===== */}
        <div className="space-y-3">
          <p className="pt-2 text-[11px] font-semibold uppercase tracking-[0.25em] text-[#7a756b]">Booking by treatment</p>
          {treatmentFlows.length === 0 ? (
            <Panel title="No bookings started">
              <Empty>No booking activity {when} yet.</Empty>
            </Panel>
          ) : (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {treatmentFlows.map((f) => (
                <FunnelCard
                  key={f.flow}
                  title={FLOW_NAMES[f.flow] ?? f.flow}
                  rows={f.steps.map((s) => ({
                    label: stepName(f.flow, s.step),
                    n: s.visitors,
                    side: isSide(f.flow, s.step),
                    done: s.step === "done",
                  }))}
                  confirmed={{ n: f.completed, value: f.bookedValue }}
                  finish={pct(f.completed, f.steps.find((s) => !isSide(f.flow, s.step))?.visitors || 0)}
                >
                  {f.variants.length > 1 || (f.variants[0] && f.variants[0].variant !== "-") ? <Options variants={f.variants} verb="booked" /> : null}
                </FunnelCard>
              ))}
            </div>
          )}
        </div>

        {/* ===== Spas ===== */}
        <Panel title={`Spas ${days === 1 && day === today ? "today" : days === 1 ? "that day" : `· ${days} days`}`} note="Completed bookings, gift cards, memberships and leads, by value. Tap a spa to see only its activity.">
          {r.byLocation.length ? (
            <ul className="grid gap-x-10 gap-y-2 md:grid-cols-2">
              {r.byLocation.map((x, i) => (
                <li key={x.location} className="grid grid-cols-[1.5rem_1fr_auto] items-center gap-3 text-sm">
                  <span className="text-right text-xs tabular-nums text-[#7a756b]">{i + 1}</span>
                  <span className="min-w-0">
                    <a href={link({ loc: x.location })} className="block truncate hover:underline">{x.location}</a>
                    <span className="mt-1 block h-1 rounded-full bg-[#f0ebe2]">
                      <span className="block h-1 rounded-full bg-[#b38a5f]" style={{ width: `${(x.bookedValue / topValue) * 100}%` }} />
                    </span>
                  </span>
                  <span className="whitespace-nowrap text-right tabular-nums">
                    <span className="font-semibold">{money(x.bookedValue)}</span>
                    <span className="ml-2 text-xs text-[#7a756b]">
                      {[x.bookings && `${x.bookings} bk`, x.gifts && `${x.gifts} gift`, x.memberships && `${x.memberships} mem`, x.leads && `${x.leads} lead${x.leads === 1 ? "" : "s"}`]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>None yet.</Empty>
          )}
        </Panel>

        {/* ===== Sources ===== */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Where visitors came from" note="First page of each visit, by source / medium / campaign.">
            <Table
              head={["Source", "Medium", "Campaign", "Visits"]}
              rows={r.landings.slice(0, 25).map((x) => [x.source, x.medium, x.campaign, x.n])}
              empty="No visits yet."
            />
          </Panel>
          <Panel title="Completed, by source" note="Last non-direct touch (else first) on each completed booking, membership and lead.">
            <Table
              head={["Flow", "Source", "Completed", "Value"]}
              rows={r.bySource.map((x) => [FLOW_NAMES[x.flow] ?? x.flow, x.source, x.n, x.value ? money(x.value) : ""])}
              empty="None yet."
            />
          </Panel>
        </div>

        {/* ===== Messages guests saw ===== */}
        <Panel title="Messages guests saw" note="Errors and notices shown in the booking and membership flows, by flow and step.">
          {r.shown.length ? (
            <ul className="divide-y divide-[#f1ede5]">
              {r.shown.slice(0, 40).map((e, i) => (
                <li key={i} className="flex gap-4 py-2 text-sm">
                  <span className="w-8 shrink-0 text-right font-semibold tabular-nums">{e.n}</span>
                  <span className="w-48 shrink-0 text-[#7a756b]">
                    {FLOW_NAMES[e.flow] ?? e.flow} · {stepName(e.flow, e.step)}
                    {!loc && e.location ? ` · ${locName(e.location)}` : ""}
                  </span>
                  <span>{e.message}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty />
          )}
        </Panel>

        {/* ===== Detail, folded ===== */}
        <div className="space-y-3">
          <p className="pt-4 text-[11px] font-semibold uppercase tracking-[0.25em] text-[#7a756b]">Detail</p>

          <Detail title="Server errors" summary={serverErrors ? `${serverErrors} ${when}` : "none"}>
            <p className="mb-3 text-sm text-[#7a756b]">
              Requests that failed on our side or at Mindbody (not guest mistakes), and purchases Mindbody didn&apos;t confirm right away. Gift
              purchases settle by themselves within minutes; anything that needs a person shows under Alerts.
            </p>
            <Table
              head={["Times", "Flow", "Spa", "Where", "What"]}
              rows={r.serverErrors.slice(0, 50).map((e) => [e.n, FLOW_NAMES[e.flow] ?? e.flow, e.location, e.where, e.message])}
              empty="None."
            />
          </Detail>

          <Detail title="Recent completions" summary={`${r.ledger.length} · what was booked and where the guest came from`}>
            <Table
              head={["When (MT)", "Flow", "Location", "What", "Value", "Source"]}
              rows={r.ledger.slice(0, 150).map((row) => [
                <span key="t" className="whitespace-nowrap tabular-nums">{mtDay(row.at).slice(5)} {shortTime(row.at)}</span>,
                FLOW_NAMES[row.flow] ?? row.flow,
                locName(row.location),
                row.label || itemLabel(row.flow, row.item || ""),
                typeof row.value === "number" ? money(row.value) : "",
                touch(row),
              ])}
              empty="None yet."
            />
          </Detail>

          <Detail title="Top pages" summary={`${r.pages.length} pages · tap one to see every click on it`}>
            <Table
              head={["Page", "Location", "Views", "Visitors"]}
              rows={r.pages.slice(0, 80).map((p) => [
                <a key={p.page} className="underline decoration-[#d4b48c] underline-offset-2" href={link({ page: p.page })}>
                  {p.page}
                </a>,
                locName(p.location),
                p.views,
                p.visitors,
              ])}
              empty="No views yet."
            />
          </Detail>

          <Detail title={page ? `Clicks on ${page}` : "Clicks"} summary={`${fmt(r.totals.clicks)} · every link and button, with where it goes`}>
            {page && (
              <p className="mb-3 text-sm">
                <a className="underline underline-offset-2" href={link({ page: "" })}>Show clicks on all pages</a>
              </p>
            )}
            <div className="mb-4 flex flex-wrap gap-2">
              {r.clickTypes.map((c) => (
                <span key={c.type} className="rounded-full bg-[#f7f3ec] px-2.5 py-1 text-xs font-semibold">
                  {c.type} · {fmt(c.n)}
                </span>
              ))}
            </div>
            <p className="mb-3 text-sm text-[#7a756b]">Booking-flow buttons show &quot;(private)&quot; unless they&apos;re times or dates (they can show guest names).</p>
            <Table
              head={page ? ["Type", "Goes to", "Label", "Clicks"] : ["Page", "Type", "Goes to", "Label", "Clicks"]}
              rows={r.clicks.slice(0, 200).map((c) => (page ? [c.type, c.target, c.label, c.n] : [c.page, c.type, c.target, c.label, c.n]))}
              empty="No clicks yet."
            />
          </Detail>

          <Detail title="Landing pages" summary="the first page of each visit">
            <Table head={["Page", "Visits"]} rows={r.landingPages.slice(0, 60).map((x) => [x.page, x.n])} empty="No visits yet." />
          </Detail>
        </div>
      </div>
    </div>
  );
}
