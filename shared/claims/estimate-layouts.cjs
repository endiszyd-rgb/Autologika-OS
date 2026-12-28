// Układy wydruków Audatex i Eurotax. Rozpoznajemy tylko to, co widzieliśmy na prawdziwych dokumentach.
// Każdy wiersz sprawdza rachunek (czas × stawka = kwota), a sekcję suma z dokumentu. Co się nie zgadza, dostaje „sprawdź”.
// Tekst zachowuje podwójną spację między kolumnami; bez niej (część skanów) rozstrzyga sam rachunek.
const {round}=require('./model.cjs')
const near=(a,b,by=.06)=>a!=null&&b!=null&&Math.abs(a-b)<=by
const sum=(rows,of)=>round(rows.reduce((s,r)=>s+of(r),0))
const one=value=>String(value).trim().replace(/\s+/g,' ')
const cut=value=>one(value).slice(0,160)
const sentence=value=>value.replace(/[ .]+$/,'').toLowerCase().replace(/^./,c=>c.toUpperCase())
const cols=line=>line.trim().split(/\s{2,}/)
const fold=value=>String(value).toUpperCase().replace(/Ł/g,'L').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
// „K O S Z T Y” → „KOSZTY”
const unspace=line=>line.replace(/(?<![\p{L}\d])(?:\p{L} ){3,}\p{L}(?![\p{L}\d])/gu,m=>m.replace(/ /g,''))
// Kwota na końcu wiersza. „953 701.81” to numer części i cena albo jedna kwota: zwracamy wszystkie odczyty, najkrótszy pierwszy.
function tails(line,mark){
 const m=line.match(new RegExp(`^(.*?)(\\d{1,3})\\${mark}(\\d{2})$`));if(!m)return[]
 const out=[{head:m[1],value:Number(`${m[2]}.${m[3]}`)}];let head=m[1],digits=m[2]
 while(digits.length%3===0){const g=head.match(/^(.*?)(\d{1,3}) $/);if(!g||/[\d.,/]$/.test(g[1]))break;digits=g[2]+digits;head=g[1];out.push({head,value:Number(`${digits}.${m[3]}`)});if(g[2].length<3)break}
 return out.filter(t=>!/[\d.,/-]$/.test(t.head))
}
const widest=(line,mark)=>tails(line,mark).at(-1)?.value??null
// Kolumna z podwójną spacją przesądza, gdzie zaczyna się kwota.
const byColumn=list=>list.find(t=>/ {2,}$|^$/.test(t.head))||null
const percent=line=>{const m=line.match(/(\d{1,3}(?:[.,]\d+)?)\s*%/);return m?Number(m[1].replace(',','.')):null}

