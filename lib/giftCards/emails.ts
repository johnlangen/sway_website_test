/**
 * The two gift card emails, in Sway's colors (the Spavia site's lib/email/gift-card.ts, 10/28):
 * the gift itself (to the recipient, now or 9 a.m. on the chosen date) and the buyer's receipt
 * (right away). Sent by delivery.ts through Resend. Mindbody sends neither: the sale goes to
 * Mindbody with no recipient, layout or receipt, so nothing arrives twice.
 *
 * Pure functions. No em dashes in copy.
 */
import { GIFT_CARD_TERMS } from "./catalog";
import { HOLIDAY_BONUS, bonusTerms, bonusWhereLine } from "@/lib/holidayBonus";

export type RenderedEmail = { subject: string; html: string; text: string };

export type GiftEmailInput = {
  /** phone is empty and `opening` set for a spa that isn't open yet (lib/giftCards/sites.ts) */
  spa: { name: string; address: string; phone: string; pageUrl: string; bookUrl: string; contactEmail: string; opening?: string };
  title: string;
  recipientName: string;
  senderName: string;
  message: string;
  value: number;
  code: string;
  /** Absolute artwork address on the site */
  artworkUrl: string;
  /** The gift's private page: view, download, print */
  giftUrl: string;
  logoUrl: string;
  /** Scannable barcode image under the number, for the front desk (lib/giftCards/barcode.ts) */
  barcodeUrl?: string;
};

export type GiftReceiptInput = GiftEmailInput & {
  recipientEmail: string;
  buyerName: string;
  amountPaid: number;
  cardLabel: string;
  saleId: number;
  purchasedOn: string;
  deliveryLabel: string;
  scheduled: boolean;
};

const FOREST = "#113D33";
const SAGE = "#4A776D";
const CREAM = "#F7F4E9";
const MUTED = "#3d6b60";

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
export const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
/** 175746437675 → 1757 4643 7675 (easier to read out at the desk) */
export const formatCode = (code: string) => code.replace(/\s+/g, "").replace(/(.{4})(?=.)/g, "$1 ");

