// End-to-end smoke test against a running server: node e2e/smoke.mjs http://localhost:3100
import { chromium } from "playwright-core";
import fs from "node:fs";

const base = process.argv[2] ?? "http://localhost:3000";
const shots = process.env.SHOTS_DIR ?? "e2e/screenshots";
fs.mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
// Each run looks like a fresh visitor IP so repeated runs don't trip the (real) per-IP rate limits.
const runIp = `198.51.100.${Math.floor(Math.random() * 250) + 1}`;
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": runIp } });
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));
const results = [];
const step = async (name, fn) => {
  try { await fn(); results.push(["PASS", name]); } catch (e) { results.push(["FAIL", name, e.message.split("\n")[0]]); }
};
const shot = async (n) => { await page.waitForTimeout(900); return page.screenshot({ path: `${shots}/${n}.png`, fullPage: false }); };

await step("landing page renders", async () => {
  await page.goto(base);
  await page.getByRole("heading", { name: /never lets a lead go cold/i }).waitFor();
  await shot("01-landing");
});
await step("start demo creates sandbox and opens dashboard", async () => {
  await page.getByRole("button", { name: /explore the live demo/i }).click();
  await page.waitForURL("**/app");
  await page.getByText("Demo workspace.").waitFor();
  await page.getByText("Total leads").waitFor();
  await shot("02-dashboard");
});
await step("light is the default; dark mode switch works and is remembered", async () => {
  await page.goto(base + "/app");
  if (await page.evaluate(() => document.documentElement.dataset.theme)) throw new Error("expected light by default");
  await page.getByRole("button", { name: "Switch to dark mode" }).first().click();
  await page.reload();
  if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== "dark") throw new Error("dark not remembered");
  await shot("02b-dashboard-dark");
  await page.getByRole("button", { name: "Switch to light mode" }).first().click();
  if (await page.evaluate(() => document.documentElement.dataset.theme)) throw new Error("did not switch back");
});
await step("keyboard: first Tab reveals 'Skip to content', Enter jumps to the page", async () => {
  await page.goto(base + "/app");
  await page.getByText("Total leads").waitFor();
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  if (!(await skip.evaluate((el) => el === document.activeElement))) throw new Error("skip link not focused first");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => location.hash === "#main");
});
for (const [path, text, n] of [
  ["/app/leads", "Customer", "03-leads"],
  ["/app/pipeline", "Appointment booked", "04-pipeline"],
  ["/app/inbox", "Approvals", "05-inbox"],
  ["/app/calendar", "Waiting for confirmation", "06-calendar"],
  ["/app/activity", "Activity feed", "07-activity"],
  ["/app/settings", "Services & pricing", "08-settings"],
  ["/app/settings?tab=agent", "Approvals & autonomy", "09-agent-settings"],
  ["/app/settings?tab=integrations", "Lead capture", "10-integrations"],
  ["/app/billing", "Current plan", "11-billing"],
  ["/app/demo", "Live agent demo", "12-demo"],
]) {
  await step(`page ${path}`, async () => {
    await page.goto(base + path);
    await page.getByText(text, { exact: false }).first().waitFor({ timeout: 10000 });
    await shot(n);
  });
}
await step("search filters leads", async () => {
  await page.goto(base + "/app/leads?q=Rachel");
  await page.getByText("Rachel Thompson").first().waitFor();
  if (await page.getByText("Marcus Bell").count()) throw new Error("search did not filter");
});
await step("CSV export downloads only this workspace's leads", async () => {
  const r = await page.request.get(base + "/api/leads/export");
  if (r.status() !== 200 || !r.headers()["content-type"].includes("text/csv")) throw new Error("export failed " + r.status());
  const text = await r.text();
  if (!text.startsWith("Received,Name,Email") || !text.includes("Rachel Thompson")) throw new Error("unexpected CSV");
});
await step("private calendar feed serves this workspace's appointments", async () => {
  await page.goto(base + "/app/settings?tab=integrations");
  const url = await page.getByRole("textbox", { name: "calendar feed URL", exact: true }).inputValue();
  const r = await page.request.get(url);
  const body = await r.text();
  if (r.status() !== 200 || !body.startsWith("BEGIN:VCALENDAR") || !body.includes("Sofia Martins")) throw new Error("bad feed " + r.status());
});
await step("agent preview shows a draft without saving anything", async () => {
  await page.goto(base + "/app/settings?tab=agent");
  await page.getByLabel("Customer message", { exact: true }).fill("How much to replace a kitchen faucet? I'm in Leaside.");
  await page.getByRole("button", { name: "Preview reply" }).click();
  await page.getByText("Subject:").first().waitFor();
  await page.getByText("In real use:").waitFor();
});
await step("pipeline: drag a lead to another stage", async () => {
  await page.goto(base + "/app/pipeline");
  const card = page.getByRole("region", { name: "New column" }).locator("[draggable=true]", { hasText: "Rachel Thompson" });
  await card.waitFor();
  await card.dragTo(page.getByRole("region", { name: "Qualified column" }));
  await page.getByRole("region", { name: "Qualified column" }).getByText("Rachel Thompson").waitFor();
  await page.waitForTimeout(800);
  await page.reload();
  await page.getByRole("region", { name: "Qualified column" }).getByText("Rachel Thompson").waitFor();
});
await step("hostile query strings never crash a page", async () => {
  const urls = [
    "/app/leads?sort=constructor&status=__proto__&urgency=toString&source=%27%3B--&q=%25%5C",
    "/app/calendar?week=abc", "/app/calendar?week=99999", "/app?range=constructor", "/app/settings?tab=constructor", "/app/help",
    "/app/activity?status=__proto__", "/app/leads/not-a-uuid", "/app/leads/00000000-0000-0000-0000-000000000000",
    "/f/nope", "/invite/xyz", "/?demo=constructor",
  ];
  for (const u of urls) {
    const r = await page.goto(base + u);
    if (!r || r.status() >= 500) throw new Error(`${u} -> ${r?.status()}`);
  }
});
await step("command palette finds a lead", async () => {
  await page.goto(base + "/app", { waitUntil: "networkidle" });
  // Retry the shortcut until the client has hydrated (CI machines can be slow).
  const dialog = page.getByRole("dialog", { name: "Command palette" });
  for (let i = 0; i < 10 && !(await dialog.isVisible()); i++) { await page.keyboard.press("Control+k"); await page.waitForTimeout(300); }
  await dialog.waitFor();
  await dialog.getByRole("textbox").fill("Marcus");
  await dialog.getByText("Marcus Bell").first().waitFor();
  await page.keyboard.press("Escape");
});
await step("demo: booking scenario → agent offers real slots", async () => {
  await page.goto(base + "/app/demo");
  await page.locator("form", { hasText: "Wants to book" }).getByRole("button").click();
  await page.waitForURL("**/app/leads/**");
  await page.getByText("awaiting approval").first().waitFor();
  await page.getByText(/1\. .*(AM|PM)/).first().waitFor();
  await shot("13-lead-booking-draft");
});
await step("approve the draft (simulated send)", async () => {
  await page.getByRole("button", { name: "Approve & send" }).click();
  await page.getByText("Simulated · not sent").first().waitFor({ timeout: 15000 });
});
await step("simulate customer picking option 2 → slot held, not confirmed", async () => {
  await page.getByRole("button", { name: "Picks option 2" }).click();
  await page.getByText(/Simulated customer reply received/).waitFor({ timeout: 15000 });
  await page.reload();
  await page.getByText("Held — not confirmed").waitFor();
  await shot("14-lead-held");
});
await step("confirm appointment → status booked, confirmation drafted", async () => {
  await page.getByRole("button", { name: "Confirm" }).click();
  await page.waitForTimeout(1500);
  await page.reload();
  await page.getByText("Appointment booked").first().waitFor();
  await page.getByText(/is confirmed/).first().waitFor();
  await shot("15-lead-confirmed");
});
await step("cancel confirmed appointment → lead back to qualified", async () => {
  await page.getByRole("button", { name: /^Cancel appointment on/ }).first().click();
  await page.waitForTimeout(1500);
  await page.reload();
  await page.getByText("Cancelled", { exact: true }).first().waitFor();
  await page.getByText("Qualified").first().waitFor();
  await page.getByText(/Appointment cancelled — offer new times/).first().waitFor();
});
await step("team note: add a private note, then delete it", async () => {
  const note = `Gate code ${Date.now() % 10000}`;
  await page.getByLabel("New team note").fill(note);
  await page.getByRole("button", { name: "Add note" }).click();
  await page.getByText(note).waitFor({ timeout: 10000 });
  await page.getByRole("button", { name: /^Delete note from/ }).first().click();
  await page.getByText(note).waitFor({ state: "detached", timeout: 10000 });
});
await step("edit contact details: fix the customer's phone number", async () => {
  await page.getByText("Edit contact details").click();
  await page.getByLabel("Customer phone").fill("(416) 555-0199");
  await page.getByRole("button", { name: "Save details" }).click();
  await page.getByText("Details saved.").waitFor({ timeout: 10000 });
  await page.reload();
  await page.getByText("(416) 555-0199").first().waitFor();
});
await step("demo: manipulation attempt is flagged", async () => {
  await page.goto(base + "/app/demo");
  await page.locator("form", { hasText: "Manipulation attempt" }).getByRole("button").click();
  await page.waitForURL("**/app/leads/**");
  await page.getByText(/contained instructions aimed at the AI/).waitFor();
  await page.getByText("Human attention needed.").waitFor();
  await shot("16-injection");
});
await step("opt-out stops automation", async () => {
  await page.getByRole("button", { name: "Opt-out" }).click();
  await page.getByText("Opted out").first().waitFor({ timeout: 15000 });
});
await step("emergency stop and lift", async () => {
  await page.goto(base + "/app/activity");
  await page.getByRole("button", { name: "Emergency stop" }).click();
  await page.getByText("Emergency stop active").first().waitFor();
  await shot("17-emergency-stop");
  await page.getByRole("button", { name: "Lift emergency stop" }).click();
  await page.getByText("Agent is paused").waitFor();
  await page.getByRole("button", { name: "Resume" }).click();
  await page.getByText("Agent is running").waitFor();
});
await step("public inquiry form works", async () => {
  const slug = await page.goto(base + "/app/settings?tab=integrations").then(() => page.locator("input[readonly]").first().inputValue());
  await page.goto(slug);
  await page.getByLabel("Your name").fill("Form Tester");
  await page.getByLabel("Email").fill("form.tester@example.invalid");
  await page.getByLabel("How can we help?").fill("My kitchen tap is dripping, North York.");
  await page.getByRole("button", { name: "Send request" }).click();
  await page.getByText("We've got your request").waitFor();
  await shot("18-public-form");
});
await step("mobile layout renders", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + "/app");
  await page.getByRole("button", { name: "Open menu" }).waitFor();
  await shot("19-mobile");
});
await step("forgot password: generic confirmation, bad reset link refused", async () => {
  const ctx3 = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `192.0.2.${Math.floor(Math.random() * 250) + 1}` } });
  const r = await ctx3.newPage();
  await r.goto(base + "/login");
  await r.getByRole("link", { name: "Forgot password?" }).click();
  await r.waitForURL("**/forgot-password");
  await r.getByLabel("Email").fill(`nobody-${Date.now()}@example.invalid`); // unique: resets are capped per address
  await r.getByRole("button", { name: "Send reset link" }).click();
  await r.getByText(/If an account exists for that email/).waitFor();
  await r.goto(base + "/reset-password?token=00000000-0000-4000-8000-000000000000.9999999999." + "A".repeat(43));
  await r.getByLabel("New password", { exact: true }).fill("some-new-password-1");
  await r.getByLabel("Confirm new password").fill("some-new-password-1");
  await r.getByRole("button", { name: "Save new password" }).click();
  await r.getByText(/invalid, expired or already used/).waitFor();
  await ctx3.close();
});
await step("signup → onboarding → invite teammate → teammate joins", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": runIp } });
  const p = await ctx.newPage();
  await p.goto(base + "/signup");
  const ownerEmail = `owner${Date.now()}@example.invalid`;
  await p.getByLabel("Work email").fill(ownerEmail);
  await p.getByLabel("Password").fill("correct-horse-battery");
  await p.getByRole("button", { name: "Create account" }).click();
  await p.waitForURL("**/onboarding");
  await p.waitForTimeout(900);
  await p.screenshot({ path: "e2e/screenshots/20-onboarding.png", fullPage: true });
  await p.getByLabel("Business name").fill("Smoke Test Roofing");
  await p.getByLabel("Services (one per line)").fill("Roof repair\nGutter cleaning");
  await p.getByRole("button", { name: "Create my workspace" }).click();
  await p.waitForURL("**/app");
  await p.getByText("No leads yet").waitFor();
  await p.waitForTimeout(900);
  await p.screenshot({ path: "e2e/screenshots/21-new-workspace.png" });
  if (await p.getByText("Demo workspace.").count()) throw new Error("real workspace shows demo banner");

  // Change password: a second device signed in as the owner is signed out; this device stays in.
  const other = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": runIp } });
  const o = await other.newPage();
  await o.goto(base + "/login");
  await o.getByLabel("Email").fill(ownerEmail);
  await o.getByLabel("Password").fill("correct-horse-battery");
  await o.getByRole("button", { name: "Log in" }).click();
  await o.waitForURL("**/app");
  await p.goto(base + "/app/settings?tab=account");
  await p.getByLabel("Current password").fill("wrong-password-000");
  await p.getByLabel("New password", { exact: true }).fill("even-better-horse-42");
  await p.getByLabel("Confirm new password").fill("even-better-horse-42");
  await p.getByRole("button", { name: "Change password" }).click();
  await p.getByText("Your current password is incorrect.").waitFor();
  await p.getByLabel("Current password").fill("correct-horse-battery");
  await p.getByLabel("New password", { exact: true }).fill("even-better-horse-42");
  await p.getByLabel("Confirm new password").fill("even-better-horse-42");
  await p.getByRole("button", { name: "Change password" }).click();
  await p.getByText("Password changed. Other devices have been signed out.").waitFor();
  await p.goto(base + "/app");
  await p.getByText("No leads yet").waitFor();
  await o.goto(base + "/app");
  await o.waitForURL("**/login**");
  await other.close();

  // Invite a teammate and have them join through the link.
  const mate = `mate${Date.now()}@example.invalid`;
  await p.goto(base + "/app/settings?tab=team");
  await p.getByLabel("Email").fill(mate);
  await p.getByRole("button", { name: "Create invite link" }).click();
  const linkInput = p.getByRole("textbox", { name: `invite link for ${mate}`, exact: true });
  await linkInput.waitFor();
  const link = await linkInput.inputValue();
  await p.screenshot({ path: "e2e/screenshots/22-team.png" });
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": runIp } });
  const q = await ctx2.newPage();
  await q.goto(link);
  await q.getByText("Join Smoke Test Roofing").waitFor();
  await q.getByRole("link", { name: "Create an account" }).click();
  await q.waitForURL("**/signup**");
  await q.getByLabel("Password").fill("another-strong-password");
  await q.getByRole("button", { name: "Create account" }).click();
  await q.waitForURL("**/invite/**");
  await q.getByRole("button", { name: "Accept invitation" }).click();
  await q.waitForURL("**/app");
  await q.getByText("Smoke Test Roofing").first().waitFor();
  // Members get a read-only Settings notice (owner/admin-only changes are also enforced server-side).
  await q.goto(base + "/app/settings");
  await q.getByText("Only the owner or an admin can change them").waitFor();
  // The member sees no "Delete workspace" option; the owner deletes it and lands back on onboarding.
  await q.goto(base + "/app/settings?tab=account");
  if (await q.getByRole("button", { name: "Delete workspace forever" }).count()) throw new Error("member can see delete workspace");
  await p.goto(base + "/app/settings?tab=account");
  await p.getByLabel(/^Type "Smoke Test Roofing" to confirm/).fill("Smoke Test Roofing");
  await p.getByRole("button", { name: "Delete workspace forever" }).click();
  await p.waitForURL("**/onboarding");
  await q.goto(base + "/app");
  await q.waitForURL("**/onboarding");
  await ctx2.close();
  await ctx.close();
});

await browser.close();
for (const r of results) console.log(r.join("  "));
if (errors.length) console.log("\nBrowser errors:\n" + [...new Set(errors)].slice(0, 20).join("\n"));
process.exit(results.some((r) => r[0] === "FAIL") ? 1 : 0);
