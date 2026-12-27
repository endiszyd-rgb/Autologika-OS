// Szkody w PWA: ta sama usługa co na PC, magazynem jest Supabase (sync_records + prywatny zasobnik claim-files).
import serviceModule from '../../shared/claims/service.cjs'
import extractModule from '../../shared/claims/extract.cjs'
import model from '../../shared/claims/model.cjs'
import {sameId} from './pwa-data.mjs'
const {createClaimsService,purgeDeletedFiles,sha256}=serviceModule
const BUCKET='claim-files'
const safeName=name=>String(name||'plik').normalize('NFD').replace(/[^a-zA-Z0-9._-]+/g,'-').slice(-100)||'plik'
const bucketHint=error=>/bucket not found/i.test(String(error?.message||''))?new Error('W Supabase brakuje zasobnika claim-files. Uruchom migrację szkód na PC: Ustawienia, kopiuj schemat chmury.'):error

export function createPwaStore(cloud,{getOrder}){
 let purged=false
 const setting=async key=>(await cloud.list('app_settings')).find(row=>row.setting_key===key)
 return{
  list:async(entity,{claim_id}={})=>(await cloud.list(entity)).filter(row=>claim_id==null||sameId(row.claim_id,claim_id)),
  get:(entity,id)=>cloud.get(entity,String(id)),
  async commit(ops){
   const ids=ops.map(op=>op.id?cloud.resolveCloudId(op.entity,String(op.id)):op.cloudId||crypto.randomUUID())
   const saved=await cloud.upsertMany(ops.map((op,i)=>({entity:op.entity,cloudId:ids[i],remove:!!op.remove,payload:op.remove?(op.entity==='claim_files'?{ocr_text:null}:{}):Object.fromEntries(Object.entries(op.data||{}).filter(([key])=>key!=='file_path').map(([key,value])=>[key,value&&typeof value==='object'&&'ref' in value?ids[value.ref]:value]))})))
   // Plik czeka w chmurze 30 dni na ewentualny podpis z urządzenia offline. Przy okazji znikają pliki po tym terminie.
   if(!purged&&ops.some(op=>op.remove&&op.entity==='claim_files')){purged=true;await purgeDeletedFiles({request:(route,options)=>cloud.request(route,options),workshopId:cloud.user.id,bucket:BUCKET}).catch(()=>{})}
   return saved
  },
  order:id=>getOrder(id),
  orderItems:async id=>(await cloud.list('order_items')).filter(row=>sameId(row.order_id,id)),
  vehicle:id=>cloud.get('vehicles',String(id)),
  customer:id=>cloud.get('customers',String(id)),
  setting:async key=>(await setting(key))?.value||null,
  setSetting:async(key,value)=>cloud.upsert('app_settings',{setting_key:key,value},(await setting(key))?.cloud_id||key.replaceAll('_','-')),
  hourlyRate:async()=>{try{return JSON.parse((await setting('work_catalog_overrides_v2'))?.value||'{}').__repair_pricing_v1?.hourlyRate||null}catch{return null}}
 }
}

async function recognize({bytes}){
 const {createWorker}=await import('tesseract.js'),base=new URL('ocr/',new URL(import.meta.env.BASE_URL,location.href)).href
 const worker=await createWorker('pol',1,{workerPath:base+'worker.min.js',corePath:base+'tesseract-core-lstm.wasm.js',langPath:base,gzip:true})
 try{await worker.setParameters({preserve_interword_spaces:'1'});const {data}=await worker.recognize(new Blob([bytes]),{rotateAuto:true},{text:true});return{text:data.text,confidence:Math.round(data.confidence||0)}}finally{await worker.terminate().catch(()=>{})}
}

