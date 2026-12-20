import test from 'node:test'
import assert from 'node:assert/strict'
import {parseLooseNumber,phoneDigits,customerBlockers,customerPayload,findCustomerDuplicates,vehicleBlockers,vehiclePayload,findVehicleDuplicates,mileageDecrease,vehicleLabel,formatKm} from '../src/record-editor-model.mjs'

test('przebieg i liczby wpisane ze spacjami, km lub przecinkiem',()=>{
 assert.equal(parseLooseNumber('120 000'),120000)
 assert.equal(parseLooseNumber('120 000 km'),120000)
 assert.equal(parseLooseNumber('1,6'),1.6)
 assert.equal(parseLooseNumber(''),null)
 assert.equal(parseLooseNumber(0),0)
 assert.ok(Number.isNaN(parseLooseNumber('12a')))
 assert.ok(Number.isNaN(parseLooseNumber('1.000.000')))
})

test('pojazd: przebieg ze spacjami jest poprawny i zapisuje się jako liczba',()=>{
 const d={make:'Skoda',plate:'wa 12345 ',vin:'',mileage:'120 000',year:'2015',power_hp:'150'}
 assert.deepEqual(vehicleBlockers(d,{currentYear:2026}),[])
 const p=vehiclePayload(d)
 assert.equal(p.mileage,120000);assert.equal(p.plate,'WA 12345');assert.equal(p.year,2015);assert.equal(p.power_hp,150);assert.equal(p.customer_id,null)
 assert.equal(vehiclePayload({make:'A',plate:'X',year:'',power_hp:'',mileage:''}).year,'')
})

test('pojazd: powody blokady jak w backendzie, z czytelnym VIN',()=>{
 assert.deepEqual(vehicleBlockers({},{currentYear:2026}),['Wpisz markę pojazdu.','Podaj numer rejestracyjny lub VIN.'])
 assert.match(vehicleBlockers({make:'VW',vin:'WVWZZZ1KZ8W00O001'},{currentYear:2026})[0],/I, O ani Q/)
 assert.match(vehicleBlockers({make:'VW',vin:'WVWZZZ1KZ8W0'},{currentYear:2026})[0],/17 znaków \(wpisano 12\)/)
 assert.deepEqual(vehicleBlockers({make:'VW',vin:'wvw zzz1kz8w000001'},{currentYear:2026}),[])
 const errors=vehicleBlockers({make:'VW',plate:'X',year:'2030',power_hp:'0',mileage:'dużo'},{currentYear:2026})
 assert.equal(errors.length,3);assert.match(errors[0],/1886 do 2027/);assert.match(errors[1],/Moc/);assert.match(errors[2],/Przebieg/)
})

test('pojazd: duplikat rejestracji (bez spacji/myślnika) i VIN, z pominięciem edytowanego',()=>{
 const list=[{id:1,plate:'WA 12345',vin:'',make:'Skoda',model:'Octavia',customer:'Jan'},{id:2,plate:'',vin:'WVWZZZ1KZ8W000001',make:'VW',model:'Golf',customer:''}]
 assert.equal(findVehicleDuplicates(list,{plate:'wa-12345'})[0].vehicle.id,1)
 assert.equal(findVehicleDuplicates(list,{plate:'WA12345'},1).length,0)
 const vin=findVehicleDuplicates(list,{vin:'wvwzzz1kz8w000001'})
 assert.equal(vin[0].field,'vin');assert.equal(vin[0].vehicle.id,2)
 assert.equal(findVehicleDuplicates(list,{plate:'',vin:''}).length,0)
 assert.equal(vehicleLabel(list[0]),'WA 12345 · Skoda Octavia · właściciel: Jan')
 assert.equal(vehicleLabel(list[1]),'VW Golf · bez właściciela')
})

test('pojazd: zmniejszenie przebiegu wymaga potwierdzenia tylko przy edycji',()=>{
 assert.deepEqual(mileageDecrease({mileage:150000},{mileage:'15 000'}),{before:150000,after:15000})
 assert.equal(mileageDecrease({mileage:150000},{mileage:'151 000'}),null)
 assert.equal(mileageDecrease(null,{mileage:'1'}),null)
 assert.equal(mileageDecrease({mileage:0},{mileage:'1'}),null)
 assert.equal(formatKm(150000).replace(/\s/g,' '),'150 000 km')
})

test('klient: walidacja i normalizacja',()=>{
 assert.deepEqual(customerBlockers({name:' '}),['Wpisz nazwę lub imię klienta.'])
 assert.match(customerBlockers({name:'Jan',email:'jan@'})[0],/e-mail/)
 assert.match(customerBlockers({name:'Jan',phone:'brak'})[0],/tylko cyfry/)
 assert.match(customerBlockers({name:'Jan',phone:'12 34'})[0],/za krótki/)
 assert.deepEqual(customerBlockers({name:'Jan',phone:'+48 600-100-200',email:'Jan@Firma.pl'}),[])
 assert.deepEqual(customerPayload({name:' Jan ',email:' Jan@Firma.PL ',phone:' 600 '}),{name:'Jan',phone:'600',email:'jan@firma.pl',company:'',notes:''})
})

test('klient: duplikat po telefonie (z +48 / 0048 / spacjami) lub e-mailu',()=>{
 assert.equal(phoneDigits('+48 600 100 200'),'600100200')
 assert.equal(phoneDigits('0048600100200'),'600100200')
 const list=[{id:1,name:'Jan Kowalski',phone:'600100200',email:''},{id:2,name:'Firma',phone:'',email:'biuro@firma.pl'}]
 assert.equal(findCustomerDuplicates(list,{phone:'+48 600-100-200'})[0].customer.id,1)
 assert.equal(findCustomerDuplicates(list,{phone:'600100200'},1).length,0)
 assert.equal(findCustomerDuplicates(list,{email:'BIURO@firma.pl'})[0].reason,'ten sam e-mail')
 assert.equal(findCustomerDuplicates(list,{phone:'12'}).length,0)
 assert.equal(findCustomerDuplicates(null,{phone:'600100200'}).length,0)
})
