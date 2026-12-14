import Link from "next/link";
import { headers } from "next/headers";
import { CheckCircle2, CircleDashed } from "lucide-react";
import { CopyField } from "@/components/copy-field";
import { requireWorkspace } from "@/lib/auth";
import { asUser } from "@/lib/db/client";
import { Badge, Card, CardHeader, Field, Input, PageHeader, Select, Textarea, cn } from "@/components/ui";
import { ActionForm, Submit } from "@/components/action-form";
import { saveAgentAction, saveBusinessAction } from "../actions";
import { DEFAULT_MODEL } from "@/lib/agent/brain-anthropic";
import { supabaseAuthEnabled } from "@/lib/auth/supabase";
import { dateTime } from "@/lib/format";

export const metadata = { title: "Settings" };

const DAYS = [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]] as const;
const TABS = [["business", "Business profile"], ["agent", "AI agent"], ["integrations", "Integrations"], ["team", "Team"]] as const;

function Status({ ok, label, detail }: { ok: boolean; label: string; detail: React.ReactNode }) {
  return (
    <div className="flex gap-3 px-4 py-3">
      {ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" /> : <CircleDashed className="mt-0.5 size-4 shrink-0 text-faint" />}
      <div className="min-w-0">
        <p className="text-[13px] font-medium">{label} {ok ? <Badge tone="ok">Connected</Badge> : <Badge>Not configured</Badge>}</p>
        <div className="mt-0.5 text-[12px] leading-relaxed text-muted">{detail}</div>
      </div>
    </div>
  );
}

export default async function Settings({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { user, business: b, settings: s } = await requireWorkspace();
  const requested = (await searchParams).tab;
  const tab = TABS.some(([k]) => k === requested) ? requested! : "business";
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const team = tab === "team" ? await asUser(user.id, (db) => db.query<{ user_id: string; role: string; created_at: Date }>(`select user_id, role, created_at from memberships where business_id = $1`, [b.id])) : [];

  return (
    <>
      <PageHeader title="Settings" description="Everything the agent knows about your business comes from here." />
      <div className="mb-5 flex gap-1 border-b border-line">
        {TABS.map(([k, l]) => (
          <Link key={k} href={`/app/settings?tab=${k}`} className={cn("-mb-px border-b-2 px-3 py-2 text-[13px]", tab === k ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg")}>{l}</Link>
        ))}
      </div>

      {tab === "business" && (
        <ActionForm action={saveBusinessAction} className="max-w-3xl space-y-4">
          <Card>
            <CardHeader title="Business" />
            <div className="grid gap-3 p-4 sm:grid-cols-2">
              <Field label="Business name"><Input name="name" defaultValue={b.name} required /></Field>
              <Field label="Industry"><Input name="industry" defaultValue={b.industry} /></Field>
              <Field label="Description" className="sm:col-span-2"><Textarea name="description" rows={2} defaultValue={b.description} /></Field>
              <Field label="Phone"><Input name="phone" defaultValue={b.phone} /></Field>
              <Field label="Email"><Input name="email" defaultValue={b.email} /></Field>
              <Field label="Website"><Input name="website" defaultValue={b.website} /></Field>
              <Field label="Time zone"><Input name="timezone" defaultValue={b.timezone} /></Field>
              <Field label="Service areas" hint="Comma separated" className="sm:col-span-2"><Input name="service_areas" defaultValue={b.service_areas.join(", ")} /></Field>
            </div>
          </Card>
          <Card>
            <CardHeader title="Services & pricing" description="The agent will only quote prices written here." />
            <div className="space-y-3 p-4">
              <Field label="Services" hint={<>One per line: <code className="text-muted">Name | short description | published price (optional)</code></>}>
                <Textarea name="services" rows={7} className="font-mono text-[12px]" defaultValue={b.services.map((x) => [x.name, x.description ?? "", x.priceInfo ?? ""].join(" | ").replace(/( \| )+$/, "")).join("\n")} />
              </Field>
              <Field label="Published pricing notes" hint="e.g. “Service call is $89, applied to the repair.” Leave blank to never mention prices."><Textarea name="pricing_notes" rows={2} defaultValue={b.pricing_notes} /></Field>
              <Field label="Policies" hint="Warranties, guarantees, cancellation policy. The agent won't promise anything not written here."><Textarea name="policies" rows={3} defaultValue={b.policies} /></Field>
              <Field label="Average job value ($)" hint="Used only for the estimated pipeline figure."><Input name="avg_job_value" type="number" min={0} defaultValue={b.avg_job_value_cents / 100} /></Field>
            </div>
          </Card>
          <Card>
            <CardHeader title="Hours & booking" description="Appointment slots are generated from these hours minus existing appointments." />
            <div className="space-y-2 p-4">
              {DAYS.map(([k, label]) => {
                const d = b.hours[k];
                return (
                  <div key={k} className="grid grid-cols-[110px_auto_1fr_1fr] items-center gap-2 text-[13px]">
                    <span className="text-muted">{label}</span>
                    <input type="checkbox" name={`${k}_on`} defaultChecked={Boolean(d)} className="accent-[#ff6b3d]" aria-label={`Open ${label}`} />
                    <Input name={`${k}_open`} type="time" defaultValue={d?.open ?? "08:00"} aria-label={`${label} opens`} />
                    <Input name={`${k}_close`} type="time" defaultValue={d?.close ?? "17:00"} aria-label={`${label} closes`} />
                  </div>
                );
              })}
              <div className="grid gap-3 pt-3 sm:grid-cols-3">
                <Field label="Appointment length (min)"><Input name="slotMinutes" type="number" defaultValue={b.booking_prefs.slotMinutes} /></Field>
                <Field label="Minimum notice (hours)"><Input name="leadTimeHours" type="number" defaultValue={b.booking_prefs.leadTimeHours} /></Field>
                <Field label="Book up to (days ahead)"><Input name="daysAhead" type="number" defaultValue={b.booking_prefs.daysAhead} /></Field>
              </div>
              <label className="flex items-center gap-2 pt-1 text-[13px] text-muted"><input type="checkbox" name="emergencyService" defaultChecked={b.booking_prefs.emergencyService} className="accent-[#ff6b3d]" /> We offer emergency service</label>
            </div>
          </Card>
          <Submit variant="primary">Save business profile</Submit>
        </ActionForm>
      )}

      {tab === "agent" && (
        <ActionForm action={saveAgentAction} className="max-w-3xl space-y-4">
          <Card>
            <CardHeader title="Personality & voice" />
            <div className="grid gap-3 p-4">
              <Field label="Personality" hint="How the agent should come across."><Textarea name="personality" rows={2} defaultValue={s.personality} /></Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Tone">
                  <Select name="tone" defaultValue={s.tone}>
                    <option value="friendly">Friendly</option><option value="professional">Professional</option><option value="concise">Concise</option>
                  </Select>
                </Field>
                <Field label="AI model" hint={`Blank uses the default (${process.env.ANTHROPIC_MODEL || DEFAULT_MODEL}).`}><Input name="model" defaultValue={s.model ?? ""} placeholder={DEFAULT_MODEL} /></Field>
              </div>
              <Field label="Email signature"><Textarea name="signature" rows={2} defaultValue={s.signature} placeholder={`— The ${b.name} team`} /></Field>
              <Field label="Business-specific instructions" hint="Trusted rules the agent always follows, e.g. “Never book roof work in the rain season without a site visit.”"><Textarea name="custom_instructions" rows={3} defaultValue={s.custom_instructions} /></Field>
            </div>
          </Card>
          <Card>
            <CardHeader title="Response templates" description="Optional structure the agent should follow. It still personalises every message." />
            <div className="grid gap-3 p-4">
              <Field label="First reply template"><Textarea name="template_initial" rows={3} defaultValue={s.templates.initial ?? ""} placeholder="Thank them → show we understood → ask 2-3 qualifying questions → mention service call fee" /></Field>
              <Field label="Follow-up template"><Textarea name="template_followup" rows={2} defaultValue={s.templates.followup ?? ""} /></Field>
            </div>
          </Card>
          <Card>
            <CardHeader title="Follow-ups" />
            <div className="grid gap-3 p-4 sm:grid-cols-2">
              <Field label="Timing (hours after last message)" hint="Comma separated, e.g. 24, 72, 168"><Input name="delays" defaultValue={s.followup_delays_hours.join(", ")} /></Field>
              <Field label="Maximum follow-ups"><Input name="max_followups" type="number" min={0} max={10} defaultValue={s.max_followups} /></Field>
            </div>
          </Card>
          <Card>
            <CardHeader title="Approvals & autonomy" description="Approval-first is the default. Nothing reaches a customer without a human OK unless you authorise automatic sending." />
            <div className="space-y-3 p-4 text-[13px]">
              <p className="text-xs font-medium text-muted">Always require approval for:</p>
              {[["initial_reply", "First replies to new leads"], ["followup", "Follow-up messages"], ["reply", "Replies to customer messages"], ["booking", "Booking offers & confirmations"]].map(([k, l]) => (
                <label key={k} className="flex items-center gap-2"><input type="checkbox" name={`approve_${k}`} defaultChecked={s.approval_required.includes(k)} className="accent-[#ff6b3d]" /> {l}</label>
              ))}
              <p className="text-[11px] text-faint">Drafts flagged by the compliance check, leads that need a human, and suspicious messages always require approval regardless of these settings.</p>
              <div className={cn("mt-2 rounded-md border p-3", s.auto_send_enabled ? "border-warn/40 bg-warn/[0.05]" : "border-line")}>
                <label className="flex items-center gap-2 font-medium"><input type="checkbox" name="auto_send" defaultChecked={s.auto_send_enabled} className="accent-[#ff6b3d]" /> Enable automatic sending</label>
                {s.auto_send_enabled ? (
                  <p className="mt-1 text-[12px] text-warn">Authorised {s.auto_send_authorized_at ? dateTime(s.auto_send_authorized_at, b.timezone) : ""}. Untick to return to approval-first.</p>
                ) : (
                  <label className="mt-2 flex items-start gap-2 text-[12px] text-muted"><input type="checkbox" name="authorize" className="mt-0.5 accent-[#ff6b3d]" /> I authorise LeadRescue to send messages to my customers on my behalf without individual approval, for the message types not ticked above. I can turn this off at any time or use the emergency stop.</label>
                )}
              </div>
            </div>
          </Card>
          <Submit variant="primary">Save agent settings</Submit>
        </ActionForm>
      )}

      {tab === "integrations" && (
        <div className="max-w-3xl space-y-4">
          <Card>
            <CardHeader title="Lead capture" />
            <div className="space-y-3 p-4 text-[13px]">
              <Field label="Your public inquiry form" hint="Link to it from your website, Google Business Profile or ads.">
                <CopyField label="form link" value={`${origin}/f/${b.slug}`} />
              </Field>
              <Field label="Website form API" hint={<>POST JSON <code className="text-muted">{"{ name, email, phone, message }"}</code> to this URL from your existing website form.</>}>
                <CopyField label="API URL" value={`${origin}/api/public/inquiry/${b.slug}`} />
              </Field>
              <Field label="Embed on your website" hint="Paste this where you want the form to appear (WordPress, Wix, Squarespace and Webflow all accept HTML embeds).">
                <CopyField multiline label="embed code" value={`<iframe src="${origin}/f/${b.slug}?embed=1" title="Request service from ${b.name.replace(/"/g, "")}" style="width:100%;max-width:520px;height:640px;border:0;border-radius:12px" loading="lazy"></iframe>`} />
              </Field>
            </div>
          </Card>
          <Card className="divide-y divide-line">
            <CardHeader title="Services" description="Configured by your administrator with environment variables. See SETUP.md." />
            <Status ok={Boolean(process.env.ANTHROPIC_API_KEY)} label="AI (Anthropic Claude)" detail={process.env.ANTHROPIC_API_KEY ? <>Using model <code>{s.model || process.env.ANTHROPIC_MODEL || DEFAULT_MODEL}</code>.{b.is_demo && process.env.DEMO_USE_REAL_AI !== "true" ? " Demo workspaces use the simulator." : ""}</> : "Running the simulated AI. Set ANTHROPIC_API_KEY to use Claude."} />
            <Status ok={process.env.EMAIL_MODE === "live" && Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM)} label="Outbound email (Resend)" detail={process.env.EMAIL_MODE === "live" ? `Sending from ${process.env.EMAIL_FROM}.${process.env.EMAIL_ALLOWLIST ? ` Restricted to: ${process.env.EMAIL_ALLOWLIST}.` : ""}` : "Emails are recorded as “simulated” and never sent. Set EMAIL_MODE=live, RESEND_API_KEY and EMAIL_FROM to send."} />
            <Status ok={Boolean(process.env.INBOUND_EMAIL_DOMAIN && process.env.INBOUND_EMAIL_SECRET)} label="Inbound replies" detail={process.env.INBOUND_EMAIL_DOMAIN ? <>Customer replies go to <code>reply+…@{process.env.INBOUND_EMAIL_DOMAIN}</code> and are posted to <code>/api/inbound/email</code>.</> : "Set INBOUND_EMAIL_DOMAIN and INBOUND_EMAIL_SECRET and point your inbound email provider's webhook at /api/inbound/email."} />
            <Status ok={supabaseAuthEnabled()} label="Database & auth (Supabase)" detail={supabaseAuthEnabled() ? "Using Supabase Postgres and Supabase Auth." : "Using the built-in local database and local accounts (development mode)."} />
            <Status ok={Boolean(process.env.STRIPE_SECRET_KEY)} label="Billing (Stripe)" detail={process.env.STRIPE_SECRET_KEY ? (process.env.STRIPE_SECRET_KEY.startsWith("sk_test") ? "Test mode." : "Live mode.") : "Set STRIPE_SECRET_KEY and price IDs to enable checkout."} />
            <Status ok={false} label="SMS (coming later)" detail="The messaging layer is channel-agnostic; SMS via Twilio can plug into the same approval and sending pipeline." />
          </Card>
        </div>
      )}

      {tab === "team" && (
        <Card className="max-w-3xl">
          <CardHeader title="Team members" description="Everyone here shares this workspace's leads. Multi-user invitations are part of the Business plan roadmap." />
          <ul className="divide-y divide-line">
            {team.map((m) => (
              <li key={m.user_id} className="flex items-center gap-2 px-4 py-3 text-[13px]">
                <span>{m.user_id === user.id ? `${user.email} (you)` : m.user_id}</span>
                <Badge className="ml-auto capitalize">{m.role}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
