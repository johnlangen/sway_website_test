// Demo holiday bonus codes for the /holiday-bonus/book/ preview (12/17/2026). One per Sway spa plus
// one flagged RiNo code. Contract demo codes (~/spavia-website/docs/holiday-bonus-codes.md "Demo
// codes"): demo = 1, sale_id demo, card DEMO-..., no hold, 14-day TTL; Atlas refuses them at a real
// desk and the website books them as a dry run (nothing in Mindbody, the code is never used).
// Run: npx tsx scripts/bonus-demo-codes.mts <env file with BONUS_KV_REST_API_URL/TOKEN>
import { ISSUE_SCRIPT } from "../lib/giftCards/bonus";
import { makeBonusCode, HOLIDAY_BONUS } from "../lib/holidayBonus";

const envFile = process.argv[2];
if (envFile) process.loadEnvFile(envFile);
const url = process.env.BONUS_KV_REST_API_URL, token = process.env.BONUS_KV_REST_API_TOKEN;
if (!url || !token) throw new Error("BONUS_KV_REST_API_URL / BONUS_KV_REST_API_TOKEN missing");
const db = async (cmd: (string | number)[]) => {
  const d = (await (await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(cmd) })).json()) as { result?: unknown; error?: string };
  if (d.error) throw new Error(d.error);
  return d.result;
};
const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
const spas = [
  { site: process.env.MINDBODY_SITE_ID || "5739770", slug: "denver-larimer", name: "Sway Larimer", flag: "" },
  { site: "5754020", slug: "denver-rino", name: "Sway RiNo", flag: "" },
  { site: "5754021", slug: "denver-central-park", name: "Sway Central Park", flag: "" },
  { site: "5754020", slug: "denver-rino", name: "Sway RiNo", flag: "DEMO flag: competitor review" },
];
for (const s of spas) {
  const code = makeBonusCode();
  const barcode = `DEMO-${code.replace("-", "")}`;
  const rec: Record<string, string> = {
    code, campaign: HOLIDAY_BONUS.campaign, source: "website", status: "active", site_id: s.site, location_id: "1",
    spa_slug: s.slug, spa_name: s.name, sale_id: "demo", gift_card_barcode: barcode, amount: "200.00",
    buyer_name: "Demo Buyer", buyer_email: "swaytest+bonusdemo@example.com", recipient_name: "Demo Guest", recipient_email: "swaytest+bonusdemo@example.com",
    delivery_date: now.slice(0, 10), purchased_at: now, active_from: now, expires_at: "2027-05-01T05:59:59Z", created_at: now, demo: "1",
    ...(s.flag ? { desk_flag: s.flag } : {}),
  };
  const r = await db(["EVAL", ISSUE_SCRIPT, 3, `bonus:code:${code}`, `bonus:card:${barcode}`, `bonus:spa:${s.site}:1`, code, 14 * 86400, ...Object.entries(rec).flat()]);
  console.log(s.name.padEnd(18), code, s.flag ? "(flagged)" : "", JSON.stringify(r));
}
