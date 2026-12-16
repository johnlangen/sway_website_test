"use client";
// "Gift cards" on /ops/ (12/15/2026; John: "normally like with spavia we have a resend option!!!"):
// find a website gift card order, see what was emailed and what the mail service says about it, send
// the gift or the holiday bonus email again, correct a scheduled or bounced one. Everything goes
// through /api/ops/gifts/ with the dashboard's cookie; the rules live in lib/giftCards/corrections.ts.
// Staff only: nothing here is tracked, and nothing typed here is kept after the page closes.
import { useId, useState } from "react";
import { suggestEmail } from "@/lib/emailTypo";
import type { GiftOrderView, MailView } from "@/lib/giftCards/lookup";

const card = "rounded-2xl border border-[#e7e1d6] bg-white shadow-[0_1px_2px_rgba(36,40,35,0.04)]";
const small = "text-[11px] font-semibold uppercase tracking-[0.15em] text-[#7a756b]";
const field = "min-h-11 w-full rounded-lg border border-[#d9d2c4] bg-white px-3 py-2 text-base text-[#242823] focus:border-[#b38a5f] focus:outline-none focus:ring-2 focus:ring-[#b38a5f]/30 sm:text-sm";
const primary = "min-h-11 rounded-lg bg-[#242823] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#3a3f38] disabled:opacity-50";
const quiet = "min-h-11 rounded-lg border border-[#d9d2c4] bg-white px-4 py-2 text-sm font-semibold text-[#242823] transition hover:bg-[#faf8f4] disabled:opacity-50";

type Action = "copy-gift" | "copy-bonus" | "fix-gift" | "fix-bonus" | "fix-buyer";
type Outcome = { ok: boolean; message: string };

const stamp = (iso?: string) =>
  iso && Number.isFinite(Date.parse(iso))
    ? new Date(iso).toLocaleString("en-US", { timeZone: "America/Denver", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) + " MT"
    : iso || "";
const money = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const STATUS_WORDS: Record<string, string> = {
  delivered: "Delivered to their mail server",
  opened: "Opened",
  clicked: "Opened and clicked",
  sent: "Sent, not confirmed yet",
  scheduled: "Scheduled",
  bounced: "Bounced",
  failed: "Failed",
  suppressed: "Blocked (the address bounced before)",
  canceled: "Cancelled",
  complained: "Marked as spam by the recipient",
  delivery_delayed: "Delayed by their mail server",
  queued: "Queued",
};
const tone = (status: string) =>
  ["bounced", "failed", "suppressed", "canceled", "complained"].includes(status)
    ? "bg-[#fbe9e4] text-[#8a2b17]"
    : ["delivered", "opened", "clicked"].includes(status)
      ? "bg-[#e5f2e9] text-[#1f5c35]"
      : "bg-[#f6ecd9] text-[#7a5a1e]";

async function call(body: Record<string, unknown>): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await fetch("/api/ops/gifts/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store", credentials: "same-origin" });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, data };
}

