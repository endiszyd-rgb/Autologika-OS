import test from 'node:test'
import assert from 'node:assert/strict'
import {clearIntakeVehicle,filterIntakeCustomers,findActiveIntakeOrder,findScannedIntakeCustomer,findScannedIntakeVehicle,intakeMileageState,selectIntakeCustomer,selectIntakeVehicle,vehiclesForIntakeCustomer} from '../src/quick-intake-model.js'

const customers=[{id:1,name:'Anna Nowak',phone:'500 600 700',email:'anna@example.pl',company:'Auto Anna'},{id:2,name:'Jan Kowalski',phone:'700800900'}]
const vehicles=[{id:10,customer_id:1,plate:'WA 1234',vin:'ABC123',make:'Volvo',model:'V60',mileage:125000},{id:20,customer_id:2,plate:'KR 55',vin:'XYZ789',make:'Ford',model:'Focus'}]

test('wybór klienta uzupełnia dane i czyści wcześniej wybrane auto',()=>{
 const result=selectIntakeCustomer({vehicle_id:99,plate:'OLD',title:'Naprawa'},customers[0])
 assert.equal(result.customer_id,1)
 assert.equal(result.customer_phone,'500 600 700')
 assert.equal(result.vehicle_id,'')
 assert.equal(result.plate,'')
 assert.equal(result.title,'Naprawa')
})

test('wybór pojazdu uzupełnia auto i jego właściciela',()=>{
 const result=selectIntakeVehicle({title:'Diagnostyka'},vehicles[0],customers)
 assert.equal(result.vehicle_id,10)
 assert.equal(result.customer_id,1)
 assert.equal(result.customer_name,'Anna Nowak')
 assert.equal(result.make,'Volvo')
 assert.equal(result.mileage,125000)
})

test('lista i wyszukiwanie ograniczają dane do wybranego klienta',()=>{
 assert.deepEqual(vehiclesForIntakeCustomer(vehicles,1).map(vehicle=>vehicle.id),[10])
 assert.deepEqual(filterIntakeCustomers(customers,'anna 500').map(customer=>customer.id),[1])
 assert.equal(clearIntakeVehicle({vehicle_id:10,plate:'WA 1234',customer_id:1}).customer_id,1)
})

test('skan rozpoznaje pojazd zapisany już w kartotece',()=>{
 assert.equal(findScannedIntakeVehicle(vehicles,{vin:'abc 123'}).id,10)
 assert.equal(findScannedIntakeVehicle(vehicles,{registration:{form:{plate:'kr55'}}}).id,20)
})

test('skan rozpoznaje istniejącego klienta po dokładnej nazwie z dowodu',()=>{
 assert.equal(findScannedIntakeCustomer(customers,{registration:{form:{customer_name:'  jan   kowalski '}}})?.id,2)
 assert.equal(findScannedIntakeCustomer(customers,{registration:{form:{customer_name:'Jan Kowal'}}}),null)
})

test('wykrywa aktywne zlecenie dla wybranego pojazdu',()=>{
 const orders=[{id:31,vehicle_id:10,status:'NAPRAWA'},{id:32,vehicle_id:20,status:'WYDANE'},{id:33,vehicle_id:20,status:'PRZYJETE',archived_at:'2026-09-20'}]
 assert.equal(findActiveIntakeOrder(orders,10)?.id,31)
 assert.equal(findActiveIntakeOrder(orders,20),null)
 assert.equal(findActiveIntakeOrder(orders,''),null)
})

test('chroni historię pojazdu przed przypadkowym cofnięciem przebiegu',()=>{
 assert.equal(intakeMileageState({mileage:125000},124999).invalid,true)
 assert.equal(intakeMileageState({mileage:125000},125001).increased,true)
 assert.equal(intakeMileageState({mileage:125000},'').invalid,false)
 assert.equal(intakeMileageState(null,90000).invalid,false)
})

