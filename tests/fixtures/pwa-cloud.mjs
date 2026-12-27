// Prawdziwy klient PWA z podstawioną siecią: sprawdza mapowanie relacji i zapis zbiorczy bez Supabase.
import fs from 'node:fs'
export async function PwaCloudClient(){
 const url=new URL('../../src/platform/',import.meta.url);globalThis.localStorage??={getItem:()=>null,setItem(){},removeItem(){}};if(!globalThis.navigator)globalThis.navigator={onLine:true}
 let source=fs.readFileSync(new URL('pwa-client.js',url),'utf8').replace("'./pwa-identifiers.mjs'",JSON.stringify(new URL('pwa-identifiers.mjs',url).href)).replaceAll('import.meta.env','({})')
 const {PwaCloudClient:Client}=await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`),cloud=new Client()
 cloud.session={access_token:'t',user:{id:'user-1'}};cloud.loaded=true;cloud.uploads=[];cloud.deleted=[]
 cloud.request=async(path,{method='GET',body}={})=>{if(path.startsWith('/storage/v1/object/')&&method==='DELETE'){cloud.deleted.push(...JSON.parse(body).prefixes);return null}if(method==='GET'){const q=new URLSearchParams(path.split('?')[1]),r=cloud.records.get(cloud.key(q.get('entity_type').slice(3),q.get('cloud_id').slice(3)));return r?[r]:[]}return null}
 cloud.upload=async(bucket,path,blob)=>{cloud.uploads.push({bucket,path,size:blob.size});return path}
 cloud.raw=entity=>[...cloud.records.values()].filter(r=>r.entity_type===entity)
 cloud.seed=async()=>{await cloud.upsertMany([{entity:'customers',cloudId:'cu1',payload:{name:'Jan Testowy'}},{entity:'vehicles',cloudId:'v1',payload:{customer_cloud_id:'cu1',plate:'WE 1',vin:'WVWZZZ1KZBW000001',make:'VW',model:'Golf'}},{entity:'orders',cloudId:'o1',payload:{vehicle_cloud_id:'v1',title:'Naprawa',status:'NAPRAWA'}}]);return cloud.get('orders','o1')}
 return cloud
}
