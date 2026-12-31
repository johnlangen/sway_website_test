#!/usr/bin/env node
// Query Sway's first-party analytics (lib/ops, lib/ops/README.md) from the terminal.
//
//   node scripts/ops.mjs                       # last 7 days, all locations: summary
//   node scripts/ops.mjs --days 28 --loc denver-rino
//   node scripts/ops.mjs --funnel aescape      # one flow, with the option picked (e.g. Brady)
//   node scripts/ops.mjs --funnel membership   # the membership checkout, screen by screen
//   node scripts/ops.mjs --funnel checkout     # the checkout's detail: entry button, card trouble, time per screen, where they left
//   node scripts/ops.mjs --stopped [--loc denver-rino] [--days 30]   # WHO started a membership checkout and stopped (prints contact details)
//   node scripts/ops.mjs --launch [union-market] [--fresh]   # pre-opening memberships health: on sale right now? checkout per plan, entry buttons, flags
//   node scripts/ops.mjs --clicks /aescape/brady-protocol/   # every click on one page
//   node scripts/ops.mjs --waitlist --days 90  # Larimer appointment waitlist joins: day/treatment wanted
//   node scripts/ops.mjs --private-invites --days 30   # private Remedy Room bookings (booked for when) + friend invites (no names)
//   node scripts/ops.mjs --source chatgpt --days 28   # the pages one source's visits landed on, and what they completed
//   node scripts/ops.mjs --partner maven --days 28    # the Maven Hotel guest page: offers seen, Book taps per offer, bookings that started there and their menu value
//   node scripts/ops.mjs --gift "name, email, GIFT-1A2B3C4D or sale number" [--loc denver-larimer] [--day 2026-12-08]
//                                              # website gift card orders: what was emailed, to whom, how it stands (prints names, addresses, the gift link: keep private)
//   node scripts/ops.mjs --gift-copy GIFT-1A2B3C4D [--email new@address --confirmed-buyer] [--typo-ok] [--preview you@swaywellnessspa.com]
//   node scripts/ops.mjs --bonus-copy GIFT-1A2B3C4D [same options]       # the same email again, same card number / same bonus code
//   node scripts/ops.mjs --gift-fix GIFT-1A2B3C4D [--name "Olivia"] [--email …] [--date 2026-12-23] [--confirmed-buyer] [--preview …]   # a scheduled or bounced gift
//   node scripts/ops.mjs --bonus-fix GIFT-1A2B3C4D --email … --confirmed-buyer [--preview …]                                         # a scheduled or bounced bonus email
//   node scripts/ops.mjs --buyer-fix GIFT-1A2B3C4D --email right@address.com --confirmed-buyer [--preview …]   # the BUYER's own address, after their receipt bounced
//   node scripts/ops.mjs --gift-notes [--run]   # the note on the buyer's Mindbody profile, for orders without one. Dry run (counts + references) unless --run
//                                              # rules: lib/giftCards/README.md "Staff tools". --preview sends only "[Preview]" to you and changes nothing.
//   node scripts/ops.mjs --gift-due 2026-12-25 [--live]   # READ-ONLY: every gift + bonus email due that day, waiting at the mail service? --live asks it, gently, page by page
//   node scripts/ops.mjs --gift-why GIFT-1A2B3C4D          # READ-ONLY: does this order's gift page show the holiday bonus code, and why or why not
//   node scripts/ops.mjs --json                # the whole report as JSON
//   node scripts/ops.mjs --link                # the dashboard login link (prints the key: keep private)
//
// The key is OPS_KEY, or derived from MINDBODY_API_KEY in .env.local exactly like the server does.
import { readFileSync } from "fs";
import { createHash } from "crypto";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^"|"$/g, "")])
);
const key = env.OPS_KEY || createHash("sha256").update(`sway-ops|${env.MINDBODY_API_KEY}`).digest("hex").slice(0, 32);
const args = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] ?? true : dflt;
};
const base = arg("base", "https://swaywellnessspa.com");

