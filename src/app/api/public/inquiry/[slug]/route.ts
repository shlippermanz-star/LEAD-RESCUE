import { NextResponse } from "next/server";
import { submitPublicInquiry } from "@/lib/inquiry";
import { requestIp } from "@/lib/security";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const type = req.headers.get("content-type") ?? "";
  if (Number(req.headers.get("content-length") ?? 0) > 20_000) return NextResponse.json({ error: "Payload too large" }, { status: 413, headers: CORS });
  const body = type.includes("application/json") ? await req.json().catch(() => null) : await req.formData().then((f) => Object.fromEntries(f)).catch(() => null);
  const r = await submitPublicInquiry(slug, body ?? {}, requestIp(req), "website");
  return r.ok ? NextResponse.json({ ok: true }, { headers: CORS }) : NextResponse.json({ error: r.error }, { status: r.status, headers: CORS });
}