function shell(title: string, preheader: string, logoUrl: string, body: string, terms = { title: "Gift card terms", text: GIFT_CARD_TERMS }) {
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
<div style="max-width:560px;margin:0 auto;padding:20px 24px 0;font-size:11px;line-height:1.6;color:${MUTED};text-align:left;"><strong>${esc(terms.title)}</strong><br>${esc(terms.text)}</div>
</td></tr>
</table>
</body>
</html>`;
}

const button = (href: string, label: string, dark = true) =>
  `<a href="${esc(href)}" style="display:inline-block;background:${dark ? FOREST : "#D7E5DD"};color:${dark ? "#ffffff" : FOREST};text-decoration:none;font-size:14px;font-weight:bold;padding:15px 28px;border-radius:999px;">${esc(label)}</a>`;

/** The gift, to the recipient */
export function giftEmail(i: GiftEmailInput): RenderedEmail {
  const subject = `${i.senderName} sent you a ${money(i.value)} Sway gift card`;
  const code = formatCode(i.code);
  const body = `
<tr><td style="padding:32px 32px 0;text-align:center;">
<img src="${esc(i.artworkUrl)}" width="360" alt="Your gift card design" style="display:block;width:100%;max-width:360px;height:auto;margin:0 auto;border-radius:12px;">
</td></tr>
<tr><td style="padding:28px 32px 0;text-align:center;">
<div style="font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${SAGE};">${esc(i.title)}</div>
<h1 style="margin:14px 0 0;font-size:26px;font-weight:bold;line-height:1.25;color:${FOREST};">${esc(i.recipientName)}, ${esc(i.senderName)} sent you a ${esc(money(i.value))} gift card</h1>
</td></tr>
${
  i.message
    ? `<tr><td style="padding:18px 44px 0;text-align:center;font-size:16px;line-height:1.6;font-style:italic;color:${FOREST};">&ldquo;${esc(i.message).replace(/\n/g, "<br>")}&rdquo;<div style="margin-top:8px;font-style:normal;font-size:13px;color:${MUTED};">From ${esc(i.senderName)}</div></td></tr>`
    : ""
}
<tr><td style="padding:26px 32px 0;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${CREAM};border-radius:12px;">
<tr><td style="padding:22px 24px;text-align:center;">
<div style="font-size:11px;letter-spacing:3px;text-transform:uppercase;color:${MUTED};">Gift card number</div>
<div style="margin-top:8px;font-size:26px;letter-spacing:3px;font-family:'Courier New',monospace;color:${FOREST};">${esc(code)}</div>
${i.barcodeUrl ? `<div style="margin-top:14px;"><img src="${esc(i.barcodeUrl)}" width="240" height="55" alt="Gift card barcode" style="display:block;margin:0 auto;width:240px;max-width:100%;height:auto;background:#ffffff;padding:8px;border-radius:6px;"></div>` : ""}
<div style="margin-top:8px;font-size:13px;color:${MUTED};">Value ${esc(money(i.value))} &middot; from ${esc(i.spa.name)}</div>
</td></tr>
</table>
</td></tr>
<tr><td style="padding:24px 32px 0;text-align:center;">${button(i.giftUrl, "View, download & print your gift")}</td></tr>
<tr><td style="padding:26px 32px 0;font-size:15px;line-height:1.65;color:${FOREST};">
<strong>How to use it</strong><br>
Book a massage, facial or recovery session online or by phone, then give this number at checkout. Your gift card works at any Sway or Spavia spa in the United States, never expires, and is ready to use 24 hours after purchase while the payment is verified.${i.spa.opening ? ` ${esc(i.spa.opening)}` : ""}
</td></tr>
<tr><td style="padding:22px 32px 0;text-align:center;">${button(i.spa.bookUrl, i.spa.opening ? `See ${i.spa.name}` : "Book your visit", false)}</td></tr>
<tr><td style="padding:26px 32px 30px;font-size:14px;line-height:1.6;color:${FOREST};">
<strong>${esc(i.spa.name)}</strong><br>
${esc(i.spa.address)}<br>
${i.spa.phone ? `<a href="tel:${i.spa.phone.replace(/\D/g, "")}" style="color:${FOREST};">${esc(i.spa.phone)}</a>` : `<a href="mailto:${esc(i.spa.contactEmail)}" style="color:${FOREST};">${esc(i.spa.contactEmail)}</a>`} &middot; <a href="${esc(i.spa.pageUrl)}" style="color:${SAGE};">${i.spa.opening ? "About this location" : "Hours and details"}</a><br>
<span style="font-size:12px;color:${MUTED};">Keep this email: the number is your gift card. Treat it like cash.</span>
</td></tr>`;
  const text = [
    `${i.title}`,
    "",
    `${i.recipientName}, ${i.senderName} sent you a ${money(i.value)} Sway gift card.`,
    i.message ? `\n"${i.message}"\nFrom ${i.senderName}` : "",
    `\nGift card number: ${code}`,
    `Value: ${money(i.value)}, from ${i.spa.name}`,
    `\nView, download or print your gift: ${i.giftUrl}`,
    `\nHow to use it: book a massage, facial or recovery session online or by phone, then give this number at checkout. Your gift card works at any Sway or Spavia spa in the United States, never expires, and is ready to use 24 hours after purchase while the payment is verified.${i.spa.opening ? ` ${i.spa.opening}` : ""}`,
    i.spa.opening ? "" : `\nBook: ${i.spa.bookUrl}`,
    `\n${i.spa.name}\n${i.spa.address}\n${i.spa.phone || i.spa.contactEmail}\n${i.spa.pageUrl}`,
    `\nKeep this email: the number is your gift card. Treat it like cash.`,
    `\nGift card terms: ${GIFT_CARD_TERMS}`,
  ]
    .filter((x) => x !== "")
    .join("\n");
  return { subject, html: shell(subject, `${money(i.value)} from ${i.senderName}, for ${i.spa.name}`, i.logoUrl, body), text };
}

/**
 * To the BUYER when the gift email to the recipient bounced (the Spavia site's giftBouncedEmail,
 * 11/30/2026; John: it has to look like the other gift emails, and no apologies). The gift's own
 * artwork, "Your gift is safe", the address that bounced in its own box so a typo jumps out, how to
 * share it (forward this email or send the link), and the gift link. No resend form.
 */
export function giftBouncedEmail(i: {
  spa: { name: string };
  senderName: string;
  recipientName: string;
  bouncedEmail: string;
  value: number;
  artworkUrl?: string;
  giftUrl: string;
  logoUrl: string;
  /** Sent days after the bounce: the purchase date, e.g. "November 18". Says it's a follow-up and that
   *  a gift already shared needs nothing. */
  lateSince?: string;
  /** The gift page with its "send it to a different email" form open (12/10/2026, the Spavia site's 12/9) */
  resendUrl?: string;
  /** Kept for older callers; says nothing by itself. The note only talks about a bonus code it
   *  actually shows (`bonus`): until 12/15/2026 it told the buyer to share a code it never gave. */
  bonusSameAddress?: boolean;
  /** The holiday bonus code went to the same address and bounced too: it rides along here, so
   *  forwarding this one email shares both (the Spavia site's f56fbfa) */
  bonus?: { code: string };
}): RenderedEmail {
  const bonusRow = i.bonus
    ? `<tr><td style="padding:16px 32px 0;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${CREAM};border:1px solid #B08D57;border-radius:12px;">
<tr><td style="padding:18px 24px;text-align:center;">
<div style="font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#B08D57;">Holiday bonus code</div>
<div style="margin-top:8px;font-size:24px;letter-spacing:4px;font-family:'Courier New',monospace;color:${FOREST};">${esc(i.bonus.code)}</div>
<div style="margin-top:8px;font-size:14px;line-height:1.5;color:${MUTED};">One complimentary ${HOLIDAY_BONUS.treatment}, valid ${HOLIDAY_BONUS.windowLabel}, only at ${esc(i.spa.name)}. It went to the same address, so it&#39;s here too.</div>
</td></tr>
</table>
</td></tr>`
    : "";
  const bonusShare = i.bonus ? ` The bonus code above goes with it: they call ${i.spa.name} and give the code to book, then bring it to the visit.` : "";
  const lateLine = i.lateSince
    ? `We're following up on your purchase from ${i.lateSince}. If you've already shared your gift with ${i.recipientName}, you're all set.`
    : "";
  const what = `${money(i.value)} gift card`;
  const subject = `Your gift to ${i.recipientName} didn't reach their inbox`;
  const body = `
${i.artworkUrl ? `<tr><td style="padding:32px 32px 0;text-align:center;"><img src="${esc(i.artworkUrl)}" width="360" alt="Your gift card design" style="display:block;width:100%;max-width:360px;height:auto;margin:0 auto;border-radius:12px;"></td></tr>` : ""}
<tr><td style="padding:28px 32px 0;text-align:center;">
<div style="font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${SAGE};">Your gift is safe</div>
<h1 style="margin:14px 0 0;font-size:26px;font-weight:bold;line-height:1.25;color:${FOREST};">We couldn&#39;t deliver your gift to ${esc(i.recipientName)}</h1>
<p style="margin:14px 0 0;font-size:15px;line-height:1.6;color:${FOREST};">${esc(i.senderName)}, the email with your ${esc(what)} from ${esc(i.spa.name)} bounced. The address may have a typo.</p>
${lateLine ? `<p style="margin:12px 0 0;font-size:15px;line-height:1.6;color:${FOREST};">${esc(lateLine)}</p>` : ""}
</td></tr>
<tr><td style="padding:24px 32px 0;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${CREAM};border-radius:12px;">
<tr><td style="padding:20px 24px;text-align:center;">
<div style="font-size:11px;letter-spacing:3px;text-transform:uppercase;color:${MUTED};">Email that bounced</div>
<div style="margin-top:8px;font-size:18px;color:${FOREST};word-break:break-all;">${esc(i.bouncedEmail)}</div>
</td></tr>
</table>
</td></tr>
${bonusRow}
${
  i.resendUrl
    ? `<tr><td style="padding:24px 32px 0;font-size:15px;line-height:1.65;color:${FOREST};">
<strong>Send it to the right address</strong><br>
Your gift card is purchased and ready. Enter ${esc(i.recipientName)}&#39;s correct email and we&#39;ll send it right away.${i.bonus ? " The bonus code above isn&#39;t resent: share it with them yourself." : ""}
</td></tr>
<tr><td style="padding:22px 32px 0;text-align:center;">${button(i.resendUrl, "Send to a different email")}</td></tr>
<tr><td style="padding:24px 32px 0;font-size:15px;line-height:1.65;color:${FOREST};">
<strong>Or share it yourself</strong><br>
Forward this email to ${esc(i.recipientName)}, or send them the link below. They can view, download or print the gift card from it.${esc(bonusShare)}
<div style="margin-top:12px;font-size:12px;line-height:1.5;word-break:break-all;"><a href="${esc(i.giftUrl)}" style="color:${FOREST};">${esc(i.giftUrl)}</a></div>
</td></tr>`
    : `<tr><td style="padding:24px 32px 0;font-size:15px;line-height:1.65;color:${FOREST};">
<strong>How to share it</strong><br>
Your gift card is purchased and ready. Forward this email to ${esc(i.recipientName)} at the right address, or send them the link below. They can view, download or print the gift card from it.${esc(bonusShare)}
</td></tr>
<tr><td style="padding:24px 32px 0;text-align:center;">${button(i.giftUrl, "Open the gift card")}
<div style="margin-top:14px;font-size:12px;line-height:1.5;color:${MUTED};word-break:break-all;">${esc(i.giftUrl)}</div>
</td></tr>`
}
<tr><td style="padding:26px 32px 30px;font-size:14px;line-height:1.6;color:${FOREST};">
Questions? Just reply to this email.<br>
<span style="font-size:12px;color:${MUTED};">Keep this email: the link opens your gift card.</span>
</td></tr>`;
  const text = [
    `${i.senderName}, we couldn't deliver your ${what} from ${i.spa.name} to ${i.recipientName}.`,
    `The email to ${i.bouncedEmail} bounced. The address may have a typo.`,
    ...(lateLine ? [lateLine] : []),
    ...(i.bonus
      ? [
          `\nHoliday bonus code: ${i.bonus.code}`,
          `One complimentary ${HOLIDAY_BONUS.treatment}, valid ${HOLIDAY_BONUS.windowLabel}, only at ${i.spa.name}. It went to the same address, so it's here too. They call ${i.spa.name} and give the code to book, then bring it to the visit.`,
        ]
      : []),
    ...(i.resendUrl
      ? [`\nYour gift card is purchased and ready. Send it to ${i.recipientName}'s correct email here:`, i.resendUrl, `\nOr forward this email, or send them this link to view, download or print it:`]
      : [`\nYour gift card is purchased and ready. Forward this email to ${i.recipientName} at the right address, or send them this link to view, download or print it:`]),
    i.giftUrl,
    `\nQuestions? Just reply to this email.`,
    `\nKeep this email: the link opens your gift card.`,
    `\nGift card terms: ${GIFT_CARD_TERMS}`,
  ].join("\n");
  return { subject, html: shell(subject, `The email to ${i.bouncedEmail} bounced. Your gift card is safe; here's how to share it.`, i.logoUrl, body), text };
}

const row = (label: string, value: string) =>
  `<tr><td style="padding:9px 0;border-bottom:1px solid #eee9da;font-size:13px;color:${MUTED};width:38%;vertical-align:top;">${esc(label)}</td><td style="padding:9px 0;border-bottom:1px solid #eee9da;font-size:14px;color:${FOREST};">${value}</td></tr>`;

/** The buyer's receipt, as soon as Mindbody confirms the sale */
export function receiptEmail(i: GiftReceiptInput): RenderedEmail {
  const subject = `Your Sway gift card for ${i.recipientName}`;
  const when = i.scheduled ? `We'll email it to ${i.recipientEmail} on ${i.deliveryLabel}.` : `We're emailing it to ${i.recipientEmail} now.`;
  const body = `
<tr><td style="padding:32px 32px 0;text-align:center;">
<img src="${esc(i.artworkUrl)}" width="200" alt="Your gift card design" style="display:block;width:100%;max-width:200px;height:auto;margin:0 auto;border-radius:10px;">
</td></tr>
<tr><td style="padding:24px 32px 0;text-align:center;">
<div style="font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${SAGE};">Thank you</div>
<h1 style="margin:14px 0 0;font-size:24px;font-weight:bold;line-height:1.3;color:${FOREST};">Your gift for ${esc(i.recipientName)} is taken care of</h1>
<p style="margin:14px 0 0;font-size:15px;line-height:1.6;color:${FOREST};">${esc(i.buyerName)}, you bought a ${esc(money(i.value))} gift card from ${esc(i.spa.name)}. ${esc(when)}</p>
</td></tr>
<tr><td style="padding:24px 32px 0;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0">
${row("Gift card", esc(`${money(i.value)} · ${i.title}`))}
${row("Charged", `${esc(money(i.amountPaid))} to ${esc(i.cardLabel)}`)}
${row("To", `${esc(i.recipientName)}<br><span style="color:${MUTED};">${esc(i.recipientEmail)}</span>`)}
${row("Delivery", esc(i.deliveryLabel))}
${row("From", `${esc(i.spa.name)}<br><span style="color:${MUTED};">${esc(i.spa.address)}</span>`)}
${row("Order", `#${i.saleId} &middot; ${esc(i.purchasedOn)}`)}
</table>
</td></tr>
<tr><td style="padding:24px 32px 0;text-align:center;">${button(i.giftUrl, "View, download or print the gift")}</td></tr>
<tr><td style="padding:22px 32px 30px;font-size:14px;line-height:1.6;color:${FOREST};">
Want to hand it over yourself? Print it from the link above. Need a change, or did it not arrive? Contact ${esc(i.spa.name)} at <a href="mailto:${esc(i.spa.contactEmail)}" style="color:${SAGE};">${esc(i.spa.contactEmail)}</a>${i.spa.phone ? ` or ${esc(i.spa.phone)}` : ""}.
</td></tr>`;
  const text = [
    `Thank you, ${i.buyerName}. You bought a ${money(i.value)} gift card from ${i.spa.name} for ${i.recipientName}. ${when}`,
    `\nGift card: ${money(i.value)} · ${i.title}`,
    `Charged: ${money(i.amountPaid)} to ${i.cardLabel}`,
    `To: ${i.recipientName} <${i.recipientEmail}>`,
    `Delivery: ${i.deliveryLabel}`,
    `From: ${i.spa.name}, ${i.spa.address}`,
    `Order: #${i.saleId}, ${i.purchasedOn}`,
    `\nView, download or print the gift: ${i.giftUrl}`,
    `\nNeed a change, or did it not arrive? Contact ${i.spa.name} at ${i.spa.contactEmail}${i.spa.phone ? ` or ${i.spa.phone}` : ""}.`,
    `\nGift card terms: ${GIFT_CARD_TERMS}`,
  ].join("\n");
  return { subject, html: shell(subject, `${money(i.value)} gift card for ${i.recipientName}. ${when}`, i.logoUrl, body), text };
}

