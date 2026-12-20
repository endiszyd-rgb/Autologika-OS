import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

// BUG-12: status for screen readers after "Kopiuj VIN" must be hidden visually by CSS
// that the component itself loads (src/order-workspace.css was never loaded by the app).
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const jsx=fs.readFileSync(path.join(root,'src/vin-copy.jsx'),'utf8')
const css=fs.readFileSync(path.join(root,'src/vin-copy.css'),'utf8')

test('komunikat kopiowania VIN jest ukryty wizualnie przez CSS komponentu',()=>{
 assert.match(jsx,/import '\.\/vin-copy\.css'/)
 const status=jsx.match(/<span className="([\w-]+)" role="status">/)
 assert.ok(status,'VinCopy renders a role=status span')
 const rule=css.match(new RegExp(`\\.${status[1]}\\{([^}]*)\\}`))
 assert.ok(rule,`src/vin-copy.css defines .${status[1]}`)
 for(const prop of ['position:absolute','width:1px','height:1px','overflow:hidden'])assert.ok(rule[1].includes(prop),prop)
 assert.ok(!/display:none|visibility:hidden/.test(rule[1]),'must stay readable by screen readers')
})
