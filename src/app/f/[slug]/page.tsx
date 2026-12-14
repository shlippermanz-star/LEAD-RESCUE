import { notFound } from "next/navigation";
import { asService } from "@/lib/db/client";
import { PublicInquiryForm } from "./form";

export const dynamic = "force-dynamic";

export default async function PublicForm({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ embed?: string }> }) {
  const { slug } = await params;
  const embed = (await searchParams).embed === "1";
  const b = await asService(async (db) => (await db.query<{ name: string; description: string; phone: string; services: { name: string }[]; is_demo: boolean }>(`select name, description, phone, services, is_demo from businesses where slug = $1`, [slug.slice(0, 60)]))[0]);
  if (!b) notFound();
  return (
    <div className={embed ? "bg-bg p-2" : "flex min-h-dvh items-center justify-center bg-bg px-4 py-12"}>
      <div className="w-full max-w-md">
        {b.is_demo && <p className="mb-3 rounded-md border border-violet/25 bg-violet/[0.06] px-3 py-2 text-center text-[12px] text-violet">Demo business: submissions create fictional demo leads and no emails are sent.</p>}
        <div className="rounded-xl border border-line bg-surface p-6">
          <h1 className="text-lg font-semibold tracking-tight">Request service from {b.name}</h1>
          {b.description && <p className="mt-1 text-[13px] text-muted">{b.description}</p>}
          <PublicInquiryForm slug={slug} services={b.services.map((s) => s.name)} />
          {b.phone && <p className="mt-4 text-center text-[12px] text-faint">Emergency? Call {b.phone}</p>}
        </div>
        <p className={embed ? "mt-2 text-center text-[10px] text-faint" : "mt-4 text-center text-[11px] text-faint"}>Powered by LeadRescue</p>
      </div>
    </div>
  );
}