// ---------------------------------------------------------------- holiday bonus (lib/holidayBonus.ts)
export type HolidayBonusEmailInput = {
  spa: GiftEmailInput["spa"];
  recipientName: string;
  /** Who bought it; omitted when the buyer kept the bonus */
  senderName?: string;
  code: string;
  logoUrl: string;
};

const GOLD = "#B08D57";

/** The bonus itself, to whoever the buyer chose: the code, then everything about using it as real text */
export function holidayBonusEmail(i: HolidayBonusEmailInput): RenderedEmail {
  const t = HOLIDAY_BONUS.treatment;
  const subject = i.senderName ? `${i.senderName} sent you a free ${t}` : `Your free ${t} at ${i.spa.name}`;
  const headline = i.senderName ? `${esc(i.recipientName)}, ${esc(i.senderName)} sent you a free ${t}` : `${esc(i.recipientName)}, your free ${t} is here`;
  const tel = `tel:${i.spa.phone.replace(/\D/g, "")}`;
  const body = `
<tr><td style="padding:34px 32px 0;text-align:center;">
<div style="font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${GOLD};">Holiday bonus</div>
<h1 style="margin:14px 0 0;font-size:26px;font-weight:bold;line-height:1.25;color:${FOREST};">${headline}</h1>
</td></tr>
<tr><td style="padding:26px 32px 0;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${CREAM};border:1px solid ${GOLD};border-radius:12px;">
<tr><td style="padding:22px 24px;text-align:center;">
<div style="font-size:11px;letter-spacing:3px;text-transform:uppercase;color:${MUTED};">Bonus code</div>
<div style="margin-top:8px;font-size:28px;letter-spacing:4px;font-family:'Courier New',monospace;color:${FOREST};">${esc(i.code)}</div>
<div style="margin-top:10px;font-size:14px;color:${FOREST};">One complimentary ${t}</div>
<div style="margin-top:4px;font-size:13px;color:${MUTED};">Valid ${HOLIDAY_BONUS.windowLabel} &middot; Only at ${esc(i.spa.name)}</div>
</td></tr>
</table>
</td></tr>
<tr><td style="padding:26px 32px 0;font-size:15px;line-height:1.65;color:${FOREST};">
<strong>How to use it</strong><br>
Call ${esc(i.spa.name)} to book and give the front desk this code on the call. They need it to book your bonus, and it can&#39;t be booked online. You choose a facial or a massage when you book. Bring the code to your visit too.<br><br>
This bonus is redeemable only at ${esc(i.spa.name)}, from ${HOLIDAY_BONUS.validFromLabel} through ${HOLIDAY_BONUS.expiresLabel}.
</td></tr>
<tr><td style="padding:22px 32px 0;text-align:center;">${button(tel, `Call ${i.spa.phone} to book`)}</td></tr>
<tr><td style="padding:26px 32px 30px;font-size:14px;line-height:1.6;color:${FOREST};">
<strong>${esc(i.spa.name)}</strong><br>
${esc(i.spa.address)}<br>
<a href="${tel}" style="color:${FOREST};">${esc(i.spa.phone)}</a> &middot; <a href="${esc(i.spa.pageUrl)}" style="color:${SAGE};">Hours and details</a><br>
<span style="font-size:12px;color:${MUTED};">Keep this email: the code is your bonus.</span>
</td></tr>`;
  const text = [
    `${i.recipientName}, ${i.senderName ? `${i.senderName} sent you` : "here is your"} a free ${t}.`,
    `\nBonus code: ${i.code}`,
    `One complimentary ${t}. Valid ${HOLIDAY_BONUS.windowLabel}. Only at ${i.spa.name}.`,
    `\nHow to use it: call ${i.spa.name} at ${i.spa.phone} to book and give the front desk this code on the call. They need it to book your bonus, and it can't be booked online. You choose a facial or a massage when you book. Bring the code to your visit too.`,
    `\n${i.spa.name}\n${i.spa.address}\n${i.spa.phone}\n${i.spa.pageUrl}`,
    `\nKeep this email: the code is your bonus.`,
    `\nHoliday bonus terms: ${bonusTerms(i.spa.name)}`,
  ].join("\n");
  return {
    subject,
    html: shell(subject, `Bonus code ${i.code}, only at ${i.spa.name}, valid ${HOLIDAY_BONUS.windowLabel}`, i.logoUrl, body, { title: "Holiday bonus terms", text: bonusTerms(i.spa.name) }),
    text,
  };
}