if (args.includes("--link")) {
  console.log(`${base}/api/ops/login/?key=${key}`);
  process.exit(0);
}

if (args.includes("--stopped")) {
  // Who started a membership checkout and hasn't joined, with the furthest screen they reached
  // (lib/foundingCheckouts.ts). Contact details: this prints them, so keep the output private.
  const q = new URLSearchParams({ key, all: "1" });
  if (arg("loc")) q.set("spa", arg("loc"));
  const res = await fetch(`${base}/api/ops/founding-checkouts/?${q}`);
  if (!res.ok) {
    console.error(`stopped checkouts ${res.status}`);
    process.exit(1);
  }
  const { rows } = await res.json();
  const since = Date.now() - Number(arg("days", 30)) * 86400000;
  const recent = rows.filter((r) => Date.parse(r.updatedAt) >= since);
  const open = recent.filter((r) => r.stage !== "joined");
  console.log(`membership checkouts, last ${arg("days", 30)} days${arg("loc") ? ` · ${arg("loc")}` : ""}: started ${recent.length} · joined ${recent.length - open.length} · stopped ${open.length}`);
  const by = {};
  for (const r of open) by[`${r.spa} · stopped after ${r.stage}`] = (by[`${r.spa} · stopped after ${r.stage}`] || 0) + 1;
  for (const [k, v] of Object.entries(by).sort()) console.log(`  ${String(v).padStart(4)}  ${k}`);
  console.log("\nstopped (newest first)");
  for (const r of open)
    console.log(`  ${r.updatedAt.slice(0, 16)}  ${r.spa.padEnd(20)} ${r.stage.padEnd(8)} ${[r.firstName, r.lastName].filter(Boolean).join(" ") || "(no name yet)"}  ${r.email}${r.phone ? `  ${r.phone}` : ""}`);
  process.exit(0);
}

