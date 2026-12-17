// Private Remedy Room friend invites (lib/remedyPrivate) end to end, with stand-ins for Mindbody and
// the mail service (Resend): who can set invites up, what is emailed and how often, the send limits,
// and what accepting writes to Mindbody (and what it never does).
// Run: npx tsx scripts/test-private-invite.mts
/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from "node:assert/strict";

process.env.RESEND_API_KEY = "test";
process.env.MINDBODY_STAFF_USER = "test";
process.env.MINDBODY_STAFF_PASS = "test";
process.env.MINDBODY_API_KEY = "test";
process.env.MINDBODY_SITE_ID = "-99";
for (const k of Object.keys(process.env)) if (/^(KV_|UPSTASH_|OPS_KV_|VERCEL)/.test(k)) delete process.env[k];

const { memoryStore, setPrivateStore, InviteError } = await import("../lib/remedyPrivate/store");
const { setupHost, sendInvite, shareLink, inviteView, acceptInvite, hostPage, MAX_SENDS } = await import("../lib/remedyPrivate/invites");

// ---------------------------------------------------------------- Mindbody stand-in
type Appt = { Id: number; ClientId: string; SessionTypeId: number; LocationId: number; StaffId: number; Status: string; StartDateTime: string; EndDateTime: string; Notes: string };
const appts = new Map<number, Appt>();
type Client = { Id: string; FirstName: string; LastName: string; Email: string; MobilePhone: string };
const clients: Client[] = [
  { Id: "1001", FirstName: "Sam", LastName: "Hostington", Email: "sam.host@example.com", MobilePhone: "720-555-0100" },
  { Id: "2002", FirstName: "Riley", LastName: "Existing", Email: "riley@example.com", MobilePhone: "720-555-0111" },
];
const writes: { path: string; body: any }[] = [];
/** What updateappointment does next: write + 200, write + 500 (answers an error after writing), or 500 without writing */
let updateMode: "ok" | "500-after-write" | "500-no-write" = "ok";
let nextClientId = 5000;

/** Wall-clock time at the spa, `days` from now at 14:00 */
function denverLocal(days: number, hour = 14) {
  const d = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver" }).format(new Date(Date.now() + days * 86400000));
  return `${d}T${String(hour).padStart(2, "0")}:00:00`;
}
function addAppt(id: number, over: Partial<Appt> = {}) {
  const start = over.StartDateTime ?? denverLocal(3);
  appts.set(id, {
    Id: id,
    ClientId: "1001",
    SessionTypeId: 97,
    LocationId: 1,
    StaffId: 100000014,
    Status: "Booked",
    StartDateTime: start,
    EndDateTime: start.replace(/T14:00/, "T14:40"),
    Notes: "PRIVATE REMEDY ROOM (guest + 1 friend). Price: $99 | Booked: Sam Hostington · 12/16, 6:00 PM MT — Remedy Room Private",
    ...over,
  });
}

// ---------------------------------------------------------------- mail stand-in
type Sent = { key: string; to: string[]; subject: string; html: string; text: string; tags?: { name: string; value: string }[] };
const sent: Sent[] = [];
const tagged = (v: string) => sent.filter((s) => s.tags?.some((t) => t.value === v));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input));
  if (url.hostname === "api.mindbodyonline.com") {
    const path = url.pathname.replace("/public/v6", "");
    if (path === "/usertoken/issue") return json({ AccessToken: "tok", Expires: new Date(Date.now() + 3600000).toISOString() });
    if (path === "/appointment/staffappointments") {
      const ids = (url.searchParams.get("request.appointmentIds") || "").split(",").map(Number);
      return json({ Appointments: ids.map((id) => appts.get(id)).filter(Boolean).map((a) => structuredClone(a)) });
    }
    if (path === "/client/clients") {
      const id = url.searchParams.get("request.clientIds");
      const q = (url.searchParams.get("request.searchText") || "").toLowerCase();
      return json({ Clients: clients.filter((c) => (id ? c.Id === id : c.Email.toLowerCase() === q)) });
    }
    if (path === "/client/addclient") {
      const b = JSON.parse(String(init?.body));
      writes.push({ path, body: b });
      const c = { Id: String(nextClientId++), FirstName: b.FirstName, LastName: b.LastName, Email: b.Email, MobilePhone: b.MobilePhone };
      clients.push(c);
      return json({ Client: c });
    }
    if (path === "/appointment/updateappointment") {
      const b = JSON.parse(String(init?.body));
      writes.push({ path, body: b });
      const a = appts.get(b.AppointmentId);
      if (updateMode !== "500-no-write" && a) a.Notes = b.Notes;
      if (updateMode === "ok") return json({ Appointment: a });
      return json({ Error: { Message: "Internal" } }, 500);
    }
    return json({ Error: { Message: `unexpected ${path}` } }, 404);
  }
  if (url.hostname === "api.resend.com") {
    if (init?.method === "POST") {
      const key = String((init.headers as Record<string, string>)["Idempotency-Key"]);
      const before = sent.findIndex((s) => s.key === key);
      if (before >= 0) return json({ id: `em_${before + 1}` });
      sent.push({ key, ...JSON.parse(String(init.body)) });
      return json({ id: `em_${sent.length}` });
    }
    return json({ last_event: "delivered" });
  }
  throw new Error(`blocked network call: ${url}`);
}) as typeof fetch;

