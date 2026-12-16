// "Union Market memberships health" on /ops/ (John 12/15/2026: "we need to monitor this as well for
// the future to make sure there are no bugs. maybe add something to the ops page"). Drawn from
// lib/ops/launchHealth.ts; nothing here talks to Redis or Mindbody. Read-only, counts only.
import type { LaunchHealth } from "@/lib/ops/launchHealth";
import { LAUNCH_PLAN_LABELS, REFUSAL_WORDS } from "@/lib/ops/launchHealth";

const card = "rounded-2xl border border-[#e7e1d6] bg-white shadow-[0_1px_2px_rgba(36,40,35,0.04)]";
const th = "border-b border-[#ece7dd] px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8a8478]";
const td = "border-b border-[#f1ede5] px-3 py-2 align-top text-sm";
const num = `${td} whitespace-nowrap tabular-nums`;
const small = "text-[11px] font-semibold uppercase tracking-[0.15em] text-[#7a756b]";

const longDay = (ymd?: string) =>
  ymd && /^\d{4}-\d{2}-\d{2}$/.test(ymd)
    ? new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" })
    : ymd || "";
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { timeZone: "America/Denver", hour: "numeric", minute: "2-digit" });
const stamp = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { timeZone: "America/Denver", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const JOIN_FAIL: Record<string, string> = {
  card_failed: "Card declined",
  no_card: "No card on file",
  off_sale: "Plan not on sale (refused)",
  in_progress: "Second tap while joining",
  uncertain: "Mindbody didn't confirm",
  other: "Other",
};
const SCREEN: Record<string, string> = { opened: "Opened", plan: "Plan", email: "Email", code: "Code", member: "Already a member", details: "Details", payment: "Card", review: "Review", done: "Welcome" };

/** One line for the dashboard's health strip, and how many things on the panel are alarms. */
export function launchHealthLine(h: LaunchHealth): { text: string; alarms: number } {
  const alarms = h.flags.filter((f) => f.level === "alarm").length;
  const off = h.plans.filter((p) => !p.sellable).length;
  const unreachable = h.plans.length > 0 && h.plans.every((p) => p.reason === "unreachable");
  const place = h.shortName.replace(/^Sway /, "");
  const text = unreachable
    ? `${place} memberships: Mindbody did not answer`
    : !h.salesOpen
      ? `${place} memberships: sales switch off`
      : off
        ? `${place} memberships: ${off} of ${h.plans.length} OFF SALE`
        : !h.staffLogin
          ? `${place} memberships: staff login failed`
          : `${place} memberships: all ${h.plans.length} on sale`;
  return { text, alarms };
}

export default function LaunchHealthPanel({ h }: { h: LaunchHealth }) {
  const place = h.shortName.replace(/^Sway /, "");
  const alarms = h.flags.filter((f) => f.level === "alarm");
  const warns = h.flags.filter((f) => f.level === "warn");
  const notes = h.flags.filter((f) => f.level === "note");
  const line = launchHealthLine(h);
  const status = alarms.length ? "Needs a look now" : warns.length ? "Selling, with things to check" : "Working";
  const pill = alarms.length ? "bg-[#fbe9e4] text-[#8a2b17]" : warns.length ? "bg-[#f6ecd9] text-[#7a5a1e]" : "bg-[#e5f2e9] text-[#1f5c35]";
  const flagStyle = { alarm: "border-[#c2410c] bg-[#fbe9e4] text-[#8a2b17]", warn: "border-[#b38a5f] bg-[#faf5ea] text-[#55524b]", note: "border-[#cfc6b6] bg-[#faf8f4] text-[#55524b]" };
  const flagWord = { alarm: "Problem", warn: "Check", note: "Note" };

  return (
    <details className={`${card} group`} open={alarms.length + warns.length > 0}>
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
        <span>
          <span className="font-recoleta text-xl text-[#242823]">{place} memberships health</span>
          <span className="ml-2 text-sm text-[#7a756b]">
            {line.text.replace(/^.*?: /, "")} · read {clock(h.readAt)} MT · founding, Remedy Room and Aescape, sold before opening
          </span>
        </span>
        <span className="flex items-center gap-3">
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${pill}`}>{status}</span>
          <span aria-hidden="true" className="text-[#b38a5f] transition-transform group-open:rotate-90">›</span>
        </span>
      </summary>

      <div className="space-y-6 px-5 pb-6 sm:px-6">
        {/* ---- what looks wrong, in words ---- */}
        {h.flags.length > 0 ? (
          <ul className="space-y-2">
            {[...alarms, ...warns, ...notes].map((f, i) => (
              <li key={i} className={`rounded-r-lg border-l-4 px-4 py-2.5 text-sm ${flagStyle[f.level]}`}>
                <span className="mr-2 text-[11px] font-semibold uppercase tracking-[0.12em]">{flagWord[f.level]}</span>
                {f.text}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[#1f5c35]">Nothing looks wrong.</p>
        )}

        {/* ---- 1) can each plan be bought right now ---- */}
        <div>
          <p className={small}>Can it be bought right now</p>
          <p className="mt-1 text-xs text-[#7a756b]">
            The same live Mindbody check the pages and the checkout run before every sale (contract name, sold online, monthly billing, price, start
            date). Kept up to 5 minutes. Sales switch: {h.salesOpen ? "on" : "off"} · website staff login: {h.staffLogin ? "working" : "NOT working"} ·
            the spa&apos;s day: {longDay(h.spaToday)}.
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  {["Plan", "Contract", "Price", "Right now", "Starts", "Next charge after signup"].map((x) => (
                    <th key={x} className={th}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {h.plans.map((p) => (
                  <tr key={p.plan} className={!p.sellable && h.salesOpen ? "bg-[#fbe9e4]" : ""}>
                    <td className={td}>{p.label}</td>
                    <td className={num}>{p.contractId}</td>
                    <td className={num}>${p.price}/mo</td>
                    <td className={td}>
                      {p.sellable ? (
                        <span className="font-semibold text-[#1f5c35]">On sale</span>
                      ) : p.reason === "unreachable" ? (
                        <span className="font-semibold text-[#7a5a1e]">Unknown: {REFUSAL_WORDS.unreachable}</span>
                      ) : (
                        <span className="font-semibold text-[#8a2b17]">
                          OFF SALE: {REFUSAL_WORDS[p.reason ?? ""] ?? p.reason}
                          {p.detail ? <span className="block font-normal">{p.detail}</span> : null}
                        </span>
                      )}
                    </td>
                    <td className={num}>
                      {p.sellable ? (p.fixedStart ? longDay(p.startDate) : "The day it is bought") : "–"}
                      {p.sellable && p.configOpens && p.configOpens !== p.startDate ? (
                        <span className="block text-xs text-[#7a5a1e]">site file says {longDay(p.configOpens)}</span>
                      ) : null}
                    </td>
                    <td className={num}>{p.sellable ? longDay(p.nextCharge) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* ---- 2) the checkout, per plan ---- */}
        {!h.storeOk ? (
          <p className="text-sm text-[#7a5a1e]">The site&apos;s own counts could not be read, so the checkout and click numbers are not shown.</p>
        ) : (
          <>
            {h.windows.map((w) => (
              <div key={w.days}>
                <p className={small}>
                  Checkout by plan · last {w.days} days ({longDay(w.from)} to {longDay(w.to)})
                </p>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr>
                        {["Plan", "Opened", "Card", "Review", "Tapped Join*", "Welcome screen", "Confirmed by Mindbody", "Refused, off sale*", "Sent in by*"].map((x) => (
                          <th key={x} className={th}>{x}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {w.funnel.map((f) => {
                        const stuck = f.confirmed === 0 && (f.joinTaps > 0 || f.opened > 0);
                        return (
                          <tr key={f.plan}>
                            <td className={td}>{f.label}</td>
                            <td className={num}>{f.opened}</td>
                            <td className={num}>{f.card}</td>
                            <td className={num}>{f.review}</td>
                            <td className={num}>{f.joinTaps}</td>
                            <td className={num}>{f.joinedBrowser}</td>
                            <td className={num}>
                              <span className={`font-semibold ${f.confirmed ? "text-[#1f5c35]" : stuck && f.joinTaps > 0 ? "text-[#8a2b17]" : ""}`}>{f.confirmed}</span>
                              {f.confirmed > 0 && <span className="ml-2 text-xs text-[#7a756b]">${f.value}/mo</span>}
                              {stuck && <span className={`ml-2 text-xs ${f.joinTaps > 0 ? "text-[#8a2b17]" : "text-[#7a5a1e]"}`}>started, none joined</span>}
                            </td>
                            <td className={num}>
                              <span className={f.offSale ? "font-semibold text-[#8a2b17]" : ""}>{f.offSale}</span>
                            </td>
                            <td className={`${td} text-xs text-[#7a756b]`}>
                              {[
                                f.from.founding && `founding page ${f.from.founding}`,
                                f.from.location && `location page ${f.from.location}`,
                                f.from.membership && `membership page ${f.from.membership}`,
                                f.from.other && `direct or other ${f.from.other}`,
                              ]
                                .filter(Boolean)
                                .join(" · ") || "–"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-xs text-[#7a756b]">
                  {w.joinFailed.length
                    ? `Why a join did not go through (all plans together, times): ${w.joinFailed.map((x) => `${JOIN_FAIL[x.reason] ?? x.reason} ${x.n}`).join(" · ")}.`
                    : "No join was turned down."}{" "}
                  Sales the checkout refused because Mindbody did not match the page: {w.refusalAlerts}.
                  {w.soldStartDates.length > 0 && <> Start date on the sales made: {w.soldStartDates.map((s) => `${longDay(s.start)} (${s.n})`).join(", ")}.</>}
                </p>
              </div>
            ))}
            <p className="text-xs text-[#7a756b]">
              Opened, Card, Review and Welcome screen are unique guests as their browser reported them (the Card screen is skipped by guests with a card
              on file). * = times it happened, not unique guests. Confirmed by Mindbody is the server&apos;s own record, written after the sale. Test runs
              (?memtest=1) are never counted. A plan that went on sale inside the window reads low until the window fills.
            </p>

            {/* ---- alerts the purchase route raised ---- */}
            {h.alerts.length > 0 && (
              <div>
                <p className={small}>Sales the checkout refused (newest first)</p>
                <ul className="mt-2 space-y-2">
                  {h.alerts.map((a, i) => (
                    <li key={i} className="rounded-r-lg border-l-4 border-[#c2410c] bg-[#faf8f4] px-4 py-2.5 text-sm">
                      <span className="text-xs tabular-nums text-[#7a756b]">{stamp(a.at)} MT</span>
                      <span className="ml-2 font-semibold">{a.subject}</span>
                      {a.lines?.map((l, j) => (
                        <span key={j} className="block text-[#55524b]">{l}</span>
                      ))}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* ---- 3) the buttons that lead in ---- */}
            <details>
              <summary className="cursor-pointer text-sm font-semibold text-[#b38a5f]">Buttons that lead into the checkout ({h.clicks.length})</summary>
              <p className="mt-2 text-xs text-[#7a756b]">
                Clicks, not unique guests. A Join or card button at zero over 28 days while its page has visitors is worth opening on a phone. The cards and
                the Aescape buttons went live 12/15/2026. Reserve buttons are drawn only while a plan is off sale (or for the moment before the live check
                answers), so those should stay near zero.
              </p>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr>
                      {["Button", "Label", ...h.windows.map((w) => `${w.days} days`)].map((x) => (
                        <th key={x} className={th}>{x}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {h.clicks.map((c) => (
                      <tr key={`${c.page}|${c.label}`}>
                        <td className={td}>{c.what}</td>
                        <td className={`${td} text-xs text-[#7a756b]`}>{c.label}</td>
                        {c.counts.map((n, i) => (
                          <td key={i} className={num}>
                            <span className={c.offSaleOnly && n > 0 ? "font-semibold text-[#8a2b17]" : !c.offSaleOnly && n === 0 ? "text-[#b38a5f]" : ""}>{n}</span>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>

            {/* ---- what guests were told ---- */}
            {h.windows.map((w) =>
              w.days === 28 ? (
                <details key={w.days}>
                  <summary className="cursor-pointer text-sm font-semibold text-[#b38a5f]">
                    Messages the checkout showed guests, last {w.days} days ({w.messages.reduce((n, m) => n + m.n, 0)})
                  </summary>
                  {w.messages.length ? (
                    <ul className="mt-2 divide-y divide-[#f1ede5]">
                      {w.messages.slice(0, 30).map((m, i) => (
                        <li key={i} className="flex gap-4 py-2 text-sm">
                          <span className="w-8 shrink-0 text-right font-semibold tabular-nums">{m.n}</span>
                          <span className="w-44 shrink-0 text-[#7a756b]">
                            {SCREEN[m.step] ?? m.step}
                            {m.plan ? ` · ${LAUNCH_PLAN_LABELS[m.plan as keyof typeof LAUNCH_PLAN_LABELS] ?? m.plan}` : ""}
                          </span>
                          <span>{m.message}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-sm text-[#7a756b]">None.</p>
                  )}
                </details>
              ) : null
            )}
          </>
        )}

        {/* ---- what this cannot tell you ---- */}
        <div className="rounded-xl bg-[#faf8f4] px-4 py-3 text-xs text-[#55524b]">
          <p className="font-semibold">What this panel cannot see</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            <li>A member&apos;s contract inside Mindbody after the sale: their real start date and next charge. Those are checked in Mindbody.</li>
            <li>
              A purchase that failed for a reason other than a refusal or a declined card (a crash, a timeout). The purchase route keeps no error count; those
              are in Vercel&apos;s logs, and show here only as a guest message or a Join tap with no sale.
            </li>
            <li>Who the guests are. For the follow-up list (names and emails), run the --stopped report in the terminal.</li>
            <li>Sales made at the desk or through Mindbody&apos;s own link.</li>
          </ul>
        </div>
      </div>
    </details>
  );
}
