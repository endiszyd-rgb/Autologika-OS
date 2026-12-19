import test from 'node:test'
import assert from 'node:assert/strict'
import {readdirSync,readFileSync,statSync} from 'node:fs'
import {join,relative} from 'node:path'
import {fileURLToPath} from 'node:url'

// QA-11: an imported but never used component is dead UI. Changing it has no
// effect in the app (e.g. PR #80 edited QuotePartLookup, which main.jsx imports
// but has not rendered since c7a73b6). This test keeps such imports visible.

const root=fileURLToPath(new URL('..',import.meta.url))
const IMPORT=/^[ \t]*import\s+(?!type\s)([\w$\s{},*]+?)\s+from\s+(['"])([^'"]+)\2\s*;?/gm

// Known cases. Remove an entry together with the dead import (or once the
// component is rendered again). The test fails if an entry is no longer needed.
const KNOWN_UNUSED={
 // Not rendered since c7a73b6 (quotes became a snapshot of the order scope).
 // src/main.jsx is reserved by OS2-01; removal or reuse is a decision for Andreas.
 'src/main.jsx':['QuoteItemEditor','QuotePartLookup']
}

export function importedNames(clause){
 const names=[]
 const text=clause.trim()
 const namespace=text.match(/\*\s+as\s+([\w$]+)/)
 if(namespace)names.push(namespace[1])
 const braces=text.match(/\{([\s\S]*)\}/)
 if(braces)for(const part of braces[1].split(',')){
  const spec=part.trim();if(!spec)continue
  const alias=spec.split(/\s+as\s+/)
  names.push((alias[1]||alias[0]).trim())
 }
 const head=text.replace(/\{[\s\S]*\}/,'').replace(/\*\s+as\s+[\w$]+/,'').split(',')[0].trim()
 if(/^[\w$]+$/.test(head))names.push(head)
 return names
}

export function unusedImports(source){
 const imports=[]
 let match
 IMPORT.lastIndex=0
 while((match=IMPORT.exec(source)))imports.push({clause:match[1],from:match[3]})
 const body=source.replace(IMPORT,'')
 const unused=[]
 for(const {clause,from} of imports)for(const name of importedNames(clause)){
  if(name==='React'&&from==='react')continue // automatic JSX runtime
  const escaped=name.replace(/\$/g,'\\$')
  if(!new RegExp(`(^|[^\\w$])${escaped}($|[^\\w$])`).test(body))unused.push(name)
 }
 return unused
}

function sourceFiles(dir){
 const out=[]
 for(const entry of readdirSync(dir)){
  const path=join(dir,entry)
  if(statSync(path).isDirectory())out.push(...sourceFiles(path))
  else if(/\.(jsx|js|mjs)$/.test(entry))out.push(path)
 }
 return out
}

function scan(){
 const found={}
 for(const file of sourceFiles(join(root,'src'))){
  const names=unusedImports(readFileSync(file,'utf8'))
  if(names.length)found[relative(root,file).split('\\').join('/')]=names
 }
 return found
}

test('scanner finds unused default, named, aliased, namespace and multi-line imports',()=>{
 const source=[
  "import React,{useState} from 'react'",
  "import Used,{a as b,c} from './x.mjs'",
  "import * as ns from './y.mjs'",
  "import {",
  "  Multi,",
  "  Rendered",
  "} from './z.jsx'",
  "import './side-effect.css'",
  "export function View(){const [s]=useState(0);return <Rendered value={Used(s)+c}/>}"
 ].join('\n')
 assert.deepEqual(unusedImports(source),['b','ns','Multi'])
})

test('scanner treats JSX tags, member access and $ names as usage',()=>{
 assert.deepEqual(unusedImports("import {Panel} from './p.jsx'\nexport default ()=><Panel/>"),[])
 assert.deepEqual(unusedImports("import * as api from './a.mjs'\napi.run()"),[])
 assert.deepEqual(unusedImports("import {$money} from './m.mjs'\nconst v=$money(1)"),[])
 assert.deepEqual(unusedImports("import {money} from './m.mjs'\nconst v=$money(1)"),['money'])
})

test('src has no imported-but-unused components or helpers outside the known list',()=>{
 const found=scan()
 const unexpected=[]
 for(const [file,names] of Object.entries(found))for(const name of names)if(!(KNOWN_UNUSED[file]||[]).includes(name))unexpected.push(`${file}: ${name}`)
 assert.deepEqual(unexpected,[],'Imported but never used (dead UI or leftover import). Remove the import or render the component.')
})

test('known unused imports are still present (otherwise remove them from KNOWN_UNUSED)',()=>{
 const found=scan()
 const stale=[]
 for(const [file,names] of Object.entries(KNOWN_UNUSED))for(const name of names)if(!(found[file]||[]).includes(name))stale.push(`${file}: ${name}`)
 assert.deepEqual(stale,[])
})