function audatex(lines){
 const key=lines.map(l=>fold(unspace(l))),all=key.join('\n')
 const base=Number(all.match(/(\d{2})\s*JC\s*=\s*1\s*RBG/)?.[1]);if(!base)return null
 const rates={};for(const m of all.matchAll(/CENA(?:\/KL\s*(\d))?\s*=\s*(\d+\.\d{2})\s*PLN\/RBG/g))rates[m[1]||'']=Number(m[2])
 const classes=!(''in rates),labor=[],parts=[],paint=[],marks=new Map(),reductions=[],extra=[],final={}
 let at='',sub='',paintRate=null,paintUnits=null,marked=false
 for(let i=0;i<lines.length;i++){
  const raw=lines[i].trim(),k=key[i].trim(),end=raw.replace(/\s?[A-Z*]{1,2}$/,''),amounts=tails(end,'.')
  if(/^KALKULACJA\s*KONCOWA/.test(k)){at='final';continue}
  if(/^(OBJASNIENIA|STRONA\s*KONTROLNA)/.test(k)){at='end';continue}
  if(at!=='final'&&at!=='end'){
   if(/^ROBOCIZNA\s*BAZA/.test(k)){at='labor';continue}
   if(/^LAKIEROWANIE\s*(\(|$)/.test(k)){at='paint';sub='';continue}
   if(/^CZESCI\s*ZAMIENNE\b/.test(k)&&(/CENNIK/.test(k)||at&&!amounts.length)){at='parts';continue}
  }
  if(at==='labor'&&amounts.length){
   let hit=null
   for(const t of amounts){const m=t.head.trimEnd().match(classes?/^(.*\S)\s+(\d)\s+(\d{1,4})(\*?)$/:/^(.*\S)\s+()(\d{1,4})(\*?)$/);if(m&&near(Number(m[3])/base*rates[m[2]],t.value)){hit={name:m[1],units:Number(m[3]),rate:rates[m[2]],manual:!!m[4],value:t.value};break}}
   if(hit&&!hit.units||!hit&&!amounts[0].value||/^(CENA|WSPOLCZYNNIK)/.test(k))continue
   const text=hit?hit.name:amounts[0].head,c=cols(text),name=one(c.length>1&&/\d|BRAK NR/.test(c[0])?c.slice(1).join(' '):text).replace(/^(?:[\d.*)(/-]+ |BRAK NR )+(?=.*\p{L}{3})/u,'').replace(/ \d \d{1,4}\*?$/,''),category=/NAPRAWA/.test(fold(name))?'BLACHARSTWO':'MECHANIKA'
   labor.push(hit?{category,name,qty:hit.units/base,unit_price:hit.rate,total:hit.value,source:cut(raw),check:false}:{category,name,qty:1,unit_price:amounts[0].value,total:amounts[0].value,source:cut(raw),check:true});continue
  }
  if(at==='paint'){
   if(/^MATERIAL\s*LAKIERNICZY\s*NA/.test(k)||/^KOSZTY\s*MATERIALU/.test(k)){sub='material';continue}
   if(/^KOSZTY\s*ROBOCIZNY/.test(k)){sub='labor';continue}
   const rate=k.match(/^WSPOLCZYNNIK\s+(\d+\.\d{2})\s*PLN/);if(rate){paintRate=Number(rate[1]);continue}
   const done=k.match(/^KONCOWA\s*ROBOCIZNA.*:\s*(\d+)\s/);if(done){paintUnits=Number(done[1]);continue}
   if(/^WSPOLCZYNNIK\s*ODCHYLENIA/.test(k)&&/-$/.test(raw)){reductions.push({label:'Materiał lakierniczy: współczynnik odchylenia',percent:percent(k),amount:widest(raw.replace(/-$/,''),'.')});continue}
   const row=raw.match(/^(?:(\d{4})\s+)?(\S.*\S)\s+(\d{1,3})\*?$/);if(row&&sub!=='material'&&(row[1]||/^PRZYGOTOWANIE/.test(k)))paint.push({name:one(row[2]),units:Number(row[3]),source:cut(raw)})
   continue
  }
  if(at==='parts'&&amounts.length){parts.push({raw,options:amounts,code:raw.match(/^\d{4}(?=\s)/)?.[0]||''});continue}
  if(at==='final'){
   const minus=/-$/.test(raw),value=widest(raw.replace(/-$/,''),'.')
   if(/^ROBOCIZNA/.test(k)){sub='labor';continue}if(/^LAKIEROWANIE/.test(k)&&value==null){sub='paint';continue}if(/^POTRACENIA\s*$/.test(k)){sub='cuts';continue}
   if(value==null)continue
   if(/^KOSZTY\s*NAPRAWY\s*BEZ\s*VAT/.test(k)){final.before=value;final.net=value;sub='sum'}else if(/^KOSZTY\s*NAPRAWY\s*Z\s*VAT/.test(k))final.gross=value
   else if(/^SUMA\s*KONCOWA\s*BEZ/.test(k))final.net=value;else if(/^SUMA\s*KONCOWA\s*Z/.test(k))final.gross=value
   else if(/^VAT\b/.test(k)){if(final.vat==null)final.vat=percent(k)}
   else if(/^RAZEM\s*ROBOCIZNA/.test(k))final.labor=value;else if(/^RAZEM\s*CZESCI/.test(k)){sub='other'}
   else if(/^CZESCI\s*ZAMIENNE/.test(k)){final.parts=value;sub='parts'}
   else if(/^RAZEM/.test(k)||sub==='labor'||sub==='sum')continue
   else if(sub==='paint'&&/^KOSZTY\s*ROBOCIZNY/.test(k))final.paintLabor=value;else if(sub==='paint'&&/^KOSZTY\s*MATERIALU/.test(k))final.paintMaterial=value
   else if(sub==='cuts'){if(minus)reductions.push({label:sentence(one(tails(raw.replace(/-$/,''),'.').at(-1).head.replace(/\d+[.,]\d+\s*%/,''))),percent:percent(k),amount:value,after:true})}
   else extra.push({category:/NORMALIA|DROBN/.test(k)?'MATERIAL':'USLUGA',name:one(tails(raw,'.').at(-1).head).replace(/\(\s+/g,'(').replace(/[ .]+$/,''),qty:1,unit_price:value,total:value,source:cut(raw),check:!/NORMALIA|DROBN/.test(k)})
  }
  if(at==='end'){
   const cut20=k.match(/^CENA\s*-\s*(\d+\.\d{2})\s*%\s*\(CZESC/);if(cut20)reductions.push({label:'Ceny części obniżone w kalkulacji',percent:Number(cut20[1]),amount:null})
   if(/OZNACZ.*DOSTAWCA/.test(k)){marked=true;continue}
   if(marked){const c=cols(raw),m=c.findIndex((x,n)=>n>1&&/^(O|Q|P[A-Z]?)$/.test(x));if(/^\d{4}$/.test(c[0])&&m>0)marks.set(c[0],{quality:c[m][0]==='O'?'OE':c[m][0]==='Q'?'OEM':'ZAMIENNIK',mark:c[m],supplier:c[m+1]&&!/\d\.\d{2}/.test(c[m+1])?c[m+1]:''})}
  }
 }
 if(final.before==null)return null
 // Ceny części: kolumna, a gdy jej nie widać, jedyny układ zgodny z sumą części.
 const fixed=parts.map(p=>byColumn(p.options));let picked=fixed.map((f,i)=>f||parts[i].options[0])
 const open=parts.map((p,i)=>i).filter(i=>!fixed[i]&&parts[i].options.length>1)
 if(final.parts!=null&&!near(sum(picked,p=>p.value),final.parts)&&open.length&&open.length<=12){const found=[];for(let n=1;n<2**open.length;n++){const attempt=[...picked];open.forEach((i,b)=>{if(n>>b&1)attempt[i]=parts[i].options.at(-1)});if(near(sum(attempt,p=>p.value),final.parts))found.push(attempt)}if(found.length===1)picked=found[0]}
 const partsFit=final.parts!=null&&near(sum(picked,p=>p.value),final.parts)
 const partItems=parts.map((p,i)=>{
  const price=picked[i],c=cols(price.head).filter(Boolean);let name,number
  if(c.length>=3){number=one(c.at(-1));name=one(c.slice(1,-1).join(' '))}
  else{const words=one(price.head).split(' ');if(/^\d{4}$/.test(words[0]))words.shift();let n=words.length;while(n>1&&/\d/.test(words[n-1]))n--;name=words.slice(0,n).join(' ');number=words.slice(n).join(' ')}
  const mark=marks.get(p.code);return{category:'CZESC',name:name||one(price.head),part_no:number||'',qty:1,unit_price:price.value,total:price.value,source:cut(p.raw+(mark?` | ${[mark.mark,mark.supplier].filter(Boolean).join(' ')}`:'')),check:!partsFit||!number,...(mark?{part_quality:mark.quality}:{})}
 }).filter(p=>p.total>0)
 const items=[...labor]
 if(final.paintLabor>0){
  const rows=paint.map(p=>({category:'LAKIERNICTWO',name:/^PRZYGOTOWANIE/.test(fold(p.name))?`Lakierowanie: ${p.name.toLowerCase()}`:`Lakierowanie: ${p.name}`,qty:p.units/base,unit_price:paintRate,total:round(p.units/base*(paintRate||0)),source:p.source,check:false}))
  if(paintRate&&rows.length&&sum(paint,p=>p.units)===paintUnits&&near(sum(rows,r=>r.total),final.paintLabor,.01*rows.length+.001))items.push(...rows)
  else{const hours=paintRate?round(final.paintLabor/paintRate):null,ok=hours&&near(hours*paintRate,final.paintLabor);items.push({category:'LAKIERNICTWO',name:'Robocizna lakiernicza',qty:ok?hours:1,unit_price:ok?paintRate:final.paintLabor,total:final.paintLabor,source:'Kalkulacja końcowa: koszty robocizny lakierniczej',check:!ok})}
 }
 if(final.paintMaterial>0)items.push({category:'MATERIAL_LAKIER',name:'Materiał lakierniczy',qty:1,unit_price:final.paintMaterial,total:final.paintMaterial,source:'Kalkulacja końcowa: koszty materiału lakierniczego',check:false})
 items.push(...partItems,...extra)
 const headers=lines.map(l=>unspace(l).match(/^\s*KALKULACJA\s*(?:NAPRAWY|SZKODY)\s*NR\s+(\S*\d\S*)(?:.*?(\d{2})\.(\d{2})\.(\d{4}))?/i)).filter(Boolean),number=headers.find(h=>h[4])||headers[0]
 return{format:'AUDATEX',items,reductions,before:final.before,net:final.net,gross:final.gross,vat:final.vat,claimNo:number?.[1]||null,date:number?.[4]?`${number[4]}-${number[3]}-${number[2]}`:null}
}

const PLACE=/^(?:[a-zA-Z]{1,3}|[a-z]-[a-z])(?: (?:[A-Z]{1,3}))*$/
const hoursOf=value=>Number(value.split('/').at(-1).replace(',','.'))
function eurotax(lines){
 const key=lines.map(fold),items=[],reductions=[]
 const money=label=>{for(let i=lines.length-1;i>=0;i--)if(label.test(key[i])){const v=widest(lines[i].trim(),',');if(v!=null)return v}return null}
 const net=money(/KOSZT NAPRAWY\s*(?:LACZNIE\s*)?\(NETTO\)/),gross=money(/KOSZT NAPRAWY\s*(?:LACZNIE\s*)?\(BRUTTO\)/);if(net==null)return null
 const vat=key.map(l=>/\bVAT\b/.test(l)?percent(l):null).find(v=>v!=null)??null
 // Nazwa stoi w ostatniej szerokiej kolumnie; dalej są krótkie kody strony, operacji i stopnia lakierowania.
 const nameOf=head=>{const c=cols(head).filter(Boolean);while(c.length>1&&(PLACE.test(c.at(-1))||/^(?:K\d[A-Z]?|\d{3})$/.test(c.at(-1))))c.pop();return one(c.length>1||/ {2,}/.test(head)?c.at(-1):head)}
 const repair=head=>/(?:^|\s)(?:NA|TS|TM)\s*$/.test(head)
 const list=lines.findIndex((_,i)=>/OPIS CZYNNOSCI.*RODZAJ.*CZAS/.test(key[i]))
 if(list>=0){
  const trades=[];let share={}
  for(let i=0;i<lines.length;i++){const m=lines[i].trim().match(/^(\p{L}[\p{L} ]+?)\s+(\d+,\d{2})\s+(\d+,\d{2})\s+(\d[\d ]*,\d{2})$/u);if(m){const hours=hoursOf(m[2]),rate=hoursOf(m[3]),value=widest(m[4],',');if(near(hours*rate,value))trades.push({name:m[1],hours,rate,value,paint:/LAKIER/.test(fold(m[1]))})}
   if(/^\s*(CZESCI ZAMIENNE|MATERIAL LAKIERNICZY)/.test(key[i])){const v=widest(lines[i].trim(),',');if(v!=null)share[/^\s*CZ/.test(key[i])?'parts':'material']={value:v,percent:percent(key[i])}}}
  const work=trades.filter(t=>!t.paint),paint=trades.filter(t=>t.paint),labor=[],parts=[],paintLabor=[],material=[];let at='list'
  const rate=new Set(work.map(t=>t.rate)).size===1?work[0].rate:null,paintRate=new Set(paint.map(t=>t.rate)).size===1?paint[0].rate:null
  for(let i=list+1;i<lines.length;i++){
   if(/^\s*LAKIEROWANIE\b.*CZAS/.test(key[i])){at='paint';continue}if(/^\s*PODSUMOWANIE\b/.test(key[i]))break
   if(/LACZNIE/.test(key[i]))continue
   const raw=lines[i].trim(),m=raw.replace(/\s?[A-Z]$/,'').match(/^(.*\S)\s+(\d{1,3},\d{2}(?:\/\d{1,3},\d{2})?)\s+(\d{1,3}(?: \d{3})*,\d{2})$/);if(!m)continue
   const hours=hoursOf(m[2]),value=widest(m[3],','),name=nameOf(m[1])
   if(at==='list'){if(hours>0)labor.push({category:repair(m[1])?'BLACHARSTWO':'MECHANIKA',name,qty:hours,unit_price:rate,total:round(hours*rate),source:cut(raw),check:false});if(value>0)parts.push({category:'CZESC',name,part_no:'',qty:1,unit_price:value,total:value,source:cut(raw),check:false})}
   else{if(hours>0)paintLabor.push({category:'LAKIERNICTWO',name:`Lakierowanie: ${name}`,qty:hours,unit_price:paintRate,total:round(hours*paintRate),source:cut(raw),check:false});if(value>0)material.push({category:'MATERIAL_LAKIER',name:`Materiał lakierniczy: ${name}`,qty:1,unit_price:value,total:value,source:cut(raw),check:false})}
  }
  // Wiersze przyjmujemy, gdy dają sumę sekcji. Inaczej bierzemy jedną pozycję z podsumowania i zaznaczamy ją do sprawdzenia.
  const accept=(rows,value,make)=>{if(!(value>0))return;if(rows.length&&rows.every(r=>r.unit_price>0)&&near(sum(rows,r=>r.total),value,.01*rows.length+.001))items.push(...rows);else items.push(...make())}
  const byTrade=set=>()=>set.map(t=>({category:t.paint?'LAKIERNICTWO':/BLACH/.test(fold(t.name))?'BLACHARSTWO':'MECHANIKA',name:`Robocizna: ${t.name.toLowerCase()}`,qty:t.hours,unit_price:t.rate,total:t.value,source:'Podsumowanie kosztorysu',check:true}))
  const lump=(category,name,value)=>()=>[{category,name,qty:1,unit_price:value,total:value,source:'Podsumowanie kosztorysu',check:true}]
  accept(labor,sum(work,t=>t.value),byTrade(work));accept(paintLabor,sum(paint,t=>t.value),byTrade(paint))
  accept(material,share.material?.value,lump('MATERIAL_LAKIER','Materiał lakierniczy',share.material?.value));accept(parts,share.parts?.value,lump('CZESC','Części zamienne razem',share.parts?.value))
  for(const [id,label] of [['material','Materiał lakierniczy'],['parts','Części zamienne']])if(share[id]?.percent!=null&&share[id].percent<100)reductions.push({label:`${label}: indeks`,percent:share[id].percent,index:true,amount:null})
 }else{
  const at=key.findIndex(l=>/STAWKI GODZINOWE/.test(l)),rates=new Set();if(at>=0)for(const l of lines.slice(at,at+8)){const m=l.match(/\d{2,3},\d{2}/g);if(m&&m.length>=3)m.forEach(v=>rates.add(hoursOf(v)))}
  if(!rates.size)return null
  for(const [i,line] of lines.entries()){
   const raw=line.trim(),list=tails(raw,',');let hit=null
   for(const t of list){
    for(const inner of tails(t.head.trimEnd(),',')){const h=inner.head.trimEnd().match(/^(.*\S)\s+(\d{1,3}(?:[.,]\d{1,2})?)$/);if(!h)continue;const hours=hoursOf(h[2]),rate=[...rates].find(r=>near(hours*r,t.value-inner.value));if(rate&&hours>0){hit={paint:true,head:h[1],hours,rate,material:inner.value,total:t.value};break}}
    if(hit)break
    const h=t.head.trimEnd().match(/^(.*\S)\s+(\d{1,3}(?:[.,]\d{1,2})?)$/);if(h){const hours=hoursOf(h[2]),rate=[...rates].find(r=>near(hours*r,t.value));if(rate&&hours>0){hit={head:h[1],hours,rate,total:t.value};break}}
   }
   if(!hit)continue
   const name=nameOf(hit.head);if(/(^|\s)(ROBOCIZNA|LAKIEROWANIE|LACZNIE|RAZEM)$/.test(fold(name))||/KOSZT NAPRAWY/.test(key[i]))continue
   if(hit.paint){items.push({category:'LAKIERNICTWO',name:`Lakierowanie: ${name}`,qty:hit.hours,unit_price:hit.rate,total:round(hit.total-hit.material),source:cut(raw),check:false});if(hit.material>0)items.push({category:'MATERIAL_LAKIER',name:`Materiał lakierniczy: ${name}`,qty:1,unit_price:hit.material,total:hit.material,source:cut(raw),check:false})}
   else items.push({category:repair(hit.head)?'BLACHARSTWO':'MECHANIKA',name,qty:hit.hours,unit_price:hit.rate,total:hit.total,source:cut(raw),check:false})
  }
  for(const l of key){const m=l.match(/INDEKS NA (CZESCI ZAMIENNE|MAT\. LAK\.)\s*:\s*(\d+)\s*%/);if(m&&Number(m[2])<100)reductions.push({label:m[1]==='MAT. LAK.'?'Materiał lakierniczy: indeks':'Części zamienne: indeks',percent:Number(m[2]),index:true,amount:null})}
 }
 return{format:'EUROTAX',items,reductions,before:net,net,gross,vat}
}
// Rozpoznany układ albo null. Pusty wynik nie zastępuje odczytu ogólnego.
function readLayout(body){
 const lines=body.split('\n').filter(l=>l.trim()),parsed=/JC\s*=\s*1\s*RBG/i.test(body)?audatex(lines):/EUROTAX|OPIS CZYNNO/i.test(body)?eurotax(lines):null
 return parsed?.items.length?parsed:null
}
const foreignCurrency=body=>!/\bPLN\b|\bz[łl]\b/i.test(body)&&/€|\bEUR\b/.test(body)?'EUR':null
const isDat=body=>/SILVER\s*DAT|S\s?Y\s?S\s?T\s?E\s?M\s+D\s?A\s?T\b|DAT\s*[€E]URO?PA?-?\s*CODE/i.test(body)
module.exports={readLayout,foreignCurrency,isDat,tails}
