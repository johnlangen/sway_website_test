"use client";

import { useEffect, useRef, useState } from "react";
import EmailSuggestion, { useEmailSuggestion } from "@/app/components/EmailSuggestion";
import { trackStep } from "@/lib/ops/client";

/**
 * "Invite your friend" on a Private Remedy Room booking (lib/remedyPrivate): on the booking's done
 * screen (variant "done", set up from the new appointment) and on the host's invite page from their
 * email (variant "hostpage", from its link). Friend's first name (optional) + email, Send; or text
 * them the link (share sheet, else copy).
 *
 * Tracked (first-party, remedy_room flow; no names or addresses): invite-shown when the card is
 * ready on screen, invite-sent, invite-link-shared (variant share | copy), invite-failed (variant =
 * setup | send | link, with the message shown). Variant of shown/sent = done | hostpage.
 */

export type HostBooking = {
  hostFirstName: string;
  date: string;
  time: string;
  minutes: number;
  expired: boolean;
  /** Cancelled in Mindbody (12/16/2026): invites closed */
  cancelled?: boolean;
  invites: { firstName: string; to: string }[];
  accepted: { firstName: string } | null;
  /** Up to two friends (12/16/2026); older answers only carry `accepted` */
  guests?: { firstName: string }[];
  spotsLeft?: number;
};

const API = "/api/remedy-room/private";
const FALLBACK_ERROR = "Something went wrong. Please try again, or call us at (303) 476-6150.";

