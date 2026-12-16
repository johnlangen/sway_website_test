/**
 * Staff tools for a gift that is already purchased (12/15/2026). John: "normally like with spavia
 * we have a resend option!!!" and "spavia website is a lot smarter at this point". The incident: a
 * Larimer buyer's $200 gift and its holiday bonus were both "delivered" as far as the mail service
 * knows, and the recipient never saw either (spam, or a company quarantine). The only resend Sway
 * had needed the gift's private token and refused unless the gift email had BOUNCED, and nothing
 * could resend a bonus email at all.
 *
 * Reached only through /api/ops/gifts/ (ops key) and the Gift cards panel on /ops/. Never offered to
 * guests: an email that was delivered carries a link that opens a live gift card.
 *
 *   sendGiftCopy / sendBonusCopy   a copy of an email that went out and did not bounce (NEW here; the
 *                                  Spavia site has no such tool). The stored email is sent again as it
 *                                  is: same card number, same design, same message, same bonus code.
 *   correctScheduledGift           recipient name, address or delivery date on a gift still scheduled,
 *                                  or a new address for one that bounced (the Spavia site's 8d04080,
 *                                  a13c938, b4089ce)
 *   correctScheduledBonus          the address of a bonus email still scheduled, or one that bounced
 *                                  (the Spavia site's ce80d52)
 *   correctBuyerEmail              the BUYER's own address, after their receipt bounced (NEW here,
 *                                  12/15/2026; neither site had it): the same receipt goes to the
 *                                  right address, and a bonus that was going to the buyer follows
 *
 * THE RULES (don't remove)
 *  - Nothing here creates a card, charges, issues or voids a bonus code, or talks to Mindbody.
 *  - A copy never touches delivery:<order> / bonusmail:<order> or the purchase record: the delivery
 *    check keeps following the original email, and the gift page keeps the address the buyer gave.
 *    Each copy has its own record, delivery:<order>:copy:<n>:<hash of the address>, sent through
 *    sendOnce (send lock + the mail service's idempotency key), so two presses send once.
 *  - 5 copies per order and kind, 20 copies an hour over all orders, and not twice to one address
 *    inside 2 minutes.
 *  - Without a tick, a copy goes only to an address already on the order (the buyer's, or the one the
 *    email first went to). Any other address needs `confirmed: "buyer"`: the buyer told us this is
 *    the right address. The same holds for a corrected address.
 *  - A likely typo (lib/emailTypo.ts) stops the action with the suggestion. The address is never
 *    changed for anyone: send the address you mean, with `typoOk` to keep it as typed.
 *  - A correction DOES move the order: the purchase record, the gift page and the delivery record
 *    take the new name, address or date, and later checks follow the new email. A bonus that goes
 *    with the gift (same send time) moves with it, or the whole correction is refused: the gift is
 *    never moved to a day its bonus isn't (the Spavia site moves only the gift, a known gap there).
 *  - A bonus sent to a new address is written to the bonus record in both places (the gift store's
 *    copy and the shared database Atlas reads), so the desk sees where it went.
 *  - `previewTo` (a staff address at swaywellnessspa.com or spaviadayspa.com) sends "[Preview]" there
 *    and changes nothing.
 *  - Every send is written to ops-log:<order>: what, the address's hash, when. No names or addresses
 *    in logs or alert subjects.
 */
import { sha256, type GiftStore } from "./store";
import { isValidEmail, normalizeEmail } from "./catalog";
import { suggestEmail } from "@/lib/emailTypo";
import { alert } from "./alerts";
import { RECORD_TTL, type PurchaseRecord } from "./checkout";
import { giftSite, type GiftSite } from "./sites";
import { giftScheduledAt } from "./schedule";
import { giftEmail, holidayBonusEmail, withBonusLine } from "./emails";
import { bonusCodeForCard, setBonusRecipient, sharedBonusDb, type SharedBonusDb } from "./bonus";
import { buyerAddress, CONFIRM_AFTER, dropGiftToConfirm, giftMailBase, giftsToConfirm, noteReceiptToCheck, sendOnce, sendPreview, type Delivery, type GiftToConfirm, type IssuedGift } from "./delivery";

export const COPY_LIMIT = 5;
export const COPIES_PER_HOUR = 20;
const COOLDOWN_SECONDS = 120;
const BOUNCED = ["bounced", "failed", "suppressed"];
const SOON = 15 * 60000;

export type OpsSendKind =
  | "gift-copy"
  | "bonus-copy"
  | "gift-fix"
  | "bonus-fix"
  | "buyer-fix"
  | "gift-copy-preview"
  | "bonus-copy-preview"
  | "gift-fix-preview"
  | "bonus-fix-preview"
  | "buyer-fix-preview";
export type OpsLogEntry = { at: number; kind: OpsSendKind; toHash: string; key?: string };
export type OpsOutcome = {
  ok: boolean;
  /** Plain words for the person who pressed the button */
  note: string;
  /** HTTP status for the route: 400 bad input, 409 refused, 429 limit, 502 the mail didn't go */
  status: number;
  preview?: boolean;
  to?: string;
  was?: string;
  /** "Did you mean …": the address the typo check suggests */
  hint?: string;
  recipient?: string;
  scheduledAt?: string;
  /** How many copies of this kind the order has now, of COPY_LIMIT */
  copies?: number;
  /** The bonus record now shows the new address: in the gift store's copy, and in Atlas's database */
  bonusRecord?: { local: boolean; shared: boolean };
};
const refuse = (note: string, status = 409, extra: Partial<OpsOutcome> = {}): OpsOutcome => ({ ok: false, note, status, ...extra });

