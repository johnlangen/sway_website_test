/**
 * Where the website's alert emails go, and how each one is addressed (12/15/2026). ONE place: every
 * part of the site that emails an alert about itself uses sendOpsAlertEmail (today the gift card
 * checkout, lib/giftCards/alerts.ts; the membership and founding alerts go to the /ops/ dashboard only,
 * through recordAlert, and send no email).
 *
 * John, 12/15/2026: "why are we sending that to contact??? ... WE SHOULD be the ones getting the email
 * like with spavia" (contact@swaywellnessspa.com is the Larimer front desk, which can't see the logs),
 * then: "they can go to websitesupport@spaviadayspa.com same as spavias. but make sure to just have
 * sway in the subject and email so i know its sway obviously."
 *
 *  - To: OPS_ALERT_EMAIL in Vercel (one address, or several separated by commas, as on the Spavia
 *    site), else OPS_ALERT_FALLBACK. Never a spa's inbox.
 *  - Subject always starts "[Sway site]", the sender's name is "Sway Website", and the last lines
 *    say it is the Sway website and link to Sway's /ops/ (no key in the link).
 *  - The per-sale "a gift card was sold" note is not an alert: it stays with the location's inbox
 *    (lib/giftCards/delivery.ts).
 */
/** The shared website support inbox (the same one the Spavia site's alerts go to). John chose it 12/15/2026. */
export const OPS_ALERT_FALLBACK = "websitesupport@spaviadayspa.com";
export const OPS_ALERT_PREFIX = "[Sway site]";
export const OPS_ALERT_FROM = "Sway Website <contact@swaywellnessspa.com>";

export function opsAlertRecipients(): string[] {
  const list = (process.env.OPS_ALERT_EMAIL || "")
    .split(",")
    .map((a) => a.trim())
    .filter((a) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(a));
  return list.length ? list : [OPS_ALERT_FALLBACK];
}

/** The email as it is sent. `from` says who on the site raised it ("the website's gift card checkout"). */
export function opsAlertEmail(subject: string, lines: string[], from = "the Sway website") {
  return {
    from: OPS_ALERT_FROM,
    to: opsAlertRecipients(),
    subject: subject.startsWith(OPS_ALERT_PREFIX) ? subject : `${OPS_ALERT_PREFIX} ${subject}`,
    text: [...lines, "", `Sent by ${from} (Sway Wellness Spa, swaywellnessspa.com). Recent alerts and events: https://swaywellnessspa.com/ops/ (open it with your login link). The same kind of alert is held for 30 minutes.`].join("\n\n"),
  };
}

/** Sends one alert email. Only on Vercel with the mail key; never throws. True when the mail service took it. */
export async function sendOpsAlertEmail(subject: string, lines: string[], from?: string): Promise<boolean> {
  if (!process.env.RESEND_API_KEY || !process.env.VERCEL) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(opsAlertEmail(subject, lines, from)),
      signal: AbortSignal.timeout(6000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