const store = memoryStore();
setPrivateStore(store);
const rejects = async (p: Promise<unknown>, code: string, status?: number) => {
  try {
    await p;
  } catch (e) {
    assert.ok(e instanceof InviteError, `expected InviteError ${code}, got ${e}`);
    assert.equal(e.code, code, e.message);
    if (status) assert.equal(e.status, status);
    return e;
  }
  assert.fail(`expected ${code}`);
};
let passed = 0;
const ok = (name: string) => {
  passed++;
  console.log(`  ok  ${name}`);
};

// ---------------------------------------------------------------- setup
addAppt(501);
addAppt(502, { SessionTypeId: 96 });
addAppt(503, { StartDateTime: denverLocal(-1) });
addAppt(504, { Status: "Cancelled" });
addAppt(505, { LocationId: 2 });
addAppt(506);
addAppt(507);
addAppt(508);

await rejects(setupHost(store, "501", "9999"), "not_eligible", 403);
ok("setup refuses someone else's appointment");
await rejects(setupHost(store, "502", "1001"), "not_eligible");
ok("setup refuses a Shared (96) booking");
await rejects(setupHost(store, "503", "1001"), "not_eligible");
ok("setup refuses a booking in the past");
await rejects(setupHost(store, "504", "1001"), "not_eligible");
ok("setup refuses a cancelled booking");
await rejects(setupHost(store, "505", "1001"), "not_eligible");
ok("setup refuses another location");
await rejects(setupHost(store, "999", "1001"), "not_eligible");
ok("setup refuses an appointment Mindbody doesn't have");
await rejects(setupHost(store, "501; DROP", "1001"), "request");
ok("setup refuses a malformed id");
assert.equal(sent.length, 0);

const s1 = await setupHost(store, "501", "1001");
const s1again = await setupHost(store, "501", "1001");
assert.equal(s1.hostToken, s1again.hostToken, "same host link on a second setup");
assert.equal(tagged("rr-private-host").length, 1, "host emailed once");
const hostMail = tagged("rr-private-host")[0];
assert.deepEqual(hostMail.to, ["sam.host@example.com"], "to the address on the host's Mindbody profile");
assert.equal(hostMail.subject, "Invite your friend to your private Remedy Room");
assert.ok(hostMail.html.includes(`#t=${s1.hostToken}`), "links to the host's invite page");
assert.ok(hostMail.text.includes("arrive 15 minutes early") && hostMail.text.includes("1428 Larimer St., Denver, CO 80202"));
assert.equal(s1.view.hostFirstName, "Sam");
assert.equal(s1.view.minutes, 40);
await rejects(setupHost(store, "501", "2002"), "not_eligible");
ok("setup: host emailed once, same link twice, a second client can't take it over");
for (const m of sent) assert.ok(!/—/.test(m.html + m.text + m.subject), "no em dashes in email copy");

// ---------------------------------------------------------------- invite
await rejects(sendInvite(store, "nope-not-a-real-token-123", "", "a@example.com"), "invalid", 404);
await rejects(sendInvite(store, s1.hostToken, "", "not-an-email"), "email");
await rejects(sendInvite(store, s1.hostToken, "", "SAM.HOST@example.com"), "email");
const inv1 = await sendInvite(store, s1.hostToken, "Jamie", "Jamie@Example.com");
assert.equal(inv1.sentTo, "jamie@example.com");
const friendMail = tagged("rr-private-invite")[0];
assert.deepEqual(friendMail.to, ["jamie@example.com"]);
assert.equal(friendMail.subject, "Sam invited you to a private Remedy Room session at Sway");
for (const secret of ["Hostington", "sam.host@example.com", "720-555-0100"]) assert.ok(!(friendMail.html + friendMail.text + friendMail.subject).includes(secret), `friend email never shows ${secret}`);
assert.ok(friendMail.text.includes("Hi Jamie,") && friendMail.text.includes("Please arrive 15 minutes early") && friendMail.text.includes("swimsuit or athleisure"));
assert.equal(inv1.view.invites[0].to, "j***@example.com", "host page shows the address masked");
await rejects(sendInvite(store, s1.hostToken, "", "jamie@example.com"), "wait", 429);
ok("invite: emailed with first name only; same address again within 10 minutes refused");
for (let i = 2; i <= MAX_SENDS; i++) await sendInvite(store, s1.hostToken, "", `friend${i}@example.com`);
// The refused repeat above didn't use up a send: 5 went out
assert.equal(tagged("rr-private-invite").length, MAX_SENDS);
await rejects(sendInvite(store, s1.hostToken, "", "friend9@example.com"), "send_limit", 429);
// The refused one doesn't hold its address for 10 minutes either
await rejects(sendInvite(store, s1.hostToken, "", "friend9@example.com"), "send_limit", 429);
assert.equal(tagged("rr-private-invite").length, MAX_SENDS);
ok(`invite: at most ${MAX_SENDS} sends per booking`);

