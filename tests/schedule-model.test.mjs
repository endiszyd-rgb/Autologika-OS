import test from 'node:test'
import assert from 'node:assert/strict'
import {addDays,onDay,segmentOnDay,moveToDay,conflicts,overlappingAppointments,dayLoad} from '../src/schedule-model.mjs'

test('overnight appointment is split into readable daily segments',()=>{
 const firstDay=new Date(2026,8,9),secondDay=addDays(firstDay,1)
 const start=new Date(2026,8,9,22,30),end=new Date(2026,8,10,0,30)
 const row={id:1,start_at:start.toISOString(),end_at:end.toISOString(),bay:'Stanowisko 1',status:'PLAN'}
 assert.equal(onDay(row,firstDay),true)
 assert.equal(onDay(row,secondDay),true)
 const first=segmentOnDay(row,firstDay),second=segmentOnDay(row,secondDay)
 assert.equal(first.minutes,90)
 assert.equal(first.endsAtDayBoundary,true)
 assert.equal(first.continuesAfter,true)
 assert.equal(second.minutes,30)
 assert.equal(second.continuesBefore,true)
})

test('moving an appointment preserves local start time and duration',()=>{
 const start=new Date(2026,8,9,10,15),end=new Date(2026,8,9,12,45)
 const moved=moveToDay({start_at:start.toISOString(),end_at:end.toISOString()},new Date(2026,8,12))
 const movedStart=new Date(moved.start_at),movedEnd=new Date(moved.end_at)
 assert.equal(movedStart.getDate(),12)
 assert.equal(movedStart.getHours(),10)
 assert.equal(movedStart.getMinutes(),15)
 assert.equal(movedEnd-movedStart,end-start)
})

test('collision detection ignores completed and cancelled visits',()=>{
 const base={start_at:'2026-09-09T08:00:00Z',end_at:'2026-09-09T10:00:00Z',bay:'Stanowisko 1'}
 const rows=[{...base,id:1,status:'PLAN'},{...base,id:2,status:'POTWIERDZONY'},{...base,id:3,status:'ZAKONCZONY'},{...base,id:4,status:'ANULOWANY'}]
 assert.deepEqual([...conflicts(rows)].sort(),[1,2])
})

test('appointment overlap preview excludes itself and touching boundaries',()=>{
 const rows=[
  {id:1,start_at:'2026-09-09T08:00:00Z',end_at:'2026-09-09T09:00:00Z',bay:'Stanowisko 1',status:'PLAN'},
  {id:2,start_at:'2026-09-09T09:00:00Z',end_at:'2026-09-09T10:00:00Z',bay:'Stanowisko 1',status:'PLAN'},
  {id:3,start_at:'2026-09-09T08:30:00Z',end_at:'2026-09-09T09:30:00Z',bay:'Stanowisko 2',status:'PLAN'},
  {id:4,start_at:'2026-09-09T08:30:00Z',end_at:'2026-09-09T09:30:00Z',bay:'Stanowisko 1',status:'ZAKONCZONY'}
 ]
 const candidate={id:1,start_at:'2026-09-09T08:00:00Z',end_at:'2026-09-09T09:00:00Z',bay:'Stanowisko 1',status:'PLAN'}
 assert.deepEqual(overlappingAppointments(rows,candidate),[])
 assert.deepEqual(overlappingAppointments(rows,{...candidate,id:9,end_at:'2026-09-09T09:15:00Z'}).map(x=>x.id),[1,2])
})

test('day load counts booked minutes within opening hours against bay capacity',()=>{
 const day=new Date(2026,8,9),at=(h,m=0,d=9)=>new Date(2026,8,d,h,m).toISOString()
 const rows=[
  {id:1,start_at:at(7),end_at:at(10),bay:'A',status:'PLAN'},
  {id:2,start_at:at(12),end_at:at(13,30),bay:'B',status:'ZAKONCZONY'},
  {id:3,start_at:at(9),end_at:at(17),bay:'A',status:'ANULOWANY'},
  {id:4,start_at:at(17),end_at:at(9,0,10),bay:'B',status:'W_TRAKCIE'}
 ]
 const load=dayLoad(rows,day,{bays:['A','B'],openingHour:8,closingHour:18})
 assert.equal(load.capacityMinutes,1200)
 assert.equal(load.minutes,120+90+60)
 assert.equal(load.level,'free')
 assert.equal(dayLoad(rows,day,{bays:['A'],openingHour:7,closingHour:11}).level,'busy')
 assert.equal(dayLoad([{id:5,start_at:at(8),end_at:at(18),status:'PLAN'}],day,{bays:['A'],openingHour:8,closingHour:18}).level,'full')
 assert.equal(dayLoad(rows,day,{bays:[],openingHour:8,closingHour:18}).level,'none')
 assert.equal(dayLoad(rows,day,{bays:['A'],openingHour:18,closingHour:8}).capacityMinutes,0)
})
