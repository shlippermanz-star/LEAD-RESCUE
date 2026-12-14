import { requireWorkspace } from "@/lib/auth";
import { ActionForm, Submit } from "@/components/action-form";
import { Card, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { createLeadAction } from "../../actions";
import { SOURCE_LABEL } from "@/lib/format";

export const metadata = { title: "Add lead" };

export default async function NewLead() {
  const { business } = await requireWorkspace();
  return (
    <div className="max-w-2xl">
      <PageHeader title="Add a lead" description="Log a phone call or walk-in. The agent will analyse it and draft a response for your approval." />
      <Card className="p-5">
        <ActionForm action={createLeadAction} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Customer name"><Input name="name" required /></Field>
            <Field label="Email"><Input name="email" type="email" required /></Field>
            <Field label="Phone"><Input name="phone" /></Field>
            <Field label="Source">
              <Select name="source" defaultValue="manual">
                {Object.entries(SOURCE_LABEL).filter(([k]) => k !== "demo").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Service (optional)" hint="Leave blank and the agent will work it out.">
            <Select name="service" defaultValue="">
              <option value="">Let the agent decide</option>
              {business.services.map((s) => <option key={s.name}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label="Inquiry details"><Textarea name="inquiry" rows={5} required placeholder="What did the customer ask for?" /></Field>
          <Submit variant="primary" pendingText="Agent is analysing…">Add lead & run agent</Submit>
        </ActionForm>
      </Card>
    </div>
  );
}
