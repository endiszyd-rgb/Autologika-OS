// Kartoteka pracowników (Firma > Pracownicy) – logika bez Reacta, testowana w tests/employees-model.test.mjs.

export function pluralPl(count,one,few,many){
 const n=Math.abs(Math.trunc(Number(count)||0)),last=n%10,lastTwo=n%100
 if(n===1)return one
 if(last>=2&&last<=4&&!(lastTwo>=12&&lastTwo<=14))return few
 return many
}
// Nazwa inna niż countPl z format.mjs (PR #32, sygnatura z tablicą form) – oba importy trafiają do company-screens.jsx.
export const countWithForms=(count,one,few,many)=>`${Math.trunc(Number(count)||0)} ${pluralPl(count,one,few,many)}`

export const isActiveEmployee=row=>!(row?.active===0||row?.active===false||row?.active==='0')

// Koszt 1 h: puste pole = 0, przecinek dziesiętny dozwolony, wartość ujemna lub nieliczbowa = błąd.
export function parseHourlyCost(value){
 const text=String(value??'').trim().replace(/\s/g,'').replace(',','.')
 if(!text)return 0
 if(!/^\d+(\.\d+)?$/.test(text))return null
 const n=Number(text)
 return Number.isFinite(n)&&n<=100000?Math.round(n*100)/100:null
}

export function emptyEmployeeDraft(){return{name:'',role:'Mechanik',hourly_cost:''}}
export function employeeDraft(row){return{name:String(row?.name||''),role:String(row?.role||''),hourly_cost:row?.hourly_cost==null?'':String(row.hourly_cost)}}

const normalizedName=value=>String(value||'').trim().replace(/\s+/g,' ')

// Zwraca {ok,data,errors}. existing = lista z employees.list (duplikat imienia → błąd), selfId = edytowany pracownik.
export function validateEmployee(draft,existing=[],selfId=null){
 const errors={},name=normalizedName(draft?.name),role=normalizedName(draft?.role),cost=parseHourlyCost(draft?.hourly_cost)
 if(!name)errors.name='Podaj imię i nazwisko lub nazwę.'
 else if(name.length>80)errors.name='Nazwa może mieć maks. 80 znaków.'
 else if(existing.some(row=>row&&row.id!==selfId&&normalizedName(row.name).toLocaleLowerCase('pl')===name.toLocaleLowerCase('pl')))errors.name='Pracownik o tej nazwie już istnieje.'
 if(role.length>60)errors.role='Rola może mieć maks. 60 znaków.'
 if(cost===null)errors.hourly_cost='Koszt 1 h musi być liczbą ≥ 0 (np. 45 lub 45,50).'
 const ok=!Object.keys(errors).length
 return{ok,errors,data:ok?{name,role:role||'Mechanik',hourly_cost:cost}:null}
}

// Dane dla employees.update – zachowuje pozostałe pola rekordu (update nadpisuje wszystkie kolumny).
export function updatePayload(row,patch={}){
 return{name:normalizedName(patch.name??row?.name),role:normalizedName(patch.role??row?.role)||'',hourly_cost:Number(patch.hourly_cost??row?.hourly_cost)||0,active:patch.active===undefined?isActiveEmployee(row):Boolean(patch.active)}
}

// Aktywni najpierw, potem alfabetycznie (jak SQL ORDER BY active DESC,name, ale niezależnie od formatu active).
export function sortEmployees(rows=[]){
 return [...rows].sort((a,b)=>Number(isActiveEmployee(b))-Number(isActiveEmployee(a))||String(a?.name||'').localeCompare(String(b?.name||''),'pl'))
}

export function rosterSummary(rows=[]){
 const active=rows.filter(isActiveEmployee).length
 return{active,inactive:rows.length-active,total:rows.length}
}
