import { NextResponse } from "next/server";
import { currentBusinessId, getCurrentUser } from "@/lib/auth";
import { asUser } from "@/lib/db/client";

export const dynamic = "force-dynamic";

/** Command-palette search. Runs as the signed-in user, so RLS limits results to their business. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 80);
  const businessId = await currentBusinessId(user.id);
  if (!q || !businessId) return NextResponse.json({ leads: [] });
  const like = `%${q.replace(/[%_]/g, "\\$&")}%`;
  const leads = await asUser(user.id, (db) =>
    db.query<{ id: string; name: string; status: string; service_requested: string; email: string }>(
      `select id, name, status, service_requested, email from leads where business_id = $2 and (name ilike $1 or email ilike $1 or phone ilike $1 or inquiry ilike $1) order by created_at desc limit 8`,
      [like, businessId],
    ),
  );
  return NextResponse.json({ leads });
}
