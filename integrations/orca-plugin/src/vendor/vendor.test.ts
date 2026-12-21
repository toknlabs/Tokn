// The files in this folder are byte-for-byte copies from the tokn repository: the site's display
// helpers, so the panel formats money, token counts and model names exactly as toknhq.com does,
// and the CLI's copy of the /api/cli wire types. Orca loads a plugin from its own folder, and the
// published plugin is its own repository, so they cannot be imported from tokn at run time; this
// keeps the copies honest instead. After changing a source, run `node scripts/sync-vendor.mjs`.
import { readFileSync } from 'node:fs'
import { assert, test } from 'orca/testing'

/** Copy -> source, relative to this folder inside toknlabs/Tokn (integrations/orca-plugin/src/vendor). */
const COPIES: Record<string, string> = {
  'format.ts': '../../../../web/src/lib/format.ts',
  'pricing.ts': '../../../../web/src/lib/pricing.ts',
  'types.ts': '../../../../cli/src/tui/types.ts'
}

for (const [copy, source] of Object.entries(COPIES)) {
  test(`vendor/${copy} matches ${source.replace(/^(\.\.\/)+/, '')}`, (t?: { skip?: (reason: string) => void }) => {
    let original: string
    try {
      original = readFileSync(new URL(source, import.meta.url), 'utf8')
    } catch {
      // The published copy (github.com/toknlabs/tokn-orca) has no tokn sources next to it.
      t?.skip?.('the tokn repository is not around this plugin')
      return
    }
    const vendored = readFileSync(new URL(`./${copy}`, import.meta.url), 'utf8')
    assert.equal(vendored, original, `vendor/${copy} is out of date: run node scripts/sync-vendor.mjs`)
  })
}
