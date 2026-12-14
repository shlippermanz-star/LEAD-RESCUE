import { NextResponse } from "next/server";
import { signOut } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** A demo session whose sandbox was cleaned up: clear the cookie and explain on the homepage. */
export async function GET(req: Request) {
  await signOut();
  return NextResponse.redirect(new URL("/?demo=expired", req.url));
}
