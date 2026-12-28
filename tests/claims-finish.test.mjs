import test from 'node:test'
import assert from 'node:assert/strict'
import Mail from '../shared/claims/mail.cjs'
import {claimVisits,visitTitle} from '../src/claims/claim-visits.mjs'
const {mailDraft,LIMIT}=Mail

test('wiadomość trafia do poczty z adresem, tematem i polską treścią',()=>{
 const r=mailDraft({to:' a.nowak@tu.example ',subject:'Szkoda PL/1,\nZKO 77A1',body:'Dzień dobry,\nproszę o korektę & dopłatę 100%.'}),u=new URL(r.url)
 assert.equal(r.paste,false);assert.equal(u.pathname,'a.nowak@tu.example');assert.equal(u.searchParams.get('subject'),'Szkoda PL/1, ZKO 77A1');assert.equal(u.searchParams.get('body'),'Dzień dobry,\r\nproszę o korektę & dopłatę 100%.')
})
test('długa treść idzie do schowka w całości, bez ucinania',()=>{
 const r=mailDraft({to:'a@b.pl',subject:'Odwołanie',body:'ż'.repeat(400)});assert.equal(r.paste,true);assert.ok(!r.url.includes('body='));assert.ok(r.url.length<LIMIT)
 assert.equal(mailDraft({body:'x'.repeat(1900)}).paste,false)
})
test('adres nie może dopisać ukrytych odbiorców ani parametrów',()=>{for(const to of ['a@b.pl?bcc=x@y.pl','a@b.pl,x@y.pl','a@b.pl&cc=x@y.pl','bez-malpy','a@b.pl%0Abcc:x@y.pl'])assert.throws(()=>mailDraft({to,body:'x'}),/adres e-mail/);assert.match(mailDraft({body:'x'}).url,/^mailto:\?subject=/)})

test('oględziny z terminarza trafiają do właściwej szkody',()=>{
 const claim={id:1,claim_no:'PL/1',plate:'ZKO 77A1',vehicle_id:5,order_id:9},v=(o)=>({title:'Oględziny szkody PL/1',vehicle_id:5,order_id:null,status:'PLAN',start_at:'2027-01-05T09:00:00Z',...o})
 const rows=[v({id:'b',start_at:'2027-01-08T09:00:00Z'}),v({id:'a'}),v({id:'anulowane',status:'ANULOWANY'}),v({id:'inna-szkoda',title:'Oględziny szkody PL/2'}),v({id:'inne-auto',vehicle_id:6}),v({id:'naprawa',title:'Naprawa',order_id:9}),v({id:'przed-numerem',title:'Oględziny szkody ZKO 77A1',start_at:'2027-01-09T09:00:00Z'}),v({id:'poprawiony-numer',title:'Oględziny szkody PL/0',order_id:'9',start_at:'2027-01-10T09:00:00Z'})]
 assert.deepEqual(claimVisits(claim,rows).map(r=>r.id),['a','b','przed-numerem','poprawiony-numer']);assert.equal(visitTitle(claim),'Oględziny szkody PL/1');assert.equal(visitTitle({}),'Oględziny szkody')
 assert.deepEqual(claimVisits({...claim,order_id:null},[v({id:'x',title:'Oględziny szkody PL/2',order_id:null})]),[])
})
