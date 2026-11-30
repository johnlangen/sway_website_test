// "Did you mean ...?" for typed email addresses (lib/emailTypo.ts). Run: npx tsx scripts/test-email-typo.mts
import assert from "node:assert/strict";
import { suggestEmail } from "../lib/emailTypo";

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log("ok ", name); };

ok("suggests the provider a guest meant (Spavia's November bounces)", () => {
  const cases: [string, string][] = [
    ["pat@gmail.con", "pat@gmail.com"], ["pat@gmail.co", "pat@gmail.com"], ["pat@gmail.comm", "pat@gmail.com"],
    ["pat@gmail.vom", "pat@gmail.com"], ["pat@gmail.om", "pat@gmail.com"], ["pat@gmail.xom", "pat@gmail.com"],
    ["pat@gmail.cim", "pat@gmail.com"], ["pat@gmail.co.co", "pat@gmail.com"], ["pat@gmail.cl", "pat@gmail.com"],
    ["pat@cloud.com", "pat@icloud.com"], ["pat@yaoo.com", "pat@yahoo.com"], ["pat@gamil.com", "pat@gmail.com"],
    ["pat@gnail.com", "pat@gmail.com"], ["pat@gmai.com", "pat@gmail.com"], ["pat@gmail", "pat@gmail.com"],
    ["pat@gmailcom", "pat@gmail.com"], ["pat@yahoo.con", "pat@yahoo.com"], ["pat@yahoo.cm", "pat@yahoo.com"],
    ["pat@yahoo.xom", "pat@yahoo.com"], ["pat@ymail.con", "pat@ymail.com"], ["pat@icloud.con", "pat@icloud.com"],
    ["pat@hotnail.com", "pat@hotmail.com"], ["pat@outlok.com", "pat@outlook.com"], ["pat@ail.com", "pat@aol.com"],
    ["pat@comcast.com", "pat@comcast.net"], ["pat@mycompany.con", "pat@mycompany.com"],
    ["Pat.Smith@GMAIL.CON", "Pat.Smith@gmail.com"],
  ];
  for (const [typed, meant] of cases) assert.equal(suggestEmail(typed), meant, typed);
});

ok("catches the typo domains seen in the shared mail account's bounces (Nov 2026)", () => {
  const cases: [string, string][] = [
    ["pat@gmail.con", "pat@gmail.com"], ["pat@comcadt.net", "pat@comcast.net"], ["pat@hotnail.com", "pat@hotmail.com"],
    ["pat@gmal.com", "pat@gmail.com"], ["pat@yahoo.cm", "pat@yahoo.com"], ["pat@gmail.gom", "pat@gmail.com"],
    ["pat@gnail.com", "pat@gmail.com"], ["pat@yahoo.con", "pat@yahoo.com"], ["pat@gmail.vom", "pat@gmail.com"],
    ["pat@aol.clm", "pat@aol.com"], ["pat@ymail.con", "pat@ymail.com"], ["pat@gmail.co", "pat@gmail.com"],
    ["pat@yaoo.com", "pat@yahoo.com"],
  ];
  for (const [typed, meant] of cases) assert.equal(suggestEmail(typed), meant, typed);
});

ok("leaves real addresses alone, including Sway's own domains", () => {
  for (const email of [
    "pat@gmail.com", "pat@yahoo.com", "pat@aol.com", "pat@me.com", "pat@mac.com", "pat@mail.com", "pat@gmx.com",
    "pat@att.net", "pat@att.com", "pat@yahoo.co.uk", "pat@yahoo.fr", "pat@hotmail.co.uk", "pat@outlook.com.au",
    "pat@carolina.rr.com", "pat@company.co", "pat@proton.me", "pat@googlemail.com",
    "pat@swaywellnessspa.com", "pat@swayrino.com", "pat@swaycentralpark.com", "pat@spaviadayspa.com",
    "pat@colorado.edu", "pat@umn.edu", "pat@netzero.com", "pat@sinaidenver.org", "pat@msn.com", "pat@icloud.com",
    "pat@", "pat", "", "@gmail.con",
  ])
    assert.equal(suggestEmail(email), null, email);
});

console.log(`\n${n} checks passed`);
