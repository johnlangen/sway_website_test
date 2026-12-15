import { NextResponse, after } from "next/server";
import { createHash } from "crypto";
import { recordAlert, recordCompletion } from "@/lib/ops/record";
import { getLaunchSiteBySiteId, launchPlanForContract, LAUNCH_TIER_KEYS, type LaunchSite } from "@/lib/launchSites";
import { liveFoundingContract, monthAfter, type LiveFoundingContract } from "@/lib/launchFounding";
import { followUpSpaForSite, noteFoundingCheckout, noteJoinedIfStarted } from "@/lib/foundingCheckouts";
import { getMindbodyStaffToken } from "@/lib/mindbodyStaffToken";
import { checkCardRateLimit, RATE_LIMIT_RESPONSE } from "@/lib/cardRateLimit";
import { isClubSiteId, getClubBySiteId } from "@/lib/clubLocations";
import { sendGa4ServerEvent } from "@/lib/ga4ServerEvent";
import { notifyDeskOfFounder } from "@/lib/clubFoundingDesk";
import {
  NO_STORE,
  getSession,
  releasePurchaseLock,
  takePurchaseLock,
} from "@/lib/membershipVerify";

export const runtime = "nodejs";

/**
 * POST /api/membership/purchase
 *
 * Purchases a Mindbody autopay membership contract for an existing client
 * using their stored card. The client must already exist at the site with a
 * card on file (created/updated via /api/mindbody/add-client-with-card or
 * /api/mindbody/update-client-card upstream in the join flow).
 *
 * Body: { clientId, contractId, test?, siteId? }
 *
 * AUTH (2026-10-01): requires the membership session cookie from
 * /api/membership/verify/* (see lib/membershipVerify.ts). clientId must be
 * one the session owns (email-code verified, or created in this session),
 * at the session's site. Test mode is NOT exempt. A per-client+contract lock
 * stops double submits from charging twice.
 * - test: true runs Mindbody's documented dry-run (validates everything,
 *   commits nothing, charges nothing). Verified live 2026-06-10.
 * - siteId: optional Mindbody site override for the Sway Wellness Club
 *   locations (RiNo 5754020 / Central Park 5754021). Defaults to Larimer.
 *
 * Contract IDs are whitelisted server-side PER SITE so this route can only
 * sell the memberships we actually offer on the website. Contract ids
 * collide across sites (the club sites were cloned from Larimer, so e.g.
 * id 122 means different agreements on each) — never share one whitelist.
 *
 * LAUNCH SITES (lib/launchSites.ts, Union Market since 11/23/2026): a spa that
 * isn't open yet sells its founding contracts and, where configured, its Remedy
 * Room membership while that contract carries the spa's start date (same checks, not founding). Two extra steps there,
 * both before any money moves: the contract is re-read from Mindbody and must
 * still be the founding plan at the page's price (lib/launchFounding.ts), and
 * Mindbody's no-charge test sale must come to that same total. Founding
 * contracts are "charged on a specific date": the sale is sent with that start
 * date and the first month is charged at signup, as Mindbody's own store does.
 * Larimer and the clubs are untouched by any of this.
 */

type SellableContract = { key: string; name: string; monthly: number };

const LARIMER_CONTRACTS: Record<number, SellableContract> = {
  122: { key: "essential", name: "Essential Membership", monthly: 99 },
  123: { key: "premier", name: "Premier Membership", monthly: 129 },
  124: { key: "ultimate", name: "Ultimate Membership", monthly: 159 },
  // Aescape sells as TWO new-menu contracts (guest picks a format). The old
  // generic 111 "Aescape Robot Membership" is deliberately NOT sellable —
  // pre-menu-switch product (Jocelyn incident, July 2026).
  119: { key: "aescape30", name: "Aescape 4x30 Membership", monthly: 99 },
  120: { key: "aescape60", name: "Aescape 2x60 Membership", monthly: 99 },
  102: { key: "remedy", name: "Remedy Room Membership", monthly: 99 },
};

