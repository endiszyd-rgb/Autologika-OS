// QA-04: every source module in src/ must be reachable from the real app entry points
// (index.html -> src/main.jsx, electron/*). Unreachable files are dead code that agents and
// people keep editing by mistake (e.g. the old WorkshopDashboard after Hala became the Pulpit).
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const rel=file=>path.relative(root,file).split(path.sep).join('/')

// Known legacy files that are no longer imported anywhere. Kept only until Andreas decides
// whether to delete them. Do NOT add new entries to silence the test - wire the module in or remove it.
const KNOWN_UNREACHABLE=new Set([
 'src/dashboard.jsx', // WorkshopDashboard, replaced by src/hala/HalaPage.jsx in 1.1.10 (7325885)
 'src/order-workspace.jsx', // old order workspace, no importer on main
 'src/order-workspace.css' // only imported by src/order-workspace.jsx
])

const SOURCE=/\.(?:js|jsx|mjs|cjs|css)$/
const listFiles=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
 const full=path.join(dir,entry.name)
 return entry.isDirectory()?listFiles(full):SOURCE.test(entry.name)?[full]:[]
})

const SPECIFIERS=[
 /\bimport\s+(?:[^'"`;]*?\s+from\s+)?['"`]([^'"`]+)['"`]/g, // import x from '...', import '...'
 /\bexport\s+[^'"`;]*?\s+from\s+['"`]([^'"`]+)['"`]/g, // export {x} from '...'
 /\bimport\(\s*['"`]([^'"`]+)['"`]\s*\)/g, // import('...')
 /\brequire\(\s*['"`]([^'"`]+)['"`]\s*\)/g, // require('...')
 /@import\s+(?:url\()?\s*['"]([^'"]+)['"]/g, // CSS @import
 /<script[^>]+src=["']([^"']+)["']/g, // index.html
 /<link[^>]+href=["']([^"']+\.css)["']/g
]

function resolveSpecifier(from,specifier){
 const clean=specifier.split(/[?#]/)[0]
 if(!clean.startsWith('.')&&!clean.startsWith('/'))return null // package import
 const base=clean.startsWith('/')?path.join(root,clean):path.resolve(path.dirname(from),clean)
 for(const candidate of [base,...['.js','.jsx','.mjs','.cjs'].map(ext=>base+ext),path.join(base,'index.js'),path.join(base,'index.jsx')]){
  if(fs.existsSync(candidate)&&fs.statSync(candidate).isFile())return candidate
 }
 return null
}

function reachableFrom(entries){
 const seen=new Set(),queue=[...entries]
 while(queue.length){
  const file=queue.shift()
  if(seen.has(file))continue
  seen.add(file)
  const text=fs.readFileSync(file,'utf8')
  for(const pattern of SPECIFIERS)for(const match of text.matchAll(pattern)){
   const target=resolveSpecifier(file,match[1])
   if(target&&!seen.has(target))queue.push(target)
  }
 }
 return seen
}

const entries=[path.join(root,'index.html'),...listFiles(path.join(root,'electron'))]
const reachable=new Set([...reachableFrom(entries)].map(rel))
const sources=listFiles(path.join(root,'src')).map(rel).sort()

test('punkt wejścia aplikacji prowadzi do main.jsx i Pulpitu Hala',()=>{
 assert.ok(reachable.has('src/main.jsx'),'index.html -> src/main.jsx')
 assert.ok(reachable.has('src/hala/HalaPage.jsx'),'Pulpit = Hala (lazy import)')
 assert.ok(reachable.has('src/design-system/shell.css'),'CSS imports are followed')
})

test('każdy moduł w src/ jest używany przez aplikację (brak nowego martwego kodu)',()=>{
 const unreachable=sources.filter(file=>!reachable.has(file)&&!KNOWN_UNREACHABLE.has(file))
 assert.deepEqual(unreachable,[],'Nieużywane pliki w src/: podłącz je do aplikacji albo usuń. Nie edytuj martwego kodu.')
})

test('lista znanych martwych plików jest aktualna',()=>{
 for(const file of KNOWN_UNREACHABLE){
  if(!fs.existsSync(path.join(root,file)))continue // removed: entry can be dropped from the list
  assert.ok(!reachable.has(file),`${file} jest znowu używany - usuń go z KNOWN_UNREACHABLE`)
 }
})
