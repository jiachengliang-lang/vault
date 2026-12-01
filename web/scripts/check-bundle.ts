// Bundle budget: for each page, the JavaScript a first visit to it downloads (the app shell plus that
// page's chunks), gzipped. Fails if any page is over budget. Run after `npm run build`.
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const BUDGET_KB = 150

interface Chunk {
  file: string
  isEntry?: boolean
  isDynamicEntry?: boolean
  src?: string
  imports?: string[]
}
const manifest = JSON.parse(readFileSync('dist/.vite/manifest.json', 'utf8')) as Record<
  string,
  Chunk
>

/** A chunk and everything it imports statically, as manifest keys. */
function closure(key: string, seen = new Set<string>()): Set<string> {
  if (seen.has(key)) return seen
  seen.add(key)
  for (const dep of manifest[key]?.imports ?? []) closure(dep, seen)
  return seen
}

const gzKB = (keys: Set<string>) =>
  [...keys].reduce(
    (sum, k) => sum + gzipSync(readFileSync(`dist/${manifest[k]!.file}`)).length,
    0,
  ) / 1024

const entry = Object.keys(manifest).find((k) => manifest[k]!.isEntry)!
const shell = closure(entry)
const rows: Record<string, { 'first visit (KB gz)': number; 'page only (KB gz)': number }> = {}
for (const [key, chunk] of Object.entries(manifest)) {
  if (!chunk.isDynamicEntry || !chunk.src?.startsWith('src/pages/')) continue
  const page = closure(key)
  const own = new Set([...page].filter((k) => !shell.has(k)))
  rows[chunk.src.replace('src/pages/', '').replace('.tsx', '')] = {
    'first visit (KB gz)': +gzKB(new Set([...shell, ...page])).toFixed(1),
    'page only (KB gz)': +gzKB(own).toFixed(1),
  }
}

console.log(
  `App shell: ${gzKB(shell).toFixed(1)} KB gzipped. Budget per first visit: ${BUDGET_KB} KB.`,
)
console.table(rows)
const over = Object.entries(rows).filter(([, r]) => r['first visit (KB gz)'] > BUDGET_KB)
if (over.length > 0) {
  console.error(`Over budget: ${over.map(([name]) => name).join(', ')}`)
  process.exit(1)
}
