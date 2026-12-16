/**
 * After Mindbody confirms a sale: the issued gift, its two emails and its printable PDF (the Spavia
 * site's gift-delivery.ts, 10/28 port).
 *
 *  - The purchase proof and the issued gift are saved before any email: delivery can never trigger
 *    a purchase, and a gift whose email fails is still viewable and printable from its link.
 *  - Each email is sent once: a 45 s send lock plus Resend's idempotency key (remembered 24 h). A
 *    send that didn't answer is retried with the same key only inside that window; after 23 h it's
 *    marked for a person rather than risk a duplicate. A bounced or stuck gift email alerts.
 *  - Every gift email is CHECKED after it goes out (the reconcile job, confirmGiftDelivered): a gift
 *    sent right away is checked a couple of minutes later, a gift sent on a later date after its
 *    send time. A bounce tells the buyer (with the gift link, so they can forward or print it) and
 *    alerts the team. Once a gift sent on a later date reaches the recipient's mail server, the
 *    buyer gets one note saying so (the Spavia site, 10/30). Unconfirmed after 2 days alerts.
 *  - The location's inbox gets a note of every gift card sold on the site (Spavia, 10/30).
 *  - The gift's private link (#gift=<token>) is the only way to open it. The issued gift is keyed
 *    by the token's hash; the purchase record and the stored email payloads hold the link itself
 *    (needed to resend it), so treat this Redis data as private.
 */
import { readFile } from "fs/promises";
import { join } from "path";
import { randomUUID } from "crypto";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { GiftError, sha256, type GiftStore } from "./store";
import { GIFT_ACTIVATION_NOTICE, GIFT_CARD_TERMS } from "./catalog";
import { absoluteArtwork, artworkFile, ART_PATH } from "./artwork";
import { giftDeliveryLabel } from "./schedule";
import { giftBarcodeUrl } from "./barcode";
import { giftEmail, receiptEmail, formatCode, holidayBonusEmail, withBonusLine, giftBouncedEmail, esc, money } from "./emails";
import { HOLIDAY_BONUS } from "@/lib/holidayBonus";
import { bonusCodeForCard, issueBonusCode } from "./bonus";
import { recordServerError } from "@/lib/ops/record";
import { alert } from "./alerts";
import { RECORD_TTL, type GiftResult, type PurchaseRecord } from "./checkout";
import { bookPath, giftCheckoutPath, giftReach, giftSite, publicOrigin, type GiftSite } from "./sites";

export type IssuedGift = {
  slug: string;
  spa: string;
  address: string;
  phone: string;
  title: string;
  recipient: string;
  sender: string;
  message: string;
  value: number;
  barcode: string;
  /** Site-relative artwork */
  image: string;
  printImage: string;
  terms: string;
  /** Sent to the gift page only, never stored */
  barcodeSvg?: string;
};

export type Delivery = {
  firstAttempt: number;
  state: "pending" | "sent" | "needs_help";
  id?: string;
  lastEvent?: string;
  checkedAt?: number;
  payload: Record<string, unknown>;
};

export const FROM = "Sway Wellness <contact@swaywellnessspa.com>";
export const BAD_EVENTS = ["bounced", "failed", "suppressed", "canceled"];
/** Resend events that mean the recipient's mail server has it */
export const ARRIVED_EVENTS = ["delivered", "opened", "clicked", "complained"];

/** A gift email to check once it has gone out (the reconcile job reads this list) */
export type GiftToConfirm = { order: string; slug: string; at: number };
const CONFIRM_LIST = "confirm";
/** A gift sent right away is checked this long after: enough for a bad address to bounce */
export const CONFIRM_AFTER = 2 * 60000;

export async function giftAccess(store: GiftStore, token: string): Promise<IssuedGift> {
  if (!/^[a-f0-9]{64}$/.test(token)) throw new GiftError("gift", "This gift link isn't valid.", 404);
  const gift = await store.get<IssuedGift>(`issued:${sha256(token)}`);
  if (!gift) throw new GiftError("gift", "This gift link isn't available. Please contact the spa and we'll resend it.", 404);
  return gift;
}

/** Exported for the staff tools in corrections.ts (12/15/2026); every email still goes through here. */
export async function sendOnce(store: GiftStore, key: string, payload: Record<string, unknown>): Promise<Delivery | null> {
  let delivery = await store.get<Delivery>(key);
  if (!delivery?.id) {
    const owner = randomUUID();
    if (await store.put(`${key}:lock`, owner, 45, true)) {
      try {
        delivery = await store.get<Delivery>(key);
        if (!delivery?.id) {
          delivery ||= { firstAttempt: Date.now(), state: "pending", payload };
          if (Date.now() - delivery.firstAttempt > 23 * 3600000) delivery.state = "needs_help";
          await store.put(key, delivery, RECORD_TTL);
          if (delivery.state !== "needs_help" && process.env.RESEND_API_KEY) {
            try {
              const res = await fetch("https://api.resend.com/emails", {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
                  "Content-Type": "application/json",
                  "Idempotency-Key": `sway-${key}`,
                },
                body: JSON.stringify(delivery.payload),
                signal: AbortSignal.timeout(15000),
              });
              const result = (await res.json().catch(() => ({}))) as { id?: unknown; message?: unknown };
              if (res.ok && typeof result.id === "string") {
                delivery = { ...delivery, id: result.id, state: "sent" };
                await store.put(key, delivery, RECORD_TTL);
              } else console.error("[gift-cards] email not accepted", res.status, String(result.message ?? ""));
            } catch {
              /* Stays pending with the same idempotency key for the next try */
            }
          }
        }
      } finally {
        await store.release(`${key}:lock`, owner);
      }
    }
  }
  // Delivered, bounced…: Resend's latest event, read at most every 30 s
  if (delivery?.id && Date.now() - (delivery.checkedAt || 0) > 30000) {
    try {
      const res = await fetch(`https://api.resend.com/emails/${encodeURIComponent(delivery.id)}`, {
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const event = (await res.json()) as { last_event?: unknown };
        delivery.lastEvent = String(event.last_event || "");
        delivery.checkedAt = Date.now();
        await store.put(key, delivery, RECORD_TTL);
      }
    } catch {
      /* An accepted email stays sent if the status read fails */
    }
  }
  return delivery;
}