// Both club sites sell exactly one membership online: unlimited Remedy
// Lounge (contract 143 on each site, verified live 2026-07-04 via
// scripts/probe-club-membership-contract.mjs). SoldOnline=false in Mindbody
// is intentional — it keeps the contract out of the Mindbody consumer store;
// the purchasecontract API sells it regardless (proven by the July 1
// enrollment run on contract 100).
const CLUB_CONTRACTS: Record<number, SellableContract> = {
  143: {
    key: "club_lounge",
    name: "Premier Remedy Lounge Membership",
    monthly: 129,
  },
  // Founding memberships (massage + facial launch, Nov 2026; lib/clubFounding.ts). Dry-run verified on
  // both club sites 11/2/2026. 137-139 are the $10 off perk; 122-124 are the regular rate, sold online
  // at the clubs only to founders who pick the Remedy Lounge visits.
  137: { key: "essential", name: "Founding Essential Membership", monthly: 89 },
  138: { key: "premier", name: "Founding Premier Membership", monthly: 119 },
  139: { key: "ultimate", name: "Founding Ultimate Membership", monthly: 149 },
  122: { key: "essential", name: "Essential Membership + 6 Remedy Lounge visits", monthly: 99 },
  123: { key: "premier", name: "Premier Membership + 6 Remedy Lounge visits", monthly: 129 },
  124: { key: "ultimate", name: "Ultimate Membership + 6 Remedy Lounge visits", monthly: 159 },
};

function sellableContractsForSite(
  siteId: string
): Record<number, SellableContract> | null {
  if (siteId === process.env.MINDBODY_SITE_ID) return LARIMER_CONTRACTS;
  if (isClubSiteId(siteId)) return CLUB_CONTRACTS;
  const launch = getLaunchSiteBySiteId(siteId);
  if (launch) return launchContracts(launch);
  return null; // unknown site: refuse rather than guess
}

// A launch site sells its three founding tiers, plus (where lib/launchSites.ts lists one) the
// regular Remedy Room membership (sold only while it carries the spa's start date). Nothing else.
function launchContracts(site: LaunchSite): Record<number, SellableContract> {
  const out: Record<number, SellableContract> = {};
  for (const tier of LAUNCH_TIER_KEYS) {
    const { contractId, price } = site.founding.tiers[tier];
    out[contractId] = { key: tier, name: `Founding ${tier[0].toUpperCase()}${tier.slice(1)} Membership`, monthly: price };
  }
  if (site.remedyRoom) out[site.remedyRoom.contractId] = { key: "remedy", name: "Remedy Room Membership", monthly: site.remedyRoom.price };
  // The Aescape membership (two 60-minute sessions a month), on the same terms as the Remedy Room one.
  if (site.aescape) out[site.aescape.contractId] = { key: "aescape", name: "Aescape Membership", monthly: site.aescape.price };
  return out;
}

const money = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) / 100 : NaN);
const emailHash = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");

