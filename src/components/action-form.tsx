"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import { Button, cn } from "./ui";
import type { ActionState } from "@/app/app/actions";

type Action = (s: ActionState, f: FormData) => Promise<ActionState>;

/** A form wired to a server action with inline success/error feedback. */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess,
  showMessage = true,
}: {
  action: Action;
  children: React.ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  showMessage?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form ref={ref} action={formAction} className={className}>
      {children}
      {showMessage && <FormMessage state={state} />}
    </form>
  );
}

export function FormMessage({ state }: { state: ActionState }) {
  if (!state || (!state.error && !state.message)) return null;
  return (
    <p className={cn("mt-2 flex items-start gap-1.5 text-xs animate-fade-in", state.error ? "text-bad" : "text-ok")} role="status">
      {state.error ? <AlertCircle className="mt-px size-3.5 shrink-0" /> : <CheckCircle2 className="mt-px size-3.5 shrink-0" />}
      {state.error ?? state.message}
    </p>
  );
}

export function Submit({ children, pendingText, ...p }: React.ComponentProps<typeof Button> & { pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || p.disabled} {...p}>
      {pending && <Loader2 className="size-3.5 animate-spin" />}
      {pending ? pendingText ?? children : children}
    </Button>
  );
}