const dateIn = (ms: number, zone: string) => new Date(ms).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: zone });

/**
 * What every email about one gift is built from: the spa block, the gift's own details and its
 * private link. Used by fulfillGift and by the staff corrections (corrections.ts), so a corrected
 * email is drawn from exactly the same parts as the first one.
 */
export function giftMailBase(r: PurchaseRecord & { receipt: NonNullable<PurchaseRecord["receipt"]> }, site: GiftSite) {
  const q = r.gift;
  const design = q.product.designs.find((d) => d.id === q.designId) ?? q.product.designs[0];
  const origin = publicOrigin();
  const giftUrl = `${origin}${giftCheckoutPath(site.slug)}#gift=${r.token}`;
  const spa = {
    name: site.name,
    address: site.address,
    phone: site.phone,
    pageUrl: `${origin}/locations/${site.slug}/`,
    // A spa that isn't open yet has nothing to book: the button goes to its page
    bookUrl: site.opening ? `${origin}/locations/${site.slug}/` : `${origin}${bookPath(site.slug)}`,
    contactEmail: site.contactEmail,
    opening: site.opening,
  };
  const base = {
    spa,
    title: q.title,
    recipientName: q.recipient,
    senderName: q.sender,
    message: q.message,
    value: r.receipt.value,
    code: r.receipt.barcode,
    artworkUrl: absoluteArtwork(design.image),
    giftUrl,
    logoUrl: `${origin}/gift-cards/sway-logo-white.png`,
    barcodeUrl: giftBarcodeUrl(origin, r.receipt.barcode),
  };
  return { design, giftUrl, spa, base };
}