// ---------------------------------------------------------------- the friend's page + accept (new client)
const friendToken = new URL(friendMail.text.match(/https:\/\/\S+/)![0]).hash.replace("#t=", "");
const v = await inviteView(store, friendToken);
assert.equal(v.state, "open");
assert.equal((v as any).hostFirstName, "Sam");
assert.equal((v as any).friendFirstName, "Jamie");
assert.equal((await inviteView(store, "bogus-token-bogus-token-1")).state, "invalid");
await rejects(acceptInvite(store, friendToken, { firstName: "Jamie", lastName: "", email: "j@example.com", mobilePhone: "7205550199" }), "details");
await rejects(acceptInvite(store, friendToken, { firstName: "Jamie", lastName: "Friend", email: "j@example.com", mobilePhone: "123" }), "details");
await rejects(acceptInvite(store, friendToken, { firstName: "Sam", lastName: "H", email: "sam.host@example.com", mobilePhone: "7205550100" }), "details");
ok("accept page: shows the invite; bad details and the host's own email refused");

writes.length = 0;
const notesBefore = appts.get(501)!.Notes;
const a1 = await acceptInvite(store, friendToken, { firstName: "Jamie", lastName: "Friend", email: "jamie.f@example.com", mobilePhone: "720-555-0199", promotions: true });
assert.equal(a1.newClient, true);
assert.equal(a1.noted, true);
assert.equal(a1.already, false);
assert.equal(a1.daysBefore >= 2 && a1.daysBefore <= 3, true);
const add = writes.find((w) => w.path === "/client/addclient")!;
assert.equal(add.body.FirstName, "Jamie");
assert.equal(add.body.SendPromotionalEmails, true);
assert.equal(add.body.ClientCreditCard, undefined, "no card");
const upd = writes.filter((w) => w.path === "/appointment/updateappointment");
assert.equal(upd.length, 1, "notes written once");
assert.deepEqual(Object.keys(upd[0].body).sort(), ["AppointmentId", "Notes", "SendEmail", "Test"]);
assert.equal(upd[0].body.SendEmail, false);
assert.equal(upd[0].body.Notes, `${notesBefore} | Guest: Jamie F. #${add.body && clients.at(-1)!.Id}`, "appended, never replaced");
assert.equal(tagged("rr-private-accepted").length, 1);
const acceptedMail = tagged("rr-private-accepted")[0];
assert.deepEqual(acceptedMail.to, ["sam.host@example.com"]);
assert.equal(acceptedMail.subject, "Jamie is coming to your private Remedy Room");
ok("accept: new profile (no card), notes appended once, host told");

// The same person again: in, nothing written, host not told twice
writes.length = 0;
const a1again = await acceptInvite(store, friendToken, { firstName: "Jamie", lastName: "Friend", email: "JAMIE.F@example.com", mobilePhone: "720-555-0199" });
assert.equal(a1again.already, true);
assert.equal(writes.length, 0);
assert.equal(tagged("rr-private-accepted").length, 1, "host notified once");
// A second friend (12/16/2026: up to two): accepted on their own invite, noted, host told again
const otherToken = new URL(tagged("rr-private-invite")[1].text.match(/https:\/\/\S+/)![0]).hash.replace("#t=", "");
assert.equal((await hostPage(store, s1.hostToken)).spotsLeft, 1);
const a2 = await acceptInvite(store, otherToken, { firstName: "pat", lastName: "o'neil", email: "pat@example.com", mobilePhone: "720-555-0122" });
assert.equal(a2.already, false);
assert.equal(a2.firstName, "Pat", "a name typed all lowercase gets capitals");
assert.ok(clients.some((c: any) => c.FirstName === "Pat" && c.LastName === "O'Neil"));
assert.equal(writes.filter((w) => w.path === "/appointment/updateappointment").length, 1, "second friend noted once");
assert.equal(tagged("rr-private-accepted").length, 2, "host told about each friend");
assert.equal((await inviteView(store, otherToken)).state, "accepted");
assert.equal((await inviteView(store, friendToken)).state, "accepted");
// Room full: a third person, new invites and the share link are refused
writes.length = 0;
const thirdToken = new URL(tagged("rr-private-invite")[0].text.match(/https:\/\/\S+/)![0]).hash.replace("#t=", "");
await rejects(acceptInvite(store, thirdToken, { firstName: "Lee", lastName: "Third", email: "lee@example.com", mobilePhone: "720-555-0133" }), "used", 409);
assert.equal(writes.length, 0);
await rejects(sendInvite(store, s1.hostToken, "", "late@example.com"), "accepted", 409);
await rejects(shareLink(store, s1.hostToken), "accepted", 409);
const hp = await hostPage(store, s1.hostToken);
assert.deepEqual(hp.accepted, { firstName: "Jamie" });
assert.deepEqual(hp.guests, [{ firstName: "Jamie" }, { firstName: "Pat" }]);
assert.equal(hp.spotsLeft, 0);
ok("two friends accepted and noted; a third refused; same friend again is a no-op; host page shows both");

