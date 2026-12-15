import test from 'node:test'
import assert from 'node:assert/strict'
import {addMonthsKey,emptyReminderDraft,formatDateKey,parseMileage,reminderDueText,reminderUrgency,remindersCountLabel,sortReminders,validateReminderDraft,cleanApiError} from '../src/service-reminder-model.mjs'

const today=new Date(2026,11,15,10,0,0)

test('parseMileage accepts spaces, dots and km suffix; rejects garbage',()=>{
 assert.equal(parseMileage('120 500'),120500)
 assert.equal(parseMileage('120.500 km'),120500)
 assert.equal(parseMileage(150000),150000)
 assert.equal(parseMileage(''),null)
 assert.equal(parseMileage(null),null)
 assert.ok(Number.isNaN(parseMileage('12a')))
 assert.ok(Number.isNaN(parseMileage('-5')))
})

test('addMonthsKey clamps to last day of month',()=>{
 assert.equal(addMonthsKey(12,today),'2027-12-15')
 assert.equal(addMonthsKey(6,today),'2027-06-15')
 assert.equal(addMonthsKey(1,new Date(2027,0,31)),'2027-02-28')
 assert.equal(addMonthsKey(24,new Date(2026,1,28)),'2028-02-28')
})

test('emptyReminderDraft suggests +15 000 km only when mileage known',()=>{
 assert.equal(emptyReminderDraft(120000).due_mileage,'135000')
 assert.equal(emptyReminderDraft(0).due_mileage,'')
 assert.equal(emptyReminderDraft(undefined).title,'Następna obsługa')
})

test('validateReminderDraft blocks missing title and missing deadline',()=>{
 const empty=validateReminderDraft({title:' ',due_date:'',due_mileage:''},{today})
 assert.equal(empty.ok,false)
 assert.equal(empty.errors.length,2)
 assert.match(empty.errors[1],/datę lub przebieg/)
 const bad=validateReminderDraft({title:'Olej',due_mileage:'abc'},{today})
 assert.equal(bad.ok,false)
 assert.match(bad.errors[0],/liczbę kilometrów/)
 assert.equal(validateReminderDraft({title:'Olej',due_date:'2027-02-30'},{today}).ok,false)
})

test('validateReminderDraft normalizes data and warns about past date / lower mileage',()=>{
 const ok=validateReminderDraft({title:' Wymiana oleju ',due_date:'2027-06-15',due_mileage:'135 000',note:' 5W30 '},{currentMileage:120000,today})
 assert.deepEqual(ok,{ok:true,errors:[],warnings:[],data:{title:'Wymiana oleju',due_date:'2027-06-15',due_mileage:135000,note:'5W30'}})
 const warn=validateReminderDraft({title:'Olej',due_date:'2026-12-01',due_mileage:'110000'},{currentMileage:120000,today})
 assert.equal(warn.ok,true)
 assert.equal(warn.warnings.length,2)
 assert.match(warn.warnings[0],/01\.12\.2026 już minęła/)
 assert.match(warn.warnings[1],/nie jest większy niż obecny/)
 assert.equal(validateReminderDraft({title:'Olej',due_date:'2026-12-15'},{today}).warnings.length,0)
 const onlyMileage=validateReminderDraft({title:'Olej',due_mileage:'5000'},{currentMileage:0,today})
 assert.deepEqual([onlyMileage.ok,onlyMileage.warnings.length,onlyMileage.data.due_date],[true,0,null])
})

test('reminderUrgency mirrors backend thresholds and respects backend value',()=>{
 assert.equal(reminderUrgency({status:'OPEN',due_date:'2026-12-14'},{today}),'OVERDUE')
 assert.equal(reminderUrgency({status:'OPEN',due_date:'2027-01-10'},{today}),'SOON')
 assert.equal(reminderUrgency({status:'OPEN',due_date:'2027-03-10'},{today}),'PLANNED')
 assert.equal(reminderUrgency({status:'OPEN',due_mileage:121000},{currentMileage:120000,today}),'SOON')
 assert.equal(reminderUrgency({status:'OPEN',due_mileage:119000},{currentMileage:120000,today}),'OVERDUE')
 assert.equal(reminderUrgency({status:'OPEN',due_mileage:119000},{today}),'PLANNED')
 assert.equal(reminderUrgency({status:'DONE',due_date:'2020-01-01'},{today}),'DONE')
 assert.equal(reminderUrgency({status:'OPEN',urgency:'SOON',due_date:'2030-01-01'},{today}),'SOON')
})

test('sortReminders puts overdue first and done last',()=>{
 const rows=[{id:1,status:'DONE',due_date:'2026-01-01'},{id:2,status:'OPEN',due_date:'2027-09-01'},{id:3,status:'OPEN',due_date:'2026-11-01'},{id:4,status:'OPEN',due_date:'2027-01-05'}]
 assert.deepEqual(sortReminders(rows,{today}).map(x=>[x.id,x.urgency]),[[3,'OVERDUE'],[4,'SOON'],[2,'PLANNED'],[1,'DONE']])
})

test('labels: dates, deadline text, plural and IPC error prefix',()=>{
 assert.equal(formatDateKey('2027-06-15'),'15.06.2027')
 assert.equal(formatDateKey('bad'),'')
 assert.equal(reminderDueText({due_date:'2027-06-15',due_mileage:135000}).replace(/\s/g,' '),'15.06.2027 lub 135 000 km')
 assert.equal(reminderDueText({}),'bez terminu')
 assert.deepEqual([1,2,5,12,22].map(remindersCountLabel),['1 przypomnienie','2 przypomnienia','5 przypomnień','12 przypomnień','22 przypomnienia'])
 assert.equal(cleanApiError(new Error("Error invoking remote method 'serviceReminders:add': Error: Wybrany pojazd nie istnieje.")),'Wybrany pojazd nie istnieje.')
})
