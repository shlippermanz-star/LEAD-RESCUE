import { NextResponse } from "next/server";
import { asService } from "@/lib/db/client";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await asService((db) => db.query(`select 1`));
    return NextResponse.json({ ok: true, db: process.env.DATABASE_URL ? "postgres" : "local", ai: process.env.ANTHROPIC_API_KEY && process.env.AI_MODE !== "simulated" ? "anthropic" : "simulated", email: process.env.EMAIL_MODE === "live" ? "live" : "simulated" });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
