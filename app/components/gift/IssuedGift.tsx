"use client";
import { useEffect, useRef, useState } from "react";
import type { GiftPageBonus, IssuedGift as Gift } from "@/lib/giftCards/delivery";
import { trackStep } from "@/lib/ops/client";

const code = (c: string) => c.replace(/\s+/g, "").replace(/(.{4})(?=.)/g, "$1 ");

/** A purchased gift opened by its private link: the card, Download PDF and Print */
export default function IssuedGift({ slug, token }: { slug: string; token: string }) {
  const [gift, setGift] = useState<Gift | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // A bounced gift: the buyer can send it to a corrected address (12/10/2026, the Spavia site's 12/9)
  const [resend, setResend] = useState<{ bouncedEmail: string } | null>(null);
  const [resendTo, setResendTo] = useState("");
  const [resent, setResent] = useState("");
  const [resendError, setResendError] = useState("");
  const resendRef = useRef<HTMLInputElement>(null);
  // The holiday bonus, when it's the recipient's (giftPageBonus; the Spavia site's 75872ce, 12/15/2026):
  // it also came as its own email, which was often missed
  const [bonus, setBonus] = useState<GiftPageBonus | null>(null);
  const request = (action: string, extra: Record<string, string> = {}) =>
    fetch(`/api/gift-cards/${action}/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug, token, ...extra }),
      cache: "no-store",
    });

  useEffect(() => {
    let active = true;
    request("gift")
      .then(async (r) => {
        const b = await r.json();
        if (!r.ok) throw Error(b.message || "This gift link isn't available.");
        if (!active) return;
        setGift(b.gift);
        if (b.bonus?.code) {
          setBonus(b.bonus);
          // Counted when shown (variant = location; never the code)
          trackStep("gift", "bonus-page-shown", slug);
        }
        if (b.resend) {
          setResend(b.resend);
          trackStep("gift", "resend-shown", slug);
          // Opened from the bounce email's "Send to a different email"
          if (new URLSearchParams(window.location.hash.slice(1)).get("resend") === "1") setTimeout(() => resendRef.current?.focus(), 300);
        }
      })
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, token]);

  async function download() {
    setBusy(true);
    setError("");
    try {
      const r = await request("pdf");
      if (!r.ok) throw Error("The PDF isn't available right now. You can still print the gift below.");
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = "Sway-gift-card.pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function sendAgain(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResendError("");
    trackStep("gift", "resend-tap", slug);
    try {
      const r = await request("resend", { email: resendTo });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(b.message || "We couldn't send it just now. Reply to the bounce email and we'll help.");
      setResent(b.sent?.to || resendTo);
      setResend(null);
      trackStep("gift", "resend-sent", slug);
    } catch (err) {
      setResendError((err as Error).message);
      trackStep("gift", "resend-failed", slug);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-6" aria-label="Your gift card">
      {resent && (
        <p role="status" className="mb-4 rounded-xl bg-[#E9EDDF] p-4 text-sm font-semibold">
          Sent to <span className="break-all">{resent}</span>. It should reach {gift?.recipient ?? "them"} in a minute or two. If it doesn&rsquo;t show up, have them check spam or
          promotions.
        </p>
      )}
      {resend && gift && (
        <form onSubmit={(e) => void sendAgain(e)} className="mb-6 rounded-2xl bg-white p-5 shadow-sm print:hidden sm:p-6">
          <h2 className="text-lg font-semibold">Send it to a different email</h2>
          <p className="mt-1 text-sm text-[#113D33]/80">
            The email to <span className="break-all font-semibold">{resend.bouncedEmail}</span> bounced. Enter {gift.recipient}&rsquo;s correct email and we&rsquo;ll send the gift right
            away.
          </p>
          <label htmlFor="gift-resend-email" className="mt-4 block text-sm font-semibold">
            {gift.recipient}&rsquo;s email
          </label>
          <div className="mt-1.5 flex flex-col gap-3 sm:flex-row">
            <input
              ref={resendRef}
              id="gift-resend-email"
              type="email"
              inputMode="email"
              autoComplete="off"
              required
              value={resendTo}
              onChange={(e) => setResendTo(e.target.value)}
              aria-invalid={resendError ? true : undefined}
              aria-describedby={resendError ? "gift-resend-error" : undefined}
              className="min-h-12 w-full rounded-xl border border-[#113D33]/25 bg-white px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-[#113D33]/40"
            />
            <button
              disabled={busy}
              data-track="gift-resend"
              className="min-h-12 shrink-0 rounded-full bg-[#113D33] px-6 py-3 font-semibold text-white transition hover:bg-[#0c2a23] disabled:opacity-60"
            >
              {busy ? "Sending…" : "Send the gift"}
            </button>
          </div>
          {resendError && (
            <p id="gift-resend-error" role="alert" className="mt-2 text-sm text-[#8a3b10]">
              {resendError}
            </p>
          )}
        </form>
      )}
      {error && (
        <p role="alert" className="mb-4 rounded-xl border border-[#B4541B]/40 bg-white p-4 text-sm text-[#8a3b10]">
          {error}
        </p>
      )}
      {!gift ? (
        !error && <p role="status">Opening your gift…</p>
      ) : (
        <>
          <article id="sway-issued-gift" className="overflow-hidden rounded-2xl bg-white shadow-[0_10px_30px_-15px_rgba(17,61,51,0.25)] print:shadow-none">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={gift.image} alt="Gift card design" width={600} height={600} className="mx-auto block aspect-square w-full max-w-sm object-cover sm:mt-8 sm:rounded-xl" />
            <div className="p-6 text-center sm:p-10">
              <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{gift.title}</h2>
              <p className="my-5 text-5xl font-semibold tracking-tight text-[#4A776D]">${gift.value.toFixed(2)}</p>
              <p>
                To {gift.recipient}
                <br />
                From {gift.sender}
              </p>
              {gift.message && <p className="mx-auto my-5 max-w-md whitespace-pre-wrap break-words italic leading-relaxed">“{gift.message}”</p>}
              <div className="mx-auto mt-8 max-w-sm rounded-xl bg-[#F7F4E9] p-5">
                <p className="text-xs uppercase tracking-[0.2em] text-[#113D33]/75">Gift card number</p>
                {gift.barcodeSvg && (
                  // The scannable barcode for the front desk (12/10/2026)
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(gift.barcodeSvg)}`}
                    alt="Gift card barcode"
                    width={240}
                    height={55}
                    className="mx-auto mt-3 h-auto w-60 max-w-full bg-white p-2"
                  />
                )}
                <p className="mt-2 break-all font-mono text-2xl tracking-widest">{code(gift.barcode)}</p>
              </div>
              <p className="mt-5 text-sm text-[#113D33]/75">
                Give this number when you book or check in. Purchased at {gift.spa}, {gift.address}. Questions? {gift.phone}.
              </p>
              <p className="mt-6 whitespace-pre-line text-left text-[11px] leading-relaxed text-[#113D33]/75">{gift.terms}</p>
            </div>
          </article>
          {bonus && (
            <section aria-labelledby="gift-bonus-title" className="mt-6 rounded-2xl border border-[#113D33]/15 bg-[#F7F4E9] p-6 text-center sm:p-8">
              <p className="text-xs uppercase tracking-[0.2em] text-[#113D33]/75">Holiday bonus</p>
              <h2 id="gift-bonus-title" className="mt-3 text-xl font-semibold tracking-tight sm:text-2xl">
                A free {bonus.treatment}
              </h2>
              <p className="mt-5 text-xs uppercase tracking-[0.2em] text-[#113D33]/75">Bonus code</p>
              <p className="mt-2 break-all font-mono text-2xl tracking-widest">{bonus.code}</p>
              {bonus.used ? (
                <p className="mt-4 text-sm text-[#113D33]/80">This bonus has been used.</p>
              ) : (
                <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-[#113D33]/80">
                  Valid {bonus.window}, only at {bonus.spa}. Call the spa and give this code to book (it can&apos;t be booked online), then bring it to your visit. It came in its own
                  email too.
                </p>
              )}
            </section>
          )}
          <div className="mt-5 flex flex-wrap gap-3 print:hidden">
            <button
              type="button"
              disabled={busy}
              onClick={() => void download()}
              className="min-h-12 rounded-full bg-[#113D33] px-6 py-3 font-semibold text-white transition hover:bg-[#0c2a23] disabled:opacity-60"
            >
              {busy ? "Preparing PDF…" : "Download gift PDF"}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-12 rounded-full border border-[#113D33] px-6 py-3 font-semibold text-[#113D33] transition hover:bg-[#113D33]/5"
            >
              Print gift card
            </button>
          </div>
        </>
      )}
    </section>
  );
}
