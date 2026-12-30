const {formatMoney}=require('../shared/money-format.cjs')
const {withQuoteHistory}=require('./quote-history.cjs')
const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, Notification, net, nativeImage, systemPreferences, safeStorage } = require('electron')
const path = require('path')
const fs = require('fs')
const http = require('http')
const os = require('os')
const crypto = require('crypto')
const { getDb, createVersionBackup, databasePath, backupDirectory, SCHEMA_VERSION } = require('./db.cjs')
const { databaseHealth } = require('./database-health.cjs')
const cloudSync = require('./cloud-sync.cjs')
const updater = require('./updater.cjs')
const { findQuoteApproval, assertQuoteEditable, assertApprovalQuoteAmount, replaceQuoteWithOrderSnapshot, materializeApprovedQuote } = require('./quote-approval.cjs')
const { listAppointments, createAppointment, updateAppointment, removeAppointment, listResources, createResource, updateResource, listUnavailability, createUnavailability, removeUnavailability } = require('./appointments.cjs')
const { createSmartJob, listRepairOperations, reserveInventoryPart, issueRepairPart, returnRepairPart, cancelRepairPartReservation, installRepairPart, updateRepairOperation, orderEstimate, snapshotEstimate, createDviInspection, addDviItem, listDvi, decideDviItem, convertDviItemToRepair, createDviToken, resolveDviToken, decideDviItemWithToken } = require('./repair-operations.cjs')
const { deletionPreview, removeEntity } = require('./entity-deletion.cjs')
const { createCustomer, updateCustomer, createVehicle, updateVehicle } = require('./record-editing.cjs')
const { insertOrder, createOrderBundle } = require('./order-creation.cjs')
const { decodeRegistrationPayload } = require('./registration-decoder.cjs')
const { LOOKUP_VERSION, normalizeBarcode, normalizePartNumber, isGtin, lookupBarcodeOnline, lookupPartNumberOnline } = require('./part-catalog.cjs')
const { deleteInventoryPart } = require('./inventory-record.cjs')
const { readBarcodeCache, writeBarcodeHit, writeBarcodeMiss, pruneBarcodeCache } = require('./barcode-cache.cjs')
const { createOrderItem, issueInventoryPart, jobPartTechnicalDescription, removeOrderItem, requireEditableOrder, updateOrderItem, updateOrderItemDescription } = require('./inventory-usage.cjs')
const { syncJobPartBilling } = require('./job-part-installation.cjs')
const { reconcileOrderPartWait, validateJobPartStatus } = require('./job-part-workflow.cjs')
const { archiveOrder, reopenOrder, releaseOrder, updateOrderDetails, updateOrderStatus, updateOrderWait } = require('./order-lifecycle.cjs')
const { stopWorkLog } = require('./work-time.cjs')
const { documentHtml: renderProtocolDocument } = require('./protocol-document.cjs')
const { customerProfile } = require('./customer-profile.cjs')
const { listDebtors } = require('./debtors.cjs')
const { localDueReachedSql } = require('./local-due.cjs')
const { listServiceReminders, createServiceReminder, setServiceReminderStatus } = require('./service-reminders.cjs')
const { buildVehicleHealth } = require('./vehicle-health.cjs')
const { vehicleHistoryDetails } = require('./vehicle-history.cjs')
const { archiveBasePath, vehicleArchiveFolder, approvalArchiveState, approvalEvidenceInspection, approvalEvidenceState } = require('./approval-archive.cjs')
const { ORDER_BASE_SQL, ORDER_TOTAL_SQL, ORDER_COST_SQL, finalPriceChange } = require('./order-financials.cjs')
const { syncCloseoutAutomation: syncCloseoutState } = require('./closeout-automation.cjs')
const { searchTechnicalManuals } = require('./manual-source-scraper.cjs')
const { getWorkshopLayout, setWorkshopLayout } = require('./workshop-settings.cjs')
const { recognizeDeliveryDocument, importDeliveryDocument, documentHash } = require('./delivery-document.cjs')
const { wholePartQuantity } = require('./part-quantity.cjs')
const { approvalDecision, approvalEntry, assertApprovalPending, paymentEntry } = require('./financial-entry.cjs')
const localAI = require('./local-ai.cjs')
const { registerClaims } = require('./claims.cjs')
const { createHost, bridgePolicy } = require('./bridge/host.cjs')
const { mailDraft } = require('../shared/claims/mail.cjs')

// Grafika: domyślnie akceleracja GPU (płynne animacje i przejścia). Tryb zgodności (renderowanie programowe)
// wyłącza GPU na sterownikach, które dawały czarne klatki — ręcznie w Ustawieniach albo automatycznie po awariach GPU.
const graphicsSettings=require('./graphics-settings.cjs')
const graphicsAtStart=graphicsSettings.readGraphics(app.getPath('userData'))
const gpuDisabledAtStart=graphicsSettings.shouldDisableGpu(graphicsAtStart)
if(gpuDisabledAtStart)app.disableHardwareAcceleration()
app.on('child-process-gone',graphicsSettings.createGpuWatchdog(app.getPath('userData'),{log:message=>console.warn(message)}))

function createWindow(){
  const win = new BrowserWindow({
    width:1500,height:940,minWidth:1100,minHeight:720,backgroundColor:'#0b0608',
    icon:path.join(__dirname,'..','build','icon.png'),
    show:false,
    webPreferences:{
      preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,
      backgroundThrottling:false
    }
  })
  let crashReloads=0
  win.once('ready-to-show',()=>{ if(!win.isDestroyed()) win.show() })
  win.webContents.on('render-process-gone',(_event,details)=>{
    console.error('[renderer gone]',details)
    if(!win.isDestroyed() && crashReloads<1){ crashReloads++; setTimeout(()=>{ if(!win.isDestroyed()) win.webContents.reloadIgnoringCache() },500) }
  })
  win.webContents.on('unresponsive',()=>console.error('[renderer unresponsive]'))
  win.webContents.on('responsive',()=>console.log('[renderer responsive]'))
  const dev=process.env.VITE_DEV_SERVER_URL
  if(dev) win.loadURL(dev); else win.loadFile(path.join(__dirname,'..','dist','index.html'))
  return win
}

ipcMain.handle('zebra:environment', async()=>{
  const roots=[process.env.ProgramFiles,process.env['ProgramFiles(x86)']].filter(Boolean)
  const candidates=[]
  for(const root of roots){
    for(const rel of ['Zebra Technologies/Barcode Scanners/Common','Zebra Technologies/Barcode Scanners/Scanner SDK']){
      const full=path.join(root,...rel.split('/')); if(fs.existsSync(full)) candidates.push(full)
    }
  }
  let service='UNKNOWN'
  if(process.platform==='win32'){
    try{const {execFileSync}=require('child_process');const out=execFileSync('sc.exe',['query','CoreScanner'],{encoding:'utf8',windowsHide:true,timeout:2500});service=/RUNNING/i.test(out)?'RUNNING':/STOPPED/i.test(out)?'STOPPED':'INSTALLED'}catch{service='NOT_FOUND'}
  }
  return {platform:process.platform,sdkInstalled:candidates.length>0,paths:candidates,coreScannerService:service,ready:process.platform==='win32'&&candidates.length>0&&service==='RUNNING'}
})

function zebraCapturePath(){return path.join(app.getPath('userData'),'zebra-scanner-captures.jsonl')}
ipcMain.handle('zebra:recordCapture',(_event,payload={})=>{
  const capturedAt=String(payload.capturedAt||new Date().toISOString())
  const record={capturedAt,kind:String(payload.kind||'UNKNOWN'),vin:String(payload.vin||''),length:Number(payload.length||0),byteLength:Number(payload.byteLength||0),raw:String(payload.raw||'').slice(0,500000),original:String(payload.original||'').slice(0,500000),sdk:payload.sdk?{source:String(payload.sdk.source||''),scannerId:String(payload.sdk.scannerId||''),model:String(payload.sdk.model||''),serial:String(payload.sdk.serial||''),datatype:String(payload.sdk.datatype||''),hex:String(payload.sdk.hex||'').slice(0,1000000)}:null}
  fs.appendFileSync(zebraCapturePath(),JSON.stringify(record)+'\n','utf8')
  return {ok:true,path:zebraCapturePath(),capturedAt}
})
ipcMain.handle('zebra:capturePath',()=>zebraCapturePath())
ipcMain.handle('zebra:decodeRegistration',(_event,payload)=>decodeRegistrationPayload(payload))

app.whenReady().then(async()=>{
  try{getDb()}catch(error){
    const logPath=path.join(app.getPath('userData'),'migration-errors.log')
    try{fs.appendFileSync(logPath,`${new Date().toISOString()} ${error.stack||error}\nBackup: ${error.backupPath||'brak'}\n`,'utf8')}catch{}
    dialog.showErrorBox('Nie udało się zaktualizować bazy danych',`Autologika OS nie uruchomi się, aby chronić dane.\n\n${error.message}\n\nBackup: ${error.backupPath||'nie utworzono'}\nLog: ${logPath}`)
    app.quit();return
  }
  createWindow()
  try{ cloudSync.startAuto() }catch(e){ console.error('[cloud sync autostart]',e) }
  try{ await autoBackupDb() }catch(e){ console.error('[auto backup]',e) }
  try{ const cfg=loadRemoteConfig(); if(cfg.autoStart) await createMobileServer(cfg.port) }catch(e){ console.error('[mobile autostart]',e) }
  try{ await jarvisBridge().start() }catch(e){ console.error('[jarvis bridge autostart]',e.message) }
  updater.init({prepareInstall:prepareUpdateInstall,onInstallFailed:()=>jarvisBridge().start().catch(e=>console.error('[jarvis bridge resume]',e.message))})
  app.on('activate',()=>{if(BrowserWindow.getAllWindows().length===0)createWindow()})
})
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()})

function rendererLogPath(){ return path.join(app.getPath('userData'),'renderer-errors.log') }
ipcMain.handle('renderer:log',(_event,payload={})=>{
  try{
    const line=JSON.stringify({ts:new Date().toISOString(),...payload})+'\n'
    fs.appendFileSync(rendererLogPath(),line,'utf8')
    return true
  }catch(e){ console.error('renderer log failed',e); return false }
})
ipcMain.handle('renderer:logPath',()=>rendererLogPath())
ipcMain.handle('updater:getStatus',()=>updater.getStatus())
ipcMain.handle('updater:check',()=>updater.check())
ipcMain.handle('updater:download',()=>updater.download())
ipcMain.handle('updater:install',()=>updater.install())
ipcMain.handle('updater:setChannel',(_event,channel)=>updater.setChannel(channel))
ipcMain.handle('updater:logPath',()=>updater.logPath())

ipcMain.handle('cloudSync:config',()=>cloudSync.publicConfig())
ipcMain.handle('cloudSync:status',()=>cloudSync.status())
ipcMain.handle('cloudSync:saveConfig',(_e,cfg)=>{ const cur=cloudSync.loadConfig(); const incoming=String(cfg?.key||'').trim(); const next=cloudSync.saveConfig({...cfg,key:incoming||cur.key}); cloudSync.startAuto(); return cloudSync.publicConfig() })
ipcMain.handle('cloudSync:test',async()=>cloudSync.testConnection())
ipcMain.handle('cloudSync:approvalDeployment',async()=>cloudSync.approvalDeploymentStatus())
ipcMain.handle('cloudSync:now',async()=>cloudSync.syncNow())
ipcMain.handle('cloudSync:retry',async(_e,id)=>cloudSync.retryPending(id))
ipcMain.handle('cloudSync:login',(_e,email,password)=>cloudSync.login(email,password))
ipcMain.handle('cloudSync:signup',(_e,email,password)=>cloudSync.signup(email,password))
ipcMain.handle('cloudSync:logout',()=>cloudSync.logout())
ipcMain.handle('cloudSync:account',()=>cloudSync.account())
ipcMain.handle('cloudSync:createRemoteApproval',(_e,snapshot)=>cloudSync.createRemoteApproval(snapshot))
ipcMain.handle('cloudSync:pullRemoteApproval',(_e,approvalId)=>cloudSync.pullRemoteApproval(approvalId))

ipcMain.handle('settings:getMonthlyTarget',()=>{
  const row=getDb().prepare("SELECT value FROM app_settings WHERE setting_key='monthly_target' LIMIT 1").get()
  const n=Number(row?.value||50000)
  return Number.isFinite(n)&&n>=1000?n:50000
})
ipcMain.handle('settings:setMonthlyTarget',(_e,value)=>{
  const target=Math.max(1000,Math.min(10000000,Math.round(Number(value)||50000)))
  getDb().prepare("INSERT INTO app_settings(setting_key,value,cloud_id,updated_at) VALUES ('monthly_target',?,'monthly-target',CURRENT_TIMESTAMP) ON CONFLICT(setting_key) DO UPDATE SET value=excluded.value,cloud_id=COALESCE(app_settings.cloud_id,'monthly-target'),updated_at=CURRENT_TIMESTAMP").run(String(target))
  return target
})

const LOCAL_AI_KEY='local_ai_v1'
function readLocalAiConfig(){
  const row=getDb().prepare('SELECT value FROM app_settings WHERE setting_key=? LIMIT 1').get(LOCAL_AI_KEY)
  let stored={};try{stored=JSON.parse(row?.value||'{}')||{}}catch{}
  return localAI.normalizeConfig(stored)
}
function writeLocalAiConfig(value){
  const config=localAI.normalizeConfig(value)
  getDb().prepare(`INSERT INTO app_settings(setting_key,value,cloud_id,updated_at) VALUES (?,?,?,CURRENT_TIMESTAMP)
    ON CONFLICT(setting_key) DO UPDATE SET value=excluded.value,cloud_id=COALESCE(app_settings.cloud_id,excluded.cloud_id),updated_at=CURRENT_TIMESTAMP`).run(LOCAL_AI_KEY,JSON.stringify(config),'local-ai-v1')
  return config
}
function sendLocalAiProgress(sender,payload){if(sender&&!sender.isDestroyed())sender.send('localAI:progress',payload)}
ipcMain.handle('localAI:config',()=>readLocalAiConfig())
ipcMain.handle('localAI:saveConfig',async(_event,value)=>{const config=writeLocalAiConfig({...readLocalAiConfig(),...(value||{})});return localAI.status(config)})
ipcMain.handle('localAI:status',()=>localAI.status(readLocalAiConfig()))
ipcMain.handle('localAI:setup',async event=>{
  if(process.platform!=='win32')throw new Error('Automatyczna instalacja Ollamy jest obecnie dostępna w Windows.')
  let config=readLocalAiConfig(),current=await localAI.status(config)
  if(!current.running){
    let executable=localAI.findOllamaExecutable()
    if(!executable){
      const installer=path.join(app.getPath('temp'),'AutoLogika-OllamaSetup.exe')
      sendLocalAiProgress(event.sender,{stage:'INSTALLER',status:'Pobieranie oficjalnego instalatora Ollamy',percent:0})
      await localAI.downloadFile(localAI.OLLAMA_INSTALLER_URL,installer,progress=>sendLocalAiProgress(event.sender,progress))
      sendLocalAiProgress(event.sender,{stage:'INSTALL',status:'Dokończ instalację Ollamy w otwartym oknie',percent:null})
      await localAI.runInstaller(installer)
      executable=localAI.findOllamaExecutable()
    }
    if(!executable)throw new Error('Nie znaleziono programu Ollama po zakończeniu instalacji.')
    localAI.startOllama(executable)
    current=await localAI.waitForServer(config)
  }
  if(!current.installed)current=await localAI.pullModel(config,progress=>sendLocalAiProgress(event.sender,progress))
  config=writeLocalAiConfig({...config,enabled:true,autoAudit:true})
  current=await localAI.status(config)
  sendLocalAiProgress(event.sender,{stage:'READY',status:'Lokalny asystent jest gotowy',percent:100})
  return current
})
ipcMain.handle('localAI:pullModel',async event=>{
  const config=readLocalAiConfig(),current=await localAI.status(config)
  if(!current.running){const executable=localAI.findOllamaExecutable();if(executable)localAI.startOllama(executable);await localAI.waitForServer(config)}
  const result=await localAI.pullModel(config,progress=>sendLocalAiProgress(event.sender,progress))
  writeLocalAiConfig({...config,enabled:true})
  return result
})
function compactText(value,max=3000){return String(value||'').trim().slice(0,max)}
function repairAiContext(orderId,extra={}){
  const db=getDb(),id=Number(orderId)
  const order=db.prepare(`SELECT o.id,o.title,o.complaint,o.status,o.priority,o.due_at,v.make,v.model,v.year,v.engine,v.engine_code,v.vin,v.plate,v.mileage
    FROM orders o LEFT JOIN vehicles v ON v.id=o.vehicle_id WHERE o.id=?`).get(id)
  if(!order)throw new Error('Nie znaleziono zlecenia do analizy.')
  const diagnostic=db.prepare('SELECT symptom_confirmed,dtcs,measurements,hypothesis,conclusion,recommendation FROM diagnostics WHERE order_id=? ORDER BY id DESC LIMIT 1').get(id)||{}
  const repairs=db.prepare('SELECT title,variant,customer_description,technical_description,status,planned_hours FROM order_repair_operations WHERE order_id=? ORDER BY id').all(id)
  const parts=db.prepare('SELECT name,part_no,oe_number,source,qty,status,fitment_status FROM repair_parts WHERE order_id=? ORDER BY id').all(id)
  const cases=db.prepare('SELECT vehicle,engine,symptom,dtcs,measurements,cause,solution,tags FROM knowledge_cases ORDER BY created_at DESC LIMIT 12').all()
  return {order,diagnostic:Object.fromEntries(Object.entries(diagnostic).map(([key,value])=>[key,compactText(value)])),currentSymptom:compactText(extra.symptoms||''),repairs,parts,workshopCases:cases.map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>[key,compactText(value,800)])))}
}
ipcMain.handle('localAI:analyzeRepair',async(_event,{orderId,extra}={})=>{
  const config=readLocalAiConfig(),current=await localAI.status(config)
  if(!current.ready)throw new Error(current.running&&!current.installed?'Model lokalnego AI nie został jeszcze pobrany.':'Lokalne AI nie jest gotowe. Otwórz Ustawienia → Lokalne AI.')
  return localAI.analyzeRepair(config,repairAiContext(orderId,extra))
})
ipcMain.handle('localAI:coachOrder',async(_event,orderId)=>{
  const config=readLocalAiConfig(),current=await localAI.status(config)
  if(!current.ready)throw new Error('Lokalne AI nie jest gotowe. Otwórz Ustawienia → Lokalne AI.')
  const context=repairAiContext(orderId)
  const db=getDb(),id=Number(orderId)
  context.payments=db.prepare('SELECT amount,method,paid_at FROM payments WHERE order_id=? ORDER BY id').all(id)
  context.approvals=db.prepare('SELECT scope,amount,status,decided_at FROM approvals WHERE order_id=? ORDER BY id').all(id)
  context.qc=db.prepare('SELECT check_key,label,checked,note FROM order_qc WHERE order_id=? AND deleted_at IS NULL ORDER BY id').all(id)
  context.workLogs=db.prepare('SELECT note,started_at,ended_at,duration_minutes FROM work_logs WHERE order_id=? ORDER BY id').all(id)
  return localAI.analyzeWorkflow(config,context)
})
ipcMain.handle('localAI:analyzeInterface',async(_event,snapshot={})=>{
  const config=readLocalAiConfig(),current=await localAI.status(config)
  if(!current.ready||!config.autoAudit)return{skipped:true,reason:'DISABLED'}
  let recentErrors='';try{const log=fs.readFileSync(rendererLogPath(),'utf8');recentErrors=log.slice(-2500)}catch{}
  const safe={page:compactText(snapshot.page,80),title:compactText(snapshot.title,200),viewport:snapshot.viewport||{},metrics:snapshot.metrics||{},headings:Array.isArray(snapshot.headings)?snapshot.headings.slice(0,30).map(x=>compactText(x,160)):[],buttons:Array.isArray(snapshot.buttons)?snapshot.buttons.slice(0,60).map(x=>compactText(x,120)):[],visibleText:compactText(snapshot.visibleText,6000),rendererErrors:compactText(recentErrors,2500)}
  const result=await localAI.analyzeInterface(config,safe)
  const file=localAI.appendFeedback(app.getPath('documents'),{page:safe.page,model:result.model,content:result.content})
  return{ok:true,file,content:result.content,model:result.model}
})
ipcMain.handle('localAI:feedbackPath',()=>localAI.feedbackPath(app.getPath('documents')))
ipcMain.handle('localAI:openFeedback',async()=>{const directory=localAI.feedbackDirectory(app.getPath('documents'));fs.mkdirSync(directory,{recursive:true});const error=await shell.openPath(directory);if(error)throw new Error(error);return{ok:true,path:directory}})

ipcMain.handle('settings:getCatalogPrices',()=>{
  const row=getDb().prepare("SELECT value FROM app_settings WHERE setting_key='work_catalog_prices_v1' LIMIT 1").get()
  try{ const x=JSON.parse(row?.value||'{}'); return x&&typeof x==='object'?x:{} }catch{return {}}
})
ipcMain.handle('settings:setCatalogPrice',(_e,{key,price})=>{
  const db=getDb(); const row=db.prepare("SELECT value FROM app_settings WHERE setting_key='work_catalog_prices_v1' LIMIT 1").get()
  let map={}; try{map=JSON.parse(row?.value||'{}')||{}}catch{}
  const n=Math.max(0,Math.round((Number(price)||0)*100)/100); if(key) map[String(key)]=n
  db.prepare("INSERT INTO app_settings(setting_key,value,cloud_id,updated_at) VALUES ('work_catalog_prices_v1',?,'work-catalog-prices-v1',CURRENT_TIMESTAMP) ON CONFLICT(setting_key) DO UPDATE SET value=excluded.value,cloud_id=COALESCE(app_settings.cloud_id,'work-catalog-prices-v1'),updated_at=CURRENT_TIMESTAMP").run(JSON.stringify(map))
  return n
})
ipcMain.handle('settings:resetCatalogPrice',(_e,key)=>{
  const db=getDb(); const row=db.prepare("SELECT value FROM app_settings WHERE setting_key='work_catalog_prices_v1' LIMIT 1").get()
  let map={}; try{map=JSON.parse(row?.value||'{}')||{}}catch{}
  delete map[String(key||'')]
  db.prepare("INSERT INTO app_settings(setting_key,value,cloud_id,updated_at) VALUES ('work_catalog_prices_v1',?,'work-catalog-prices-v1',CURRENT_TIMESTAMP) ON CONFLICT(setting_key) DO UPDATE SET value=excluded.value,cloud_id=COALESCE(app_settings.cloud_id,'work-catalog-prices-v1'),updated_at=CURRENT_TIMESTAMP").run(JSON.stringify(map))
  return true
})