export type OpsSendOptions = {
  /** "buyer": the buyer confirmed this address. Needed for any address not already on the order. */
  confirmed?: string;
  /** Keep an address the typo check questions, as typed */
  typoOk?: boolean;
  /** Send "[Preview]" to this staff address only and change nothing */
  previewTo?: string;
  /** Internal only (never read from a request): the receipt check's automatic fix of an obvious typo.
   *  Lets correctBuyerEmail use suggestEmail(this) without a buyer's confirmation, and nothing else. */
  typoFixOf?: string;
};

const STAFF_DOMAINS = ["swaywellnessspa.com", "spaviadayspa.com"];
/** A preview goes to a staff inbox only: the lowercased address, or null */
export function staffAddress(raw: unknown): string | null {
  const email = normalizeEmail(raw);
  return isValidEmail(email) && STAFF_DOMAINS.includes(email.slice(email.lastIndexOf("@") + 1)) ? email : null;
}

const key16 = (s: string) => sha256(s).slice(0, 16);
const firstTo = (d: Delivery | null | undefined) =>
  String((d?.payload?.to as string[] | undefined)?.[0] || "")
    .trim()
    .toLowerCase();
const sendTime = (d: Delivery | null | undefined) => (typeof d?.payload?.scheduled_at === "string" ? d.payload.scheduled_at : undefined);
const stillScheduled = (d: Delivery | null | undefined, margin = 0) => {
  const at = sendTime(d);
  return Boolean(at && Date.parse(at) > Date.now() + margin);
};

export async function opsLog(store: GiftStore, order: string, entry: OpsLogEntry) {
  try {
    await store.sadd(`ops-log:${order}`, JSON.stringify(entry));
  } catch {
    /* the copy's own delivery record still shows it went */
  }
}
export async function opsLogFor(store: GiftStore, order: string): Promise<OpsLogEntry[]> {
  return (await store.smembers(`ops-log:${order}`))
    .flatMap((raw) => {
      try {
        return [JSON.parse(raw) as OpsLogEntry];
      } catch {
        return [];
      }
    })
    .sort((a, b) => a.at - b.at);
}

/** The address to send to, or why not. `known`: addresses already on the order (no tick needed). */
function checkAddress(raw: string, known: string[], o: OpsSendOptions): { to: string } | { refusal: OpsOutcome } {
  const to = normalizeEmail(raw);
  if (!isValidEmail(to)) return { refusal: refuse("Enter a complete email address, such as name@example.com.", 400) };
  const hint = suggestEmail(to);
  if (hint && !o.typoOk)
    return { refusal: refuse(`That address may have a typo. Did you mean ${hint}? Nothing was sent. Send the address you mean; to keep it exactly as typed, tick "keep as typed" (typo: "ok").`, 409, { hint, to }) };
  if (!known.includes(to) && o.confirmed !== "buyer")
    return {
      refusal: refuse(
        `That address is not on this order. The email opens a live gift, so a new address is only used once the buyer has confirmed it: tick "the buyer confirmed this address" (confirmed: "buyer"). Nothing was sent.`,
        409,
        { to },
      ),
    };
  return { to };
}

async function loadOrder(store: GiftStore, order: string) {
  const r = await store.get<PurchaseRecord>(`purchase:${order}`);
  if (!r?.receipt || r.result.state !== "purchased") return null;
  const site = giftSite(r.gift.slug);
  return site ? { r: { ...r, receipt: r.receipt }, site } : null;
}

