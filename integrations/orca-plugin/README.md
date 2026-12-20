# tokn for Orca

Your tokn usage inside [Orca](https://github.com/stablyai/orca): a right-sidebar panel with what
your AI coding has cost, and this month's spend in the status bar.

The panel shows what your profile on toknhq.com shows, from the same numbers:

- all-time spend, tokens, requests and active days, and the date your history starts
- the last 7 and 30 days against the period before, this month so far and the month's pace
- daily spend for the last 30 days, with today marked
- spend by model (the top five, the rest folded into one line) and by tool
- tokens by kind (input, output, cache write, cache read) and how often the cache is reused
- your streak, your longest streak, and your rank on the board

All figures are tokn's: the server computes them and the plugin only lays them out. Like tokn
itself, they are estimates at published API rates, not a bill.

## Install

From a checkout of this repository:

```sh
orca plugin install ./integrations/orca-plugin
```

Orca lists the access the plugin asks for and prints a command with `--approve <fingerprint>`.
Run that command to install it:

- its own worker process (it talks to tokn over HTTPS)
- `secrets:own`: the tokn token, in Orca's encrypted plugin secrets
- `storage:own`: the last figures it read, so the panel opens at once and works offline
- `settings:own`: the three settings below

To remove it: `orca plugin uninstall local.tokn`. Sign out in the panel first if you want the
token revoked on tokn as well; otherwise revoke it under connected machines on
toknhq.com/account, where it shows with version `tokn-orca/0.1.0`.

## Connect

1. Open the **tokn** panel in Orca's right sidebar (the bracket icon).
2. Press **get a link code**, which opens toknhq.com/link, and copy the code.
3. Paste it into the panel and press **connect**.

This is the same link-code flow `tokn link` uses, and the code buys the same kind of device token
the CLI stores. The worker keeps it in Orca's encrypted secrets, one per tokn host, never shows it
to the panel, and never sends it anywhere but that host. The plugin only reads with it: your own
profile, and nothing is ever uploaded.
**sign out** revokes the token on tokn and forgets it here. If you revoke it on the account page
instead, the panel notices on its next read and asks you to connect again.

No account yet? Install the CLI on a machine you code on (`npm install -g toknhq`, then `tokn`).
It reads the logs your AI tools already write and publishes daily totals.

## Settings

Under Settings → Plugins → tokn:

| Setting | Default | |
|---|---|---|
| tokn host | `https://toknhq.com` | Change it only for a local or self-hosted tokn. Plain `http` is accepted for `localhost` only. |
| Status bar figure | This month | Or last 7 days, all time, or hidden. |
| Refresh every (minutes) | 15 | 5 to 240. Clicking the status bar item refreshes now. |

## How it works

```
panel (src/panel)  --plugin.request-->  worker (src/worker.ts)  --HTTPS-->  tokn
   render(state)   <--tokn.state post--   token in secrets,                 POST /api/cli/link
                                          last figures in storage           GET  /api/cli/profile
                                                                            POST /api/oauth/revoke
```

- `src/tokn-api.ts` calls the three existing routes the CLI and the apps already use, and maps
  failures to the same messages as `cli/src/core/api.ts`.
- `src/summary.ts` cuts the profile (`ProfileData` from `cli/src/tui/types.ts`, the CLI's copy of
  the wire contract) down to what the panel draws.
- `src/panel/view.ts` is the panel's markup as a pure function, so every state is tested in Node;
  `src/panel/main.ts` wires it to the page.
- `src/vendor/` holds byte-for-byte copies of the site's `web/src/lib/format.ts` and
  `web/src/lib/pricing.ts`, so money, token counts and model names read exactly as on
  toknhq.com. Orca loads a plugin from its own folder, so it cannot import them from `web/`.
  `src/vendor/vendor.test.ts` fails when the copies drift; `node scripts/sync-vendor.mjs`
  refreshes them.

The panel is an HTML panel rather than an Orca components panel because tokn's look is its type
and its one accent colour, which components panels can't set. It takes its surface, text and
borders from Orca's theme variables, so it follows Orca's light and dark themes, and adds tokn's
monospace type, lime accent and mark. It asks for Geist Mono, tokn's typeface, and falls back to
the system monospace font, since the font files are not shipped.

## Develop

```sh
npm ci --prefix ../../cli                  # once: TypeScript and Node's types for the typecheck
../../cli/node_modules/.bin/tsc -p .        # typecheck
orca plugin validate .
orca plugin test .                          # src/**/*.test.ts, in Node
orca plugin check .
orca plugin dev load .                      # load this folder into Orca (asks for approval)
orca plugin dev request . tokn.state        # ask the worker what the panel would show
orca plugin shot local.tokn --panel usage   # a PNG of the panel as Orca draws it
orca plugin dev unload .
```

To run against a local tokn, set the tokn host to `http://localhost:3000` (or wherever `npm run
dev` in `web/` listens) and connect with a code from that site's `/link` page.
