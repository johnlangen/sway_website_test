import { NextResponse, after, type NextRequest } from "next/server";
import { recordCompletion, recordServerError } from "@/lib/ops/record";
import { InviteError, privateStore } from "@/lib/remedyPrivate/store";
import { acceptInvite, hostPage, inviteView, sendInvite, setupHost, shareLink } from "@/lib/remedyPrivate/invites";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/remedy-room/private/<action>/   Private Remedy Room friend invites (lib/remedyPrivate).
 *
 *   setup  { appointmentId, clientId }       done screen, right after a Private booking: checks the
 *                                            booking with Mindbody, emails the host their invite page
 *                                            (once), returns the host token
 *   host   { hostToken }                     the host's invite page
 *   invite { hostToken, friendName?, friendEmail }
 *   link   { hostToken }                     the shareable accept link
 *   view   { token }                         the friend's accept page
 *   accept { token, firstName, lastName, email, mobilePhone, promotions }
 *
 * Tokens travel in request bodies only (the pages keep them in the URL #fragment), never in a
 * query string. Only this site's own pages may call it. Additive: the booking itself is made by
 * /api/mindbody/book-appointment exactly as before.
 */

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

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

async function readBody(req: NextRequest) {
  if (!req.headers.get("content-type")?.startsWith("application/json")) throw new InviteError("request", "Unsupported request.", 415);
  const text = await req.text();
  if (text.length > 4000) throw new InviteError("request", "Request too large.", 413);
  try {
    const b = JSON.parse(text);
    if (!b || typeof b !== "object" || Array.isArray(b)) throw new Error();
    return b as Record<string, unknown>;
  } catch {
    throw new InviteError("request", "Invalid request.");
  }
}

async function handle(req: NextRequest, action: string) {
  if (!sameOrigin(req)) throw new InviteError("origin", "Please use the invite page on this website.", 403);
  const b = await readBody(req);
  const store = privateStore();
  if ((await store.incr(`rate:ip:${clientIp(req)}`, 600)) > 120) throw new InviteError("rate_limit", "Too many requests. Please wait a few minutes.", 429);

  switch (action) {
    case "setup": {
      const r = await setupHost(store, b.appointmentId, b.clientId);
      return reply({ hostToken: r.hostToken, hostEmailSent: r.hostEmailSent, booking: r.view });
    }
    case "host":
      return reply({ booking: await hostPage(store, b.hostToken) });
    case "invite": {
      const r = await sendInvite(store, b.hostToken, b.friendName, b.friendEmail);
      return reply({ sentTo: r.sentTo, booking: r.view });
    }
    case "link":
      return reply(await shareLink(store, b.hostToken));
    case "view":
      return reply(await inviteView(store, b.token));
    case "accept": {
      const r = await acceptInvite(store, b.token, b);
      // Server-confirmed outcome (first-party ledger): a friend on a Private booking. Flow "lead",
      // like the waitlist joins, so it never counts as a second Remedy Room booking in that funnel.
      if (!r.already)
        after(() =>
          recordCompletion(req, {
            flow: "lead",
            location: "denver-larimer",
            item: "rr-private-guest",
            label: "Private Remedy Room guest",
            ref: r.appointmentId,
            extra: { newClient: r.newClient, daysBefore: r.daysBefore, noted: r.noted, booked: r.booked },
          }),
        );
      return reply({ firstName: r.firstName, date: r.date, time: r.time, already: r.already, booked: r.booked, start: r.start });
    }
    default:
      throw new InviteError("request", "Unknown request.", 404);
  }
}

export async function POST(req: NextRequest, context: { params: Promise<{ action: string }> }) {
  const { action } = await context.params;
  try {
    return await handle(req, action);
  } catch (e) {
    // Server trouble, and a just-made Private booking Mindbody wouldn't confirm (shouldn't happen)
    if (!(e instanceof InviteError) || e.status >= 500 || (action === "setup" && e.code === "not_eligible"))
      after(() => recordServerError("remedy_room", "denver-larimer", `private-${action}`.slice(0, 40), e instanceof Error ? e.message : "error").catch(() => undefined));
    if (e instanceof InviteError) return reply({ error: e.code, message: e.message }, e.status);
    console.error("[remedy-private]", action, e);
    return reply({ error: "server", message: "Something went wrong. Please try again, or call us at (303) 476-6150." }, 500);
  }
}
