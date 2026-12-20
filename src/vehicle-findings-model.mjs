// Logika paneli Zlecenie › Stan pojazdu (odroczone tematy) i Dane techniczne – bez Reacta,
// testowana w tests/vehicle-findings-model.test.mjs.

export const emptyFindingForm=()=>({category:'USTERKA',title:'',details:'',severity:'MEDIUM',status:'OPEN',due_date:'',due_mileage:''})

export const emptyTechForm=()=>({scope:'VEHICLE',category:'TORQUE',parameter:'',value:'',unit:'',notes:'',work_tags:'',source_type:'WORKSHOP',source_name:'',source_ref:'',source_date:'',verified:false})

const MAX_MILEAGE=2000000

// Przebieg kontroli: „120 000”, „120000 km”, „120.000”. Puste = brak przebiegu.
// Na main pole type=number przyjmowało wartości ujemne i ułamkowe bez komunikatu.
export function parseFindingMileage(value){
 const raw=String(value??'').trim()
 if(!raw)return {ok:true,value:null}
 const text=raw.replace(/km$/i,'').replace(/[\s ]/g,'')
 const digits=/^\d{1,3}(\.\d{3})+$/.test(text)?text.replace(/\./g,''):text
 if(!/^\d+$/.test(digits))return {ok:false,value:null,error:'Przebieg kontroli: wpisz liczbę całkowitą km, np. 120 000.'}
 const number=Number(digits)
 if(number>MAX_MILEAGE)return {ok:false,value:null,error:'Przebieg kontroli jest nierealnie duży.'}
 return {ok:true,value:number}
}

const validDateKey=value=>{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false
 const [y,m,d]=value.split('-').map(Number),date=new Date(y,m-1,d)
 return date.getFullYear()===y&&date.getMonth()===m-1&&date.getDate()===d
}

export function localDateKey(date=new Date()){
 const pad=n=>String(n).padStart(2,'0')
 return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`
}

export function findingBlockers(form){
 const blockers=[]
 if(!String(form?.title||'').trim())blockers.push('Wpisz temat obserwacji.')
 const date=String(form?.due_date||'')
 if(date&&!validDateKey(date))blockers.push('Termin kontroli: nieprawidłowa data.')
 const mileage=parseFindingMileage(form?.due_mileage)
 if(!mileage.ok)blockers.push(mileage.error)
 return blockers
}

const normalizeTitle=value=>String(value||'').trim().replace(/\s+/g,' ').toLocaleLowerCase('pl')

export function findingWarnings(form,findings=[],today=localDateKey()){
 const warnings=[],title=normalizeTitle(form?.title)
 const duplicate=title&&(findings||[]).find(row=>row.status!=='RESOLVED'&&normalizeTitle(row.title)===title)
 if(duplicate)warnings.push(`Otwarty temat „${String(duplicate.title).trim()}” już jest w historii auta – zapis doda drugi wpis.`)
 const date=String(form?.due_date||'')
 if(date&&validDateKey(date)&&date<today)warnings.push('Termin kontroli jest w przeszłości.')
 return warnings
}

export function findingPayload(form){
 const blockers=findingBlockers(form)
 if(blockers.length)throw new Error(blockers[0])
 return {...form,title:String(form.title).trim(),details:String(form.details||'').trim(),due_date:form.due_date||'',due_mileage:parseFindingMileage(form.due_mileage).value}
}

export function techBlockers(form){
 const blockers=[]
 if(!String(form?.parameter||'').trim())blockers.push('Wpisz nazwę parametru.')
 if(!String(form?.value||'').trim())blockers.push('Wpisz wartość parametru.')
 const date=String(form?.source_date||'')
 if(date&&!validDateKey(date))blockers.push('Data źródła: nieprawidłowa data.')
 return blockers
}

export function techPayload(form){
 const blockers=techBlockers(form)
 if(blockers.length)throw new Error(blockers[0])
 const trimmed=Object.fromEntries(Object.entries(form).map(([key,value])=>[key,typeof value==='string'?value.trim():value]))
 return {...trimmed,verified:Boolean(form.verified)}
}

// technicalData:create zwraca {ok:false}, gdy zlecenie nie istnieje – na main ignorowane (formularz znikał jak po zapisie).
export function assertTechCreated(result){
 if(result&&result.ok===false)throw new Error('Nie zapisano parametru – zlecenie nie zostało znalezione. Odśwież widok.')
 return result
}

export function saveErrorText(error){
 const text=String(error?.message||error||'').replace(/^Error invoking remote method '[^']+':\s*/,'').replace(/^Error:\s*/,'').trim()
 return text||'Nieznany błąd zapisu.'
}

export const FINDING_STATUS_LABELS={OPEN:'OTWARTE',MONITOR:'OBSERWUJ',RESOLVED:'ZAMKNIĘTE'}
