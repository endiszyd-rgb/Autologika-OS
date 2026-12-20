import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {layoutToDraft,draftToLayout,setBayCount,addBay,removeBay,moveBay,renameBay,workshopLayoutIssues,isLayoutDirty,orphanedBays,orphanWarning,openingHourOptions,closingHourOptions,MAX_BAYS} from '../src/workshop-layout-model.mjs'

const require=createRequire(import.meta.url)
const {normalizeWorkshopLayout}=require('../electron/workshop-settings.cjs')
const saved={bays:['Podnośnik A','Podnośnik B','Diagnostyka','Plac'],openingHour:8,closingHour:18,defaultAppointmentMinutes:60}

test('clearing or retyping the bay count keeps custom names',()=>{
 let d=layoutToDraft(saved)
 assert.equal(setBayCount(d,''),d,'empty field is ignored, not resized to 1')
 assert.equal(setBayCount(d,'abc'),d)
 assert.equal(setBayCount(d,0),d)
 assert.equal(setBayCount(d,MAX_BAYS+1),d)
 d=setBayCount(d,1)
 assert.deepEqual(d.bays.map(b=>b.name),['Podnośnik A'])
 d=setBayCount(d,5)
 assert.deepEqual(d.bays.map(b=>b.name),['Podnośnik A','Podnośnik B','Diagnostyka','Plac','Stanowisko 5'])
})

test('new bays get a free default name',()=>{
 let d=layoutToDraft({...saved,bays:['Stanowisko 2']})
 d=addBay(d)
 assert.deepEqual(d.bays.map(b=>b.name),['Stanowisko 2','Stanowisko 3'])
 let full=layoutToDraft({...saved,bays:Array.from({length:MAX_BAYS},(_,i)=>`S${i}`)})
 assert.equal(addBay(full),full)
})

test('remove and move keep at least one bay and stay in range',()=>{
 let d=layoutToDraft(saved)
 d=removeBay(d,1)
 assert.deepEqual(d.bays.map(b=>b.name),['Podnośnik A','Diagnostyka','Plac'])
 assert.deepEqual(moveBay(d,2,-1).bays.map(b=>b.name),['Podnośnik A','Plac','Diagnostyka'])
 assert.equal(moveBay(d,0,-1),d)
 const one=layoutToDraft({...saved,bays:['X']})
 assert.equal(removeBay(one,0),one)
})

test('issues block what normalizeWorkshopLayout would silently change',()=>{
 let d=renameBay(layoutToDraft(saved),1,' podnośnik  a ')
 d=renameBay(d,3,'   ')
 d={...d,openingHour:18,closingHour:18,defaultAppointmentMinutes:''}
 const issues=workshopLayoutIssues(d)
 assert.equal(issues.length,4)
 assert.match(issues.join('\n'),/powtarza się \(stanowiska 1 i 2\)/)
 assert.match(issues.join('\n'),/Stanowisko 4: podaj nazwę/)
 assert.match(issues.join('\n'),/Zamknięcie \(18:00\) musi być później niż otwarcie \(18:00\)/)
 assert.match(issues.join('\n'),/od 15 do 480/)
 assert.deepEqual(workshopLayoutIssues({...layoutToDraft(saved),defaultAppointmentMinutes:'14'}).length,1)
 assert.deepEqual(workshopLayoutIssues({...layoutToDraft(saved),defaultAppointmentMinutes:'90.5'}).length,1)
})

test('a valid draft round-trips through electron normalization unchanged',()=>{
 let d=renameBay(addBay(layoutToDraft(saved)),4,'  Myjnia   ręczna ')
 d={...d,openingHour:7,closingHour:24,defaultAppointmentMinutes:'45'}
 assert.deepEqual(workshopLayoutIssues(d),[])
 const layout=draftToLayout(d)
 assert.deepEqual(normalizeWorkshopLayout(layout),layout)
 assert.equal(layout.bays[4],'Myjnia ręczna')
})

test('dirty state ignores whitespace-only edits',()=>{
 const d=layoutToDraft(saved)
 assert.equal(isLayoutDirty(d,saved),false)
 assert.equal(isLayoutDirty(renameBay(d,0,'Podnośnik A '),saved),false)
 assert.equal(isLayoutDirty(renameBay(d,0,'Podnośnik C'),saved),true)
 assert.equal(isLayoutDirty({...d,closingHour:17},saved),true)
 assert.equal(isLayoutDirty(moveBay(d,0,1),saved),true)
})

test('renamed/removed bays report upcoming appointments and Hala assignment',()=>{
 const now=new Date('2026-12-14T12:00:00Z')
 const appointments=[
  {bay:'Podnośnik B',start_at:'2026-12-15T08:00:00Z',end_at:'2026-12-15T09:00:00Z',status:'PLAN'},
  {bay:'Podnośnik B',start_at:'2026-12-16T08:00:00Z',end_at:'2026-12-16T09:00:00Z',status:'PLAN'},
  {bay:'Podnośnik B',start_at:'2026-12-17T08:00:00Z',end_at:'2026-12-17T09:00:00Z',status:'ANULOWANY'},
  {bay:'Podnośnik B',start_at:'2026-12-01T08:00:00Z',end_at:'2026-12-01T09:00:00Z',status:'PLAN'},
  {bay:'Plac',start_at:'2026-12-14T11:00:00Z',end_at:'2026-12-14T13:00:00Z',status:'PLAN'},
  {bay:'Diagnostyka',start_at:'2026-12-20T08:00:00Z',end_at:'2026-12-20T09:00:00Z',status:'PLAN'}
 ]
 let d=renameBay(layoutToDraft(saved),1,'Podnośnik 2')
 d=removeBay(d,3)
 d=moveBay(d,0,1)
 const items=orphanedBays(saved,d,{appointments,halaAssignments:{'Plac':{orderId:'5'}},now})
 assert.deepEqual(items,[
  {name:'Podnośnik B',renamedTo:'Podnośnik 2',appointments:2,halaOrder:false},
  {name:'Plac',renamedTo:'',appointments:1,halaOrder:true}
 ])
 assert.equal(orphanWarning(items[0]),'„Podnośnik B” → „Podnośnik 2”: 2 zaplanowane wizyty. Po zapisie zostaną przy starej nazwie – przenieś je w Terminarzu lub Hali.')
 assert.match(orphanWarning(items[1]),/^„Plac” \(usuwane\): 1 zaplanowana wizyta, przypisane zlecenie w Hali\./)
 assert.match(orphanWarning({name:'X',renamedTo:'',appointments:12,halaOrder:false}),/12 zaplanowanych wizyt/)
 assert.match(orphanWarning({name:'X',renamedTo:'',appointments:22,halaOrder:false}),/22 zaplanowane wizyty/)
 assert.equal(orphanWarning({name:'X',renamedTo:'',appointments:0,halaOrder:false}),'')
 assert.deepEqual(orphanedBays(saved,layoutToDraft(saved),{appointments,now}),[])
})

test('hour options cover the range accepted by electron',()=>{
 assert.equal(openingHourOptions()[0].label,'00:00')
 assert.equal(openingHourOptions().at(-1).value,22)
 assert.equal(closingHourOptions()[0].value,1)
 assert.equal(closingHourOptions().at(-1).label,'24:00')
})