// ---- website gift card orders (lib/giftCards/lookup.ts + corrections.ts, through /api/ops/gifts/) ----
const giftAction = ["gift", "gift-copy", "bonus-copy", "gift-fix", "bonus-fix", "buyer-fix", "gift-notes", "gift-due", "gift-why"].find((a) => args.includes(`--${a}`));
if (giftAction) {
  const text = (name) => (typeof arg(name) === "string" && !arg(name).startsWith("--") ? arg(name) : undefined);
  const post = async (body) => {
    // Names and addresses go in the body, never the address line (request logs)
    const res = await fetch(`${base}/api/ops/gifts/?key=${key}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
  if (giftAction === "gift") {
    const body = { action: "find" };
    if (text("gift")) body.q = text("gift");
    if (text("loc")) body.loc = text("loc");
    if (text("day")) body.day = text("day");
    const { status, data } = await post(body);
    if (status !== 200) {
      console.error(`gift lookup ${status}${data.message ? `: ${data.message}` : ""}`);
      process.exit(1);
    }
    if (args.includes("--json")) {
      console.log(JSON.stringify(data, null, 2));
      process.exit(0);
    }
    const mail = (m) => (m ? `${m.status || "not sent"}${m.to ? ` → ${m.to}` : ""}${m.sendAt && m.sendAt !== "at purchase" ? ` (send time ${m.sendAt})` : ""}${m.live ? "" : m.status ? " [last seen]" : ""}${m.note ? ` · ${m.note}` : ""}` : "none");
    console.log(`website gift orders: ${data.matched} match${data.matched === 1 ? "" : "es"}${data.matched > data.shown ? `, newest ${data.shown} shown` : ""}`);
    for (const o of data.orders) {
      console.log(`\n${o.ref} · $${o.value} · ${o.location.name} · ${o.date.slice(0, 16)}Z${o.saleId ? ` · Mindbody sale #${o.saleId}` : ""}${o.state !== "purchased" ? ` · ${o.state.toUpperCase()}` : ""}`);
      console.log(`  from     ${o.buyer.name} <${o.buyer.email}>${o.buyer.emailAtPurchase ? ` (corrected by staff; bought as ${o.buyer.emailAtPurchase})` : ""}`);
      if (o.buyerUnreachable) console.log(`  !!       RECEIPT BOUNCED: BUYER UNREACHABLE. Nothing the site sent the buyer arrived. Reach them another way (the Mindbody profile on the sale may have a phone), then --buyer-fix.`);
      console.log(`  to       ${o.recipient.name} <${o.recipient.email}> · ${o.delivery.mode === "scheduled" ? `scheduled for ${o.delivery.date}` : "sent right after purchase"}`);
      console.log(`  gift     ${mail(o.giftEmail)}`);
      console.log(`  receipt  ${mail(o.receiptEmail)}`);
      console.log(`  bonus    ${o.bonus ? `${mail(o.bonus.mail)} · for ${o.bonus.name}${o.bonus.code ? ` · code ${o.bonus.code}` : ""}` : "none on this order"}`);
      for (const s of o.sends) console.log(`  ${s.at.slice(0, 16)}Z  ${s.kind}${s.to ? ` → ${s.to}` : ""}${s.mail?.status ? ` · ${s.mail.status}` : ""}`);
      if (o.card) console.log(`  mindbody card numbered by ${o.card.numberedBy} · card look-up: ${o.card.check}${typeof o.card.balance === "number" ? ` (balance $${o.card.balance})` : ""} · note on the buyer's profile: ${o.buyerNote?.state ?? "?"}${o.buyerNote?.reason && o.buyerNote.state !== "written" ? ` (${o.buyerNote.reason})` : ""}`);
      console.log(`  copies   gift ${o.counts.giftCopies}/${o.counts.copyLimit} · bonus ${o.counts.bonusCopies}/${o.counts.copyLimit} · buyer's own resends ${o.counts.buyerResends}/3`);
      console.log(`  can      ${Object.entries(o.can).filter(([, v]) => v).map(([k]) => ({ copyGift: "--gift-copy", copyBonus: "--bonus-copy", fixGift: "--gift-fix", fixBonus: "--bonus-fix", fixBuyer: "--buyer-fix" })[k]).join(" · ") || "nothing right now"}`);
      if (o.giftUrl) console.log(`  link     ${o.giftUrl}   (opens the live card: only for the buyer)`);
    }
    process.exit(0);
  }
  if (giftAction === "gift-notes") {
    // The note on the buyer's Mindbody profile, for orders that have none. DRY RUN unless --run.
    const { status, data } = await post(args.includes("--run") ? { action: "note-backfill", run: "yes" } : { action: "note-backfill" });
    console.log(`${status === 200 ? (data.dryRun ? "DRY RUN" : "QUEUED") : `NOT DONE (${status})`}: ${data.message ?? "no answer"}`);
    if (data.bySite) for (const [slug, count] of Object.entries(data.bySite)) console.log(`  ${String(count).padStart(4)}  ${slug}`);
    if (Array.isArray(data.toAdd) && data.toAdd.length) console.log(`  ${data.toAdd.join(" ")}`);
    process.exit(status === 200 ? 0 : 1);
  }
  if (giftAction === "gift-due") {
    // READ-ONLY. With --live the route reads the mail service one email at a time (a pause between
    // each), a page per call; the pages are asked for one after another, never at once.
    const day = text("gift-due");
    if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      console.error("--gift-due needs the day: --gift-due 2026-12-25");
      process.exit(1);
    }
    const live = args.includes("--live");
    const all = new Map();
    let first;
    for (let offset = 0, page = 0; offset !== null && page < 100; page++) {
      const { status, data } = await post({ action: "due", day, ...(live ? { live: true, offset } : {}) });
      if (status !== 200) {
        console.error(`gift due ${status}${data.message ? `: ${data.message}` : ""}`);
        process.exit(1);
      }
      first ??= data;
      const to = new Map(data.problems.map((p) => [`${p.order}:${p.kind}`, p.to]));
      // An email read live on this page wins over the same email's last-seen status from another page
      for (const e of data.emails) {
        const k = `${e.order}:${e.kind}`;
        if (!all.has(k) || e.live) all.set(k, { ...e, to: to.get(k) ?? all.get(k)?.to });
      }
      if (live) console.error(`  mail service: ${data.checkedLive}`);
      offset = live ? data.next : null;
      if (offset !== null) await new Promise((r) => setTimeout(r, 1000));
    }
    const emails = [...all.values()];
    if (args.includes("--json")) {
      console.log(JSON.stringify({ day, orders: first.orders, emails }, null, 2));
      process.exit(0);
    }
    const ok = ["scheduled", "delivered", "sent", "opened", "clicked"];
    const counts = {};
    for (const e of emails) counts[`${e.kind}: ${e.state}`] = (counts[`${e.kind}: ${e.state}`] || 0) + 1;
    console.log(`gift + bonus emails due ${day}: ${emails.length} emails on ${first.orders} orders${live ? ` · read from the mail service: ${emails.filter((e) => e.live).length}` : " · last status the site saw (add --live to ask the mail service)"}`);
    for (const [k, v] of Object.entries(counts).sort()) console.log(`  ${String(v).padStart(4)}  ${k}`);
    const problems = emails.filter((e) => !ok.includes(e.state));
    console.log(problems.length ? `\nproblems (${problems.length}): look each up with --gift <ref>` : "\nno problems");
    for (const p of problems) console.log(`  ${p.ref}  ${p.location}  ${p.kind}  ${p.state}${p.to ? ` → ${p.to}` : ""}${p.sendAt ? ` (send time ${p.sendAt})` : ""}`);
    process.exit(0);
  }
  if (giftAction === "gift-why") {
    const order = text("gift-why");
    if (!order) {
      console.error("--gift-why needs the order: its GIFT- reference");
      process.exit(1);
    }
    const { status, data } = await post({ action: "bonus-why", order });
    if (status !== 200) {
      console.error(`gift why ${status}${data.message ? `: ${data.message}` : ""}`);
      process.exit(1);
    }
    console.log(`${data.ref}: the gift page ${data.shown ? "SHOWS" : "does NOT show"} the holiday bonus code · ${data.reason}${data.bonusFor ? ` · bonus chosen at checkout for: ${data.bonusFor === "self" ? "the buyer (kept it)" : data.bonusFor === "other" ? "someone else the buyer named" : "the recipient"}` : " · no bonus on this order"}`);
    process.exit(0);
  }
  const order = text(giftAction);
  if (!order) {
    console.error(`--${giftAction} needs the order: its GIFT- reference`);
    process.exit(1);
  }
  const body = { action: { "gift-copy": "copy-gift", "bonus-copy": "copy-bonus", "gift-fix": "fix-gift", "bonus-fix": "fix-bonus", "buyer-fix": "fix-buyer" }[giftAction], order };
  if (text("email")) body.email = text("email");
  if (giftAction === "gift-fix" && text("name")) body.name = text("name");
  if (giftAction === "gift-fix" && text("date")) body.date = text("date");
  if (args.includes("--confirmed-buyer")) body.confirmed = "buyer";
  if (args.includes("--typo-ok")) body.typo = "ok";
  if (args.includes("--preview")) body.preview = text("preview") ?? "";
  const { status, data } = await post(body);
  console.log(`${data.ok ? "DONE" : "NOT DONE"} (${status})${data.ref ? ` ${data.ref}` : ""}: ${data.message ?? data.error ?? "no answer"}`);
  if (data.hint) console.log(`  did you mean: ${data.hint}`);
  process.exit(data.ok ? 0 : 1);
}