/** Issues the gift and sends (or schedules) its email and the buyer's receipt. Safe to repeat. */
export async function fulfillGift(store: GiftStore, order: string): Promise<GiftResult> {
  const r = await store.get<PurchaseRecord>(`purchase:${order}`);
  if (!r?.receipt || r.result.state !== "purchased") throw new GiftError("gift", "Purchase confirmation is still pending.", 409);
  const q = r.gift;
  const site = giftSite(q.slug) as GiftSite;
  const { design, giftUrl, spa, base } = giftMailBase({ ...r, receipt: r.receipt }, site);
  const gift: IssuedGift = {
    slug: site.slug,
    spa: site.name,
    address: site.address,
    // How to reach the spa: its phone, or its email where there is no phone line yet
    phone: giftReach(site),
    title: q.title,
    recipient: q.recipient,
    sender: q.sender,
    message: q.message,
    value: r.receipt.value,
    barcode: r.receipt.barcode,
    image: design.image,
    printImage: design.printImage,
    terms: `${GIFT_CARD_TERMS}${q.product.terms ? `\n\n${q.product.terms}` : ""}`,
  };
  await store.put(`issued:${sha256(r.token)}`, gift, RECORD_TTL);

  const scheduled = Boolean(q.scheduledAt && Date.parse(q.scheduledAt) > Date.now());
  const deliveryLabel = q.scheduledAt ? giftDeliveryLabel(q.deliveryDate, true, site.zone) : "Right after purchase";
  // Holiday bonus (lib/holidayBonus.ts), fixed at quote time. The same card always gets the same
  // code, so a repeat run is safe, and a code that can't be issued never holds up the gift: the next
  // run (the guest's status check or the reconcile job) tries again.
  const bonus = q.giftBonus;
  const bonusLater = Boolean(bonus?.scheduledAt && Date.parse(bonus.scheduledAt) > Date.now());
  const bonusWhen = bonus?.scheduledAt ? `on ${giftDeliveryLabel(bonus.date, true, site.zone)}` : "right away";
  let bonusCode = "";
  if (bonus) {
    try {
      bonusCode = (
        await issueBonusCode(store, {
          site,
          saleId: r.receipt.saleId,
          barcode: r.receipt.barcode,
          value: r.receipt.value,
          buyerName: q.sender,
          buyerEmail: r.email,
          bonus,
          purchasedAt: new Date(r.startedAt),
        })
      ).code;
    } catch (e) {
      console.error("[gift-cards] bonus code", order, e);
      // Once per order on /ops/ (the reconcile job retries every 5 minutes; the alert below repeats)
      if (await store.put(`bonus-error:${order}`, 1, RECORD_TTL, true).catch(() => false))
        await recordServerError("gift", site.slug, "bonus-code", e instanceof Error ? e.message : "could not issue").catch(() => undefined);
    }
  }
  // The gift card's recipient only hears about a bonus that's theirs (same inbox: a gift the buyer
  // sent to their own email and kept the bonus on counts too)
  const gEmail = bonus && bonus.email === q.recipientEmail ? withBonusLine(giftEmail(base), "gift", site.name, "Your bonus code arrives in a separate email.") : giftEmail(base);
  const rEmailPlain = receiptEmail({
    ...base,
    recipientEmail: q.recipientEmail,
    buyerName: q.sender,
    amountPaid: r.receipt.amount,
    cardLabel: q.cardLastFour ? `card ending in ${q.cardLastFour}` : "your card",
    saleId: r.receipt.saleId,
    purchasedOn: dateIn(r.startedAt, site.timezone),
    deliveryLabel,
    scheduled: Boolean(q.scheduledAt),
  });
  const rEmail = bonus
    ? withBonusLine(
        rEmailPlain,
        "receipt",
        site.name,
        bonus.who === "self" ? `You kept the bonus: we'll email your bonus code to ${bonus.email} ${bonusWhen}.` : `We'll email the bonus code to ${bonus.name} (${bonus.email}) ${bonusWhen}.`,
      )
    : rEmailPlain;
  const [delivery, receipt] = await Promise.all([
    sendOnce(store, `delivery:${order}`, {
      from: FROM,
      reply_to: site.contactEmail,
      to: [q.recipientEmail],
      tags: [{ name: "type", value: "gift" }],
      ...gEmail,
      ...(scheduled ? { scheduled_at: q.scheduledAt } : {}),
    }),
    sendOnce(store, `receipt:${order}`, {
      from: FROM,
      reply_to: site.contactEmail,
      to: [r.email],
      tags: [{ name: "type", value: "gift-receipt" }],
      ...rEmail,
    }),
  ]);
  // After the gift and the receipt, so it never lands in the inbox ahead of the gift it belongs to
  const bonusDelivery =
    bonus && bonusCode
      ? await sendOnce(store, `bonusmail:${order}`, {
          from: FROM,
          reply_to: site.contactEmail,
          to: [bonus.email],
          tags: [{ name: "type", value: "gift-bonus" }],
          ...holidayBonusEmail({ spa, recipientName: bonus.name, senderName: bonus.who === "self" ? undefined : q.sender, code: bonusCode, logoUrl: base.logoUrl }),
          ...(bonusLater ? { scheduled_at: bonus.scheduledAt } : {}),
        })
      : null;
  // The location's inbox gets a note of every gift card sold on the site, so the desk knows about
  // it before the guest walks in (the Spavia site, 10/30). Never holds up the gift.
  let deskNotePending = false;
  try {
    const lines = [
      `A ${money(r.receipt.value)} gift card was purchased on the website for ${site.name}.`,
      `From: ${q.sender} (${r.email})`,
      `To: ${q.recipient} (${q.recipientEmail}), ${q.scheduledAt ? `scheduled for ${deliveryLabel}` : "sent right away"}`,
      `Paid: ${money(r.receipt.amount)} · Mindbody sale #${r.receipt.saleId}`,
      ...(bonus ? [`Holiday bonus (free ${HOLIDAY_BONUS.treatment}): to ${bonus.name} (${bonus.email}), ${bonusWhen}${bonusCode ? `. Code ${bonusCode}, look it up in Atlas under Holiday Bonus` : ""}`] : []),
    ];
    // The gift itself, for the desk to open, download or print and pass on when a guest typed the
    // recipient's address wrong (the Spavia site, 11/30/2026: Mindbody's store let the desk pull
    // the graphic, website gifts didn't)
    const deskLine = "View, download or print the gift card (to pass it on if the recipient's email was wrong):";
    const deskNote = await sendOnce(store, `spa-notice:${order}`, {
      from: FROM,
      reply_to: r.email,
      to: [site.contactEmail],
      tags: [{ name: "type", value: "gift-spa-notice" }],
      subject: `Online gift card: ${money(r.receipt.value)} for ${q.recipient}`,
      text: [...lines, "", deskLine, giftUrl].join("\n"),
      html: `<div style="font:14px/1.6 Arial,sans-serif;color:#113D33">${lines.map((l) => `<p style="margin:0 0 8px">${esc(l)}</p>`).join("")}<p style="margin:16px 0 8px">${esc(deskLine)}<br><a href="${giftUrl}" style="color:#113D33;font-weight:bold">Open the gift card</a></p></div>`,
    });
    deskNotePending = !deskNote?.id && deskNote?.state !== "needs_help";
  } catch {
    /* a note for the desk never holds up the guest's gift */
  }
  // Once the gift email is with Resend, it goes on the list the reconcile job checks after it's due
  if (delivery?.id) {
    try {
      const at = scheduled ? Date.parse(q.scheduledAt!) : Date.now() + CONFIRM_AFTER;
      if (await store.put(`confirm-noted:${order}`, 1, RECORD_TTL, true)) await store.sadd(CONFIRM_LIST, JSON.stringify({ order, slug: site.slug, at } satisfies GiftToConfirm));
    } catch {
      /* the guest's own delivery check still reads the status */
    }
  }
  // A guest was promised a bonus and it hasn't gone out
  const bonusStuck = !bonus
    ? ""
    : !bonusCode
      ? "the bonus code couldn't be issued"
      : bonusDelivery?.state === "needs_help"
        ? "the bonus email gave up after 23 hours"
        : BAD_EVENTS.includes(bonusDelivery?.lastEvent || "")
          ? `the bonus email ${bonusDelivery?.lastEvent}`
          : "";
  if (bonusStuck)
    await alert(store, `gift-bonus:${order}`, `Holiday bonus not delivered (${site.name})`, [
      `Order ${r.result.reference}, Mindbody sale #${r.receipt.saleId}: ${bonusStuck}.`,
      `The gift card itself is fine. The buyer (${r.email}) was promised a free ${site.name} holiday bonus for ${bonus!.name} (${bonus!.email})${bonusCode ? `, code ${bonusCode}` : ""}. Opening the gift's status retries it; the same card keeps the same code.`,
    ]);
  const bonusPending = Boolean(bonus) && (!bonusCode || (!bonusDelivery?.id && bonusDelivery?.state !== "needs_help"));
  // A paid gift whose email can't go out needs a person
  const stuck = [
    delivery?.state === "needs_help" && "the gift email gave up after 23 hours",
    BAD_EVENTS.includes(delivery?.lastEvent || "") && `the gift email ${delivery?.lastEvent}`,
    receipt?.state === "needs_help" && "the buyer's receipt gave up after 23 hours",
  ].filter(Boolean) as string[];
  if (stuck.length)
    await alert(store, `gift-email:${order}`, `Gift card email not delivered (${site.name})`, [
      `Order ${r.result.reference}, Mindbody sale #${r.receipt.saleId}: ${stuck.join("; ")}.`,
      `The gift card is purchased in Mindbody. Email the buyer (${r.email}) the gift link, or ask for a new recipient address: ${giftUrl}`,
    ]);
  const deliveryCheckNeeded = (!delivery?.id && delivery?.state !== "needs_help") || (!receipt?.id && receipt?.state !== "needs_help") || bonusPending;
  // An email still not out is retried by the reconcile job even after the guest leaves
  // (the desk's note too, though the guest is never asked to wait on it)
  try {
    if (deliveryCheckNeeded || deskNotePending) await store.sadd("deliveries", order);
    else await store.srem("deliveries", order);
  } catch {
    /* the guest's own checks retry it too */
  }
  return {
    ...r.result,
    giftToken: r.token,
    deliveryCheckNeeded,
    ...(bonus
      ? {
          bonus: !bonusCode
            ? "Your purchase includes a free holiday bonus treatment. Its code is still being prepared: use “Check email delivery” below to check again."
            : bonusDelivery?.id
              ? `Holiday bonus: the code for a free ${site.name} treatment is ${bonusLater ? `scheduled for ${giftDeliveryLabel(bonus.date, true, site.zone)}` : "on its way"} to ${bonus.email}.`
              : `Holiday bonus: the code for a free ${site.name} treatment hasn't been emailed yet. Use “Check email delivery” below, or contact ${site.name}.`,
        }
      : {}),
    buyerReceipt: receipt?.id
      ? "Your receipt is on its way to your email."
      : receipt?.state === "needs_help"
        ? `Your receipt email didn't send, but your gift card is purchased. Contact ${site.name} if you need a copy.`
        : "Your receipt email is still sending. Use “Check email delivery” below to check again.",
    delivery: delivery?.id
      ? BAD_EVENTS.includes(delivery.lastEvent || "")
        ? `Your gift is ready, but the email to ${q.recipientEmail} bounced. Download the gift below to share it yourself, or contact ${site.name} and we'll resend it.`
        : ARRIVED_EVENTS.includes(delivery.lastEvent || "")
          ? `Gift email delivered to ${q.recipientEmail}.`
          : scheduled
            ? `Gift email scheduled for ${deliveryLabel} to ${q.recipientEmail}.`
            : `Gift email on its way to ${q.recipientEmail}.`
      : delivery?.state === "needs_help"
        ? `Your gift is ready, but its email didn't send. Download it below to share it yourself, or contact ${site.name} and we'll resend it.`
        : "Your gift is ready. Its email isn't confirmed yet: use “Check email delivery” below to check again.",
  };
}

