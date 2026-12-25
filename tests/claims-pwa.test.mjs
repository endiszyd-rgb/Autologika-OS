import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createPwaClaims} from '../src/platform/pwa-claims.mjs'
import {PwaCloudClient} from './fixtures/pwa-cloud.mjs'

test('PWA: pełny obieg szkody na rekordach chmury, zgodny z PC',async()=>{
 const cloud=await PwaCloudClient(),order=await cloud.seed(),shared=[],{api,attention}=createPwaClaims(cloud,{getOrder:async id=>({...await cloud.get('orders',id),total:0,cost:0}),shareFile:async file=>shared.push(file)})
 const c=await api.create({data:{order_id:order.id,claim_no:'PWA/1',reported_at:'2026-10-01'}});assert.equal(c.injured_name,'Jan Testowy');const raw=cloud.raw('insurance_claims')[0].payload
 assert.equal(raw.order_cloud_id,'o1');assert.ok(!('order_id' in raw));assert.equal(cloud.raw('claim_events')[0].payload.claim_cloud_id,cloud.raw('insurance_claims')[0].cloud_id)
 const file=await api.addFile({claimId:c.id,stage:'PRZED',name:'zażółć (1).jpg',bytes:Uint8Array.from([255,216,255,224,1,2])});assert.equal(cloud.uploads[0].bucket,'claim-files');assert.match(cloud.uploads[0].path,/^user-1\/[^/]+\/[\w-]+-zaz-o-c-1-\.jpg$/);assert.equal(file.sha256.length,64);await assert.rejects(api.addFile({claimId:c.id,stage:'PRZED',name:'x.html',bytes:new TextEncoder().encode('<script>')}),/zdjęcie/)
 const e=await api.createEstimate({claimId:c.id,source:'WORKSHOP',items:[{name:'Zderzak',category:'CZESC',qty:1,unit_price:1000}]});assert.equal(cloud.raw('claim_estimate_items')[0].payload.estimate_cloud_id,e.cloud_id)
 let d=await api.addPayment({claimId:c.id,data:{amount:600}});assert.equal(cloud.raw('payments')[0].payload.order_cloud_id,'o1');assert.equal(d.payments.length,1);assert.ok((await attention()).some(a=>/minął/.test(a.text)))
 await cloud.remove('payments',d.payments[0].payment_id);d=await api.get({id:c.id});assert.equal(d.payments.length,0,'wpłata usunięta w zleceniu znika ze szkody')
 await api.removeFile({id:file.id});assert.deepEqual(cloud.deleted,[]);await assert.rejects(api.aiDraft({}),/Windows/);await api.exportCsv({type:'CLAIMS'});assert.match(await shared[0].text(),/PWA\/1/)
})
test('PC i PWA wystawiają te same operacje',async()=>{
 const preload=fs.readFileSync(new URL('../electron/preload.cjs',import.meta.url),'utf8'),methods=eval(preload.match(/CLAIM_METHODS=(\[.*?\])/)[1]),{api}=createPwaClaims(await PwaCloudClient(),{getOrder:async()=>null,shareFile:async()=>{}})
 assert.deepEqual(Object.keys(api).sort(),[...methods].sort())
 const ui=fs.readdirSync(new URL('../src/claims/',import.meta.url)).map(f=>fs.readFileSync(new URL(`../src/claims/${f}`,import.meta.url),'utf8')).join('\n');for(const [,name] of ui.matchAll(/api\.claims\.(\w+)/g))assert.ok(methods.includes(name),`api.claims.${name}`)
})


test('PWA: zdjęcie podpisanego raportu pozostaje w chmurze',async()=>{
 const cloud=await PwaCloudClient(),order=await cloud.seed(),{api}=createPwaClaims(cloud,{getOrder:async id=>({...await cloud.get('orders',id),total:0,cost:0}),shareFile:async()=>{}})
 const c=await api.create({data:{order_id:order.id,claim_no:'PHOTO-PWA'}}),bytes=Uint8Array.from([255,216,255,224,1,2])
 const f=await api.addFile({claimId:c.id,stage:'PRZED',name:'signed.jpg',bytes})
 const doc=await api.saveDocument({claimId:c.id,data:await api.draftDocument({claimId:c.id,type:'RAPORT'})})
 await api.signDocument({id:doc.id,role:'Warsztat',name:'Test',strokes:[Array.from({length:12},(_,i)=>[10*i,20+i])]})
 await assert.rejects(api.removeFile({id:f.id}),/podpisanego dokumentu/)
 assert.equal(cloud.deleted.length,0);assert.equal((await api.get({id:c.id})).files.length,1)
 const later=await api.addFile({claimId:c.id,stage:'PO',name:'later.jpg',bytes})
 await api.removeFile({id:later.id});assert.equal(cloud.deleted.length,0,'plik czeka 30 dni na podpis z urządzenia offline');assert.equal((await api.get({id:c.id})).files.length,1)
})

