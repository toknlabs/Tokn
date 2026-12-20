// Copies the site's display helpers into src/vendor/, unchanged. See src/vendor/vendor.test.ts.
//
//   node scripts/sync-vendor.mjs
import { copyFileSync } from 'node:fs'

const FILES = ['format.ts', 'pricing.ts']

for (const file of FILES) {
  const from = new URL(`../../../web/src/lib/${file}`, import.meta.url)
  const to = new URL(`../src/vendor/${file}`, import.meta.url)
  copyFileSync(from, to)
  console.log(`src/vendor/${file} <- web/src/lib/${file}`)
}