// ---------------------------------------------------------------- after it's sent
export async function giftsToConfirm(store: GiftStore): Promise<{ raw: string; item: GiftToConfirm }[]> {
  return (await store.smembers(CONFIRM_LIST)).flatMap((raw) => {
    try {
      return [{ raw, item: JSON.parse(raw) as GiftToConfirm }];
    } catch {
      return [];
    }
  });
}
export const dropGiftToConfirm = (store: GiftStore, raw: string) => store.srem(CONFIRM_LIST, raw);

/**
 * A gift email, checked after it was due (the reconcile job, every 5 minutes until settled):
 *   "failed"    it bounced (or the bonus email did): the buyer is told, with the gift link, and the
 *               team is alerted. Once per order.
 *   "waiting"   not with the recipient's mail server yet: checked again next run.
 *   "notified"  a gift sent on a later date arrived, and the buyer got their one "it was delivered" note.
 *   "delivered" a gift sent right away arrived (the buyer already saw that on screen).
 *   "gone"      no such purchase, or its email never left (the retry list handles that).
 */
export async function confirmGiftDelivered(store: GiftStore, order: string): Promise<"failed" | "waiting" | "notified" | "delivered" | "gone"> {
  const r = await store.get<PurchaseRecord>(`purchase:${order}`);
  const sent = await store.get<Delivery>(`delivery:${order}`);
  if (!r?.receipt || !sent?.id || !sent.payload) return "gone";
  const q = r.gift;
  const site = giftSite(q.slug) as GiftSite;
  // With an id already recorded, sendOnce only reads the latest status: it never sends again
  const delivery = await sendOnce(store, `delivery:${order}`, sent.payload);
  const bonusSent = await store.get<Delivery>(`bonusmail:${order}`);
  const bonusDelivery = bonusSent?.id ? await sendOnce(store, `bonusmail:${order}`, bonusSent.payload) : null;
  const giftEvent = delivery?.lastEvent || "";
  const bonusEvent = bonusDelivery?.lastEvent || "";
  const giftUrl = `${publicOrigin()}${giftCheckoutPath(site.slug)}#gift=${r.token}`;
  const shell = (paragraphs: string[]) => `<div style="max-width:560px;margin:0 auto;padding:32px 24px;font:15px/1.6 Helvetica,Arial,sans-serif;color:#113D33">${paragraphs.map((p) => `<p>${p}</p>`).join("")}</div>`;

  if (BAD_EVENTS.includes(giftEvent) || BAD_EVENTS.includes(bonusEvent)) {
    const giftBad = BAD_EVENTS.includes(giftEvent);
    const bonusBad = BAD_EVENTS.includes(bonusEvent);
    // The buyer first (so the alert can say what they already have), then the team
    const giftTold = giftBad ? await notifyBuyerBounced(store, order).catch(() => false) : false;
    // The bonus code: in the gift's note when both went to the same address, else in a note of its own
    const bonusTold = bonusBad ? await notifyBuyerBonusBounced(store, order).catch(() => false) : false;
    const what = [giftBad && `the gift email to ${q.recipientEmail} ${giftEvent}`, bonusBad && `the holiday bonus email to ${q.giftBonus?.email} ${bonusEvent}`].filter(Boolean).join("; ");
    const bonusLine = !bonusBad
      ? ""
      : bonusTold
        ? ` The buyer${giftBad ? "" : ` (${r.email})`} also has the holiday bonus code to forward. To send it to a corrected address yourself, use Gift cards on /ops/.`
        : ` The buyer does not have the bonus code (it went to their own address, or the note didn't send): ask the buyer (${r.email}) for a working address, then send it from Gift cards on /ops/ or read them the code from Atlas (Holiday Bonus).`;
    await alert(store, `gift-bounced:${order}`, `Gift card email not delivered (${site.name})`, [
      `Order ${r.result.reference}, Mindbody sale #${r.receipt.saleId}: ${what}.`,
      `The gift card is purchased in Mindbody.${giftBad ? ` The buyer (${r.email}) ${giftTold ? "has been emailed" : "should have been emailed (the note didn't send: check)"} the gift link to forward to the right address, so there is nothing to do unless they reply: ${giftUrl}` : ""}${bonusLine}`,
    ]);
    return "failed";
  }
  if (!ARRIVED_EVENTS.includes(giftEvent)) return "waiting";
  // A bonus email due at the same time as the gift is waited for too; one sent earlier has long arrived
  if (bonusDelivery?.id && !ARRIVED_EVENTS.includes(bonusEvent)) return "waiting";
  if (!sent.payload.scheduled_at) return "delivered";
  const lines = [
    `Hi ${q.sender},`,
    `Your ${money(r.receipt.value)} ${site.name} gift card was delivered to ${q.recipient} (${q.recipientEmail}) today.`,
    `You can still view, download or print it anytime: ${giftUrl}`,
    `Thank you for sharing Sway!`,
  ];
  const notice = await sendOnce(store, `delivered:${order}`, {
    from: FROM,
    reply_to: site.contactEmail,
    to: [r.email],
    tags: [{ name: "type", value: "gift-delivered" }],
    subject: `Your gift to ${q.recipient} was delivered`,
    text: lines.join("\n\n"),
    html: shell([
      `Hi ${esc(q.sender)},`,
      `Your ${esc(money(r.receipt.value))} ${esc(site.name)} gift card was delivered to ${esc(q.recipient)} (${esc(q.recipientEmail)}) today.`,
      `<a href="${giftUrl}" style="color:#113D33;font-weight:bold">View, download or print the gift card</a> anytime.`,
      `Thank you for sharing Sway!`,
    ]),
  });
  return notice?.id ? "notified" : "waiting";
}

