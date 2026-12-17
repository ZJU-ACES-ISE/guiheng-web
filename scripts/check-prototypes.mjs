import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, dirname } from 'node:path'

const root = resolve('public/prototypes')
const { files } = JSON.parse(readFileSync('docs/prototype-sources.json', 'utf8'))
const failures = []
let references = 0
for (const file of files) {
  const path = resolve(root, file.path)
  if (!existsSync(path)) { failures.push(`Missing file: ${file.path}`); continue }
  const data = readFileSync(path)
  if (createHash('sha256').update(data).digest('hex') !== file.sha256) failures.push(`Source changed: ${file.path}`)
  if (!/\.(html|css)$/.test(path)) continue
  const text = data.toString('utf8')
  const base = path.endsWith('.html') && /<base href="\.\.\/"/.test(text) ? dirname(dirname(path)) : dirname(path)
  const matches = path.endsWith('.html')
    ? [...text.matchAll(/(?:src|href)="([^"#]+)"/g)].map(match => match[1])
    : [...text.matchAll(/url\(['"]?([^)'"\s]+)['"]?\)/g)].map(match => match[1])
  for (const ref of matches) {
    if (/^(?:https?:|data:|blob:|#)/.test(ref) || ref === '../') continue
    const pathname = decodeURIComponent(ref.split(/[?#]/)[0])
    if (/[^\x20-\x7e]/.test(pathname)) failures.push(`Non-ASCII asset path in ${file.path}: ${pathname}`)
    const target = resolve(base, pathname)
    references++
    if (!existsSync(target)) failures.push(`Missing reference in ${file.path}: ${ref}`)
  }
}
if (failures.length) { console.error(failures.join('\n')); process.exit(1) }
console.log(`Verified ${files.length} source hashes and ${references} local asset references.`)
