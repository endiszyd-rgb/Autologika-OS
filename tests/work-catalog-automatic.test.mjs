import test from 'node:test'
import assert from 'node:assert/strict'
import {WORK_CATALOG,catalogRows,searchCatalogRows,variantFor} from '../src/work-catalog.js'
import {AUTOMATIC_TRANSMISSION_GROUP,AUTOMATIC_TRANSMISSION_JOBS} from '../src/work-catalog-automatic.js'

test('automatic transmission overhaul and component jobs are selectable in the existing catalog',()=>{
 const group=WORK_CATALOG.find(row=>row.group===AUTOMATIC_TRANSMISSION_GROUP)
 assert.ok(AUTOMATIC_TRANSMISSION_JOBS.length>=40)
 for(const source of AUTOMATIC_TRANSMISSION_JOBS){
  const job=group.jobs.find(row=>row.name===source.name);assert.ok(job,source.name)
  for(const variant of job.variants){assert.equal(variantFor(job.id,variant.id)?.id,variant.id);assert.ok(catalogRows().some(row=>row.variant.id===variant.id));assert.ok(variant.hours>0);assert.equal(variant.price,null);assert.equal(variant.priceSource,'UNCONFIGURED');assert.equal(variant.timeBasis,'CATALOG_CURATED');assert.match(variant.technical_description,/szacunek AutoLogika, nie norma producenta/)}
 }
})
test('common workshop names and Polish or ASCII queries find the intended gearbox operations',()=>{
 const cases=[['tarczki cierne','Wymiana tarczek ciernych skrzyni automatycznej'],['wymiana tarczek ciernych','Wymiana tarczek ciernych skrzyni automatycznej'],['wymiana przekladek','Wymiana przekładek stalowych skrzyni automatycznej'],['przekładki stalowe','Wymiana przekładek stalowych skrzyni automatycznej'],['stalki','Wymiana przekładek stalowych skrzyni automatycznej'],['blok hydrauliczny','Sprawdzenie bloku hydraulicznego skrzyni automatycznej'],['valve body','Sprawdzenie bloku hydraulicznego skrzyni automatycznej'],['remont automatycznej skrzyni','Remont automatycznej skrzyni biegów'],['remont DSG','Remont mechaniczny skrzyni DSG / DCT'],['remont CVT','Remont przekładni bezstopniowej CVT']]
 for(const[query,name]of cases)assert.ok(searchCatalogRows(query,200).some(row=>row.job.name===name),query)
})
test('package, standalone work and CVT operations explain scope without universal technical settings',()=>{
 const job=name=>AUTOMATIC_TRANSMISSION_JOBS.find(row=>row.name===name)
 assert.match(job('Remont automatycznej skrzyni biegów').variants[0].customer_description,/nie naliczać ponownie/)
 assert.match(job('Wymiana tarczek ciernych skrzyni automatycznej').variants[0].technical_description,/Demontaż skrzyni z pojazdu, rozbiórka główna, części i płyny/)
 assert.match(job('Remont przekładni bezstopniowej CVT').variants[0].customer_description,/Nie dotyczy.*e-CVT/)
 assert.match(job('Regeneracja konwertera – obsługa usługi zewnętrznej').variants[0].customer_description,/Czas dotyczy obsługi usługi zewnętrznej/)
})