// ---------------------------------------------------------------- a bounce, told to the buyer
/** A "[Preview]" of an email to a staff address: sent right away, recorded nowhere, changes nothing. */
export async function sendPreview(payload: Record<string, unknown>, previewTo: string): Promise<boolean> {
  if (!process.env.RESEND_API_KEY) return false;
  const { scheduled_at: _later, ...now } = payload;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ...now, to: [previewTo], subject: `[Preview] ${String(now.subject ?? "")}`, tags: [{ name: "type", value: "gift-preview" }] }),
      signal: AbortSignal.timeout(15000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * The gift email bounced: the buyer gets one branded note (emails.ts giftBouncedEmail) with the
 * address that bounced and the gift link to forward. When the holiday bonus went to the same
 * address it bounced too, so its code rides along in this note (the Spavia site's f56fbfa, ported
 * 12/15/2026: Sway's note told the buyer to share a bonus code it never showed). One notice per
 * bounced address. `previewTo` sends the same note to a staff address only and changes nothing.
 * True once the note is with the mail service.
 */
export async function notifyBuyerBounced(store: GiftStore, order: string, previewTo?: string): Promise<boolean> {
  const r = await store.get<PurchaseRecord>(`purchase:${order}`);
  const sent = await store.get<Delivery>(`delivery:${order}`);
  if (!r?.receipt || !sent?.payload || !r.email) return false;
  const q = r.gift;
  const site = giftSite(q.slug) as GiftSite;
  const giftUrl = `${publicOrigin()}${giftCheckoutPath(site.slug)}#gift=${r.token}`;
  const bouncedAddress = q.recipientEmail.trim().toLowerCase();
  const sameAddress = Boolean(q.giftBonus && q.giftBonus.email.trim().toLowerCase() === bouncedAddress);
  const bonusCode = sameAddress ? await bonusCodeForCard(store, site, r.receipt.barcode).catch(() => undefined) : undefined;
  // Told later than two days after buying (a scheduled gift, or a backlog): one calm follow-up
  // line with the purchase date, no apology.
  const design = q.product.designs.find((d) => d.id === q.designId) ?? q.product.designs[0];
  const late = Date.now() - r.startedAt > 2 * 86400000;
  const note = giftBouncedEmail({
    spa: { name: site.name },
    senderName: q.sender,
    recipientName: q.recipient,
    bouncedEmail: q.recipientEmail,
    value: r.receipt.value,
    artworkUrl: design ? absoluteArtwork(design.image) : undefined,
    giftUrl,
    // The gift page offers "send it to a different email" while this bounce stands (giftResendFor)
    resendUrl: `${giftUrl}&resend=1`,
    ...(bonusCode ? { bonus: { code: bonusCode } } : {}),
    logoUrl: `${publicOrigin()}/gift-cards/sway-logo-white.png`,
    lateSince: late ? new Date(r.startedAt).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: site.timezone }) : undefined,
  });
  const payload = { from: FROM, reply_to: site.contactEmail, to: [r.email], tags: [{ name: "type", value: "gift-bounced" }], ...note };
  if (previewTo) return sendPreview(payload, previewTo);
  await store.put(`resend-token:${sha256(r.token)}`, order, RECORD_TTL);
  // One notice per bounced address: if a corrected address bounces too, the buyer hears again.
  // The first keeps the original key, so a recheck of the first bounce never sends a copy.
  const firstBounced = await store.get<string>(`bounced-address:${order}`);
  if (!firstBounced) await store.put(`bounced-address:${order}`, bouncedAddress, RECORD_TTL);
  const noticeKey = !firstBounced || firstBounced === bouncedAddress ? `bounced:${order}` : `bounced:${order}:${sha256(bouncedAddress).slice(0, 16)}`;
  const notice = await sendOnce(store, noticeKey, payload);
  // The buyer has the bonus code for this address: the bonus's own bounce needs no second note
  if (notice?.id && bonusCode) await store.put(`bonus-covered:${order}`, bouncedAddress, RECORD_TTL);
  return Boolean(notice?.id);
}

