# Changelog

What changed on toknhq.com and in the `toknhq` CLI, newest first. The short
version people see on the site, under the version number in the footer, comes
from `web/src/lib/releases.ts`. Update both when you ship. The READMEs in each
package have the detail.

## 0.7.2, 23 December 2026

An audit of the backend, the site and the CLI. No migration is needed.

**Security.** The GitHub sign-in state is tied to the browser that started it
by a cookie, and connecting GitHub needs that account still signed in. The
/2026 share card was cacheable by anyone for a year; it is now private. Login
allows ten attempts per address and handle in 15 minutes, and Cursor
screenshots ten an hour per account. Both counts are per server process, so a
firewall rule is still worth having. OAuth codes can be signed with
`SUPABASE_SECRET_KEY` once `APPWRITE_API_KEY` is gone.

**Counting.** Rows for dates that don't exist are refused. A model named like a
JavaScript built-in (`constructor`) no longer escapes the cost limits. Rows the
server keeps in place of a thinner upload count towards the day's ceiling. A
Cursor page without its activity list is an error, not an empty year. The 7 and
30 day friends boards are computed from those days.

**Accounts.** Deleting one also removes its passkeys, friendships and Cursor
link, and stops with the profile still there if a step fails. One link code
cannot link two machines. Settings can connect and disconnect GitHub, though
not when it is the only way in. Adding a passkey during sign-up works.

**Site.** `web/vercel.json` now schedules the daily Cursor refresh, which only
the root `vercel.json` did. Streaks survive a local day ahead of UTC. Cursor-only
profiles show their usage. /stats takes names from the live profile list, so
going private applies there at once.

**CLI** (still 0.1.4, unpublished). Unknown flags are errors. The config is
written in one step, and a sync no longer overwrites settings changed while it
ran. `tokn link` stores the host the token belongs to. Background jobs get the
folder settings they were installed with, and a Homebrew node path that
survives upgrades; run `tokn autosync on` once to rewrite them. `tokn update`
offers a version turned down earlier and says when it can't reach npm. Archived
Codex sessions count, and opencode reasoning tokens do when its own total has
them on top. `tokn watch` ignores replayed history and resets at midnight.

**Pricing.** Cached tokens in fast mode are charged at fast mode's rate; they
were billed at the standard one, so fast-mode totals came out too low. Rows
already stored are corrected by the next sync, where that machine still has the
transcripts for the day.

**Layout.** Moving a section on the profile now passes the one shown next to
it, not one in the saved order that isn't on the page.

`npm test` at the root runs the CLI and logo tests as well as the backend's.

Known and not fixed: two machines on one account replace each other's rows for
the same day, tool and model, because the row id doesn't include the machine.

## 0.7.1, 3 December 2026

An audit of one account's 38.7B tokens, set against the transcripts on disk
and the Cursor profile behind them. Nothing was counted twice. On the 63 days
whose transcripts are still on disk, the server matched them day for day. The
Cursor import matched cursor.com to the token (181 days, 4.37B). Codex readings
summed to each session's own running total. What else turned up made totals
too low.

Old days were shrinking. Claude Code deletes a transcript once it has gone 30
days untouched, and the CLI re-uploads its whole history on every sync, so a
month on it re-sent each old day without the sessions it had lost, and the
server replaced the fuller day with the smaller one. 2026-09-29 had been
synced whole and read 18 requests two months later. Now each sync says from
which day each tool's history is still complete (`complete`), and before that
day the server keeps whichever copy has more tokens. A CLI too old to say gets
30 days for Claude Code and Claude Desktop. Days that shrank before this
release stay as they are, because their transcripts are gone. Details are in
`backend/README.md`.

Output tokens were undercounted. Claude Code writes a reply one line per
content block as it streams, every line repeats the usage, and only the last
has the final output count. The CLI kept the first. It now keeps the most
complete copy of each request. On the test machine, output went from 43M to
50M tokens, and the on-disk cost estimate from $7,074 to $7,196.

Codex sometimes sends the same `token_count` reading twice, and the repeat was
counted. A reading whose running total has not moved is now skipped (6 of 949
readings on the test machine).

The CLI changes are in 0.1.4, which is still unpublished (npm has 0.1.3), so
they reach people when it is. The server keeps the fuller days as soon as it is
deployed, whichever CLI syncs.

Why another tracker shows less: it only reads the transcripts still on disk.
On the test machine that is 22.2B, of which November alone is 15.0B. The
profile also holds the 11.6B synced before Claude Code deleted the files, and
4.4B from Cursor. Claude Code's own `/stats` adds up every repeated line
without de-duplicating, so it reads about twice the real figure.

## 0.7.0, 3 December 2026

Cursor usage, which the CLI has always had to call untrackable.

Cursor keeps no token counts on disk, but its public profile page,
`cursor.com/@handle`, shows an exact token total for every day of the past
year. The account page now has a Cursor panel: paste the profile address and
the server reads that page itself, so the numbers come from Cursor rather than
from whoever is claiming them. It reads every linked profile again each day at
06:45 UTC, and "read now" does it on demand.

