import type { Metadata } from "next";
import Link from "next/link";
import { WrappedLoader } from "@/components/WrappedLoader";
import { currentUser } from "@/lib/auth";
import { PixelYear } from "@/components/wrapped/pixels";
import { PROVIDERS, WRAPPED_YEAR } from "@/lib/wrapped";
import "./wrapped.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `${WRAPPED_YEAR}, wrapped — tokn`,
  description: `Your ${WRAPPED_YEAR} in AI coding: the tokens, the models you switched between, the days you showed up.`,
};

/**
 * toknhq.com/2026: the signed-in person's year. Signed out, one screen that
 * says what this is and where to sign in; there is nobody's year to show.
 */
/** The signed-out "2026" is painted in the four big labs' colours. */
const SAMPLE_MIX = ["anthropic", "openai", "google", "xai"].map((id, index) => ({
  color: PROVIDERS[id]!.color,
  share: [0.42, 0.3, 0.18, 0.1][index]!,
}));

export default async function WrappedPage() {
  const me = await currentUser();
  if (me) return <WrappedLoader user={me} own />;

  return (
    <div className="wr wr-out">
      <div className="wr-out-body">
        <PixelYear year={WRAPPED_YEAR} mix={SAMPLE_MIX} seed="signed-out" />
        <p className="wr-eyebrow" style={{ color: PROVIDERS.anthropic!.color }}>
          tokn · {WRAPPED_YEAR} wrapped
        </p>
        <h1 className="wr-title">Your year of AI coding, counted in tokens.</h1>
        <p className="wr-sub">
          Tokens, spend by provider, the models you switched between, and the days you showed up, one screen at a
          time.
        </p>
        <div className="share-actions">
          <Link className="btn btn-main" href={`/login?next=/${WRAPPED_YEAR}`}>
            Sign in to see yours
          </Link>
          <Link className="btn" href="/">
            The board
          </Link>
        </div>
        <p className="wr-out-note">
          No account yet? <Link href="/link">Connect the CLI</Link> and your year fills in from the session logs
          already on your machine.
        </p>
      </div>
    </div>
  );
}
