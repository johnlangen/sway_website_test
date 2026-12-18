"use client";

/**
 * Book the holiday bonus with its code (lib/holidayBonusBooking.ts). Steps: code -> kind -> time ->
 * details -> done. Tracking: ops flow "bonus" (lib/ops/labels.ts FLOW_STEPS), variant = spa slug;
 * the server-confirmed booking is completion flow "bonus" (app/api/holiday-bonus/book).
 */
import { useEffect, useMemo, useState } from "react";
import { SwayCurve } from "@/app/components/SwayCurve";
import { trackStep, useFlowTrack } from "@/lib/ops/client";

type Kind = "massage" | "facial";
type Checked = {
  code: string;
  demo: boolean;
  spa: { slug: string; name: string; address: string; phone: string };
  firstName: string | null;
  range: { first: string; last: string };
};
type Slot = { start: string; staffId: number };
type Booked = { demo: boolean; when: string; kind: Kind; spa: Checked["spa"]; flagged: boolean; redAlert: boolean | null };
type Step = "code" | "kind" | "time" | "details" | "done";

const KINDS: { id: Kind; label: string; line: string }[] = [
  { id: "facial", label: "30-minute express facial", line: "Thirty minutes with one of our licensed estheticians." },
  { id: "massage", label: "30-minute express massage", line: "Thirty minutes with one of our licensed massage therapists." },
];

const card = "rounded-3xl bg-white shadow-[0_10px_30px_-15px_rgba(17,61,51,0.18)]";
const pill =
  "rounded-full bg-[#113D33] px-7 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#0c2d26] disabled:cursor-not-allowed disabled:opacity-50";
const input =
  "w-full rounded-2xl border border-[#113D33]/20 bg-white px-4 py-3.5 text-base text-[#113D33] placeholder:text-[#113D33]/40 focus:border-[#4A776D] focus:outline-none focus:ring-2 focus:ring-[#4A776D]/30";

