import { NextResponse, after, type NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { findClientsByEmail } from "@/lib/membershipVerify";
import { cleanClickId } from "@/lib/giftCards/ads";
import { countSale } from "@/lib/giftCards/count";
import { recordServerError } from "@/lib/ops/record";
import { GiftError, giftStore } from "@/lib/giftCards/store";
import { giftCheckoutOn, giftSite, WEBSITE_SUPPORT } from "@/lib/giftCards/sites";
import { beginVerification, readSession, saveSession, verifyCode, type GiftSession } from "@/lib/giftCards/auth";
import { addBuyer, fillBuyerName } from "@/lib/giftCards/mindbody";
import { commitGift, expressCheckoutOpen, giftCatalog, giftReview, giftStatus, quoteGift, type GiftResult, type PurchaseRecord } from "@/lib/giftCards/checkout";
import { isValidEmail, normalizeEmail } from "@/lib/giftCards/catalog";
import { fulfillGift, giftAccess, giftPageBonus, giftPdf, giftResendFor, resendBouncedGift } from "@/lib/giftCards/delivery";
import { giftBarcodeSvg } from "@/lib/giftCards/barcode";
import type { GiftDetails } from "@/lib/giftCards/catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The real charge can wait up to 45 s for Mindbody (lib/giftCards/mindbody.ts)
export const maxDuration = 60;

/**
 * POST /api/gift-cards/<action>/   { slug, ... }
 *
 * The native gift card checkout (lib/giftCards, ported from the Spavia site 10/28). One route,
 * like Spavia's /api/booking/gift-checkout/: catalog → (gift + delivery on the page) → begin /
 * verify (email code) → account → choose | profile → quote (no-charge test sale) → commit (the
 * charge) → status; gift / pdf open an issued gift by its private token. "profile" on a chosen
 * account with no name on it adds the name (only where it's blank; 12/16/2026).
 *
 * The one-page checkout (12/10/2026) skips begin / verify / account: "guest" takes the buyer's email,
 * name and mobile number and opens a no-code session (identity "guest") on their profile at this
 * location, or a new one. That session can only quote, commit, check status and start another, and
 * only with a new card. "catalog" says whether it is open (expressCheckoutOpen: 15 declined cards in
 * an hour closes it until the hour is up, and the page falls back to the email code).
 *
 * Cookies are per location and only sent to /api/gift-cards: the code challenge (10 min), the
 * verified session (1 h) and the order (30 days, so a guest who comes back sees their purchase
 * instead of buying twice). GIFT_CHECKOUT=off stops new purchases (gift/pdf/status still work).
 */

const COOKIE_PATH = "/api/gift-cards";
const cookieName = (kind: "code" | "session" | "order", slug: string) => `sway_gc_${kind}_${slug.replace(/-/g, "_")}`;
const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  secure: Boolean(process.env.VERCEL) || process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: COOKIE_PATH,
  maxAge,
});
const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", Vary: "Cookie, Origin" } });

async function readBody(req: NextRequest) {
  if (!req.headers.get("content-type")?.startsWith("application/json")) throw new GiftError("request", "Unsupported request.", 415);
  const text = await req.text();
  if (text.length > 12000) throw new GiftError("request", "Request too large.", 413);
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new GiftError("request", "Invalid request.");
  }
}

/** Only this site's own pages may call the checkout (no cross-site posts) */
function sameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    const host = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "").toLowerCase();
    return new URL(origin).host.toLowerCase() === host;
  } catch {
    return false;
  }
}