// ---------------------------------------------------------------- a copy of an email that went out
async function sendCopy(
  store: GiftStore,
  order: string,
  kind: "gift" | "bonus",
  rawTo: string | undefined,
  o: OpsSendOptions,
  shared: SharedBonusDb | null,
): Promise<OpsOutcome> {
  const found = await loadOrder(store, order);
  if (!found) return refuse("This order is not a confirmed purchase, so there is no email to send again.");
  const { r, site } = found;
  const q = r.gift;
  const what = kind === "gift" ? "gift email" : "holiday bonus email";
  if (kind === "bonus" && !q.giftBonus) return refuse("This order has no holiday bonus.");
  const original = await store.get<Delivery>(kind === "gift" ? `delivery:${order}` : `bonusmail:${order}`);
  if (!original?.id || !original.payload)
    return refuse(`The ${what} has not gone out yet, so there is nothing to copy. The site retries it every 5 minutes and alerts if it stays stuck.`);
  if (stillScheduled(original))
    return refuse(`The ${what} is scheduled and has not gone out yet. To change where or when it goes, use the correction instead of a copy.`);
  if (BOUNCED.includes(original.lastEvent || ""))
    return refuse(`The ${what} bounced. Use the correction (a new address) instead of a copy, so the delivery check follows the new email.`);
  const wentTo = firstTo(original) || (kind === "gift" ? q.recipientEmail : q.giftBonus!.email);
  const buyer = buyerAddress(r);
  const address = checkAddress(rawTo?.trim() ? rawTo : wentTo, [buyer, wentTo], o);
  if ("refusal" in address) return address.refusal;
  const { to } = address;
  const { scheduled_at: _was, ...payload } = { ...original.payload, to: [to], tags: [{ name: "type", value: `${kind}-copy` }] } as Record<string, unknown>;

  if (o.previewTo) {
    const staff = staffAddress(o.previewTo);
    if (!staff) return refuse("A preview goes to a staff address at swaywellnessspa.com or spaviadayspa.com.", 400);
    const sent = await sendPreview(payload, staff);
    if (sent) await opsLog(store, order, { at: Date.now(), kind: `${kind}-copy-preview`, toHash: key16(staff) });
    return { ok: sent, status: sent ? 200 : 502, preview: true, to, was: wentTo, note: sent ? `Preview sent to ${staff}. Nothing else was sent or changed.` : "The preview didn't send. Nothing was changed." };
  }

  const used = (await store.get<number>(`copy-count:${order}:${kind}`)) || 0;
  if (used >= COPY_LIMIT)
    return refuse(`This order's ${what} has already been sent again ${COPY_LIMIT} times from here, which is the limit. Give the buyer the gift link to forward instead.`, 429, { copies: used });
  const hour = Math.floor(Date.now() / 3600000);
  if ((await store.incr(`rate:ops-copy:${hour}`, 7200)) > COPIES_PER_HOUR)
    return refuse(`${COPIES_PER_HOUR} copies have gone out in the last hour, which is the limit for all orders together. Try again next hour.`, 429);
  const cooldown = `copy-cooldown:${order}:${kind}:${key16(to)}`;
  if (!(await store.put(cooldown, 1, COOLDOWN_SECONDS, true)))
    return refuse("A copy went to this address less than 2 minutes ago, so this one was not sent. Look the order up again to see its status.", 429, { to });
  const key = `${kind === "gift" ? "delivery" : "bonusmail"}:${order}:copy:${used + 1}:${key16(to)}`;
  const again = await sendOnce(store, key, payload).catch(() => null);
  if (!again?.id) {
    await store.remove(cooldown).catch(() => undefined);
    // A send that gave up for good (23 hours): the next try gets a fresh key
    if (again?.state === "needs_help") await store.incr(`copy-count:${order}:${kind}`, RECORD_TTL).catch(() => undefined);
    await alert(store, `gift-copy:${order}`, `Gift card: a copy of the ${what} didn't send (${site.name})`, [
      `Order ${r.result.reference}, Mindbody sale #${r.receipt.saleId}: the team asked for a copy of the ${what} and the mail service didn't take it.`,
      "Nothing about the gift changed. Try again from Gift cards on /ops/ in a few minutes (the same press is safe: it can't send twice), or give the buyer the gift link to forward.",
    ]);
    return refuse(`The copy didn't send just now. Nothing changed. Try again in a few minutes: the same press is safe and can't send twice.`, 502, { to });
  }
  const copies = await store.incr(`copy-count:${order}:${kind}`, RECORD_TTL).catch(() => used + 1);
  await opsLog(store, order, { at: Date.now(), kind: `${kind}-copy`, toHash: key16(to), key });
  // A bonus sent to a NEW address (not the buyer's own, not where it first went): the desk's record follows
  let bonusRecord: OpsOutcome["bonusRecord"];
  if (kind === "bonus" && to !== wentTo && to !== buyer) {
    const set = await setBonusRecipient(store, site, r.receipt.barcode, { recipient_email: to }, shared).catch(() => ({ local: false, shared: false }));
    bonusRecord = { local: set.local, shared: set.shared };
  }
  return {
    ok: true,
    status: 200,
    to,
    was: wentTo,
    copies,
    ...(bonusRecord ? { bonusRecord } : {}),
    note:
      `A copy of the ${what} is on its way to ${to}. ${to === wentTo ? "It is the same address as before: if their mail system filtered the first one it may filter this one too, so ask them to check spam or promotions." : "Ask them to check spam or promotions if it isn't in the inbox in a few minutes."}` +
      (bonusRecord ? (bonusRecord.shared ? " Atlas now shows this address for the bonus." : " Atlas still shows the old address for the bonus (its database couldn't be updated): the code works the same.") : ""),
  };
}

/**
 * A copy of a gift email that went out and didn't bounce, sent right away to the same address or
 * another one. The original delivery record and the purchase record are left exactly as they were.
 */
export const sendGiftCopy = (store: GiftStore, order: string, to: string | undefined, o: OpsSendOptions = {}) => sendCopy(store, order, "gift", to, o, null);

/**
 * The same for the holiday bonus email: the stored email, so the SAME code (no code is issued, read
 * from Atlas's database or voided). A new address is written to the bonus record in both places.
 */
export const sendBonusCopy = (store: GiftStore, order: string, to: string | undefined, o: OpsSendOptions = {}, shared: SharedBonusDb | null = sharedBonusDb()) =>
  sendCopy(store, order, "bonus", to, o, shared);