test('sprzątanie: tylko pliki usunięte ponad 30 dni temu, potem rekord bez ścieżki',async()=>{
 const {default:service}=await import('../shared/claims/service.cjs'),calls=[],now=Date.parse('2026-12-31T00:00:00Z')
 const request=async(route,{method,body}={})=>{calls.push([method,decodeURIComponent(route),body&&JSON.parse(body)]);return method==='GET'?[{cloud_id:'f1',payload:{claim_cloud_id:'c1',storage_path:'w/c1/f1.jpg'}}]:null}
 assert.equal(await service.purgeDeletedFiles({request,workshopId:'w',now}),1);assert.deepEqual(calls.map(c=>c[0]),['GET','DELETE','PATCH']);assert.match(calls[0][1],/deleted_at=lt\.2026-12-01T00:00:00\.000Z/);assert.match(calls[0][1],/payload->>storage_path=not\.is\.null/);assert.deepEqual(calls[1][2],{prefixes:['w/c1/f1.jpg']});assert.deepEqual(calls[2][2],{payload:{claim_cloud_id:'c1',storage_path:null}})
})


test('PWA: równoczesne podpisy dwóch ról i ponowienie nie usuwają poprzedniego podpisu',async()=>{
 const cloud=await PwaCloudClient(),order=await cloud.seed(),{api}=createPwaClaims(cloud,{getOrder:async id=>({...await cloud.get('orders',id),total:0,cost:0}),shareFile:async()=>{}})
 const c=await api.create({data:{order_id:order.id}}),doc=await api.saveDocument({claimId:c.id,data:await api.draftDocument({claimId:c.id,type:'CESJA'})})
 const strokes=[Array.from({length:12},(_,i)=>[i*10,20+i])]
 const first={id:doc.id,role:'Cedent',name:'A',strokes},second={id:doc.id,role:'Cesjonariusz',name:'B',strokes}
 await Promise.all([api.signDocument(first),api.signDocument(second)])
 const row=cloud.raw('claim_documents')[0].payload
 assert.equal(row.status,'SIGNED');assert.deepEqual(JSON.parse(row.signatures_json).map(s=>s.role),['Cedent','Cesjonariusz'])
 assert.equal((await api.signDocument(first)).signatures.length,2)
 await assert.rejects(api.signDocument({...first,name:'Inny'}),/już złożony/)
})

test('PWA: dwa urządzenia równocześnie wiążą tę samą wpłatę — jeden wpis finansowy',async()=>{
 const A=await PwaCloudClient(),order=await A.seed()
 const api=cloud=>createPwaClaims(cloud,{getOrder:async id=>({...await cloud.get('orders',id),total:0,cost:0}),shareFile:async()=>{}}).api
 const sa=api(A),c=await sa.create({data:{vehicle_id:order.vehicle_id}})
 await sa.addPayment({claimId:c.id,data:{amount:700}})
 const unlinked= A.raw('claim_payments')[0].cloud_id, B=await PwaCloudClient()
 B.records=new Map(structuredClone([...A.records]));B.localToCloud=new Map(A.localToCloud)
 const sb=api(B),server=new Map(structuredClone([...A.records])),pending=[]
 const request=(path,{method='GET',body}={})=>{
  if(method==='GET'){const params=new URLSearchParams(path.split('?')[1]),type=params.get('entity_type')?.slice(3),id=params.get('cloud_id')?.slice(3),r=server.get(A.key(type,id));return Promise.resolve(r?[structuredClone(r)]:[])}
  if(method==='POST')return new Promise(resolve=>{pending.push({records:JSON.parse(body),resolve});if(pending.length===2)for(const p of pending){for(const r of p.records)server.set(A.key(r.entity_type,r.cloud_id),r);p.resolve(p.records)}})
  throw new Error(method+' '+path)
 }
 A.request=request;B.request=request
 await Promise.all([sa.update({id:c.id,data:{order_id:order.id}}),sb.update({id:c.id,data:{order_id:order.id}})])
 const records=[...server.values()].filter(r=>!r.deleted_at),pay=records.filter(r=>r.entity_type==='payments'),claims=records.filter(r=>r.entity_type==='claim_payments')
 assert.equal(pending.length,2);assert.equal(pay.length,1);assert.equal(pay[0].cloud_id,'claim-payment-'+unlinked)
 assert.equal(pay[0].payload.amount,700);assert.equal(claims.length,1);assert.equal(claims[0].payload.payment_cloud_id,pay[0].cloud_id)
})

