import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { refreshCursorLinks } from "@/lib/backend";

/**
 * GET /api/cron/refresh-cursor — read every linked Cursor profile again.
 *
 * Vercel Cron calls this daily (`vercel.json`), so a Cursor day lands on
 * tokn without anyone pressing anything. One profile at a time: there are
 * few, and cursor.com is someone else's server. Same `CRON_SECRET` check as
 * the pricing refresh.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(request: Request, secret: string): boolean {
  const left = Buffer.from(request.headers.get("authorization") ?? "");
  const right = Buffer.from(`Bearer ${secret}`);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !authorized(request, secret)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    return NextResponse.json(await refreshCursorLinks());
  } catch (error) {
    const message = error instanceof Error ? error.message : "cursor refresh failed";
    console.error(message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