// All Sway serverless functions run in UTC on Vercel. Anchor "today" to
// Denver so an evening signup doesn't get a StartDate of tomorrow.
function denverToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Denver",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export async function POST(req: Request) {
  // Card-testing protection: velocity-limit charge attempts per IP
  const rl = await checkCardRateLimit(req);
  if (!rl.allowed) {
    return NextResponse.json(RATE_LIMIT_RESPONSE, { status: 429 });
  }

  const rawBody = await req.json();
  const clientId =
    typeof rawBody.clientId === "string" || typeof rawBody.clientId === "number"
      ? String(rawBody.clientId).trim()
      : "";
  const contractId = Number(rawBody.contractId);
  const isTest = rawBody.test === true;
  // GA4 ids read from the browser's _ga cookies (see MembershipJoinFlow).
  // Optional: when GA is ad-blocked these are absent and the server event
  // still records the sale, just without session attribution.
  const gaClientId =
    typeof rawBody.gaClientId === "string" ? rawBody.gaClientId : null;
  const gaSessionId =
    typeof rawBody.gaSessionId === "string" ? rawBody.gaSessionId : null;
  // Optional siteId override (clubs; future: Spavia). Defaults to Larimer.
  const siteId =
    (typeof rawBody.siteId === "string" && rawBody.siteId) ||
    process.env.MINDBODY_SITE_ID!;

  const sellable = sellableContractsForSite(siteId);
  const contract = sellable?.[contractId];
  const launch = getLaunchSiteBySiteId(siteId);
  const offSale = () =>
    NextResponse.json(
      {
        error: `This membership isn't available for online signup right now. Please email ${launch?.helpEmail} and we'll set you up.`,
        code: "off_sale",
      },
      { status: 409, headers: NO_STORE }
    );
  if (!clientId || !contract) {
    return NextResponse.json(
      { error: "Invalid membership selection." },
      { status: 400 }
    );
  }

  // Ownership: the session (not the browser) decides which account may be
  // charged. Fails closed if session storage is unreachable.
  let found;
  try {
    found = await getSession(req);
  } catch {
    console.error("[membership/purchase] session storage unavailable");
    return NextResponse.json(
      { error: "Something went wrong on our end. Please try again, or call (303) 476-6150 and we'll sign you up." },
      { status: 503, headers: NO_STORE }
    );
  }
  if (
    !found ||
    found.session.siteId !== siteId ||
    !found.session.clientIds.includes(clientId)
  ) {
    console.warn("[membership/purchase] rejected: no matching verified session", {
      hasSession: Boolean(found),
      siteMatch: found ? found.session.siteId === siteId : null,
    });
    return NextResponse.json(
      {
        error: "For your security, please confirm your email again to continue.",
        code: "verify_required",
      },
      { status: 401, headers: NO_STORE }
    );
  }

  const buyerEmail = found.session.email;

  // Double-submit guard (real purchases only). Held for 5 minutes after a
  // success or an uncertain result; released on a clear decline so the
  // guest can retry with another card.
  if (!isTest) {
    const locked = await takePurchaseLock(siteId, clientId, contractId).catch(() => true);
    if (!locked) {
      return NextResponse.json(
        {
          error:
            "This membership purchase is already being processed. Please check your email for a confirmation before trying again, or call (303) 476-6150.",
          code: "in_progress",
        },
        { status: 409, headers: NO_STORE }
      );
    }
  }
  const release = () =>
    isTest ? Promise.resolve() : releasePurchaseLock(siteId, clientId, contractId).catch(() => {});
  let chargeAttempted = false;

  try {
    const token = await getMindbodyStaffToken(siteId);

    // Look up the client's stored card server-side — purchasecontract's
    // StoredCardInfo wants the last four, and we don't trust it from the browser.
    const lookupUrl = new URL(
      "https://api.mindbodyonline.com/public/v6/client/clients"
    );
    lookupUrl.searchParams.set("request.clientIds", clientId);
    lookupUrl.searchParams.set("request.limit", "1");
    const lookupRes = await fetch(lookupUrl.toString(), {
      headers: {
        Accept: "application/json",
        "Api-Key": process.env.MINDBODY_API_KEY!,
        SiteId: siteId,
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });
    const lookupData = await lookupRes.json().catch(() => ({}));
    const client = Array.isArray(lookupData?.Clients)
      ? lookupData.Clients[0]
      : null;

    if (!lookupRes.ok || !client) {
      await release();
      console.error("[membership/purchase] client lookup failed:", {
        clientId,
        status: lookupRes.status,
      });
      return NextResponse.json(
        { error: "We couldn't find your account. Please try again." },
        { status: 400 }
      );
    }

    const lastFour = client.ClientCreditCard?.LastFour;
    if (!lastFour) {
      await release();
      return NextResponse.json(
        {
          error: "No card on file for this account.",
          code: "no_card",
        },
        { status: 400 }
      );
    }

    // Launch site: sell only if Mindbody's contract is still the founding plan the page shows.
    let founding: LiveFoundingContract | null = null;
    if (launch) {
      const tier = launchPlanForContract(launch, contractId);
      const check = tier ? await liveFoundingContract(launch, tier, token) : null;
      if (!check || !check.ok) {
        await release();
        const why = check ? `${check.reason}: ${check.detail}` : "contract not on the page";
        console.error("[membership/purchase] founding contract refused:", { siteId, contractId, why });
        if (check && check.reason !== "unreachable") {
          after(() =>
            recordAlert(`founding-contract:${launch.key}`, `${launch.shortName}: founding checkout refused a sale`, [
              `Contract ${contractId} no longer matches the founding page (${why}).`,
              "Nothing was charged. The guest was asked to email us. Fix the contract in Mindbody or the price in lib/launchSites.ts.",
            ])
          );
        }
        return offSale();
      }
      founding = check.contract;
    }

    const purchase = (test: boolean) =>
      fetch("https://api.mindbodyonline.com/public/v6/sale/purchasecontract", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "Api-Key": process.env.MINDBODY_API_KEY!,
          SiteId: siteId,
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          Test: test,
          LocationId: launch ? launch.locationId : 1,
          ClientId: clientId,
          ContractId: contractId,
          // Founding at a launch site: the contract's own start date (first month still charged now).
          StartDate: founding ? founding.startDate : denverToday(),
          FirstPaymentOccurs: "Instant",
          // Mindbody emails the client a purchase confirmation on real sales.
          SendNotifications: !test,
          StoredCardInfo: { LastFour: String(lastFour) },
        }),
      });

    let res: Response;
    let data: any;
    if (launch && founding) {
      // No-charge test sale first: the total Mindbody would charge must be the page's price.
      res = await purchase(true);
      data = await res.json().catch(() => ({}));
      const failures = Array.isArray(data?.PaymentProcessingFailures) && data.PaymentProcessingFailures.length > 0;
      if (res.ok && !failures && money(data?.Totals?.Total) !== founding.price) {
        await release();
        const expected = founding.price;
        console.error("[membership/purchase] founding preview total mismatch:", { siteId, contractId, totals: data?.Totals ?? null, expected });
        after(() =>
          recordAlert(`founding-total:${launch.key}`, `${launch.shortName}: founding checkout refused a sale`, [
            `Mindbody's test sale for contract ${contractId} came to ${JSON.stringify(data?.Totals ?? null)}, the page says $${expected}.`,
            "Nothing was charged. The guest was asked to email us.",
          ])
        );
        return offSale();
      }
      if (res.ok && !failures && !isTest) {
        chargeAttempted = true;
        res = await purchase(false);
        data = await res.json().catch(() => ({}));
      }
    } else {
      chargeAttempted = true;
      res = await purchase(isTest);
      data = await res.json().catch(() => ({}));
    }

    console.log("[membership/purchase] MB result:", {
      httpStatus: res.status,
      test: isTest,
      contractId,
      contractKey: contract.key,
      clientId,
      clientContractId: data?.ClientContractId ?? null,
      totals: data?.Totals ?? null,
      paymentFailures: data?.PaymentProcessingFailures ?? null,
      error: data?.Error ?? null,
    });

    if (!res.ok) {
      await release();
      const mbMessage: string = data?.Error?.Message ?? "";
      const lowerErr = mbMessage.toLowerCase();

      // Structural errors (the contract itself, not the customer's card) — don't
      // bounce to the card step, it won't help.
      const isContractIssue =
        lowerErr.includes("contract") || lowerErr.includes("not available");

      // Everything else at the charge step is payment-related, so route the user
      // back to the card step to try another card (Baymard: the retry PATH
      // recovers ~30% of declines). We deliberately do NOT leak the specific
      // decline reason (declined / expired / insufficient) — that gives
      // card-testers an oracle. The per-IP rate limiter is the real defense.
      const code = isContractIssue ? null : "card_failed";
      const userMessage = isContractIssue
        ? "This membership isn't available for online signup right now. Please call (303) 476-6150 and we'll set you up."
        : "We couldn't process that card. Please double-check the details or try a different card. Call (303) 476-6150 if it keeps happening.";

      return NextResponse.json(
        { error: userMessage, code, mbError: mbMessage || null },
        { status: res.status }
      );
    }

    // Defensive: Mindbody can return 200 with payment failures attached
    // (EU SCA flows). We don't expect these on US cards, but never report
    // success if any are present.
    if (
      Array.isArray(data?.PaymentProcessingFailures) &&
      data.PaymentProcessingFailures.length > 0
    ) {
      await release();
      console.error(
        "[membership/purchase] payment processing failures:",
        data.PaymentProcessingFailures
      );
      return NextResponse.json(
        {
          error:
            "We couldn't process that card. Please try a different card, or call (303) 476-6150 and we'll help.",
          code: "card_failed",
        },
        { status: 402 }
      );
    }

    // Ad-blocker-proof sale record. Deliberately a DIFFERENT event name from
    // the browser's membership_purchase_complete so the two never double
    // count: this one is the authoritative number, and the gap between them
    // measures how much the browser tag is losing. Never blocks the response
    // on failure (sendGa4ServerEvent swallows its own errors).
    if (!isTest) {
      // First-party completion ledger (lib/ops): after the response, never affects the purchase.
      after(() =>
        recordCompletion(req, {
          flow: "membership",
          location: launch?.key ?? getClubBySiteId(siteId)?.key ?? "denver-larimer",
          item: contract.key,
          label: contract.name,
          value: contract.monthly,
          ref: data?.ClientContractId ?? undefined,
          // Founding sale at a launch site: what Atlas's Launch Board reads from /api/ops/sales/.
          // The email is kept only as a hash, to match a founder to the spa's interest list.
          ...(launch && founding
            ? // The Remedy Room and Aescape memberships are not founding spots: they stay off the Launch Board's founding count.
              { extra: { founding: contract.key !== "remedy" && contract.key !== "aescape", plan: contract.key, start: founding.startDate, siteId, buyerEmailHash: emailHash(buyerEmail) } }
            : {}),
        })
      );
      // Larimer and the clubs: take the guest off the stopped-checkout list (only if they were on it).
      if (!launch) after(() => noteJoinedIfStarted(followUpSpaForSite(siteId), buyerEmail));
      if (launch) {
        after(() =>
          noteFoundingCheckout(launch, false, buyerEmail, "joined", {
            firstName: client.FirstName ?? undefined,
            lastName: client.LastName ?? undefined,
            phone: client.MobilePhone ?? undefined,
            plan: contract.key,
          })
        );
      }
      if (isClubSiteId(siteId) && contract.key !== "club_lounge") {
        after(() =>
          notifyDeskOfFounder(siteId, contractId, contract.name, clientId, `${client.FirstName ?? ""} ${client.LastName ?? ""}`.trim())
        );
      }
      await sendGa4ServerEvent({
        name: "membership_purchase_server",
        clientId: gaClientId,
        sessionId: gaSessionId,
        params: {
          value: contract.monthly,
          currency: "USD",
          membership_tier: contract.key,
          membership_name: contract.name,
          location: launch?.key ?? getClubBySiteId(siteId)?.key ?? "denver-larimer",
          // Mindbody's client-contract id: the dedupe/join key back to the
          // sale record if these ever need reconciling by hand.
          transaction_id: data?.ClientContractId ?? undefined,
        },
      });
    }

    return NextResponse.json({
      success: true,
      test: isTest,
      clientContractId: data?.ClientContractId ?? null,
      totals: data?.Totals ?? null,
      membership: contract.key,
      // Launch-site founding sale: when the membership starts and when the card is next charged.
      ...(founding
        ? { startDate: founding.startDate, fixedStart: founding.fixedStart, nextCharge: monthAfter(founding.startDate) }
        : {}),
    });
  } catch (err: any) {
    console.error("[membership/purchase] error:", err);
    if (chargeAttempted && !isTest) {
      // The charge request went out but we never got a clear answer. Keep
      // the lock so a retry can't charge twice; the guest checks their email
      // (Mindbody sends a confirmation on real sales) or calls the desk.
      return NextResponse.json(
        {
          error:
            "We couldn't confirm whether your membership went through. Please don't try again yet: check your email for a confirmation from Sway, or call (303) 476-6150 and we'll check for you.",
          code: "uncertain",
        },
        { status: 502, headers: NO_STORE }
      );
    }
    await release();
    return NextResponse.json(
      { error: err.message || "Server error" },
      { status: 500 }
    );
  }
}
