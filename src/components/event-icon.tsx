import { AlertTriangle, Bot, CalendarCheck, CalendarClock, CheckCircle2, Clock3, Inbox, Mail, MailCheck, MessageSquareReply, OctagonX, PauseCircle, PlayCircle, ShieldAlert, Sparkles, UserPlus, XCircle, Zap } from "lucide-react";
import { cn } from "./ui";

const MAP: [RegExp, React.ComponentType<{ className?: string }>][] = [
  [/^lead\.detected/, UserPlus],
  [/analyzed$/, Sparkles],
  [/^message\.generated/, Bot],
  [/awaiting_approval/, Inbox],
  [/^message\.(sent|simulated)/, MailCheck],
  [/^message\.approved/, CheckCircle2],
  [/^message\.(blocked|rejected)/, XCircle],
  [/^followup\.scheduled/, Clock3],
  [/^followup/, Mail],
  [/^customer\.replied/, MessageSquareReply],
  [/qualified|won/, CheckCircle2],
  [/^appointment\.requested|booking\.offered/, CalendarClock],
  [/^appointment/, CalendarCheck],
  [/^human\.required/, AlertTriangle],
  [/^security|guardrail/, ShieldAlert],
  [/^agent\.stop/, OctagonX],
  [/^agent\.pause/, PauseCircle],
  [/^agent\.(resume|unstop)/, PlayCircle],
  [/job\.failed/, XCircle],
];

const TONE = {
  info: "text-muted bg-white/5",
  success: "text-ok bg-ok/10",
  warning: "text-warn bg-warn/10",
  error: "text-bad bg-bad/10",
  action_required: "text-accent bg-accent/10",
};

export function EventIcon({ type, status }: { type: string; status: keyof typeof TONE }) {
  const Icon = MAP.find(([re]) => re.test(type))?.[1] ?? Zap;
  return (
    <span className={cn("mt-px inline-flex size-6 shrink-0 items-center justify-center rounded-md", TONE[status] ?? TONE.info)}>
      <Icon className="size-3.5" />
    </span>
  );
}
