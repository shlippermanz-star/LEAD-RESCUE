import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { asService } from "@/lib/db/client";
import { AuthShell } from "@/components/auth-shell";
import { ActionForm, Submit } from "@/components/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { onboardingAction } from "../auth-actions";

export const metadata = { title: "Set up your business" };
export const dynamic = "force-dynamic";

const DAYS = [["mon", "Mon"], ["tue", "Tue"], ["wed", "Wed"], ["thu", "Thu"], ["fri", "Fri"], ["sat", "Sat"], ["sun", "Sun"]] as const;

export default async function Onboarding() {
  const user = await requireUser();
  const has = await asService((db) => db.query(`select 1 from memberships where user_id = $1`, [user.id]));
  if (has.length) redirect("/app");
  if (user.demo) redirect("/auth/demo-expired");
  return (
    <AuthShell title="Tell us about your business" subtitle="The agent only ever says what you put here, so be accurate. You can change everything later.">
      <ActionForm action={onboardingAction} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Business name" className="col-span-2"><Input name="name" required placeholder="Northside Plumbing" /></Field>
          <Field label="Industry">
            <Select name="industry" defaultValue="plumbing">
              <option value="plumbing">Plumbing</option><option value="hvac">HVAC</option><option value="roofing">Roofing</option>
              <option value="landscaping">Landscaping</option><option value="cleaning">Cleaning</option><option value="electrical">Electrical</option><option value="other">Other home service</option>
            </Select>
          </Field>
          <Field label="Time zone"><Input name="timezone" defaultValue="America/Toronto" /></Field>
        </div>
        <Field label="Short description"><Textarea name="description" rows={2} placeholder="Family-owned, licensed and insured, serving North Toronto since 2009." /></Field>
        <Field label="Services (one per line)"><Textarea name="services" rows={4} required placeholder={"Drain cleaning\nWater heater installation\nLeak repair"} /></Field>
        <Field label="Service areas" hint="Comma separated."><Input name="service_areas" placeholder="North York, Leaside, Thornhill" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Phone"><Input name="phone" placeholder="(416) 555-0100" /></Field>
          <Field label="Contact email"><Input name="email" type="email" placeholder={user.email} /></Field>
        </div>
        <Field label="Published pricing (optional)" hint="Only what you're happy for the agent to quote, e.g. 'Service call is $89'. Leave blank and the agent will never mention prices.">
          <Textarea name="pricing_notes" rows={2} />
        </Field>
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted">Business hours</p>
          <div className="flex flex-wrap gap-1.5">
            {DAYS.map(([k, l]) => (
              <label key={k} className="flex cursor-pointer items-center gap-1 rounded border border-line px-2 py-1 text-xs has-[:checked]:border-accent/50 has-[:checked]:bg-accent/10">
                <input type="checkbox" name={`day_${k}`} defaultChecked={k !== "sun" && k !== "sat"} className="accent-[#d9a86c]" /> {l}
              </label>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <Input name="open" type="time" defaultValue="08:00" aria-label="Opens" />
            <Input name="close" type="time" defaultValue="17:00" aria-label="Closes" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Appointment length (min)"><Input name="slotMinutes" type="number" defaultValue={60} min={15} max={480} /></Field>
          <Field label="Average job value ($)" hint="Used for estimated revenue."><Input name="avg_job_value" type="number" defaultValue={450} min={0} /></Field>
        </div>
        <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" name="emergencyService" className="accent-[#d9a86c]" /> We offer emergency service</label>
        <Submit variant="primary" className="w-full" pendingText="Setting up…">Create my workspace</Submit>
      </ActionForm>
    </AuthShell>
  );
}
