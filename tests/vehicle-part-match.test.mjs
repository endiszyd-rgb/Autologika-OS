import test from 'node:test'
import assert from 'node:assert/strict'
import {matchingVehicleParts,oeNumbers,vehicleLabel,vehiclePartScore} from '../src/vehicle-part-match.js'

const vehicle={plate:'PO 1234A',make:'Volkswagen',model:'Golf',generation:'VII',year:2017,engine:'2.0 TDI',engine_code:'CRLB'}

test('wybiera części pasujące do konkretnego pojazdu i preferuje zgodny silnik',()=>{
  const parts=[
    {id:1,name:'Filtr',vehicle_fitment:'Volkswagen Golf VII 2.0 TDI CRLB'},
    {id:2,name:'Łącznik',vehicle_fitment:'Volkswagen Golf VII'},
    {id:3,name:'Filtr',vehicle_fitment:'Ford Focus III'}
  ]
  assert.deepEqual(matchingVehicleParts(parts,vehicle).map(x=>x.id),[1,2])
  assert.ok(vehiclePartScore(parts[0],vehicle)>vehiclePartScore(parts[1],vehicle))
})

test('odczytuje unikalne numery OE z danych części',()=>{
  assert.deepEqual(oeNumbers('5Q0 411 315 A\n5Q0411315A; 5Q0 411 315 A'),['5Q0 411 315 A','5Q0411315A'])
})

test('etykieta zawiera pojazd i kod silnika',()=>{
  assert.match(vehicleLabel(vehicle),/PO 1234A.*Volkswagen Golf VII 2017.*CRLB/)
})

test('wyszukiwanie: słowa w dowolnej kolejności, bez polskich znaków i numery bez spacji',()=>{
  const parts=[
    {id:1,name:'Filtr oleju',brand:'MANN',part_no:'W712/95',vehicle_fitment:'Volkswagen Golf VII'},
    {id:2,name:'Łącznik stabilizatora przedni',brand:'Lemförder',part_no:'37451 01',cross_numbers:'5Q0 411 315 A',vehicle_fitment:'Volkswagen Golf VII'}
  ]
  const ids=q=>matchingVehicleParts(parts,vehicle,q).map(x=>x.id)
  assert.deepEqual(ids('W 712 95'),[1])
  assert.deepEqual(ids('w712/95'),[1])
  assert.deepEqual(ids('oleju mann'),[1])
  assert.deepEqual(ids('lacznik przedni'),[2])
  assert.deepEqual(ids('5Q0411315A'),[2])
  assert.deepEqual(ids('lemforder 3745101'),[2])
  assert.deepEqual(ids('filtr powietrza'),[])
})

test('z zapytaniem pokazuje części uniwersalne po dopasowanych, ale nie części innego auta',()=>{
  const parts=[
    {id:1,name:'Olej silnikowy 5W30',brand:'Castrol'},
    {id:2,name:'Olej przekładniowy',vehicle_fitment:'Ford Focus III'},
    {id:3,name:'Olej silnikowy VW 507',vehicle_fitment:'Volkswagen Golf VII'}
  ]
  assert.deepEqual(matchingVehicleParts(parts,vehicle,'olej').map(x=>x.id),[3,1])
  assert.deepEqual(matchingVehicleParts(parts,vehicle).map(x=>x.id),[3])
  assert.deepEqual(matchingVehicleParts(parts,undefined,'olej').map(x=>x.id),[1])
  assert.deepEqual(matchingVehicleParts(null,vehicle,'olej'),[])
})
