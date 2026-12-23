import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  exchangeCode,
  GITHUB_STATE_COOKIE,
  GITHUB_STATE_PATH,
  GithubError,
  safeReturnPath,
  signInWithGithub,
  verifyState,
} from "@/lib/backend";
import { createSession, currentUser, setSessionCookie } from "@/lib/auth";
import { profilesChanged } from "@/lib/board-cache";

/**
 * GET /api/auth/github/callback — GitHub sends the user back here.
 *
 * Every failure redirects to /login with a readable message rather than
 * rendering JSON at the user: this URL is reached by a browser, not a client.
 */

export const dynamic = "force-dynamic";

function fail(request: Request, message: string) {
  const url = new URL("/login", new URL(request.url).origin);
  url.searchParams.set("error", message);
  return NextResponse.redirect(url);
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;

  // The user pressed Cancel on GitHub's consent screen.
  const denied = params.get("error");
  if (denied) {
    return fail(request, denied === "access_denied" ? "GitHub sign-in was cancelled" : denied);
  }

  const code = params.get("code");
  if (!code) return fail(request, "GitHub did not send an authorization code");

  // Proves the flow started here, and carries whether this is a link or a
  // sign-in. An unsigned or stale state is refused.
  const raw = params.get("state");
  const jar = await cookies();
  const started = jar.get(GITHUB_STATE_COOKIE)?.value;
  jar.delete({ name: GITHUB_STATE_COOKIE, path: GITHUB_STATE_PATH });

  // The signature says this server made the state; the cookie says this
  // browser is the one it was made for.
  const state = raw && raw === started ? verifyState(raw) : null;
  if (!state) return fail(request, "that sign-in link expired — please try again");

  // Connecting GitHub to an account needs that account still signed in here.
  if (state.link && (await currentUser())?.id !== state.link) {
    return fail(request, "sign in again to connect GitHub");
  }

  let result;
  try {
    const githubUser = await exchangeCode(code);
    result = await signInWithGithub(githubUser, state.link);
  } catch (error) {
    if (error instanceof GithubError) return fail(request, error.message);
    throw error;
  }

  if (!result.ok) return fail(request, result.error);
  // A new account joins the board straight away, at the bottom.
  if (result.created) profilesChanged();

  // Linking happens in an existing session; only a fresh sign-in needs a cookie.
  if (!state.link) {
    const session = await createSession(result.profile.$id);
    await setSessionCookie(session.id, session.expiresAt);
  }

  // `next` was checked before it was signed into the state; checked again here
  // so this redirect does not depend on every caller of createState having done so.
  const origin = new URL(request.url).origin;
  // A new account gets the welcome flow first, carrying where it was headed,
  // like an email sign-up does.
  const next = safeReturnPath(state.next);
  const destination = state.link
    ? "/account/settings?github=connected"
    : result.created
      ? next
        ? `/welcome?next=${encodeURIComponent(next)}`
        : "/welcome"
      : (next ?? "/account");

  return NextResponse.redirect(new URL(destination, origin));
}