if (args.includes("--launch")) {
  // Launch-site memberships health (lib/ops/launchHealth.ts): the /ops/ panel, as text. Read-only, counts only.
  const slug = arg("launch") && arg("launch") !== true && !String(arg("launch")).startsWith("--") ? arg("launch") : "union-market";
  const q = new URLSearchParams({ key, location: slug });
  if (args.includes("--fresh")) q.set("fresh", "1");
  const res = await fetch(`${base}/api/ops/launch-health/?${q}`);
  if (!res.ok) {
    console.error(`launch health ${res.status}`);
    process.exit(1);
  }
  const h = await res.json();
  if (args.includes("--json")) {
    console.log(JSON.stringify(h, null, 2));
    process.exit(0);
  }
  console.log(`${h.shortName} memberships health · read ${h.readAt.slice(0, 16)}Z · sales switch ${h.salesOpen ? "on" : "off"} · staff login ${h.staffLogin ? "working" : "NOT working"}`);
  console.log("\nflags");
  if (!h.flags.length) console.log("  none: nothing looks wrong");
  for (const f of h.flags) console.log(`  ${({ alarm: "PROBLEM", warn: "CHECK  ", note: "note   " })[f.level]}  ${f.text}`);
  console.log("\nright now (live Mindbody check)");
  for (const p of h.plans)
    console.log(
      `  ${p.label.padEnd(24)} contract ${String(p.contractId).padEnd(4)} $${String(p.price).padEnd(4)} ` +
        (p.sellable ? `on sale · starts ${p.fixedStart ? p.startDate : "the day it is bought"} · next charge ${p.nextCharge}` : `OFF SALE · ${p.reason}: ${p.detail ?? ""}`)
    );
  if (!h.storeOk) console.log("\nThe site's own counts could not be read.");
  else {
    for (const w of h.windows) {
      console.log(`\ncheckout by plan, last ${w.days} days (${w.from} to ${w.to})   * = times, not unique guests`);
      console.log(`  ${"plan".padEnd(24)} opened  card review  join*  welcome  confirmed  refused*  sent in by*`);
      for (const f of w.funnel)
        console.log(
          `  ${f.label.padEnd(24)} ${String(f.opened).padStart(6)} ${String(f.card).padStart(5)} ${String(f.review).padStart(6)} ${String(f.joinTaps).padStart(6)} ${String(f.joinedBrowser).padStart(8)} ${String(f.confirmed).padStart(10)} ${String(f.offSale).padStart(9)}  founding ${f.from.founding} · location ${f.from.location} · membership ${f.from.membership} · other ${f.from.other}`
        );
      console.log(`  join turned down: ${w.joinFailed.map((x) => `${x.reason} ${x.n}`).join(" · ") || "none"} · refused sales (alerts): ${w.refusalAlerts} · start dates sold: ${w.soldStartDates.map((x) => `${x.start} (${x.n})`).join(", ") || "none"}`);
    }
    console.log(`\nbuttons that lead in (clicks, ${h.windows.map((w) => `${w.days}d`).join(" / ")})`);
    for (const c of h.clicks) console.log(`  ${c.counts.map((n) => String(n).padStart(5)).join(" ")}  ${c.label.padEnd(28)} ${c.what}${c.offSaleOnly ? "  (off-sale only: should be near zero)" : ""}`);
    const month = h.windows[h.windows.length - 1];
    if (month?.messages.length) {
      console.log(`\nmessages the checkout showed guests, last ${month.days} days`);
      for (const m of month.messages.slice(0, 15)) console.log(`  ${String(m.n).padStart(4)}  ${m.step}${m.plan ? `/${m.plan}` : ""}: ${m.message}`);
    }
  }
  console.log("\nNot visible here: members' contracts inside Mindbody after the sale, crashes of the purchase route (Vercel logs), desk sales.");
  process.exit(0);
}