// ---------------------------------------------------------------- existing client, via the shared link; Mindbody 500 after writing
const s6 = await setupHost(store, "506", "1001");
const link = await shareLink(store, s6.hostToken);
assert.equal((await shareLink(store, s6.hostToken)).url, link.url, "one share link per booking");
const linkToken = new URL(link.url).hash.replace("#t=", "");
updateMode = "500-after-write";
writes.length = 0;
const a6 = await acceptInvite(store, linkToken, { firstName: "Riley", lastName: "Existing", email: "riley@example.com", mobilePhone: "720-555-0111" });
assert.equal(a6.newClient, false);
assert.equal(writes.filter((w) => w.path === "/client/addclient").length, 0, "existing profile reused");
assert.equal(writes.filter((w) => w.path === "/appointment/updateappointment").length, 1, "never retried after a 500");
assert.equal(a6.noted, true, "read back: the 500 had written");
assert.ok(appts.get(506)!.Notes.endsWith("| Guest: Riley E. #2002"));
ok("accept: existing profile; a 500 that wrote is read back as written, no retry");

// ---------------------------------------------------------------- Mindbody 500 without writing
const s7 = await setupHost(store, "507", "1001");
const link7 = new URL((await shareLink(store, s7.hostToken)).url).hash.replace("#t=", "");
updateMode = "500-no-write";
writes.length = 0;
const before7 = appts.get(507)!.Notes;
const a7 = await acceptInvite(store, link7, { firstName: "Casey", lastName: "New", email: "casey@example.com", mobilePhone: "720-555-0133" });
assert.equal(a7.noted, false, "read back: not written");
assert.equal(writes.filter((w) => w.path === "/appointment/updateappointment").length, 1, "never retried");
assert.equal(appts.get(507)!.Notes, before7, "notes untouched");
assert.equal(tagged("rr-private-accepted").filter((m) => m.subject.startsWith("Casey")).length, 1, "the friend is still in; host told");
ok("accept: a 500 that didn't write is reported (alert), not retried");

// ---------------------------------------------------------------- expired + cancelled
updateMode = "ok";
const s8 = await setupHost(store, "508", "1001");
const link8 = new URL((await shareLink(store, s8.hostToken)).url).hash.replace("#t=", "");
// The host cancels in Mindbody: accept refused, nothing written
appts.get(508)!.Status = "Cancelled";
writes.length = 0;
await rejects(acceptInvite(store, link8, { firstName: "Dana", lastName: "Late", email: "dana@example.com", mobilePhone: "720-555-0144" }), "not_eligible", 410);
assert.equal(writes.length, 0);
assert.equal((await hostPage(store, s8.hostToken)).cancelled, true, "host page says cancelled");
// The visit's time passes: every link closes
const rec = (await store.get<any>("appt:508"))!;
rec.startMs = Date.now() - 60000;
await store.put("appt:508", rec, 3600);
appts.get(508)!.Status = "Booked";
await rejects(acceptInvite(store, link8, { firstName: "Dana", lastName: "Late", email: "dana@example.com", mobilePhone: "720-555-0144" }), "expired", 410);
assert.equal((await inviteView(store, link8)).state, "expired");
await rejects(sendInvite(store, s8.hostToken, "", "x@example.com"), "expired", 410);
assert.equal((await hostPage(store, s8.hostToken)).expired, true);
assert.equal(writes.length, 0);
ok("cancelled booking (host page says so) and expired invites refused, nothing written");

// ---------------------------------------------------------------- copy rules
for (const m of sent) {
  const all = m.subject + m.html + m.text;
  assert.ok(!/—/.test(all), "no em dashes");
  assert.ok(!/cancel anytime|infrared|side-by-side|therapist(?! )/i.test(all));
}
ok("emails: no em dashes, no banned phrases");

console.log(`\n${passed} checks passed`);