test('camera scan fills the open intake without losing complaint or entered notes',async()=>{
 const {applyIntakeScan}=await import('../src/quick-intake-model.js')
 const result=applyIntakeScan({customer_id:1,customer_name:'Anna',customer_phone:'123',vehicle_id:10,plate:'OLD',generation:'old',complaint:'Szarpie',intake_notes:'Klient czeka'}, {registration:{form:{customer_name:'Jan',plate:'NEW',vin:'NEWVIN',make:'Toyota',intake_notes:'Odczyt AZTEC'}}})
 assert.equal(result.customer_id,'');assert.equal(result.vehicle_id,'')
 assert.equal(result.customer_name,'Jan');assert.equal(result.customer_phone,'')
 assert.equal(result.plate,'NEW');assert.equal(result.generation,'')
 assert.equal(result.complaint,'Szarpie');assert.match(result.intake_notes,/Klient czeka\nOdczyt AZTEC/)
})

test('camera scan reuses known vehicle and customer rather than duplicating them',async()=>{
 const {applyIntakeScan}=await import('../src/quick-intake-model.js')
 const result=applyIntakeScan({complaint:'Nie odpala'},{vin:'abc123'},vehicles,customers)
 assert.equal(result.vehicle_id,10);assert.equal(result.customer_id,1)
 assert.equal(result.customer_phone,'500 600 700');assert.equal(result.complaint,'Nie odpala')
})

test('camera scan reuses an exact owner match even for a new vehicle',async()=>{
 const {applyIntakeScan}=await import('../src/quick-intake-model.js')
 const result=applyIntakeScan({complaint:'Kontrola po zakupie'},{registration:{form:{customer_name:' jan  kowalski ',plate:'KR 2026',make:'Ford'}}},vehicles,customers)
 assert.equal(result.customer_id,2);assert.equal(result.customer_phone,'700800900')
 assert.equal(result.vehicle_id,'');assert.equal(result.plate,'KR 2026')
 assert.equal(result.complaint,'Kontrola po zakupie')
})

test('jedno wyszukiwanie znajduje klienta oraz auto po rejestracji lub VIN',async()=>{
 const {searchIntakeRecords}=await import('../src/quick-intake-model.js')
 const byPlate=searchIntakeRecords(customers,vehicles,'wa1234')
 assert.deepEqual(byPlate.vehicles.map(row=>row.vehicle.id),[10])
 assert.equal(byPlate.vehicles[0].owner.name,'Anna Nowak')
 assert.equal(byPlate.vehicles[0].exact,true)
 assert.deepEqual(searchIntakeRecords(customers,vehicles,'xyz7').vehicles.map(row=>row.vehicle.id),[20])
 assert.deepEqual(searchIntakeRecords(customers,vehicles,'kowalski').customers.map(row=>row.id),[2])
 assert.equal(searchIntakeRecords(customers,vehicles,'  ').total,0)
 assert.equal(searchIntakeRecords(customers,vehicles,'k').vehicles.length,0)
})

test('powody blokady zapisu są jawne i w ustalonej kolejności',async()=>{
 const {intakeSaveBlockers}=await import('../src/quick-intake-model.js')
 assert.deepEqual(intakeSaveBlockers({customer_name:'',plate:'',vin:'',title:''}).map(row=>row.field),['customer','vehicle','title'])
 assert.deepEqual(intakeSaveBlockers({customer_name:'Anna',vin:'ABC',title:'Diagnostyka'}),[])
 assert.deepEqual(intakeSaveBlockers({customer_name:'Anna',plate:'WA1',title:'X'},{activeOrder:{id:7},mileageInvalid:true}).map(row=>row.field),['mileage','duplicate'])
 assert.deepEqual(intakeSaveBlockers({customer_name:'Anna',plate:'WA1',title:'X'},{activeOrder:{id:7},allowDuplicate:true}),[])
})

test('dokładna rejestracja ma pierwszeństwo przed częściowym wynikiem nawet przy limicie 1',async()=>{
 const {searchIntakeRecords}=await import('../src/quick-intake-model.js')
 const records=[{id:30,customer_id:2,plate:'WA 12345'},...vehicles]
 const result=searchIntakeRecords(customers,records,'wa-1234',1)
 assert.equal(result.total,2)
 assert.deepEqual(result.vehicles.map(row=>row.vehicle.id),[10])
 assert.equal(result.vehicles[0].exact,true)
 assert.equal(result.vehicles[0].owner.id,1)
})
