// The files in this folder are byte-for-byte copies of the site's display helpers, so the panel
// formats money, token counts and model names exactly as toknhq.com does. Orca loads a plugin
// from its own folder, so it cannot import them from web/ at run time; this keeps the copies
// honest instead. After changing either source, run `node scripts/sync-vendor.mjs`.
import { readFileSync } from 'node:fs'
import { assert, test } from 'orca/testing'

const COPIES: Record<string, string> = {
  'format.ts': '../../../../web/src/lib/format.ts',
  'pricing.ts': '../../../../web/src/lib/pricing.ts'
}

for (const [copy, source] of Object.entries(COPIES)) {
  test(`vendor/${copy} matches web/src/lib/${copy}`, (t?: { skip?: (reason: string) => void }) => {
    let original: string
    try {
      original = readFileSync(new URL(source, import.meta.url), 'utf8')
    } catch {
      // Installed on its own, outside the tokn repository: nothing to compare against.
      t?.skip?.('web/ is not next to this plugin')
      return
    }
    const vendored = readFileSync(new URL(`./${copy}`, import.meta.url), 'utf8')
    assert.equal(vendored, original, `vendor/${copy} is out of date: run node scripts/sync-vendor.mjs`)
  })
}