// ---------------------------------------------------------------- corrections
const mail = (path: string, init: RequestInit = {}) =>
  fetch(`https://api.resend.com/emails${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(15000),
  });
async function cancelScheduled(id: string): Promise<number> {
  try {
    const res = await mail(`/${encodeURIComponent(id)}/cancel`, { method: "POST" });
    return res.ok ? 0 : res.status;
  } catch {
    return 599;
  }
}
/** Names are kept the way the checkout keeps them (catalog.ts): 50 characters, no angle brackets */
const cleanName = (s: string) =>
  s
    .replace(/</g, "‹")
    .replace(/>/g, "›")
    .replace(/[\u0000-\u001f]/g, " ")
    .trim();

async function withLock<T>(store: GiftStore, order: string, run: () => Promise<T>, busy: T): Promise<T> {
  const owner = `${Date.now()}-${Math.random()}`;
  if (!(await store.put(`fix-lock:${order}`, owner, 90, true))) return busy;
  try {
    return await run();
  } finally {
    await store.release(`fix-lock:${order}`, owner).catch(() => undefined);
  }
}
const BUSY = refuse("Another correction of this order is running right now. Look the order up again in a minute before trying again.", 429);

/**
 * Corrects the recipient's name or address, or moves the delivery date, on a gift whose email is
 * still scheduled (cancels it at the mail service and schedules the corrected one), or sends a
 * bounced gift again right away to a corrected address. The purchase record, the gift page and the
 * delivery record take the correction, and later checks follow the new email.
 *
 * A holiday bonus that goes with the gift (the recipient gets it, at the same time) moves with it:
 * the same new date, the corrected name, and the new address when it was going to the old one. If
 * the bonus email can't be moved, nothing is changed at all.
 */
export async function correctScheduledGift(
  store: GiftStore,
  order: string,
  fix: { recipient?: string; recipientEmail?: string; deliveryDate?: string },
  o: OpsSendOptions = {},
  shared: SharedBonusDb | null = sharedBonusDb(),
): Promise<OpsOutcome> {
  if (o.previewTo) return correctGift(store, order, fix, o, shared);
  return withLock(store, order, () => correctGift(store, order, fix, o, shared), BUSY);
}

async function correctGift(
  store: GiftStore,
  order: string,
  fix: { recipient?: string; recipientEmail?: string; deliveryDate?: string },
  o: OpsSendOptions,
  shared: SharedBonusDb | null,
): Promise<OpsOutcome> {
  const found = await loadOrder(store, order);
  if (!found) return refuse("This order is not a confirmed purchase.");
  const { r, site } = found;
  const q = r.gift;
  const stored = await store.get<Delivery>(`delivery:${order}`);
  if (!stored?.id || !stored.payload) return refuse("The gift email has not gone out yet, so there is nothing to correct. The site retries it every 5 minutes.");
  // With an id on record this only reads the latest status: it never sends
  const sent = (await sendOnce(store, `delivery:${order}`, stored.payload).catch(() => null)) ?? stored;
  const bounced = BOUNCED.includes(sent.lastEvent || "");
  // Cancelled by an earlier correction whose new email didn't go: this run sends it (nothing to cancel)
  const canceled = sent.lastEvent === "canceled";
  if (!bounced && !canceled && !stillScheduled(sent, SOON))
    return refuse("This gift's email has already gone out (or goes out within 15 minutes) and did not bounce, so there is nothing to correct. To send it again, send a copy.");
  // Goes out right away: a bounced gift, or a cancelled one whose time has passed
  const sendNow = bounced || (canceled && !stillScheduled(sent, SOON) && !fix.deliveryDate?.trim());

  const oldEmail = q.recipientEmail.trim().toLowerCase();
  const recipient = fix.recipient?.trim() ? cleanName(fix.recipient) : q.recipient;
  if (!recipient || recipient.length > 50) return refuse("Check the recipient's name (50 characters at most).", 400);
  let recipientEmail = oldEmail;
  if (fix.recipientEmail?.trim()) {
    const address = checkAddress(fix.recipientEmail, [oldEmail], o);
    if ("refusal" in address) return address.refusal;
    recipientEmail = address.to;
  }
  const nameChanged = recipient !== q.recipient;
  const emailChanged = recipientEmail !== oldEmail;
  if (bounced && !emailChanged) return refuse("This gift's email bounced at that address. Enter the corrected address and it goes out right away.", 400);
  let scheduledAt = sendNow ? undefined : sendTime(sent);
  let deliveryDate = q.deliveryDate;
  if (fix.deliveryDate?.trim()) {
    if (bounced) return refuse("This gift's email bounced: correct the address and it goes out right away. A bounced gift can't be given a new date.", 400);
    try {
      scheduledAt = giftScheduledAt(fix.deliveryDate.trim(), site.timezone);
    } catch {
      scheduledAt = undefined;
    }
    if (!scheduledAt) return refuse("Choose a delivery date after today and within the next 29 days.", 400);
    deliveryDate = fix.deliveryDate.trim();
  }
  const dateChanged = !sendNow && scheduledAt !== sendTime(sent);
  if (!canceled && !nameChanged && !emailChanged && !dateChanged) return refuse("Nothing to change: the order already has that name, address and date.", 400);

  const issuedKey = `issued:${sha256(r.token)}`;
  const gift = await store.get<IssuedGift>(issuedKey);
  if (!gift) return refuse("The gift page for this order wasn't found, so it wasn't changed.");

  // The holiday bonus that goes with the gift
  const bonus = q.giftBonus;
  const bonusFollowsAddress = Boolean(bonus && bonus.email.trim().toLowerCase() === oldEmail);
  const moveBonus = Boolean(!bounced && bonus?.who === "recipient" && (canceled || dateChanged || nameChanged || (emailChanged && bonusFollowsAddress)));
  const bonusStored = moveBonus ? await store.get<Delivery>(`bonusmail:${order}`) : null;
  const bonusSent = bonusStored?.id && bonusStored.payload ? ((await sendOnce(store, `bonusmail:${order}`, bonusStored.payload).catch(() => null)) ?? bonusStored) : bonusStored;
  const bonusCanceled = bonusSent?.lastEvent === "canceled";
  // A cancelled gift being sent again leaves a bonus that already went out alone
  const skipBonus = moveBonus && canceled && !bonusCanceled && !dateChanged && !nameChanged && !(emailChanged && bonusFollowsAddress);
  if (moveBonus && !skipBonus && !bonusCanceled && (!bonusSent?.id || !stillScheduled(bonusSent, SOON) || BOUNCED.includes(bonusSent.lastEvent || "")))
    return refuse(
      `This gift comes with a holiday bonus email that goes out with it, and that email ${!bonusSent?.id ? "has not been accepted by the mail service yet" : "is no longer waiting to be sent"}, so it can't be moved along. Nothing was changed: the gift and its bonus stay together. ${!bonusSent?.id ? "Try again in ten minutes." : "Correct the bonus email on its own first."}`,
    );
  const movingBonus = moveBonus && !skipBonus;
  const bonusEmail = bonus ? (movingBonus && emailChanged && bonusFollowsAddress ? recipientEmail : bonus.email.trim().toLowerCase()) : "";
  const newBonus = bonus && movingBonus ? { ...bonus, name: recipient, email: bonusEmail, date: deliveryDate, ...(scheduledAt ? { scheduledAt } : {}) } : bonus;

  const { base, spa } = giftMailBase(r, site);
  const rendered = giftEmail({ ...base, recipientName: recipient });
  const payload: Record<string, unknown> = {
    ...sent.payload,
    to: [recipientEmail],
    ...(bonus && bonusEmail === recipientEmail ? withBonusLine(rendered, "gift", site.name, "Your bonus code arrives in a separate email.") : rendered),
  };
  delete payload.scheduled_at;
  let bonusPayload: Record<string, unknown> | null = null;
  if (movingBonus && bonusSent?.payload) {
    const code = nameChanged ? await bonusCodeForCard(store, site, r.receipt.barcode).catch(() => undefined) : undefined;
    bonusPayload = {
      ...bonusSent.payload,
      to: [bonusEmail],
      // The same code, read from the card's own record: never a new one
      ...(code ? holidayBonusEmail({ spa, recipientName: recipient, senderName: q.sender, code, logoUrl: base.logoUrl }) : {}),
    };
    delete bonusPayload.scheduled_at;
  }

  if (o.previewTo) {
    const staff = staffAddress(o.previewTo);
    if (!staff) return refuse("A preview goes to a staff address at swaywellnessspa.com or spaviadayspa.com.", 400);
    const ok = (await sendPreview(payload, staff)) && (!bonusPayload || (await sendPreview(bonusPayload, staff)));
    if (ok) await opsLog(store, order, { at: Date.now(), kind: "gift-fix-preview", toHash: key16(staff) });
    return {
      ok,
      status: ok ? 200 : 502,
      preview: true,
      to: recipientEmail,
      was: oldEmail,
      recipient,
      scheduledAt,
      note: ok ? `Preview of the corrected gift email${bonusPayload ? " and its bonus email" : ""} sent to ${staff}. Nothing was changed.` : "The preview didn't send. Nothing was changed.",
    };
  }

  // Cancel what is waiting. The bonus first: if it can't be cancelled, nothing has changed yet.
  const markCanceled = (key: string, d: Delivery) => store.put(key, { ...d, lastEvent: "canceled", checkedAt: Date.now() } satisfies Delivery, RECORD_TTL).catch(() => false);
  if (bonusPayload && bonusSent?.id && !bonusCanceled) {
    const failed = await cancelScheduled(bonusSent.id);
    if (failed) return refuse(`The scheduled bonus email couldn't be cancelled at the mail service (${failed}). Nothing was changed.`, 502);
    await markCanceled(`bonusmail:${order}`, bonusSent);
  }
  if (!bounced && !canceled) {
    const failed = await cancelScheduled(sent.id!);
    if (failed) {
      let restored = true;
      if (bonusPayload && bonusSent?.payload && !bonusCanceled) {
        // Put the bonus email back exactly as it was
        const back = await sendOnce(store, `bonusmail:${order}:restore:${Date.now()}`, bonusSent.payload).catch(() => null);
        if (back?.id) await store.put(`bonusmail:${order}`, back, RECORD_TTL);
        else {
          restored = false;
          await alert(store, `gift-fix:${order}`, `Gift card: a holiday bonus email needs scheduling again (${site.name})`, [
            `Order ${r.result.reference}, Mindbody sale #${r.receipt.saleId}: a correction cancelled the scheduled bonus email, then couldn't cancel the gift email, and the bonus email didn't go back on the schedule.`,
            "The gift email is still scheduled as before. Run the same correction again from Gift cards on /ops/: it schedules both.",
          ]);
        }
      }
      return refuse(`The scheduled gift email couldn't be cancelled at the mail service (${failed}), so the gift was not changed.${restored ? "" : " Its bonus email needs scheduling again: the team has been alerted."}`, 502);
    }
    await markCanceled(`delivery:${order}`, sent);
  }
  // Each correction has its own send key: going back to an earlier value is a new email, not the cancelled one
  const n = await store.incr(`fix-count:${order}`, RECORD_TTL);
  const key = `delivery:${order}:fix:${n}:${key16(recipient + recipientEmail + (scheduledAt || ""))}`;
  const again = await sendOnce(store, key, scheduledAt ? { ...payload, scheduled_at: scheduledAt } : payload).catch(() => null);
  const bonusKey = `bonusmail:${order}:fix:${n}:${key16(recipient + bonusEmail + (scheduledAt || ""))}`;
  // The bonus only once the gift is in: it never goes out for a gift that isn't
  const bonusAgain = bonusPayload && again?.id ? await sendOnce(store, bonusKey, scheduledAt ? { ...bonusPayload, scheduled_at: scheduledAt } : bonusPayload).catch(() => null) : null;
  if (!again?.id) {
    // The order keeps its old details and both emails read "canceled": the same correction, run again, sends them
    await alert(store, `gift-fix:${order}`, `Gift card: a corrected email didn't ${sendNow ? "send" : "schedule"} (${site.name})`, [
      `Order ${r.result.reference}, Mindbody sale #${r.receipt.saleId}: the corrected gift email didn't ${sendNow ? "send" : "go back on the schedule"}. ${bounced ? "The first email had bounced." : "The old email was cancelled, so nothing is scheduled for this gift now."}`,
      "Open Gift cards on /ops/, find the order and run the same correction again (or send the buyer the gift link to forward).",
    ]);
    return refuse(
      `The corrected gift email didn't ${sendNow ? "send" : "schedule"}. ${bounced ? "Nothing was changed." : "The old email is cancelled and nothing is scheduled for this gift now."} Run the same correction again in a few minutes: the team has been alerted.`,
      502,
    );
  }
  // A bounce noticed before notices were kept per address: remember which address it was, so a
  // bounce of the corrected one gets its own notice (notifyBuyerBounced)
  if (bounced && !(await store.get(`bounced-address:${order}`))) await store.put(`bounced-address:${order}`, oldEmail, RECORD_TTL);
  const updated: PurchaseRecord = {
    ...r,
    gift: { ...q, recipient, recipientEmail, deliveryDate, ...(sendNow ? {} : { scheduledAt }), ...(newBonus ? { giftBonus: newBonus } : {}) },
  };
  await store.put(`purchase:${order}`, updated, RECORD_TTL);
  await store.put(issuedKey, { ...gift, recipient } satisfies IssuedGift, RECORD_TTL);
  // The delivery checks follow the new email from here on (the cancelled or bounced one would read as a bounce)
  await store.put(`delivery:${order}`, again, RECORD_TTL);
  await opsLog(store, order, { at: Date.now(), kind: "gift-fix", toHash: key16(recipientEmail), key });
  let bonusNote = "";
  if (bonusPayload) {
    if (bonusAgain?.id) {
      await store.put(`bonusmail:${order}`, bonusAgain, RECORD_TTL);
      await opsLog(store, order, { at: Date.now(), kind: "bonus-fix", toHash: key16(bonusEmail), key: bonusKey });
      await setBonusRecipient(store, site, r.receipt.barcode, { recipient_name: recipient, recipient_email: bonusEmail, delivery_date: deliveryDate }, shared).catch(() => undefined);
      bonusNote = " The holiday bonus email that goes with it moved the same way.";
    } else {
      await alert(store, `gift-bonus-fix:${order}`, `Gift card: a holiday bonus email needs scheduling again (${site.name})`, [
        `Order ${r.result.reference}, Mindbody sale #${r.receipt.saleId}: the gift was corrected and its email is in, but the holiday bonus email that goes with it didn't go back on the schedule. Nothing is scheduled for the bonus now.`,
        "Open Gift cards on /ops/, find the order and use Correct the bonus email with the address shown: it schedules it again with the same code.",
      ]);
      bonusNote = " Its holiday bonus email did NOT go back on the schedule: use Correct the bonus email to schedule it again (the team has been alerted).";
    }
  }
  // When to check it arrived: a gift sent now a few minutes from now, a moved gift after its new time
  try {
    if (dateChanged) for (const { raw, item } of await giftsToConfirm(store)) if (item.order === order) await dropGiftToConfirm(store, raw);
    if (sendNow || dateChanged)
      await store.sadd("confirm", JSON.stringify({ order, slug: site.slug, at: sendNow ? Date.now() + CONFIRM_AFTER : Date.parse(scheduledAt!) } satisfies GiftToConfirm));
  } catch {
    /* the buyer's own status check still reads it */
  }
  const bonusFailed = Boolean(bonusPayload && !bonusAgain?.id);
  return {
    ok: !bonusFailed,
    status: bonusFailed ? 502 : 200,
    to: recipientEmail,
    was: oldEmail,
    recipient,
    scheduledAt,
    note:
      (sendNow ? `Corrected and sent now to ${recipientEmail}.` : `Corrected and scheduled again${scheduledAt ? ` for ${scheduledAt}` : ""} to ${recipientEmail}.`) +
      bonusNote +
      (bounced && bonus && bonusFollowsAddress ? " The holiday bonus email went to the old address too: correct it separately." : ""),
  };
}

