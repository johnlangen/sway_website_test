/**
 * Every Mindbody API call this site makes, counted (John 12/27/2026: the Mindbody bill was $2,698 for
 * Dec 1-25, 3.6M calls on ONE key shared by Atlas, the Spavia site and this site, and this site was
 * the only one that counted nothing).
 *
 * How: instrumentation.ts wraps the server's fetch once per server instance, so every call to
 * api.mindbodyonline.com is seen, from any route, cron or library, retries included. Nothing about
 * the call itself changes: the original fetch runs exactly as before and its answer is returned
 * untouched. Counting can never fail or slow a guest's request: the tally lives in memory and is
 * written to the ops Redis after the response (after()), or within a few seconds for work that runs
 * outside a request.
 *
 * Stored per America/Denver day in sway:ops:v1:mindbody-calls:<day>, a hash of
 * "<endpoint>|<siteId>" -> calls (ids in paths become :id). Read it with
 *   GET /api/ops/mindbody-calls/?key=…&from=2026-12-27&to=2026-12-31   (ops key only)
 * Atlas pulls that feed daily into its mb_api_calls table, beside its own counts and the Spavia
 * site's, for the Mindbody API usage page.
 */
import { Redis } from "@upstash/redis";
import { after } from "next/server";

// Self-contained on purpose: instrumentation.ts is also compiled for the edge runtime, and
// ./record imports node's crypto. These three mirror lib/ops/record.ts exactly.
const OPS_PREFIX = "sway:ops:v1:";
const opsDay = (at = Date.now()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver" }).format(new Date(at));
function opsRedisSettings(): { url?: string; token?: string } {
  if (process.env.OPS_KV_REST_API_URL && process.env.OPS_KV_REST_API_TOKEN)
    return { url: process.env.OPS_KV_REST_API_URL, token: process.env.OPS_KV_REST_API_TOKEN };
  return {
    url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN,
  };
}

const KEEP_DAYS = 400;
const HOST = "api.mindbodyonline.com";
export const MB_CALLS_KEY = (day: string) => `${OPS_PREFIX}mindbody-calls:${day}`;

const tally = new Map<string, number>();
let flushing = false;
let timer: ReturnType<typeof setTimeout> | null = null;

let client: Redis | null | undefined;
function redis(): Redis | null {
  if (client !== undefined) return client;
  const { url, token } = opsRedisSettings();
  client = url && token ? new Redis({ url, token }) : null;
  return client;
}

/** "/public/v6/appointment/bookableitems?x=1" -> "/appointment/bookableitems"; numeric ids -> :id. */
export function mindbodyEndpoint(pathname: string): string {
  return (pathname.replace(/^\/public\/v\d+/i, "").replace(/\/\d+(?=\/|$)/g, "/:id").replace(/\/+$/, "") || "/").toLowerCase();
}

/** The SiteId header from whatever form fetch was given (Headers, plain object, array of pairs). */
function siteIdFrom(h: unknown): string {
  if (!h) return "";
  try {
    if (typeof Headers !== "undefined" && h instanceof Headers) return h.get("SiteId") || "";
    if (Array.isArray(h)) {
      const hit = h.find((p) => Array.isArray(p) && String(p[0]).toLowerCase() === "siteid");
      return hit ? String(hit[1]) : "";
    }
    if (typeof h === "object") {
      for (const [k, v] of Object.entries(h as Record<string, unknown>)) if (k.toLowerCase() === "siteid") return String(v ?? "");
    }
  } catch {}
  return "";
}

/** Pure: the tally field for one fetch, or null when it isn't a Mindbody Public API call. */
export function mindbodyCallField(input: unknown, init?: { headers?: unknown }): string | null {
  try {
    let url: URL;
    let reqHeaders: unknown;
    if (typeof input === "string") url = new URL(input);
    else if (input instanceof URL) url = input;
    else if (input && typeof input === "object" && "url" in input) {
      url = new URL(String((input as { url: string }).url));
      reqHeaders = (input as { headers?: unknown }).headers;
    } else return null;
    if (url.hostname !== HOST) return null;
    const site = (siteIdFrom(init?.headers) || siteIdFrom(reqHeaders)).replace(/\D/g, "") || "-";
    return `${mindbodyEndpoint(url.pathname)}|${site}`;
  } catch {
    return null;
  }
}

async function flush() {
  timer = null;
  if (flushing || !tally.size) return;
  const r = redis();
  if (!r || process.env.OPS_TRACKING === "off") {
    tally.clear();
    return;
  }
  flushing = true;
  const key = MB_CALLS_KEY(opsDay());
  const batch = [...tally];
  tally.clear();
  try {
    const p = r.pipeline();
    for (const [field, n] of batch) p.hincrby(key, field, n);
    p.expire(key, KEEP_DAYS * 86400);
    await p.exec();
  } catch {
    // Put the counts back so the next flush retries them (never lost to one Redis hiccup).
    for (const [field, n] of batch) tally.set(field, (tally.get(field) || 0) + n);
  } finally {
    flushing = false;
  }
}

/** Count one call. Written after the current response when there is one, else within ~3s. */
export function countMindbodyCall(field: string) {
  tally.set(field, (tally.get(field) || 0) + 1);
  if (timer) return;
  timer = setTimeout(() => void flush(), 3000);
  try {
    // Inside a request: also flush after the response is sent, so a frozen instance doesn't hold
    // the count. Outside one (build, cron edge cases) after() throws and the timer covers it.
    after(() => flush());
  } catch {}
}

let installed = false;
/** Wrap the global fetch once (instrumentation.ts). The original fetch's behavior is unchanged. */
export function installMindbodyCallCounter() {
  if (installed || typeof globalThis.fetch !== "function") return;
  installed = true;
  const original = globalThis.fetch;
  const counted: typeof fetch = function (input, init) {
    const field = mindbodyCallField(input, init as { headers?: unknown } | undefined);
    if (field) countMindbodyCall(field);
    return original(input as Parameters<typeof fetch>[0], init);
  };
  globalThis.fetch = counted;
}

/** Read side, for the feed: per day, total + by endpoint + by site. */
export async function mindbodyCallDays(days: string[]) {
  const r = redis();
  if (!r) return [];
  const p = r.pipeline();
  for (const d of days) p.hgetall(MB_CALLS_KEY(d));
  const raw = (await p.exec()) as (Record<string, unknown> | null)[];
  return days.map((day, i) => {
    const byField: Record<string, number> = {};
    let total = 0;
    for (const [f, v] of Object.entries(raw[i] || {})) {
      const n = Number(v) || 0;
      byField[f] = n;
      total += n;
    }
    return { day, total, calls: byField };
  });
}