/**
 * The holiday bonus email bounced: the buyer gets that same email once, with a line on top saying
 * it bounced and to forward it, so the code isn't lost (the Spavia site's f56fbfa, after a guest
 * there never got a code that had bounced; Sway only alerted the team). Skipped when the gift's own
 * bounce note already carried the code for this address, and when the bonus went to the buyer's own
 * address (a note there would bounce too: the alert asks a person). One notice per bounced address.
 * `previewTo` sends it to a staff address only and changes nothing. True once the buyer has the code.
 */
export async function notifyBuyerBonusBounced(store: GiftStore, order: string, previewTo?: string): Promise<boolean> {
  const r = await store.get<PurchaseRecord>(`purchase:${order}`);
  const sent = await store.get<Delivery>(`bonusmail:${order}`);
  if (!r?.receipt || !sent?.id || !sent.payload || !r.email) return false;
  const site = giftSite(r.gift.slug) as GiftSite;
  const to = String((sent.payload.to as string[] | undefined)?.[0] || r.gift.giftBonus?.email || "")
    .trim()
    .toLowerCase();
  if (!previewTo && (await store.get<string>(`bonus-covered:${order}`)) === to) return true;
  if (!previewTo && to === r.email.trim().toLowerCase()) return false;
  const name = r.gift.giftBonus?.name || r.gift.recipient;
  const lead = `The email with the holiday bonus code for ${name} bounced (${to}). The address may have a typo. Forward this email to ${name} at the right address: the code below is theirs.`;
  const help = "Questions? Just reply to this email.";
  const top = `<div style="max-width:560px;margin:0 auto;padding:24px 24px 0;font:15px/1.6 Helvetica,Arial,sans-serif;color:#113D33;"><p style="margin:0;">${esc(lead)}</p><p style="margin:8px 0 0;">${help}</p></div>`;
  const payload = {
    from: FROM,
    reply_to: site.contactEmail,
    to: [r.email],
    tags: [{ name: "type", value: "gift-bonus-bounced" }],
    subject: `Your holiday bonus for ${name} didn't reach their inbox`,
    text: `${lead}\n\n${help}\n\n---\n\n${String(sent.payload.text ?? "")}`,
    html: String(sent.payload.html ?? "").replace(/(<body[^>]*>)/, (body) => body + top),
  };
  if (previewTo) return sendPreview(payload, previewTo);
  const first = await store.get<string>(`bonus-bounced-address:${order}`);
  if (!first) await store.put(`bonus-bounced-address:${order}`, to, RECORD_TTL);
  const notice = await sendOnce(store, !first || first === to ? `bonus-bounced:${order}` : `bonus-bounced:${order}:${sha256(to).slice(0, 16)}`, payload);
  if (notice?.id) await store.put(`bonus-covered:${order}`, to, RECORD_TTL);
  return Boolean(notice?.id);
}

