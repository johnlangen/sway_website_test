// "Did you mean ...@gmail.com?" for the email fields guests type by hand. Ported from the Spavia
// site (src/lib/email-typo.ts, John 11/30/2026), where November had 287 bounced sign-in codes and
// about 4 in 10 were plain domain typos (gmail.con, gmail.co, gamil.com, hotnail.com...).
// Sway's own sends from swaywellnessspa.com in the same 30 days: 138 emails, none bounced. But most
// Sway emails are typed into the BOOKING flows, where a typo makes a Mindbody account that never gets
// its confirmation and no bounce ever comes back to us, so the size of that leak is not measured.
// NOTE: the Resend account is shared with Spavia; filter by sender before counting Sway's emails.
// The check suggests the likely address and the guest decides. It never changes an address itself.
// Tests: scripts/test-email-typo.mts. Used through app/components/EmailSuggestion.tsx.
// Mail domains people actually use, most common first (ties go to the earlier one)
const PROVIDERS = [
  "gmail.com",
  "yahoo.com",
  "hotmail.com",
  "icloud.com",
  "aol.com",
  "outlook.com",
  "comcast.net",
  "msn.com",
  "live.com",
  "me.com",
  "ymail.com",
  "att.net",
  "sbcglobal.net",
  "verizon.net",
  "bellsouth.net",
  "cox.net",
  "charter.net",
  "mac.com",
  "protonmail.com",
  "rocketmail.com",
];

// Real domains that sit close to a provider's name: never "correct" these
const REAL = new Set([
  ...PROVIDERS,
  "mail.com",
  "email.com",
  "gmx.com",
  "gmx.net",
  "zoho.com",
  "proton.me",
  "pm.me",
  "yandex.com",
  "googlemail.com",
  "hotmail.co.uk",
  "yahoo.co.uk",
  "yahoo.ca",
  "hotmail.ca",
  "live.ca",
  "outlook.co.uk",
  "earthlink.net",
  "frontier.com",
  "optonline.net",
  "roadrunner.com",
  "windstream.net",
  "q.com",
  "att.com",
  "aim.com",
  "duck.com",
  "hey.com",
  "fastmail.com",
  "spaviadayspa.com",
  "swaywellnessspa.com",
]);

// Country endings a provider really uses (yahoo.fr, hotmail.co.uk, outlook.com.au)
const COUNTRY = /^(co\.uk|com\.au|co\.nz|co\.in|com\.mx|com\.br|co\.jp|ca|uk|in|fr|de|es|it|ie|nl|be|ch|at|se|dk|no|fi|pl|pt|gr|ru|jp|kr|mx|br|ar|cl|au|nz|za|il|tr|ph|sg|hk|tw|cn)$/;

// Endings that are almost always a slip on .com / .net
const TLD_FIX: Record<string, string> = {
  con: "com",
  cpm: "com",
  xom: "com",
  vom: "com",
  cim: "com",
  comm: "com",
  coom: "com",
  ocm: "com",
  cmo: "com",
  ckm: "com",
  clm: "com",
  cm: "com",
  om: "com",
  ner: "net",
  nte: "net",
  nett: "net",
  ent: "net",
};

// Damerau-Levenshtein (a swap of two neighbors counts as one edit: gamil → gmail)
function distance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

const label = (domain: string) => domain.split(".")[0];

function closestProvider(name: string): string | undefined {
  let best: { domain: string; d: number } | undefined;
  for (const domain of PROVIDERS) {
    const target = label(domain);
    // Short names need a near-exact match (aol, msn, att, me, mac, cox)
    const limit = target.length <= 4 ? 1 : 2;
    const d = distance(name, target);
    if (d > 0 && d <= limit && (!best || d < best.d)) best = { domain, d };
  }
  return best?.domain;
}

function fixDomain(raw: string): string | undefined {
  const domain = raw.toLowerCase().replace(/\.+$/, "");
  if (!domain || REAL.has(domain)) return undefined;
  // comcast.com is Comcast's own staff domain; guests mean comcast.net (a November bounce)
  if (domain === "comcast.com") return "comcast.net";
  const parts = domain.split(".");
  // No dot at all: "gmail" or "gmailcom"
  if (parts.length === 1) {
    const bare = domain.replace(/(com|net)$/, "");
    const exact = PROVIDERS.find((p) => label(p) === bare);
    return exact ?? closestProvider(bare);
  }
  const name = parts[0];
  const ending = parts.slice(1).join(".");
  const provider = PROVIDERS.find((p) => label(p) === name);
  // A provider with the wrong ending: gmail.con, gmail.co, gmail.co.co, yahoo.cm
  // (but yahoo.fr, hotmail.co.uk and other country addresses are real)
  if (provider) {
    const right = provider.slice(name.length + 1);
    // Gmail has no country addresses: gmail.cl is a slip on gmail.com
    if (ending !== right && (name === "gmail" || !COUNTRY.test(ending))) return provider;
    return undefined;
  }
  // A misspelled provider: gamil.com, gnail.com, hotnail.com, ail.com
  if (/^(com|net|co|con|cm|om|cim|vom|xom|cpm|comm)$/.test(ending)) {
    const near = closestProvider(name);
    if (near) return near;
  }
  // Anyone else's domain with a slipped ending: company.con → company.com
  const last = parts[parts.length - 1];
  if (TLD_FIX[last]) return [...parts.slice(0, -1), TLD_FIX[last]].join(".");
  return undefined;
}

/** The address the guest probably meant, or null when it looks right (or isn't finished). */
export function suggestEmail(email: string): string | null {
  const value = email.trim();
  const at = value.lastIndexOf("@");
  if (at < 1 || at === value.length - 1) return null;
  const domain = value.slice(at + 1);
  const fixed = fixDomain(domain);
  if (!fixed || fixed === domain.toLowerCase()) return null;
  return `${value.slice(0, at)}@${fixed}`;
}
