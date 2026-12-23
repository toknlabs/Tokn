import {
  cursorScreenshotAction,
  linkCursorAction,
  refreshCursorAction,
  unlinkCursorAction,
} from "@/app/account/cursor-actions";
import { ToolLogo } from "@/components/BrandLogo";
import { compact, relative } from "@/lib/format";

/**
 * Cursor on the account page: link a public Cursor profile, by its address
 * or a screenshot, and see what it brought in.
 *
 * Cursor keeps no token counts on disk, so this is the only way its usage
 * reaches tokn. The figures come from cursor.com, read by the server; see
 * backend/src/repo/cursor.ts.
 */

export interface CursorPanelLink {
  cursorHandle: string;
  verifiedBy: "github" | "profile-link";
  lastSyncAt: string | null;
  lastError: string | null;
  days: number;
  tokens: number;
}

/** What `?cursor=` says happened, from the actions in cursor-actions.ts. */
export interface CursorFlash {
  code: string;
  days?: string;
  refused?: string;
  seen?: string;
  checked?: string;
  matched?: string;
}

const PROBLEMS: Record<string, string> = {
  "bad-handle": "that isn't a Cursor profile address. It looks like cursor.com/@you",
  "not-found": "Cursor has no profile at that address",
  private: "that Cursor profile is private. Make it public on Cursor, then try again",
  unreachable: "cursor.com didn't answer. Try again in a minute",
  unreadable: "cursor.com answered, but not in a form tokn can read. That's on our side",
  "not-yours":
    "that profile doesn't link to your GitHub or your tokn profile yet. Add one of them on Cursor, then try again",
  taken: "that Cursor profile is already linked to another tokn account",
  "too-soon": "refreshed less than five minutes ago. Try again shortly",
  "not-linked": "no Cursor profile is linked",
  "no-screenshot": "choose a screenshot first",
  "screenshot-type": "screenshots have to be PNG, JPEG, WebP or GIF",
  "screenshot-size": "that screenshot is over 4 MB. Crop it to the profile and try again",
  "agent-off": "reading screenshots isn't switched on here. Paste the address instead",
  "screenshot-unreadable": "the agent couldn't read that screenshot. Paste the address instead",
  "screenshot-limit": "that's ten screenshots this hour. Paste the address instead, or try again later",
  "not-cursor": "that doesn't look like a Cursor profile, or its @handle isn't in the picture",
  failed: "something went wrong saving that on our side. Nothing changed; try again in a minute",
};

function flashText(flash: CursorFlash): { text: string; ok: boolean } | null {
  if (flash.code === "unlinked") return { text: "unlinked. Your Cursor days are off your profile", ok: true };

  if (flash.code === "linked") {
    const parts = [`imported ${flash.days ?? 0} days from Cursor`];
    if (flash.seen) {
      const checked = Number(flash.checked ?? 0);
      parts.unshift(
        checked > 0
          ? `the agent read @${flash.seen} from your screenshot, and ${flash.matched} of the ${checked} figures it could see match cursor.com`
          : `the agent read @${flash.seen} from your screenshot`,
      );
    }
    if (Number(flash.refused ?? 0) > 0) {
      parts.push(`${flash.refused} left out for going over a daily limit`);
    }
    // The site writes notices lowercase, but a sentence after a full stop
    // still starts with a capital.
    const text = parts.map((part, i) => (i === 0 ? part : part[0]!.toUpperCase() + part.slice(1))).join(". ");
    return { text, ok: true };
  }

  const problem = PROBLEMS[flash.code];
  if (!problem) return null;
  return { text: flash.seen ? `@${flash.seen}: ${problem}` : problem, ok: false };
}

