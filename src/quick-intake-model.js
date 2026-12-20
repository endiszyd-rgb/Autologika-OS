const clean=value=>String(value??'').trim()
const same=(left,right)=>clean(left)!==''&&clean(left)===clean(right)
const VEHICLE_FIELDS=['plate','vin','make','model','generation','year','engine','power_hp','engine_code','mileage']

export function intakeCustomerLabel(customer){
 const details=[customer?.phone,customer?.company].map(clean).filter(Boolean).join(' · ')
 return `${clean(customer?.name)||'Klient bez nazwy'}${details?` — ${details}`:''}`
}

export function filterIntakeCustomers(customers,query){
 const words=clean(query).toLocaleLowerCase('pl-PL').split(/\s+/).filter(Boolean)
 return [...(customers||[])].filter(customer=>{const text=[customer.name,customer.phone,customer.email,customer.company].map(clean).join(' ').toLocaleLowerCase('pl-PL');return words.every(word=>text.includes(word))}).slice(0,100)
}

export function selectIntakeCustomer(current,customer){
 const next={...current,customer_id:customer?.id||'',customer_name:clean(customer?.name),customer_phone:clean(customer?.phone),customer_email:clean(customer?.email),company:clean(customer?.company),vehicle_id:''}
 VEHICLE_FIELDS.forEach(key=>{next[key]=''})
 return next
}

export function clearIntakeCustomer(current){return selectIntakeCustomer(current,null)}

export function selectIntakeVehicle(current,vehicle,customers=[]){
 const owner=(customers||[]).find(customer=>same(customer.id,vehicle?.customer_id))
 const next={...current,vehicle_id:vehicle?.id||''}
 VEHICLE_FIELDS.forEach(key=>{next[key]=vehicle?.[key]??''})
 if(owner)Object.assign(next,{customer_id:owner.id,customer_name:clean(owner.name),customer_phone:clean(owner.phone),customer_email:clean(owner.email),company:clean(owner.company)})
 return next
}

export function clearIntakeVehicle(current){
 const next={...current,vehicle_id:''}
 VEHICLE_FIELDS.forEach(key=>{next[key]=''})
 return next
}

export function vehiclesForIntakeCustomer(vehicles,customerId){return (vehicles||[]).filter(vehicle=>!customerId||same(vehicle.customer_id,customerId))}

export function findActiveIntakeOrder(orders,vehicleId){
 if(!vehicleId)return null
 return (orders||[]).find(order=>same(order.vehicle_id,vehicleId)&&order.status!=='WYDANE'&&!order.archived_at)||null
}

export function intakeMileageState(vehicle,input){
 const previous=Math.max(0,Number(vehicle?.mileage)||0),current=Math.max(0,Number(input)||0)
 return {previous,current,invalid:Boolean(vehicle&&current>0&&current<previous),increased:Boolean(vehicle&&current>previous)}
}

export function findScannedIntakeVehicle(vehicles,scan){
 const vin=clean(scan?.registration?.form?.vin||scan?.vin).replace(/\s/g,'').toUpperCase(),plate=clean(scan?.registration?.form?.plate).replace(/\s/g,'').toUpperCase()
 return (vehicles||[]).find(vehicle=>(vin&&clean(vehicle.vin).replace(/\s/g,'').toUpperCase()===vin)||(plate&&clean(vehicle.plate).replace(/\s/g,'').toUpperCase()===plate))||null
}

export function findScannedIntakeCustomer(customers,scan){
 const name=clean(scan?.registration?.form?.customer_name).replace(/\s+/g,' ').toLocaleUpperCase('pl-PL')
 if(!name)return null
 return (customers||[]).find(customer=>clean(customer.name).replace(/\s+/g,' ').toLocaleUpperCase('pl-PL')===name)||null
}

export function applyIntakeScan(current,scan,vehicles=[],customers=[]){
 const vehicle=findScannedIntakeVehicle(vehicles,scan)
 if(vehicle)return selectIntakeVehicle(current,vehicle,customers)
 const form=scan?.registration?.form||{},customer=findScannedIntakeCustomer(customers,scan),next=customer?selectIntakeCustomer(current,customer):clearIntakeVehicle(current)
 if(clean(form.customer_name)&&clean(form.customer_name)!==clean(current.customer_name)){
  if(!customer)Object.assign(next,{customer_id:'',customer_name:form.customer_name,customer_phone:'',customer_email:'',company:''})
 }
 for(const field of VEHICLE_FIELDS)if(clean(form[field]))next[field]=form[field]
 if(!next.vin&&scan?.vin)next.vin=scan.vin
 next.intake_notes=[current.intake_notes,form.intake_notes].filter(Boolean).join('\n')
 return next
}

const compactId=value=>clean(value).replace(/[\s-]/g,'').toUpperCase()

export function searchIntakeRecords(customers,vehicles,query,limit=8){
 const text=clean(query),words=text.toLocaleLowerCase('pl-PL').split(/\s+/).filter(Boolean),id=compactId(text)
 if(!words.length)return {customers:[],vehicles:[],total:0}
 const owners=new Map((customers||[]).map(customer=>[String(customer.id),customer]))
 const vehicleRows=id.length>=2?(vehicles||[]).filter(vehicle=>compactId(vehicle.plate).includes(id)||compactId(vehicle.vin).includes(id)).map(vehicle=>{const plate=compactId(vehicle.plate),vin=compactId(vehicle.vin);return {vehicle,owner:owners.get(String(vehicle.customer_id))||null,exact:plate===id||vin===id}}).sort((a,b)=>Number(b.exact)-Number(a.exact)):[]
 const customerRows=filterIntakeCustomers(customers,text)
 return {customers:customerRows.slice(0,limit),vehicles:vehicleRows.slice(0,limit),total:customerRows.length+vehicleRows.length}
}

export function intakeSaveBlockers(d,{activeOrder=null,allowDuplicate=false,mileageInvalid=false}={}){
 const blockers=[]
 if(!clean(d?.customer_name))blockers.push({field:'customer',label:'UZUPEŁNIJ KLIENTA',text:'Wybierz klienta z kartoteki lub wpisz imię / firmę.'})
 if(!clean(d?.plate)&&!clean(d?.vin))blockers.push({field:'vehicle',label:'PODAJ REJESTRACJĘ LUB VIN',text:'Pojazd musi mieć numer rejestracyjny albo VIN.'})
 if(!clean(d?.title))blockers.push({field:'title',label:'PODAJ TYTUŁ ZLECENIA',text:'Tytuł zlecenia nie może być pusty.'})
 if(mileageInvalid)blockers.push({field:'mileage',label:'POPRAW PRZEBIEG',text:'Przebieg jest niższy niż zapisany w kartotece.'})
 if(activeOrder&&!allowDuplicate)blockers.push({field:'duplicate',label:'NAJPIERW SPRAWDŹ AKTYWNE ZLECENIE',text:`To auto ma aktywne zlecenie #${activeOrder.id}.`})
 return blockers
}
