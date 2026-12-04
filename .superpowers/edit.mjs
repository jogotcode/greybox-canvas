// Usage: node edit.mjs <file> <json-array-of-[old,new]-pairs-file>
import { readFileSync, writeFileSync } from 'node:fs'
const [file, pairsFile] = process.argv.slice(2)
let s = readFileSync(file, 'utf8')
for (const [a, b] of JSON.parse(readFileSync(pairsFile, 'utf8'))) {
  if (!s.includes(a)) { console.error('NOT FOUND: ' + a.slice(0, 60)); process.exit(1) }
  s = s.replace(a, () => b)
}
writeFileSync(file, s)
console.log('edited ' + file)
