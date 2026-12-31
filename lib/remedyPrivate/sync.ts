/**
 * Guests follow the host (John 12/31/2026: "is there a way we can make it so if the host cancels
 * it it cancels for all?").
 *
 * A friend who accepts gets their own $0 guest appointment next to the host's private booking
 * (invites.ts acceptInvite). That booking goes on the watch list (FOLLOW). Every 5 minutes
 * (/api/remedy-room/private-sync/, Vercel cron) the watched host appointments are read in ONE
 * Mindbody call, and nothing at all is called while the list is empty:
 *   host cancelled (gone from Mindbody on two checks in a row, so one odd answer never cancels
 *     anyone): every guest appointment on it is cancelled; Mindbody emails each friend.
 *   host moved to another time: the guests move with it; Mindbody emails each friend the new time.
 *     The invite links follow the new time too.
 *   host changed to something else (not a Private booking, or another client): nothing is
 *     touched; website support is alerted once to check by hand.
 * Each write is sent once and read back; one that doesn't stick alerts website support with what to
 * do by hand. Every automatic cancel/move is an /ops/ event (recordOpsEvent, no names):
 * node scripts/ops.mjs --private-invites.
 */
import { randomUUID } from "crypto";
import type { GiftStore } from "@/lib/giftCards/store";
import { recordAlert, recordOpsEvent } from "@/lib/ops/record";
import { sendOpsAlertEmail } from "@/lib/ops/alertEmail";
import { cancelGuestAppointment, moveGuestAppointment, PRIVATE_SESSION_TYPE, readAppointments } from "./mindbody";
import { FOLLOW, guestsOf, startInstant, whenLabel, type Accepted, type PrivateRecord } from "./invites";

/** How long a host must stay gone before the guests are cancelled (two 5-minute checks) */
const GONE_CONFIRM_MS = 4 * 60000;

const full = (local: string) => {
  const w = whenLabel(local);
  return typeof w === "string" ? w : w.full;
};
const active = (g: Accepted) => g.booked === "ok" && !!g.guestAppointmentId && g.followed !== "cancelled";
const recTtl = (startMs: number) => Math.max(3600, Math.ceil((startMs + 86400000 - Date.now()) / 1000));

async function alert(store: GiftStore, kind: string, subject: string, emailLines: string[], opsLines: string[]) {
  try {
    if (!(await store.put(`alerted:${kind}`, 1, 86400, true))) return;
  } catch {
    /* send anyway */
  }
  await recordAlert(kind, subject, opsLines).catch(() => {});
  await sendOpsAlertEmail(subject, emailLines, "the Sway website's private Remedy Room guest sync (lib/remedyPrivate/sync.ts)");
}

export type SyncResult = { appointmentId: string; outcome: string };

