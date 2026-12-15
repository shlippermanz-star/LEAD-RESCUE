// Accessibility audit with axe-core (WCAG 2.1 A/AA rules) against a running server:
//   node e2e/a11y.mjs http://localhost:3100
// Fails (exit 1) on any "serious" or "critical" violation. Set A11Y_REPORT=1 to print everything.
import { chromium } from "playwright-core";
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const axeSource = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const base = process.argv[2] ?? "http://localhost:3000";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const runIp = `203.0.113.${Math.floor(Math.random() * 250) + 1}`;
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": runIp } });
// THEME=dark audits the optional dark theme (light is the default).
if (process.env.THEME === "dark") await page.addInitScript(() => localStorage.setItem("lr-theme", "dark"));

async function audit(label) {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.waitForTimeout(500);
  await page.addScriptTag({ content: axeSource });
  const r = await page.evaluate(async () =>
    // eslint-disable-next-line no-undef
    (await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } })).violations.map((v) => ({
      id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map((n) => n.target.join(" ") + (n.failureSummary ? ` :: ${n.failureSummary.split("\n").slice(1, 2).join(" ").trim()}` : "")), count: v.nodes.length,
    })),
  );
  return r.map((v) => ({ page: label, ...v }));
}

const all = [];
await page.goto(base);
all.push(...(await audit("/ (landing)")));
for (const p of ["/login", "/signup", "/pricing", "/forgot-password", "/reset-password?token=x"]) { await page.goto(base + p); all.push(...(await audit(p))); }
await page.goto(base);
await page.getByRole("button", { name: /explore the live demo/i }).click();
await page.waitForURL("**/app");
for (const p of ["/app", "/app/leads", "/app/pipeline", "/app/inbox", "/app/calendar", "/app/activity", "/app/settings", "/app/settings?tab=agent", "/app/settings?tab=integrations", "/app/settings?tab=team", "/app/settings?tab=account", "/app/billing", "/app/help", "/app/demo"]) {
  await page.goto(base + p);
  all.push(...(await audit(p)));
}
await page.goto(base + "/app/leads");
await page.locator("table a[href^='/app/leads/']").first().click();
await page.waitForURL("**/app/leads/**");
all.push(...(await audit("/app/leads/[id]")));
const slug = await page.evaluate(async () => (await (await fetch("/app/settings?tab=integrations")).text()).match(/\/f\/([a-z0-9-]+)/)?.[1]);
if (slug) { await page.goto(`${base}/f/${slug}`); all.push(...(await audit("/f/[slug]"))); }
// Phone-sized screen: the mobile layouts (card lists, drawers) are different markup.
await page.setViewportSize({ width: 390, height: 844 });
for (const p of ["/app", "/app/leads", "/app/inbox", "/app/calendar", "/app/pipeline"]) {
  await page.goto(base + p);
  all.push(...(await audit(`${p} (mobile)`)));
}
await browser.close();

const bad = all.filter((v) => v.impact === "serious" || v.impact === "critical");
const show = process.env.A11Y_REPORT ? all : bad;
for (const v of show) console.log(`${v.impact.toUpperCase().padEnd(8)} ${v.page.padEnd(32)} ${v.id} (${v.count}) — ${v.help}\n           ${v.nodes.join("\n           ")}`);
console.log(`\n${all.length} violation groups total, ${bad.length} serious/critical.`);
process.exit(bad.length ? 1 : 0);
