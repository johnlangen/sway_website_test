/**
 * Where the private Remedy Room invites live (lib/remedyPrivate): the host's booking record, the
 * host link, each friend's invite link, send counters and the "email sent" records, in the site's
 * Upstash Redis under sway:rrprivate:v1:. Same shape as the gift checkout's store
 * (lib/giftCards/store.ts), so its sendOnce (one email per key, never twice) works on it as is.
 *
 * FAILS CLOSED on Vercel without Redis (an invite with no record could be accepted twice). Local
 * development without KV gets a per-process map. Tests can swap in their own (setPrivateStore).
 */
import { Redis } from "@upstash/redis";
import type { GiftStore } from "@/lib/giftCards/store";

export class InviteError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export const SPA_PHONE = "(303) 476-6150";
const PREFIX = "sway:rrprivate:v1:";

function redisStore(r: Redis): GiftStore {
  const k = (s: string) => PREFIX + s;
  return {
    get: (key) => r.get(k(key)),
    async put(key, value, ttl, nx) {
      const res = nx ? await r.set(k(key), value, { ex: ttl, nx: true }) : await r.set(k(key), value, { ex: ttl });
      return res === "OK";
    },
    async incr(key, ttl) {
      const [n, left] = (await r.pipeline().incr(k(key)).ttl(k(key)).exec()) as [number, number];
      if (left < 0) await r.expire(k(key), ttl);
      return n;
    },
    async remove(key) {
      await r.del(k(key));
    },
    async release(key, owner) {
      if ((await r.get(k(key))) === owner) await r.del(k(key));
    },
    async sadd(key, member) {
      await r.sadd(k(key), member);
    },
    async srem(key, member) {
      await r.srem(k(key), member);
    },
    async smembers(key) {
      return ((await r.smembers(k(key))) as unknown[]).map((m) => (typeof m === "string" ? m : JSON.stringify(m)));
    },
  };
}

/** A per-process map: local development and the tests (scripts/test-private-invite.mts) */
export function memoryStore(): GiftStore {
  const mem = new Map<string, { v: unknown; exp: number }>();
  const live = (key: string) => {
    const e = mem.get(key);
    if (e && Date.now() > e.exp) mem.delete(key);
    return mem.get(key) ?? null;
  };
  return {
    async get<T>(key: string) {
      const e = live(key);
      return e ? (structuredClone(e.v) as T) : null;
    },
    async put(key, value, ttl, nx) {
      if (nx && live(key)) return false;
      mem.set(key, { v: structuredClone(value), exp: Date.now() + ttl * 1000 });
      return true;
    },
    async incr(key, ttl) {
      const e = live(key);
      const n = ((e?.v as number) ?? 0) + 1;
      mem.set(key, { v: n, exp: e?.exp ?? Date.now() + ttl * 1000 });
      return n;
    },
    async remove(key) {
      mem.delete(key);
    },
    async release(key, owner) {
      if (live(key)?.v === owner) mem.delete(key);
    },
    async sadd(key, member) {
      const set = new Set((live(key)?.v as string[]) ?? []);
      set.add(member);
      mem.set(key, { v: [...set], exp: Date.now() + 365 * 86400000 });
    },
    async srem(key, member) {
      const set = new Set((live(key)?.v as string[]) ?? []);
      set.delete(member);
      mem.set(key, { v: [...set], exp: Date.now() + 365 * 86400000 });
    },
    async smembers(key) {
      return [...((live(key)?.v as string[]) ?? [])];
    },
  };
}

let cached: GiftStore | null = null;
/** Tests only: use this store instead */
export function setPrivateStore(s: GiftStore | null) {
  cached = s;
}
export function privateStore(): GiftStore {
  if (cached) return cached;
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return (cached = redisStore(new Redis({ url, token })));
  if (!process.env.VERCEL && process.env.NODE_ENV !== "production") return (cached = memoryStore());
  throw new InviteError("unavailable", `Invites aren't available online right now. Please call us at ${SPA_PHONE} and we'll add your friend.`, 503);
}