Before anything is stored, the Cursor profile has to link to the GitHub
account you signed in with, or to your tokn profile, since only the owner of a
Cursor profile can add either. The check runs on every read. One Cursor
profile can feed one account.

You can link with a screenshot instead. An agent (Claude, through the
Anthropic API) reads the `@handle` and the figures it can see, the server
reads that profile from cursor.com, and the account page says how many of the
figures matched. The picture is not stored and never supplies a number. This
needs `ANTHROPIC_API_KEY`; without it the panel offers only the address.

Cursor days are stored as one row per day under tool `cursor`, with no cost
and no requests, because Cursor doesn't say which models it used or how often.
They count towards tokens, active days, streaks and the tokens board. They
stay out of anything split by model or token type (the profile's models,
`/stats` models, the cost anatomy and the what-if), so a cache hit rate or a
repricing never sees them. The daily limits apply, counted with your other
tools. The CLI can no longer upload rows under tool `cursor`, and
`audit:usage` no longer flags Cursor rows for having tokens without requests.

Deploying this needs the `cursor_links` table first:
`backend/migrations/2026-12-03-cursor-links.sql`. Details are in
`backend/README.md#cursor` and `web/README.md`; the privacy page covers what
is read and sent.

### 2026, wrapped

`toknhq.com/2026` is a year in review, one screen at a time. Signed in, it
shows your own year; `/2026/<handle>` shows anyone's, with the same visibility
as their profile, so a private account is a 404 to everyone but its owner and
their friends. Signed out, `/2026` says what the page is and links to sign-in.

It looks like a usage dashboard rather than the site theme: near-black, dark
cards, big figures, and a colour per provider (Anthropic copper, OpenAI white,
Google lavender, xAI grey). Anything counted is drawn in squares. Up to eleven
screens, each skipped when there's nothing to show:

- the year as a pixel "2026" painted in your provider mix;
- guess your token count from three figures, then the real one rolls in;
- the API-price total with spend by provider, beside every day's cost as a
  column of squares stacked by provider (hover a column for the day; switch
  between by provider and total);
- your models racing month by month, the rows trading places as the lead
  changes;
