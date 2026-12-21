# tokn for Orca

Your [tokn](https://toknhq.com) usage inside [Orca](https://orca.dev): a right-sidebar panel with
what your AI coding has cost, and this month's spend in the status bar.

![The tokn panel in Orca's sidebar, with a made-up account](cover.png)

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

In Orca, open Settings → Plugins, find **tokn** and press Install. Or open
[its page on orca.dev](https://orca.dev/plugins/toknlabs/tokn-orca), or run:

```sh
orca plugin install toknlabs/tokn-orca
```

Orca shows the access the plugin asks for before anything is installed:

- its own worker process, which talks to tokn over HTTPS
- `secrets:own`: the tokn token, in Orca's encrypted plugin secrets
- `storage:own`: the last figures it read, so the panel opens at once and works offline
- `settings:own`: the three settings below

To remove it, sign out in the panel (that revokes the token on tokn), then uninstall it under
Settings → Plugins, or run `orca plugin uninstall toknlabs.tokn`. You can also revoke the token
under connected machines on toknhq.com/account, where it shows with version `tokn-orca/<version>`.

## Connect

1. Open the **tokn** panel in Orca's right sidebar (the bracket icon).
2. Press **get a link code**, which opens toknhq.com/link, and copy the code.
3. Paste it into the panel and press **connect**.

This is the same link-code flow `tokn link` uses, and the code buys the same kind of device token
the CLI stores. The worker keeps it in Orca's encrypted secrets, one per tokn host, never shows it
to the panel, and never sends it anywhere but that host. The plugin only reads with it: your own
profile, and nothing is ever uploaded. **sign out** revokes the token on tokn and forgets it here.
If you revoke it on the account page instead, the panel notices on its next read and asks you to
connect again.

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

- `src/tokn-api.ts` calls the three existing routes the tokn CLI and apps already use, and maps
  failures to the same messages as the CLI.
- `src/summary.ts` cuts the profile down to what the panel draws.
- `src/panel/view.ts` is the panel's markup as a pure function, so every state is tested in Node;
  `src/panel/main.ts` wires it to the page.
- `src/vendor/` holds byte-for-byte copies from the tokn repository: the site's display helpers
  (`web/src/lib/format.ts`, `pricing.ts`), so money, token counts and model names read exactly as
  on toknhq.com, and the CLI's copy of the wire types (`cli/src/tui/types.ts`). Orca loads a
  plugin from its own folder, so they can't be imported from tokn at run time.
  `src/vendor/vendor.test.ts` fails when they drift; `node scripts/sync-vendor.mjs` refreshes them.

The panel is an HTML panel rather than an Orca components panel, because tokn's look is its type
and its one accent colour, which components panels can't set. It takes its surface, text and
borders from Orca's theme variables, so it follows Orca's light and dark themes, and adds tokn's
monospace type, lime accent and mark. It asks for Geist Mono, tokn's typeface, and falls back to
the system monospace font, since the font files are not shipped.

## Develop

The plugin is developed in the tokn repository,
[`integrations/orca-plugin`](https://github.com/toknlabs/Tokn/tree/main/integrations/orca-plugin),
and published from there to [toknlabs/tokn-orca](https://github.com/toknlabs/tokn-orca), which is
what Orca installs. Change it in tokn, not in the published repository.

```sh
orca plugin types .                         # once: writes Orca's typings to .orca/
npx -p typescript tsc -p .                  # typecheck (Node's few APIs are in src/node.d.ts)
orca plugin validate .
orca plugin test .                          # src/**/*.test.ts, in Node
orca plugin check .
orca plugin dev load .                      # load this folder into Orca (asks for approval)
orca plugin dev request . tokn.state        # ask the worker what the panel would show
orca plugin shot local.tokn --panel usage   # a PNG of the panel as Orca draws it
orca plugin dev unload .
```

Don't `npm install` inside this folder: Orca refuses to install or load a plugin folder with a
`node_modules` in it.

To run against a local tokn, set the tokn host to `http://localhost:3000` (or wherever `npm run
dev` in `web/` listens) and connect with a code from that site's `/link` page.

## Release

From the root of the tokn repository, once the change is on `main`:

```sh
# 1. Bump "version" in integrations/orca-plugin/orca-plugin.json and CLIENT_VERSION in
#    src/tokn-api.ts (a test fails until they match), commit, and run the checks above.
# 2. Mirror the folder's history to the published repository. The split is deterministic, so
#    each release fast-forwards the published main.
git subtree split --prefix=integrations/orca-plugin -b orca-plugin-release
git push https://github.com/toknlabs/tokn-orca.git orca-plugin-release:main
# 3. Tag that commit in the published repository only (tokn's own tags stay free);
#    orca.dev lists the newest vX.Y.Z tag within about an hour.
git push https://github.com/toknlabs/tokn-orca.git orca-plugin-release:refs/tags/v0.2.0
git branch -D orca-plugin-release
```

The listing's status is at https://orca.dev/plugins/toknlabs/tokn-orca. `scripts/make-cover.mts`
regenerates `cover.png` from the real panel code with made-up figures.
