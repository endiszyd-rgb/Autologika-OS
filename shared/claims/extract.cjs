// Odczyt pól z tekstu dokumentu (warstwa tekstowa PDF albo OCR). Każda wartość niesie fragment źródłowy,
// a zapis następuje dopiero po zatwierdzeniu przez użytkownika.
const {round,parseAmount,nameKey,isDay}=require('./model.cjs')
const {readLayout,foreignCurrency,isDat}=require('./estimate-layouts.cjs')
const MONEY='-?\\d{1,3}(?:[ .\\u00a0\\u202f]\\d{3})+,\\d{2}|-?\\d+[,.]\\d{2}'
const clean=value=>String(value||'').replace(/[\u00a0\u202f]/g,' ').replace(/\r/g,'')
const snippet=(line)=>line.trim().replace(/\s+/g,' ').slice(0,160)

function vinIn(value){
 const lines=clean(value).split('\n'),candidates=[]
 for(const line of lines)for(const m of line.toUpperCase().matchAll(/(?:^|[^A-Z0-9])([A-Z0-9]{17})(?![A-Z0-9])/g)){
  const vin=m[1].replace(/[OQ]/g,'0').replace(/I/g,'1')
  if(/\d/.test(vin)&&/[A-Z]/.test(vin)&&/\d{4}$/.test(vin))candidates.push({value:vin,source:snippet(line),labelled:/VIN|NADWOZI/i.test(line),check:vin!==m[1]})
 }
 return candidates.sort((a,b)=>b.labelled-a.labelled||a.check-b.check)[0]||null
}
function labelled(lines,label,pattern){
 for(let i=0;i<lines.length;i++){
  const at=lines[i].search(label);if(at<0)continue
  const after=lines[i].slice(at).replace(label,' '),hit=after.match(pattern)||(after.replace(/[^A-Za-z0-9]/g,'').length<3&&lines[i+1]?lines[i+1].match(pattern):null)
  if(hit)return{value:hit[1].replace(/[.,;:]+$/,''),source:snippet(lines[i]+(after.includes(hit[1])?'':` ${lines[i+1]}`))}
 }
 return null
}
function dateIn(lines,label){const hit=labelled(lines,label,/(\d{4}[-.]\d{2}[-.]\d{2}|\d{2}[-./]\d{2}[-./]\d{4})/);if(!hit)return null;const p=hit.value.split(/[-./]/),value=p[0].length===4?p.join('-'):`${p[2]}-${p[1]}-${p[0]}`;return isDay(value)?{...hit,value}:null}
function moneyIn(lines,label,not=null){for(let i=lines.length-1;i>=0;i--){if(!label.test(lines[i])||not?.test(lines[i]))continue;const all=[...lines[i].matchAll(new RegExp(MONEY,'g'))];if(all.length)return{value:round(parseAmount(all.at(-1)[0])),source:snippet(lines[i])}}return null}
const LABOR=[['LAKIERNICTWO',/lakier/i],['BLACHARSTWO',/blachar|karoseri/i],['ADAS',/adas|kalibrac/i],['GEOMETRIA',/geometri/i],['DIAGNOSTYKA',/diagnost/i],['ELEKTRONIKA',/elektr/i],['MECHANIKA',/mechani|robocizn|demonta|monta[żz]|wymian|napraw/i]]
const SUMMARY=/\b(razem|suma|sumy|og[óo][łl]em|vat|netto|brutto|warto[śs][ćc]|do wyp[łl]aty|koszt(?:y)? (?:naprawy|cz[ęe][śs]ci|robocizny|lakierowania)|potr[ąa]ceni|amortyzacj|podsumowanie|strona)\b/i