const qs = new URLSearchParams({ key, days: String(arg("days", 7)) });
if (arg("loc")) qs.set("loc", arg("loc"));
if (arg("to")) qs.set("to", arg("to"));
if (arg("clicks") && arg("clicks") !== true) qs.set("page", arg("clicks"));
// ---- partner pages (lib/partner.ts): the page's own clicks, and only that partner's ledger rows ----
const PARTNER_PAGES = { maven: { page: "/themavenhotel/", flow: "maven", name: "The Maven Hotel guest page" } };
// Menu (drop-in) price of what a partner page links to, to value its bookings. Same numbers as app/themavenhotel/content.ts.
const PARTNER_PRICES = { 2951: 69, 2822: 169, 2832: 199, 96: 49 };
const partner = typeof arg("partner") === "string" && PARTNER_PAGES[arg("partner")] ? arg("partner") : null;
if (args.includes("--partner") && !partner) {
  console.error(`--partner needs one of: ${Object.keys(PARTNER_PAGES).join(", ")}`);
  process.exit(1);
}
if (partner) {
  qs.set("partner", partner);
  qs.set("page", PARTNER_PAGES[partner].page);
}
const res = await fetch(`${base}/api/ops/report/?${qs}`);
if (!res.ok) {
  console.error(`report ${res.status}`);
  process.exit(1);
}
const r = await res.json();
if (args.includes("--json")) {
  console.log(JSON.stringify(r, null, 2));
  process.exit(0);
}