export function createPwaClaims(cloud,{getOrder,shareFile}){
 const service=createClaimsService(createPwaStore(cloud,{getOrder})),signed=(id,seconds)=>cloud.get('claim_files',String(id)).then(row=>row?.storage_path?cloud.createSignedUrl(BUCKET,row.storage_path,seconds):null)
 const urls=new Map()
 const {attention,registerFile,renderDocument,...shared}=service
 const fileOf=async id=>{const row=await cloud.get('claim_files',String(id));if(!row?.storage_path)throw new Error('Plik nie został jeszcze wysłany z komputera.');return{row,blob:await cloud.download(BUCKET,row.storage_path)}}
 const verifiedImage=async(id,expectedSha)=>{
  if(!id)return null
  if(!expectedSha)return signed(id,3600)
  const {blob}=await fileOf(id),bytes=new Uint8Array(await blob.arrayBuffer())
  if(await sha256(bytes)!==expectedSha)throw new Error('Suma kontrolna zdjęcia jest niezgodna.')
  return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob)})
 }

 const api={...shared,
  async addFile({claimId,stage,damageId=null,name,bytes}){
   if(!bytes?.length)throw new Error('Plik jest pusty.');if(bytes.length>model.MAX_FILE)throw new Error('Plik jest większy niż 25 MB.')
   const mime=model.sniffFile(bytes);if(!mime)throw new Error('Dodaj zdjęcie (JPG, PNG, WEBP, HEIC) albo PDF.')
   const cloud_id=crypto.randomUUID(),storage_path=`${cloud.user.id}/${cloud.resolveCloudId('insurance_claims',String(claimId))}/${cloud_id}-${safeName(name)}`
   try{await cloud.upload(BUCKET,storage_path,new Blob([bytes],{type:mime}),{upsert:false})}catch(error){throw bucketHint(error)}
   return registerFile({claimId,file:{cloud_id,stage,damage_id:damageId,name,mime,storage_path,size_bytes:bytes.length,sha256:await sha256(bytes)}})
  },
  async fileUrl({id}){const hit=urls.get(String(id));if(hit&&hit.until>Date.now())return hit.src;const src=await signed(id,3600);if(src)urls.set(String(id),{src,until:Date.now()+3000000});return src},
  async fileBytes({id}){return new Uint8Array(await (await fileOf(id)).blob.arrayBuffer())},
  async openFile({id}){const {row,blob}=await fileOf(id);return shareFile(new File([blob],row.name||'plik',{type:row.mime||blob.type}))},
  async exportDocument({id}){
   const target=window.open('','_blank');if(!target)throw new Error('Przeglądarka zablokowała podgląd. Zezwól na otwieranie okien dla AutoLogika.')
   target.document.write('<!doctype html><p style="font:16px system-ui;padding:24px">Przygotowuję dokument…</p>')
   try{const {html}=await renderDocument({id,imageFor:verifiedImage,logo:new URL('brand/autologika-logo.png',document.baseURI).href});target.document.open();target.document.write(html.replace('</body>','<script>addEventListener("load",()=>setTimeout(()=>print(),300))</script></body>'));target.document.close();return{canceled:false}}catch(error){target.close();throw error}
  },
  async exportCsv({type}){const name={INVOICES:'faktury',PAYMENTS:'wplaty'}[type]||'szkody';await shareFile(new File([await service.exportCsv({type})],`autologika-${name}-${model.localDay()}.csv`,{type:'text/csv'}));return{canceled:false}},
  recognize,
  extract:async({text})=>extractModule.extractDocument(text,{insurers:await service.insurers()}),
  // PWA zapisuje od razu w chmurze, więc druga wersja podpisu nie powstaje. Wybór jest potrzebny tylko na PC.
  signatureVersions:async()=>({conflict:false,sameBody:true,local:null,cloud:null}),
  resolveSignature:async()=>{throw new Error('Wersję dokumentu wybierzesz na komputerze, na którym złożono podpis.')},
  aiStatus:async()=>({ready:false,model:''}),
  aiDraft:async()=>{throw new Error('Szkic z lokalnego AI powstaje w aplikacji Windows.')}
 }
 return{api,attention}
}

