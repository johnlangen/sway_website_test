/**
 * Email verification for the gift checkout (the Spavia site's MembershipAuth, 10/28 port).
 *
 * Every buyer proves their email with a 6-digit code before any account, saved card or past
 * purchase is shown or used: the receipt goes to that address, and a saved card can only be
 * charged by its owner. Codes are stored only as hashes, single use, 10 minutes, 5 tries; sends are
 * limited per email and per connection. Sessions are per location and last an hour.
 */
import { randomInt, randomUUID, timingSafeEqual } from "crypto";
import { GiftError, sha256, type GiftStore } from "./store";
import { isValidEmail, normalizeEmail } from "./catalog";
import { giftHelp, type GiftSite } from "./sites";
import { alert } from "./alerts";

export type GiftSession = {
  id: string;
  slug: string;
  email: string;
  /** The Mindbody client the buyer chose (or created) at this location */
  clientId?: string;
  expires: number;
  /**
   * "guest": the one-page checkout without the email code (12/10/2026, the Spavia site's gift_guest).
   * It pays with a new card only and never sees, picks or changes anything on a profile: the
   * account / choose / profile actions and saved cards need the code (no identity = verified).
   */
  identity?: "guest";
};

type Challenge = { email: string; slug: string; digest: string; expires: number };

const CODE_TTL = 600;
export const SESSION_TTL = 3600;

async function limited(store: GiftStore, key: string, max: number) {
  return (await store.incr(`rate:${key}`, 3600)) > max;
}

/**
 * Code limits (12/28/2026, the Spavia site's same-day fix after an Ann Arbor guest clicked "resend"
 * 46 times against a bare "please wait"): 4 codes per email every 15 minutes, with the real minutes
 * left and the spa's phone in the message, and a site-wide cap per hour so an attack rotating through
 * made-up emails and connections can't run up the mail account Sway shares with Spavia.
 * A normal day sends a few dozen gift codes; the cap only trips on something abnormal, and the
 * guest checkout (new card, no code) keeps working while it's tripped.
 */
const EMAIL_CODES = 4;
const EMAIL_WINDOW = 15 * 60;
export const SITE_CODES_PER_HOUR = 100;

const minutesLeft = (start: number | null, windowSec: number) =>
  Math.max(1, Math.ceil(((start ?? Date.now()) + windowSec * 1000 - Date.now()) / 60000));
const minutesWord = (n: number) => `${n} minute${n === 1 ? "" : "s"}`;

/** A fixed window that remembers when it started, so the message can say how long is left */
async function overWindow(store: GiftStore, key: string, max: number, windowSec: number): Promise<number | null> {
  await store.put(`rate-start:${key}`, Date.now(), windowSec, true);
  if ((await store.incr(`rate:${key}`, windowSec)) <= max) return null;
  return minutesLeft(await store.get<number>(`rate-start:${key}`), windowSec);
}

/** Issues a code for (location, email) and emails it. Returns the challenge id (kept in a cookie). */
export async function beginVerification(store: GiftStore, site: GiftSite, rawEmail: unknown, ip: string) {
  const email = normalizeEmail(rawEmail);
  if (!isValidEmail(email)) throw new GiftError("email", "Enter a valid email address.");
  if (!(await store.put(`code-cooldown:${sha256(site.slug + email)}`, 1, 30, true)))
    throw new GiftError("code_wait", "Please wait 30 seconds before requesting another code. Only the newest code works.", 429);
  const waitEmail = await overWindow(store, `email15:${sha256(email)}`, EMAIL_CODES, EMAIL_WINDOW);
  if (waitEmail)
    throw new GiftError(
      "code_limit",
      `You've asked for several codes. Use the newest one in your email (check spam too), or try again in ${minutesWord(waitEmail)}. You can also ${giftHelp(site)}.`,
      429,
    );
  const waitIp = await overWindow(store, `ip:${sha256(ip)}`, 20, 3600);
  if (waitIp)
    throw new GiftError(
      "code_limit_ip",
      `Too many codes requested from this connection. Please try again in ${minutesWord(waitIp)}, or ${giftHelp(site)}.`,
      429,
    );
  // Site-wide, per clock hour (all locations share one mail account)
  const hour = Math.floor(Date.now() / 3_600_000);
  const sent = await store.incr(`rate:site-codes:${hour}`, 3700);
  if (sent > SITE_CODES_PER_HOUR) {
    if (sent === SITE_CODES_PER_HOUR + 1)
      await alert(store, "gift-codes-paused", "Code emails paused (gift card checkout)", [
        `More than ${SITE_CODES_PER_HOUR} gift checkout code emails were requested this hour, far above a normal day.`,
        "New codes are paused until the top of the hour. Guests are told to try again or call the spa; checkout without a code (new card) still works.",
        "If this repeats, someone is likely sending codes to made-up emails. Check /ops/ and the Resend log (filter sender swaywellnessspa.com).",
      ]).catch(() => undefined);
    const left = Math.max(1, Math.ceil(((hour + 1) * 3_600_000 - Date.now()) / 60000));
    throw new GiftError("code_paused", `We can't send codes right now. Please try again in ${minutesWord(left)}, or ${giftHelp(site)}.`, 429);
  }
  const id = randomUUID();
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await store.put(`challenge:${id}`, { email, slug: site.slug, digest: sha256(id + code), expires: Date.now() + CODE_TTL * 1000 } satisfies Challenge, CODE_TTL);
  if (!(await sendCode(email, code, site))) {
    await store.remove(`challenge:${id}`);
    throw new GiftError("email_unavailable", "We couldn't send your code just now. Please try again in a minute, or use the Mindbody link below.", 503);
  }
  return id;
}

