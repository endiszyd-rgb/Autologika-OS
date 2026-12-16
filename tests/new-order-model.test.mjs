import test from 'node:test'
import assert from 'node:assert/strict'
import {filterVehicles,vehicleForEnter,vehicleCountLabel,newOrderBlockers,pluralPolish} from '../src/new-order-model.mjs'

const customers=[{id:1,name:'Łukasz Kowalski',phone:'600 123 456'},{id:2,name:'Anna Nowak',company:'Trans-Bud'}]
const vehicles=[
 {id:10,plate:'WA 12345',vin:'WVWZZZ1KZAW000111',make:'Volkswagen',model:'Golf',customer_id:1,customer:'Łukasz Kowalski'},
 {id:11,plate:'PO 7A1',vin:'TMBJJ7NE0F0222333',make:'Škoda',model:'Octavia',customer_id:2,customer:'Anna Nowak'},
 {id:12,plate:'',vin:'',make:'Volkswagen',model:'Passat',customer_id:null,customer:null}
]
const ids=rows=>rows.map(row=>row.id)

test('wyszukuje słowa w dowolnej kolejności, bez polskich znaków i spacji w rejestracji/VIN/telefonie',()=>{
 assert.deepEqual(ids(filterVehicles(vehicles,'golf kowalski',customers)),[10])
 assert.deepEqual(ids(filterVehicles(vehicles,'kowalski golf',customers)),[10])
 assert.deepEqual(ids(filterVehicles(vehicles,'WA12345',customers)),[10])
 assert.deepEqual(ids(filterVehicles(vehicles,'wa 12345',customers)),[10])
 assert.deepEqual(ids(filterVehicles(vehicles,'lukasz',customers)),[10])
 assert.deepEqual(ids(filterVehicles(vehicles,'skoda',customers)),[11])
 assert.deepEqual(ids(filterVehicles(vehicles,'600-123-456',customers)),[10])
 assert.deepEqual(ids(filterVehicles(vehicles,'trans bud',customers)),[11])
 assert.deepEqual(ids(filterVehicles(vehicles,'w000111',customers)),[10])
 assert.deepEqual(ids(filterVehicles(vehicles,'volkswagen',customers)),[10,12])
 assert.deepEqual(ids(filterVehicles(vehicles,'golf nowak',customers)),[])
})

test('puste zapytanie zwraca całą listę, brak danych nie wywraca filtra',()=>{
 assert.equal(filterVehicles(vehicles,'  ',customers).length,3)
 assert.deepEqual(filterVehicles(null,'golf'),[])
 assert.deepEqual(ids(filterVehicles(vehicles,'passat')),[12])
 assert.deepEqual(ids(filterVehicles(vehicles,'---',customers)),[])
})

test('Enter wybiera jedyny wynik albo dokładną rejestrację/VIN, inaczej nic',()=>{
 assert.equal(vehicleForEnter(filterVehicles(vehicles,'golf',customers),'golf').id,10)
 assert.equal(vehicleForEnter(vehicles,'po 7a1').id,11)
 assert.equal(vehicleForEnter(vehicles,'TMBJJ7NE0F0222333').id,11)
 assert.equal(vehicleForEnter(filterVehicles(vehicles,'volkswagen'),'volkswagen'),null)
 assert.equal(vehicleForEnter([],'x'),null)
 assert.equal(vehicleForEnter(vehicles,''),null)
})

test('odmiana licznika pojazdów',()=>{
 assert.deepEqual([0,1,2,4,5,12,14,22,24,25,101,112,122].map(vehicleCountLabel),['0 pojazdów','1 pojazd','2 pojazdy','4 pojazdy','5 pojazdów','12 pojazdów','14 pojazdów','22 pojazdy','24 pojazdy','25 pojazdów','101 pojazdów','112 pojazdów','122 pojazdy'])
 assert.equal(pluralPolish(3,'a','b','c'),'b')
})

test('powody blokady zapisu – istniejący pojazd',()=>{
 const base={mode:'existing',order:{vehicle_id:'',title:'Diagnostyka / naprawa',diagnosis_limit:350,labor_rate:''}}
 assert.deepEqual(newOrderBlockers(base),['Wybierz pojazd z listy'])
 assert.deepEqual(newOrderBlockers({...base,order:{...base.order,vehicle_id:'10'}}),[])
 assert.deepEqual(newOrderBlockers({...base,order:{...base.order,vehicle_id:'10',title:'  ',labor_rate:'-5',diagnosis_limit:'-1'}}),['Podaj tytuł zlecenia','Limit diagnostyki nie może być ujemny','Stawka zł/h nie może być ujemna'])
 const active={id:7}
 assert.match(newOrderBlockers({...base,order:{...base.order,vehicle_id:'10'},activeOrder:active})[0],/#7/)
 assert.deepEqual(newOrderBlockers({...base,order:{...base.order,vehicle_id:'10'},activeOrder:active,allowDuplicate:true}),[])
 assert.deepEqual(newOrderBlockers({...base,order:{...base.order,vehicle_id:'10',labor_rate:'180,5'}}),[])
})

test('powody blokady zapisu – nowy pojazd',()=>{
 const order={vehicle_id:'',title:'Serwis'}
 assert.deepEqual(newOrderBlockers({mode:'new',ownerMode:'existing',order,vehicle:{customer_id:'',make:'',plate:'',vin:''}}),['Wybierz właściciela pojazdu','Wybierz markę pojazdu','Podaj numer rejestracyjny lub VIN'])
 assert.deepEqual(newOrderBlockers({mode:'new',ownerMode:'new',order,vehicle:{make:'Audi',plate:'PO TEST1'},customer:{name:''}}),['Podaj imię lub firmę nowego klienta'])
 assert.deepEqual(newOrderBlockers({mode:'new',ownerMode:'new',order,vehicle:{make:'Audi',vin:'WAUZZZ'},customer:{name:'Jan'},activeOrder:{id:3}}),[])
})