/**
 * Corrects the address the holiday bonus email goes to, while that email is still scheduled or
 * after it bounced. Cancels the scheduled email and schedules the same email (the same code) for
 * the same time to the right address; a bounced one goes out now. The gift's own email is not
 * touched. The order and the bonus record (both databases) take the new address.
 */
export async function correctScheduledBonus(store: GiftStore, order: string, email: string, o: OpsSendOptions = {}, shared: SharedBonusDb | null = sharedBonusDb()): Promise<OpsOutcome> {
  if (o.previewTo) return correctBonus(store, order, email, o, shared);
  return withLock(store, order, () => correctBonus(store, order, email, o, shared), BUSY);
}

async function correctBonus(store: GiftStore, order: string, email: string, o: OpsSendOptions, shared: SharedBonusDb | null): Promise<OpsOutcome> {
  const found = await loadOrder(store, order);
  if (!found) return refuse("This order is not a confirmed purchase.");
  const { r, site } = found;
  const bonus = r.gift.giftBonus;
  if (!bonus) return refuse("This order has no holiday bonus.");
  const stored = await store.get<Delivery>(`bonusmail:${order}`);
  if (!stored?.id || !stored.payload) return refuse("The holiday bonus email has not gone out yet, so there is nothing to correct. The site retries it every 5 minutes.");
  const sent = (await sendOnce(store, `bonusmail:${order}`, stored.payload).catch(() => null)) ?? stored;
  const was = firstTo(sent) || bonus.email.trim().toLowerCase();
  const bounced = BOUNCED.includes(sent.lastEvent || "");
  // Cancelled by an earlier correction whose new email didn't go: this run sends it (nothing to cancel)
  const canceled = sent.lastEvent === "canceled";
  const later = stillScheduled(sent, SOON) ? sendTime(sent) : undefined;
  if (!bounced && !canceled && !later)
    return refuse("The holiday bonus email has already gone out (or goes out within 15 minutes) and did not bounce, so there is nothing to correct. To send it again, send a copy.", 409, { was });
  const address = checkAddress(email, [], o);
  if ("refusal" in address) return address.refusal;
  const { to } = address;
  if (to === was && !canceled) return refuse(bounced ? "That's the address that bounced. Check it for a typo." : "The bonus email is already going to that address.", 400, { was });
  const { scheduled_at: _later, ...now } = { ...sent.payload, to: [to] } as Record<string, unknown>;
  if (o.previewTo) {
    const staff = staffAddress(o.previewTo);
    if (!staff) return refuse("A preview goes to a staff address at swaywellnessspa.com or spaviadayspa.com.", 400);
    const ok = await sendPreview(now, staff);
    if (ok) await opsLog(store, order, { at: Date.now(), kind: "bonus-fix-preview", toHash: key16(staff) });
    return { ok, status: ok ? 200 : 502, preview: true, to, was, scheduledAt: later, note: ok ? `Preview of the bonus email sent to ${staff}. Nothing was changed.` : "The preview didn't send. Nothing was changed." };
  }
  if (!bounced && !canceled) {
    const failed = await cancelScheduled(sent.id!);
    if (failed) return refuse(`The scheduled bonus email couldn't be cancelled at the mail service (${failed}). Nothing was changed.`, 502, { was });
    await store.put(`bonusmail:${order}`, { ...sent, lastEvent: "canceled", checkedAt: Date.now() } satisfies Delivery, RECORD_TTL).catch(() => false);
  }
  await store.put(`purchase:${order}`, { ...r, gift: { ...r.gift, giftBonus: { ...bonus, email: to } } } satisfies PurchaseRecord, RECORD_TTL);
  const n = await store.incr(`fix-count:${order}`, RECORD_TTL);
  const key = `bonusmail:${order}:fix:${n}:${key16(to)}`;
  const again = await sendOnce(store, key, later ? { ...now, scheduled_at: later } : now).catch(() => null);
  if (!again?.id) {
    await alert(store, `gift-bonus-fix:${order}`, `Gift card: a corrected holiday bonus email didn't ${later ? "schedule" : "send"} (${site.name})`, [
      `Order ${r.result.reference}, Mindbody sale #${r.receipt.saleId}: the bonus email to a corrected address didn't ${bounced ? "send" : "go back on the schedule"}. ${bounced ? "The first email had bounced." : "The old email was cancelled, so nothing is scheduled for it now."}`,
      "The order already has the corrected address and the same bonus code. Open Gift cards on /ops/ and run the correction again, or read the buyer the code from Atlas (Holiday Bonus).",
    ]);
    return refuse(`The order has the corrected address, but the bonus email didn't ${bounced ? "send" : "schedule"}. The team has been alerted: run the correction again in a few minutes.`, 502, { to, was });
  }
  // The bonus checks follow the new email from here on
  await store.put(`bonusmail:${order}`, again, RECORD_TTL);
  await opsLog(store, order, { at: Date.now(), kind: "bonus-fix", toHash: key16(to), key });
  const set = await setBonusRecipient(store, site, r.receipt.barcode, { recipient_email: to }, shared).catch(() => ({ local: false, shared: false }));
  // A bonus sent again now is checked a few minutes later, like the gift (a bounce tells the buyer)
  if (!later) await store.sadd("confirm", JSON.stringify({ order, slug: site.slug, at: Date.now() + CONFIRM_AFTER } satisfies GiftToConfirm)).catch(() => undefined);
  return {
    ok: true,
    status: 200,
    to,
    was,
    scheduledAt: later,
    bonusRecord: { local: set.local, shared: set.shared },
    note: `${later ? `Corrected and scheduled again to ${to}` : `Corrected and sent now to ${to}`}, with the same bonus code.${set.shared ? " Atlas shows the new address." : " Atlas still shows the old address (its database couldn't be updated): the code works the same."}`,
  };
}