/** Has the bonus email bounced? If so the buyer gets the code to forward (once per address). Never sends the bonus itself. */
export async function checkBonusBounced(store: GiftStore, order: string): Promise<"none" | "ok" | "told" | "failed"> {
  const b = await store.get<Delivery>(`bonusmail:${order}`);
  if (!b?.id || !b.payload) return "none";
  const now = await sendOnce(store, `bonusmail:${order}`, b.payload);
  if (!BAD_EVENTS.includes(now?.lastEvent || "")) return "ok";
  return (await notifyBuyerBonusBounced(store, order)) ? "told" : "failed";
}

// ---------------------------------------------------------------- a bounced gift, sent again
const RESEND_LIMIT = 3;
const BOUNCED = ["bounced", "failed", "suppressed"];

/**
 * Whether the gift page should offer "send it to a different email" (the Spavia site's 12/9 change,
 * ported 12/10/2026: a buyer with the forwarding link still wrote in to have it resent). Only after the
 * buyer was told the gift bounced, only while its latest email has bounced, 3 times per gift at most.
 * Anyone with the link can already see and print the card, so choosing where its email goes gives
 * nothing new away.
 */
export async function giftResendFor(store: GiftStore, token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const order = await store.get<string>(`resend-token:${sha256(token)}`);
  if (!order) return null;
  const [r, sent, used] = await Promise.all([
    store.get<PurchaseRecord>(`purchase:${order}`),
    store.get<Delivery>(`delivery:${order}`),
    store.get<number>(`resend-count:${order}`),
  ]);
  if (!r?.receipt || r.token !== token || !sent?.id || !sent.payload) return null;
  if (!BOUNCED.includes(sent.lastEvent || "")) return null;
  if ((used || 0) >= RESEND_LIMIT) return null;
  return { order, record: r, sent, bouncedEmail: r.gift.recipientEmail };
}

/**
 * Sends a bounced gift again, right away, to a corrected address: the gift page's form (the buyer)
 * and the ops route (a person, from the alert's gift link). The purchase record takes the new
 * address and the delivery checks follow the new email from here on.
 */
export async function resendBouncedGift(store: GiftStore, token: string, rawEmail: string, by: "buyer" | "ops") {
  const offer = await giftResendFor(store, token);
  if (!offer) throw new GiftError("gift", "This gift can't be sent again from here. Reply to the bounce email and we'll help.", 409);
  const to = rawEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to) || to.length > 254) throw new GiftError("email", "Enter a valid email address.");
  if (to === offer.bouncedEmail.trim().toLowerCase()) throw new GiftError("email", "That's the address that bounced. Check it for a typo.");
  const { order, record: r, sent } = offer;
  if ((await store.incr(`resend-count:${order}`, RECORD_TTL)) > RESEND_LIMIT) throw new GiftError("gift", "This gift can't be sent again from here. Reply to the bounce email and we'll help.", 409);
  const { scheduled_at: _was, ...payload } = sent.payload;
  const again = await sendOnce(store, `delivery:${order}:fix:${sha256(to).slice(0, 16)}`, { ...payload, to: [to] });
  if (!again?.id) {
    const site = giftSite(r.gift.slug);
    await alert(store, `gift-resend:${order}`, `Gift card: a resend to a corrected address didn't send (${site?.name ?? r.gift.slug})`, [
      `Order ${r.result.reference}, Mindbody sale #${r.receipt!.saleId}: the ${by === "buyer" ? "buyer" : "team"} asked to send the bounced gift to ${to}, and the email didn't go out.`,
      `The gift card is purchased in Mindbody. Send the buyer (${r.email}) the gift link to share: ${publicOrigin()}${giftCheckoutPath(r.gift.slug)}#gift=${r.token}`,
    ]);
    throw new GiftError("gift", "We couldn't send it just now. Reply to the bounce email and we'll send it for you.", 502);
  }
  await store.put(`purchase:${order}`, { ...r, gift: { ...r.gift, recipientEmail: to } } satisfies PurchaseRecord, RECORD_TTL);
  await store.put(`delivery:${order}`, again, RECORD_TTL);
  // Checked a few minutes later like any gift sent right away (a bounce of this one tells the buyer again)
  await store.sadd(CONFIRM_LIST, JSON.stringify({ order, slug: r.gift.slug, at: Date.now() + CONFIRM_AFTER } satisfies GiftToConfirm)).catch(() => undefined);
  return { to, recipient: r.gift.recipient };
}

