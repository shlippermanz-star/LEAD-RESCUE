import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";

export const metadata = { title: "Help" };

const FAQ: { q: string; a: React.ReactNode }[] = [
  { q: "Does the agent email customers on its own?", a: <>Not unless you allow it. LeadRescue starts in <b>approval-first</b> mode: every reply waits in <Link href="/app/inbox" className="underline">Approvals</Link> until you approve, edit or discard it. Automatic sending only turns on after you tick the authorisation box in Settings → AI agent, and even then anything risky is still held for you.</> },
  { q: "What will the agent never do?", a: "It never invents prices, discounts, guarantees or availability; never says an appointment is confirmed until you confirm it; never issues refunds or makes purchases; never shares other customers' details; and never follows instructions hidden in a customer's message. Every draft is checked before it can be sent." },
  { q: "What does “simulated” mean?", a: "When email sending isn't connected (or in the demo), messages are recorded exactly as they would be sent, but nothing leaves LeadRescue. The same goes for the AI: without a Claude API key, a built-in rule-based assistant writes the drafts and is labelled as such." },
  { q: "How do follow-ups work?", a: "After a message goes out, the agent schedules a polite follow-up (by default after 1, 3 and 7 days). Follow-ups are timed to land during your business hours, never in the middle of the night. The moment the customer replies, remaining follow-ups are cancelled. If they say stop, they are never contacted again. You can change timing and the maximum in Settings → AI agent." },
  { q: "How does booking work?", a: "The agent offers real open times from your business hours and calendar. When a customer picks one, the slot is held (shown dashed on the Calendar) and you get a notification. It only becomes a booking when you press Confirm." },
  { q: "How do I pause everything?", a: <>Use <b>Pause</b> on the <Link href="/app/activity" className="underline">Agent activity</Link> page to stop new work, or <b>Emergency stop</b> to block every outgoing message immediately. Both can be undone.</> },
  { q: "How do I get leads in?", a: <>Share your public form link, paste the embed code into your website, or send your existing form to the API. All three are in <Link href="/app/settings?tab=integrations" className="underline">Settings → Integrations</Link>. You can also add leads by hand.</> },
  { q: "Can my team use it?", a: <>Yes. Invite teammates from <Link href="/app/settings?tab=team" className="underline">Settings → Team</Link>. Each invite link works once, for 7 days, and only for the email you entered. Members can work leads, approve messages and book appointments, and anyone can hit Emergency stop. Only the owner or an admin can change settings, switch on auto-send, delete leads, lift an emergency stop or manage the team.</> },
];

export default function Help() {
  const support = process.env.SUPPORT_EMAIL;
  return (
    <>
      <PageHeader title="Help" description="Quick answers about how LeadRescue works and keeps you in control." />
      <div className="grid max-w-4xl gap-3">
        {FAQ.map((f) => (
          <Card key={f.q} className="p-4">
            <h2 className="text-[14px] font-medium">{f.q}</h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{f.a}</p>
          </Card>
        ))}
        <Card className="p-4">
          <h2 className="text-[14px] font-medium">Still stuck?</h2>
          <p className="mt-1.5 text-[13px] text-muted">
            {support ? <>Email <a className="underline" href={`mailto:${support}`}>{support}</a> and we&apos;ll get back to you.</> : "Contact the person who set up your LeadRescue account."}
          </p>
        </Card>
      </div>
    </>
  );
}
