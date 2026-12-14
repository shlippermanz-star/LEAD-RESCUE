"use client";

import { useActionState, useState } from "react";
import { AlertTriangle, Pencil, Sparkles } from "lucide-react";
import { approveMessageAction, rejectMessageAction } from "@/app/app/actions";
import { FormMessage, Submit } from "./action-form";
import { Button, Input, Textarea, cn } from "./ui";
import type { GuardrailFlag } from "@/lib/types";

export function ApprovalCard({
  id,
  subject,
  body,
  flags,
  aiMode,
  kind,
  isDemo,
  emergencyStop,
  compact,
}: {
  id: string;
  subject: string;
  body: string;
  flags: GuardrailFlag[];
  aiMode: string;
  kind: string;
  isDemo: boolean;
  emergencyStop: boolean;
  compact?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [approveState, approve] = useActionState(approveMessageAction, undefined);
  const [rejectState, reject] = useActionState(rejectMessageAction, undefined);
  const done = approveState?.ok || rejectState?.ok;
  if (done) return <FormMessage state={approveState?.ok ? approveState : rejectState} />;
  return (
    <div className={cn("rounded-lg border bg-surface", flags.length ? "border-warn/40" : "border-accent/30")}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2 text-[11px]">
        <Sparkles className="size-3.5 text-accent" />
        <span className="font-medium text-fg">Draft {kind === "followup" ? "follow-up" : kind === "confirmation" ? "confirmation" : "reply"} awaiting approval</span>
        <span className="text-faint">·</span>
        <span className="text-muted">{aiMode === "anthropic" ? "Written by Claude" : aiMode === "demo" ? "Demo draft" : aiMode === "simulated-fallback" ? "AI unavailable — simulated fallback" : "Simulated AI (no API key)"}</span>
      </div>
      {flags.length > 0 && (
        <div className="border-b border-warn/20 bg-warn/[0.06] px-3 py-2">
          <p className="flex items-center gap-1.5 text-[12px] font-medium text-warn"><AlertTriangle className="size-3.5" /> Held by the compliance check. Review before sending:</p>
          <ul className="mt-1 space-y-0.5 pl-5 text-[12px] text-warn/90">
            {flags.map((f, i) => (
              <li key={i} className="list-disc">{f.message}{f.excerpt && <span className="text-warn/70"> (“{f.excerpt}”)</span>}</li>
            ))}
          </ul>
        </div>
      )}
      <form action={approve} className="p-3">
        <input type="hidden" name="messageId" value={id} />
        {editing ? (
          <div className="space-y-2">
            <Input name="subject" defaultValue={subject} aria-label="Subject" />
            <Textarea name="body" defaultValue={body} rows={compact ? 8 : 12} aria-label="Message" />
          </div>
        ) : (
          <>
            <p className="mb-2 text-[12px] text-muted">Subject: <span className="text-fg/90">{subject}</span></p>
            <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-fg/90">{body}</p>
            <p className="mt-3 border-t border-line pt-2 text-[11px] text-faint">When sent, LeadRescue adds a footer with your business name, contact details, mailing address and an unsubscribe link (required by Canada&apos;s anti-spam law).</p>
          </>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Submit variant="primary" size="sm" disabled={emergencyStop} pendingText="Sending…">
            {editing ? "Save & approve" : "Approve & send"}
          </Submit>
          {!editing && (
            <Button type="button" size="sm" onClick={() => setEditing(true)}>
              <Pencil className="size-3" /> Edit
            </Button>
          )}
          <Button type="submit" formAction={reject} size="sm" variant="ghost">Discard</Button>
          <span className="ml-auto text-[11px] text-faint">{emergencyStop ? "Emergency stop active — sending disabled" : isDemo ? "Demo: approving records the email, nothing is sent" : ""}</span>
        </div>
        <FormMessage state={approveState ?? rejectState} />
      </form>
    </div>
  );
}
