/**
 * The three private Remedy Room invite emails, in the gift emails' look (lib/giftCards/emails.ts):
 *  - to the host after booking: "Invite your friend to your private Remedy Room" (their invite page)
 *  - to the friend: "<Host> invited you to a private Remedy Room session at Sway" (the accept page)
 *  - to the host once the friend accepts: "<Friend> is coming to your private Remedy Room"
 * The friend's email carries only the host's FIRST name: never their last name, email or phone.
 * Pure functions. No em dashes in copy.
 */
import { esc } from "@/lib/giftCards/emails";

export type RenderedEmail = { subject: string; html: string; text: string };

export const SPA = {
  name: "Sway Wellness Spa, Larimer",
  address: "1428 Larimer St., Denver, CO 80202",
  phone: "(303) 476-6150",
  tel: "tel:3034766150",
};

const FOREST = "#113D33";
const SAGE = "#4A776D";
const CREAM = "#F7F4E9";
const MUTED = "#3d6b60";

function shell(title: string, preheader: string, logoUrl: string, body: string) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(title)}</title>
</head>
<body style="margin:0;padding:0;background:${CREAM};font-family:Helvetica,Arial,sans-serif;color:${FOREST};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${CREAM};">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;">
<tr><td style="background:${FOREST};padding:26px 32px;text-align:center;">
<img src="${esc(logoUrl)}" width="120" alt="Sway" style="display:inline-block;width:120px;height:auto;">
</td></tr>
${body}
<tr><td style="padding:22px 32px 28px;border-top:1px solid #e5e0cf;font-size:12px;line-height:1.6;color:${MUTED};text-align:center;">
Sway Wellness &middot; <a href="https://swaywellnessspa.com/" style="color:${MUTED};">swaywellnessspa.com</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

const button = (href: string, label: string) =>
  `<a href="${esc(href)}" style="display:inline-block;background:${FOREST};color:#ffffff;text-decoration:none;font-size:15px;font-weight:bold;padding:15px 30px;border-radius:999px;">${esc(label)}</a>`;

const eyebrow = (s: string) => `<div style="font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${SAGE};">${esc(s)}</div>`;

/** The booking block: when, where, arrive early, what to bring */
function visitBlock(when: string) {
  return `<tr><td style="padding:24px 32px 0;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${CREAM};border-radius:12px;">
<tr><td style="padding:20px 22px;font-size:15px;line-height:1.65;color:${FOREST};">
<strong>When</strong><br>${esc(when)}<br>
<div style="height:10px;"></div>
<strong>Where</strong><br>${esc(SPA.name)}<br>${esc(SPA.address)}<br>
<div style="height:10px;"></div>
Please arrive 15 minutes early, and bring a swimsuit or athleisure.
</td></tr>
</table>
</td></tr>`;
}

const visitText = (when: string) => [`When: ${when}`, `Where: ${SPA.name}, ${SPA.address}`, "Please arrive 15 minutes early, and bring a swimsuit or athleisure."];

const footerLine = () =>
  `<tr><td style="padding:24px 32px 30px;font-size:14px;line-height:1.6;color:${FOREST};">Questions? Call us at <a href="${SPA.tel}" style="color:${FOREST};">${esc(SPA.phone)}</a>.</td></tr>`;

export type HostInviteInput = { hostFirstName: string; when: string; hostUrl: string; logoUrl: string };

/** To the host, once per booking, right after a private booking */
export function hostInviteEmail(i: HostInviteInput): RenderedEmail {
  const subject = "Invite your friend to your private Remedy Room";
  const hi = i.hostFirstName ? `Hi ${i.hostFirstName},` : "Hi,";
  const body = `
<tr><td style="padding:32px 32px 0;text-align:center;">
${eyebrow("Private Remedy Room")}
<h1 style="margin:14px 0 0;font-size:26px;font-weight:bold;line-height:1.25;color:${FOREST};">Invite your friend</h1>
</td></tr>
<tr><td style="padding:20px 32px 0;font-size:16px;line-height:1.65;color:${FOREST};">
${esc(hi)}<br><br>
Your private Remedy Room is booked. The room is yours, and up to two friends come at no extra charge. Send them an invite so the front desk has their names when you arrive.
</td></tr>
<tr><td style="padding:24px 32px 0;text-align:center;">${button(i.hostUrl, "Invite your friend")}</td></tr>
${visitBlock(i.when)}
${footerLine()}`;
  const text = [
    hi,
    "",
    "Your private Remedy Room is booked. The room is yours, and up to two friends come at no extra charge. Send them an invite so the front desk has their names when you arrive.",
    "",
    `Invite your friend: ${i.hostUrl}`,
    "",
    ...visitText(i.when),
    "",
    `Questions? Call us at ${SPA.phone}.`,
  ].join("\n");
  return { subject, html: shell(subject, `Your private Remedy Room on ${i.when}. Bring up to two friends at no extra charge.`, i.logoUrl, body), text };
}

