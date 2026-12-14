import { redirect } from "next/navigation";
import { FastForward, FlaskConical, MessageSquare, Sparkles } from "lucide-react";
import { requireWorkspace } from "@/lib/auth";
import { Card, CardHeader, Field, Input, PageHeader, Textarea } from "@/components/ui";
import { ActionForm, Submit } from "@/components/action-form";
import { demoFastForwardAction, demoInquiryAction, runAgentNowAction } from "../actions";
import { DEMO_SCENARIOS } from "@/lib/demo/seed";

export const metadata = { title: "Live agent demo" };

export default async function DemoPage() {
  const { business } = await requireWorkspace();
  if (!business.is_demo) redirect("/app");
  const aiLive = Boolean(process.env.ANTHROPIC_API_KEY) && process.env.DEMO_USE_REAL_AI === "true";
  return (
    <>
      <PageHeader
        title="Live agent demo"
        description="Send a pretend customer inquiry and watch the agent analyse it, draft a reply, follow up and book, step by step. Nothing leaves this sandbox."
      />
      <div className="mb-4 rounded-lg border border-violet/25 bg-violet/[0.05] px-4 py-3 text-[12px] leading-relaxed text-violet">
        <FlaskConical className="mr-1.5 inline size-3.5" />
        {aiLive ? "This demo uses the real Claude model to analyse and write, but emails are never sent." : "This demo runs the built-in simulated AI (rule-based, deterministic). Connect an Anthropic API key and set DEMO_USE_REAL_AI=true to use Claude. Emails are never sent."}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={<span className="flex items-center gap-1.5"><Sparkles className="size-3.5 text-accent" /> 1. A customer sends an inquiry</span>} description="Pick a realistic scenario" />
          <div className="grid gap-2 p-4">
            {DEMO_SCENARIOS.map((s) => (
              <ActionForm key={s.id} action={demoInquiryAction} showMessage={false}>
                <input type="hidden" name="scenario" value={s.id} />
                <button className="group w-full rounded-md border border-line bg-bg p-3 text-left transition-colors hover:border-accent/40">
                  <div className="flex items-center gap-2 text-[13px] font-medium">{s.label} <span className="ml-auto text-[11px] text-faint group-hover:text-accent">Send →</span></div>
                  <p className="mt-1 line-clamp-2 text-[12px] text-muted">“{s.inquiry}”</p>
                </button>
              </ActionForm>
            ))}
          </div>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader title={<span className="flex items-center gap-1.5"><MessageSquare className="size-3.5" /> …or write your own</span>} description="Try to trick it: ask for a discount or for other customers' details." />
            <ActionForm action={demoInquiryAction} className="space-y-2 p-4">
              <Field label="Customer name"><Input name="name" placeholder="Alex Morgan" /></Field>
              <Field label="Inquiry"><Textarea name="inquiry" rows={4} required placeholder="Hi, my water heater is leaking in the basement…" /></Field>
              <Submit variant="primary" pendingText="Agent is working…">Send inquiry</Submit>
            </ActionForm>
          </Card>
          <Card>
            <CardHeader title="2. Then on the lead page" />
            <ol className="list-decimal space-y-1.5 py-3 pl-9 pr-4 text-[13px] text-muted">
              <li>Review the AI summary, priority and drafted reply.</li>
              <li>Approve, edit or discard the draft (approval-first is the default).</li>
              <li>Use <b className="text-fg/80">Simulate a customer reply</b> to answer as the customer, ask to book, pick a time, or opt out.</li>
              <li>Confirm the held appointment to complete the booking.</li>
            </ol>
          </Card>
          <Card>
            <CardHeader title={<span className="flex items-center gap-1.5"><FastForward className="size-3.5" /> 3. Skip ahead in time</span>} description="Follow-ups normally wait hours or days. Run them now." />
            <div className="flex flex-wrap gap-2 p-4">
              <ActionForm action={demoFastForwardAction}><Submit pendingText="Fast-forwarding…">Run due follow-ups now</Submit></ActionForm>
              <ActionForm action={runAgentNowAction}><Submit variant="ghost" pendingText="Running…">Run agent tasks</Submit></ActionForm>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