- the year in AI against your own: 26 model launches and 7 moments (Claude
  Cowork, OpenClaw and Moltbook, the SaaSpocalypse, Sora's shutdown,
  Anthropic's IPO) as dots on stems along the year, over up to ten of your
  models drawn as ridges of weekly tokens. A line joins each launch to the
  model it brought, and the row says how many days you took to pick it up. A
  playhead with a date chip plays the year, stopping on the launches you
  used, and afterwards you can hover or drag along it to see what happened and
  your figure for it: how soon you picked it up, or your tokens that week;
- four standout cards with dithered corners: most used model, best value per
  token, peak day, favourite tool, each with the next two below;
- the year's calendar, each day in the colour of the provider that did most of
  it, with a ring round the longest streak;
- busiest weekday and month; how much of it was cache reads; agent runs;
- a card to keep, with download, copy link and watch again.

A story bar runs across the top. Space, return, the arrow keys, the wheel, a
swipe or a tap moves on, and a tap on the left edge goes back. Everything
holds still for reduced motion. The numbers come from the same rows as the
profile, cut to the calendar year (`yearStats` in `web/src/lib/stats.ts`,
then `web/src/lib/wrapped.ts`). There is no hour-of-day screen, because the
CLI uploads one row per day and the hour isn't known.

The launches and moments are a hand-kept list in `web/src/lib/ai-events.ts`,
each dated from the lab's release notes or a news report and linked from the
screen. A launch is tied to usage by model id prefix, so `gpt-5.6-sol`,
`claude-opus-4-6-20260205` and Bedrock's spelling all find theirs, and
`claude-opus-5-5` doesn't count as `claude-opus-5`. The list stops at
16 December; a later launch needs adding by hand.

The card's "download" button and the link preview are the same picture,
`/2026/<handle>/opengraph-image`, in the same dark palette and provider
colours. It follows the profile's visibility too: anyone who can't see the
year gets a plain card with no figures.

## 0.6.0, 18 November 2026

Everything since 0.5.0 on 21 September. Deployed from
`profile-stats-and-integrity` at 097f2b1, which sits on top of
`owner-eaon-links-live`.

### Profiles

Owners get a "customise layout" button on their own profile and on `/account`.
It puts hide, move up, move down and width buttons on every section, and lists
the hidden ones at the bottom so they can come back. The buttons are plain form
posts, so they work before the page's JavaScript has loaded.

Most sections have a few looks now. The activity grid can be squares, months or
numbers; models and tools can be bars, a table or a ring. A look changes how
the section is drawn and never the figures in it. Settings shows each look as a
small picture. Sections can also be half or full width, and two half-width
sections in a row share a line (a lone one is drawn full width).

There are three new sections: rank (where you stand by this week's spend, this
month's spend and all-time tokens), records (biggest day, week and month, and
the longest streak) and by weekday (how your spend splits across the week). The
headline figures became a section too, so they move and hide like the rest.

The top of the profile is one header now: avatar, name, handle, rank, bio, join
date, links, and the share and edit buttons. Under it is a toolbar with
all-time totals and the time since the last sync, then links that jump to the
Overview, Activity, Usage and Details groups.

Four sections are gone because the page was crowded: spend per day, token mix,
where the money went, and the last 7 and 30 days. A saved layout that names
them still loads; they just aren't drawn or offered. `REMOVED_BLOCKS` in
`web/src/lib/prefs.ts` is where to bring one back. The sections that stayed
lead with numbers and dropped most of their explaining sentences.

A section added in a later release now shows up in an existing saved layout,
in its default place, instead of staying hidden until the owner goes looking.
Sections an owner turned off stay off. The savings panel and the subscription
verdict are only shown to the profile's owner.

### Across the site

Model and tool names have logos next to them on the board, `/stats`, profiles,
the friends board and the Eaon pages. They are monochrome SVGs from models.dev,
cleaned before use, and a model nobody has seen before gets its logo looked up
the first time it appears. `pricing/README.md#logos` explains the pipeline.

`/stats` has a models section: a ring with a legend, and a table of spend,
tokens, requests, cost per request, effective rate and developers for each
model over the last 30 days.

The same model under different spellings is grouped as one. That covers
`claude-opus-5.5` and `claude-opus-5-5`, plus the Bedrock and dated forms.
Stored rows keep their original ids. Names from other labs also read better:
`GPT 6 Astra` and `DeepSeek v4 Flash` instead of `Gpt 6.astra`.

Clicking a link shows a skeleton of the next page straight away rather than
leaving the old page up while the server works. Warm, the board went from
0.68s to 0.25s, a profile from 1.54s to 0.26s and `/stats` from 2.43s to 0.20s.
The board refreshes hourly from a snapshot, and your own pages show a sync the
moment it lands.

### Sign in with tokn

Desktop apps can sign people in with tokn and publish usage for them (OAuth 2.0
with PKCE and loopback redirects; see `backend/OAUTH.md`). The token is an
ordinary device token, so it shows on the account page and can be revoked like
a machine. Eaon Desktop and Orca are the registered apps. Someone who signs up
partway through an app's sign-in goes through the setup walkthrough first and
then back to the app, and GitHub sign-ups get the walkthrough as well.

`/account/owner` lists who has linked an app this way. Only the profile ids in
`TOKN_OWNER_IDS` can open it; everyone else gets a 404.

A redirect to `127.0.0.1` used to come back as `localhost`, because Next
normalises `request.url`. The authorize route reads the URL as sent now.

### Integrity

Each account now has daily limits: 50M output tokens, 20B tokens and $5,000,
plus 1M output tokens per request. A day over any of them is refused for every
row in that upload for that day, and the rest of the upload still counts. The
heaviest real day on record is 1.6B tokens, 7.0M output and $645, well under
all three. The limits went in after the board accepted a forged $10,000 day
with 501M output tokens.

`npm run audit:usage` in `backend/` lists stored rows that break the limits,
and deletes them with `-- --apply`. It has not been run against production
yet, so the forged day is still in the database.

### Pricing

The CLI fallback, the server's price table and the daily refresh all read one
catalog built from models.dev (`pricing/catalog.ts`).

A sync that brings a model with no price checks models.dev right away, with an
ETag request at most every ten minutes per server instance. If the model is
listed, the table is rebuilt and the upload judged again, and the response
names the model in `newlyPriced`. Fast-mode rates come from the catalog's
`<id>-fast` entries without an override.

### Storage

Data moved from Appwrite to Supabase Postgres, into the `tokn` schema with the
same table and column names. `backend/src/client.ts` answers the Appwrite calls
the repositories make, so none of them changed.

### CLI

0.1.3 is on npm. After a command it checks for a newer release and offers to
install it, verifying the download against the registry's sha512 first. It
stays quiet for `--json`, pipes, cron and `TOKN_NO_UPDATE_CHECK`. The account
page warns about machines running a CLI too old to update itself. One command
run with `TOKN_HOST` set no longer leaves the CLI pointed at that server.

0.1.4 is in `cli/` and not published yet (`npm publish` from `cli/`). In it:

- `tokn scan` and `tokn dashboard` refresh prices from the site when the saved
  table is more than a day old, with a 3 second timeout, and work unlinked.
- `tokn sync` and autosync fetch prices again when the server reports
  `newlyPriced`, and say which models it priced.
- Refused rows print once per day and reason, and a whole refused day prints
  as "every model".
- Both spellings of a Claude model merge into one line in local reports.
- The bundled offline price snapshot is regenerated: 756 models from 25
  providers, from the catalog of 30 October 2026.

### Docs

`backend/README.md` covers the limits and `audit:usage`, model id grouping,
new-model pricing and the scripts, and warns not to run `seed:demo` against
production. `web/README.md` covers profile sections, looks, widths, customise
mode, logos and the CLI sync response. `pricing/README.md` covers the logos
pipeline, `normalizeModelId` and tests. `cli/README.md` covers the price
refresh, `newlyPriced` and `rejected`.
