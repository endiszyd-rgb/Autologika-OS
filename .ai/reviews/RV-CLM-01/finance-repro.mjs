import {PwaCloudClient} from './tests/fixtures/pwa-cloud.mjs'
import {createPwaClaims} from './src/platform/pwa-claims.mjs'
const A=await PwaCloudClient(),order=await A.seed()
const service=cloud=>createPwaClaims(cloud,{getOrder:async id=>({...await cloud.get('orders',id),total:0,cost:0}),shareFile:async()=>{}}).api
const sa=service(A),c=await sa.create({data:{vehicle_id:order.vehicle_id,claim_no:'CONCURRENT-1'}})
await sa.addPayment({claimId:c.id,data:{amount:700}})
const B=await PwaCloudClient()
B.records=new Map(structuredClone([...A.records]));B.localToCloud=new Map(A.localToCloud)
const sb=service(B),server=new Map(structuredClone([...A.records])),pending=[]
// Both devices read the current heads before either POST; emulate successful PostgREST merge-duplicates.
const request=(path,{method='GET',body}={})=>{
 if(method==='GET'){const params=new URLSearchParams(path.split('?')[1]),type=params.get('entity_type')?.slice(3),id=params.get('cloud_id')?.slice(3);const r=server.get(A.key(type,id));return Promise.resolve(r?[structuredClone(r)]:[])}
 if(method==='POST')return new Promise(resolve=>{pending.push({records:JSON.parse(body),resolve});if(pending.length===2){for(const p of pending){for(const r of p.records)server.set(A.key(r.entity_type,r.cloud_id),r);p.resolve(p.records)}}})
 throw Error(method+' '+path)
}
A.request=request;B.request=request
await Promise.all([sa.update({id:c.id,data:{order_id:order.id}}),sb.update({id:c.id,data:{order_id:order.id}})])
const records=[...server.values()].filter(r=>!r.deleted_at)
const pays=records.filter(r=>r.entity_type==='payments'),claimp=records.filter(r=>r.entity_type==='claim_payments')
console.log('R-FINANCE-CONCURRENT',JSON.stringify({orderPayments:pays.length,orderAmount:pays.reduce((s,r)=>s+r.payload.amount,0),claimPayments:claimp.length,claimAmount:claimp.reduce((s,r)=>s+r.payload.amount,0),bothPostsAccepted:pending.length===2}))
