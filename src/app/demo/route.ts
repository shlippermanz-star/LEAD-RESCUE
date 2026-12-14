// GET /demo is not allowed to create sessions (prefetchers/crawlers would trigger it).
import { NextResponse } from "next/server";
export function GET(req: Request) {
  return NextResponse.redirect(new URL("/#demo", req.url));
}