ipcMain.handle('settings:setCatalogPricesBulk',(_e,updates)=>{
  const db=getDb(); const row=db.prepare("SELECT value FROM app_settings WHERE setting_key='work_catalog_prices_v1' LIMIT 1").get()
  let map={}; try{map=JSON.parse(row?.value||'{}')||{}}catch{}
  for(const [key,price] of Object.entries(updates||{})){ if(!key) continue; map[String(key)]=Math.max(0,Math.round((Number(price)||0)*100)/100) }
  db.prepare("INSERT INTO app_settings(setting_key,value,cloud_id,updated_at) VALUES ('work_catalog_prices_v1',?,'work-catalog-prices-v1',CURRENT_TIMESTAMP) ON CONFLICT(setting_key) DO UPDATE SET value=excluded.value,cloud_id=COALESCE(app_settings.cloud_id,'work-catalog-prices-v1'),updated_at=CURRENT_TIMESTAMP").run(JSON.stringify(map))
  return map
})
ipcMain.handle('settings:resetCatalogPricesBulk',(_e,keys)=>{
  const db=getDb(); const row=db.prepare("SELECT value FROM app_settings WHERE setting_key='work_catalog_prices_v1' LIMIT 1").get()
  let map={}; try{map=JSON.parse(row?.value||'{}')||{}}catch{}
  for(const key of (Array.isArray(keys)?keys:[])) delete map[String(key)]
  db.prepare("INSERT INTO app_settings(setting_key,value,cloud_id,updated_at) VALUES ('work_catalog_prices_v1',?,'work-catalog-prices-v1',CURRENT_TIMESTAMP) ON CONFLICT(setting_key) DO UPDATE SET value=excluded.value,cloud_id=COALESCE(app_settings.cloud_id,'work-catalog-prices-v1'),updated_at=CURRENT_TIMESTAMP").run(JSON.stringify(map))
  return map
})

const readCatalogOverrides=()=>{const row=getDb().prepare("SELECT value FROM app_settings WHERE setting_key='work_catalog_overrides_v2' LIMIT 1").get();try{const value=JSON.parse(row?.value||'{}');return value&&typeof value==='object'?value:{}}catch{return {}}}
const writeCatalogOverrides=map=>{getDb().prepare("INSERT INTO app_settings(setting_key,value,cloud_id,updated_at) VALUES ('work_catalog_overrides_v2',?,'work-catalog-overrides-v2',CURRENT_TIMESTAMP) ON CONFLICT(setting_key) DO UPDATE SET value=excluded.value,cloud_id=COALESCE(app_settings.cloud_id,'work-catalog-overrides-v2'),updated_at=CURRENT_TIMESTAMP").run(JSON.stringify(map));return map}
ipcMain.handle('settings:getCatalogOverrides',()=>readCatalogOverrides())
ipcMain.handle('settings:setCatalogOverride',(_e,{variantId,data})=>{const map=readCatalogOverrides();if(variantId)map[String(variantId)]={...(map[String(variantId)]||{}),...(data||{})};return writeCatalogOverrides(map)})
ipcMain.handle('settings:resetCatalogOverride',(_e,variantId)=>{const map=readCatalogOverrides();delete map[String(variantId||'')];return writeCatalogOverrides(map)})


const orderSelect = `SELECT o.*,v.id vehicle_id,v.plate,v.make,v.model,v.generation,v.year,v.vin,v.mileage,v.engine,v.power_hp,v.engine_code,c.name customer,c.phone,c.email,
  ROUND(${ORDER_BASE_SQL},2) calculated_total,
  ROUND(${ORDER_TOTAL_SQL},2) total,
  ROUND((${ORDER_TOTAL_SQL})-(${ORDER_COST_SQL}),2) contribution,
  COALESCE((SELECT group_concat(item_label,' • ') FROM (
    SELECT COALESCE(NULLIF(TRIM(oi.work_name),''),NULLIF(TRIM(oi.name),'')) item_label
    FROM order_items oi
    WHERE oi.order_id=o.id AND UPPER(COALESCE(oi.kind,'')) NOT IN ('CZESC','CZĘŚĆ','PART')
    ORDER BY oi.id LIMIT 4
  )),'') work_summary,
  (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id=o.id AND UPPER(COALESCE(oi.kind,'')) NOT IN ('CZESC','CZĘŚĆ','PART')) work_count
  FROM orders o JOIN vehicles v ON v.id=o.vehicle_id LEFT JOIN customers c ON c.id=v.customer_id`



const AUTLOGIKA_DOCUMENTS = [
  {id:'growth-strategy', file:'Autologika_Growth_Strategy_2026_2029.pdf', title:'Growth Strategy 2026–2029', category:'Strategia', description:'Strategia wzrostu Autologiki: pozycjonowanie, specjalizacje, przychody, procesy i rozwój marki.'},
  {id:'financial-roadmap', file:'Autologika_Financial_Model_Roadmap_2026_2028.pdf', title:'Financial Model & Roadmap 2026–2028', category:'Finanse', description:'Model finansowy, progi przychodów, rentowność, zatrudnienie i kolejne etapy rozwoju.'},
  {id:'launch-plan', file:'Autologika_Launch_Plan_90_Dni.pdf', title:'Launch Plan — 90 dni', category:'Uruchomienie', description:'Plan pierwszych 90 dni budowy i rozpędzania warsztatu.'},
  {id:'operating-system', file:'Autologika_Operating_System_Formularze.pdf', title:'Operating System — Formularze', category:'Procesy', description:'Formularze i standardy operacyjne do przyjęcia, diagnozy, naprawy i wydania pojazdu.'},
  {id:'marketing-system', file:'Autologika_Customer_Marketing_System_90_Dni.pdf', title:'Customer & Marketing System — 90 dni', category:'Marketing', description:'System pozyskiwania klientów, komunikacji i marketingu warsztatu.'}
]
function documentsDir(){ return path.join(app.getAppPath(),'documents') }
ipcMain.handle('documents:list',()=>AUTLOGIKA_DOCUMENTS.map(d=>({...d,exists:fs.existsSync(path.join(documentsDir(),d.file))})))
ipcMain.handle('documents:open',async(_,id)=>{
  const d=AUTLOGIKA_DOCUMENTS.find(x=>x.id===id); if(!d) throw new Error('Nieznany dokument')
  const filePath=path.join(documentsDir(),d.file); if(!fs.existsSync(filePath)) throw new Error('Brak pliku dokumentu')
  const err=await shell.openPath(filePath); if(err) throw new Error(err); return true
})
ipcMain.handle('documents:reveal',async(_,id)=>{
  const d=AUTLOGIKA_DOCUMENTS.find(x=>x.id===id); if(!d) throw new Error('Nieznany dokument')
  const filePath=path.join(documentsDir(),d.file); if(!fs.existsSync(filePath)) throw new Error('Brak pliku dokumentu')
  shell.showItemInFolder(filePath); return true
})