export async function syncPrivateGuests(store: GiftStore): Promise<SyncResult[]> {
  const ids = await store.smembers(FOLLOW);
  if (!ids.length) return [];
  const out: SyncResult[] = [];
  const recs = new Map<string, PrivateRecord>();
  for (const id of ids) {
    const rec = await store.get<PrivateRecord>(`appt:${id}`);
    // Over (an hour after it started), expired, or nobody left to follow: off the list
    if (!rec || rec.startMs + 3600000 < Date.now() || !guestsOf(rec).some(active)) {
      await store.srem(FOLLOW, id);
      out.push({ appointmentId: id, outcome: "done" });
      continue;
    }
    recs.set(id, rec);
  }
  if (!recs.size) return out;

  const hosts = await readAppointments([...recs.keys()]);
  if (!hosts) return [...out, { appointmentId: "*", outcome: "mindbody-no-answer" }];

  for (const [id, seen] of recs) {
    const host = hosts.get(id) ?? null;
    const gone = !host || /cancel/i.test(host.status);
    if (!gone) await store.remove(`rr-gone:${id}`).catch(() => {});

    // Nothing changed: the usual case, no more calls
    if (!gone && host.start.slice(0, 16) === seen.start.slice(0, 16) && host.sessionTypeId === PRIVATE_SESSION_TYPE && host.clientId === seen.clientId) {
      out.push({ appointmentId: id, outcome: "same" });
      continue;
    }
    if (gone) {
      const first = await store.get<number>(`rr-gone:${id}`);
      if (!first) {
        await store.put(`rr-gone:${id}`, Date.now(), 7200);
        out.push({ appointmentId: id, outcome: "gone-once" });
        continue;
      }
      if (Date.now() - first < GONE_CONFIRM_MS) {
        out.push({ appointmentId: id, outcome: "gone-waiting" });
        continue;
      }
    } else if (host.sessionTypeId !== PRIVATE_SESSION_TYPE || host.clientId !== seen.clientId) {
      await alert(
        store,
        `rr-private-changed:${id}`,
        "Private Remedy Room booking changed: check its guests",
        [
          `A private Remedy Room booking with guests on it was changed in Mindbody (Larimer), and not by a simple cancel or a new time, so its guests were left as they are.`,
          `Host appointment ${id}, booked for ${full(seen.start)}.`,
          `Please check the guest appointments on "RR -Remedy Room Guest" at that time and cancel or move them if needed.`,
        ],
        [`Appointment ${id}: changed in Mindbody (not a cancel or a new time). Guests left as they are; check by hand.`],
      );
      out.push({ appointmentId: id, outcome: "changed-alerted" });
      continue;
    }

    // A friend accepting right now holds this lock; the next run picks it up
    const owner = randomUUID();
    if (!(await store.put(`lock:accept:${id}`, owner, 60, true))) {
      out.push({ appointmentId: id, outcome: "busy" });
      continue;
    }
    try {
      const rec = (await store.get<PrivateRecord>(`appt:${id}`)) ?? seen;
      const guests = guestsOf(rec);
      const failed: string[] = [];
      let done = 0;
      for (const g of guests.filter(active)) {
        if (gone) {
          const r = await cancelGuestAppointment(g.guestAppointmentId!).catch(() => ({ ok: false, status: null, message: "" }));
          g.followed = r.ok ? "cancelled" : "cancel-failed";
          if (r.ok) done++;
          else failed.push(`${g.firstName} ${g.lastName}, guest appointment ${g.guestAppointmentId} (Mindbody said: ${r.message || `status ${r.status ?? "no answer"}`})`);
        } else {
          const r = await moveGuestAppointment(g.guestAppointmentId!, host!.start, host!.end).catch(() => ({ ok: false, status: null, message: "", skipped: false }));
          g.followed = r.ok ? "moved" : "move-failed";
          if (r.ok && !r.skipped) done++;
          if (!r.ok) failed.push(`${g.firstName} ${g.lastName}, guest appointment ${g.guestAppointmentId} (Mindbody said: ${r.message || `status ${r.status ?? "no answer"}`})`);
        }
      }
      rec.guests = guests;
      if (rec.accepted) rec.accepted = guests.find((g) => g.emailHash === rec.accepted!.emailHash) ?? rec.accepted;
      const from = rec.start;
      if (!gone) {
        // The record, and every link on it, follow the new time
        rec.start = host!.start.slice(0, 19);
        rec.startMs = startInstant(rec.start);
        const ttl = recTtl(rec.startMs);
        await store.put(`host:${rec.hostToken}`, id, ttl).catch(() => {});
        for (const t of [...rec.invites.map((i) => i.token), ...(rec.shareToken ? [rec.shareToken] : [])])
          await store.put(`invite:${t}`, { appointmentId: id, via: t === rec.shareToken ? "link" : "email" }, ttl).catch(() => {});
      }
      await store.put(`appt:${id}`, rec, recTtl(rec.startMs));
      if (gone) {
        await store.srem(FOLLOW, id);
        await store.remove(`rr-gone:${id}`).catch(() => {});
      }

      const kind = gone ? "cancel" : "move";
      await recordOpsEvent(`rr-private-guests-${kind}`, {
        ref: id,
        guests: guests.length,
        done,
        failed: failed.length,
        ...(gone ? {} : { from: from.slice(0, 16), to: rec.start.slice(0, 16) }),
      }).catch(() => {});
      if (failed.length)
        await alert(
          store,
          `rr-private-${kind}:${id}`,
          gone ? "Private Remedy Room cancelled: cancel its guests by hand" : "Private Remedy Room moved: move its guests by hand",
          [
            gone
              ? `A private Remedy Room booking was cancelled in Mindbody (Larimer), but these guest appointments couldn't be cancelled automatically:`
              : `A private Remedy Room booking was moved in Mindbody (Larimer) from ${full(from)} to ${full(rec.start)}, but these guest appointments couldn't be moved automatically:`,
            ...failed,
            gone
              ? `Host appointment ${id}, was ${full(from)}. Please cancel them on "RR -Remedy Room Guest".`
              : `Host appointment ${id}. Please move them on "RR -Remedy Room Guest" to ${full(rec.start)}.`,
          ],
          [`Appointment ${id}: ${failed.length} guest appointment(s) not ${gone ? "cancelled" : "moved"} automatically. The email to website support has the details.`],
        );
      out.push({ appointmentId: id, outcome: `${kind}: ${done} done, ${failed.length} failed` });
    } finally {
      await store.release(`lock:accept:${id}`, owner).catch(() => {});
    }
  }
  return out;
}
