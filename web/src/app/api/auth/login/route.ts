import { NextResponse } from "next/server";
import { createSession, setSessionCookie, verifyLogin } from "@/lib/auth";
import { allow, callerAddress, clearAttempts } from "@/lib/throttle";

/** POST /api/auth/login — start a browser session. */

export const dynamic = "force-dynamic";

const ATTEMPTS = 10;
const WINDOW_MS = 15 * 60_000;

export async function POST(request: Request) {
  let body: { handle?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "expected a JSON body" }, { status: 400 });
  }

  const handle = String(body.handle ?? "").trim();
  const password = String(body.password ?? "");

  // Per address and handle together, so guessing at someone's account cannot
  // lock its owner out from their own connection.
  const key = `login:${callerAddress(request)}:${handle.toLowerCase()}`;
  if (!allow(key, ATTEMPTS, WINDOW_MS)) {
    return NextResponse.json(
      { error: "too many attempts. Try again in 15 minutes" },
      { status: 429, headers: { "retry-after": String(WINDOW_MS / 1000) } },
    );
  }

  // The password check lives in the backend so the hash never leaves it, and
  // a missing handle still costs the same work — this cannot be used to
  // enumerate handles.
  const user = handle ? await verifyLogin(handle, password) : undefined;

  if (!user) {
    return NextResponse.json({ error: "wrong handle or password" }, { status: 401 });
  }

  clearAttempts(key);
  const session = await createSession(user.id);
  await setSessionCookie(session.id, session.expiresAt);

  return NextResponse.json({ handle: user.handle });
}
