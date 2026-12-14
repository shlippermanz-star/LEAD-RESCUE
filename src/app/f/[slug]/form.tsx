"use client";

import { useActionState } from "react";
import { CheckCircle2 } from "lucide-react";
import { submitInquiryAction } from "./actions";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { FormMessage, Submit } from "@/components/action-form";

export function PublicInquiryForm({ slug, services }: { slug: string; services: string[] }) {
  const [state, action] = useActionState(submitInquiryAction, undefined);
  if (state?.ok)
    return (
      <div className="mt-6 flex flex-col items-center py-6 text-center animate-rise">
        <CheckCircle2 className="size-8 text-ok" />
        <p className="mt-3 text-[15px] font-medium">Thanks! We&apos;ve got your request.</p>
        <p className="mt-1 text-[13px] text-muted">You&apos;ll hear back from us by email shortly.</p>
      </div>
    );
  return (
    <form action={action} className="mt-5 space-y-3">
      <input type="hidden" name="slug" value={slug} />
      <div className="hidden" aria-hidden><label>Leave empty<input name="website_url" tabIndex={-1} autoComplete="off" /></label></div>
      <Field label="Your name"><Input name="name" required autoComplete="name" /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Email"><Input name="email" type="email" required autoComplete="email" /></Field>
        <Field label="Phone (optional)"><Input name="phone" type="tel" autoComplete="tel" /></Field>
      </div>
      {services.length > 0 && (
        <Field label="Service">
          <Select name="service" defaultValue="">
            <option value="">Not sure / other</option>
            {services.map((s) => <option key={s}>{s}</option>)}
          </Select>
        </Field>
      )}
      <Field label="How can we help?"><Textarea name="message" rows={4} required placeholder="Describe the problem, your address or neighbourhood, and when works for you." /></Field>
      <Submit variant="primary" className="w-full" pendingText="Sending…">Send request</Submit>
      <FormMessage state={state} />
      <p className="text-[11px] leading-snug text-faint">By submitting you agree to be contacted by email about this request. Reply STOP at any time to opt out.</p>
    </form>
  );
}