export function CursorPanel({
  link,
  flash,
  handle,
  githubLogin,
  screenshots,
}: {
  link: CursorPanelLink | null;
  flash: CursorFlash | null;
  /** The account's tokn handle, for the profile link Cursor can point at. */
  handle: string;
  githubLogin: string | null;
  /** Whether the screenshot agent has an API key to run with. */
  screenshots: boolean;
}) {
  const message = flash ? flashText(flash) : null;

  return (
    <section className="account-panel" id="cursor" aria-label="Cursor">
      <div className="row spread">
        <p className="block-label" style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
          <ToolLogo tool="cursor" size={13} />
          cursor
        </p>
        <span className="micro">
          {link ? `read ${relative(link.lastSyncAt)}` : "not linked"}
        </span>
      </div>

      {message && (
        <div
          className={message.ok ? "notice ok" : "notice"}
          role={message.ok ? "status" : "alert"}
          style={{ marginTop: "0.75rem" }}
        >
          {message.text}
        </div>
      )}

      {link ? (
        <div style={{ marginTop: "0.75rem" }}>
          <p className="sub" style={{ fontSize: "0.8125rem" }}>
            <a href={`https://cursor.com/@${link.cursorHandle}`} rel="noreferrer" target="_blank">
              cursor.com/@{link.cursorHandle}
            </a>
            <span className="dot-sep"> · </span>
            {link.days} days
            <span className="dot-sep"> · </span>
            {compact(link.tokens)} tokens
          </p>

          {link.lastError && link.lastError in PROBLEMS && (
            <div className="notice" role="alert" style={{ marginTop: "0.75rem" }}>
              the last daily read failed: {PROBLEMS[link.lastError]}
            </div>
          )}

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "1rem",
              marginTop: "1rem",
              flexWrap: "wrap",
            }}
          >
            <span className="micro" style={{ maxWidth: "34rem" }}>
              read from cursor.com every day. Cursor shows tokens but not which models made them, so these count
              towards tokens and active days and are not priced
            </span>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <form action={refreshCursorAction}>
                <button type="submit" className="btn">
                  read now
                </button>
              </form>
              <form action={unlinkCursorAction}>
                <button type="submit" className="btn bare" title="Remove the link and every Cursor day it brought in">
                  unlink
                </button>
              </form>
            </div>
          </div>
        </div>
      ) : (
        <div style={{ marginTop: "0.75rem", maxWidth: "34rem" }}>
          <p className="sub" style={{ fontSize: "0.8125rem" }}>
            Cursor keeps no token counts on your disk, so the cli can&apos;t read it. Link your public Cursor
            profile instead: tokn reads the daily token totals it shows, then again every day.
          </p>

          <p className="sub" style={{ fontSize: "0.8125rem", marginTop: "0.75rem" }}>
            first, add a link on your Cursor profile to{" "}
            {githubLogin ? (
              <>
                <span className="kbd">github.com/{githubLogin}</span> or{" "}
              </>
            ) : null}
            <span className="kbd">toknhq.com/profile/{handle}</span>. That is how tokn knows the profile is yours.
          </p>

          <form action={linkCursorAction} style={{ display: "flex", gap: "0.5rem", marginTop: "1rem" }}>
            <input
              aria-label="your Cursor profile"
              name="cursor"
              className="input"
              placeholder="cursor.com/@you"
              autoComplete="off"
              spellCheck={false}
              required
            />
            <button type="submit" className="btn primary">
              link
            </button>
          </form>

          {screenshots && (
            <form action={cursorScreenshotAction} style={{ marginTop: "1rem" }}>
              <p className="micro">or upload a screenshot of your Cursor profile</p>
              <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
                <input
                  aria-label="screenshot of your Cursor profile"
                  name="screenshot"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  required
                  className="input"
                  style={{ flex: "1 1 14rem" }}
                />
                <button type="submit" className="btn">
                  read screenshot
                </button>
              </div>
              <p className="micro" style={{ marginTop: "0.5rem" }}>
                an agent (Claude) works out whose profile it is and checks the figures it can see against
                cursor.com. The numbers always come from cursor.com, and the picture isn&apos;t kept
              </p>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