test('PWA: zdjęcie szkody idzie bez nadpisywania, pliki zleceń jak dotąd',async()=>{
 const cloud=await PwaCloudClient(),real=Object.getPrototypeOf(cloud).upload,original=globalThis.fetch,sent=[];cloud.token=async()=>'t';cloud.upload=real
 globalThis.fetch=async(url,{headers})=>{sent.push([String(url).includes('/claim-files/')?'claim-files':'order-files',headers['x-upsert']]);return new Response('{}')}
 try{const order=await cloud.seed(),{api}=createPwaClaims(cloud,{getOrder:async id=>({...await cloud.get('orders',id),total:0,cost:0}),shareFile:async()=>{}}),c=await api.create({data:{order_id:order.id,claim_no:'UPLOAD'}});await api.addFile({claimId:c.id,stage:'PRZED',name:'a.jpg',bytes:Uint8Array.from([255,216,255,224,1,2])});await cloud.upload('order-files','u/x.jpg',new Blob(['x']));assert.deepEqual(sent,[['claim-files','false'],['order-files','true']])}finally{globalThis.fetch=original}
})

test('PWA: nowszy zapis z komputera zastępuje kopię w telefonie mimo niższego numeru wersji',async()=>{
 const cloud=await PwaCloudClient(),order=await cloud.seed(),row=cloud.raw('orders')[0],at=ms=>new Date(Date.parse(row.updated_at)+ms).toISOString();row.version=7
 const answer=(title,updated_at)=>{cloud.request=async()=>[{...row,version:2,updated_at,payload:{...row.payload,title}}]}
 answer('Z komputera',at(60000));cloud.localChanges.clear();await cloud.sync(true);assert.equal((await cloud.get('orders',order.id)).title,'Z komputera')
 answer('Stara odpowiedź',at(1000));await cloud.sync(true);assert.equal((await cloud.get('orders',order.id)).title,'Z komputera')
})

test('PWA: eksport oznacza zysk bez kosztu zakupu, dla kosztorysu i zlecenia',async()=>{
 const cloud=await PwaCloudClient(),order=await cloud.seed(),shared=[],{api}=createPwaClaims(cloud,{getOrder:async id=>({...await cloud.get('orders',id),total:3000,cost:0}),shareFile:async f=>shared.push(f)})
 const a=await api.create({data:{order_id:order.id,claim_no:'ZLEC-PWA'}});await cloud.upsert('order_items',{order_id:order.id,kind:'CZESC',name:'Zderzak',qty:1,unit_price:3000,unit_cost:0})
 const b=await api.create({data:{vehicle_id:order.vehicle_id,claim_no:'KOSZT-PWA'}});await api.createEstimate({claimId:b.id,source:'WORKSHOP',items:[{name:'Lampa',category:'CZESC',qty:1,unit_price:500}]})
 const {rows}=await api.overview();for(const id of [a.id,b.id])assert.equal(rows.find(r=>r.id===id).money.missingCost,1)
 await api.exportCsv({type:'CLAIMS'});const lines=(await shared[0].text()).split(/\r?\n/);for(const no of ['ZLEC-PWA','KOSZT-PWA']){const row=lines.find(l=>l.includes(no)).split(';');assert.equal(row[10],'');assert.match(row[12],/bez kosztu zakupu/)}
})