function days(first: string, last: string, n = 21): string[] {
  const out: string[] = [];
  const d = new Date(`${first}T12:00:00Z`);
  while (out.length < n) {
    const iso = d.toISOString().slice(0, 10);
    if (iso > last) break;
    out.push(iso);
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}
const dayLabel = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  return {
    dow: d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short" }),
    md: d.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" }),
  };
};
const timeLabel = (wall: string) => {
  const [h, m] = wall.slice(11, 16).split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

export default function BonusBookFlow() {
  const [step, setStep] = useState<Step>("code");
  const [codeInput, setCodeInput] = useState("");
  const [checked, setChecked] = useState<Checked | null>(null);
  const [kind, setKind] = useState<Kind | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [guest, setGuest] = useState({ firstName: "", lastName: "", email: "", phone: "" });
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [booked, setBooked] = useState<Booked | null>(null);

  useFlowTrack("bonus", step, checked?.spa.slug ?? null, error);

  // A code in the link (?code=ABCD-EFGH) is filled in, not submitted
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("code");
    if (c) setCodeInput(c.toUpperCase().slice(0, 9));
  }, []);

  const dayList = useMemo(() => (checked ? days(checked.range.first, checked.range.last) : []), [checked]);

  async function submitCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/holiday-bonus/check/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: codeInput }) });
      const d = await r.json();
      if (!d.ok) {
        trackStep("bonus", "code-refused", undefined, { error: String(d.reason ?? "error") });
        setError(d.error);
        return;
      }
      setChecked(d);
      if (d.firstName) setGuest((g) => ({ ...g, firstName: g.firstName || d.firstName }));
      trackStep("bonus", "code-ok", d.spa.slug);
      setStep("kind");
    } catch {
      setError("We couldn't check that code just now. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function loadDay(d: string, k: Kind | null = kind) {
    if (!checked || !k) return;
    setDate(d);
    setSlot(null);
    setSlots(null);
    setError(null);
    try {
      const r = await fetch(`/api/holiday-bonus/times/?code=${encodeURIComponent(checked.code)}&kind=${k}&date=${d}`);
      const j = await r.json();
      if (!j.ok) {
        setError(j.error);
        setSlots([]);
        return;
      }
      setSlots(j.slots);
    } catch {
      setError("We couldn't load times just now. Please try again.");
      setSlots([]);
    }
  }

  async function book() {
    if (!checked || !kind || !slot) return;
    setBusy(true);
    setError(null);
    trackStep("bonus", "booking", checked.spa.slug);
    try {
      const r = await fetch("/api/holiday-bonus/book/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: checked.code, kind, start: slot.start, staffId: slot.staffId, ...guest }),
      });
      const d = await r.json();
      if (!d.ok) {
        trackStep("bonus", "book-failed", checked.spa.slug, { error: String(d.reason ?? "error") });
        setError(d.error);
        if (d.reason === "taken" && date) {
          setStep("time");
          loadDay(date);
        }
        return;
      }
      setBooked(d);
      if (d.demo) trackStep("bonus", "demo-done", checked.spa.slug);
      setStep("done");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError(`We couldn't confirm your booking. Please call ${checked.spa.name} at ${checked.spa.phone} before trying again.`);
    } finally {
      setBusy(false);
    }
  }

  const detailsOk =
    guest.firstName.trim() && guest.lastName.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(guest.email.trim()) && guest.phone.replace(/\D/g, "").length >= 10 && agree;

  return (
    <main className="min-h-screen bg-[#F7F4E9] px-5 pb-24 pt-28 font-vance text-[#113D33] md:pt-32">
      <div className="mx-auto max-w-xl">
        <div className="text-center">
          <p className="text-xs uppercase tracking-[0.3em] text-[#4A776D]">Holiday bonus</p>
          <SwayCurve width={150} strokeWidth={2.2} animate className="mx-auto mb-5 mt-3 block text-[#4A776D]/85" />
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">
            {step === "done" ? "You're booked" : "Book your free express treatment"}
          </h1>
          {step !== "done" && (
            <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-[#113D33]/75">
              Your gift card came with a free 30-minute express facial or massage. Enter the code from your bonus email to pick a time.
            </p>
          )}
        </div>

        {checked?.demo && step !== "code" && step !== "done" && (
          <p role="status" className="mt-6 rounded-2xl bg-[#EBE4D1] px-4 py-3 text-center text-sm">
            Preview with a demo code: you can go through every step, and nothing is booked.
          </p>
        )}

        {/* Progress */}
        {step !== "code" && step !== "done" && (
          <ol className="mt-8 flex items-center justify-center gap-2 text-xs" aria-label="Steps">
            {(["kind", "time", "details"] as Step[]).map((s, i) => {
              const order = ["kind", "time", "details"];
              const state = order.indexOf(step) > i ? "done" : order.indexOf(step) === i ? "current" : "todo";
              return (
                <li key={s} aria-current={state === "current" ? "step" : undefined} className="flex items-center gap-2">
                  <span className={`h-2 w-8 rounded-full ${state === "todo" ? "bg-[#113D33]/15" : "bg-[#4A776D]"}`} />
                  <span className="sr-only">{["Treatment", "Time", "Your details"][i]} {state === "done" ? "(done)" : state === "current" ? "(current)" : ""}</span>
                </li>
              );
            })}
          </ol>
        )}

        {error && (
          <p role="alert" className="mt-6 rounded-2xl border border-[#B0412E]/30 bg-[#B0412E]/5 px-4 py-3 text-sm text-[#7a2a1d]">
            {error}
          </p>
        )}

        {/* 1. Code */}
        {step === "code" && (
          <form onSubmit={submitCode} className={`${card} mt-8 p-6 md:p-8`}>
            <label htmlFor="bonus-code" className="block text-sm font-semibold">
              Bonus code
            </label>
            <input
              id="bonus-code"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              inputMode="text"
              placeholder="ABCD-EFGH"
              maxLength={12}
              className={`${input} mt-2 text-center font-mono text-xl tracking-[0.25em]`}
            />
            <p className="mt-2 text-xs text-[#113D33]/60">You&apos;ll find it in your holiday bonus email. 8 letters and numbers.</p>
            <button type="submit" disabled={busy || codeInput.replace(/[^A-Za-z0-9]/g, "").length < 8} data-track="bonus-code-submit" className={`${pill} mt-6 w-full`}>
              {busy ? "Checking..." : "Continue"}
            </button>
          </form>
        )}

        {/* 2. Facial or massage */}
        {step === "kind" && checked && (
          <section className="mt-8">
            <p className="text-center text-sm text-[#113D33]/75">
              {checked.firstName ? `${checked.firstName}, your` : "Your"} bonus is for <strong>{checked.spa.name}</strong>, {checked.spa.address}.
            </p>
            <h2 className="mt-6 text-xl font-semibold">Choose your treatment</h2>
            <div className="mt-4 grid gap-4" role="radiogroup" aria-label="Treatment">
              {KINDS.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  role="radio"
                  aria-checked={kind === k.id}
                  data-track={`bonus-kind-${k.id}`}
                  onClick={() => {
                    setKind(k.id);
                    setStep("time");
                    loadDay(date ?? dayList[0], k.id);
                  }}
                  className={`${card} p-5 text-left transition-shadow hover:shadow-[0_22px_45px_-18px_rgba(17,61,51,0.3)] ${kind === k.id ? "ring-2 ring-[#4A776D]" : ""}`}
                >
                  <span className="block text-lg font-semibold">{k.label}</span>
                  <span className="mt-1 block text-sm leading-relaxed text-[#113D33]/70">{k.line}</span>
                  <span className="mt-3 inline-block text-xs uppercase tracking-[0.2em] text-[#4A776D]">Free with your code</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* 3. Day and time */}
        {step === "time" && checked && kind && (
          <section className="mt-8">
            <button type="button" onClick={() => setStep("kind")} className="text-sm text-[#4A776D] underline underline-offset-4" data-track="bonus-back-kind">
              {KINDS.find((k) => k.id === kind)!.label} · change
            </button>
            <h2 className="mt-4 text-xl font-semibold">Pick a day</h2>
            <div className="-mx-5 mt-3 flex gap-2 overflow-x-auto px-5 pb-2" role="radiogroup" aria-label="Day">
              {dayList.map((d) => {
                const l = dayLabel(d);
                const on = d === date;
                return (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={`${l.dow} ${l.md}`}
                    onClick={() => loadDay(d)}
                    data-track="bonus-day"
                    className={`flex min-w-[64px] shrink-0 flex-col items-center rounded-2xl px-3 py-2.5 text-sm transition-colors ${on ? "bg-[#113D33] text-white" : "bg-white text-[#113D33] shadow-[0_6px_18px_-12px_rgba(17,61,51,0.3)]"}`}
                  >
                    <span className="text-[11px] uppercase tracking-wider opacity-75">{l.dow}</span>
                    <span className="font-semibold">{l.md}</span>
                  </button>
                );
              })}
            </div>
            <h2 className="mt-6 text-xl font-semibold">Pick a time</h2>
            {slots === null ? (
              <p className="mt-3 text-sm text-[#113D33]/60" role="status">Loading times...</p>
            ) : slots.length === 0 ? (
              <p className="mt-3 text-sm text-[#113D33]/70">
                No open times this day. Try another day, or call {checked.spa.name} at{" "}
                <a href={`tel:${checked.spa.phone.replace(/[^\d+]/g, "")}`} className="underline">
                  {checked.spa.phone}
                </a>
                .
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Time">
                {slots.map((s) => (
                  <button
                    key={s.start}
                    type="button"
                    role="radio"
                    aria-checked={slot?.start === s.start}
                    onClick={() => setSlot(s)}
                    data-track="bonus-time"
                    className={`rounded-full px-3 py-2.5 text-sm font-semibold transition-colors ${slot?.start === s.start ? "bg-[#113D33] text-white" : "bg-white text-[#113D33] shadow-[0_6px_18px_-12px_rgba(17,61,51,0.3)]"}`}
                  >
                    {timeLabel(s.start)}
                  </button>
                ))}
              </div>
            )}
            <button type="button" disabled={!slot} onClick={() => setStep("details")} data-track="bonus-time-continue" className={`${pill} mt-8 w-full`}>
              Continue
            </button>
          </section>
        )}

        {/* 4. Details + confirm */}
        {step === "details" && checked && kind && slot && (
          <section className="mt-8">
            <div className={`${card} p-5`}>
              <p className="text-xs uppercase tracking-[0.2em] text-[#4A776D]">Your booking</p>
              <p className="mt-2 text-lg font-semibold">{KINDS.find((k) => k.id === kind)!.label}</p>
              <p className="text-sm text-[#113D33]/75">
                {dayLabel(slot.start.slice(0, 10)).dow}, {dayLabel(slot.start.slice(0, 10)).md} at {timeLabel(slot.start)} · {checked.spa.name}
              </p>
              <button type="button" onClick={() => setStep("time")} className="mt-2 text-sm text-[#4A776D] underline underline-offset-4" data-track="bonus-back-time">
                Change time
              </button>
            </div>

            <h2 className="mt-8 text-xl font-semibold">Your details</h2>
            <div className="mt-4 grid gap-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="sr-only">First name</span>
                  <input className={input} placeholder="First name" autoComplete="given-name" value={guest.firstName} onChange={(e) => setGuest({ ...guest, firstName: e.target.value })} />
                </label>
                <label className="block">
                  <span className="sr-only">Last name</span>
                  <input className={input} placeholder="Last name" autoComplete="family-name" value={guest.lastName} onChange={(e) => setGuest({ ...guest, lastName: e.target.value })} />
                </label>
              </div>
              <label className="block">
                <span className="sr-only">Email</span>
                <input className={input} type="email" placeholder="Email" autoComplete="email" value={guest.email} onChange={(e) => setGuest({ ...guest, email: e.target.value })} />
              </label>
              <label className="block">
                <span className="sr-only">Mobile number</span>
                <input className={input} type="tel" placeholder="Mobile number" autoComplete="tel" value={guest.phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} />
              </label>
            </div>
            <p className="mt-2 text-xs text-[#113D33]/60">If you&apos;ve been to {checked.spa.name} before, use the email on your account.</p>

            <div className="mt-6 rounded-2xl bg-[#EBE4D1] p-4 text-sm leading-relaxed">
              <p className="font-semibold">Before you book</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                <li>Booking uses your bonus code. It&apos;s one visit.</li>
                <li>Need a different time? Call {checked.spa.phone} ahead of your appointment and the front desk will move it.</li>
                <li>A missed appointment or a late cancellation uses up the bonus.</li>
                <li>Please arrive 15 minutes early.</li>
              </ul>
              <label className="mt-3 flex items-start gap-3">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 h-4 w-4 accent-[#113D33]" data-track="bonus-agree" />
                <span>I understand. Booking uses my code.</span>
              </label>
            </div>

            <button type="button" disabled={!detailsOk || busy} onClick={book} data-track="bonus-book" className={`${pill} mt-6 w-full`}>
              {busy ? "Booking..." : "Book my free treatment"}
            </button>
          </section>
        )}

        {/* 5. Done */}
        {step === "done" && booked && (
          <section className={`${card} mt-8 p-6 text-center md:p-8`}>
            {booked.demo && <p className="mb-4 rounded-2xl bg-[#EBE4D1] px-4 py-3 text-sm">Preview only: nothing was booked and no code was used.</p>}
            <p className="text-lg font-semibold">{KINDS.find((k) => k.id === booked.kind)!.label}</p>
            <p className="mt-1 text-[#113D33]/80">{booked.when}</p>
            <p className="mt-4 text-sm leading-relaxed text-[#113D33]/75">
              {booked.spa.name}
              <br />
              {booked.spa.address}
              <br />
              <a href={`tel:${booked.spa.phone.replace(/[^\d+]/g, "")}`} className="underline">
                {booked.spa.phone}
              </a>
            </p>
            <p className="mt-5 text-sm">Please arrive 15 minutes early. {booked.demo ? "" : "A confirmation is on its way to your email."}</p>
            {booked.demo && booked.flagged && (
              <p className="mt-4 text-xs text-[#113D33]/60">Demo of a flagged code: a real booking would add the red alert in Mindbody and email you and the spa.</p>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
