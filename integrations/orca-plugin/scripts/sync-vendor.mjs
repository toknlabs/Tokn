// Copies the tokn sources the plugin depends on into src/vendor/, unchanged. Run it inside the
// tokn repository (integrations/orca-plugin). See src/vendor/vendor.test.ts.
//
//   node scripts/sync-vendor.mjs
import { copyFileSync } from 'node:fs'

const FILES = {
  'format.ts': '../../../web/src/lib/format.ts',
  'pricing.ts': '../../../web/src/lib/pricing.ts',
  'types.ts': '../../../cli/src/tui/types.ts'
}

for (const [copy, source] of Object.entries(FILES)) {
  copyFileSync(new URL(source, import.meta.url), new URL(`../src/vendor/${copy}`, import.meta.url))
  console.log(`src/vendor/${copy} <- ${source.replace(/^(\.\.\/)+/, '')}`)
}