// ---------------------------------------------------------------- the buyer's own address (12/15/2026)
/**
 * The buyer's own email address was bad: their receipt bounced, so nothing the site sent them arrived
 * (John, 12/15/2026: "what does spavia do when the receipt one bounces itself???" Neither site did
 * anything; the alert even said the buyer had been told). Once a person has reached the buyer and has
 * the right address:
 *  - the SAME receipt goes out again to it: the stored email, only its "to" changed, so it holds
 *    nothing the first receipt did not;
 *  - a holiday bonus that was going to the buyer's old address and bounced goes out again too, the
 *    stored email with the same code, and the order and the bonus record (both databases) take the
 *    new address;
 *  - the order remembers the address as `buyerEmail`: every later note to the buyer goes there. The
 *    address the purchase was made under (`email`, the buyer's sign-in and Mindbody profile) is kept.
 * Only while the receipt has bounced. Always needs `confirmed: "buyer"`: the address is new to the
 * order. Nothing is charged, issued or written to Mindbody.
 */
export async function correctBuyerEmail(store: GiftStore, order: string, email: string, o: OpsSendOptions = {}, shared: SharedBonusDb | null = sharedBonusDb()): Promise<OpsOutcome> {
  if (o.previewTo) return correctBuyer(store, order, email, o, shared);
  return withLock(store, order, () => correctBuyer(store, order, email, o, shared), BUSY);
}

