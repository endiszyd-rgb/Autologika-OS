// Odtworzenie starszej kopii bazy w całym programie: przycisk kopii, zamknięcie, podmiana pliku, ponowny start, synchronizacja.
// Osobny profil tymczasowy, chmura udawana w procesie, reszta sieci odcięta. Uruchomienie po „npm run build”:
//   node scripts/restored-backup-smoke.cjs [katalog wcześniejszej wersji: praca zaczyna się w niej, a potem przychodzi aktualizacja]
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
if(!process.versions.electron){
 const {spawnSync}=require('node:child_process'),electron=require('electron'),env={...process.env};delete env.ELECTRON_RUN_AS_NODE
 const now=path.join(__dirname,'..'),old=process.argv[2]?path.resolve(process.argv[2]):now,profile=fs.mkdtempSync(path.join(os.tmpdir(),'autologika-kopia-')),file=name=>path.join(profile,name)
 const start=(root,step)=>{const r=spawnSync(electron,[__filename,root,profile,step],{env,stdio:'inherit',timeout:60000});assert.equal(r.status,0,'krok „'+step+'” w '+root)}
 const restore=()=>{for(const x of ['-wal','-shm'])fs.rmSync(file('autologika.db'+x),{force:true});fs.copyFileSync(file('kopia.db'),file('autologika.db'))}
 try{
  start(old,'praca');start(now,'aktualizacja');start(now,'kopia');restore();start(now,'odtworzenie')
  if(old!==now){restore();start(old,'bez-poprawki')}
  console.log('PRÓBA KOPII: OK')
 }finally{fs.rmSync(profile,{recursive:true,force:true})}
 return
}
const {app,dialog,net}=require('electron'),[root,profile,step]=process.argv.slice(-3),file=name=>path.join(profile,name)
app.setPath('userData',profile);app.commandLine.appendSwitch('host-resolver-rules','MAP * ~NOTFOUND')
dialog.showSaveDialog=async()=>({canceled:false,filePath:file('kopia.db')});dialog.showErrorBox=(title,text)=>{console.error(title,text);app.exit(1)}
setTimeout(()=>{console.error('PRÓBA KOPII: przekroczony czas, krok '+step);app.exit(1)},50000).unref()
const cloud=fs.existsSync(file('chmura.json'))?JSON.parse(fs.readFileSync(file('chmura.json'))):{xid:100,rows:[]},pulls=[]
const put=r=>{const old=cloud.rows.find(x=>x.cloud_id===r.cloud_id&&x.entity_type===r.entity_type),row={version:1,deleted_at:null,...old,...r,id:old?.id||cloud.rows.length+1,received_xid:++cloud.xid};old?Object.assign(old,row):cloud.rows.push(row)}
const phone=(cloud_id,name)=>put({entity_type:'customers',cloud_id,payload:{name},updated_at:new Date().toISOString(),device_id:'telefon'})
net.fetch=async(url,{method='GET',body}={})=>{
 const u=new URL(url),q=u.searchParams,json=v=>new Response(JSON.stringify(v));if(u.hostname!=='synthetic.supabase.co')throw new Error('sieć odcięta: '+u.hostname)
 if(u.pathname.endsWith('/rpc/sync_cursor'))return json(cloud.xid+1)
 if(!u.pathname.endsWith('/sync_records'))return json([])
 if(method==='POST'){for(const r of [JSON.parse(body)].flat())put(r);return new Response(null,{status:204})}
 const type=q.get('entity_type')?.slice(3),ids=q.get('cloud_id')
 if(method==='PATCH'){const r=cloud.rows.find(x=>'eq.'+x.cloud_id===ids&&(!type||x.entity_type===type));if(r)put({...r,...JSON.parse(body)});return new Response(null,{status:204})}
 if(ids)return json(cloud.rows.filter(r=>ids.includes(r.cloud_id)&&r.entity_type===type))
 if(type)return json(cloud.rows.filter(r=>r.entity_type===type&&(!q.has('deleted_at')||r.deleted_at))) // sprzątanie plików szkód, raz na dobę
 const since=Number(q.get('received_xid')?.slice(4)||0),after=Number(q.get('id')?.slice(3)||0);if(!after)pulls.push(since?'nowości':'wszystko')
 return json(cloud.rows.filter(r=>r.received_xid>=since&&r.id>after).sort((a,b)=>a.id-b.id).slice(0,Number(q.get('limit'))||1000))
}
let started=false
app.on('browser-window-created',(_,win)=>{if(started)return;started=true;win.webContents.once('did-finish-load',async()=>{try{
 const js=code=>win.webContents.executeJavaScript(code),sync=async()=>{const r=await js('window.autologika.cloudSync.now()');assert.equal(r.ok,true,r.error)}
 const names=async()=>(await js('window.autologika.customers.list("")')).map(x=>x.name),add=name=>js(`window.autologika.customers.create(${JSON.stringify({name,phone:'500000000'})})`)
 const has=async(...wanted)=>{const all=await names();for(const name of wanted)assert.ok(all.includes(name),`brak „${name}” w: ${all.join(', ')}`)}
 if(step==='praca'){
  require(path.join(root,'electron','cloud-sync.cjs')).saveConfig({url:'https://synthetic.supabase.co',key:'sb_publishable_synthetic_key',accessToken:'t',user:{id:'w'}})
  phone('telefon-1','Sprzed kopii');await add('Dodany na PC');await sync();await sync();await has('Sprzed kopii','Dodany na PC');assert.equal(pulls.at(-1),'nowości')
 }else if(step==='aktualizacja'){
  await sync();await sync();await has('Sprzed kopii','Dodany na PC');assert.equal(pulls.at(-1),'nowości')
 }else if(step==='kopia'){
  await add('Niewysłany w chwili kopii');assert.equal((await js('window.autologika.system.backup()')).canceled,false)
  phone('telefon-2','Dodany po kopii');await add('Na PC po kopii');await sync();await sync();await has('Dodany po kopii','Na PC po kopii')
 }else{
  assert.ok(!(await names()).includes('Dodany po kopii'),'kopia jest starsza');await sync()
  if(step==='bez-poprawki')assert.ok(!(await names()).includes('Dodany po kopii'),'wcześniejsza wersja też odzyskała dane: próba niczego nie dowodzi')
  else{
   await has('Sprzed kopii','Dodany na PC','Niewysłany w chwili kopii','Dodany po kopii','Na PC po kopii');await sync();assert.deepEqual(pulls,['wszystko','nowości'])
   const all=await names();assert.equal(new Set(all).size,all.length,'zdublowani klienci');assert.equal((await js('window.autologika.cloudSync.status()')).pending||0,0)
   if(process.env.SMOKE_SHOT){await new Promise(r=>setTimeout(r,1500));fs.writeFileSync(process.env.SMOKE_SHOT,(await win.webContents.capturePage()).toPNG())}
  }
 }
 fs.writeFileSync(file('chmura.json'),JSON.stringify(cloud));console.log(`${step} (${require(path.join(root,'package.json')).version}): pobrania ${pulls.join(', ')}; klienci: ${(await names()).join(', ')}`)
 app.exit(0)
}catch(e){console.error(step,e);app.exit(1)}})})
require(path.join(root,'electron','main.cjs'))