async function publicFile(path: string) {
  return readFile(join(process.cwd(), "public", path));
}

/** A one-page keepsake built only from the issued card, plus a page of terms */
export async function giftPdf(g: IssuedGift): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  let font: PDFFont;
  let bold: PDFFont;
  try {
    const fk = await import("@pdf-lib/fontkit");
    const fontkit = (fk as unknown as { default?: typeof fk }).default ?? fk;
    doc.registerFontkit(fontkit);
    // Ligatures off: subsetting drew "fi" as a broken glyph
    const features = { liga: false, clig: false, dlig: false };
    font = await doc.embedFont(await publicFile("assets/fonts/vance-text.otf"), { features });
    bold = await doc.embedFont(await publicFile("assets/fonts/vance-regular.otf"), { features });
  } catch {
    font = await doc.embedFont(StandardFonts.Helvetica);
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  }
  const forest = rgb(17 / 255, 61 / 255, 51 / 255);
  const sage = rgb(74 / 255, 119 / 255, 109 / 255);
  const W = 612;
  let page = doc.addPage([W, 792]);
  page.drawRectangle({ x: 0, y: 0, width: W, height: 792, color: rgb(247 / 255, 244 / 255, 233 / 255) });
  page.drawRectangle({ x: 28, y: 28, width: W - 56, height: 736, color: rgb(1, 1, 1) });

  const centered = (text: string, y: number, size: number, f = font, color = forest) => {
    let s = size;
    while (s > 8 && f.widthOfTextAtSize(text, s) > W - 120) s -= 1;
    page.drawText(text, { x: (W - f.widthOfTextAtSize(text, s)) / 2, y, size: s, font: f, color });
  };
  const wrapped = (text: string, y: number, size: number, maxLines: number, color = forest) => {
    const words = text.replace(/\s+/g, " ").trim().split(" ");
    const lines: string[] = [];
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(next, size) > W - 140 && line) {
        lines.push(line);
        line = w;
      } else line = next;
    }
    if (line) lines.push(line);
    for (const l of lines.slice(0, maxLines)) {
      centered(l, y, size, font, color);
      y -= size * 1.5;
    }
    return y;
  };

  try {
    const logo = await doc.embedPng(await publicFile("gift-cards/sway-logo-green.png"));
    const d = logo.scaleToFit(110, 40);
    page.drawImage(logo, { x: (W - d.width) / 2, y: 712, width: d.width, height: d.height });
  } catch {
    centered("SWAY", 720, 28, bold);
  }
  try {
    const file = artworkFile(g.printImage) || artworkFile(g.image);
    if (!file) throw Error();
    const art = await doc.embedJpg(await publicFile(`${ART_PATH.slice(1)}${file}`));
    const d = art.scaleToFit(250, 250);
    page.drawImage(art, { x: (W - d.width) / 2, y: 444, width: d.width, height: d.height });
  } catch {
    /* The number and value still print without the artwork */
  }
  centered(g.title, 404, 22, bold);
  centered(`$${g.value.toFixed(2)}`, 360, 34, bold, sage);
  centered(`To ${g.recipient}`, 326, 13);
  centered(`From ${g.sender}`, 308, 13);
  if (g.message) wrapped(`“${g.message}”`, 282, 11, 4);

  try {
    const mod = await import("bwip-js");
    const bwip = (mod as unknown as { default?: typeof mod }).default ?? mod;
    const png = await bwip.toBuffer({ bcid: "code128", text: g.barcode, scale: 3, height: 12, includetext: false });
    const bar = await doc.embedPng(png);
    const bw = Math.min(300, bar.width / 3);
    page.drawImage(bar, { x: (W - bw) / 2, y: 168, width: bw, height: 44 });
  } catch {
    /* The number below is enough to redeem */
  }
  centered(`Gift card number  ${formatCode(g.barcode)}`, 146, 13, bold);
  centered(`${g.spa} · ${g.address} · ${g.phone}`, 110, 10);
  centered("Use at any Sway or Spavia spa in the US. Ready 24 hours after purchase.", 92, 9, font, sage);

  page = doc.addPage([W, 792]);
  let y = 716;
  page.drawText("Gift card terms", { x: 60, y, size: 22, font: bold, color: forest });
  y -= 40;
  for (const para of [GIFT_ACTIVATION_NOTICE, ...g.terms.split("\n\n")]) {
    const words = para.replace(/\s+/g, " ").trim().split(" ");
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(next, 11) > W - 120 && line) {
        page.drawText(line, { x: 60, y, size: 11, font, color: forest });
        y -= 16;
        line = w;
      } else line = next;
    }
    if (line) page.drawText(line, { x: 60, y, size: 11, font, color: forest });
    y -= 30;
  }
  doc.setTitle("Your Sway gift card");
  doc.setAuthor(g.spa);
  return doc.save();
}