export async function verifyCode(store: GiftStore, site: GiftSite, challengeId: string, input: unknown): Promise<GiftSession> {
  const code = typeof input === "string" ? input.replace(/\D/g, "") : "";
  if (!/^[0-9a-f-]{36}$/.test(challengeId)) throw new GiftError("code", "That code has expired. Please request a new one.", 401);
  const challenge = await store.get<Challenge>(`challenge:${challengeId}`);
  if (
    (await store.incr(`code-attempt:${challengeId}`, CODE_TTL)) > 5 ||
    !challenge ||
    challenge.slug !== site.slug ||
    challenge.expires <= Date.now() ||
    !/^\d{6}$/.test(code) ||
    !timingSafeEqual(Buffer.from(challenge.digest), Buffer.from(sha256(challengeId + code)))
  )
    throw new GiftError("code", "That code is incorrect or has expired. Use the code from your newest email, or request a new one.", 401);
  // Single use: only the first of two simultaneous submits gets a session
  if (!(await store.put(`code-used:${challengeId}`, 1, CODE_TTL, true)))
    throw new GiftError("code", "This code has already been used. Request a new code.", 401);
  await store.remove(`challenge:${challengeId}`);
  const session: GiftSession = { id: randomUUID(), slug: site.slug, email: challenge.email, expires: Date.now() + SESSION_TTL * 1000 };
  await store.put(`session:${session.id}`, session, SESSION_TTL);
  return session;
}

export async function readSession(store: GiftStore, site: GiftSite, id: string | undefined): Promise<GiftSession> {
  const s = id && /^[0-9a-f-]{36}$/.test(id) ? await store.get<GiftSession>(`session:${id}`) : null;
  if (!s || s.slug !== site.slug || s.expires <= Date.now()) throw new GiftError("session", "Verify your email to continue.", 401);
  return s;
}

export async function saveSession(store: GiftStore, s: GiftSession) {
  const ttl = Math.ceil((s.expires - Date.now()) / 1000);
  if (ttl > 0) await store.put(`session:${s.id}`, s, ttl);
}

const FROM = "Sway Wellness <contact@swaywellnessspa.com>";

async function sendCode(to: string, code: string, site: GiftSite): Promise<boolean> {
  if (!process.env.RESEND_API_KEY) {
    if (!process.env.VERCEL) {
      // Local development only: the code goes to the server log instead of an inbox
      console.info(`[gift-cards] verification code for ${to}: ${code}`);
      return true;
    }
    console.error("[gift-cards] RESEND_API_KEY missing");
    return false;
  }
  try {
    const { resend } = await import("@/lib/resend");
    const { error } = await resend.emails.send({
      from: FROM,
      to,
      subject: `${code} is your Sway verification code`,
      text: [
        `Your Sway verification code is ${code}.`,
        "",
        `Enter it on the ${site.name} gift card page to continue. It expires in 10 minutes.`,
        "",
        "If you didn't request this, you can ignore this email. Nothing happens without the code.",
        "",
        `${site.name} · ${site.phone || site.contactEmail}`,
      ].join("\n"),
      html: `<div style="font-family:Helvetica,Arial,sans-serif;color:#113D33;max-width:440px;margin:0 auto;padding:24px">
  <p style="font-size:13px;letter-spacing:.15em;text-transform:uppercase;color:#4A776D;margin:0 0 16px">Sway Wellness</p>
  <p style="font-size:16px;margin:0 0 12px">Your verification code is</p>
  <p style="font-size:34px;font-weight:700;letter-spacing:.3em;margin:0 0 16px">${code}</p>
  <p style="font-size:14px;line-height:1.5;margin:0 0 16px">Enter it on the ${site.name} gift card page to continue. It expires in 10 minutes.</p>
  <p style="font-size:13px;line-height:1.5;color:#3d6b60;margin:0">If you didn't request this, you can ignore this email. Nothing happens without the code.</p>
</div>`,
    });
    if (error) {
      console.error("[gift-cards] code email failed:", error.name ?? error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error("[gift-cards] code email threw:", err instanceof Error ? err.message : "unknown");
    return false;
  }
}
