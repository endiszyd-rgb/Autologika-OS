// Walidacja i ostrzeżenia edytorów klienta i pojazdu (Klienci / auta).
// Reguły odpowiadają electron/record-editing.cjs, aby błędy były widoczne przed zapisem
// także w PWA, które nie ma walidacji po stronie serwera.

const text=value=>String(value??'').trim()

export const normalizePlate=value=>text(value).replace(/\s+/g,' ').toUpperCase()
export const normalizeVin=value=>text(value).replace(/\s+/g,'').toUpperCase()
const plateKey=value=>normalizePlate(value).replace(/[\s-]/g,'')

// "120 000", "120 000 km", "120000" -> 120000; "1,5" -> 1.5; '' -> null; nieczytelne -> NaN
export function parseLooseNumber(value){
 if(value===null||value===undefined)return null
 if(typeof value==='number')return Number.isFinite(value)?value:NaN
 const raw=String(value).replace(/[\s  ]/g,'').replace(/(km|KM|kM|Km)$/,'').replace(',','.')
 if(!raw)return null
 if(!/^-?\d+(\.\d+)?$/.test(raw))return NaN
 return Number(raw)
}

export const phoneDigits=value=>{const digits=String(value??'').replace(/\D/g,'').replace(/^00/,'');return digits.length===11&&digits.startsWith('48')?digits.slice(2):digits}

export function customerBlockers(d={}){
 const out=[]
 if(!text(d.name))out.push('Wpisz nazwę lub imię klienta.')
 const email=text(d.email)
 if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))out.push('Adres e-mail jest nieprawidłowy (np. jan@firma.pl).')
 const phone=text(d.phone)
 if(phone&&/[a-zA-Z]/.test(phone))out.push('Telefon może zawierać tylko cyfry, spacje, „+” i „-”.')
 else if(phone&&phoneDigits(phone).length<7)out.push('Numer telefonu jest za krótki.')
 return out
}

export function customerPayload(d={}){
 return {name:text(d.name),phone:text(d.phone),email:text(d.email).toLowerCase(),company:text(d.company),notes:text(d.notes)}
}

// Klient o tym samym telefonie lub e-mailu (inny niż edytowany). Zwraca [{customer,reason}].
export function findCustomerDuplicates(customers=[],d={},excludeId=null){
 const phone=phoneDigits(d.phone),email=text(d.email).toLowerCase(),out=[]
 for(const c of Array.isArray(customers)?customers:[]){
  if(!c||(excludeId!==null&&excludeId!==undefined&&String(c.id)===String(excludeId)))continue
  if(phone.length>=7&&phoneDigits(c.phone)===phone)out.push({customer:c,reason:'ten sam telefon'})
  else if(email&&text(c.email).toLowerCase()===email)out.push({customer:c,reason:'ten sam e-mail'})
 }
 return out
}

export function vehicleBlockers(d={},{currentYear=new Date().getFullYear()}={}){
 const out=[],vin=normalizeVin(d.vin),plate=normalizePlate(d.plate)
 if(!text(d.make))out.push('Wpisz markę pojazdu.')
 if(!plate&&!vin)out.push('Podaj numer rejestracyjny lub VIN.')
 if(vin){
  if(/[IOQ]/.test(vin))out.push('VIN nie może zawierać liter I, O ani Q (zwykle to cyfry 1 lub 0).')
  else if(!/^[A-HJ-NPR-Z0-9]*$/.test(vin))out.push('VIN może zawierać tylko litery i cyfry.')
  else if(vin.length!==17)out.push(`VIN musi mieć 17 znaków (wpisano ${vin.length}).`)
 }
 const year=parseLooseNumber(d.year),power=parseLooseNumber(d.power_hp),mileage=parseLooseNumber(d.mileage)
 if(year!==null&&(!Number.isInteger(year)||year<1886||year>currentYear+1))out.push(`Rok produkcji musi być liczbą od 1886 do ${currentYear+1}.`)
 if(power!==null&&(!Number.isFinite(power)||power<1||power>2500))out.push('Moc (KM) musi być liczbą od 1 do 2500.')
 if(mileage!==null&&(!Number.isFinite(mileage)||mileage<0||mileage>10000000))out.push('Przebieg musi być liczbą kilometrów (np. 120 000).')
 return out
}

export function vehiclePayload(d={}){
 const num=value=>{const parsed=parseLooseNumber(value);return parsed===null||Number.isNaN(parsed)?'':parsed}
 const mileage=parseLooseNumber(d.mileage)
 return {...d,plate:normalizePlate(d.plate),vin:normalizeVin(d.vin),make:text(d.make),model:text(d.model),year:num(d.year),power_hp:num(d.power_hp),mileage:mileage===null||Number.isNaN(mileage)?0:Math.round(mileage),customer_id:d.customer_id||null}
}

// Pojazd z tym samym nr. rej. lub VIN (backend Electron i tak odrzuci zapis; PWA nie sprawdza).
export function findVehicleDuplicates(vehicles=[],d={},excludeId=null){
 const plate=plateKey(d.plate),vin=normalizeVin(d.vin),out=[]
 for(const v of Array.isArray(vehicles)?vehicles:[]){
  if(!v||(excludeId!==null&&excludeId!==undefined&&String(v.id)===String(excludeId)))continue
  if(vin&&normalizeVin(v.vin)===vin)out.push({vehicle:v,field:'vin',message:'Pojazd z tym VIN-em już jest w bazie'})
  else if(plate&&plateKey(v.plate)===plate)out.push({vehicle:v,field:'plate',message:'Pojazd z tym numerem rejestracyjnym już jest w bazie'})
 }
 return out
}

export const vehicleLabel=v=>[normalizePlate(v?.plate),[v?.make,v?.model].map(text).filter(Boolean).join(' '),text(v?.customer)?`właściciel: ${text(v.customer)}`:'bez właściciela'].filter(Boolean).join(' · ')

// Zmniejszenie przebiegu względem zapisanego (pomyłka lub wymiana licznika) – wymaga potwierdzenia.
export function mileageDecrease(initial,d={}){
 const before=Number(initial?.mileage||0),after=parseLooseNumber(d.mileage)
 if(!initial||!(before>0)||after===null||!Number.isFinite(after)||after>=before)return null
 return {before,after}
}

export const formatKm=value=>`${Math.round(Number(value)||0).toLocaleString('pl-PL')} km`