export async function privateApi<T>(action: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${API}/${action}/`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(typeof data?.message === "string" ? data.message : FALLBACK_ERROR) as Error & { code?: string };
    err.code = typeof data?.error === "string" ? data.error : undefined;
    throw err;
  }
  return data as T;
}

const inputClass =
  "w-full rounded-xl border border-[#113D33]/20 bg-white px-4 py-3 text-base text-[#113D33] placeholder:text-[#113D33]/55 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30";

export default function PrivateInviteCard({
  variant,
  setup,
  hostToken: tokenProp,
  booking: bookingProp,
  className = "",
}: {
  variant: "done" | "hostpage";
  setup?: { appointmentId: string; clientId: string };
  hostToken?: string;
  booking?: HostBooking;
  className?: string;
}) {
  const [token, setToken] = useState<string | null>(tokenProp ?? null);
  const [booking, setBooking] = useState<HostBooking | null>(bookingProp ?? null);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">(tokenProp ? "ready" : "loading");
  const [setupError, setSetupError] = useState<string | null>(null);

  const [friendName, setFriendName] = useState("");
  const [friendEmail, setFriendEmail] = useState("");
  const emailCheck = useEmailSuggestion(friendEmail, "remedy_room", "invite");
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  // Done screen: set the invites up from the booking just made (one retry: Mindbody can take a
  // moment to list a new appointment)
  const started = useRef(false);
  useEffect(() => {
    if (tokenProp || !setup || started.current) return;
    started.current = true;
    (async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const r = await privateApi<{ hostToken: string; booking: HostBooking }>("setup", setup);
          setToken(r.hostToken);
          setBooking(r.booking);
          setStatus("ready");
          return;
        } catch (e) {
          const err = e as Error & { code?: string };
          if (attempt === 0 && (err.code === "not_eligible" || err.code === "upstream" || !err.code)) {
            await new Promise((r) => setTimeout(r, 2500));
            continue;
          }
          setSetupError(err.message);
          setStatus("unavailable");
          trackStep("remedy_room", "invite-failed", "setup", { error: err.message });
          return;
        }
      }
    })();
  }, [setup, tokenProp]);

  // Seen: once, when the card is ready on screen
  const shownRef = useRef(false);
  useEffect(() => {
    if (status !== "ready" || shownRef.current) return;
    shownRef.current = true;
    trackStep("remedy_room", "invite-shown", variant);
  }, [status, variant]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!token || sending) return;
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(friendEmail.trim())) {
      setError("Enter your friend's email address.");
      return;
    }
    if (emailCheck.holdSubmit()) return;
    setSending(true);
    try {
      const r = await privateApi<{ sentTo: string; booking: HostBooking }>("invite", { hostToken: token, friendName: friendName.trim(), friendEmail: friendEmail.trim() });
      setSentTo(r.sentTo);
      setBooking(r.booking);
      setFriendName("");
      setFriendEmail("");
      trackStep("remedy_room", "invite-sent", variant);
    } catch (err) {
      const msg = (err as Error).message || FALLBACK_ERROR;
      setError(msg);
      trackStep("remedy_room", "invite-failed", "send", { error: msg });
    } finally {
      setSending(false);
    }
  }

  async function shareTheLink() {
    if (!token || sharing) return;
    setShareNote(null);
    setSharing(true);
    try {
      const r = await privateApi<{ url: string; hostFirstName: string; date: string; time: string }>("link", { hostToken: token });
      const text = `Join me for a private Remedy Room session at Sway on ${r.date} at ${r.time}. Tap to accept:`;
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        try {
          await navigator.share({ title: "Private Remedy Room at Sway", text, url: r.url });
          trackStep("remedy_room", "invite-link-shared", "share");
          return;
        } catch (e) {
          if ((e as Error)?.name === "AbortError") return; // they closed the share sheet
        }
      }
      try {
        await navigator.clipboard.writeText(`${text} ${r.url}`);
        setShareNote("Link copied. Paste it into a text to your friend.");
      } catch {
        setShareUrl(r.url);
        setShareNote("Copy this link and text it to your friend.");
      }
      trackStep("remedy_room", "invite-link-shared", "copy");
    } catch (err) {
      const msg = (err as Error).message || FALLBACK_ERROR;
      setShareNote(msg);
      trackStep("remedy_room", "invite-failed", "link", { error: msg });
    } finally {
      setSharing(false);
    }
  }

  // Copy the link itself (John 12/16: "a link to copy too"), for any app, not only the share sheet
  async function copyTheLink() {
    if (!token || sharing) return;
    setShareNote(null);
    setSharing(true);
    try {
      const r = await privateApi<{ url: string }>("link", { hostToken: token });
      try {
        await navigator.clipboard.writeText(r.url);
        setShareNote("Link copied. Paste it anywhere to send it to your friends.");
      } catch {
        setShareUrl(r.url);
        setShareNote("Copy this link and send it to your friends.");
      }
      trackStep("remedy_room", "invite-link-shared", "copy-button");
    } catch (err) {
      const msg = (err as Error).message || FALLBACK_ERROR;
      setShareNote(msg);
      trackStep("remedy_room", "invite-failed", "link", { error: msg });
    } finally {
      setSharing(false);
    }
  }

  const shell = `w-full rounded-2xl bg-white p-6 text-left shadow-[0_10px_30px_-18px_rgba(17,61,51,0.18)] ${className}`;

  if (status === "loading")
    return (
      <div className={shell} aria-busy="true">
        <p className="text-xs uppercase tracking-[0.3em] text-[#4A776D]">Private Remedy Room</p>
        <h2 className="mt-2 text-xl font-semibold text-[#113D33]">Invite your friend</h2>
        <div className="mt-4 h-11 w-full animate-pulse rounded-xl bg-[#F7F4E9]" />
        <div className="mt-3 h-11 w-full animate-pulse rounded-xl bg-[#F7F4E9]" />
      </div>
    );

  if (status === "unavailable")
    return (
      <div className={shell}>
        <p className="text-xs uppercase tracking-[0.3em] text-[#4A776D]">Private Remedy Room</p>
        <h2 className="mt-2 text-xl font-semibold text-[#113D33]">Bringing friends?</h2>
        <p className="mt-2 text-sm leading-relaxed text-[#113D33]/80">
          {setupError || FALLBACK_ERROR} You can also just bring them along: the room is yours, for you and up to two friends.
        </p>
        <a href="tel:3034766150" className="mt-4 inline-block text-sm font-semibold text-[#113D33] underline underline-offset-4" data-track="rr-invite-call">
          Call (303) 476-6150
        </a>
      </div>
    );

  const guests = booking?.guests ?? (booking?.accepted ? [booking.accepted] : []);
  const spotsLeft = booking?.spotsLeft ?? (guests.length ? 0 : 2);
  const coming = guests.map((g) => g.firstName || "Your friend").join(" and ");
  const comingLine = guests.length ? (
    <div role="status" className="mt-4 rounded-xl bg-[#D7E5DD]/70 px-4 py-3 text-sm text-[#113D33]">
      <span className="font-semibold">{coming}</span> {guests.length > 1 ? "are" : "is"} coming.
    </div>
  ) : null;

  if (booking && guests.length && spotsLeft <= 0)
    return (
      <div className={shell}>
        <p className="text-xs uppercase tracking-[0.3em] text-[#4A776D]">Private Remedy Room</p>
        <h2 className="mt-2 text-xl font-semibold text-[#113D33]">{coming} {guests.length > 1 ? "are" : "is"} coming</h2>
        <p className="mt-2 text-sm leading-relaxed text-[#113D33]/80">
          Your private room is full. See you {booking.date} at {booking.time}. Please arrive 15 minutes early.
        </p>
      </div>
    );

  if (booking?.cancelled)
    return (
      <div className={shell}>
        <p className="text-xs uppercase tracking-[0.3em] text-[#4A776D]">Private Remedy Room</p>
        <h2 className="mt-2 text-xl font-semibold text-[#113D33]">This booking was cancelled</h2>
        <p className="mt-2 text-sm leading-relaxed text-[#113D33]/80">
          Invites are closed.{guests.length ? ` Please let ${coming} know.` : ""} To book again, visit the{" "}
          <a href="/locations/denver-larimer/book-remedy-room/" className="font-semibold underline underline-offset-4" data-track="rr-invite-cancelled-rebook">
            Remedy Room booking page
          </a>{" "}
          or call us at (303) 476-6150.
        </p>
      </div>
    );

  if (booking?.expired)
    return (
      <div className={shell}>
        <p className="text-xs uppercase tracking-[0.3em] text-[#4A776D]">Private Remedy Room</p>
        <h2 className="mt-2 text-xl font-semibold text-[#113D33]">Invites are closed</h2>
        <p className="mt-2 text-sm leading-relaxed text-[#113D33]/80">This booking has already started. Questions? Call us at (303) 476-6150.</p>
      </div>
    );

  return (
    <div className={shell}>
      <p className="text-xs uppercase tracking-[0.3em] text-[#4A776D]">Private Remedy Room</p>
      <h2 className="mt-2 text-xl font-semibold text-[#113D33]">{guests.length ? "Invite one more friend" : "Invite your friends"}</h2>
      <p className="mt-2 text-sm leading-relaxed text-[#113D33]/80">
        {guests.length
          ? "There's room for one more, at no extra charge."
          : "Bring up to two friends at no extra charge. Invite them so the front desk has their names when you arrive."}
      </p>
      {comingLine}

      {sentTo && (
        <div role="status" className="mt-4 rounded-xl bg-[#113D33] px-4 py-3 text-sm text-white">
          Invite sent to <span className="font-semibold break-all">{sentTo}</span>. We&apos;ll email you when they accept.
        </div>
      )}

      {sentTo ? (
        <button
          type="button"
          data-track="rr-invite-another"
          onClick={() => setSentTo(null)}
          className="mt-3 text-sm font-semibold text-[#113D33] underline underline-offset-4"
        >
          {spotsLeft > 1 || !guests.length ? "Invite another friend" : "Send to a different email"}
        </button>
      ) : (
        <form onSubmit={send} noValidate className="mt-4 space-y-3">
          <div>
            <label htmlFor={`rr-friend-name-${variant}`} className="mb-1 block text-sm font-semibold text-[#113D33]">
              Friend&apos;s first name <span className="font-normal text-[#113D33]/60">(optional)</span>
            </label>
            <input
              id={`rr-friend-name-${variant}`}
              type="text"
              autoComplete="off"
              maxLength={40}
              value={friendName}
              onChange={(e) => setFriendName(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor={`rr-friend-email-${variant}`} className="mb-1 block text-sm font-semibold text-[#113D33]">
              Friend&apos;s email
            </label>
            <input
              id={`rr-friend-email-${variant}`}
              type="email"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={friendEmail}
              onChange={(e) => setFriendEmail(e.target.value)}
              aria-invalid={!!error}
              aria-describedby={error ? `rr-invite-error-${variant}` : undefined}
              className={inputClass}
            />
            <EmailSuggestion check={emailCheck} onUse={setFriendEmail} />
          </div>
          {error && (
            <p id={`rr-invite-error-${variant}`} role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <button
            type="submit"
            data-track="rr-invite-send"
            disabled={sending}
            aria-busy={sending}
            className="w-full rounded-full bg-[#113D33] py-3.5 text-base font-semibold text-white transition active:scale-[0.98] disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
          >
            {sending ? "Sending…" : "Send invite"}
          </button>
        </form>
      )}

      <div className="mt-4 border-t border-[#113D33]/10 pt-4">
        <button
          type="button"
          data-track="rr-invite-share-link"
          onClick={shareTheLink}
          disabled={sharing}
          aria-busy={sharing}
          className="w-full rounded-full border-2 border-[#113D33] py-3 text-base font-semibold text-[#113D33] transition hover:bg-[#113D33] hover:text-white active:scale-[0.98] disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
        >
          Text them the link instead
        </button>
        <button
          type="button"
          data-track="rr-invite-copy-link"
          onClick={copyTheLink}
          disabled={sharing}
          className="mt-2 w-full py-2 text-sm font-semibold text-[#113D33] underline underline-offset-4 disabled:opacity-60"
        >
          Copy the invite link
        </button>
        <div aria-live="polite">
          {shareNote && <p className="mt-2 text-sm text-[#113D33]/80">{shareNote}</p>}
          {shareUrl && (
            <input
              readOnly
              value={shareUrl}
              aria-label="Invite link"
              onFocus={(e) => e.currentTarget.select()}
              className="mt-2 w-full rounded-xl border border-[#113D33]/20 bg-[#F7F4E9] px-3 py-2 text-sm text-[#113D33]"
            />
          )}
        </div>
      </div>

      {booking && booking.invites.length > 0 && !sentTo && (
        <p className="mt-4 text-xs text-[#113D33]/70">
          Invited so far: {booking.invites.map((i) => (i.firstName ? `${i.firstName} (${i.to})` : i.to)).join(", ")}
        </p>
      )}
    </div>
  );
}
