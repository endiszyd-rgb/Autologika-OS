import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

// BUG-08: zbiorcza zmiana statusu części w PWA nie może kasować nr zamówienia hurtowni ani ETA.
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
 const order=await cloud.upsert('orders',{status:'NAPRAWA'},'order-1')
 const part=data=>cloud.upsert('job_part_orders',{order_cloud_id:String(order.id),name:'Część',qty:1,status:'DO_ZAMOWIENIA',...data})
 return {cloud,api,part,requests:()=>requests,fail:value=>{fail=value}}
}

test('Oznacz zamówione zapisuje nr i ETA oraz ordered_at; odbiór ich nie kasuje',async()=>{
 const {cloud,api,part}=await setup()
 const a=await part({name:'Klocki'}),b=await part({name:'Tarcze'})
 assert.deepEqual(await api.jobParts.batchStatus([a.id,b.id],'ZAMOWIONE','IC/77','2030-01-02T09:30'),{ok:true,count:2})
 let rows=await Promise.all([a.id,b.id].map(id=>cloud.get('job_part_orders',id)))
 for(const row of rows){assert.equal(row.status,'ZAMOWIONE');assert.equal(row.external_order_no,'IC/77');assert.equal(row.expected_at,'2030-01-02T09:30');assert.ok(row.ordered_at)}
 const orderedAt=rows[0].ordered_at
 await api.jobParts.batchStatus([a.id,b.id],'ODEBRANE','',null)
 rows=await Promise.all([a.id,b.id].map(id=>cloud.get('job_part_orders',id)))
 for(const row of rows){assert.equal(row.status,'ODEBRANE');assert.equal(row.external_order_no,'IC/77');assert.equal(row.expected_at,'2030-01-02T09:30');assert.ok(row.received_at)}
 await api.jobParts.status(a.id,'ZAMOWIONE')
 const again=await cloud.get('job_part_orders',a.id)
 assert.equal(again.ordered_at,orderedAt,'ponowne zamówienie nie zmienia pierwszej daty zamówienia')
 assert.equal(again.external_order_no,'IC/77')
 await api.jobParts.status(b.id,'ZAMONTOWANE')
 assert.ok((await cloud.get('job_part_orders',b.id)).installed_at)
})

test('batchStatus: puste lub nieznane pozycje nic nie zmieniają, zapis jest jednym żądaniem',async()=>{
 const {api,part,requests,fail,cloud}=await setup()
 assert.deepEqual(await api.jobParts.batchStatus([],'ZAMOWIONE'),{ok:false,count:0})
 assert.deepEqual(await api.jobParts.batchStatus(['brak'],'ZAMOWIONE'),{ok:false,count:0})
 const a=await part({}),b=await part({}),before=requests()
 await api.jobParts.batchStatus([a.id,b.id,a.id],'ZAMOWIONE')
 assert.equal(requests()-before,1)
 const c=await part({})
 fail(true)
 await assert.rejects(api.jobParts.batchStatus([c.id],'ZAMOWIONE','X',null),/Connection lost/)
 fail(false)
 assert.equal((await cloud.get('job_part_orders',c.id)).status,'DO_ZAMOWIENIA')
})