let mobileServer=null
let mobileServerPort=8787
let mobileServerPin=null
function remoteConfigPath(){ return path.join(app.getPath('userData'),'remote-access.json') }
function loadRemoteConfig(){
  const base={port:8787,pin:'',autoStart:false}
  try{ return {...base,...JSON.parse(fs.readFileSync(remoteConfigPath(),'utf8'))} }catch{return base}
}
function saveRemoteConfig(cfg={}){
  const cur=loadRemoteConfig(), next={...cur,...cfg}
  next.port=Math.max(1024,Math.min(65535,Number(next.port)||8787))
  next.pin=String(next.pin||'').replace(/\D/g,'').slice(0,12)
  next.autoStart=!!next.autoStart
  fs.writeFileSync(remoteConfigPath(),JSON.stringify(next,null,2),'utf8')
  return next
}
function localIPv4(){
  const out=[]
  for(const [name,list] of Object.entries(os.networkInterfaces())) for(const x of list||[]) if(x.family==='IPv4'&&!x.internal) out.push({name,address:x.address})
  const seen=new Set(); return out.filter(x=>!seen.has(x.address)&&seen.add(x.address))
}
function isTailscaleIp(ip){
  const m=String(ip).match(/^100\.(\d+)\./); if(!m)return false; const second=Number(m[1]); return second>=64&&second<=127
}
function mobileStatus(){
  const nets=localIPv4(),running=!!mobileServer
  const ips=nets.map(x=>x.address), urls=running?ips.map(ip=>`http://${ip}:${mobileServerPort}`):[]
  const remoteIps=nets.filter(x=>isTailscaleIp(x.address)||/tailscale/i.test(x.name)).map(x=>x.address)
  return{running,port:mobileServerPort,pin:running?mobileServerPin:null,ips,urls,remoteIps,remoteUrls:running?remoteIps.map(ip=>`http://${ip}:${mobileServerPort}`):[]}
}
function sendJson(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))}
function readJson(req){return new Promise((resolve,reject)=>{let data='';req.on('data',c=>{data+=c;if(data.length>2000000){reject(new Error('Za duże żądanie'));req.destroy()}});req.on('end',()=>{try{resolve(data?JSON.parse(data):{})}catch(e){reject(e)}});req.on('error',reject)})}
function mobileAuthorized(req,p){if(p==='/'||p==='/app'||p==='/health'||p==='/api/login')return true;return String(req.headers['x-autologika-pin']||'')===String(mobileServerPin||'')}
function notifyDesktopSync(reason='mobile'){for(const w of BrowserWindow.getAllWindows())if(!w.isDestroyed())w.webContents.send('sync:changed',{reason,at:Date.now()})}
cloudSync.on('remote-approval',data=>{
  notifyDesktopSync('remote-approval')
  for(const w of BrowserWindow.getAllWindows())if(!w.isDestroyed())w.webContents.send('cloud:remoteApproval',data)
  try{
    if(Notification.isSupported()){
      const approved=data.status==='APPROVED'
      const n=new Notification({title:approved?'✓ Klient zaakceptował kosztorys':'× Klient odrzucił kosztorys',body:[data.customer,data.vehicle||data.plate,Number(data.amount||0).toLocaleString('pl-PL',{style:'currency',currency:'PLN'}),data.decidedAt?new Date(data.decidedAt).toLocaleString('pl-PL'):null].filter(Boolean).join(' · ')})
      n.on('click',()=>{const w=BrowserWindow.getAllWindows()[0];if(w&&!w.isDestroyed()){w.show();w.focus();w.webContents.send('cloud:remoteApprovalOpen',data)}})
      n.show()
    }
  }catch(e){console.error('[remote approval notification]',e)}
})
function createMobileServer(port=8787){
  if(mobileServer)return Promise.resolve(mobileStatus())
  const cfg=loadRemoteConfig(); mobileServerPort=Number(port)||Number(cfg.port)||8787; mobileServerPin=String(cfg.pin||Math.floor(100000+Math.random()*900000)); if(!cfg.pin) saveRemoteConfig({...cfg,port:mobileServerPort,pin:mobileServerPin})
  return new Promise((resolve,reject)=>{
    const srv=http.createServer(async(req,res)=>{try{
      const u=new URL(req.url,`http://${req.headers.host||'localhost'}`),p=u.pathname
      if(req.method==='GET'&&(p==='/'||p==='/app')){const html=fs.readFileSync(path.join(__dirname,'mobile.html'));res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});return res.end(html)}
      if(req.method==='GET'&&p==='/health')return sendJson(res,200,{ok:true,name:'Autologika OS Mobile'})
      if(req.method==='POST'&&p==='/api/login'){const d=await readJson(req),ok=String(d.pin||'')===String(mobileServerPin);return sendJson(res,ok?200:401,{ok})}
      if(!mobileAuthorized(req,p))return sendJson(res,401,{error:'Nieprawidłowy PIN'})
      if(req.method==='GET'&&p==='/api/orders'){const rows=getDb().prepare(`${orderSelect} WHERE o.status!='WYDANE' ORDER BY o.opened_at DESC LIMIT 100`).all();return sendJson(res,200,rows)}
      if(req.method==='GET'&&p==='/api/sync'){return sendJson(res,200,{ok:true,serverTime:new Date().toISOString()})}
      const orderMatch=p.match(/^\/api\/order\/(\d+)$/)
      const notesMatch=p.match(/^\/api\/order\/(\d+)\/notes$/)
      const diagMatch=p.match(/^\/api\/order\/(\d+)\/diagnostics$/)
      if(orderMatch&&req.method==='GET'){
        const id=Number(orderMatch[1]),db=getDb(),order=db.prepare(`${orderSelect} WHERE o.id=?`).get(id)
        if(!order)return sendJson(res,404,{error:'Nie znaleziono zlecenia'})
        const notes=db.prepare('SELECT * FROM order_notes WHERE order_id=?').get(id)||{}
        const diag=db.prepare('SELECT * FROM diagnostics WHERE order_id=?').get(id)||{}
        const parts=db.prepare(`SELECT jp.*,s.name supplier FROM job_part_orders jp LEFT JOIN suppliers s ON s.id=jp.supplier_id WHERE jp.order_id=? ORDER BY jp.created_at DESC`).all(id)
        const payments=db.prepare('SELECT * FROM payments WHERE order_id=? ORDER BY paid_at DESC').all(id)
        return sendJson(res,200,{order,notes,diag,parts,payments})
      }
      if(orderMatch&&req.method==='PATCH'){
        const id=Number(orderMatch[1]),d=await readJson(req),db=getDb(),allowedStatus=['PRZYJETE','DIAGNOZA','WYCENA','AKCEPTACJA','NAPRAWA','QC_NAPRAWY','QC_WYDANIA','PLATNOSC','GOTOWE','WYDANE'],allowedWait=['BRAK','KLIENT','CZESCI','DECYZJA']
        if(d.status&&allowedStatus.includes(d.status))updateOrderStatus(db,id,d.status)
        if(d.wait_state&&allowedWait.includes(d.wait_state))updateOrderWait(db,id,d.wait_state)
        db.prepare(`INSERT INTO order_events(order_id,event_type,title,details) VALUES (?,?,?,?)`).run(id,'MOBILE_UPDATE','Zmiana z tabletu',JSON.stringify({status:d.status||null,wait_state:d.wait_state||null}))
        notifyDesktopSync('order-update');return sendJson(res,200,{ok:true})
      }
      if(notesMatch&&req.method==='PUT'){
        const id=Number(notesMatch[1]),d=await readJson(req),db=getDb()
        db.prepare(`INSERT INTO order_notes(order_id,intake_notes,release_notes,qc_notes) VALUES (?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET intake_notes=excluded.intake_notes,release_notes=excluded.release_notes,qc_notes=excluded.qc_notes`).run(id,d.intake_notes||'',d.release_notes||'',d.qc_notes||'')
        notifyDesktopSync('notes');return sendJson(res,200,{ok:true})
      }
      if(diagMatch&&req.method==='PUT'){
        const id=Number(diagMatch[1]),d=await readJson(req),db=getDb()
        const ex=db.prepare('SELECT id FROM diagnostics WHERE order_id=? ORDER BY id DESC LIMIT 1').get(id)
        if(ex)db.prepare(`UPDATE diagnostics SET symptom_confirmed=?,dtcs=?,measurements=?,hypothesis=?,conclusion=?,recommendation=?,time_hours=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(d.symptom_confirmed||'',d.dtcs||'',d.measurements||'',d.hypothesis||'',d.conclusion||'',d.recommendation||'',Number(d.time_hours||0),ex.id)
        else db.prepare(`INSERT INTO diagnostics(order_id,symptom_confirmed,dtcs,measurements,hypothesis,conclusion,recommendation,time_hours) VALUES (?,?,?,?,?,?,?,?)`).run(id,d.symptom_confirmed||'',d.dtcs||'',d.measurements||'',d.hypothesis||'',d.conclusion||'',d.recommendation||'',Number(d.time_hours||0))
        notifyDesktopSync('diagnostics');return sendJson(res,200,{ok:true})
      }
      if(req.method==='POST'&&p==='/api/intake'){
        const d=await readJson(req),db=getDb()
        const result=db.transaction(()=>{
          const phone=String(d.customer_phone||'').trim(),vin=String(d.vin||'').trim().toUpperCase(),plate=String(d.plate||'').trim().toUpperCase()
          let c=phone?db.prepare("SELECT * FROM customers WHERE REPLACE(REPLACE(phone,' ',''),'-','')=? ORDER BY id DESC LIMIT 1").get(phone.replace(/[ -]/g,'')):null
          if(!c){const r=db.prepare('INSERT INTO customers(name,phone,email,company,notes) VALUES (?,?,?,?,?)').run(d.customer_name||'Klient',phone,'','','');c={id:r.lastInsertRowid}}
          let v=vin?db.prepare('SELECT * FROM vehicles WHERE UPPER(vin)=? LIMIT 1').get(vin):null
          if(!v&&plate)v=db.prepare('SELECT * FROM vehicles WHERE customer_id=? AND UPPER(plate)=? ORDER BY id DESC LIMIT 1').get(c.id,plate)
          if(!v){const r=db.prepare('INSERT INTO vehicles(customer_id,plate,vin,make,model,year,engine,mileage,notes) VALUES (?,?,?,?,?,?,?,?,?)').run(c.id,plate,vin,d.make||'',d.model||'',null,d.engine||'',+d.mileage||0,'');v={id:r.lastInsertRowid}}
          const o=db.prepare(`INSERT INTO orders(vehicle_id,title,complaint,status,priority,diagnosis_limit,labor_rate,diagnosis_fee,source,wait_state) VALUES (?,?,?,?,?,?,?,?,?,?)`).run(v.id,d.title||'Diagnostyka / naprawa',d.complaint||'','PRZYJETE','NORMALNY',350,Number(readCatalogOverrides().__repair_pricing_v1?.hourlyRate||0),0,'mobile','BRAK')
          db.prepare(`INSERT INTO order_notes(order_id,intake_notes,release_notes,qc_notes) VALUES (?,?,?,?)`).run(o.lastInsertRowid,'','','')
          db.prepare(`INSERT INTO order_events(order_id,event_type,title,details) VALUES (?,?,?,?)`).run(o.lastInsertRowid,'INTAKE','Przyjęcie mobilne',d.complaint||'')
          return{order_id:o.lastInsertRowid}
        })()
        notifyDesktopSync('intake');return sendJson(res,200,result)
      }
      return sendJson(res,404,{error:'Nie znaleziono'})
    }catch(e){console.error('mobile server',e);try{sendJson(res,500,{error:e.message||'Błąd serwera'})}catch{}}})
    srv.on('error',reject);srv.listen(mobileServerPort,'0.0.0.0',()=>{mobileServer=srv;resolve(mobileStatus())})
  })
}
function stopMobileServer(){return new Promise(resolve=>{if(!mobileServer){mobileServerPin=null;return resolve(mobileStatus())}const s=mobileServer;mobileServer=null;s.close(()=>{mobileServerPin=null;resolve(mobileStatus())})})}
// Połączenie z JARVIS-em. Bez włączenia przez właściciela nie ma portu, kluczy ani tabel w bazie.
let bridgeHost=null
function jarvisBridge(){
  if(bridgeHost)return bridgeHost
  const secure=()=>{if(!safeStorage.isEncryptionAvailable())throw new Error('Windows nie udostępnia bezpiecznego schowka na klucze.')}
  return bridgeHost=createHost({
    dir:app.getPath('userData'),getDb,
    seal:text=>{secure();return safeStorage.encryptString(text).toString('base64')},unseal:text=>{secure();return safeStorage.decryptString(Buffer.from(text,'base64'))},
    addresses:()=>localIPv4().map(x=>x.address),
    getMinutes:()=>getWorkshopLayout(getDb()).defaultAppointmentMinutes,
    getPolicy:()=>bridgePolicy(readCatalogOverrides()),
    isCloudConfigured:()=>{const s=cloudSync.status();return !!(s.configured&&s.loggedIn)},
    onChange:()=>{for(const w of BrowserWindow.getAllWindows())if(!w.isDestroyed())w.webContents.send('jarvisBridge:changed')},
    onIntake:()=>notifyDesktopSync('jarvis-intake'),
    onError:item=>console.error('[jarvis bridge]',JSON.stringify(item))
  })
}
const bridgeAction=action=>async(_e,value)=>{await action(jarvisBridge(),value);return jarvisBridge().status()}
ipcMain.handle('jarvisBridge:status',()=>jarvisBridge().status())
ipcMain.handle('jarvisBridge:pair',bridgeAction(host=>host.pair()))
ipcMain.handle('jarvisBridge:approve',bridgeAction((host,value)=>host.approve(value)))
ipcMain.handle('jarvisBridge:reject',bridgeAction(host=>host.reject()))
ipcMain.handle('jarvisBridge:cancel',bridgeAction(host=>host.cancel()))
ipcMain.handle('jarvisBridge:setVoice',bridgeAction((host,value)=>host.setVoice(value)))
ipcMain.handle('jarvisBridge:retry',bridgeAction(host=>host.start()))
ipcMain.handle('jarvisBridge:disconnect',bridgeAction(host=>host.disconnect()))
ipcMain.handle('jarvisBridge:recovered',bridgeAction(host=>host.recovered()))
ipcMain.handle('mobileServer:start',(_,port)=>createMobileServer(port))
ipcMain.handle('mobileServer:stop',()=>stopMobileServer())
ipcMain.handle('mobileServer:status',()=>mobileStatus())
ipcMain.handle('mobileServer:config',()=>loadRemoteConfig())
ipcMain.handle('mobileServer:saveConfig',(_e,cfg)=>{ if(mobileServer) throw new Error('Wyłącz serwer przed zmianą ustawień zdalnych.'); return saveRemoteConfig(cfg) })

function partMarkup(cost){ cost=Number(cost||0); if(cost<=50)return .40;if(cost<=200)return .30;if(cost<=500)return .25;if(cost<=1500)return .20;if(cost<=3000)return .15;return .12 }
function syncOrderItemTotals(orderId){
  const db=getDb(); const s=db.prepare(`SELECT COALESCE(SUM(CASE WHEN kind='CZESC' THEN qty*unit_cost ELSE 0 END),0) pc,COALESCE(SUM(CASE WHEN kind='CZESC' THEN qty*unit_price ELSE 0 END),0) ps,COALESCE(SUM(CASE WHEN kind!='CZESC' THEN qty*unit_cost ELSE 0 END),0) oc,COALESCE(SUM(CASE WHEN kind!='CZESC' THEN qty*unit_price ELSE 0 END),0) os FROM order_items WHERE order_id=?`).get(orderId)
  db.prepare('UPDATE orders SET parts_cost=?,parts_sale=?,other_cost=?,other_sale=? WHERE id=?').run(s.pc,s.ps,s.oc,s.os,orderId)
}

function syncCloseoutAutomation(orderId){
  return syncCloseoutState(getDb(),orderId)
}

ipcMain.handle('dashboard:get',()=>{
  const db=getDb();
  const open=db.prepare("SELECT COUNT(*) c FROM orders WHERE archived_at IS NULL AND status != 'WYDANE'").get().c
  const today=db.prepare("SELECT COUNT(*) c FROM orders WHERE date(opened_at)=date('now','localtime')").get().c
  const month=db.prepare(`SELECT COALESCE(SUM(${ORDER_TOTAL_SQL}),0) revenue,COALESCE(SUM(parts_cost + other_cost),0) variableCost,COALESCE(SUM(labor_hours),0) laborHours FROM orders o WHERE strftime('%Y-%m',opened_at)=strftime('%Y-%m','now','localtime')`).get()
  const productive=db.prepare(`SELECT COALESCE(SUM(
    CASE WHEN EXISTS(SELECT 1 FROM order_items labor WHERE labor.order_id=o.id AND labor.kind='ROBOCIZNA')
      THEN COALESCE((SELECT SUM(labor.qty*labor.unit_price) FROM order_items labor WHERE labor.order_id=o.id AND labor.kind='ROBOCIZNA'),0)
      ELSE COALESCE(o.labor_hours,0)*COALESCE(o.labor_rate,0) END
    +COALESCE((SELECT SUM(service.qty*service.unit_price) FROM order_items service WHERE service.order_id=o.id AND service.kind='USLUGA_ZEW'),0)
    +COALESCE(o.diagnosis_fee,0)),0) revenue FROM orders o WHERE strftime('%Y-%m',o.opened_at)=strftime('%Y-%m','now','localtime')`).get().revenue
  const actual=db.prepare(`SELECT COALESCE(SUM(MIN(960,MAX(0,CASE WHEN duration_minutes IS NOT NULL THEN duration_minutes ELSE (julianday('now')-julianday(started_at))*1440 END))),0) minutes FROM work_logs WHERE strftime('%Y-%m',started_at)=strftime('%Y-%m','now','localtime')`).get().minutes
  const status=db.prepare("SELECT status,COUNT(*) c FROM orders WHERE archived_at IS NULL AND status!='WYDANE' GROUP BY status").all()
  const recent=db.prepare(`${orderSelect} WHERE o.archived_at IS NULL AND o.status!='WYDANE' ORDER BY o.opened_at DESC LIMIT 8`).all()
  const sources=db.prepare(`SELECT source, COUNT(*) c FROM orders WHERE strftime('%Y-%m',opened_at)=strftime('%Y-%m','now','localtime') GROUP BY source ORDER BY c DESC`).all()
  const reminders=db.prepare(`SELECT r.*,v.plate,v.make,v.model FROM reminders r JOIN vehicles v ON v.id=r.vehicle_id WHERE done=0 ORDER BY COALESCE(due_date,'9999-12-31') LIMIT 8`).all()
  const next=db.prepare(`SELECT a.*,v.plate,v.make,v.model FROM appointments a LEFT JOIN vehicles v ON v.id=a.vehicle_id WHERE datetime(a.end_at)>=datetime('now') ORDER BY a.start_at LIMIT 5`).all()
  const active=db.prepare(`SELECT w.*,o.title,v.plate,v.make,v.model FROM work_logs w JOIN orders o ON o.id=w.order_id JOIN vehicles v ON v.id=o.vehicle_id WHERE w.ended_at IS NULL ORDER BY w.started_at DESC`).all()
  const notificationCount =
    db.prepare("SELECT COUNT(*) c FROM orders WHERE archived_at IS NULL AND status!='WYDANE' AND COALESCE(wait_state,'BRAK')!='BRAK'").get().c +
    db.prepare(`SELECT COUNT(*) c FROM communications WHERE needs_reply=1 AND resolved=0 AND (reply_due_at IS NULL OR ${localDueReachedSql('reply_due_at')})`).get().c +
    db.prepare(`SELECT COUNT(*) c FROM job_part_orders WHERE expected_at IS NOT NULL AND ${localDueReachedSql('expected_at','<')} AND status NOT IN ('ODEBRANE','ZAMONTOWANE','ZWROT_ZAKONCZONY','ANULOWANE')`).get().c +
    db.prepare("SELECT COUNT(*) c FROM vehicle_findings f JOIN vehicles v ON v.id=f.vehicle_id WHERE f.deleted_at IS NULL AND f.status!='RESOLVED' AND (f.severity IN ('CRITICAL','HIGH') OR (f.due_date IS NOT NULL AND date(f.due_date)<=date('now','+14 days')) OR (f.due_mileage IS NOT NULL AND v.mileage>=f.due_mileage))").get().c
  return {open,today,month:{...month,productiveRevenue:Number(productive||0),actualHours:Number(actual)/60},status,recent,sources,reminders,next,active,notificationCount}
})


ipcMain.handle('finance:analytics',()=>{
  const db=getDb()
  const current=db.prepare(`SELECT COUNT(*) orders,COALESCE(SUM(${ORDER_TOTAL_SQL}),0) revenue,COALESCE(AVG(${ORDER_TOTAL_SQL}),0) avg_ticket,COALESCE(SUM(parts_sale),0) parts_sale,COALESCE(SUM(parts_cost),0) parts_cost,COALESCE(SUM(CASE WHEN NOT EXISTS(SELECT 1 FROM order_items labor WHERE labor.order_id=o.id AND labor.kind='ROBOCIZNA') THEN labor_hours*labor_rate ELSE 0 END),0) legacy_labor FROM orders o WHERE strftime('%Y-%m',opened_at)=strftime('%Y-%m','now','localtime')`).get()
  const itemLabor=db.prepare(`SELECT COALESCE(SUM(i.qty*i.unit_price),0) v FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.kind='ROBOCIZNA' AND strftime('%Y-%m',o.opened_at)=strftime('%Y-%m','now','localtime')`).get().v
  const daily=db.prepare(`WITH RECURSIVE days(d) AS (SELECT date('now','localtime','-29 days') UNION ALL SELECT date(d,'+1 day') FROM days WHERE d<date('now','localtime')) SELECT d day,COALESCE(SUM(${ORDER_TOTAL_SQL}),0) revenue,COUNT(o.id) orders FROM days LEFT JOIN orders o ON date(o.opened_at,'localtime')=d GROUP BY d ORDER BY d`).all()
  const mix=db.prepare(`SELECT CASE WHEN diagnosis_fee>0 AND parts_sale=0 AND other_sale=0 AND labor_hours=0 THEN 'Diagnostyka' WHEN parts_sale>0 AND (other_sale>0 OR labor_hours>0) THEN 'Naprawa + części' WHEN parts_sale>0 THEN 'Części' ELSE 'Robocizna / usługa' END category,COUNT(*) count,COALESCE(SUM(${ORDER_TOTAL_SQL}),0) revenue FROM orders o WHERE strftime('%Y-%m',opened_at)=strftime('%Y-%m','now','localtime') GROUP BY category ORDER BY revenue DESC`).all()
  const actualMinutes=db.prepare(`SELECT COALESCE(SUM(MIN(960,MAX(0,CASE WHEN duration_minutes IS NOT NULL THEN duration_minutes ELSE (julianday('now')-julianday(started_at))*1440 END))),0) m FROM work_logs WHERE strftime('%Y-%m',started_at)=strftime('%Y-%m','now','localtime')`).get().m
  const paid=db.prepare(`SELECT COALESCE(SUM(amount),0) value FROM payments WHERE strftime('%Y-%m',paid_at)=strftime('%Y-%m','now','localtime')`).get().value
  const receivables=db.prepare(`SELECT COALESCE(SUM(MAX(0,total-paid)),0) value FROM (SELECT ${ORDER_TOTAL_SQL} total,COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.order_id=o.id),0) paid FROM orders o WHERE strftime('%Y-%m',opened_at)=strftime('%Y-%m','now','localtime'))`).get().value
  const previousRevenue=db.prepare(`SELECT COALESCE(SUM(${ORDER_TOTAL_SQL}),0) value FROM orders o WHERE strftime('%Y-%m',opened_at)=strftime('%Y-%m','now','localtime','-1 month')`).get().value
  const details=db.prepare(`SELECT o.id,o.title,o.opened_at,v.plate,v.make,v.model,c.name customer,
    ROUND(${ORDER_TOTAL_SQL},2) total,ROUND(${ORDER_COST_SQL},2) cost,
    ROUND(COALESCE(o.parts_sale,0),2) parts_sale,ROUND(COALESCE(o.parts_cost,0),2) parts_cost,
    ROUND(CASE WHEN NOT EXISTS(SELECT 1 FROM order_items labor WHERE labor.order_id=o.id AND labor.kind='ROBOCIZNA') THEN COALESCE(o.labor_hours,0)*COALESCE(o.labor_rate,0) ELSE 0 END,2) legacy_labor,
    ROUND(COALESCE((SELECT SUM(i.qty*i.unit_price) FROM order_items i WHERE i.order_id=o.id AND i.kind='ROBOCIZNA'),0),2) item_labor,
    ROUND(COALESCE((SELECT SUM(i.qty*i.unit_price) FROM order_items i WHERE i.order_id=o.id AND i.kind='USLUGA_ZEW'),0),2) service_sale,ROUND(COALESCE((SELECT SUM(i.qty*i.unit_cost) FROM order_items i WHERE i.order_id=o.id AND i.kind='USLUGA_ZEW'),0),2) service_cost,
    ROUND(COALESCE(o.diagnosis_fee,0),2) diagnosis_sale,ROUND(COALESCE(o.discount,0),2) discount
    FROM orders o JOIN vehicles v ON v.id=o.vehicle_id LEFT JOIN customers c ON c.id=v.customer_id
    WHERE strftime('%Y-%m',o.opened_at)=strftime('%Y-%m','now','localtime') ORDER BY total DESC,o.opened_at DESC`).all()
  const laborRevenue=Number(current.legacy_labor||0)+Number(itemLabor||0),servicesRevenue=details.reduce((sum,row)=>sum+Number(row.service_sale||0)+Number(row.diagnosis_sale||0),0)
  return {current:{...current,paid:Number(paid||0),receivables:Number(receivables||0),previous_revenue:Number(previousRevenue||0),labor_revenue:laborRevenue,services_revenue:servicesRevenue,labor_services_revenue:laborRevenue+servicesRevenue,parts_margin:Number(current.parts_sale||0)-Number(current.parts_cost||0),actual_hours:Number(actualMinutes||0)/60},daily,mix,details}
})
ipcMain.handle('settings:getWorkshopLayout',()=>getWorkshopLayout(getDb()))
ipcMain.handle('settings:setWorkshopLayout',(_e,value)=>setWorkshopLayout(getDb(),value))
const halaSettings=require('../shared/hala-settings.cjs')
const newsFeed=require('../shared/news-feed.cjs')
function readHalaSettings(){const row=getDb().prepare('SELECT value FROM app_settings WHERE setting_key=? LIMIT 1').get(halaSettings.HALA_SETTINGS_KEY);return halaSettings.parseHalaSettings(row?.value)}
ipcMain.handle('settings:getHala',()=>readHalaSettings())
ipcMain.handle('settings:setHala',(_e,value)=>{const next=halaSettings.normalizeHalaSettings(value);getDb().prepare(`INSERT INTO app_settings(setting_key,value,cloud_id,updated_at) VALUES (?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(setting_key) DO UPDATE SET value=excluded.value,cloud_id=COALESCE(app_settings.cloud_id,excluded.cloud_id),updated_at=CURRENT_TIMESTAMP`).run(halaSettings.HALA_SETTINGS_KEY,JSON.stringify(next),halaSettings.HALA_SETTINGS_CLOUD_ID);return next})
const newsCachePath=()=>path.join(app.getPath('userData'),'news-feed-cache.json')
const NEWS_MAX_BYTES=1_500_000
// Odczyt z limitem bajtów w trakcie pobierania (nie dopiero po wczytaniu całości)
async function newsFetch(url,kind){
  const response=await net.fetch(url,{headers:{'User-Agent':'AutoLogika OS (warsztat)',Accept:kind==='json'?'application/json':'application/rss+xml, application/xml, text/xml'},signal:AbortSignal.timeout(10000)})
  if(!response.ok)throw new Error(`HTTP ${response.status}`)
  if(Number(response.headers.get('content-length'))>NEWS_MAX_BYTES)throw new Error('Za duża odpowiedź')
  const reader=response.body.getReader(),chunks=[];let size=0
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>NEWS_MAX_BYTES){await reader.cancel();throw new Error('Za duża odpowiedź')}chunks.push(value)}
  const body=Buffer.concat(chunks.map(chunk=>Buffer.from(chunk))).toString('utf8')
  return kind==='json'?JSON.parse(body):body
}
let newsInflight=null
async function writeNewsCache(value){const target=newsCachePath(),temp=`${target}.${process.pid}.tmp`;await fs.promises.writeFile(temp,JSON.stringify(value));await fs.promises.rename(temp,target)}
// Równoległe wywołania (odświeżenie ręczne + automatyczne, kilka okien) dzielą jedno pobieranie
ipcMain.handle('news:feed',(_e,options={})=>{
  if(newsInflight)return newsInflight
  newsInflight=newsFeed.getNewsFeed({force:Boolean(options?.force),fetchText:url=>newsFetch(url,'text'),fetchJson:url=>newsFetch(url,'json'),readCache:async()=>{try{return JSON.parse(await fs.promises.readFile(newsCachePath(),'utf8'))}catch{return null}},writeCache:writeNewsCache}).finally(()=>{newsInflight=null})
  return newsInflight
})

ipcMain.handle('customers:list',(_,q='')=>getDb().prepare(`SELECT c.*, COUNT(DISTINCT v.id) vehicles, COUNT(DISTINCT o.id) orders FROM customers c LEFT JOIN vehicles v ON v.customer_id=c.id LEFT JOIN orders o ON o.vehicle_id=v.id WHERE c.name LIKE ? OR COALESCE(c.phone,'') LIKE ? OR COALESCE(c.company,'') LIKE ? GROUP BY c.id ORDER BY c.created_at DESC`).all(`%${q}%`,`%${q}%`,`%${q}%`))
ipcMain.handle('customers:profile',(_,id)=>customerProfile(getDb(),id))
ipcMain.handle('customers:create',(_,d)=>createCustomer(getDb(),d))
ipcMain.handle('customers:update',(_,{id,data})=>updateCustomer(getDb(),id,data))
ipcMain.handle('customers:deletePreview',(_,id)=>deletionPreview(getDb(),'customer',id))
ipcMain.handle('customers:remove',(_,id)=>removeEntity(getDb(),'customer',id,{unlink:file=>fs.unlinkSync(file)}))
ipcMain.handle('vehicles:list',(_,customerId)=>customerId?getDb().prepare('SELECT * FROM vehicles WHERE customer_id=? ORDER BY created_at DESC').all(customerId):getDb().prepare(`SELECT v.*,c.name customer FROM vehicles v LEFT JOIN customers c ON c.id=v.customer_id ORDER BY v.created_at DESC`).all())
ipcMain.handle('vehicles:create',(_,d)=>createVehicle(getDb(),d))
ipcMain.handle('vehicles:update',(_,{id,data})=>updateVehicle(getDb(),id,data))
ipcMain.handle('vehicles:deletePreview',(_,id)=>deletionPreview(getDb(),'vehicle',id))
ipcMain.handle('vehicles:remove',(_,id)=>removeEntity(getDb(),'vehicle',id,{unlink:file=>fs.unlinkSync(file)}))
ipcMain.handle('vehicles:history',(_,id)=>getDb().prepare(`${orderSelect} WHERE o.vehicle_id=? ORDER BY o.opened_at DESC`).all(id))

// --- 0.33 DEV: Vehicle Intelligence 2.0 -----------------------------------
function attachVehicleServiceText(db,vehicleId,orders){
  const rows=db.prepare(`SELECT i.order_id,GROUP_CONCAT(COALESCE(NULLIF(i.work_name,''),i.name),' | ') service_text
    FROM order_items i JOIN orders o ON o.id=i.order_id
    WHERE o.vehicle_id=? AND i.kind='ROBOCIZNA'
    GROUP BY i.order_id`).all(vehicleId)
  const textByOrder=new Map(rows.map(row=>[Number(row.order_id),row.service_text||'']))
  return orders.map(order=>({...order,service_text:textByOrder.get(Number(order.id))||''}))
}
function vehicleHealthData(id){
  const db=getDb(),vehicle=db.prepare('SELECT * FROM vehicles WHERE id=?').get(id)
  if(!vehicle)return null
  const orders=attachVehicleServiceText(db,id,db.prepare('SELECT * FROM orders WHERE vehicle_id=? ORDER BY opened_at DESC').all(id))
  const findings=db.prepare('SELECT * FROM vehicle_findings WHERE vehicle_id=? AND deleted_at IS NULL').all(id)
  const reminders=db.prepare('SELECT * FROM service_reminders_v2 WHERE vehicle_id=? AND deleted_at IS NULL').all(id)
  const diagnostics=db.prepare('SELECT d.*,o.title,o.complaint,o.status,o.opened_at FROM diagnostics d JOIN orders o ON o.id=d.order_id WHERE o.vehicle_id=? AND d.deleted_at IS NULL ORDER BY o.opened_at DESC').all(id)
  return{vehicle,orders,findings,reminders,diagnostics,health:buildVehicleHealth({vehicle,orders,findings,reminders,diagnostics})}
}
ipcMain.handle('vehicleHealth:get',(_,id)=>vehicleHealthData(id)?.health||null)
ipcMain.handle('vehicles:exportHistory',async(_,id)=>{
  const db=getDb(),vehicle=db.prepare('SELECT * FROM vehicles WHERE id=?').get(id)
  if(!vehicle)throw new Error('Nie znaleziono pojazdu.')
  const {renderVehicleHistory,safeFilename}=require('../shared/vehicle-history-report.cjs')
  const orders=db.prepare('SELECT id,title,status,opened_at,closed_at,archived_at FROM orders WHERE vehicle_id=? ORDER BY opened_at DESC').all(id)
  const {works}=vehicleHistoryDetails(db,id)
  const {filePath,canceled}=await dialog.showSaveDialog({defaultPath:safeFilename(vehicle),filters:[{name:'PDF',extensions:['pdf']}]})
  if(canceled||!filePath)return{canceled:true}
  const temp=path.join(app.getPath('temp'),`autologika-history-${process.pid}-${crypto.randomBytes(8).toString('hex')}.html`)
  const window=new BrowserWindow({show:false,webPreferences:{sandbox:true,javascript:false}})
  try{
    fs.writeFileSync(temp,renderVehicleHistory({vehicle,orders,works}),'utf8')
    await window.loadFile(temp)
    const pdf=await window.webContents.printToPDF({printBackground:true,pageSize:'A4',preferCSSPageSize:true})
    fs.writeFileSync(filePath,pdf)
    return{canceled:false,filePath}
  }finally{if(!window.isDestroyed())window.destroy();try{fs.unlinkSync(temp)}catch{}}
})
ipcMain.handle('vehicles:profile',(_,id)=>{
  const db=getDb()
  const vehicle=db.prepare(`SELECT v.*,c.name customer,c.phone,c.email FROM vehicles v LEFT JOIN customers c ON c.id=v.customer_id WHERE v.id=?`).get(id)
  if(!vehicle)return null
  const orders=attachVehicleServiceText(db,id,db.prepare(`${orderSelect} WHERE o.vehicle_id=? ORDER BY o.opened_at DESC`).all(id))
  const findings=db.prepare(`SELECT * FROM vehicle_findings WHERE vehicle_id=? AND deleted_at IS NULL ORDER BY CASE status WHEN 'OPEN' THEN 0 WHEN 'MONITOR' THEN 1 ELSE 2 END,CASE severity WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END,created_at DESC`).all(id)
  const reminders=db.prepare(`SELECT * FROM service_reminders_v2 WHERE vehicle_id=? AND deleted_at IS NULL ORDER BY CASE status WHEN 'OPEN' THEN 0 ELSE 1 END,due_date,due_mileage`).all(id)
  const diagnostics=db.prepare(`SELECT d.*,o.opened_at,o.id order_id,o.title FROM diagnostics d JOIN orders o ON o.id=d.order_id WHERE o.vehicle_id=? AND d.deleted_at IS NULL ORDER BY o.opened_at DESC LIMIT 20`).all(id)
  const tech=db.prepare(`SELECT COUNT(*) total,SUM(CASE WHEN verified=1 THEN 1 ELSE 0 END) verified FROM technical_data_entries WHERE deleted_at IS NULL AND (vehicle_id=? OR (make=? AND engine_code!='' AND engine_code=?))`).get(id,vehicle.make||'',vehicle.engine_code||'')
  const totals=orders.reduce((a,o)=>{a.revenue+=Number(o.total||0);a.contribution+=Number(o.contribution||0);return a},{revenue:0,contribution:0})
  const history=vehicleHistoryDetails(db,id)
  return {vehicle,orders,findings,reminders,diagnostics,...history,health:buildVehicleHealth({vehicle,orders,findings,reminders,diagnostics}),tech:{total:Number(tech?.total||0),verified:Number(tech?.verified||0)},totals}
})
ipcMain.handle('vehicleFindings:list',(_,vehicleId)=>getDb().prepare(`SELECT * FROM vehicle_findings WHERE vehicle_id=? AND deleted_at IS NULL ORDER BY CASE status WHEN 'OPEN' THEN 0 WHEN 'MONITOR' THEN 1 ELSE 2 END,created_at DESC`).all(vehicleId))
ipcMain.handle('vehicleFindings:create',(_,{vehicleId,orderId,data})=>{const r=getDb().prepare(`INSERT INTO vehicle_findings(vehicle_id,source_order_id,category,title,details,severity,status,due_date,due_mileage) VALUES (?,?,?,?,?,?,?,?,?)`).run(vehicleId,orderId||null,data.category||'USTERKA',data.title,data.details||'',data.severity||'INFO',data.status||'OPEN',data.due_date||null,data.due_mileage||null);return{id:Number(r.lastInsertRowid)}})
ipcMain.handle('vehicleFindings:setStatus',(_,{id,status})=>{getDb().prepare(`UPDATE vehicle_findings SET status=?,resolved_at=CASE WHEN ?='RESOLVED' THEN CURRENT_TIMESTAMP ELSE NULL END WHERE id=?`).run(status,status,id);return true})

ipcMain.handle('orders:list',(_,status='')=>{const db=getDb();if(status==='ACTIVE')return db.prepare(`${orderSelect} WHERE o.archived_at IS NULL AND o.status!='WYDANE' ORDER BY o.opened_at DESC`).all();if(status==='ARCHIVE')return db.prepare(`${orderSelect} WHERE o.archived_at IS NOT NULL OR o.status='WYDANE' ORDER BY COALESCE(o.archived_at,o.closed_at,o.opened_at) DESC`).all();return status?db.prepare(`${orderSelect} WHERE o.status=? AND o.archived_at IS NULL ORDER BY o.opened_at DESC`).all(status):db.prepare(`${orderSelect} WHERE o.archived_at IS NULL AND o.status!='WYDANE' ORDER BY o.opened_at DESC`).all()})
ipcMain.handle('orders:get',(_,id)=>getDb().prepare(`${orderSelect} WHERE o.id=?`).get(id))
ipcMain.handle('orders:create',(_,d)=>{const result=getDb().transaction(()=>insertOrder(getDb(),Number(d.vehicle_id),d,d.allow_duplicate===true))();return{id:result.order_id,...result}})
ipcMain.handle('orders:createComplete',(_,payload)=>createOrderBundle(getDb(),payload))
ipcMain.handle('orders:archive',(_event,id)=>archiveOrder(getDb(),id))
ipcMain.handle('orders:restore',(_event,{id,note})=>reopenOrder(getDb(),id,note))
ipcMain.handle('orders:deletePreview',(_event,id)=>deletionPreview(getDb(),'order',id))
ipcMain.handle('orders:remove',(_event,id)=>removeEntity(getDb(),'order',id,{unlink:file=>fs.unlinkSync(file)}))
ipcMain.handle('intake:create',(_,d)=>{
  const db=getDb()
  const tx=db.transaction(()=>{
    const phone=String(d.customer_phone||'').trim(), vin=String(d.vin||'').trim().toUpperCase(), plate=String(d.plate||'').trim().toUpperCase()
    const selectedCustomerId=Number(d.customer_id)||0,selectedVehicleId=Number(d.vehicle_id)||0
    let customer=selectedCustomerId?db.prepare('SELECT * FROM customers WHERE id=?').get(selectedCustomerId):null
    if(selectedCustomerId&&!customer)throw new Error('Wybrany klient nie istnieje już w kartotece. Odśwież listę i wybierz go ponownie.')
    if(!customer&&phone)customer=db.prepare("SELECT * FROM customers WHERE REPLACE(REPLACE(phone,' ',''),'-','')=? ORDER BY id DESC LIMIT 1").get(phone.replace(/[ -]/g,''))
    let createdCustomer=false
    if(!customer){
      const cr=db.prepare('INSERT INTO customers(name,phone,email,company,notes) VALUES (?,?,?,?,?)').run(d.customer_name||'Klient',phone,d.customer_email||'',d.company||'',d.customer_notes||'')
      customer={id:cr.lastInsertRowid}
      createdCustomer=true
    }
    let vehicle=selectedVehicleId?db.prepare('SELECT * FROM vehicles WHERE id=?').get(selectedVehicleId):null
    if(selectedVehicleId&&!vehicle)throw new Error('Wybrany pojazd nie istnieje już w kartotece. Odśwież listę i wybierz go ponownie.')
    if(!vehicle&&vin) vehicle=db.prepare('SELECT * FROM vehicles WHERE UPPER(vin)=? LIMIT 1').get(vin)
    if(!vehicle && plate) vehicle=db.prepare('SELECT * FROM vehicles WHERE customer_id=? AND UPPER(plate)=? ORDER BY id DESC LIMIT 1').get(customer.id,plate)
    if(vehicle&&Number(vehicle.customer_id)!==Number(customer.id)){
      if(createdCustomer)throw new Error('Pojazd o tym VIN-ie lub numerze rejestracyjnym istnieje już w kartotece. Wybierz zapisany pojazd i jego właściciela zamiast tworzyć nowego klienta.')
      throw new Error('Wybrany pojazd nie należy do wskazanego klienta.')
    }
    if(!vehicle){
      const vr=db.prepare('INSERT INTO vehicles(customer_id,plate,vin,make,model,generation,year,engine,power_hp,engine_code,mileage,notes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(customer.id,plate,vin,d.make||'',d.model||'',d.generation||'',d.year||null,d.engine||'',+d.power_hp||null,d.engine_code||'',+d.mileage||0,d.vehicle_notes||'')
      vehicle={id:vr.lastInsertRowid}
    } else {
      const suppliedMileage=Number(d.mileage)||0,storedMileage=Number(vehicle.mileage)||0
      if(suppliedMileage>0&&suppliedMileage<storedMileage)throw new Error(`Przebieg nie może być niższy niż zapisane ${storedMileage.toLocaleString('pl-PL')} km.`)
      db.prepare(`UPDATE vehicles SET plate=COALESCE(NULLIF(?,''),plate),vin=COALESCE(NULLIF(?,''),vin),make=COALESCE(NULLIF(?,''),make),model=COALESCE(NULLIF(?,''),model),generation=COALESCE(NULLIF(?,''),generation),year=COALESCE(?,year),engine=COALESCE(NULLIF(?,''),engine),power_hp=COALESCE(?,power_hp),engine_code=COALESCE(NULLIF(?,''),engine_code),mileage=CASE WHEN ?>0 THEN ? ELSE mileage END WHERE id=?`)
        .run(plate,vin,d.make||'',d.model||'',d.generation||'',d.year||null,d.engine||'',+d.power_hp||null,d.engine_code||'',suppliedMileage,suppliedMileage,vehicle.id)
    }
    const order=insertOrder(db,vehicle.id,d,d.allow_duplicate===true)
    return {...order,customer_id:Number(customer.id)}
  })
  return tx()
})

ipcMain.handle('orders:updateStatus',(_,{id,status})=>{
  return updateOrderStatus(getDb(),id,status)
})
ipcMain.handle('orders:updateWait',(_,{id,waitState})=>{
  return updateOrderWait(getDb(),id,waitState)
})
ipcMain.handle('orders:updateDetails',(_,{id,data})=>updateOrderDetails(getDb(),id,data))

ipcMain.handle('orders:updateFinancials',(_,{id,data})=>{const db=getDb();return db.transaction(()=>{requireEditableOrder(db,id);const values=['labor_hours','labor_rate','parts_cost','parts_sale','other_cost','other_sale','discount','diagnosis_fee'].map(key=>Number(data[key]||0));if(values.some(value=>!Number.isFinite(value)||value<0))throw new Error('Wartości finansowe muszą być liczbami nieujemnymi.');db.prepare(`UPDATE orders SET labor_hours=?,labor_rate=?,parts_cost=?,parts_sale=?,other_cost=?,other_sale=?,discount=?,diagnosis_fee=? WHERE id=?`).run(...values,id);db.prepare('INSERT INTO order_events(order_id,event_type,title,details) VALUES (?,?,?,?)').run(id,'FINANCIALS','Zmieniono parametry finansowe zlecenia',`Robocizna ${values[0].toFixed(2)} h × ${formatMoney(values[1])} · rabat ${formatMoney(values[6])} · diagnostyka ${formatMoney(values[7])}`);return true})()})
ipcMain.handle('orders:updateFinalPrice',(_,{id,price,note})=>{
  const db=getDb(),order=db.prepare('SELECT final_price FROM orders WHERE id=?').get(id)
  if(!order)throw new Error('Zlecenie nie istnieje.')
  requireEditableOrder(db,id)
  const change=finalPriceChange({previous:order.final_price,next:price,note})
  db.transaction(()=>{
    db.prepare('UPDATE orders SET final_price=?,final_price_note=?,final_price_updated_at=CURRENT_TIMESTAMP WHERE id=?').run(change.after,change.after===null?'':change.note,id)
    const before=change.before===null?'wyliczenie automatyczne':`${formatMoney(change.before)}`,after=change.after===null?'wyliczenie automatyczne':`${formatMoney(change.after)}`
    db.prepare('INSERT INTO order_events(order_id,event_type,title,details) VALUES (?,?,?,?)').run(id,'FINAL_PRICE','Zmiana ceny końcowej',`${before} → ${after}${change.note?` · ${change.note}`:''}`)
  })()
  syncCloseoutAutomation(id)
  return {ok:true}
})
ipcMain.handle('orders:notesGet',(_,id)=>getDb().prepare('SELECT * FROM order_notes WHERE order_id=?').get(id)||{order_id:id,intake_notes:'',release_notes:'',qc_notes:''})
ipcMain.handle('orders:notesSave',(_,{id,data})=>{const db=getDb();requireEditableOrder(db,id);db.prepare(`INSERT INTO order_notes(order_id,intake_notes,release_notes,qc_notes,updated_at) VALUES (?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(order_id) DO UPDATE SET intake_notes=excluded.intake_notes,release_notes=excluded.release_notes,qc_notes=excluded.qc_notes,updated_at=CURRENT_TIMESTAMP`).run(id,data.intake_notes||'',data.release_notes||'',data.qc_notes||'');return true})

ipcMain.handle('items:list',(_,orderId)=>getDb().prepare('SELECT * FROM order_items WHERE order_id=? ORDER BY id DESC').all(orderId))
ipcMain.handle('items:create',(_,{orderId,data})=>createOrderItem(getDb(),orderId,data))
ipcMain.handle('items:remove',(_,id)=>removeOrderItem(getDb(),id).removed)
ipcMain.handle('items:update',(_,{id,data})=>updateOrderItem(getDb(),id,data))
ipcMain.handle('items:updateDescription',(_,{id,description})=>updateOrderItemDescription(getDb(),id,description))

ipcMain.handle('diagnostics:get',(_,orderId)=>getDb().prepare('SELECT * FROM diagnostics WHERE order_id=? ORDER BY id DESC LIMIT 1').get(orderId)||null)
ipcMain.handle('diagnostics:save',(_,{orderId,data})=>{const db=getDb();requireEditableOrder(db,orderId);const ex=db.prepare('SELECT id FROM diagnostics WHERE order_id=?').get(orderId);if(ex)db.prepare(`UPDATE diagnostics SET symptom_confirmed=?,dtcs=?,measurements=?,hypothesis=?,conclusion=?,recommendation=?,time_hours=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(data.symptom_confirmed||'',data.dtcs||'',data.measurements||'',data.hypothesis||'',data.conclusion||'',data.recommendation||'',+data.time_hours||0,ex.id);else db.prepare(`INSERT INTO diagnostics(order_id,symptom_confirmed,dtcs,measurements,hypothesis,conclusion,recommendation,time_hours) VALUES (?,?,?,?,?,?,?,?)`).run(orderId,data.symptom_confirmed||'',data.dtcs||'',data.measurements||'',data.hypothesis||'',data.conclusion||'',data.recommendation||'',+data.time_hours||0);return true})

ipcMain.handle('appointments:list',(_,{from,to})=>listAppointments(getDb(),from,to))
ipcMain.handle('appointments:create',(_,d)=>createAppointment(getDb(),d))
ipcMain.handle('appointments:update',(_,{id,data})=>updateAppointment(getDb(),id,data))
ipcMain.handle('appointments:remove',(_,id)=>removeAppointment(getDb(),id))
ipcMain.handle('resources:list',()=>listResources(getDb()))
ipcMain.handle('resources:create',(_,data)=>createResource(getDb(),data))
ipcMain.handle('resources:update',(_,{id,data})=>updateResource(getDb(),id,data))
ipcMain.handle('resources:unavailabilityList',(_,{resourceId,from,to})=>listUnavailability(getDb(),resourceId,from,to))
ipcMain.handle('resources:unavailabilityCreate',(_,data)=>createUnavailability(getDb(),data))
ipcMain.handle('resources:unavailabilityRemove',(_,id)=>removeUnavailability(getDb(),id))

ipcMain.handle('knowledge:list',(_,q='')=>getDb().prepare(`SELECT * FROM knowledge_cases WHERE symptom LIKE ? OR COALESCE(dtcs,'') LIKE ? OR COALESCE(tags,'') LIKE ? OR COALESCE(vehicle,'') LIKE ? ORDER BY created_at DESC`).all(`%${q}%`,`%${q}%`,`%${q}%`,`%${q}%`))
ipcMain.handle('knowledge:create',(_,d)=>{const r=getDb().prepare('INSERT INTO knowledge_cases(vehicle,engine,symptom,dtcs,measurements,cause,solution,tags,source_order_id) VALUES (?,?,?,?,?,?,?,?,?)').run(d.vehicle||'',d.engine||'',d.symptom,d.dtcs||'',d.measurements||'',d.cause||'',d.solution||'',d.tags||'',d.source_order_id||null);return{id:r.lastInsertRowid}})
ipcMain.handle('knowledge:fromOrder',(_,orderId)=>{const db=getDb();const o=db.prepare(`${orderSelect} WHERE o.id=?`).get(orderId);const d=db.prepare('SELECT * FROM diagnostics WHERE order_id=? ORDER BY id DESC LIMIT 1').get(orderId);if(!o||!d)return{ok:false,error:'Brak zlecenia lub diagnostyki'};const r=db.prepare('INSERT INTO knowledge_cases(vehicle,engine,symptom,dtcs,measurements,cause,solution,tags,source_order_id) VALUES (?,?,?,?,?,?,?,?,?)').run(`${o.make} ${o.model}`,o.engine||'',o.complaint||o.title,d.dtcs||'',d.measurements||'',d.conclusion||d.symptom_confirmed||'',d.recommendation||'',o.make||'',orderId);return{ok:true,id:r.lastInsertRowid}})

ipcMain.handle('reminders:list',()=>listServiceReminders(getDb()))
ipcMain.handle('reminders:create',(_,d)=>createServiceReminder(getDb(),{vehicleId:d.vehicle_id,data:d}))
ipcMain.handle('reminders:done',(_,id)=>setServiceReminderStatus(getDb(),id,'DONE'))
ipcMain.handle('reminders:reopen',(_,id)=>setServiceReminderStatus(getDb(),id,'OPEN'))

ipcMain.handle('worklog:list',(_,orderId)=>getDb().prepare('SELECT * FROM work_logs WHERE order_id=? ORDER BY started_at DESC').all(orderId))
ipcMain.handle('worklog:active',()=>getDb().prepare(`SELECT w.*,o.title,v.plate,v.make,v.model FROM work_logs w JOIN orders o ON o.id=w.order_id JOIN vehicles v ON v.id=o.vehicle_id WHERE w.ended_at IS NULL ORDER BY w.started_at DESC`).all())
ipcMain.handle('worklog:start',(_,{orderId,note})=>{const db=getDb();try{requireEditableOrder(db,orderId)}catch(error){return{ok:false,error:error.message}}const active=db.prepare("SELECT id FROM work_logs WHERE worker='Właściciel' AND ended_at IS NULL").get();if(active)return{ok:false,error:'Najpierw zatrzymaj aktywny licznik czasu.'};const r=db.prepare('INSERT INTO work_logs(order_id,worker,note) VALUES (?,?,?)').run(orderId,'Właściciel',note||'');return{ok:true,id:r.lastInsertRowid}})
ipcMain.handle('worklog:stop',(_,id)=>stopWorkLog(getDb(),id).stopped)

ipcMain.handle('quotes:get',(_,orderId)=>{
  const db=getDb();let q=db.prepare("SELECT * FROM quotes WHERE order_id=? AND status='ROBOCZA' ORDER BY id DESC LIMIT 1").get(orderId)
  if(!q)q=db.prepare("SELECT * FROM quotes WHERE order_id=? ORDER BY id DESC LIMIT 1").get(orderId)
  if(!q){requireEditableOrder(db,orderId);const r=db.prepare("INSERT INTO quotes(order_id,status) VALUES (?,'ROBOCZA')").run(orderId);q=db.prepare('SELECT * FROM quotes WHERE id=?').get(r.lastInsertRowid)}
  const items=db.prepare('SELECT * FROM quote_items WHERE quote_id=? ORDER BY id').all(q.id)
  const total=items.reduce((s,x)=>s+(x.kind==='ROBOCIZNA'?Number(x.labor_hours)*Number(x.labor_rate):Number(x.qty)*Number(x.unit_price)),0)
  const cost=items.reduce((s,x)=>s+(x.kind==='ROBOCIZNA'?0:Number(x.qty)*Number(x.unit_cost)),0)
  const approval=findQuoteApproval(db,orderId,q.id)
  return{...q,items,total,cost,margin:total-cost,approval:approval||null}
})
ipcMain.handle('quotes:importOrder',(_,orderId)=>{const db=getDb();return withQuoteHistory(db,{orderId,action:'Import zakresu zlecenia'},()=>{
  requireEditableOrder(db,orderId)
  return db.transaction(()=>{
    let quote=db.prepare("SELECT * FROM quotes WHERE order_id=? AND status='ROBOCZA' ORDER BY id DESC LIMIT 1").get(orderId)
    if(quote){
      const approval=findQuoteApproval(db,orderId,quote.id)
      if(approval?.status==='PENDING')throw new Error('Bieżąca wycena czeka na decyzję klienta i jest zamrożona.')
      if(approval?.status==='APPROVED')materializeApprovedQuote(db,quote.id)
      else if(approval)db.prepare("UPDATE quotes SET status='ZAMKNIETA' WHERE id=?").run(quote.id)
      if(approval)quote=null
    }
    if(!quote){
      const created=db.prepare("INSERT INTO quotes(order_id,status,source_type) VALUES (?,'ROBOCZA','ORDER_SNAPSHOT')").run(orderId)
      quote=db.prepare('SELECT * FROM quotes WHERE id=?').get(created.lastInsertRowid)
    }
    db.prepare('DELETE FROM quote_items WHERE quote_id=?').run(quote.id)
    return replaceQuoteWithOrderSnapshot(db,quote)
  })()
})})
ipcMain.handle('quotes:addItem',(_,{orderId,data})=>{const db=getDb();return withQuoteHistory(db,{orderId,action:'Dodano pozycję wyceny'},()=>{
  requireEditableOrder(db,orderId)
  let quote=db.prepare("SELECT * FROM quotes WHERE order_id=? AND status='ROBOCZA' ORDER BY id DESC LIMIT 1").get(orderId)
  if(!quote){const created=db.prepare("INSERT INTO quotes(order_id,status) VALUES (?,'ROBOCZA')").run(orderId);quote=db.prepare('SELECT * FROM quotes WHERE id=?').get(created.lastInsertRowid)}
  assertQuoteEditable(db,quote)
  if(quote.source_type==='ORDER_SNAPSHOT')throw new Error('Pozycje tej wyceny pochodzą ze zlecenia. Edytuj je w sekcji prac lub części i ponownie zaimportuj zakres.')
  const kind=data.kind||'CZESC'
  const qty=kind==='CZESC'?wholePartQuantity(data.qty||1):Number(data.qty||1)
  let price=Number(data.unit_price||0)
  if(kind==='CZESC'&&data.unit_price==null)price=Math.round(Number(data.unit_cost||0)*(1+partMarkup(Number(data.unit_cost||0)))*100)/100
  const hours=Number(data.labor_hours||0),total=kind==='ROBOCIZNA'?hours*Number(data.labor_rate||0):qty*price
  if(!String(data.name||'').trim()||![qty,hours,price,Number(data.labor_rate||0),Number(data.unit_cost||0)].every(n=>Number.isFinite(n)&&n>=0)||qty<=0||(kind==='ROBOCIZNA'&&hours<=0))throw new Error('Nieprawidlowe dane pozycji wyceny.')
  const created=db.prepare(`INSERT INTO quote_items(
    quote_id,kind,name,qty,unit_cost,unit_price,labor_hours,labor_rate,notes,
    catalog_work_id,catalog_variant_id,work_name,variant_name,customer_description,technical_description,hours_snapshot,price_snapshot,
    part_no,oe_number,inventory_part_id,supplier_name,barcode,brand,vehicle_fitment,cross_numbers,lookup_source,lookup_url
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    quote.id,kind,data.name,qty,Number(data.unit_cost||0),price,hours,Number(data.labor_rate||0),data.notes||data.customer_description||'',
    data.catalog_work_id||null,data.catalog_variant_id||null,data.work_name||null,data.variant_name||null,data.customer_description||data.notes||'',data.technical_description||'',hours,total,
    data.part_no||'',data.oe_number||'',data.inventory_part_id||null,data.supplier_name||'',normalizeBarcode(data.barcode||''),data.brand||'',data.vehicle_fitment||'',data.cross_numbers||'',data.lookup_source||'',data.lookup_url||''
  )
  return{id:created.lastInsertRowid,recommendedPrice:price}
})})
ipcMain.handle('quotes:updateItem',(_,{id,data})=>{const db=getDb();return withQuoteHistory(db,{itemId:id,action:'Zmieniono pozycję wyceny'},()=>{
  const item=db.prepare('SELECT * FROM quote_items WHERE id=?').get(Number(id))
  if(!item)throw new Error('Pozycja wyceny nie istnieje.')
  const quote=db.prepare('SELECT * FROM quotes WHERE id=?').get(item.quote_id)
  if(!quote)throw new Error('Wycena nie istnieje.')
  requireEditableOrder(db,quote.order_id);assertQuoteEditable(db,quote)
  if(quote.source_type==='ORDER_SNAPSHOT')throw new Error('Pozycje tej wyceny pochodzą ze zlecenia. Edytuj je w sekcji prac lub części i ponownie zaimportuj zakres.')
  const kind=item.kind,name=String(data.name||'').trim()
  if(!name)throw new Error('Nazwa pozycji jest wymagana.')
  const qty=kind==='ROBOCIZNA'?Number(data.qty||item.qty||1):Number(data.qty)
  const hours=kind==='ROBOCIZNA'?Number(data.labor_hours):Number(data.labor_hours||0)
  const rate=Number(data.labor_rate||0),cost=Number(data.unit_cost||0),price=Number(data.unit_price||0)
  if(![qty,hours,rate,cost,price].every(Number.isFinite)||rate<0||cost<0||price<0)throw new Error('Ilość, czas i ceny muszą być poprawnymi wartościami.')
  if((kind==='ROBOCIZNA'&&hours<=0)||(kind!=='ROBOCIZNA'&&qty<=0))throw new Error('Ilość lub czas pracy musi być większy od zera.')
  if(kind==='CZESC')wholePartQuantity(qty)
  const total=kind==='ROBOCIZNA'?hours*rate:qty*price
  db.prepare(`UPDATE quote_items SET name=?,qty=?,unit_cost=?,unit_price=?,labor_hours=?,labor_rate=?,notes=?,customer_description=?,technical_description=?,hours_snapshot=?,price_snapshot=?,part_no=?,oe_number=?,inventory_part_id=?,supplier_name=?,barcode=?,brand=?,vehicle_fitment=?,cross_numbers=?,lookup_source=?,lookup_url=? WHERE id=?`).run(
    name,qty,cost,price,hours,rate,data.notes||data.customer_description||'',data.customer_description||data.notes||'',data.technical_description||item.technical_description||'',hours,total,
    data.part_no||'',data.oe_number||'',data.inventory_part_id||null,data.supplier_name||'',normalizeBarcode(data.barcode||''),data.brand||'',data.vehicle_fitment||'',data.cross_numbers||'',data.lookup_source||'',data.lookup_url||'',item.id
  )
  return{ok:true,id:item.id,total}
})})
ipcMain.handle('quotes:removeItem',(_,id)=>{const db=getDb();return withQuoteHistory(db,{itemId:id,action:'Usunięto pozycję wyceny'},()=>{const item=db.prepare('SELECT * FROM quote_items WHERE id=?').get(id);if(!item)return true;const quote=db.prepare('SELECT * FROM quotes WHERE id=?').get(item.quote_id);requireEditableOrder(db,quote.order_id);assertQuoteEditable(db,quote);if(quote.source_type==='ORDER_SNAPSHOT')throw new Error('Pozycje tej wyceny pochodzą ze zlecenia. Usuń je w sekcji prac lub części i ponownie zaimportuj zakres.');db.prepare('DELETE FROM quote_items WHERE id=?').run(id);return true})})
ipcMain.handle('quotes:requestApproval',(_,id)=>{
  const db=getDb(); const q=db.prepare('SELECT * FROM quotes WHERE id=?').get(id); if(!q)return{ok:false}
  const existing=findQuoteApproval(db,q.order_id,id);if(existing)return{ok:true,approvalId:existing.id,total:Number(existing.amount||0),already:true}
  requireEditableOrder(db,q.order_id)
  assertQuoteEditable(db,q)
  const items=db.prepare('SELECT * FROM quote_items WHERE quote_id=? ORDER BY id').all(id)
  if(!items.length)return{ok:false,reason:'EMPTY_QUOTE'}
  const total=items.reduce((s,x)=>s+(x.kind==='ROBOCIZNA'?Number(x.labor_hours)*Number(x.labor_rate):Number(x.qty)*Number(x.unit_price)),0)
  const summary=items.slice(0,5).map(x=>x.name).join(', ')+(items.length>5?` +${items.length-5}`:'')
  const scope=`Wycena #${id} · ${summary||'zakres naprawy'}`
  const r=db.prepare(`INSERT INTO approvals(order_id,status,amount,scope,channel,note) VALUES (?,'PENDING',?,?,?,?)`).run(q.order_id,total,scope,'SMS',`Kosztorys ${items.length} pozycji`)
  if(typeof snapshotEstimate==='function'&&db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='repair_estimate_snapshots'").get())snapshotEstimate(db,{orderId:q.order_id,quoteId:id,status:'SENT'})
  db.prepare(`UPDATE orders SET status='AKCEPTACJA',wait_state='DECYZJA' WHERE id=?`).run(q.order_id)
  db.prepare(`INSERT INTO order_events(order_id,event_type,title,details) VALUES (?,?,?,?)`).run(q.order_id,'APPROVAL','Wycena wysłana do akceptacji',`${formatMoney(total)} · ${scope}`)
  return{ok:true,approvalId:r.lastInsertRowid,total}
})
ipcMain.handle('quotes:accept',(_,id)=>{
  const db=getDb(),quote=db.prepare('SELECT * FROM quotes WHERE id=?').get(id)
  if(!quote)return{ok:false}
  if(quote.status==='ZAAKCEPTOWANA')return{ok:true,already:true}
  requireEditableOrder(db,quote.order_id)
  const approval=findQuoteApproval(db,quote.order_id,id)
  if(!approval||approval.status!=='APPROVED')return{ok:false,reason:'APPROVAL_REQUIRED'}
  assertApprovalQuoteAmount(db,approval)
  const result=db.transaction(()=>materializeApprovedQuote(db,id))()
  return result
})
ipcMain.handle('attachments:list',(_,orderId)=>getDb().prepare("SELECT id,order_id,name,file_path,mime,storage_path,size_bytes,sha256,category,cloud_id,updated_at,created_at FROM attachments WHERE order_id=? AND deleted_at IS NULL ORDER BY created_at DESC").all(orderId))
const attachmentThumbnailCache=new Map()
ipcMain.handle('attachments:thumbnail',async(_,payload={})=>{
 const id=Number(payload.id),maxSize=Math.max(64,Math.min(800,Math.round(Number(payload.options?.maxSize)||320)))
 if(!Number.isSafeInteger(id)||id<1)return null
 const db=getDb(),row=db.prepare("SELECT id,order_id,name,mime,file_path,sha256,updated_at FROM attachments WHERE id=? AND deleted_at IS NULL").get(id)
 if(!row||!String(row.mime||'').toLowerCase().startsWith('image/'))return null
 try{
  const source=row.file_path&&fs.existsSync(row.file_path)?row.file_path:await cloudSync.ensureAttachmentLocal(id)
  const key=`${id}:${row.sha256||row.updated_at||row.file_path}:${maxSize}`,cached=attachmentThumbnailCache.get(key)
  if(cached){attachmentThumbnailCache.delete(key);attachmentThumbnailCache.set(key,cached);return cached}
  const image=nativeImage.createFromPath(source)
  if(image.isEmpty())return null
  const thumb=image.resize({width:maxSize,quality:'good'}),size=thumb.getSize()
  if(!size.width||!size.height)return null
  const result={id:row.id,src:thumb.toDataURL(),width:size.width,height:size.height}
  attachmentThumbnailCache.set(key,result)
  while(attachmentThumbnailCache.size>100)attachmentThumbnailCache.delete(attachmentThumbnailCache.keys().next().value)
  return result
 }catch{return null}
})
ipcMain.handle('attachments:pick',async(_,{orderId,category='PRZYJECIE'}={})=>{const r=await dialog.showOpenDialog({properties:['openFile','multiSelections'],filters:[{name:'Zdjęcia i PDF',extensions:['jpg','jpeg','png','webp','heic','pdf']}]});if(r.canceled)return[];const db=getDb();const dir=path.join(app.getPath('userData'),'attachments',String(orderId));fs.mkdirSync(dir,{recursive:true});const out=[];for(const src of r.filePaths){const ext=path.extname(src).toLowerCase();const name=path.basename(src);const dst=path.join(dir,`${Date.now()}-${crypto.randomBytes(3).toString('hex')}${ext}`);fs.copyFileSync(src,dst);const buf=fs.readFileSync(dst);const mime=ext==='.pdf'?'application/pdf':`image/${ext.replace('.','').replace('jpg','jpeg')}`;const rr=db.prepare('INSERT INTO attachments(order_id,name,file_path,mime,size_bytes,sha256,category) VALUES (?,?,?,?,?,?,?)').run(orderId,name,dst,mime,buf.length,crypto.createHash('sha256').update(buf).digest('hex'),category);out.push({id:rr.lastInsertRowid,name,file_path:dst,category})}return out})
ipcMain.handle('attachments:remove',(_,id)=>{const db=getDb();const a=db.prepare('SELECT * FROM attachments WHERE id=?').get(id);if(a){try{if(a.file_path)fs.unlinkSync(a.file_path)}catch{}db.prepare("UPDATE attachments SET file_path='',deleted_at=CURRENT_TIMESTAMP WHERE id=?").run(id)}return true})
ipcMain.handle('attachments:open',async(_,id)=>{const filePath=await cloudSync.ensureAttachmentLocal(id);const result=await shell.openPath(filePath);if(result)throw new Error(result);return true})

let protocolLogoCache
function protocolLogoDataUri(){
  if(protocolLogoCache!==undefined)return protocolLogoCache
  const candidates=[
    path.join(app.getAppPath(),'dist','brand','autologika-logo.png'),
    path.join(__dirname,'..','dist','brand','autologika-logo.png'),
    path.join(__dirname,'..','public','brand','autologika-logo.png')
  ]
  const logoPath=candidates.find(candidate=>fs.existsSync(candidate))
  protocolLogoCache=logoPath?`data:image/png;base64,${fs.readFileSync(logoPath).toString('base64')}`:''
  return protocolLogoCache
}
ipcMain.handle('orders:exportPdf',async(_,{id,type='order'})=>{
  const db=getDb(),o=db.prepare(`${orderSelect} WHERE o.id=?`).get(id)
  if(!o)return{canceled:true}
  const items=db.prepare('SELECT * FROM order_items WHERE order_id=? ORDER BY id').all(id)
  const diag=db.prepare('SELECT * FROM diagnostics WHERE order_id=? ORDER BY id DESC LIMIT 1').get(id)
  const notes=db.prepare('SELECT * FROM order_notes WHERE order_id=?').get(id)
  const signature=db.prepare('SELECT * FROM signatures WHERE order_id=? ORDER BY created_at DESC,id DESC LIMIT 1').get(id)
  const qcRows=db.prepare('SELECT * FROM order_qc WHERE order_id=? AND deleted_at IS NULL ORDER BY id').all(id)
  const html=renderProtocolDocument(o,items,diag,notes,type,signature,qcRows,{logoDataUri:protocolLogoDataUri()})
  const tempHtml=path.join(app.getPath('temp'),`autologika-protocol-${process.pid}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.html`)
  const window=new BrowserWindow({show:false,webPreferences:{sandbox:true}})
  try{
    fs.writeFileSync(tempHtml,html,'utf8')
    await window.loadFile(tempHtml)
    await window.webContents.executeJavaScript("Promise.all(Array.from(document.images).map(image=>image.decode?image.decode().catch(()=>{}):Promise.resolve()))")
    const suffix=type==='intake'?'Przyjecie':type==='release'?'Wydanie':'Zlecenie'
    const {filePath,canceled}=await dialog.showSaveDialog({defaultPath:`Autologika_${suffix}_${o.id}_${o.plate||'auto'}.pdf`,filters:[{name:'PDF',extensions:['pdf']}]})
    if(canceled||!filePath)return{canceled:true}
    const pdf=await window.webContents.printToPDF({printBackground:true,pageSize:'A4',preferCSSPageSize:true})
    fs.writeFileSync(filePath,pdf)
    return{canceled:false,filePath}
  }finally{
    if(!window.isDestroyed())window.destroy()
    try{fs.unlinkSync(tempHtml)}catch{}
  }
})
ipcMain.handle('quotes:newVersion',(_,orderId)=>{const db=getDb();requireEditableOrder(db,orderId);const draft=db.prepare("SELECT * FROM quotes WHERE order_id=? AND status='ROBOCZA' ORDER BY id DESC LIMIT 1").get(orderId);if(draft){const approval=findQuoteApproval(db,orderId,draft.id);if(!approval)return{ok:true,id:draft.id,existing:true};if(approval.status==='PENDING')throw new Error('Najpierw poczekaj na decyzję klienta lub zakończ bieżącą akceptację.');db.prepare("UPDATE quotes SET status='ZAMKNIETA' WHERE id=?").run(draft.id)}const r=db.prepare("INSERT INTO quotes(order_id,status) VALUES (?,'ROBOCZA')").run(orderId);db.prepare(`INSERT INTO order_events(order_id,event_type,title,details) VALUES (?,?,?,?)`).run(orderId,'QUOTE_VERSION','Utworzono dodatkowy zakres naprawy',`Kosztorys #${r.lastInsertRowid}`);return{ok:true,id:r.lastInsertRowid}})

ipcMain.handle('system:dbPath',()=>databasePath())
ipcMain.handle('system:backup',async()=>{const {filePath,canceled}=await dialog.showSaveDialog({defaultPath:`autologika-backup-${new Date().toISOString().slice(0,10)}.db`,filters:[{name:'SQLite database',extensions:['db']}]});if(canceled||!filePath)return{canceled:true};await getDb().backup(filePath);if(!fs.existsSync(filePath)||fs.statSync(filePath).size===0)throw new Error('Kopia bazy nie została utworzona poprawnie.');return{canceled:false,filePath}})
async function autoBackupDb(){const dir=path.join(app.getPath('userData'),'backups');fs.mkdirSync(dir,{recursive:true});const day=new Date().toISOString().slice(0,10);const dst=path.join(dir,`autologika-auto-${day}.db`);if(!fs.existsSync(dst)){await getDb().backup(dst);const files=fs.readdirSync(dir).filter(x=>/^autologika-auto-\d{4}-\d{2}-\d{2}\.db$/.test(x)).sort().reverse();for(const old of files.slice(14)){try{fs.unlinkSync(path.join(dir,old))}catch{}}}return {dir,file:dst,exists:fs.existsSync(dst)}}
ipcMain.handle('system:autoBackup',()=>autoBackupDb())
ipcMain.handle('system:autoBackupStatus',()=>{const dir=path.join(app.getPath('userData'),'backups');const files=fs.existsSync(dir)?fs.readdirSync(dir).filter(x=>x.startsWith('autologika-auto-')).sort().reverse():[];return {dir,count:files.length,last:files[0]||''}})
ipcMain.handle('system:graphics',()=>{const stored=graphicsSettings.readGraphics(app.getPath('userData'));let animations=null;try{animations=systemPreferences.getAnimationSettings?.()||null}catch{}return{...stored,activeHardwareAcceleration:!gpuDisabledAtStart,restartRequired:stored.hardwareAcceleration===gpuDisabledAtStart&&process.env.AUTOLOGIKA_DISABLE_GPU==null,systemReducedMotion:Boolean(animations?.prefersReducedMotion)}})
ipcMain.handle('system:setGraphics',(_e,value={})=>graphicsSettings.writeGraphics(app.getPath('userData'),{hardwareAcceleration:value?.hardwareAcceleration!==false,autoDisabled:false,reason:''}))
ipcMain.handle('system:relaunch',()=>{app.relaunch();app.exit(0);return true})
ipcMain.handle('system:health',()=>databaseHealth(getDb(),{dbPath:databasePath(),backupDir:backupDirectory(),schemaVersion:SCHEMA_VERSION}))
ipcMain.handle('system:openBackupFolder',async()=>{const dir=backupDirectory();fs.mkdirSync(dir,{recursive:true});const error=await shell.openPath(dir);if(error)throw new Error(error);return true})

async function prepareUpdateInstall({currentVersion,targetVersion}){
  cloudSync.stopAuto()
  for(let i=0;i<50&&cloudSync.status().running;i++)await new Promise(resolve=>setTimeout(resolve,100))
  if(cloudSync.status().running)throw new Error('Synchronizacja danych nadal trwa. Spróbuj ponownie za chwilę.')
  if(mobileServer)await stopMobileServer()
  await jarvisBridge().stop()
  return createVersionBackup({currentVersion,targetVersion,kind:'BEFORE_UPDATE'})
}

// --- Autologika OS 0.4 ------------------------------------------------------
ipcMain.handle('vehicles:findByVin',(_,vin)=>getDb().prepare(`SELECT v.*,c.name customer,c.phone FROM vehicles v LEFT JOIN customers c ON c.id=v.customer_id WHERE UPPER(REPLACE(v.vin,' ',''))=? LIMIT 1`).get(String(vin||'').replace(/\s/g,'').toUpperCase())||null)

ipcMain.handle('employees:list',()=>getDb().prepare(`SELECT e.*,
  COALESCE(SUM(CASE WHEN strftime('%Y-%m',w.started_at)=strftime('%Y-%m','now','localtime') THEN COALESCE(w.duration_minutes,(julianday('now')-julianday(w.started_at))*1440) ELSE 0 END),0) minutes_month,
  COUNT(DISTINCT CASE WHEN strftime('%Y-%m',w.started_at)=strftime('%Y-%m','now','localtime') THEN w.order_id END) orders_month
  FROM employees e LEFT JOIN work_logs w ON w.employee_id=e.id GROUP BY e.id ORDER BY e.active DESC,e.name`).all())
ipcMain.handle('employees:create',(_,d)=>{const r=getDb().prepare('INSERT INTO employees(name,role,hourly_cost,active) VALUES (?,?,?,1)').run(d.name,d.role||'Mechanik',+d.hourly_cost||0);return{id:r.lastInsertRowid}})
ipcMain.handle('employees:update',(_,{id,data})=>{getDb().prepare('UPDATE employees SET name=?,role=?,hourly_cost=?,active=? WHERE id=?').run(data.name,data.role||'',+data.hourly_cost||0,data.active===false?0:1,id);return true})
ipcMain.handle('worklog:startAs',(_,{orderId,employeeId,note})=>{const db=getDb();try{requireEditableOrder(db,orderId)}catch(error){return{ok:false,error:error.message}}const emp=db.prepare('SELECT * FROM employees WHERE id=? AND active=1').get(employeeId);if(!emp)return{ok:false,error:'Nie znaleziono aktywnego pracownika.'};const active=db.prepare('SELECT id FROM work_logs WHERE employee_id=? AND ended_at IS NULL').get(employeeId);if(active)return{ok:false,error:`${emp.name} ma już aktywny licznik czasu.`};const r=db.prepare('INSERT INTO work_logs(order_id,worker,note,employee_id) VALUES (?,?,?,?)').run(orderId,emp.name,note||'',employeeId);return{ok:true,id:r.lastInsertRowid}})
ipcMain.handle('worklog:productivity',()=>getDb().prepare(`SELECT e.id,e.name,e.role,e.hourly_cost,
 COALESCE(SUM(CASE WHEN strftime('%Y-%m',w.started_at)=strftime('%Y-%m','now','localtime') THEN COALESCE(w.duration_minutes,(julianday('now')-julianday(w.started_at))*1440) ELSE 0 END),0) minutes,
 COUNT(DISTINCT CASE WHEN strftime('%Y-%m',w.started_at)=strftime('%Y-%m','now','localtime') THEN w.order_id END) jobs,
 COALESCE(SUM(CASE WHEN strftime('%Y-%m',w.started_at)=strftime('%Y-%m','now','localtime') THEN COALESCE(w.duration_minutes,(julianday('now')-julianday(w.started_at))*1440)*e.hourly_cost/60 ELSE 0 END),0) labor_cost
 FROM employees e LEFT JOIN work_logs w ON w.employee_id=e.id WHERE e.active=1 GROUP BY e.id ORDER BY minutes DESC`).all())

ipcMain.handle('suppliers:list',()=>getDb().prepare('SELECT * FROM suppliers ORDER BY name').all())
ipcMain.handle('suppliers:create',(_,d)=>{const r=getDb().prepare('INSERT INTO suppliers(name,phone,email,account_no,notes) VALUES (?,?,?,?,?)').run(d.name,d.phone||'',d.email||'',d.account_no||'',d.notes||'');return{id:r.lastInsertRowid}})

ipcMain.handle('jobParts:list',(_,filter='OTWARTE')=>{const db=getDb();let where="";if(filter==='OTWARTE')where="WHERE j.status NOT IN ('ZAMONTOWANE','ZWROT_ZAKONCZONY','ANULOWANE')";else if(filter!=='WSZYSTKIE')where="WHERE j.status=?";const sql=`SELECT j.*,COALESCE(s.name,NULLIF(j.supplier_name,'')) supplier,o.vehicle_id,v.plate,v.make,v.model,c.name customer FROM job_part_orders j JOIN orders o ON o.id=j.order_id JOIN vehicles v ON v.id=o.vehicle_id LEFT JOIN customers c ON c.id=v.customer_id LEFT JOIN suppliers s ON s.id=j.supplier_id ${where} ORDER BY CASE j.status WHEN 'DO_ZAMOWIENIA' THEN 0 WHEN 'ZAMOWIONE' THEN 1 WHEN 'W_DRODZE' THEN 2 WHEN 'ODEBRANE' THEN 3 WHEN 'DO_ZWROTU' THEN 4 ELSE 5 END,j.created_at DESC`;return filter!=='OTWARTE'&&filter!=='WSZYSTKIE'?db.prepare(sql).all(filter):db.prepare(sql).all()})
ipcMain.handle('jobParts:forOrder',(_,orderId)=>getDb().prepare(`SELECT j.*,COALESCE(s.name,NULLIF(j.supplier_name,'')) supplier FROM job_part_orders j LEFT JOIN suppliers s ON s.id=j.supplier_id WHERE j.order_id=? ORDER BY j.created_at DESC`).all(orderId))
ipcMain.handle('jobParts:create',(_,d)=>{const db=getDb(),qty=wholePartQuantity(d.qty),status=validateJobPartStatus(d.status||'DO_ZAMOWIENIA');requireEditableOrder(db,d.order_id);let price=+d.unit_price||0;if(!price)price=Math.round(((+d.unit_cost||0)*1.3+Number.EPSILON)*100)/100;const vehicle=db.prepare(`${orderSelect} WHERE o.id=?`).get(d.order_id);if(!vehicle)throw new Error('Wybrane zlecenie nie istnieje.');const snapshot=JSON.stringify({vehicle_id:vehicle.vehicle_id,plate:vehicle.plate||'',vin:vehicle.vin||'',make:vehicle.make||'',model:vehicle.model||'',generation:vehicle.generation||'',year:vehicle.year||'',engine:vehicle.engine||'',engine_code:vehicle.engine_code||''});const supplierName=d.supplier_name||(d.supplier_id?db.prepare('SELECT name FROM suppliers WHERE id=?').get(d.supplier_id)?.name:'')||'';const r=db.prepare(`INSERT INTO job_part_orders(order_id,supplier_id,supplier_name,part_no,oe_number,inventory_part_id,vehicle_snapshot,barcode,brand,vehicle_fitment,cross_numbers,lookup_source,lookup_url,name,qty,unit_cost,unit_price,status,external_order_no,expected_at,ordered_at,notes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,CASE WHEN ? IN ('ZAMOWIONE','W_DRODZE','ODEBRANE') THEN CURRENT_TIMESTAMP ELSE NULL END,?)`).run(d.order_id,d.supplier_id||null,supplierName,d.part_no||'',d.oe_number||'',d.inventory_part_id||null,snapshot,normalizeBarcode(d.barcode||''),d.brand||'',d.vehicle_fitment||'',d.cross_numbers||'',d.lookup_source||'',d.lookup_url||'',d.name,qty,+d.unit_cost||0,price,status,d.external_order_no||'',d.expected_at||null,status,d.notes||'');reconcileOrderPartWait(db,d.order_id);return{id:r.lastInsertRowid,unit_price:price}})
ipcMain.handle('jobParts:remove',(_,id)=>{const db=getDb(),part=db.prepare('SELECT id,order_id,name,status FROM job_part_orders WHERE id=?').get(Number(id));if(!part)return{removed:false};const tx=db.transaction(()=>{requireEditableOrder(db,part.order_id);db.prepare('DELETE FROM job_part_orders WHERE id=?').run(part.id);db.prepare(`INSERT INTO order_events(order_id,event_type,title,details) VALUES (?,?,?,?)`).run(part.order_id,'PART_REMOVED','Usunięto część z listy',`${part.name} · ${part.status}`);reconcileOrderPartWait(db,part.order_id)});tx();return{removed:true,orderId:part.order_id,status:part.status}})
ipcMain.handle('jobParts:status',(_,{id,status})=>{const nextStatus=validateJobPartStatus(status),db=getDb(),x=db.prepare('SELECT * FROM job_part_orders WHERE id=?').get(id);if(!x)return false;const tx=db.transaction(()=>{requireEditableOrder(db,x.order_id);db.prepare(`UPDATE job_part_orders SET status=?,updated_at=CURRENT_TIMESTAMP,ordered_at=CASE WHEN ?='ZAMOWIONE' AND ordered_at IS NULL THEN CURRENT_TIMESTAMP ELSE ordered_at END,received_at=CASE WHEN ?='ODEBRANE' THEN CURRENT_TIMESTAMP ELSE received_at END,installed_at=CASE WHEN ?='ZAMONTOWANE' THEN CURRENT_TIMESTAMP ELSE installed_at END,returned_at=CASE WHEN ?='ZWROT_ZAKONCZONY' THEN CURRENT_TIMESTAMP ELSE returned_at END WHERE id=?`).run(nextStatus,nextStatus,nextStatus,nextStatus,nextStatus,id);syncJobPartBilling(db,x,nextStatus);reconcileOrderPartWait(db,x.order_id);return true});return tx()})
ipcMain.handle('jobParts:batchStatus',(_,{ids,status,externalOrderNo='',expectedAt=null})=>{const nextStatus=validateJobPartStatus(status),db=getDb();const clean=[...new Set((ids||[]).map(Number).filter(id=>Number.isInteger(id)&&id>0))];if(!clean.length)return{ok:false,count:0};const tx=db.transaction(()=>{const placeholders=clean.map(()=>'?').join(','),parts=db.prepare(`SELECT * FROM job_part_orders WHERE id IN (${placeholders})`).all(...clean);if(!parts.length)return 0;const orderIds=[...new Set(parts.map(x=>x.order_id))];for(const orderId of orderIds)requireEditableOrder(db,orderId);for(const part of parts){db.prepare(`UPDATE job_part_orders SET status=?,external_order_no=CASE WHEN ?!='' THEN ? ELSE external_order_no END,expected_at=COALESCE(?,expected_at),ordered_at=CASE WHEN ?='ZAMOWIONE' AND ordered_at IS NULL THEN CURRENT_TIMESTAMP ELSE ordered_at END,received_at=CASE WHEN ?='ODEBRANE' THEN CURRENT_TIMESTAMP ELSE received_at END,installed_at=CASE WHEN ?='ZAMONTOWANE' THEN CURRENT_TIMESTAMP ELSE installed_at END,returned_at=CASE WHEN ?='ZWROT_ZAKONCZONY' THEN CURRENT_TIMESTAMP ELSE returned_at END,updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(nextStatus,externalOrderNo,externalOrderNo,expectedAt,nextStatus,nextStatus,nextStatus,nextStatus,part.id);syncJobPartBilling(db,part,nextStatus)}for(const orderId of orderIds)reconcileOrderPartWait(db,orderId);return parts.length});const count=tx();return{ok:count>0,count}})

ipcMain.handle('inventory:list',(_,q='')=>{const like=`%${String(q||'').trim()}%`;return getDb().prepare(`SELECT p.*,s.name supplier FROM inventory_parts p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.name LIKE ? OR COALESCE(p.part_no,'') LIKE ? OR COALESCE(p.barcode,'') LIKE ? OR COALESCE(p.brand,'') LIKE ? OR COALESCE(p.vehicle_fitment,'') LIKE ? OR COALESCE(p.cross_numbers,'') LIKE ? ORDER BY CASE WHEN p.stock<=p.min_stock THEN 0 ELSE 1 END,p.name`).all(like,like,like,like,like,like)})
ipcMain.handle('inventory:findBarcode',(_,value)=>{const barcode=normalizeBarcode(value);return getDb().prepare(`SELECT p.*,s.name supplier FROM inventory_parts p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.barcode=?`).get(barcode)||null})
ipcMain.handle('inventory:lookupBarcode',async(_,request)=>{
  const value=typeof request==='object'&&request!==null?request.value:request
  const force=Boolean(typeof request==='object'&&request?.force)
  const barcode=normalizeBarcode(value)
  if(!isGtin(barcode))throw new Error('Zeskanowany kod nie jest poprawnym EAN, UPC ani GTIN.')
  const db=getDb()
  const local=db.prepare(`SELECT p.*,s.name supplier FROM inventory_parts p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.barcode=?`).get(barcode)
  if(local)return{found:true,source:'local',item:local}
  pruneBarcodeCache(db)
  const cached=force?null:readBarcodeCache(db,barcode)
  if(cached?.found&&cached.item?.lookup_version===LOOKUP_VERSION)return cached
  if(cached&&!cached.found&&cached.originalSource===LOOKUP_VERSION)return cached
  const online=await lookupBarcodeOnline((url,options)=>net.fetch(url,options),barcode,{details:true})
  if(online.item){
    writeBarcodeHit(db,barcode,online.item)
    return{found:true,source:online.item.lookup_source,item:online.item,cached:false}
  }
  if(online.available){
    writeBarcodeMiss(db,barcode,{source:LOOKUP_VERSION})
    return{found:false,source:'online',barcode,unavailable:false,cached:false}
  }
  return{found:false,source:'online',barcode,unavailable:true,cached:false,errors:online.errors}
})
ipcMain.handle('inventory:lookupPartNumber',async(_,request)=>{
  const partNo=normalizePartNumber(typeof request==='object'&&request!==null?request.value:request)
  if(!partNo)throw new Error('Wpisz poprawny numer katalogowy części.')
  const identity=value=>String(value||'').replace(/[^A-Z0-9]/gi,'').toUpperCase(),needle=identity(partNo),db=getDb()
  const local=db.prepare(`SELECT p.*,s.name supplier FROM inventory_parts p LEFT JOIN suppliers s ON s.id=p.supplier_id`).all().find(part=>[part.part_no,...String(part.cross_numbers||'').split(/[\n;,]+/)].some(value=>identity(value)===needle))
  if(local)return{found:true,partNo,source:'local',item:local}
  const online=await lookupPartNumberOnline((url,options)=>net.fetch(url,options),partNo,{details:true})
  if(online.item)return{found:true,partNo,source:'online',item:online.item,errors:online.errors}
  return{found:false,partNo,source:'none',unavailable:!online.available,errors:online.errors}
})
ipcMain.handle('inventory:create',(_,d)=>{const db=getDb(),barcode=normalizeBarcode(d.barcode),stock=wholePartQuantity(d.stock||0,{allowZero:true,label:'Stan magazynowy'}),minStock=wholePartQuantity(d.min_stock||0,{allowZero:true,label:'Stan minimalny'});if(!String(d.name||'').trim())throw new Error('Wpisz nazwę części.');if(barcode&&!isGtin(barcode))throw new Error('Kod kreskowy nie jest poprawnym EAN, UPC ani GTIN.');if(barcode&&db.prepare('SELECT id FROM inventory_parts WHERE barcode=?').get(barcode))throw new Error('Ten kod kreskowy jest już zapisany w magazynie.');const price=(+d.sell_price||0)||Math.round((+d.unit_cost||0)*(1+partMarkup(+d.unit_cost||0))*100)/100;const r=db.prepare('INSERT INTO inventory_parts(barcode,part_no,name,brand,category,description,vehicle_fitment,cross_numbers,image_url,lookup_source,lookup_url,stock,min_stock,unit_cost,sell_price,supplier_id,location,notes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(barcode||null,d.part_no||'',String(d.name).trim(),d.brand||'',d.category||'',d.description||'',d.vehicle_fitment||'',d.cross_numbers||'',d.image_url||'',d.lookup_source||'',d.lookup_url||'',stock,minStock,+d.unit_cost||0,price,d.supplier_id||null,d.location||'',d.notes||'');return{id:r.lastInsertRowid,sell_price:price}})
ipcMain.handle('inventory:update',(_,{id,data:d})=>{const db=getDb(),barcode=normalizeBarcode(d.barcode),minStock=wholePartQuantity(d.min_stock||0,{allowZero:true,label:'Stan minimalny'});if(!String(d.name||'').trim())throw new Error('Wpisz nazwę części.');if(barcode&&!isGtin(barcode))throw new Error('Kod kreskowy nie jest poprawnym EAN, UPC ani GTIN.');const duplicate=barcode&&db.prepare('SELECT id FROM inventory_parts WHERE barcode=? AND id<>?').get(barcode,id);if(duplicate)throw new Error('Ten kod kreskowy jest przypisany do innej części.');db.prepare(`UPDATE inventory_parts SET barcode=?,part_no=?,name=?,brand=?,category=?,description=?,vehicle_fitment=?,cross_numbers=?,image_url=?,lookup_source=?,lookup_url=?,min_stock=?,unit_cost=?,sell_price=?,supplier_id=?,location=?,notes=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(barcode||null,d.part_no||'',String(d.name).trim(),d.brand||'',d.category||'',d.description||'',d.vehicle_fitment||'',d.cross_numbers||'',d.image_url||'',d.lookup_source||'',d.lookup_url||'',minStock,+d.unit_cost||0,+d.sell_price||0,d.supplier_id||null,d.location||'',d.notes||'',id);return true})
ipcMain.handle('inventory:remove',(_,id)=>deleteInventoryPart(getDb(),id))
ipcMain.handle('inventory:adjust',(_,{id,delta})=>{delta=wholePartQuantity(Math.abs(Number(delta)),{label:'Zmiana stanu'})*Math.sign(Number(delta));getDb().prepare('UPDATE inventory_parts SET stock=MAX(0,stock+?),updated_at=CURRENT_TIMESTAMP WHERE id=?').run(delta,id);return true})
ipcMain.handle('inventory:issue',(_,{inventoryPartId,orderId,qty,oeNumber})=>issueInventoryPart(getDb(),{inventoryPartId,orderId,qty,oeNumber}))
ipcMain.handle('inventory:low',()=>getDb().prepare(`SELECT p.*,s.name supplier FROM inventory_parts p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.stock<=p.min_stock ORDER BY (p.min_stock-p.stock) DESC,p.name`).all())
ipcMain.handle('inventory:scanDeliveryDocument',async event=>{
  const result=await dialog.showOpenDialog({title:'Skanuj dokument dostawy',properties:['openFile'],filters:[{name:'Zdjęcia dokumentów',extensions:['jpg','jpeg','png','webp','bmp','tif','tiff']}]})
  if(result.canceled||!result.filePaths[0])return{canceled:true}
  const sourceFile=result.filePaths[0],sourceHash=documentHash(sourceFile)
  let duplicate=getDb().prepare(`SELECT po.id,po.external_document_no,po.created_at,s.name supplier FROM purchase_orders po LEFT JOIN suppliers s ON s.id=po.supplier_id WHERE po.source_hash=?`).get(sourceHash)||null
  event.sender.send('inventory:deliveryDocumentProgress',{status:'Rozpoznawanie dokumentu',progress:0,file_name:path.basename(sourceFile)})
  try{
    const size=nativeImage.createFromPath(sourceFile).getSize()
    const tableRectangle=size.width>0&&size.height>0?{left:Math.round(size.width*.013),top:Math.round(size.height*.20),width:Math.round(size.width*.958),height:Math.round(size.height*.43)}:null
    const document=await recognizeDeliveryDocument(sourceFile,{cachePath:path.join(app.getPath('userData'),'ocr-cache'),tableRectangle,onProgress:message=>{
      if(!event.sender.isDestroyed())event.sender.send('inventory:deliveryDocumentProgress',{...message,file_name:path.basename(sourceFile)})
    }})
    if(!duplicate&&String(document.document_no||'').trim())duplicate=getDb().prepare(`SELECT po.id,po.external_document_no,po.created_at,s.name supplier FROM purchase_orders po LEFT JOIN suppliers s ON s.id=po.supplier_id WHERE trim(po.external_document_no)=? COLLATE NOCASE AND trim(COALESCE(s.name,''))=? COLLATE NOCASE`).get(String(document.document_no).trim(),String(document.supplier_name||'').trim())||null
    return{canceled:false,source_file:sourceFile,source_hash:sourceHash,file_name:path.basename(sourceFile),duplicate,document}
  }finally{
    if(!event.sender.isDestroyed())event.sender.send('inventory:deliveryDocumentProgress',{status:'Gotowe',progress:1,file_name:path.basename(sourceFile)})
  }
})
ipcMain.handle('inventory:importDeliveryDocument',(_event,payload)=>{
  const source=String(payload?.source_file||''),hash=String(payload?.source_hash||'')
  if(!source||!fs.existsSync(source))throw new Error('Nie znaleziono wybranego skanu dokumentu.')
  const date=String(payload?.document?.document_date||new Date().toISOString().slice(0,10)),year=(date.match(/^\d{4}/)||[new Date().getFullYear()])[0]
  const dir=path.join(app.getPath('userData'),'delivery-documents',String(year));fs.mkdirSync(dir,{recursive:true})
  const number=String(payload?.document?.document_no||'dostawa').replace(/[^a-z0-9ąćęłńóśźż.-]+/gi,'-').replace(/^-+|-+$/g,'').slice(0,70)||'dostawa'
  const ext=path.extname(source).toLowerCase()||'.jpg',archived=path.join(dir,`${date}-${number}-${hash.slice(0,10)}${ext}`)
  let copied=false
  try{
    if(!fs.existsSync(archived)){fs.copyFileSync(source,archived);copied=true}
    const result=importDeliveryDocument(getDb(),{...payload,source_file:archived},{markup:partMarkup})
    return{...result,archive_file:archived}
  }catch(error){if(copied)try{fs.unlinkSync(archived)}catch{};throw error}
})
ipcMain.handle('deliveryDocuments:list',()=>getDb().prepare(`SELECT * FROM delivery_document_imports WHERE deleted_at IS NULL ORDER BY COALESCE(document_date,created_at) DESC,created_at DESC`).all().map(row=>{let items=[];try{items=JSON.parse(row.items_json||'[]')}catch{}return{...row,items}}))
ipcMain.handle('deliveryDocuments:open',async(_event,id)=>{const file=await cloudSync.ensureDeliveryDocumentLocal(id);const error=await shell.openPath(file);if(error)throw new Error(error);return true})

ipcMain.handle('purchases:list',()=>getDb().prepare(`SELECT po.*,s.name supplier,COUNT(i.id) item_count,COALESCE(SUM(i.qty*i.unit_cost),0) total FROM purchase_orders po LEFT JOIN suppliers s ON s.id=po.supplier_id LEFT JOIN purchase_order_items i ON i.purchase_order_id=po.id GROUP BY po.id ORDER BY po.created_at DESC`).all())
ipcMain.handle('purchases:create',(_,d)=>{const r=getDb().prepare('INSERT INTO purchase_orders(supplier_id,status,ordered_at,expected_at,notes) VALUES (?,?,?,?,?)').run(d.supplier_id||null,d.status||'ROBOCZE',d.ordered_at||null,d.expected_at||null,d.notes||'');return{id:r.lastInsertRowid}})
ipcMain.handle('purchases:get',(_,id)=>{const db=getDb();const order=db.prepare(`SELECT po.*,s.name supplier FROM purchase_orders po LEFT JOIN suppliers s ON s.id=po.supplier_id WHERE po.id=?`).get(id);const items=db.prepare('SELECT * FROM purchase_order_items WHERE purchase_order_id=? ORDER BY id').all(id);return{order,items}})
ipcMain.handle('purchases:addItem',(_,{purchaseId,data})=>{const r=getDb().prepare('INSERT INTO purchase_order_items(purchase_order_id,inventory_part_id,part_no,name,qty,unit_cost) VALUES (?,?,?,?,?,?)').run(purchaseId,data.inventory_part_id||null,data.part_no||'',data.name,+data.qty||1,+data.unit_cost||0);return{id:r.lastInsertRowid}})
ipcMain.handle('purchases:setStatus',(_,{id,status})=>{const db=getDb();const tx=db.transaction(()=>{const po=db.prepare('SELECT * FROM purchase_orders WHERE id=?').get(id);if(!po)return;if(status==='ODEBRANE'&&po.status!=='ODEBRANE'){const items=db.prepare('SELECT * FROM purchase_order_items WHERE purchase_order_id=?').all(id);for(const x of items){if(x.inventory_part_id)db.prepare('UPDATE inventory_parts SET stock=stock+?,unit_cost=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(x.qty,x.unit_cost,x.inventory_part_id);db.prepare('UPDATE purchase_order_items SET received_qty=qty WHERE id=?').run(x.id)}}db.prepare(`UPDATE purchase_orders SET status=?,ordered_at=CASE WHEN ?='ZAMOWIONE' AND ordered_at IS NULL THEN CURRENT_TIMESTAMP ELSE ordered_at END WHERE id=?`).run(status,status,id)});tx();return true})



ipcMain.handle('system:copyText',(_,text)=>{clipboard.writeText(String(text||''));return true})
ipcMain.handle('system:copyCloudSchema',()=>{const file=path.join(app.getAppPath(),'cloud_schema_supabase.sql');if(!fs.existsSync(file))throw new Error('Nie znaleziono pliku migracji Cloud w instalacji aplikacji.');const sql=fs.readFileSync(file,'utf8');clipboard.writeText(sql);return{ok:true,characters:sql.length}})
ipcMain.handle('system:openExternal',async(_,value)=>{const url=new URL(String(value||''));if(!['https:','http:'].includes(url.protocol))throw new Error('Nieobsługiwany adres źródła.');await shell.openExternal(url.href);return true})
ipcMain.handle('system:openMail',async(_,message)=>{const {url,paste}=mailDraft(message);if(paste)clipboard.writeText(String(message.body||''));await shell.openExternal(url);return{paste}})
ipcMain.handle('system:openPhone',(_,phone)=>{const p=String(phone||'').replace(/[^\d+]/g,''); if(!p)return false; shell.openExternal(`tel:${p}`); return true})
ipcMain.handle('system:openSms',(_,{phone,body})=>{
  const p=String(phone||'').replace(/[^\d+]/g,''); if(!p)return false
  const url=`sms:${p}?body=${encodeURIComponent(String(body||''))}`
  shell.openExternal(url); return true
})

ipcMain.handle('communications:list',(_,orderId)=>getDb().prepare(`SELECT * FROM communications WHERE order_id=? ORDER BY created_at DESC,id DESC`).all(orderId))
ipcMain.handle('communications:add',(_,{orderId,data})=>{
  const db=getDb()
  const r=db.prepare(`INSERT INTO communications(order_id,direction,channel,message,contact_name,needs_reply,resolved,reply_due_at) VALUES (?,?,?,?,?,?,0,?)`)
    .run(orderId,data.direction||'OUT',data.channel||'TELEFON',data.message||'',data.contact_name||'',data.needs_reply?1:0,data.needs_reply?(data.reply_due_at||null):null)
  db.prepare(`INSERT INTO order_events(order_id,event_type,title,details) VALUES (?,?,?,?)`)
    .run(orderId,'CONTACT',`${data.direction==='IN'?'Kontakt od klienta':'Kontakt z klientem'} · ${data.channel||'TELEFON'}`,data.message||'')
  return {id:r.lastInsertRowid}
})
ipcMain.handle('communications:resolve',(_,id)=>{
  const db=getDb(); const row=db.prepare('SELECT * FROM communications WHERE id=?').get(id)
  db.prepare('UPDATE communications SET resolved=1 WHERE id=?').run(id)
  if(row) db.prepare(`INSERT INTO order_events(order_id,event_type,title,details) VALUES (?,?,?,?)`).run(row.order_id,'CONTACT_RESOLVED','Odpowiedź klienta otrzymana',row.message||'')
  return true
})


ipcMain.handle('payments:list',(_,orderId)=>getDb().prepare(`SELECT * FROM payments WHERE order_id=? ORDER BY paid_at DESC,id DESC`).all(orderId))
ipcMain.handle('payments:add',(_,{orderId,data})=>{
  const db=getDb(),entry=paymentEntry(data)
  const r=db.transaction(()=>{
    const saved=db.prepare(`INSERT INTO payments(order_id,amount,method,reference,note) VALUES (?,?,?,?,?)`)
      .run(orderId,entry.amount,entry.method,entry.reference,entry.note)
    db.prepare(`INSERT INTO order_events(order_id,event_type,title,details) VALUES (?,?,?,?)`)
      .run(orderId,'PAYMENT','Płatność',`${formatMoney(entry.amount)} · ${entry.method}`)
    return saved
  })()
  syncCloseoutAutomation(orderId)
  return {id:r.lastInsertRowid}
})
ipcMain.handle('payments:remove',(_,id)=>{
  const db=getDb(); const row=db.prepare(`SELECT * FROM payments WHERE id=?`).get(id)
  if(!row)return false
  db.transaction(()=>{
    db.prepare(`DELETE FROM payments WHERE id=?`).run(id)
    db.prepare(`INSERT INTO order_events(order_id,event_type,title,details) VALUES (?,?,?,?)`)
      .run(row.order_id,'PAYMENT','Usunięto płatność',`${formatMoney(Number(row.amount||0))}`)
  })()
  syncCloseoutAutomation(row.order_id)
  return true
})

ipcMain.handle('closeout:get',(_,orderId)=>{
  return syncCloseoutAutomation(orderId)
})
ipcMain.handle('closeout:save',(_,{orderId,data})=>{
  const db=getDb()
  requireEditableOrder(db,orderId)
  db.prepare(`INSERT INTO closeout_checks(order_id,customer_approved,diagnosis_documented,parts_documented,work_logged,qc_done,payment_checked,release_notes_done,updated_at)
    VALUES (?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)
    ON CONFLICT(order_id) DO UPDATE SET
      customer_approved=excluded.customer_approved,
      diagnosis_documented=excluded.diagnosis_documented,
      parts_documented=excluded.parts_documented,
      work_logged=excluded.work_logged,
      qc_done=excluded.qc_done,
      payment_checked=excluded.payment_checked,
      release_notes_done=excluded.release_notes_done,
      updated_at=CURRENT_TIMESTAMP`)
    .run(orderId,!!data.customer_approved?1:0,!!data.diagnosis_documented?1:0,!!data.parts_documented?1:0,!!data.work_logged?1:0,!!data.qc_done?1:0,!!data.payment_checked?1:0,!!data.release_notes_done?1:0)
  return true
})
ipcMain.handle('closeout:complete',(_,{orderId})=>{
  const db=getDb()
  const checks=syncCloseoutAutomation(orderId)
  const fields=['diagnosis_documented','customer_approved','parts_documented','work_logged','qc_done','payment_checked','release_notes_done']
  const completed=fields.filter(key=>checks[key]).length
  try{return releaseOrder(db,orderId,{completed,total:fields.length})}catch(error){return{ok:false,error:error.message}}
})

ipcMain.handle('salesRefs:list',(_,orderId)=>getDb().prepare(`SELECT * FROM sales_refs WHERE order_id=? ORDER BY issued_at DESC,id DESC`).all(orderId))
ipcMain.handle('salesRefs:add',(_,{orderId,data})=>{
  const db=getDb()
  const r=db.prepare(`INSERT INTO sales_refs(order_id,document_type,document_no,note) VALUES (?,?,?,?)`)
    .run(orderId,data.document_type||'PARAGON',data.document_no||'',data.note||'')
  db.prepare(`INSERT INTO order_events(order_id,event_type,title,details) VALUES (?,?,?,?)`)
    .run(orderId,'SALES_DOC','Dokument sprzedaży',`${data.document_type||'PARAGON'} · ${data.document_no||'bez numeru'}`)
  return {id:r.lastInsertRowid}
})

ipcMain.handle('serviceReminders:listForVehicle',(_,vehicleId)=>listServiceReminders(getDb(),{vehicleId,includeDone:true}))
ipcMain.handle('serviceReminders:add',(_,{vehicleId,orderId,data})=>{
  const db=getDb()
  const r=createServiceReminder(db,{vehicleId,orderId,data})
  if(orderId) db.prepare(`INSERT INTO order_events(order_id,event_type,title,details) VALUES (?,?,?,?)`)
    .run(orderId,'REMINDER','Utworzono przypomnienie serwisowe',`${data.title||'Następna obsługa'}${data.due_date?` · ${data.due_date}`:''}${data.due_mileage?` · ${data.due_mileage} km`:''}`)
  return r
})
ipcMain.handle('serviceReminders:close',(_,id)=>setServiceReminderStatus(getDb(),id,'DONE'))

ipcMain.handle('debtors:list',()=>{
  return listDebtors(getDb())
})

ipcMain.handle('templates:list',()=>getDb().prepare(`SELECT * FROM message_templates WHERE active=1 ORDER BY id`).all())

ipcMain.handle('approvals:list',(_,orderId)=>getDb().prepare(`SELECT * FROM approvals WHERE order_id=? ORDER BY created_at DESC,id DESC`).all(orderId).map(row=>{const localPdfState=approvalArchiveState(row),localEvidenceState=approvalEvidenceState(row);return{...row,local_pdf_state:localPdfState,local_pdf_exists:localPdfState==='VALID',local_evidence_state:localEvidenceState,local_evidence_complete:localEvidenceState==='COMPLETE'}}))
ipcMain.handle('approvals:add',(_,{orderId,data})=>{
  const db=getDb(),entry=approvalEntry(data)
  requireEditableOrder(db,orderId)
  if(entry.status==='APPROVED')assertApprovalQuoteAmount(db,{order_id:orderId,scope:entry.scope,amount:entry.amount})
  let prepared={prepared:false,parts:0}
  const r=db.transaction(()=>{
    const saved=db.prepare(`INSERT INTO approvals(order_id,status,amount,scope,channel,note,decided_at) VALUES (?,?,?,?,?,?,CASE WHEN ?='PENDING' THEN NULL ELSE CURRENT_TIMESTAMP END)`)
      .run(orderId,entry.status,entry.amount,entry.scope,entry.channel,entry.note,entry.status)
    db.prepare(`INSERT INTO order_events(order_id,event_type,title,details) VALUES (?,?,?,?)`)
      .run(orderId,'APPROVAL',entry.status==='APPROVED'?'Klient zaakceptował koszt':entry.status==='DECLINED'?'Klient odrzucił koszt':'Oczekiwanie na akceptację',`${formatMoney(entry.amount)} · ${entry.scope}`)
    if(entry.status==='APPROVED')prepared=materializeApprovedQuote(db,{scope:entry.scope})
    return saved
  })()
  syncCloseoutAutomation(orderId)
  return {id:r.lastInsertRowid,...prepared}
})
ipcMain.handle('approvals:decide',(_,{id,status,note})=>{
  const decision=approvalDecision(status),db=getDb(); const row=db.prepare('SELECT * FROM approvals WHERE id=?').get(id)
  if(!row)return false
  requireEditableOrder(db,row.order_id)
  assertApprovalPending(row.status)
  if(decision==='APPROVED')assertApprovalQuoteAmount(db,row)
  const decisionNote=String(note||'').trim()
  let prepared={prepared:false,parts:0}
  db.transaction(()=>{
    db.prepare(`UPDATE approvals SET status=?,note=CASE WHEN ?!='' THEN ? ELSE note END,decided_at=CURRENT_TIMESTAMP WHERE id=?`).run(decision,decisionNote,decisionNote,id)
    db.prepare(`INSERT INTO order_events(order_id,event_type,title,details) VALUES (?,?,?,?)`)
      .run(row.order_id,'APPROVAL',decision==='APPROVED'?'Klient zaakceptował koszt':'Klient odrzucił koszt',`${formatMoney(Number(row.amount||0))} · ${row.scope||''}`)
    if(decision==='APPROVED')prepared=materializeApprovedQuote(db,row)
  })()
  syncCloseoutAutomation(row.order_id)
  return {ok:true,...prepared}
})
ipcMain.handle('approvals:openPdf',async(_,id)=>{const row=getDb().prepare('SELECT local_pdf_path,pdf_hash FROM approvals WHERE id=?').get(Number(id)),state=approvalArchiveState(row);if(state==='MISSING')throw new Error('Brak lokalnej kopii PDF. Pobierz dokument ponownie.');if(state==='CORRUPT')throw new Error('Lokalna kopia PDF ma niezgodną sumę kontrolną. Pobierz dokument ponownie.');const error=await shell.openPath(row.local_pdf_path);if(error)throw new Error(error);return true})
ipcMain.handle('approvals:openFolder',async(_,id)=>{const db=getDb(),row=db.prepare('SELECT order_id,local_pdf_path FROM approvals WHERE id=?').get(Number(id));if(!row)throw new Error('Akceptacja nie istnieje.');let target=row.local_pdf_path&&fs.existsSync(row.local_pdf_path)?path.dirname(row.local_pdf_path):'';if(!target){const vehicle=db.prepare('SELECT v.* FROM orders o JOIN vehicles v ON v.id=o.vehicle_id WHERE o.id=?').get(row.order_id);target=vehicle?vehicleArchiveFolder(db,archiveBasePath(app,db),vehicle).folder:archiveBasePath(app,db)}fs.mkdirSync(target,{recursive:true});const error=await shell.openPath(target);if(error)throw new Error(error);return true})
ipcMain.handle('approvals:redownload',(_,id)=>cloudSync.archiveApprovalPdf(Number(id),{force:true}))
ipcMain.handle('approvals:openSignature',async(_,id)=>{const result=await cloudSync.downloadApprovalSignature(Number(id)),error=await shell.openPath(result.path);if(error)throw new Error(error);return true})
ipcMain.handle('approvals:archiveStatus',()=>{const db=getDb(),basePath=archiveBasePath(app,db),rows=db.prepare("SELECT * FROM approvals").all(),availableRows=rows.filter(row=>row.status==='APPROVED'&&row.pdf_storage_path),states=availableRows.map(approvalEvidenceState),missing=states.filter(state=>state==='MISSING').length,incomplete=states.filter(state=>state==='INCOMPLETE').length,corrupt=states.filter(state=>state==='CORRUPT').length;return{basePath,total:rows.length,available:availableRows.length,missing,incomplete,corrupt,healthy:states.filter(state=>state==='COMPLETE').length}})
ipcMain.handle('approvals:verifyEvidence',(_,id)=>{const row=getDb().prepare('SELECT * FROM approvals WHERE id=?').get(Number(id));if(!row)throw new Error('Akceptacja nie istnieje.');return approvalEvidenceInspection(row)})
ipcMain.handle('approvals:syncArchive',()=>cloudSync.syncApprovalArchive())
ipcMain.handle('settings:getApprovalArchive',()=>({path:archiveBasePath(app,getDb()),custom:!!getDb().prepare("SELECT value FROM sync_meta WHERE key='approval_archive_path'").get()?.value}))
ipcMain.handle('settings:openApprovalArchive',async()=>{const target=archiveBasePath(app,getDb());fs.mkdirSync(target,{recursive:true});const error=await shell.openPath(target);if(error)throw new Error(error);return{ok:true,path:target}})
ipcMain.handle('settings:chooseApprovalArchive',async()=>{const db=getDb(),current=archiveBasePath(app,db),result=await dialog.showOpenDialog({title:'Wybierz folder archiwum akceptacji',defaultPath:current,properties:['openDirectory','createDirectory']});if(result.canceled||!result.filePaths[0])return{canceled:true,path:current};const selected=path.resolve(result.filePaths[0]);db.prepare(`INSERT INTO sync_meta(key,value) VALUES ('approval_archive_path',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`).run(selected);return{canceled:false,path:selected}})

ipcMain.handle('timeline:addAttention',(_,{orderId,details})=>{
 const db=getDb(),value=String(details||'').trim()
 requireEditableOrder(db,orderId)
 if(!value||value.length>1500)throw new Error('Uwaga musi zawierać od 1 do 1500 znaków.')
 const result=db.prepare("INSERT INTO order_events(order_id,event_type,title,details) VALUES (?,'MANUAL_ATTENTION','Uwaga warsztatu',?)").run(orderId,value)
 return {ok:true,id:Number(result.lastInsertRowid)}
})
ipcMain.handle('timeline:list',(_,orderId)=>{
  const db=getDb()
  const events=db.prepare(`SELECT id,event_type type,title,details,created_at FROM order_events WHERE order_id=?`).all(orderId)
  const parts=db.prepare(`SELECT id,'PART' type,'Część: '||name title,status||CASE WHEN external_order_no!='' THEN ' · zam. '||external_order_no ELSE '' END details,created_at FROM job_part_orders WHERE order_id=?`).all(orderId)
  const logs=db.prepare(`SELECT id,'WORK' type,'Praca: '||COALESCE(worker,'') title,CASE WHEN ended_at IS NULL THEN 'START' ELSE 'STOP · '||duration_minutes||' min' END details,started_at created_at FROM work_logs WHERE order_id=?`).all(orderId)
  const approvals=db.prepare(`SELECT id,'APPROVAL' type,CASE status WHEN 'APPROVED' THEN 'Akceptacja kosztów' WHEN 'DECLINED' THEN 'Odrzucenie kosztów' ELSE 'Wysłano do akceptacji' END title,printf('%.2f zł · %s',amount,scope) details,created_at FROM approvals WHERE order_id=?`).all(orderId)
  const payments=db.prepare(`SELECT id,'PAYMENT' type,'Płatność' title,printf('%.2f zł · %s',amount,method) details,paid_at created_at FROM payments WHERE order_id=?`).all(orderId)
  const docs=db.prepare(`SELECT id,'SALES_DOC' type,'Dokument sprzedaży' title,document_type||CASE WHEN document_no!='' THEN ' · '||document_no ELSE '' END details,issued_at created_at FROM sales_refs WHERE order_id=?`).all(orderId)
  return [...events,...parts,...logs,...approvals,...payments,...docs].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)))
})

const claims=registerClaims({app,BrowserWindow,dialog,shell,nativeImage,getDb,cloudSync,syncCloseout:orderId=>syncCloseoutAutomation(orderId),localAI,localAiConfig:readLocalAiConfig,logo:protocolLogoDataUri})
ipcMain.handle('claims:call',(_event,request)=>claims.call(request))
const claimAttention=async()=>{try{return await claims.attention()}catch(error){console.error('[claims attention]',error);return[]}}
ipcMain.handle('notifications:list',async()=>{
  const db=getDb()
  const waits=db.prepare(`${orderSelect} WHERE o.status!='WYDANE' AND COALESCE(o.wait_state,'BRAK')!='BRAK' ORDER BY o.opened_at`).all()
    .map(x=>({kind:'WAIT',order_id:x.id,plate:x.plate,make:x.make,model:x.model,customer:x.customer,title:x.title,text:x.wait_state,created_at:x.opened_at}))
  const replies=db.prepare(`SELECT m.*,v.plate,v.make,v.model,c.name customer,o.title FROM communications m JOIN orders o ON o.id=m.order_id JOIN vehicles v ON v.id=o.vehicle_id LEFT JOIN customers c ON c.id=v.customer_id WHERE m.needs_reply=1 AND m.resolved=0 AND (m.reply_due_at IS NULL OR ${localDueReachedSql('m.reply_due_at')}) ORDER BY COALESCE(m.reply_due_at,m.created_at)`).all()
    .map(x=>({kind:'REPLY',order_id:x.order_id,plate:x.plate,make:x.make,model:x.model,customer:x.customer,title:x.title,text:x.message,created_at:x.reply_due_at||x.created_at,communication_id:x.id}))
  const late=db.prepare(`SELECT j.*,v.plate,v.make,v.model,c.name customer,o.title FROM job_part_orders j JOIN orders o ON o.id=j.order_id JOIN vehicles v ON v.id=o.vehicle_id LEFT JOIN customers c ON c.id=v.customer_id WHERE j.expected_at IS NOT NULL AND ${localDueReachedSql('j.expected_at','<')} AND j.status NOT IN ('ODEBRANE','ZAMONTOWANE','ZWROT_ZAKONCZONY','ANULOWANE') ORDER BY j.expected_at`).all()
    .map(x=>({kind:'PART_LATE',order_id:x.order_id,plate:x.plate,make:x.make,model:x.model,customer:x.customer,title:x.title,text:x.name,created_at:x.expected_at}))
  const decisions=db.prepare(`SELECT a.*,v.plate,v.make,v.model,c.name customer,o.title,o.status order_status FROM approvals a JOIN orders o ON o.id=a.order_id JOIN vehicles v ON v.id=o.vehicle_id LEFT JOIN customers c ON c.id=v.customer_id WHERE a.status IN ('APPROVED','DECLINED') AND o.status='AKCEPTACJA' ORDER BY COALESCE(a.decided_at,a.created_at) DESC`).all()
    .map(x=>({kind:'APPROVAL',order_id:x.order_id,plate:x.plate,make:x.make,model:x.model,customer:x.customer,title:x.title,text:x.status,amount:x.amount,note:x.note||'',created_at:x.decided_at||x.created_at}))
  const findings=db.prepare(`SELECT f.*,v.plate,v.make,v.model,c.name customer,(SELECT id FROM orders o WHERE o.vehicle_id=f.vehicle_id ORDER BY o.opened_at DESC LIMIT 1) order_id FROM vehicle_findings f JOIN vehicles v ON v.id=f.vehicle_id LEFT JOIN customers c ON c.id=v.customer_id WHERE f.deleted_at IS NULL AND f.status!='RESOLVED' AND (f.severity IN ('CRITICAL','HIGH') OR (f.due_date IS NOT NULL AND date(f.due_date)<=date('now','+14 days')) OR (f.due_mileage IS NOT NULL AND v.mileage>=f.due_mileage)) ORDER BY CASE f.severity WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 ELSE 2 END,f.created_at`).all()
    .map(x=>({kind:'VEHICLE_FINDING',order_id:x.order_id,plate:x.plate,make:x.make,model:x.model,customer:x.customer,title:`${x.make} ${x.model}`,text:x.title,note:x.details||'',severity:x.severity,created_at:x.created_at}))
  return [...waits,...replies,...late,...decisions,...findings,...await claimAttention()].sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at)))
})

function normTokens(s){return [...new Set(String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').split(/\s+/).filter(x=>x.length>2))]}
function caseScore(q,c){const toks=normTokens(q);if(!toks.length)return 0;const fields=[c.vehicle,c.engine,c.symptom,c.dtcs,c.measurements,c.cause,c.solution,c.tags].map(x=>String(x||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''));let score=0;for(const t of toks){fields.forEach((f,i)=>{if(f.includes(t))score += [2,2,5,7,3,5,5,4][i]})}return score}
ipcMain.handle('assistant:search',(_,query)=>{const db=getDb();const cases=db.prepare('SELECT * FROM knowledge_cases ORDER BY created_at DESC LIMIT 500').all();const ranked=cases.map(c=>({...c,score:caseScore(query,c)})).filter(c=>c.score>0).sort((a,b)=>b.score-a.score).slice(0,8);const qTokens=normTokens(query);const hints=[];if(/brak mocy|turbo|doladow/.test(String(query).toLowerCase()))hints.push('Porównaj żądane i rzeczywiste doładowanie oraz sterowanie siłownikiem/N75.');if(/nie odpala|rozruch|kreci/.test(String(query).toLowerCase()))hints.push('Sprawdź napięcie podczas rozruchu, obroty RPM, synchronizację i ciśnienie paliwa.');if(/can|komunikac/.test(String(query).toLowerCase()))hints.push('Zacznij od zasilania/mas, rezystancji magistrali i topologii błędów komunikacji.');return{query,tokens:qTokens,results:ranked,hints,mode:'offline-local-retrieval'}})
ipcMain.handle('bays:productivity',()=>getDb().prepare(`SELECT a.bay,
 COUNT(*) appointments,
 ROUND(COALESCE(SUM((julianday(a.end_at)-julianday(a.start_at))*24),0),1) booked_hours,
 COUNT(DISTINCT a.order_id) linked_orders,
 ROUND(COALESCE(SUM(CASE WHEN a.order_id IS NOT NULL THEN (SELECT ${ORDER_TOTAL_SQL} FROM orders o WHERE o.id=a.order_id) ELSE 0 END),0),2) linked_revenue
 FROM appointments a WHERE strftime('%Y-%m',a.start_at)=strftime('%Y-%m','now','localtime') GROUP BY a.bay ORDER BY booked_hours DESC`).all())

// --- 0.33 DEV: persistent QC / release readiness ---------------------------
ipcMain.handle('qc:list',(_,orderId)=>getDb().prepare(`SELECT * FROM order_qc WHERE order_id=? AND deleted_at IS NULL ORDER BY id`).all(orderId))
ipcMain.handle('qc:set',(_,{orderId,key,label,checked,note=''})=>{const db=getDb();requireEditableOrder(db,orderId);db.prepare(`INSERT INTO order_qc(order_id,check_key,label,checked,note,checked_at) VALUES (?,?,?,?,?,CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE NULL END) ON CONFLICT(order_id,check_key) DO UPDATE SET label=excluded.label,checked=excluded.checked,note=excluded.note,checked_at=CASE WHEN excluded.checked=1 THEN CURRENT_TIMESTAMP ELSE NULL END`).run(orderId,key,label,checked?1:0,note,checked?1:0);syncCloseoutAutomation(orderId);return true})

// --- 0.32.3 DEV: Vehicle Intelligence / technical data ---------------------
function technicalForOrder(orderId){
 const db=getDb(),o=db.prepare(`${orderSelect} WHERE o.id=?`).get(orderId);if(!o)return[]
 return db.prepare(`SELECT * FROM technical_data_entries t WHERE t.deleted_at IS NULL AND (
   (t.scope='VEHICLE' AND t.vehicle_id=?) OR
   (t.scope='ENGINE' AND lower(COALESCE(t.make,''))=lower(?) AND lower(COALESCE(t.engine_code,''))=lower(?)) OR
   (t.scope='MODEL' AND lower(COALESCE(t.make,''))=lower(?) AND lower(COALESCE(t.model,''))=lower(?) AND (COALESCE(t.generation,'')='' OR lower(t.generation)=lower(?)) AND (t.year_from IS NULL OR t.year_from<=?) AND (t.year_to IS NULL OR t.year_to>=?)) OR
   t.scope='GLOBAL') ORDER BY t.verified DESC,CASE t.scope WHEN 'VEHICLE' THEN 1 WHEN 'ENGINE' THEN 2 WHEN 'MODEL' THEN 3 ELSE 4 END,t.category,t.parameter`)
   .all(o.vehicle_id,o.make,o.engine_code||'',o.make,o.model,o.generation||'',Number(o.year||0),Number(o.year||0))
}
ipcMain.handle('technicalData:forOrder',(_,orderId)=>technicalForOrder(orderId))
ipcMain.handle('technicalData:search',(_,query='')=>{
 const db=getDb(),q=`%${String(query||'').trim()}%`;
 return db.prepare(`SELECT * FROM technical_data_entries WHERE deleted_at IS NULL AND (parameter LIKE ? OR notes LIKE ? OR work_tags LIKE ? OR make LIKE ? OR model LIKE ? OR engine LIKE ? OR engine_code LIKE ?) ORDER BY CASE verification_level WHEN 'OEM_VERIFIED' THEN 1 WHEN 'VERIFIED' THEN 2 WHEN 'CORROBORATED_SECONDARY' THEN 3 ELSE 4 END, make,engine_code,category,parameter LIMIT 100`).all(q,q,q,q,q,q,q)
})
ipcMain.handle('technicalData:create',(_,{orderId,data})=>{const db=getDb(),o=db.prepare(`${orderSelect} WHERE o.id=?`).get(orderId);if(!o)return{ok:false};const scope=data.scope||'VEHICLE';const r=db.prepare(`INSERT INTO technical_data_entries(scope,vehicle_id,make,model,generation,year_from,year_to,engine,engine_code,category,parameter,value,unit,notes,work_tags,source_type,source_name,source_ref,source_date,verified) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(scope,scope==='VEHICLE'?o.vehicle_id:null,o.make||'',scope==='MODEL'?o.model||'':'',scope==='MODEL'?o.generation||'':'',scope==='MODEL'?(Number(o.year)||null):null,scope==='MODEL'?(Number(o.year)||null):null,o.engine||'',scope==='ENGINE'?o.engine_code||'':'',data.category||'NOTE',data.parameter||'',data.value||'',data.unit||'',data.notes||'',data.work_tags||'',data.source_type||'WORKSHOP',data.source_name||'',data.source_ref||'',data.source_date||'',data.verified?1:0);return{ok:true,id:Number(r.lastInsertRowid)}})
ipcMain.handle('technicalData:update',(_,{id,data})=>{getDb().prepare(`UPDATE technical_data_entries SET category=?,parameter=?,value=?,unit=?,notes=?,work_tags=?,source_type=?,source_name=?,source_ref=?,source_date=?,verified=? WHERE id=?`).run(data.category||'NOTE',data.parameter||'',data.value||'',data.unit||'',data.notes||'',data.work_tags||'',data.source_type||'WORKSHOP',data.source_name||'',data.source_ref||'',data.source_date||'',data.verified?1:0,id);return true})
ipcMain.handle('technicalData:remove',(_,id)=>{getDb().prepare('UPDATE technical_data_entries SET deleted_at=CURRENT_TIMESTAMP WHERE id=?').run(id);return true})

// --- 0.38 DEV: interactive technical documentation --------------------------
function manualAssetDir(){const d=path.join(app.getPath('userData'),'technical-manuals');fs.mkdirSync(d,{recursive:true});return d}
function manualMime(ext){ext=String(ext||'').toLowerCase();if(ext==='.pdf')return'application/pdf';if(ext==='.svg')return'image/svg+xml';if(ext==='.webp')return'image/webp';if(ext==='.png')return'image/png';return'image/jpeg'}
function manualAssetData(row){if(!row?.file_path||!fs.existsSync(row.file_path))return null;try{return `data:${row.mime||manualMime(path.extname(row.file_path))};base64,${fs.readFileSync(row.file_path).toString('base64')}`}catch{return null}}
ipcMain.handle('technicalManual:list',(_e,filter={})=>{const db=getDb(),where=['1=1'],args=[];const q=String(filter.query||'').trim();if(q){where.push('(title LIKE ? OR section LIKE ? OR subsection LIKE ? OR make LIKE ? OR model LIKE ? OR engine_code LIKE ? OR work_tags LIKE ? OR notes LIKE ?)');for(let i=0;i<8;i++)args.push(`%${q}%`)}if(filter.make){where.push("lower(COALESCE(make,''))=lower(?)");args.push(filter.make)}if(filter.model){where.push("lower(COALESCE(model,''))=lower(?)");args.push(filter.model)}if(filter.engine_code){where.push("lower(COALESCE(engine_code,''))=lower(?)");args.push(filter.engine_code)}return db.prepare(`SELECT p.*,(SELECT COUNT(*) FROM technical_manual_hotspots h WHERE h.manual_page_id=p.id) hotspot_count,(SELECT COUNT(*) FROM technical_manual_steps s WHERE s.manual_page_id=p.id) step_count FROM technical_manual_pages p WHERE ${where.join(' AND ')} ORDER BY make,model,section,sort_order,title LIMIT 500`).all(...args)})
ipcMain.handle('technicalManual:get',(_e,id)=>{const db=getDb(),page=db.prepare('SELECT * FROM technical_manual_pages WHERE id=?').get(id);if(!page)return null;return{page,hotspots:db.prepare('SELECT * FROM technical_manual_hotspots WHERE manual_page_id=? ORDER BY id').all(id),steps:db.prepare('SELECT * FROM technical_manual_steps WHERE manual_page_id=? ORDER BY step_no,id').all(id),assetData:manualAssetData(page)}})
ipcMain.handle('technicalManual:create',(_e,data={})=>{const db=getDb();const r=db.prepare(`INSERT INTO technical_manual_pages(title,section,subsection,make,model,generation,year_from,year_to,engine,engine_code,gearbox_code,work_tags,page_type,file_path,mime,source_type,source_name,source_ref,source_date,verification_level,notes,sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(data.title||'Nowa strona',data.section||'Ogólne',data.subsection||'',data.make||'',data.model||'',data.generation||'',data.year_from||null,data.year_to||null,data.engine||'',data.engine_code||'',data.gearbox_code||'',data.work_tags||'',data.page_type||'DIAGRAM',data.file_path||'',data.mime||'',data.source_type||'WORKSHOP',data.source_name||'',data.source_ref||'',data.source_date||'',data.verification_level||'WORKSHOP',data.notes||'',Number(data.sort_order)||0);return{id:Number(r.lastInsertRowid)}})
ipcMain.handle('technicalManual:update',(_e,{id,data})=>{getDb().prepare(`UPDATE technical_manual_pages SET title=?,section=?,subsection=?,make=?,model=?,generation=?,year_from=?,year_to=?,engine=?,engine_code=?,gearbox_code=?,work_tags=?,source_type=?,source_name=?,source_ref=?,source_date=?,verification_level=?,notes=?,sort_order=? WHERE id=?`).run(data.title||'',data.section||'Ogólne',data.subsection||'',data.make||'',data.model||'',data.generation||'',data.year_from||null,data.year_to||null,data.engine||'',data.engine_code||'',data.gearbox_code||'',data.work_tags||'',data.source_type||'WORKSHOP',data.source_name||'',data.source_ref||'',data.source_date||'',data.verification_level||'WORKSHOP',data.notes||'',Number(data.sort_order)||0,id);return true})
ipcMain.handle('technicalManual:pickAsset',async(_e,data={})=>{const r=await dialog.showOpenDialog({properties:['openFile'],filters:[{name:'Dokumentacja techniczna',extensions:['jpg','jpeg','png','webp','svg','pdf']}]});if(r.canceled||!r.filePaths[0])return null;const src=r.filePaths[0],ext=path.extname(src).toLowerCase(),dst=path.join(manualAssetDir(),`${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);fs.copyFileSync(src,dst);const db=getDb();const title=data.title||path.basename(src,path.extname(src));const rr=db.prepare(`INSERT INTO technical_manual_pages(title,section,subsection,make,model,generation,year_from,year_to,engine,engine_code,gearbox_code,work_tags,page_type,file_path,mime,source_type,source_name,source_ref,source_date,verification_level,notes,sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(title,data.section||'Import',data.subsection||'',data.make||'',data.model||'',data.generation||'',data.year_from||null,data.year_to||null,data.engine||'',data.engine_code||'',data.gearbox_code||'',data.work_tags||'',ext==='.pdf'?'PDF':'IMAGE',dst,manualMime(ext),data.source_type||'CAPTURED',data.source_name||path.basename(src),data.source_ref||'',data.source_date||'',data.verification_level||'WORKSHOP',data.notes||'',Number(data.sort_order)||0);return{id:Number(rr.lastInsertRowid),title,file_path:dst,mime:manualMime(ext)}})
ipcMain.handle('technicalManual:captureClipboard',(_e,data={})=>{const image=clipboard.readImage();if(image.isEmpty())return{ok:false,error:'Schowek nie zawiera obrazu.'};const png=image.toPNG(),dst=path.join(manualAssetDir(),`${Date.now()}-${crypto.randomBytes(4).toString('hex')}.png`);fs.writeFileSync(dst,png);const db=getDb();const rr=db.prepare(`INSERT INTO technical_manual_pages(title,section,subsection,make,model,generation,year_from,year_to,engine,engine_code,gearbox_code,work_tags,page_type,file_path,mime,source_type,source_name,source_ref,source_date,verification_level,notes,sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(data.title||`Przechwycona instrukcja ${new Date().toLocaleDateString('pl-PL')}`,data.section||'Przechwycone',data.subsection||'',data.make||'',data.model||'',data.generation||'',data.year_from||null,data.year_to||null,data.engine||'',data.engine_code||'',data.gearbox_code||'',data.work_tags||'','IMAGE',dst,'image/png','CAPTURED',data.source_name||'Schowek Windows',data.source_ref||'',data.source_date||'',data.verification_level||'WORKSHOP',data.notes||'',Number(data.sort_order)||0);return{ok:true,id:Number(rr.lastInsertRowid)}})
ipcMain.handle('technicalManual:remove',(_e,id)=>{const db=getDb(),p=db.prepare('SELECT file_path FROM technical_manual_pages WHERE id=?').get(id);if(p?.file_path){try{fs.unlinkSync(p.file_path)}catch{}}db.prepare('DELETE FROM technical_manual_pages WHERE id=?').run(id);return true})
ipcMain.handle('technicalManual:openAsset',(_e,id)=>{const p=getDb().prepare('SELECT file_path FROM technical_manual_pages WHERE id=?').get(id);if(p?.file_path)shell.openPath(p.file_path);return true})
ipcMain.handle('technicalManual:openSource',(_e,id)=>{const p=getDb().prepare('SELECT source_ref FROM technical_manual_pages WHERE id=?').get(id);if(p?.source_ref&&/^https?:\/\//i.test(p.source_ref))shell.openExternal(p.source_ref);return true})
ipcMain.handle('technicalManual:addHotspot',(_e,{pageId,data})=>{const d=data||{},r=getDb().prepare(`INSERT INTO technical_manual_hotspots(manual_page_id,x,y,w,h,label,kind,value,unit,angle,note,source_type,source_name,source_ref,verification_level,technical_data_id,part_hint,tool_hint,sequence_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(pageId,Math.max(0,Math.min(1,+d.x||0.5)),Math.max(0,Math.min(1,+d.y||0.5)),+d.w||0.03,+d.h||0.03,d.label||'Punkt techniczny',d.kind||'TORQUE',d.value||'',d.unit||'',d.angle||'',d.note||'',d.source_type||'WORKSHOP',d.source_name||'',d.source_ref||'',d.verification_level||'WORKSHOP',d.technical_data_id||null,d.part_hint||'',d.tool_hint||'',d.sequence_ref||'');return{id:Number(r.lastInsertRowid)}})
ipcMain.handle('technicalManual:updateHotspot',(_e,{id,data})=>{const d=data||{};getDb().prepare(`UPDATE technical_manual_hotspots SET x=?,y=?,label=?,kind=?,value=?,unit=?,angle=?,note=?,source_type=?,source_name=?,source_ref=?,verification_level=?,technical_data_id=?,part_hint=?,tool_hint=?,sequence_ref=? WHERE id=?`).run(+d.x||0,+d.y||0,d.label||'',d.kind||'TORQUE',d.value||'',d.unit||'',d.angle||'',d.note||'',d.source_type||'WORKSHOP',d.source_name||'',d.source_ref||'',d.verification_level||'WORKSHOP',d.technical_data_id||null,d.part_hint||'',d.tool_hint||'',d.sequence_ref||'',id);return true})
ipcMain.handle('technicalManual:removeHotspot',(_e,id)=>{getDb().prepare('DELETE FROM technical_manual_hotspots WHERE id=?').run(id);return true})
ipcMain.handle('technicalManual:addStep',(_e,{pageId,data})=>{const db=getDb(),next=db.prepare('SELECT COALESCE(MAX(step_no),0)+1 n FROM technical_manual_steps WHERE manual_page_id=?').get(pageId).n,d=data||{},r=db.prepare(`INSERT INTO technical_manual_steps(manual_page_id,step_no,title,instruction,warning,tool,technical_data_id) VALUES (?,?,?,?,?,?,?)`).run(pageId,d.step_no||next,d.title||`Krok ${next}`,d.instruction||'',d.warning||'',d.tool||'',d.technical_data_id||null);return{id:Number(r.lastInsertRowid)}})
ipcMain.handle('technicalManual:updateStep',(_e,{id,data})=>{const d=data||{};getDb().prepare('UPDATE technical_manual_steps SET step_no=?,title=?,instruction=?,warning=?,tool=?,technical_data_id=? WHERE id=?').run(+d.step_no||1,d.title||'',d.instruction||'',d.warning||'',d.tool||'',d.technical_data_id||null,id);return true})
ipcMain.handle('technicalManual:removeStep',(_e,id)=>{getDb().prepare('DELETE FROM technical_manual_steps WHERE id=?').run(id);return true})
ipcMain.handle('technicalManual:searchOnline',async(_e,data={})=>{
  const result=await searchTechnicalManuals(fetch,data),db=getDb()
  const save=db.prepare(`INSERT INTO technical_manual_sources(make,model,year,engine,engine_code,title,url,snippet,domain,source_kind,provider,relevance)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(make,model,year,engine_code,url) DO UPDATE SET title=excluded.title,snippet=excluded.snippet,domain=excluded.domain,source_kind=excluded.source_kind,provider=excluded.provider,relevance=excluded.relevance,last_checked_at=CURRENT_TIMESTAMP`)
  const find=db.prepare(`SELECT id,status FROM technical_manual_sources WHERE make=? AND model=? AND year=? AND engine_code=? AND url=?`)
  const persist=db.transaction(rows=>rows.map(row=>{save.run(row.make,row.model,row.year,row.engine||'',row.engine_code||'',row.title,row.url,row.snippet||'',row.domain||'',row.source_kind||'WEB',row.provider||'',Number(row.relevance)||0);const saved=find.get(row.make,row.model,row.year,row.engine_code||'',row.url);return{...row,db_id:saved?.id,status:saved?.status||'DISCOVERED'}}))
  result.results=persist(result.results)
  result.groups=result.groups.map(group=>({...group,results:result.results.filter(row=>row.engine_key===group.key)}))
  return result
})
ipcMain.handle('technicalManual:onlineSources',(_e,filter={})=>{
  const db=getDb(),where=['1=1'],args=[]
  for(const key of ['make','model','year'])if(filter[key]!==undefined&&filter[key]!==''){where.push(`${key}=?`);args.push(filter[key])}
  return db.prepare(`SELECT * FROM technical_manual_sources WHERE ${where.join(' AND ')} ORDER BY relevance DESC,title LIMIT 200`).all(...args)
})
ipcMain.handle('technicalManual:openOnlineSource',(_e,id)=>{const row=getDb().prepare('SELECT url FROM technical_manual_sources WHERE id=?').get(id);if(row?.url&&/^https?:\/\//i.test(row.url))shell.openExternal(row.url);return true})
ipcMain.handle('technicalManual:importOnlineSource',(_e,id)=>{
  const db=getDb(),source=db.prepare('SELECT * FROM technical_manual_sources WHERE id=?').get(id)
  if(!source)throw new Error('Nie znaleziono wybranego źródła.')
  const existing=db.prepare(`SELECT id FROM technical_manual_pages
    WHERE source_ref=?
      AND lower(COALESCE(make,''))=lower(?)
      AND lower(COALESCE(model,''))=lower(?)
      AND lower(COALESCE(engine_code,''))=lower(?)
    LIMIT 1`).get(source.url,source.make,source.model,source.engine_code||'')
  if(existing){db.prepare("UPDATE technical_manual_sources SET status='IMPORTED' WHERE id=?").run(id);return{id:existing.id,existing:true}}
  const added=db.prepare(`INSERT INTO technical_manual_pages(title,section,subsection,make,model,year_from,year_to,engine,engine_code,page_type,source_type,source_name,source_ref,source_date,verification_level,notes)
    VALUES (?,?,?,?,?,?,?,?,?,'LINK','ONLINE_INDEX',?,?,?,?,?)`).run(source.title,'Serwisówki online',source.source_kind||'WWW',source.make,source.model,source.year,source.year,source.engine||'',source.engine_code||'',source.provider||source.domain||'Internet',source.url,new Date().toISOString().slice(0,10),'UNVERIFIED',source.snippet||'Wynik indeksowania internetu. Zweryfikuj zgodność z VIN i kodem silnika przed użyciem.')
  db.prepare("UPDATE technical_manual_sources SET status='IMPORTED' WHERE id=?").run(id)
  return{id:Number(added.lastInsertRowid),existing:false}
})

// --- 0.32.2 DEV: procedure bundles -----------------------------------------
// --- 0.34 DEV: custom workshop procedure templates ------------------------
const parseWorkTemplate=x=>{if(!x)return x;for(const k of ['pre_json','steps_json','qc_json','parts_json','materials_json','recommendations_json','safety_json']){try{x[k.replace('_json','')]=JSON.parse(x[k]||'[]')}catch{x[k.replace('_json','')]=[]}}return x}
ipcMain.handle('workTemplates:list',()=>getDb().prepare("SELECT * FROM work_templates WHERE deleted_at IS NULL AND active=1 ORDER BY group_name,name").all().map(parseWorkTemplate))
ipcMain.handle('workTemplates:create',(_d,data)=>{const db=getDb();const j=x=>JSON.stringify(Array.isArray(x)?x:[]);const r=db.prepare(`INSERT INTO work_templates(name,group_name,variant,scope,hours,rate,pre_json,steps_json,qc_json,parts_json,materials_json,recommendations_json,safety_json,active) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1)`).run(data.name||'Własna procedura',data.group_name||'Własne',data.variant||'standard',data.scope||'',+data.hours||1,Number(data.rate??0),j(data.pre),j(data.steps),j(data.qc),j(data.parts),j(data.materials),j(data.recommendations),j(data.safety));return{id:Number(r.lastInsertRowid)}})
ipcMain.handle('workTemplates:update',(_d,{id,data})=>{const db=getDb();const j=x=>JSON.stringify(Array.isArray(x)?x:[]);db.prepare(`UPDATE work_templates SET name=?,group_name=?,variant=?,scope=?,hours=?,rate=?,pre_json=?,steps_json=?,qc_json=?,parts_json=?,materials_json=?,recommendations_json=?,safety_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(data.name||'Własna procedura',data.group_name||'Własne',data.variant||'standard',data.scope||'',+data.hours||1,Number(data.rate??0),j(data.pre),j(data.steps),j(data.qc),j(data.parts),j(data.materials),j(data.recommendations),j(data.safety),id);return true})
ipcMain.handle('workTemplates:remove',(_d,id)=>{getDb().prepare('UPDATE work_templates SET active=0,deleted_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(id);return true})

ipcMain.handle('procedures:list',(_,orderId)=>getDb().prepare('SELECT * FROM work_procedure_runs WHERE order_id=? ORDER BY id DESC').all(orderId).map(x=>{for(const k of ['pre_json','steps_json','qc_json','recommendations_json','safety_json','parts_json','materials_json','technical_json','progress_json']){try{x[k.replace('_json','')]=JSON.parse(x[k]|| (k==='progress_json'?'{}':'[]'))}catch{x[k.replace('_json','')]=k==='progress_json'?{}:[]}}return x}))
ipcMain.handle('procedures:createBundle',(_,{orderId,data})=>{const db=getDb();requireEditableOrder(db,orderId);const result=createSmartJob(db,{orderId,data,idempotencyKey:data.idempotency_key});syncOrderItemTotals(orderId);return result})
ipcMain.handle('repairs:list',(_,orderId)=>listRepairOperations(getDb(),orderId))
ipcMain.handle('repairs:reserveInventory',(_,{operationId,inventoryPartId,qty,eventKey})=>{const db=getDb(),row=db.prepare('SELECT order_id FROM order_repair_operations WHERE id=?').get(operationId);if(row)requireEditableOrder(db,row.order_id);return reserveInventoryPart(db,{operationId,inventoryPartId,qty,eventKey})})
ipcMain.handle('repairs:issuePart',(_,{repairPartId,qty,eventKey})=>{const db=getDb(),row=db.prepare('SELECT order_id FROM repair_parts WHERE id=?').get(repairPartId);if(row)requireEditableOrder(db,row.order_id);const result=issueRepairPart(db,{repairPartId,qty,eventKey});if(row)syncOrderItemTotals(row.order_id);return result})
ipcMain.handle('repairs:returnPart',(_,{repairPartId,qty,eventKey})=>{const db=getDb(),row=db.prepare('SELECT order_id FROM repair_parts WHERE id=?').get(repairPartId);if(row)requireEditableOrder(db,row.order_id);const result=returnRepairPart(db,{repairPartId,qty,eventKey});if(row)syncOrderItemTotals(row.order_id);return result})
ipcMain.handle('repairs:cancelReservation',(_,{repairPartId,qty,eventKey})=>{const db=getDb(),row=db.prepare('SELECT order_id FROM repair_parts WHERE id=?').get(repairPartId);if(row)requireEditableOrder(db,row.order_id);return cancelRepairPartReservation(db,{repairPartId,qty,eventKey})})
ipcMain.handle('repairs:installPart',(_,{repairPartId,qty,eventKey})=>{const db=getDb(),row=db.prepare('SELECT order_id FROM repair_parts WHERE id=?').get(repairPartId);if(row)requireEditableOrder(db,row.order_id);const result=installRepairPart(db,{repairPartId,qty,eventKey});if(row){reconcileOrderPartWait(db,row.order_id);syncCloseoutAutomation(row.order_id)}return result})
ipcMain.handle('repairs:update',(_,{operationId,data})=>{const db=getDb(),row=db.prepare('SELECT order_id FROM order_repair_operations WHERE id=?').get(operationId);if(row)requireEditableOrder(db,row.order_id);const result=updateRepairOperation(db,{operationId,data});if(row)syncOrderItemTotals(row.order_id);return result})
ipcMain.handle('repairs:estimate',(_,orderId)=>orderEstimate(getDb(),orderId))
ipcMain.handle('repairs:snapshotEstimate',(_,{orderId,quoteId,status})=>snapshotEstimate(getDb(),{orderId,quoteId,status}))
ipcMain.handle('dvi:list',(_,orderId)=>listDvi(getDb(),orderId))
ipcMain.handle('dvi:create',(_,{orderId,author})=>createDviInspection(getDb(),{orderId,author}))
ipcMain.handle('dvi:addItem',(_,{inspectionId,data})=>addDviItem(getDb(),{inspectionId,data}))
ipcMain.handle('dvi:updateItem',(_,{itemId,data})=>{
 const db=getDb(),item=db.prepare('SELECT i.*,d.order_id FROM dvi_items i JOIN dvi_inspections d ON d.id=i.inspection_id WHERE i.id=?').get(Number(itemId))
 if(!item)throw new Error('Pozycja DVI nie istnieje.')
 requireEditableOrder(db,item.order_id)
 if(item.repair_operation_id)throw new Error('Pozycja jest powiązana z naprawą; najpierw rozlicz naprawę.')
 const status=String(data.status||item.status).toUpperCase()
 if(!['OK','OBSERVATION','REPAIR'].includes(status))throw new Error('Nieprawidłowy status DVI.')
 const description=String(data.description??item.description).trim(),area=String(data.area??item.area).trim()
 if(!description||!area)throw new Error('Uzupełnij obszar i opis.')
 db.prepare("UPDATE dvi_items SET area=?,description=?,status=?,proposed_amount=?,decision=CASE WHEN ?='REPAIR' THEN 'PENDING' ELSE decision END WHERE id=?")
  .run(area,description,status,Math.max(0,Number(data.amount??item.proposed_amount)||0),status,item.id)
 return {ok:true,id:item.id}
})
ipcMain.handle('dvi:removeItem',(_,itemId)=>{
 const db=getDb(),item=db.prepare('SELECT i.*,d.order_id FROM dvi_items i JOIN dvi_inspections d ON d.id=i.inspection_id WHERE i.id=?').get(Number(itemId))
 if(!item)throw new Error('Pozycja DVI nie istnieje.')
 requireEditableOrder(db,item.order_id)
 if(item.repair_operation_id)throw new Error('Pozycja jest powiązana z naprawą — nie można jej usunąć.')
 db.prepare('DELETE FROM dvi_items WHERE id=?').run(item.id)
 return {ok:true,id:item.id}
})
ipcMain.handle('dvi:decide',(_,{itemId,decision,decidedBy})=>decideDviItem(getDb(),{itemId,decision,decidedBy}))
ipcMain.handle('dvi:convertToRepair',(_,{itemId,data})=>convertDviItemToRepair(getDb(),{itemId,data}))
ipcMain.handle('dvi:createToken',(_,{inspectionId,ttlHours})=>createDviToken(getDb(),{inspectionId,ttlHours}))
ipcMain.handle('dvi:resolveToken',(_,{token})=>resolveDviToken(getDb(),{token}))
ipcMain.handle('dvi:decideWithToken',(_,{token,itemId,decision,decidedBy})=>decideDviItemWithToken(getDb(),{token,itemId,decision,decidedBy}))
ipcMain.handle('dvi:pickMedia',async(_,{orderId,itemId})=>{const item=getDb().prepare(`SELECT i.id,d.order_id FROM dvi_items i JOIN dvi_inspections d ON d.id=i.inspection_id WHERE i.id=?`).get(Number(itemId));if(!item||Number(item.order_id)!==Number(orderId))throw new Error('Pozycja DVI nie należy do tego zlecenia.');const result=await dialog.showOpenDialog({properties:['openFile','multiSelections'],filters:[{name:'Zdjęcia i filmy DVI',extensions:['jpg','jpeg','png','webp','mp4','mov','m4v']}]});if(result.canceled)return[];const dir=path.join(app.getPath('userData'),'attachments',String(orderId),'dvi');fs.mkdirSync(dir,{recursive:true});const output=[];for(const source of result.filePaths){const stat=fs.statSync(source);if(stat.size>25*1024*1024)throw new Error('Plik DVI przekracza limit 25 MB.');const ext=path.extname(source).toLowerCase(),video=['.mp4','.mov','.m4v'].includes(ext),mime=video?`video/${ext.slice(1).replace('mov','quicktime')}`:`image/${ext.slice(1).replace('jpg','jpeg')}`,target=path.join(dir,`${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);fs.copyFileSync(source,target);const buffer=fs.readFileSync(target),attachment=getDb().prepare(`INSERT INTO attachments(order_id,name,file_path,mime,size_bytes,sha256,category,dvi_item_id) VALUES (?,?,?,?,?,?,?,?)`).run(orderId,path.basename(source),target,mime,buffer.length,crypto.createHash('sha256').update(buffer).digest('hex'),'DVI',itemId);getDb().prepare('INSERT INTO dvi_media(dvi_item_id,attachment_id,media_type) VALUES (?,?,?)').run(itemId,attachment.lastInsertRowid,video?'VIDEO':'IMAGE');output.push({id:Number(attachment.lastInsertRowid),name:path.basename(source),media_type:video?'VIDEO':'IMAGE'})}return output})
ipcMain.handle('procedures:toggle',(_,{id,key,checked})=>{const db=getDb();const row=db.prepare('SELECT order_id,progress_json FROM work_procedure_runs WHERE id=?').get(id);if(!row)return false;requireEditableOrder(db,row.order_id);let p={};try{p=JSON.parse(row.progress_json||'{}')}catch{}p[key]=!!checked;db.prepare('UPDATE work_procedure_runs SET progress_json=? WHERE id=?').run(JSON.stringify(p),id);return true})
ipcMain.handle('procedures:setProgress',(_,{id,progress})=>{const db=getDb(),row=db.prepare('SELECT order_id FROM work_procedure_runs WHERE id=?').get(id);if(!row)return false;requireEditableOrder(db,row.order_id);const clean=Object.fromEntries(Object.entries(progress||{}).filter(([key])=>/^(pre|steps|qc):\d+$/.test(key)).map(([key,value])=>[key,!!value]));db.prepare('UPDATE work_procedure_runs SET progress_json=? WHERE id=?').run(JSON.stringify(clean),id);return true})
ipcMain.handle('procedures:remove',(_,id)=>{const db=getDb(),row=db.prepare('SELECT order_id FROM work_procedure_runs WHERE id=?').get(id);if(!row)return false;requireEditableOrder(db,row.order_id);db.prepare('DELETE FROM work_procedure_runs WHERE id=?').run(id);return true})
ipcMain.handle('jobParts:update',(_,{id,data})=>{const db=getDb(),part=db.prepare('SELECT * FROM job_part_orders WHERE id=?').get(id);if(!part)return false;requireEditableOrder(db,part.order_id);let price=+data.unit_price||0;if(!price&&+data.unit_cost>0)price=Math.round((+data.unit_cost)*(1+partMarkup(+data.unit_cost))*100)/100;const supplierName=data.supplier_name||(data.supplier_id?db.prepare('SELECT name FROM suppliers WHERE id=?').get(data.supplier_id)?.name:'')||'';const qty=wholePartQuantity(data.qty),cost=+data.unit_cost||0;const tx=db.transaction(()=>{db.prepare(`UPDATE job_part_orders SET supplier_id=?,supplier_name=?,part_no=?,oe_number=?,inventory_part_id=?,barcode=?,brand=?,vehicle_fitment=?,cross_numbers=?,lookup_source=?,lookup_url=?,name=?,qty=?,unit_cost=?,unit_price=?,external_order_no=?,expected_at=?,notes=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(data.supplier_id||null,supplierName,data.part_no||'',data.oe_number||'',data.inventory_part_id||null,normalizeBarcode(data.barcode||''),data.brand||'',data.vehicle_fitment||'',data.cross_numbers||'',data.lookup_source||'',data.lookup_url||'',data.name||'',qty,cost,price,data.external_order_no||'',data.expected_at||null,data.notes||'',id);if(part.status==='ZAMONTOWANE'){const marker=jobPartTechnicalDescription(part.cloud_id);let installed=db.prepare('SELECT id FROM order_items WHERE order_id=? AND technical_description=? ORDER BY id DESC LIMIT 1').get(part.order_id,marker);if(!installed)installed=db.prepare("SELECT id FROM order_items WHERE order_id=? AND kind='CZESC' AND name=? AND ABS(qty-?)<0.0001 AND ABS(unit_cost-?)<0.0001 ORDER BY id DESC LIMIT 1").get(part.order_id,part.name,part.qty,part.unit_cost);if(installed){db.prepare(`UPDATE order_items SET name=?,qty=?,unit_cost=?,unit_price=?,part_no=?,oe_number=?,supplier=?,notes=?,technical_description=? WHERE id=?`).run(data.name||'',qty,cost,price,data.part_no||'',data.oe_number||'',supplierName,data.notes||'',marker,installed.id);syncOrderItemTotals(part.order_id)}}db.prepare(`INSERT INTO order_events(order_id,event_type,title,details) VALUES (?,?,?,?)`).run(part.order_id,'PART_PRICE_UPDATED','Zmieniono cenę części',`${data.name||part.name} · zakup ${formatMoney(cost)} · klient ${formatMoney(price)}`);return true});return tx()})