function Mail({ label, m }: { label: string; m: MailView }) {
  return (
    <div className="rounded-lg bg-[#faf8f4] px-3 py-2.5">
      <p className={small}>{label}</p>
      <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
        {m.status ? <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone(m.status)}`}>{STATUS_WORDS[m.status] ?? m.status}</span> : <span className="rounded-full bg-[#f6ecd9] px-2.5 py-0.5 text-xs font-semibold text-[#7a5a1e]">Not sent</span>}
        {m.to && <span className="break-all text-[#242823]">{m.to}</span>}
      </p>
      <p className="mt-1 text-xs text-[#7a756b]">
        {m.sendAt && m.sendAt !== "at purchase" ? `Send time ${stamp(m.sendAt)}` : m.handedOver ? `Sent ${stamp(m.handedOver)}` : ""}
        {m.status && (m.live ? " · read from the mail service just now" : " · last status the site saw")}
      </p>
      {m.note && <p className="mt-1 text-xs text-[#7a5a1e]">{m.note}</p>}
    </div>
  );
}

function CopyText({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <input readOnly aria-label={label} value={value} onFocus={(e) => e.currentTarget.select()} className={`${field} font-mono text-xs sm:text-xs`} />
      <button
        type="button"
        className={`${quiet} shrink-0`}
        onClick={() => {
          void navigator.clipboard?.writeText(value).then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 2500);
          });
        }}
      >
        {done ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

/** One action's form: what to send or change, a confirm step that says exactly what will happen, then the outcome */
function ActionForm({ o, action, onDone, onClose }: { o: GiftOrderView; action: Action; onDone: () => void; onClose: () => void }) {
  const id = useId();
  const isBonus = action === "copy-bonus" || action === "fix-bonus";
  const isCopy = action === "copy-gift" || action === "copy-bonus";
  const isBuyer = action === "fix-buyer";
  const original = ((isBuyer ? o.receiptEmail.to || o.buyer.email : isBonus ? o.bonus?.mail.to || o.bonus?.email : o.giftEmail.to || o.recipient.email) || "").toLowerCase();
  const bounced = ["bounced", "failed", "suppressed"].includes((isBuyer ? o.receiptEmail.status : isBonus ? o.bonus?.mail.status : o.giftEmail.status) || "");
  const bonusFollowsBuyer = isBuyer && (o.bonus?.mail.to || o.bonus?.email || "").toLowerCase() === original;
  const [email, setEmail] = useState(isCopy || !bounced ? original : "");
  const [name, setName] = useState(o.recipient.name);
  const [date, setDate] = useState(o.delivery.date);
  const [confirmed, setConfirmed] = useState(false);
  const [previewTo, setPreviewTo] = useState("");
  const [step, setStep] = useState<"edit" | "confirm">("edit");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const to = email.trim().toLowerCase();
  const hint = suggestEmail(to);
  const known = [o.buyer.email.toLowerCase(), original];
  const isNew = Boolean(to) && (isCopy ? !known.includes(to) : to !== original);
  const sameAsBefore = isCopy && to === original;
  const emailWhat = isBuyer ? "receipt" : isBonus ? "holiday bonus email" : "gift email";
  const title = {
    "copy-gift": "Send the gift again",
    "copy-bonus": "Send the bonus again",
    "fix-gift": bounced ? "Send the bounced gift to a corrected address" : "Correct the scheduled gift",
    "fix-bonus": bounced ? "Send the bounced bonus to a corrected address" : "Correct the bonus email",
    "fix-buyer": "Correct the buyer's email",
  }[action];
  const changes =
    action === "fix-gift"
      ? [name.trim() !== o.recipient.name && `the recipient's name becomes "${name.trim()}"`, to !== original && `the gift goes to ${to}`, !bounced && date !== o.delivery.date && `the delivery date becomes ${date} (9 a.m. at the location)`].filter(Boolean)
      : [];

  function review(e: React.FormEvent) {
    e.preventDefault();
    setProblem("");
    setOutcome(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) return setProblem("Enter a complete email address, such as name@example.com.");
    if (isNew && !confirmed) return setProblem("This address is not on the order. Tick the box once the buyer has confirmed it.");
    if (action === "fix-gift" && !changes.length) return setProblem("Nothing is changed yet: correct the name, the address or the date.");
    if (action === "fix-buyer" && to === original) return setProblem("That's the address that bounced. Enter the one the buyer gave you.");
    if (action === "fix-bonus" && to === original) return setProblem(bounced ? "That's the address that bounced. Enter the corrected one." : "The bonus email is already going to that address.");
    setStep("confirm");
  }

  async function send(preview: boolean) {
    if (preview && !/@(swaywellnessspa|spaviadayspa)\.com$/i.test(previewTo.trim())) return setProblem("A preview goes to your own address at swaywellnessspa.com or spaviadayspa.com.");
    setBusy(true);
    setProblem("");
    const body: Record<string, unknown> = { action, order: o.order };
    if (action === "fix-gift") {
      if (name.trim() !== o.recipient.name) body.name = name.trim();
      if (to !== original) body.email = to;
      if (!bounced && date !== o.delivery.date) body.date = date;
    } else body.email = to;
    if (isNew && confirmed) body.confirmed = "buyer";
    // The confirm step showed the address exactly as typed, with the hint beside it
    if (hint) body.typo = "ok";
    if (preview) body.preview = previewTo.trim().toLowerCase();
    try {
      const { data } = await call(body);
      const message = typeof data.message === "string" ? data.message : "No answer. Look the order up again before trying once more.";
      setOutcome({ ok: data.ok === true, message });
      if (data.ok === true && !preview) onDone();
    } catch {
      setOutcome({ ok: false, message: "The request didn't go through. Look the order up again before trying once more." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 rounded-xl border border-[#b38a5f] bg-[#faf5ea] p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <h4 className="font-recoleta text-lg text-[#242823]">{title}</h4>
        <button type="button" onClick={onClose} className="text-sm font-semibold text-[#7a756b] underline underline-offset-2">
          Close
        </button>
      </div>
      {step === "edit" ? (
        <form onSubmit={review} className="mt-3 space-y-3" noValidate>
          {isCopy && (
            <p className="text-sm text-[#55524b]">
              The same {emailWhat} goes out again, right now: {isBonus ? "the same bonus code" : "the same gift card number, design and message"}. Nothing new is created or charged. Sending again to an
              address whose mail system already filtered it probably will not help: a different address the buyer confirms, or giving the buyer the gift link to forward, works better.
            </p>
          )}
          {isBuyer && (
            <p className="text-sm text-[#55524b]">
              The buyer&apos;s own address bounced, so nothing the site sent them arrived. Once you have reached the buyer and have the right address, the same receipt goes to it
              {bonusFollowsBuyer ? ", and so does the holiday bonus email with the same code" : ""}. Later notes to the buyer go there too. Nothing is charged or created.
            </p>
          )}
          {action === "fix-gift" && !bounced && (
            <p className="text-sm text-[#55524b]">
              The scheduled email is cancelled and scheduled again with the correction. {o.bonus?.who === "recipient" ? "The holiday bonus email that goes with this gift moves the same way." : ""}
            </p>
          )}
          {action === "fix-gift" && (
            <>
              <label className="block text-sm font-semibold text-[#242823]" htmlFor={`${id}-name`}>
                Recipient&apos;s name
                <input id={`${id}-name`} className={`${field} mt-1 font-normal`} value={name} maxLength={50} onChange={(e) => setName(e.target.value)} />
              </label>
              {!bounced && (
                <label className="block text-sm font-semibold text-[#242823]" htmlFor={`${id}-date`}>
                  Delivery date (9 a.m. at the location)
                  <input id={`${id}-date`} type="date" className={`${field} mt-1 font-normal`} value={date} onChange={(e) => setDate(e.target.value)} />
                </label>
              )}
            </>
          )}
          <label className="block text-sm font-semibold text-[#242823]" htmlFor={`${id}-email`}>
            Send it to
            <input
              id={`${id}-email`}
              type="email"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              className={`${field} mt-1 font-normal`}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setConfirmed(false);
              }}
            />
          </label>
          <div aria-live="polite">
            {hint && (
              <p className="text-sm text-[#7a5a1e]">
                Did you mean <strong className="break-all">{hint}</strong>?{" "}
                <button type="button" className="font-semibold underline underline-offset-2" onClick={() => setEmail(hint)}>
                  Yes, use this
                </button>
              </p>
            )}
          </div>
          {original && (
            <p className="text-xs text-[#7a756b]">
              On the order: {isBuyer ? "receipt" : isBonus ? "bonus" : "gift"} to <span className="break-all">{original}</span> · buyer <span className="break-all">{o.buyer.email}</span>{" "}
              {isCopy && to !== o.buyer.email.toLowerCase() && (
                <button type="button" className="font-semibold underline underline-offset-2" onClick={() => setEmail(o.buyer.email.toLowerCase())}>
                  Send to the buyer instead
                </button>
              )}
            </p>
          )}
          {isNew && (
            <label className="flex items-start gap-3 rounded-lg border border-[#d9d2c4] bg-white p-3 text-sm text-[#242823]">
              <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#242823]" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              <span>
                The buyer confirmed this address. It is not on the order, and the email {isBuyer ? "opens the live gift card (and can carry the bonus code)" : isBonus ? "carries the bonus code" : "opens the live gift card"}, so it only goes to an address the buyer gave us{isBuyer ? " themselves (by phone or in person)" : ""}.
              </span>
            </label>
          )}
          {problem && (
            <p role="alert" className="text-sm font-semibold text-[#8a2b17]">
              {problem}
            </p>
          )}
          <button className={primary}>Review before sending</button>
        </form>
      ) : (
        <div className="mt-3 space-y-3">
          <div className="rounded-lg border border-[#d9d2c4] bg-white p-3 text-sm text-[#242823]">
            <p className="font-semibold">Check this before you send</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {isCopy ? (
                <li>
                  A copy of the {emailWhat} for {o.ref} ({isBonus ? "the same bonus code" : `the ${money(o.value)} gift card for ${o.recipient.name}, same number`}) goes to <strong className="break-all">{to}</strong>{" "}
                  right now.
                </li>
              ) : action === "fix-gift" ? (
                <>
                  {changes.map((c) => (
                    <li key={String(c)}>For {o.ref}: {c}.</li>
                  ))}
                  <li>{bounced ? "The gift email goes out right away to the corrected address." : "The scheduled gift email is cancelled and scheduled again with these changes."}</li>
                  {!bounced && o.bonus?.who === "recipient" && <li>The holiday bonus email that goes with the gift moves the same way (same code). If it can&apos;t, nothing is changed.</li>}
                </>
              ) : isBuyer ? (
                <>
                  <li>
                    The buyer&apos;s address on {o.ref} becomes <strong className="break-all">{to}</strong>, and the same receipt goes there right now.
                  </li>
                  {bonusFollowsBuyer && <li>The holiday bonus email that bounced at the old address goes there too, with the same code. The order and Atlas take the new address.</li>}
                </>
              ) : (
                <li>
                  The holiday bonus email for {o.ref} (the same code) {bounced ? "goes out right away" : "is cancelled and scheduled again for the same time"} to <strong className="break-all">{to}</strong>. The order and Atlas take the
                  new address.
                </li>
              )}
              {isNew && <li>The buyer confirmed this address (you ticked the box). It is not the address on the order.</li>}
              {sameAsBefore && <li>This is the same address as before. If their mail system filtered the first email, it may filter this one too.</li>}
              {hint && (
                <li className="text-[#8a2b17]">
                  The address may have a typo (did you mean {hint}?). It will be used exactly as typed.
                </li>
              )}
              {isCopy && <li>The order itself is not changed. A copy counts toward the limit of {o.counts.copyLimit} per order.</li>}
            </ul>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <button type="button" disabled={busy} onClick={() => void send(false)} className={primary}>
              {busy ? "Working…" : isCopy ? `Yes, send it to ${to}` : "Yes, make this correction"}
            </button>
            <button type="button" disabled={busy} onClick={() => setStep("edit")} className={quiet}>
              Back
            </button>
          </div>
          <div className="rounded-lg border border-dashed border-[#d9d2c4] p-3">
            <label className="block text-sm font-semibold text-[#242823]" htmlFor={`${id}-preview`}>
              Or send a preview to yourself first (changes nothing)
              <input id={`${id}-preview`} type="email" inputMode="email" autoComplete="off" autoCapitalize="none" placeholder="you@swaywellnessspa.com" className={`${field} mt-1 font-normal`} value={previewTo} onChange={(e) => setPreviewTo(e.target.value)} />
            </label>
            <button type="button" disabled={busy || !previewTo.trim()} onClick={() => void send(true)} className={`${quiet} mt-2`}>
              Send me the preview
            </button>
          </div>
          {problem && (
            <p role="alert" className="text-sm font-semibold text-[#8a2b17]">
              {problem}
            </p>
          )}
        </div>
      )}
      <div aria-live="polite">
        {outcome && (
          <p role="status" className={`mt-3 rounded-lg border-l-4 px-4 py-2.5 text-sm ${outcome.ok ? "border-[#1f5c35] bg-[#e5f2e9] text-[#1f5c35]" : "border-[#c2410c] bg-[#fbe9e4] text-[#8a2b17]"}`}>
            <span className="mr-2 text-[11px] font-semibold uppercase tracking-[0.12em]">{outcome.ok ? "Done" : "Not done"}</span>
            {outcome.message}
          </p>
        )}
      </div>
    </div>
  );
}

function Order({ o, onChanged }: { o: GiftOrderView; onChanged: () => void }) {
  const [open, setOpen] = useState<Action | null>(null);
  const actions: { action: Action; label: string; on: boolean }[] = [
    { action: "copy-gift", label: "Send the gift again", on: o.can.copyGift },
    { action: "copy-bonus", label: "Send the bonus again", on: o.can.copyBonus },
    { action: "fix-gift", label: o.giftEmail.status === "scheduled" ? "Correct the scheduled gift" : "Send the gift to a corrected address", on: o.can.fixGift },
    { action: "fix-bonus", label: o.bonus?.mail.status === "scheduled" ? "Correct the bonus email" : "Send the bonus to a corrected address", on: o.can.fixBonus },
    { action: "fix-buyer", label: "Correct the buyer's email", on: o.can.fixBuyer },
  ];
  const NOTE_WORDS: Record<string, string> = {
    written: "on the buyer's Mindbody profile",
    queued: "waiting to be written (within about 5 minutes)",
    retrying: "not written yet, trying again",
    failed: "NOT written: it stopped after 6 tries",
    "no-type": "NOT written: this location's Mindbody has no contact log type for it",
    none: "none (bought before the note existed, or the note is switched off)",
  };
  const CARD_WORDS: Record<string, string> = {
    ok: "found in Mindbody 10 minutes after the sale",
    missing: "NOT FOUND in Mindbody 10 minutes after the sale: the team was alerted",
    queued: "look-up in Mindbody is due 10 minutes after the sale",
    none: "not looked up (bought before the check existed)",
  };
  const shown = actions.filter((a) => a.on);
  return (
    <li className="rounded-xl border border-[#e7e1d6] p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="font-recoleta text-lg text-[#242823]">
          {o.ref} · {money(o.value)} · {o.location.name}
        </h3>
        <p className="text-sm text-[#7a756b]">
          {stamp(o.date)}
          {o.saleId ? ` · Mindbody sale #${o.saleId}` : ""}
          {o.state !== "purchased" ? ` · ${o.state.toUpperCase()}` : ""}
        </p>
      </div>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
        <div>
          <dt className={small}>From (buyer)</dt>
          <dd className="mt-0.5">
            {o.buyer.name}
            <br />
            <span className="break-all text-[#55524b]">{o.buyer.email}</span>
            {o.buyer.emailAtPurchase && (
              <>
                <br />
                <span className="break-all text-xs text-[#7a756b]">corrected by staff; bought as {o.buyer.emailAtPurchase}</span>
              </>
            )}
          </dd>
        </div>
        <div>
          <dt className={small}>To (recipient)</dt>
          <dd className="mt-0.5">
            {o.recipient.name}
            <br />
            <span className="break-all text-[#55524b]">{o.recipient.email}</span>
          </dd>
        </div>
        <div>
          <dt className={small}>Delivery</dt>
          <dd className="mt-0.5">{o.delivery.mode === "scheduled" ? `Scheduled for ${o.delivery.date}` : "Right after purchase"}</dd>
        </div>
      </dl>
      {o.buyerUnreachable && (
        <p role="status" className="mt-3 rounded-lg border-l-4 border-[#c2410c] bg-[#fbe9e4] px-4 py-2.5 text-sm text-[#8a2b17]">
          <strong>Receipt bounced: buyer unreachable.</strong> The buyer&apos;s own address is bad, so nothing the site sent them arrived (receipt, bounce notes, a bonus kept for themselves). A person has to reach
          them: their Mindbody client profile on sale #{o.saleId} may have a phone number. Then use &quot;Correct the buyer&apos;s email&quot; below.
        </p>
      )}
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <Mail label="Gift email" m={o.giftEmail} />
        <Mail label="Buyer's receipt" m={o.receiptEmail} />
        {o.bonus ? <Mail label={`Holiday bonus email (${o.bonus.who === "self" ? "the buyer kept it" : o.bonus.who === "other" ? `for ${o.bonus.name}, someone the buyer named` : `for ${o.bonus.name}`})`} m={o.bonus.mail} /> : <div className="rounded-lg bg-[#faf8f4] px-3 py-2.5 text-sm text-[#7a756b]">No holiday bonus on this order.</div>}
      </div>
      {o.state === "purchased" && (
        <p className="mt-3 text-xs text-[#55524b]">
          <span className={small}>In Mindbody</span> Card numbered by {o.card.numberedBy === "website" ? "the website" : "Mindbody"} · {CARD_WORDS[o.card.check] ?? o.card.check}
          {o.card.checkedAt ? ` (${stamp(o.card.checkedAt)}${typeof o.card.balance === "number" ? `, balance ${money(o.card.balance)}` : ""})` : ""} · Note with the gift link:{" "}
          {NOTE_WORDS[o.buyerNote.state] ?? o.buyerNote.state}
          {o.buyerNote.reason && o.buyerNote.state !== "written" ? ` (${o.buyerNote.reason}${o.buyerNote.tries ? `, ${o.buyerNote.tries} tr${o.buyerNote.tries === 1 ? "y" : "ies"}` : ""})` : ""}
        </p>
      )}
      {(o.sends.length > 0 || o.counts.buyerResends > 0) && (
        <div className="mt-3">
          <p className={small}>Sent again or corrected</p>
          <ul className="mt-1 space-y-1 text-sm text-[#55524b]">
            {o.counts.buyerResends > 0 && <li>The buyer used their own &quot;send it to a different email&quot; {o.counts.buyerResends} time{o.counts.buyerResends === 1 ? "" : "s"} (of 3).</li>}
            {o.sends.map((s, i) => (
              <li key={i}>
                {stamp(s.at)} ·{" "}
                {{ "gift-copy": "copy of the gift email", "bonus-copy": "copy of the bonus email", "gift-fix": "gift email corrected", "bonus-fix": "bonus email corrected", "buyer-fix": "buyer's address corrected, receipt sent again" }[s.kind as string] ?? "preview to a staff address"}
                {s.to ? <> to <span className="break-all">{s.to}</span></> : ""}
                {s.mail?.status ? ` · ${STATUS_WORDS[s.mail.status] ?? s.mail.status}` : ""}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-[#7a756b]">
            Copies so far: gift {o.counts.giftCopies} of {o.counts.copyLimit}, bonus {o.counts.bonusCopies} of {o.counts.copyLimit}.
          </p>
        </div>
      )}
      {(o.giftUrl || o.bonus?.code) && (
        <div className="mt-3 space-y-2 rounded-lg bg-[#faf8f4] p-3">
          {o.giftUrl && (
            <div>
              <p className={small}>Gift link, for the buyer to forward (opens the live card: give it only to the buyer)</p>
              <div className="mt-1">
                <CopyText label="Gift link" value={o.giftUrl} />
              </div>
            </div>
          )}
          {o.bonus?.code && (
            <p className="text-sm text-[#242823]">
              <span className={small}>Holiday bonus code</span> <span className="ml-1 font-mono text-base tracking-widest">{o.bonus.code}</span>{" "}
              <span className="text-xs text-[#7a756b]">(staff only; the desk redeems it in Atlas under Holiday Bonus)</span>
            </p>
          )}
        </div>
      )}
      {shown.length > 0 ? (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {shown.map((a) => (
            <button key={a.action} type="button" aria-expanded={open === a.action} onClick={() => setOpen(open === a.action ? null : a.action)} className={open === a.action ? primary : quiet}>
              {a.label}
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-sm text-[#7a756b]">{o.state === "purchased" ? "Nothing to send from here right now (the email has not gone out yet, or the copy limit is reached). The gift link above still works." : "This order is not a confirmed purchase, so there is nothing to send."}</p>
      )}
      {open && <ActionForm key={open} o={o} action={open} onDone={onChanged} onClose={() => setOpen(null)} />}
    </li>
  );
}

export default function GiftLookupPanel({ locs }: { locs: { slug: string; name: string }[] }) {
  const id = useId();
  const [q, setQ] = useState("");
  const [loc, setLoc] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [found, setFound] = useState<{ orders: GiftOrderView[]; matched: number } | null>(null);

  async function search(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setProblem("");
    try {
      const { status, data } = await call({ action: "find", ...(q.trim() ? { q: q.trim() } : {}), ...(loc ? { loc } : {}) });
      if (status !== 200 || !Array.isArray(data.orders)) throw Error(typeof data.message === "string" ? data.message : status === 404 ? "Your dashboard login has run out. Open the login link again." : "The gift orders couldn't be read just now.");
      setFound({ orders: data.orders as GiftOrderView[], matched: Number(data.matched) || 0 });
    } catch (err) {
      setProblem((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className={`${card} group`}>
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
        <span>
          <span className="font-recoleta text-xl text-[#242823]">Gift cards</span>
          <span className="ml-2 text-sm text-[#7a756b]">find a website order · see what was emailed · send the gift or the bonus again · correct a scheduled or bounced one</span>
        </span>
        <span aria-hidden="true" className="text-[#b38a5f] transition-transform group-open:rotate-90">›</span>
      </summary>
      <div className="space-y-4 px-5 pb-6 sm:px-6">
        <form onSubmit={(e) => void search(e)} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="block flex-1 text-sm font-semibold text-[#242823]" htmlFor={`${id}-q`}>
            Buyer or recipient name or email, GIFT- reference, or Mindbody sale number
            <input id={`${id}-q`} className={`${field} mt-1 font-normal`} value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="Leave empty for the newest orders" />
          </label>
          <label className="block text-sm font-semibold text-[#242823]" htmlFor={`${id}-loc`}>
            Location
            <select id={`${id}-loc`} className={`${field} mt-1 font-normal`} value={loc} onChange={(e) => setLoc(e.target.value)}>
              <option value="">All</option>
              {locs.map((l) => (
                <option key={l.slug} value={l.slug}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
          <button disabled={busy} className={`${primary} shrink-0`}>
            {busy ? "Searching…" : "Search"}
          </button>
        </form>
        <p className="text-xs text-[#7a756b]">
          Website gift cards only (desk sales are in Mindbody). An email the mail service shows as delivered can still sit in spam or a company quarantine: ask them to check there first. The mail service keeps
          about 30 days of status.
        </p>
        <div aria-live="polite">
          {problem && (
            <p role="alert" className="text-sm font-semibold text-[#8a2b17]">
              {problem}
            </p>
          )}
          {found && !problem && (
            <p className="text-sm text-[#55524b]">
              {found.matched === 0 ? "No website gift order matches." : found.matched > found.orders.length ? `Showing the newest ${found.orders.length} of ${found.matched}. Add a word to narrow it.` : `${found.matched} order${found.matched === 1 ? "" : "s"}.`}
            </p>
          )}
        </div>
        {found && found.orders.length > 0 && (
          <ul className="space-y-3">
            {found.orders.map((o) => (
              <Order key={o.order} o={o} onChanged={() => void search()} />
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