function rowFrom(line){
 const raw=snippet(line),money=[...raw.matchAll(new RegExp(`(?:^|\\s)(${MONEY})(?=\\s*(?:zł|PLN)?(?:\\s|$|\\*|=))`,'gi'))].map(m=>({text:m[1],value:parseAmount(m[1]),at:m.index}))
 if(!money.length||SUMMARY.test(raw))return null
 const total=money.at(-1).value;if(!(total>0))return null
 const hours=raw.match(/(\d+(?:[,.]\d+)?)\s*(?:rbg|rbh|r-?g|godz\.?|h)\b/i)
 const head=raw.slice(0,Math.min(...money.map(m=>m.at),hours?.index??Infinity)).replace(/^\s*(?:lp\.?\s*)?\d{1,3}[.)]?\s+(?=.*[A-Za-zĄ-ż]{3})/,'').trim()
 if(hours){const qty=parseAmount(hours[1]),category=LABOR.find(([,re])=>re.test(raw))?.[0]||'MECHANIKA';if(!(qty>0))return null;const unit=round(total/qty),listed=money.length>1?money.at(-2).value:null;return{category,name:head||'Robocizna',qty,unit_price:listed&&Math.abs(listed*qty-total)<.06*Math.max(1,qty)?listed:unit,total:round(total),source:raw,check:!head||!!listed&&Math.abs(listed*qty-total)>=.06*Math.max(1,qty)}}
 const words=head.split(' '),number=words.find(w=>/\d{3}/.test(w)&&w.replace(/[^A-Za-z0-9]/g,'').length>=6)||''
 let qty=1,name=head.replace(number,' ').replace(/\s+/g,' ').trim(),explicit=false
 const tail=name.match(/\s(\d{1,2})(?:\s*(?:szt\.?|kpl\.?))?$/i);if(tail){qty=Number(tail[1])||1;name=name.slice(0,tail.index).trim();explicit=true}
 if(nameKey(name).replace(/[^a-z]/g,'').length<3)return null
 let unit=money.length>1?money.at(-2).value:round(total/qty)
 // „2 500,00 1 000,00” to 2 szt. po 500 zł, a nie 2500 zł: rozstrzyga iloczyn.
 const split=money.length>1&&!explicit&&money.at(-2).text.match(/^(\d{1,2})\s(\d.*)$/)
 if(split&&Math.abs(unit*qty-total)>.05){const q=Number(split[1]),u=parseAmount(split[2]);if(Math.abs(q*u-total)<.06){qty=q;unit=u;explicit=true}}
 if(money.length>1&&!explicit&&unit>0&&Number.isInteger(Math.round(total/unit*1000)/1000))qty=Math.round(total/unit)
 const paint=/lakier|farb|podk[łl]ad|utwardz/i.test(name),fits=Math.abs(unit*qty-total)<.06
 return{category:number?'CZESC':paint?'MATERIAL_LAKIER':/holowan/i.test(name)?'HOLOWANIE':/parkowan|parking/i.test(name)?'PARKOWANIE':'CZESC',name,part_no:number,qty,unit_price:fits?round(unit):round(total/qty),total:round(total),source:raw,check:!fits||!number}
}
function extractDocument(value,{insurers=[]}={}){
 const body=clean(value),lines=body.split('\n').map(l=>l.trim()).filter(Boolean),fields={}
 const put=(key,hit)=>{if(hit)fields[key]=hit}
 put('claim_no',labelled(lines,/(?:nr|numer|znak)\s*(?:akt\s*)?szkody\s*[:.]?|szkoda\s*(?:nr|numer)\s*[:.]?/i,/([A-Z0-9][A-Z0-9/\-.]{4,30}\d[A-Z0-9/\-.]*)/i))
 put('policy_no',labelled(lines,/(?:nr|numer|seria i numer)\s*polisy\s*[:.]?|polisa\s*(?:nr|numer)\s*[:.]?/i,/((?:[A-Z]{1,4}\s?)?\d[A-Z0-9/\-]{4,25})/i))
 put('vin',vinIn(body));put('event_date',dateIn(lines,/data\s*(?:zdarzenia|szkody|kolizji|wypadku)\s*[:.]?/i));put('reported_at',dateIn(lines,/data\s*(?:zg[łl]oszenia|zawiadomienia|rejestracji)[^:\d]*[:.]?/i))
 const padded=lines.slice(0,60).map(l=>[l,` ${nameKey(l)} `])
 for(const insurer of insurers){const key=nameKey(String(insurer.name).split(/[—(]/)[0]).replace(/ ubezpieczenia$/,'');if(key.length<3)continue;const hit=padded.find(([,l])=>l.includes(` ${key} `));if(hit){put('insurer',{value:insurer.name,id:insurer.id,source:snippet(hit[0])});break}}
 put('net',moneyIn(lines,/(?:razem|suma|og[óo][łl]em|warto[śs][ćc]|koszt\w* naprawy)[^\n]*netto|netto[^\n]*(?:razem|og[óo][łl]em)/i))
 put('gross',moneyIn(lines,/(?:razem|suma|og[óo][łl]em|warto[śs][ćc]|koszt\w* naprawy|do wyp[łl]aty)[^\n]*brutto|do wyp[łl]aty/i))
 const currency=foreignCurrency(body),layout=currency?null:readLayout(body),warnings=[]
 // Kwoty w euro nie mogą trafić do szkody jako złotówki.
 if(currency){delete fields.net;delete fields.gross;warnings.push({code:'CURRENCY',currency})}
 if(layout){
  const from=`Podsumowanie ${layout.format==='AUDATEX'?'Audatex':'Eurotax'}`;fields.net={value:layout.net,source:from};if(layout.gross!=null)fields.gross={value:layout.gross,source:from}
  if(layout.claimNo&&!fields.claim_no)fields.claim_no={value:layout.claimNo,source:`Kalkulacja nr ${layout.claimNo}`};if(isDay(layout.date))fields.document_date={value:layout.date,source:'Nagłówek kalkulacji'}
 }else if(!currency&&isDat(body))warnings.push({code:'LAYOUT',system:'DAT'})
 const items=currency?[]:layout?layout.items.slice(0,300):lines.map(rowFrom).filter(Boolean).slice(0,300),total=round(items.reduce((s,i)=>s+i.total,0)),declared=layout?layout.before:fields.net?.value
 if(items.length&&declared!=null&&Math.abs(total-declared)>(layout?.05:1))warnings.push({code:'SUM',items:total,declared})
 return{fields,items,itemsTotal:total,warnings,lines:lines.length,format:layout?.format||null,netBefore:declared??null,vatRate:layout?.vat??null,reductions:layout?.reductions||[]}
}
module.exports={extractDocument,rowFrom,vinIn}