async function correctBuyer(store: GiftStore, order: string, email: string, o: OpsSendOptions, shared: SharedBonusDb | null): Promise<OpsOutcome> {
  const found = await loadOrder(store, order);
  if (!found) return refuse("This order is not a confirmed purchase.");
  const { r, site } = found;
  const stored = await store.get<Delivery>(`receipt:${order}`);
  if (!stored?.id || !stored.payload) return refuse("The buyer's receipt has not gone out yet, so there is nothing to correct. The site retries it every 5 minutes.");
  // With an id on record this only reads the latest status: it never sends
  const sent = (await sendOnce(store, `receipt:${order}`, stored.payload).catch(() => null)) ?? stored;
  const was = firstTo(sent) || buyerAddress(r);
  if (!BOUNCED.includes(sent.lastEvent || ""))
    return refuse("The buyer's receipt did not bounce, so their address is not known to be bad and nothing was changed. To send the buyer the gift again, use Send the gift again and choose the buyer's address.", 409, { was });
  // The receipt check's automatic typo fix: only the one suggestion for the address that bounced
  const typoFix = o.typoFixOf && o.typoFixOf === was && suggestEmail(was) === normalizeEmail(email) ? [normalizeEmail(email)] : [];
  const address = checkAddress(email, typoFix, o);
  if ("refusal" in address) return address.refusal;
  const { to } = address;
  if (to === was) return refuse("That's the address that bounced. Check it for a typo.", 400, { was });
  // The same receipt, word for word: only where it goes changes
  const payload = { ...sent.payload, to: [to] } as Record<string, unknown>;
  delete payload.scheduled_at;

  // A bonus that was going to the buyer's old address (kept for themselves, or a gift to themselves)
  const bonus = r.gift.giftBonus;
  const bonusToBuyer = Boolean(bonus && bonus.email.trim().toLowerCase() === was);
  const bonusStored = bonusToBuyer ? await store.get<Delivery>(`bonusmail:${order}`) : null;
  const bonusSent = bonusStored?.id && bonusStored.payload ? ((await sendOnce(store, `bonusmail:${order}`, bonusStored.payload).catch(() => null)) ?? bonusStored) : bonusStored;
  const bonusBounced = Boolean(bonusSent?.id && BOUNCED.includes(bonusSent.lastEvent || ""));
  let bonusPayload: Record<string, unknown> | null = null;
  if (bonusBounced && bonusSent?.payload) {
    bonusPayload = { ...bonusSent.payload, to: [to] };
    delete bonusPayload.scheduled_at;
  }

  if (o.previewTo) {
    const staff = staffAddress(o.previewTo);
    if (!staff) return refuse("A preview goes to a staff address at swaywellnessspa.com or spaviadayspa.com.", 400);
    const ok = (await sendPreview(payload, staff)) && (!bonusPayload || (await sendPreview(bonusPayload, staff)));
    if (ok) await opsLog(store, order, { at: Date.now(), kind: "buyer-fix-preview", toHash: key16(staff) });
    return { ok, status: ok ? 200 : 502, preview: true, to, was, note: ok ? `Preview of the receipt${bonusPayload ? " and the bonus email" : ""} sent to ${staff}. Nothing was changed.` : "The preview didn't send. Nothing was changed." };
  }

  const n = await store.incr(`fix-count:${order}`, RECORD_TTL);
  const key = `receipt:${order}:fix:${n}:${key16(to)}`;
  const again = await sendOnce(store, key, payload).catch(() => null);
  if (!again?.id) {
    await alert(store, `gift-buyer-fix:${order}`, `Gift card: a receipt to a corrected buyer address didn't send (${site.name})`, [
      `Order ${r.result.reference}, Mindbody sale #${r.receipt.saleId}: the team corrected the buyer's own address and the receipt didn't go out. Nothing about the order was changed.`,
      "Open Gift cards on /ops/, find the order and run the same correction again in a few minutes.",
    ]);
    return refuse("The receipt didn't send just now, so nothing was changed. Run the same correction again in a few minutes: the team has been alerted.", 502, { to, was });
  }
  const moveBonus = Boolean(bonus && bonusToBuyer && (bonusPayload || !bonusSent?.id));
  await store.put(`purchase:${order}`, { ...r, buyerEmail: to, gift: moveBonus && bonus ? { ...r.gift, giftBonus: { ...bonus, email: to } } : r.gift } satisfies PurchaseRecord, RECORD_TTL);
  // The receipt check follows the new email from here on
  await store.put(`receipt:${order}`, again, RECORD_TTL);
  await opsLog(store, order, { at: Date.now(), kind: "buyer-fix", toHash: key16(to), key });
  await noteReceiptToCheck(store, order, site.slug).catch(() => undefined);
  // The gift's own delivery is looked at again too: a gift or bonus that bounced while the buyer
  // couldn't be told now gets its note, at the right address (once: the notes are sent under sendOnce)
  await store.sadd("confirm", JSON.stringify({ order, slug: site.slug, at: Date.now() + CONFIRM_AFTER } satisfies GiftToConfirm)).catch(() => undefined);

  let bonusNote = "";
  let bonusRecord: OpsOutcome["bonusRecord"];
  let bonusFailed = false;
  if (bonus && bonusToBuyer) {
    if (bonusPayload) {
      const bonusKey = `bonusmail:${order}:fix:${n}:${key16(to)}`;
      const bonusAgain = await sendOnce(store, bonusKey, bonusPayload).catch(() => null);
      if (bonusAgain?.id) {
        await store.put(`bonusmail:${order}`, bonusAgain, RECORD_TTL);
        await opsLog(store, order, { at: Date.now(), kind: "bonus-fix", toHash: key16(to), key: bonusKey });
        const set = await setBonusRecipient(store, site, r.receipt.barcode, { recipient_email: to }, shared).catch(() => ({ local: false, shared: false }));
        bonusRecord = { local: set.local, shared: set.shared };
        bonusNote = ` The holiday bonus email went out again to the same address, with the same code.${set.shared ? " Atlas shows the new address." : " Atlas still shows the old address (its database couldn't be updated): the code works the same."}`;
      } else {
        bonusFailed = true;
        await alert(store, `gift-bonus-fix:${order}`, `Gift card: a holiday bonus email to a corrected buyer address didn't send (${site.name})`, [
          `Order ${r.result.reference}, Mindbody sale #${r.receipt.saleId}: the buyer's address was corrected and the receipt went out, but the holiday bonus email (same code) didn't.`,
          "Open Gift cards on /ops/, find the order and use Send the bonus to a corrected address with the buyer's new address.",
        ]);
        bonusNote = " The holiday bonus email did NOT go out: use Send the bonus to a corrected address (the team has been alerted).";
      }
    } else if (bonusSent?.id) bonusNote = " The holiday bonus email to the old address has not bounced (or is still scheduled), so it was left as it is: correct it on its own if needed.";
    else bonusNote = " The holiday bonus email has not gone out yet: it will go to the new address.";
  }
  const giftToo = r.gift.recipientEmail.trim().toLowerCase() === was;
  return {
    ok: !bonusFailed,
    status: bonusFailed ? 502 : 200,
    to,
    was,
    ...(bonusRecord ? { bonusRecord } : {}),
    note: `The buyer's address is corrected and the same receipt is on its way to ${to}.${bonusNote}${giftToo ? " The gift itself was also going to the old address: if its email bounced, correct the gift's address too." : " If the gift's own email bounced, the buyer is told at the new address within a few minutes."}`,
  };
}
