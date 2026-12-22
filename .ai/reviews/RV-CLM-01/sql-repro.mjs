import {PGlite} from '@electric-sql/pglite'
import fs from 'node:fs/promises'
import D from './shared/claims/documents.cjs'
import S from './shared/claims/service.cjs'
const source=await fs.readFile('tests/claims-sql.test.mjs','utf8')
const schema=source.match(/const SCHEMA=`([\s\S]*?)`\n/)[1]
const db=new PGlite(),a='00000000-0000-4000-8000-000000000001'
try {
 await db.exec(schema)
 const sql=await fs.readFile('supabase/migrations/20261222_insurance_claims.sql','utf8')
 await db.exec(sql);await db.exec(sql)
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a]);await db.exec('set role authenticated')
 const put=(type,id,payload)=>db.query('insert into sync_records(workshop_id,entity_type,cloud_id,payload) values($1,$2,$3,$4) on conflict(workshop_id,entity_type,cloud_id) do update set payload=excluded.payload',[a,type,id,JSON.stringify(payload)])
 const read=async id=>(await db.query('select payload from sync_records where cloud_id=$1',[id])).rows[0].payload
 await put('insurance_claims','c1',{kind:'OC',status:'NAPRAWA'})
 const doc={type:'ODBIOR',title:'Test',body:'Treść',claim_cloud_id:'c1'}
 const snapshot='{"files":[]}',hash=await S.sha256(D.signedPayload(doc,snapshot)),oldSign={role:'Upoważniający',name:'Test A',at:'2026-12-01T10:00:00Z',strokes:[Array.from({length:8},(_,i)=>[i*5,i*3])]}
 await put('claim_documents','d1',{...doc,content_hash:hash,snapshot_json:snapshot,status:'SIGNED',signatures_json:JSON.stringify([oldSign])})
 const before=await read('d1')
 // A stale device overwrites the signature list; same content hash, no change to document text.
 await put('claim_documents','d1',{...before,status:'DRAFT',signatures_json:'[]'})
 const after=await read('d1')
 console.log('R-SIGNATURE',JSON.stringify({before:JSON.parse(before.signatures_json).length,after:JSON.parse(after.signatures_json).length,status:after.status,unchangedHash:before.content_hash===after.content_hash,verifyHash:await S.sha256(D.signedPayload(after,snapshot))===after.content_hash}))
 // New photo path exists, replacement prior to sign changes metadata; an offline signature refers to original hash.
 const file={claim_cloud_id:'c1',sha256:'original-hash',storage_path:a+'/c1/f1-original.jpg',mime:'image/jpeg'}
 await put('claim_files','f1',file)
 await put('claim_files','f1',{...file,sha256:'different-hash',storage_path:a+'/c1/f1-replacement.jpg'})
 const report={type:'RAPORT',title:'Raport',body:'Test',claim_cloud_id:'c1'}
 const photoSnapshot=JSON.stringify({files:[{cloud_id:'f1',sha256:'original-hash'}]})
 await put('claim_documents','d2',{...report,content_hash:await S.sha256(D.signedPayload(report,photoSnapshot)),snapshot_json:photoSnapshot,status:'SIGNED',signatures_json:JSON.stringify([{...oldSign,role:'Warsztat'}])})
 const actual=await read('f1');console.log('R-PHOTO-OFFLINE',JSON.stringify({snapshotHash:'original-hash',metadataHash:actual.sha256,storagePath:actual.storage_path,accepted:true}))
}finally{await db.close()}