export type FriendInviteInput = { hostFirstName: string; friendFirstName: string; when: string; acceptUrl: string; logoUrl: string };

/** To the friend the host invited. Only the host's first name. */
export function friendInviteEmail(i: FriendInviteInput): RenderedEmail {
  const host = i.hostFirstName || "Your friend";
  const subject = `${host} invited you to a private Remedy Room session at Sway`;
  const hi = i.friendFirstName ? `Hi ${i.friendFirstName},` : "Hi,";
  const body = `
<tr><td style="padding:32px 32px 0;text-align:center;">
${eyebrow("You're invited")}
<h1 style="margin:14px 0 0;font-size:26px;font-weight:bold;line-height:1.25;color:${FOREST};">${esc(host)} invited you to a private Remedy Room session</h1>
</td></tr>
<tr><td style="padding:20px 32px 0;font-size:16px;line-height:1.65;color:${FOREST};">
${esc(hi)}<br><br>
${esc(host)} booked the Remedy Room at Sway privately: sauna, cold plunge, compression therapy and LED light therapy, with no other guests and at no extra charge for you. To accept, open the invite and add your name, and we'll save your spot on the schedule.
</td></tr>
<tr><td style="padding:24px 32px 0;text-align:center;">${button(i.acceptUrl, "Add your name to accept")}</td></tr>
${visitBlock(i.when)}
${footerLine()}`;
  const text = [
    hi,
    "",
    `${host} booked the Remedy Room at Sway privately: sauna, cold plunge, compression therapy and LED light therapy, with no other guests and at no extra charge for you. To accept, open the invite and add your name, and we'll save your spot on the schedule.`,
    "",
    `Add your name to accept: ${i.acceptUrl}`,
    "",
    ...visitText(i.when),
    "",
    `Questions? Call us at ${SPA.phone}.`,
  ].join("\n");
  return { subject, html: shell(subject, `${host} invited you to a private Remedy Room session on ${i.when}.`, i.logoUrl, body), text };
}

export type FriendAcceptedInput = { hostFirstName: string; friendFirstName: string; when: string; hostUrl: string; logoUrl: string };

/** To the host, once, when the friend accepts */
export function friendAcceptedEmail(i: FriendAcceptedInput): RenderedEmail {
  const friend = i.friendFirstName || "Your friend";
  const subject = `${friend} is coming to your private Remedy Room`;
  const hi = i.hostFirstName ? `Hi ${i.hostFirstName},` : "Hi,";
  const body = `
<tr><td style="padding:32px 32px 0;text-align:center;">
${eyebrow("Private Remedy Room")}
<h1 style="margin:14px 0 0;font-size:26px;font-weight:bold;line-height:1.25;color:${FOREST};">${esc(friend)} is coming</h1>
</td></tr>
<tr><td style="padding:20px 32px 0;font-size:16px;line-height:1.65;color:${FOREST};">
${esc(hi)}<br><br>
${esc(friend)} accepted your invite. See you soon.
</td></tr>
${visitBlock(i.when)}
<tr><td style="padding:24px 32px 0;text-align:center;">${button(i.hostUrl, "See your booking")}</td></tr>
${footerLine()}`;
  const text = [hi, "", `${friend} accepted your invite. See you soon.`, "", ...visitText(i.when), "", `Your booking: ${i.hostUrl}`, "", `Questions? Call us at ${SPA.phone}.`].join("\n");
  return { subject, html: shell(subject, `${friend} accepted your invite for ${i.when}.`, i.logoUrl, body), text };
}