/** The rows the bonus block goes in front of: "How to use it" (gift email), the help block (receipt) */
const GIFT_ANCHOR = '<tr><td style="padding:26px 32px 0;font-size:15px;line-height:1.65;';
const RECEIPT_ANCHOR = '<tr><td style="padding:22px 32px 30px;font-size:14px;line-height:1.6;';

/**
 * Adds the "holiday bonus included" block to a rendered gift email or receipt.
 * `note` is the delivery line, e.g. "Your bonus code arrives in a separate email."
 */
export function withBonusLine(email: RenderedEmail, kind: "gift" | "receipt", spaName: string, note: string): RenderedEmail {
  const block = `<tr><td style="padding:26px 32px 0;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${CREAM};border:1px solid ${GOLD};border-radius:12px;">
<tr><td style="padding:18px 22px;font-size:14px;line-height:1.6;color:${FOREST};">
<div style="font-size:11px;letter-spacing:3px;text-transform:uppercase;color:${GOLD};">Holiday bonus included</div>
<div style="margin-top:8px;">Includes a free ${HOLIDAY_BONUS.treatment}, redeemable only at ${esc(spaName)}, ${HOLIDAY_BONUS.windowLabel}. Your gift card works at any Sway or Spavia spa.</div>
<div style="margin-top:8px;color:${MUTED};">${esc(note)}</div>
</td></tr>
</table>
</td></tr>
`;
  const at = email.html.indexOf(kind === "gift" ? GIFT_ANCHOR : RECEIPT_ANCHOR);
  return {
    ...email,
    html: at < 0 ? email.html : email.html.slice(0, at) + block + email.html.slice(at),
    text: `${email.text}\n\nHoliday bonus: ${bonusWhereLine(spaName)} ${note}`,
  };
}
