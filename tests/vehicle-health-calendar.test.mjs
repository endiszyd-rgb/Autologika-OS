// BUG-17: reminder due dates are calendar days in the workshop's local time zone,
// the same rule as Autologika Care (electron/service-reminders.cjs).
process.env.TZ='Europe/Warsaw'
import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import * as pwaHealth from '../src/platform/vehicle-health.mjs'
import * as pwaForecast from '../src/platform/service-forecast.mjs'

const require=createRequire(import.meta.url)
const desktopHealth=require('../electron/vehicle-health.cjs')
const desktopForecast=require('../electron/service-forecast.cjs')
const care=require('../electron/service-reminders.cjs')

const variants=[['PC',desktopHealth,desktopForecast],['PWA',pwaHealth,pwaForecast]]
const base={vehicle:{vin:'WVWZZZ1KZBW000001',mileage:210000},orders:[],findings:[],diagnostics:[]}
const tireScore=(health,reminder,now)=>health.buildVehicleHealth({...base,reminders:[{id:1,title:'Wymiana opon',status:'OPEN',...reminder}]},{now}).subsystems.find(item=>item.id==='tires').score

for(const [name,health,forecast] of variants){
 test(`${name}: reminder due today is close, not overdue, for the whole local day`,()=>{
  for(const now of ['2026-12-18T23:30:00Z','2026-12-19T07:00:00Z','2026-12-19T17:00:00Z','2026-12-19T22:59:00Z']){
   assert.equal(health.reminderUrgency({due_date:'2026-12-19'},{},Date.parse(now)).label,'termin bliski',now)
   assert.equal(tireScore(health,{due_date:'2026-12-19'},now),88,now)
   assert.equal(forecast.urgency('2026-12-19',null,0,Date.parse(now)).state,'SOON',now)
   assert.equal(forecast.urgency('2026-12-19',null,0,Date.parse(now)).daysLeft,0,now)
  }
 })

 test(`${name}: yesterday's due date is overdue right after local midnight`,()=>{
  const now=Date.parse('2026-12-19T23:30:00Z') // 00:30 on 20 December in Poland
  assert.equal(health.reminderUrgency({due_date:'2026-12-19'},{},now).label,'termin przekroczony')
  assert.equal(forecast.urgency('2026-12-19',null,0,now).state,'OVERDUE')
  assert.equal(forecast.urgency('2026-12-19',null,0,now).daysLeft,-1)
 })

 test(`${name}: day thresholds and missing dates`,()=>{
  const now=Date.parse('2026-12-19T10:00:00Z')
  assert.equal(health.reminderUrgency({due_date:'2027-01-18'},{},now).label,'termin bliski') // 30 days
  assert.equal(health.reminderUrgency({due_date:'2027-01-19'},{},now).label,'zaplanować') // 31 days
  assert.equal(health.reminderUrgency({due_date:'2027-03-19'},{},now).label,'zaplanować') // 90 days
  assert.equal(health.reminderUrgency({due_date:'2027-03-20'},{},now).label,'zaplanowane')
  assert.equal(health.reminderUrgency({due_date:''},{},now).label,'zaplanowane')
  assert.equal(health.reminderUrgency({due_date:'abc'},{},now).label,'zaplanowane')
  assert.equal(forecast.urgency('2027-01-18',null,0,now).state,'SOON')
  assert.equal(forecast.urgency('2027-01-19',null,0,now).state,'PLANNED')
  assert.equal(forecast.urgency(null,null,0,now).daysLeft,null)
 })
}

test('vehicle health, service forecast and Care agree on overdue reminders around midnight',()=>{
 for(const now of ['2026-12-19T07:00:00Z','2026-12-19T22:59:00Z','2026-12-19T23:30:00Z']){
  for(const due of ['2026-12-18','2026-12-19','2026-12-20']){
   const careOverdue=care.reminderUrgency({status:'OPEN',due_date:due},new Date(now)).urgency==='OVERDUE'
   assert.equal(desktopHealth.reminderUrgency({due_date:due},{},Date.parse(now)).label==='termin przekroczony',careOverdue,`${now} ${due}`)
   assert.equal(desktopForecast.urgency(due,null,0,Date.parse(now)).state==='OVERDUE',careOverdue,`${now} ${due}`)
  }
 }
})
