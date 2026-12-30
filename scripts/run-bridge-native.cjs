// Testy przyjęcia przez Bridge na prawdziwym better-sqlite3, w Node wbudowanym w Electrona.
const {spawnSync}=require('node:child_process'),path=require('node:path')
let failed=0
for(const name of ['bridge-intake.test.cjs','bridge-intake-http.test.cjs','bridge-host.test.cjs'])failed|=spawnSync(require('electron'),[path.join(__dirname,'..','tests',name)],{env:{...process.env,ELECTRON_RUN_AS_NODE:'1',BRIDGE_NATIVE:'1'},stdio:'inherit'}).status??1
process.exit(failed)
