// Testy przyjęcia przez Bridge na prawdziwym better-sqlite3, w Node wbudowanym w Electrona.
const {spawnSync}=require('node:child_process'),path=require('node:path')
const result=spawnSync(require('electron'),[path.join(__dirname,'..','tests','bridge-intake.test.cjs')],{env:{...process.env,ELECTRON_RUN_AS_NODE:'1',BRIDGE_NATIVE:'1'},stdio:'inherit'})
process.exit(result.status??1)
