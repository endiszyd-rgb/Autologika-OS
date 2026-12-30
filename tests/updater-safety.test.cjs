const test=require('node:test'),assert=require('node:assert/strict')
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')

const verified=()=>({file:'synthetic.db',manifest:{verification:{quickCheck:'ok',foreignKeyErrors:0,sha256:'a'.repeat(64)}}})
function fixture(prepareInstall,onInstallFailed){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'al-updater-safety-')),events={},scheduled=[]
 let quits=0,checks=0,throwOnQuit=false
 const auto={setFeedURL(){},on:(name,fn)=>{events[name]=fn},checkForUpdates:async()=>{checks++},quitAndInstall:()=>{if(throwOnQuit)throw new Error('installer failed');quits++}}
 const module={exports:{}},sandbox={module,exports:module.exports,require:id=>{
  if(id==='electron')return{app:{isPackaged:true,getVersion:()=> '1.1.26',getPath:()=>dir},BrowserWindow:{getAllWindows:()=>[]}}
  if(id==='electron-updater')return{autoUpdater:auto}
  if(id==='../package.json')return{version:'1.1.26'}
  if(id==='./update-repository.cjs')return{resolveUpdateRepository:()=>({owner:'synthetic',repo:'test'})}
  if(id==='./release-notes.cjs')return{notesText:()=>''}
  return require(id)
 },setTimeout:()=>({unref(){}}),setImmediate:fn=>scheduled.push(fn),console}
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../electron/updater.cjs'),'utf8'),sandbox)
 const api=module.exports;api.init({prepareInstall,onInstallFailed});events['update-downloaded']({version:'1.1.27'})
 return{api,events,scheduled,quits:()=>quits,checks:()=>checks,failQuit:()=>{throwOnQuit=true},cleanup:()=>fs.rmSync(dir,{recursive:true,force:true})}
}

test('double install cannot run two backups or launch two installers; checks and channel changes wait',async()=>{
 let finish,calls=0
 const f=fixture(()=>{calls++;return new Promise(resolve=>{finish=resolve})})
 try{
  const first=f.api.install(),second=await f.api.install()
  assert.equal(second.ok,false);assert.equal(calls,1);assert.equal(f.api.getStatus().canInstall,false)
  await f.api.check();f.api.setChannel('BETA');assert.equal(f.checks(),0);assert.equal(f.api.getStatus().channel,'STABLE')
  finish(verified());assert.equal((await first).ok,true);assert.equal(f.scheduled.length,1);f.scheduled[0]();assert.equal(f.quits(),1)
 }finally{f.cleanup()}
})

test('failed backup blocks installation and can be retried without another download',async()=>{
 let fail=true
 const f=fixture(async()=>{if(fail)throw new Error('no disk space');return verified()})
 try{
  assert.equal((await f.api.install()).ok,false);assert.equal(f.scheduled.length,0);assert.equal(f.api.getStatus().state,'DOWNLOADED');assert.equal(f.api.getStatus().canInstall,true)
  fail=false;assert.equal((await f.api.install()).ok,true);assert.equal(f.scheduled.length,1)
 }finally{f.cleanup()}
})

test('a filename alone is not confirmation of a verified backup',async()=>{
 const f=fixture(async()=>({file:'not-verified.db'}))
 try{assert.equal((await f.api.install()).ok,false);assert.equal(f.scheduled.length,0);assert.equal(f.quits(),0)}finally{f.cleanup()}
})

test('installer launch failure releases the install guard and retains the downloaded update',async()=>{
 const f=fixture(async()=>verified())
 try{await f.api.install();f.failQuit();f.scheduled[0]();assert.equal(f.quits(),0);assert.equal(f.api.getStatus().state,'DOWNLOADED');assert.equal(f.api.getStatus().canInstall,true);assert.equal((await f.api.install()).ok,true)}finally{f.cleanup()}
})

test('installer error reported as an event releases the guard; an unrelated error during backup does not',async()=>{
 let finish
 const f=fixture(()=>new Promise(resolve=>{finish=resolve}))
 try{
  const first=f.api.install();f.events.error(new Error('late check failed'));assert.equal((await f.api.install()).ok,false)
  finish(verified());await first;f.scheduled[0]();f.events.error(new Error('installer blocked'))
  assert.equal(f.api.getStatus().state,'DOWNLOADED');assert.equal(f.api.getStatus().canInstall,true)
  await f.api.check();assert.equal(f.checks(),1)
  const again=f.api.install();finish(verified());assert.equal((await again).ok,true);assert.equal(f.scheduled.length,2)
 }finally{f.cleanup()}
})

test('what was stopped for the update is resumed after a failed backup and after a failed launch, not after a good start',async()=>{
 let fail=true,resumed=0
 const f=fixture(async()=>{if(fail)throw new Error('no disk space');return verified()},()=>{resumed++})
 try{
  await f.api.install();assert.equal(resumed,1)
  fail=false;await f.api.install();f.scheduled[0]();assert.equal(resumed,1);assert.equal(f.quits(),1)
  f.events.error(new Error('installer blocked'));assert.equal(resumed,2)
 }finally{f.cleanup()}
})
