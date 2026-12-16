// Partner tag on bookings (lib/partner.ts; first partner: The Maven Hotel page). Run: npx tsx scripts/test-partner-note.mts
// Pins the two promises the booking routes rely on: an untagged booking's notes are untouched, and a
// tagged booking's note is built only from allow-listed constants, never from what the browser sent.
import assert from "node:assert/strict";
import { asPartner, matchPartnerCode, partnerFromBody, partnerNote, withPartnerNote, partnerExtra } from "../lib/partner";

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log("ok ", name); };

/** The Notes fragment exactly as both book routes build it for Mindbody. */
const mindbodyNotes = (notes: unknown) => (typeof notes === "string" && notes.trim() ? { Notes: notes.trim() } : {});

const AESCAPE_NOTE = "Booked: Pat Smith · 12/15, 2:05 PM MT — Aescape · BRADY PROTOCOL";
const SERVICE_NOTE = "Booked: Pat Smith · 12/15, 2:05 PM MT — Premier Salt Stone Massage | Booked online (NEW)";

ok("no partner tag: the notes value is returned as is, and Mindbody gets the same bytes", () => {
  const untagged: unknown[] = [
    {}, { partner: undefined }, { partner: "" }, { partner: "marriott" }, { partner: "maven hotel" }, { partner: 1 },
    { partner: null, partnerCode: "MavenHotelGuest" }, { partnerCode: "MavenHotelGuest" }, null, undefined,
  ];
  const noteValues: unknown[] = [AESCAPE_NOTE, SERVICE_NOTE, `  ${SERVICE_NOTE}  `, "", "   ", undefined, null, 42, { a: 1 }];
  for (const body of untagged) {
    const tag = partnerFromBody(body as any);
    assert.equal(tag, null, JSON.stringify(body));
    assert.deepEqual(partnerExtra(tag), {});
    for (const notes of noteValues) {
      const out = withPartnerNote(notes, tag, 2951);
      assert.ok(Object.is(out, notes), `notes changed for ${JSON.stringify(body)} / ${JSON.stringify(notes)}`);
      assert.equal(JSON.stringify(mindbodyNotes(out)), JSON.stringify(mindbodyNotes(notes)));
    }
  }
  // The ledger extra spread adds nothing either.
  assert.equal(JSON.stringify({ gclid: false, brady: true, ...partnerExtra(null) }), JSON.stringify({ gclid: false, brady: true }));
});

ok("only allow-listed partners and codes are accepted", () => {
  assert.equal(asPartner("maven"), "maven");
  assert.equal(asPartner(" MAVEN "), "maven");
  assert.equal(asPartner("maven<script>"), null);
  assert.equal(matchPartnerCode("maven", "MavenHotelGuest"), "MavenHotelGuest");
  assert.equal(matchPartnerCode("maven", "  mavenhotelguest "), "MavenHotelGuest");
  assert.equal(matchPartnerCode("maven", "MavenHotelGuest2"), null);
  assert.equal(matchPartnerCode("maven", ""), null);
  assert.equal(matchPartnerCode("maven", 5), null);
});

ok("tagged, no code: one short line after the flow's own notes", () => {
  const tag = partnerFromBody({ partner: "maven" });
  assert.deepEqual(tag, { partner: "maven", code: null });
  assert.equal(withPartnerNote(AESCAPE_NOTE, tag, 2951), `${AESCAPE_NOTE} | Booked from the Maven Hotel guest page`);
  assert.equal(withPartnerNote(undefined, tag, 96), "Booked from the Maven Hotel guest page");
  assert.deepEqual(partnerExtra(tag), { partner: "maven", partner_code: false });
});

ok("tagged with a wrong code: treated as no code, and the typed text never reaches the note", () => {
  const tag = partnerFromBody({ partner: "maven", partnerCode: "FREE MASSAGE please comp this" });
  assert.deepEqual(tag, { partner: "maven", code: null });
  const out = withPartnerNote(SERVICE_NOTE, tag, 2822);
  assert.equal(out, `${SERVICE_NOTE} | Booked from the Maven Hotel guest page`);
  assert.ok(!String(out).includes("FREE"));
});

ok("tagged with the code: the verify-at-check-in note, per service, in the canonical spelling", () => {
  const tag = partnerFromBody({ partner: "MAVEN", partnerCode: "mavenhotelguest" });
  assert.deepEqual(tag, { partner: "maven", code: "MavenHotelGuest" });
  const base = "MAVEN HOTEL GUEST · code entered: MavenHotelGuest · VERIFY guest's Maven Hotel confirmation at check-in";
  const tail = ". If unverified, charge normally. Note only, not a price change.";
  assert.equal(partnerNote(tag!, 2951), `${base} (Brady Protocol)${tail}`);
  assert.equal(partnerNote(tag!, "2822"), `${base} (Salt Stone Massage)${tail}`);
  assert.equal(partnerNote(tag!, 2832), `${base} (Salt Stone Massage)${tail}`);
  assert.equal(partnerNote(tag!, 96), `${base} (Remedy Room)${tail}`);
  assert.equal(partnerNote(tag!, 2816), `${base}${tail}`); // another service picked inside the flow
  assert.equal(withPartnerNote(SERVICE_NOTE, tag, 2832), `${SERVICE_NOTE} | ${base} (Salt Stone Massage)${tail}`);
  assert.deepEqual(partnerExtra(tag), { partner: "maven", partner_code: true });
});

console.log(`\n${n} checks passed`);
