import { NextResponse } from "next/server";
import { submitPublicInquiry } from "@/lib/inquiry";
import { readBodyLimited, requestIp } from "@/lib/security";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const type = req.headers.get("content-type") ?? "";
  const raw = await readBodyLimited(req, 20_000);
  if (raw === null) return NextResponse.json({ error: "Payload too large" }, { status: 413, headers: CORS });
  const body = await parseBody(raw, type);
  const r = await submitPublicInquiry(slug, body ?? {}, requestIp(req), "website");
  return r.ok ? NextResponse.json({ ok: true }, { headers: CORS }) : NextResponse.json({ error: r.error }, { status: r.status, headers: CORS });
}

async function parseBody(raw: string, type: string): Promise<Record<string, unknown> | null> {
  try {
    if (type.includes("application/json")) return JSON.parse(raw);
    const form = await new Response(raw, { headers: { "content-type": type || "application/x-www-form-urlencoded" } }).formData();
    return Object.fromEntries(form);
  } catch {
    return null;
  }
}
