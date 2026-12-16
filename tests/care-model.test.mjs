import test from 'node:test'
import assert from 'node:assert/strict'
import {addMonthsKey,careDayHint,careErrorText,careDraftProblem,careVehicleEnterPick,careVehicleLabel,filterCareVehicles,mileagePreset} from '../src/care-model.mjs'

const vehicles=[
 {id:1,plate:'PZ 291RT',make:'Škoda',model:'Octavia',customer:'Jan Kowalski',mileage:184200,vin:'TMBJJ7NE0J0123456'},
 {id:2,plate:'WA 12345',make:'Volkswagen',model:'Golf',customer:'Anna Łęcka',mileage:0},
 {id:3,plate:'WA 1234',make:'Volkswagen',model:'Passat',customer:'Piotr Nowak'},
 {id:4,plate:'',make:'',model:'',customer:''}
]

test('careDayHint: relative due labels from days_remaining',()=>{
 assert.equal(careDayHint(0),'dziś')
 assert.equal(careDayHint(1),'jutro')
 assert.equal(careDayHint(-1),'wczoraj')
 assert.equal(careDayHint(5),'za 5 dni')
 assert.equal(careDayHint(-2),'2 dni po terminie')
 assert.equal(careDayHint(null),'')
 assert.equal(careDayHint(undefined),'')
 assert.equal(careDayHint('x'),'')
})

test('filterCareVehicles: words in any order, diacritics, compact plate/VIN, exact plate first',()=>{
 assert.deepEqual(filterCareVehicles(vehicles,'').map(v=>v.id),[1,2,3,4])
 assert.deepEqual(filterCareVehicles(vehicles,'octavia skoda').map(v=>v.id),[1])
 assert.deepEqual(filterCareVehicles(vehicles,'lecka').map(v=>v.id),[2])
 assert.deepEqual(filterCareVehicles(vehicles,'pz291rt').map(v=>v.id),[1])
 assert.deepEqual(filterCareVehicles(vehicles,'0J0123456').map(v=>v.id),[1])
 assert.deepEqual(filterCareVehicles(vehicles,'WA1234').map(v=>v.id),[3,2])
 assert.deepEqual(filterCareVehicles(vehicles,'golf nowak'),[])
 assert.equal(filterCareVehicles(Array.from({length:30},(_,i)=>({id:i,plate:'X'+i})),'x').length,8)
 assert.deepEqual(filterCareVehicles(null,'a'),[])
})

test('careVehicleEnterPick: single result or exact plate only',()=>{
 assert.equal(careVehicleEnterPick(filterCareVehicles(vehicles,'octavia'),'octavia').id,1)
 assert.equal(careVehicleEnterPick(filterCareVehicles(vehicles,'wa 1234'),'wa 1234').id,3)
 assert.equal(careVehicleEnterPick(filterCareVehicles(vehicles,'volkswagen'),'volkswagen'),null)
 assert.equal(careVehicleEnterPick([],'x'),null)
})

test('careVehicleLabel',()=>{
 assert.equal(careVehicleLabel(vehicles[0]),'PZ 291RT — Škoda Octavia')
 assert.equal(careVehicleLabel(vehicles[3]),'bez rej. — Pojazd bez nazwy')
 assert.equal(careVehicleLabel(null),'')
})

test('addMonthsKey clamps month end and uses local date',()=>{
 assert.equal(addMonthsKey(6,new Date(2026,11,14)),'2027-06-14')
 assert.equal(addMonthsKey(12,new Date(2026,11,14)),'2027-12-14')
 assert.equal(addMonthsKey(6,new Date(2026,7,31)),'2027-02-28')
 assert.equal(addMonthsKey(6,new Date(2027,7,31)),'2028-02-29')
})

test('mileagePreset rounds current + 15 000 km, none without mileage',()=>{
 assert.equal(mileagePreset(vehicles[0]),199000)
 assert.equal(mileagePreset(vehicles[1]),null)
 assert.equal(mileagePreset(vehicles[2]),null)
 assert.equal(mileagePreset(null),null)
})

test('careDraftProblem: explicit vehicle, title, date or mileage, sane values',()=>{
 const today=new Date(2026,11,14)
 const base={vehicle_id:1,title:'Serwis olejowy',due_date:'',due_mileage:'',note:''}
 assert.match(careDraftProblem({...base,vehicle_id:''},null,today),/Wybierz pojazd/)
 assert.match(careDraftProblem({...base,title:'  '},vehicles[0],today),/co przypomnieć/)
 assert.match(careDraftProblem(base,vehicles[0],today),/datę lub przebieg/)
 assert.equal(careDraftProblem({...base,due_date:'2026-12-14'},vehicles[0],today),null)
 assert.match(careDraftProblem({...base,due_date:'2026-12-13'},vehicles[0],today),/przeszłości/)
 assert.equal(careDraftProblem({...base,due_mileage:'199000'},vehicles[0],today),null)
 assert.match(careDraftProblem({...base,due_mileage:'184200'},vehicles[0],today),/wyższy niż aktualny/)
 assert.match(careDraftProblem({...base,due_mileage:'-5'},vehicles[0],today),/dodatnią/)
 assert.match(careDraftProblem({...base,due_mileage:'abc'},vehicles[0],today),/dodatnią/)
 assert.equal(careDraftProblem({...base,due_mileage:'1000'},vehicles[2],today),null)
 assert.equal(careDraftProblem({...base,due_mileage:0},vehicles[2],today)!==null,true)
})

test('careErrorText strips Electron IPC prefix',()=>{
 assert.equal(careErrorText(new Error("Error invoking remote method 'reminders:done': Error: Przypomnienie nie istnieje.")),'Przypomnienie nie istnieje.')
 assert.equal(careErrorText('x'),'x')
 assert.equal(careErrorText(null),'Nieznany błąd')
})
