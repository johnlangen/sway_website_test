// Runs once per server instance (Next.js). Counts every Mindbody API call the site makes
// (lib/ops/mindbodyCalls.ts, John 12/27/2026). Node runtime only: the edge middleware never
// calls Mindbody.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { installMindbodyCallCounter } = await import("./lib/ops/mindbodyCalls");
  installMindbodyCallCounter();
}
