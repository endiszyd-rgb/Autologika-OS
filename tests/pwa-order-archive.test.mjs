import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

// BUG-22: zamknięcie zlecenia w PWA kończy włączony licznik czasu, jak na PC.
const source=(await readFile(new URL('../src/platform/pwa-client.js',import.meta.url),'utf8')).replace("'./pwa-identifiers.mjs'",JSON.stringify(new URL('../src/platform/pwa-identifiers.mjs',import.meta.url).href)).replaceAll('import.meta.env','({})')
const {PwaCloudClient}=await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)

async function setup(){
 const cloud=new PwaCloudClient();let requests=0,fail=false
 cloud.session={user:{id:'workshop'},access_token:'test'};cloud.loaded=true
 cloud.request=async(_path,options)=>{if(options.method==='GET')return [];if(fail)throw new Error('Connection lost');requests++;return JSON.parse(options.body)}
 globalThis.__pwaApiTestCloud=cloud
 const stub=`data:text/javascript;base64,${Buffer.from('export const pwaCloud=globalThis.__pwaApiTestCloud\n//'+Math.random()).toString('base64')}`
 let apiSource=(await readFile(new URL('../src/platform/pwa-api.js',import.meta.url),'utf8')).replace("'./pwa-client.js'",JSON.stringify(stub))
 apiSource=apiSource.replace(/from '(\.[^']+)'/g,(_m,path)=>`from ${JSON.stringify(new URL(path,new URL('../src/platform/pwa-api.js',import.meta.url)).href)}`)
 const api=(await import(`data:text/javascript;base64,${Buffer.from(apiSource).toString('base64')}`)).createPwaApi()
 const order=await cloud.upsert('orders',{status:'GOTOWE',wait_state:'KLIENT'},'order-1'),other=await cloud.upsert('orders',{status:'NAPRAWA'},'order-2')
 const log=(target,started,extra={})=>cloud.upsert('work_logs',{order_cloud_id:String(target.id),worker:'Właściciel',started_at:new Date(Date.now()-started*60000).toISOString(),ended_at:null,...extra})
 return{cloud,api,order,other,log,requests:()=>requests,fail:value=>{fail=value}}
}

for(const [name,close,field] of [['archiwum',(api,id)=>api.orders.archive(id),'archived_at'],['wydanie',(api,id)=>api.closeout.complete(id),'closed_at']])test(`${name}: licznik czasu kończy się razem ze zleceniem, jednym zapisem`,async()=>{
 const {cloud,api,order,other,log,requests}=await setup(),running=await log(order,95),done=await log(order,300,{ended_at:'2026-12-01T10:00:00.000Z',duration_minutes:42}),elsewhere=await log(other,10),before=requests()
 const result=await close(api,order.id);assert.equal(result.ok,true);assert.equal(requests()-before,1,'jeden zapis zbiorczy')
 const saved=await cloud.get('work_logs',running.id);assert.ok(saved.ended_at);assert.equal(saved.duration_minutes,95);assert.equal((await cloud.get('work_logs',done.id)).duration_minutes,42)
 assert.deepEqual((await api.worklog.active()).map(row=>row.id),[elsewhere.id],'licznik innego zlecenia działa dalej')
 const fresh=await cloud.get('orders',order.id);assert.ok(fresh[field]);if(field==='closed_at'){assert.equal(fresh.status,'WYDANE');assert.equal(fresh.wait_state,'BRAK')}
 const events=(await cloud.list('order_events')).filter(e=>/zakończono aktywne timery: 1 \(95 min\)/.test(e.details));assert.equal(events.length,1)
 await close(api,order.id);assert.equal(requests()-before,1,'ponowienie niczego nie dopisuje')
})

test('błąd zapisu niczego nie zmienia, a odmowa archiwizacji zostawia licznik włączony',async()=>{
 const {cloud,api,order,other,log,fail}=await setup(),running=await log(order,5),active=await log(other,5)
 fail(true);await assert.rejects(api.orders.archive(order.id),/Connection lost/);assert.equal((await api.closeout.complete(order.id)).ok,false)
 assert.equal((await cloud.get('orders',order.id)).status,'GOTOWE');assert.ok(!(await cloud.get('orders',order.id)).archived_at);assert.equal((await cloud.get('work_logs',running.id)).ended_at,null)
 fail(false);assert.equal((await api.orders.archive(other.id)).ok,false);assert.equal((await cloud.get('work_logs',active.id)).ended_at,null)
})