const clientIp = (req: NextRequest) => (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "local";

const publicProfile = (c: { id: string; firstName: string; lastName: string; hasCardOnFile: boolean; lastFour: string | null }) => ({
  id: c.id,
  firstName: c.firstName,
  lastName: c.lastName,
  hasCard: c.hasCardOnFile && Boolean(c.lastFour),
  cardLastFour: c.hasCardOnFile ? c.lastFour : null,
});

async function handle(req: NextRequest, action: string, ctx: { slug?: string }): Promise<NextResponse> {
  if (!sameOrigin(req)) throw new GiftError("origin", "Please use the gift card checkout on this website.", 403);
  const b = await readBody(req);
  const site = giftSite(b.slug);
  if (!site) throw new GiftError("location", "Gift cards aren't sold online for this location.", 404);
  ctx.slug = site.slug;
  const store = giftStore();
  const ip = clientIp(req);
  if ((await store.incr(`rate:req:${ip}`, 600)) > 150) throw new GiftError("rate_limit", "Too many requests. Please wait a few minutes.", 429);

  // The gift page's "send it to a different email", offered only after a bounce (giftResendFor)
  if (action === "resend") {
    if ((await store.incr(`rate:resend:${ip}`, 3600)) > 6) throw new GiftError("rate_limit", "Too many tries. Please reply to the bounce email and we'll help.", 429);
    const token = String(b.token || "");
    const gift = await giftAccess(store, token);
    if (gift.slug !== site.slug) throw new GiftError("gift", "This gift belongs to another location.", 404);
    const sent = await resendBouncedGift(store, token, String(b.email || ""), "buyer");
    return reply({ sent });
  }

  if (action === "gift" || action === "pdf") {
    const gift = await giftAccess(store, String(b.token || ""));
    if (gift.slug !== site.slug) throw new GiftError("gift", "This gift belongs to another location.", 404);
    if (action === "pdf")
      return new NextResponse(Buffer.from(await giftPdf(gift)), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": 'attachment; filename="Sway-gift-card.pdf"',
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    // The scannable barcode on the printable gift page (drawn here, never stored)
    const barcodeSvg = await giftBarcodeSvg(gift.barcode).catch(() => undefined);
    // The holiday bonus under the card, only when it is the recipient's (giftPageBonus; the Spavia site's 75872ce)
    const [offer, bonus] = await Promise.all([giftResendFor(store, String(b.token || "")).catch(() => null), giftPageBonus(store, gift).catch(() => null)]);
    return reply({
      gift: { ...gift, ...(barcodeSvg ? { barcodeSvg } : {}) },
      ...(offer ? { resend: { bouncedEmail: offer.bouncedEmail } } : {}),
      ...(bonus ? { bonus } : {}),
    });
  }

  const open = giftCheckoutOn();
  if (!open && !["status"].includes(action))
    throw new GiftError("paused", "Online gift cards are paused right now. Please use the Mindbody link below.", 503);

  if (action === "catalog") return reply({ products: await giftCatalog(site), express: await expressCheckoutOpen(store) });

  // The one-page checkout, without the email code (12/10/2026; the Spavia site's "guest" action)
  if (action === "guest") {
    if (!(await expressCheckoutOpen(store))) throw new GiftError("express_off", "Please reload this page to continue.", 409);
    const email = normalizeEmail(b.email);
    if (!isValidEmail(email)) throw new GiftError("email", "Enter a valid email address.");
    const p = (b.profile ?? {}) as Record<string, unknown>;
    const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim() : "").slice(0, max);
    const firstName = text(p.firstName, 40);
    const lastName = text(p.lastName, 40);
    const mobilePhone = text(p.mobilePhone, 20).replace(/[^\d+()\-. ]/g, "");
    if (!firstName || !lastName || mobilePhone.replace(/\D/g, "").length < 10)
      throw new GiftError("details", "Please enter your first name, last name and mobile number.");
    if ((await store.incr(`rate:guest-ip:${ip}`, 3600)) > 12 || (await store.incr(`rate:guest-email:${site.slug}:${email}`, 3600)) > 6)
      throw new GiftError("rate_limit", `Too many tries. Please wait a few minutes, or email ${WEBSITE_SUPPORT} and we'll help.`, 429);
    // A purchase this browser sent that Mindbody hasn't answered yet stays locked (as with "new")
    const earlier = req.cookies.get(cookieName("order", site.slug))?.value || "";
    const sent = /^[0-9a-f-]{36}$/.test(earlier) ? await store.get<PurchaseRecord>(`purchase:${earlier}`) : null;
    if (sent && !sent.receipt && sent.result.state !== "purchased" && sent.result.state !== "released")
      throw new GiftError("purchase", "Your last purchase is still being confirmed. Please wait for it before starting another.", 409);
    // Their profile at this location with this email (the one with the same name if there are
    // several), else a new one. Nothing on an existing profile is shown or used, and nothing is
    // changed except a blank first or last name (below).
    const same = (x: string, y: string) => x.trim().toLowerCase() === y.trim().toLowerCase();
    const matches = await findClientsByEmail(site.siteId, email, true);
    const match = matches.find((c) => same(c.firstName, firstName) && same(c.lastName, lastName)) ?? matches[0];
    let clientId = match?.id;
    // A profile with no name on it gets the name typed here (only the blank parts: fillBuyerName).
    // Never holds up the purchase: the sale goes on that profile either way.
    let named = false;
    if (match && (!match.firstName || !match.lastName)) {
      try {
        named = (await fillBuyerName(site, match.id, email, { firstName, lastName })).written;
      } catch (e) {
        await recordServerError("gift", site.slug, "account-name", e instanceof Error ? e.message : "not saved").catch(() => undefined);
      }
    }
    if (!clientId) {
      if ((await store.incr(`rate:profile:${site.slug}:${email}`, 3600)) > 3)
        throw new GiftError("rate_limit", `Too many tries. Please wait an hour, or email ${WEBSITE_SUPPORT} and we'll help.`, 429);
      clientId = await addBuyer(site, { firstName, lastName, email, mobilePhone });
    }
    const session: GiftSession = { id: randomUUID(), slug: site.slug, email, clientId, identity: "guest", expires: Date.now() + 3600 * 1000 };
    await saveSession(store, session);
    const order = randomUUID();
    await store.put(`order-owner:${order}`, { email, slug: site.slug }, 30 * 86400);
    const out = reply({ active: true, existing: Boolean(match), ...(named ? { named: true } : {}) });
    out.cookies.set(cookieName("order", site.slug), order, cookieOptions(30 * 86400));
    out.cookies.set(cookieName("session", site.slug), session.id, cookieOptions(3600));
    return out;
  }

  if (action === "begin") {
    const old = req.cookies.get(cookieName("code", site.slug))?.value;
    // Only retire the previous code once a new one is actually sent: a refused resend (code limit)
    // leaves the guest's newest code working, which is what the limit message tells them to use
    const id = await beginVerification(store, site, b.email, ip);
    if (old && /^[0-9a-f-]{36}$/.test(old)) await store.remove(`challenge:${old}`);
    const out = reply({ codeSent: true });
    out.cookies.set(cookieName("code", site.slug), id, cookieOptions(600));
    return out;
  }

  if (action === "verify") {
    const s = await verifyCode(store, site, req.cookies.get(cookieName("code", site.slug))?.value || "", b.code);
    // The same buyer coming back keeps their order (and sees a purchase already made)
    const oldOrder = req.cookies.get(cookieName("order", site.slug))?.value || "";
    const owner = /^[0-9a-f-]{36}$/.test(oldOrder) ? await store.get<{ email: string; slug: string }>(`order-owner:${oldOrder}`) : null;
    const order = owner?.email === s.email && owner.slug === site.slug ? oldOrder : randomUUID();
    await store.put(`order-owner:${order}`, { email: s.email, slug: site.slug }, 30 * 86400);
    const out = reply({ verified: true });
    out.cookies.set(cookieName("order", site.slug), order, cookieOptions(30 * 86400));
    out.cookies.set(cookieName("session", site.slug), s.id, cookieOptions(3600));
    out.cookies.set(cookieName("code", site.slug), "", cookieOptions(0));
    return out;
  }

  // Everything below needs the verified session and its order
  const s = await readSession(store, site, req.cookies.get(cookieName("session", site.slug))?.value);
  const order = req.cookies.get(cookieName("order", site.slug))?.value || "";
  const owner = /^[0-9a-f-]{36}$/.test(order) ? await store.get<{ email: string; slug: string }>(`order-owner:${order}`) : null;
  if (!owner || owner.email !== s.email || owner.slug !== site.slug) throw new GiftError("session", "Please verify your email again to continue.", 401);

  if (action === "status") {
    const result = await giftStatus(store, site, s, order);
    if (result?.state === "purchased") {
      if (result.recovered) after(() => countSale(req, store, order));
      return reply({ result: { ...(await fulfillGift(store, order)), ...(result.recovered ? { recovered: true } : {}) } });
    }
    return reply({ result });
  }

  if (action === "new") {
    const result = await giftStatus(store, site, s, order);
    if (result && result.state !== "purchased" && result.state !== "released")
      throw new GiftError("purchase", "Your last purchase is still being confirmed. Please wait for it before starting another.", 409);
    const next = randomUUID();
    await store.put(`order-owner:${next}`, { email: s.email, slug: site.slug }, 30 * 86400);
    const out = reply({ ok: true });
    out.cookies.set(cookieName("order", site.slug), next, cookieOptions(30 * 86400));
    return out;
  }

  // Reading or changing a profile needs the email code
  if (s.identity === "guest" && ["account", "choose", "profile"].includes(action))
    throw new GiftError("session", "Please verify your email to continue.", 401);

  if (action === "account") {
    const profiles = (await findClientsByEmail(site.siteId, s.email)).map(publicProfile);
    return reply({ email: s.email, profiles, chosen: s.clientId ?? null });
  }

  if (action === "choose") {
    const id = String(b.clientId || "");
    const match = (await findClientsByEmail(site.siteId, s.email)).find((c) => c.id === id);
    if (!match) throw new GiftError("session", "Please choose one of your accounts.", 403);
    await saveSession(store, { ...s, clientId: match.id } satisfies GiftSession);
    return reply({ profile: publicProfile(match) });
  }

  if (action === "profile") {
    const p = (b.profile ?? {}) as Record<string, unknown>;
    const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim() : "").slice(0, max);
    const firstName = text(p.firstName, 40);
    const lastName = text(p.lastName, 40);
    if (s.clientId) {
      // The chosen account has no name on it (12/16/2026, the Spavia site's 59623b8): the buyer adds
      // it, written only where it's blank (fillBuyerName). An account with a name stays as it is.
      const chosen = (await findClientsByEmail(site.siteId, s.email)).find((c) => c.id === s.clientId);
      if (!chosen) throw new GiftError("session", "Please choose one of your accounts.", 403);
      if (chosen.firstName && chosen.lastName) throw new GiftError("profile", "Your account is already selected.", 409);
      if (!firstName || !lastName) throw new GiftError("details", "Please enter your first name and last name.");
      if ((await store.incr(`rate:profile:${site.slug}:${s.email}`, 3600)) > 3)
        throw new GiftError("rate_limit", `Too many tries. Please wait an hour, or email ${WEBSITE_SUPPORT} and we'll help.`, 429);
      const named = await fillBuyerName(site, chosen.id, s.email, { firstName, lastName });
      return reply({ profile: { ...publicProfile(chosen), firstName: named.firstName, lastName: named.lastName } });
    }
    const mobilePhone = text(p.mobilePhone, 20).replace(/[^\d+()\-. ]/g, "");
    if (!firstName || !lastName || mobilePhone.replace(/\D/g, "").length < 10)
      throw new GiftError("details", "Please enter your first name, last name and mobile number.");
    if ((await store.incr(`rate:profile:${site.slug}:${s.email}`, 3600)) > 3)
      throw new GiftError("rate_limit", `Too many tries. Please wait an hour, or email ${WEBSITE_SUPPORT} and we'll help.`, 429);
    // Someone who already has an account picks it instead of creating a duplicate
    if ((await findClientsByEmail(site.siteId, s.email)).length) throw new GiftError("account_exists", "You already have an account here. Please choose it.", 409);
    const clientId = await addBuyer(site, { firstName, lastName, email: s.email, mobilePhone });
    await saveSession(store, { ...s, clientId });
    return reply({ profile: { id: clientId, firstName, lastName, hasCard: false, cardLastFour: null } });
  }

  if (action === "quote") return reply({ quote: giftReview(await quoteGift(store, site, s, order, b.details as GiftDetails)) });

  if (action === "commit") {
    // The ad click id that led here, if any: kept beside the order for the ledger (attribution
    // only, never part of the purchase; a failure to save it changes nothing)
    const clickId = cleanClickId(b.gclid);
    if (clickId) await store.put(`gclid:${order}`, clickId, 90 * 86400).catch(() => false);
    const result: GiftResult = await commitGift(store, site, s, order, String(b.quoteId || ""), b.accepted, b.card);
    if (result.state !== "purchased") {
      if (!result.replay) after(() => recordServerError("gift", site.slug, "commit", "Mindbody didn't confirm the sale (settling)"));
      return reply({ result });
    }
    after(() => countSale(req, store, order));
    // A second delivery try a few seconds later, registered first so it runs even if the first throws
    after(async () => {
      try {
        await new Promise((r) => setTimeout(r, 3000));
        await fulfillGift(store, order);
      } catch {
        /* The status checks and the reconcile job keep trying */
      }
    });
    try {
      return reply({ result: { ...(await fulfillGift(store, order)), ...(result.replay ? { replay: true } : {}) } });
    } catch {
      return reply({
        result: { ...result, deliveryCheckNeeded: true, delivery: "Your gift is purchased. Its email isn't confirmed yet: use “Check email delivery” below." },
      });
    }
  }

  throw new GiftError("request", "Unknown request.", 404);
}

export async function POST(req: NextRequest, context: { params: Promise<{ action: string }> }) {
  const { action } = await context.params;
  const ctx: { slug?: string } = {};
  try {
    return await handle(req, action, ctx);
  } catch (e) {
    // Our side or Mindbody failed (not a guest mistake): on /ops/ as a server error
    if (!(e instanceof GiftError) || e.status >= 500)
      after(() =>
        recordServerError("gift", ctx.slug || "-", action, e instanceof GiftError ? `${e.code}: ${e.refusal || e.message}` : e instanceof Error ? e.message : "unknown"),
      );
    if (e instanceof GiftError) return reply({ error: e.code, message: e.message }, e.status);
    console.error("[gift-cards]", action, e instanceof Error ? e.message : "unknown");
    return reply(
      {
        error: "unavailable",
        message: "Something went wrong on our side. If you submitted a purchase, check its status before trying again.",
      },
      503,
    );
  }
}