if (partner) {
  // Unique guests per step come from the page's own flow; clicks are taps (one guest can tap twice);
  // bookings are the server ledger, written after Mindbody confirmed, with extra.partner.
  const cfg = PARTNER_PAGES[partner];
  const pg = (r.pages ?? []).filter((x) => x.page === cfg.page).reduce((a, x) => ({ views: a.views + x.views, visitors: a.visitors + x.visitors }), { views: 0, visitors: 0 });
  console.log(`${cfg.name} (${cfg.page}) · ${r.range.from} → ${r.range.to}`);
  console.log(`page views ${pg.views} · visitors ${pg.visitors}`);
  const steps = (r.funnels.find((f) => f.flow === cfg.flow)?.steps ?? []).filter((s) => /^(page|shown-|click-|code-)/.test(s.step));
  console.log("\noffers seen and Book taps (unique guests)");
  for (const s of steps) console.log(`  ${String(s.visitors).padStart(5)}  ${s.step}`);
  if (!steps.length) console.log("  none yet");
  console.log("\nclicks on the page (taps)");
  for (const c of r.clicks.slice(0, 40)) console.log(`  ${String(c.n).padStart(5)}  ${c.label ? `"${c.label}"` : "(no label)"}  [${c.type}] ${c.target}`);
  if (!r.clicks.length) console.log("  none yet");
  const rows = r.ledger;
  const priced = (row) => PARTNER_PRICES[row.item] ?? 0;
  const value = rows.reduce((n, row) => n + priced(row), 0);
  console.log(`\nconfirmed bookings tagged ${partner}: ${rows.length} · menu value $${value}${rows.some((row) => !priced(row)) ? " (plus rows with no menu price listed here)" : ""} · with the guest code: ${rows.filter((row) => row.extra?.partner_code).length}`);
  const byItem = Object.entries(rows.reduce((m, row) => ((m[row.item ?? "?"] = (m[row.item ?? "?"] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1]);
  for (const [item, n] of byItem) console.log(`  ${String(n).padStart(5)}  session type ${item}${PARTNER_PRICES[item] ? `  $${PARTNER_PRICES[item]} each` : ""}`);
  for (const row of rows) console.log(`  ${row.at.slice(0, 16)}  ${row.flow.padEnd(11)} ${String(row.item ?? "").padEnd(5)} appointment ${row.ref ?? "?"}  ${row.extra?.partner_code ? "code" : "no code"}  ${row.last ? `${row.last.source}/${row.last.medium}` : "direct"}`);
  console.log("\nValue is the menu price of what was booked, not money collected: the spa charges at the visit.");
  process.exit(0);
}

if (arg("source") && arg("source") !== true) {
  // Where one source's visits landed, and what they completed. e.g. --source chatgpt --days 28
  const want = String(arg("source")).toLowerCase();
  const rows = (r.landingBySource ?? []).filter((x) => x.source.toLowerCase().includes(want));
  console.log(`${r.range.from} → ${r.range.to} · visits from "${want}": ${rows.reduce((a, x) => a + x.n, 0)}`);
  for (const x of rows.slice(0, 40)) console.log(String(x.n).padStart(5), x.page);
  console.log("\ncompleted:");
  for (const x of (r.bySource ?? []).filter((x) => x.source.toLowerCase().includes(want))) console.log(String(x.n).padStart(5), x.flow, x.value ? `$${x.value}` : "");
  process.exit(0);
}

if (args.includes("--private-invites")) {
  // Private Remedy Room friend invites (lib/remedyPrivate). Browser steps from the remedy_room funnel,
  // accepted friends from the server ledger (lead item rr-private-guest, written after the friend's
  // profile was found or made). ref = the host's Mindbody appointment.
  const f = (r.funnels ?? []).find((x) => x.flow === "remedy_room");
  const steps = new Map((f?.steps ?? []).map((s) => [s.step, s]));
  console.log(`${r.range.from} → ${r.range.to} · private Remedy Room invites`);
  for (const name of ["pick-private", "invite-shown", "invite-sent", "invite-link-shared", "invite-opened", "invite-accepted", "invite-failed"]) {
    const s = steps.get(name);
    console.log(`  ${name.padEnd(20)} ${String(s?.visitors ?? 0).padStart(5)} visitors  ${String(s?.reports ?? 0).padStart(5)} times`);
  }
  // Private bookings (session 97). visit/weekday/days_out are on rows since 12/17/2026; older rows show "?".
  const booked = r.ledger.filter((row) => row.flow === "remedy_room" && String(row.item) === "97");
  console.log(`\nprivate bookings (server) ${booked.length}`);
  for (const row of booked) {
    const x = row.extra || {};
    const src = row.first?.source === "test" ? "TEST browser" : row.last ? `${row.last.source}/${row.last.medium}` : "direct";
    console.log(`  booked ${row.at.slice(0, 16)}  for ${x.visit ? `${x.visit.replace("T", " ")} ${x.weekday}` : "?"}  ${x.days_out ?? "?"}d out  appointment ${row.ref}  ${src}`);
  }
  const rows = r.ledger.filter((row) => row.flow === "lead" && row.item === "rr-private-guest");
  console.log(`\naccepted (server) ${rows.length}`);
  for (const row of rows) {
    const x = row.extra || {};
    console.log(`  ${row.at.slice(0, 16)}  appointment ${row.ref ?? "?"}  ${x.newClient ? "new profile" : "existing profile"}  ${x.daysBefore ?? "?"}d before  ${x.noted ? "on the booking notes" : "NOT on the notes (alert sent)"}  ${x.booked === false ? "guest appt NOT booked (alert sent)" : x.booked ? "guest appt booked" : ""}`);
  }
  // Guests that followed the host (lib/remedyPrivate/sync.ts, 12/31/2026): host cancelled → guests
  // cancelled; host moved → guests moved. Newest 100, not limited by --days.
  const follows = (r.events ?? []).filter((e) => String(e.kind).startsWith("rr-private-guests-"));
  console.log(`\nguests followed the host (server, newest 100) ${follows.length}`);
  for (const e of follows)
    console.log(`  ${String(e.at).slice(0, 16)}  ${e.kind === "rr-private-guests-cancel" ? "host cancelled" : `host moved ${e.from} → ${e.to}`}  appointment ${e.ref}  ${e.done} guest(s) ${e.kind === "rr-private-guests-cancel" ? "cancelled" : "moved"}${e.failed ? `, ${e.failed} FAILED (alert sent)` : ""}`);
  process.exit(0);
}

if (args.includes("--waitlist")) {
  // Successful joins only (server ledger, after Mindbody confirms). No names: match ref to the
  // desk's Appointment Waitlist screen. The report returns the newest 200 ledger rows.
  const rows = r.ledger.filter((row) => row.flow === "lead" && /^waitlist-/.test(row.item || ""));
  console.log(`${r.range.from} → ${r.range.to} · waitlist joins ${rows.length}`);
  const tally = (f) => Object.entries(rows.reduce((m, row) => ((m[f(row)] = (m[f(row)] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1]);
  console.log("\nby weekday wanted");
  for (const [k, n] of tally((row) => row.extra?.weekday ?? "?")) console.log(`  ${String(n).padStart(4)}  ${k}`);
  console.log("\nby time of day wanted");
  for (const [k, n] of tally((row) => row.extra?.time_pref ?? "any")) console.log(`  ${String(n).padStart(4)}  ${k}`);
  console.log("\nby treatment");
  for (const [k, n] of tally((row) => row.item)) console.log(`  ${String(n).padStart(4)}  ${k}`);
  console.log("\njoins (newest first)");
  for (const row of rows) {
    const x = row.extra || {};
    const src = row.last ? `${row.last.source}/${row.last.medium}` : "direct";
    console.log(`  ${row.at.slice(0, 16)}  wants ${x.wanted_date ?? "?"} ${x.weekday ?? ""} ${x.time_pref ?? "any"}  ${row.item}  ${x.specialist ? `staff ${x.staff_id}` : "any"}  ${x.days_out ?? "?"}d out  entry ${row.ref}  ${src}`);
  }
  process.exit(0);
}

const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "-");
console.log(`${r.range.from} → ${r.range.to}${r.range.loc ? ` · ${r.range.loc}` : ""}`);
console.log(
  `visitors ${r.totals.visitors} · views ${r.totals.views} · clicks ${r.totals.clicks} · completed ${r.totals.completions} · membership value $${r.totals.completedValue}`
);
const only = arg("funnel");
for (const f of r.funnels.filter((f) => !only || f.flow === only)) {
  const first = f.steps[0]?.visitors || 0;
  console.log(`\n${f.flow}`);
  for (const s of f.steps) console.log(`  ${s.step.padEnd(12)} ${String(s.visitors).padStart(5)}  ${pct(s.visitors, first).padStart(4)}`);
  console.log(`  ${"completed".padEnd(12)} ${String(f.completed).padStart(5)}  ${pct(f.completed, first).padStart(4)}  (server)`);
  if (f.variants.length > 1 || only)
    for (const v of f.variants) console.log(`    option ${String(v.variant).padEnd(16)} started ${v.first}  done ${v.done}  completed ${v.completed}`);
}
if (only === "checkout" && r.checkout?.length) {
  // Times each thing happened, split by its variant (the plan, the card field, or the time bucket)
  console.log("\ncheckout detail (times it happened · by variant)");
  const steps = [...new Set(r.checkout.map((x) => x.step))].sort();
  for (const step of steps) {
    const rows = r.checkout.filter((x) => x.step === step).sort((a, b) => b.n - a.n);
    console.log(`  ${step.padEnd(18)} ${String(rows.reduce((n, x) => n + x.n, 0)).padStart(5)}   ${rows.map((x) => `${x.variant || "-"} ${x.n}`).join(" · ")}`);
  }
}
if (!only) {
  console.log("\nlandings by source");
  for (const l of r.landings.slice(0, 15)) console.log(`  ${String(l.n).padStart(5)}  ${l.source} / ${l.medium}${l.campaign ? ` · ${l.campaign}` : ""}`);
  console.log("\ntop pages (views / visitors)");
  for (const p of r.pages.slice(0, 15)) console.log(`  ${String(p.views).padStart(5)} ${String(p.visitors).padStart(5)}  ${p.page}`);
}
if (arg("clicks") || !only) {
  console.log(`\nclicks${arg("clicks") && arg("clicks") !== true ? ` on ${arg("clicks")}` : ""}`);
  for (const c of r.clicks.slice(0, arg("clicks") ? 80 : 20))
    console.log(`  ${String(c.n).padStart(5)}  ${c.page}  [${c.type}] ${c.target} ${c.label ? `"${c.label}"` : ""}`);
}
if (r.shown.length && !only) {
  console.log("\nmessages guests saw");
  for (const s of r.shown.slice(0, 15)) console.log(`  ${String(s.n).padStart(4)}  ${s.flow}/${s.step}: ${s.message}`);
}
