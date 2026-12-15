// Logika panelu DVI (Zlecenie › DVI) – bez Reacta, testowana w tests/dvi-panel-model.test.mjs.

export const DVI_STATUS_LABELS={OK:'Naprawione / OK',OBSERVATION:'Obserwacja',REPAIR:'Do naprawy'}
export const DVI_DECISION_LABELS={APPROVED:'Zaakceptowane',DECLINED:'Odrzucone',PENDING:'Oczekuje na decyzję'}

export const emptyDviForm=()=>({area:'',description:'',status:'OBSERVATION',amount:'',remindNext:false})

// Kwota wpisana ręcznie: „120,50”, „1 200”, „1 200,5 zł”. Puste pole = 0.
// Na main Number('120,50')||0 dawało po cichu 0 zł.
export function parseDviAmount(value){
 const text=String(value??'').replace(/[\s ]/g,'').replace(/zł$/i,'').replace(',','.')
 if(!text)return {ok:true,value:0}
 if(!/^\d+(\.\d{1,2})?$/.test(text))return {ok:false,value:null,error:'Kwota: wpisz liczbę nieujemną, np. 120,50.'}
 return {ok:true,value:Math.round(Number(text)*100)/100}
}

export function dviFormBlockers(form){
 const blockers=[]
 if(!String(form?.area||'').trim())blockers.push('Wpisz obszar (np. Hamulce przód).')
 if(!String(form?.description||'').trim())blockers.push('Wpisz opis obserwacji.')
 if(!DVI_STATUS_LABELS[form?.status])blockers.push('Wybierz status.')
 const amount=parseDviAmount(form?.amount)
 if(!amount.ok)blockers.push(amount.error)
 return blockers
}

export function dviPayload(form){
 const amount=parseDviAmount(form.amount)
 if(!amount.ok)throw new Error(amount.error)
 return {area:String(form.area).trim(),description:String(form.description).trim(),status:form.status,amount:amount.value}
}

export function dviErrorText(error){
 return String(error?.message||error||'Nieznany błąd').replace(/^Error invoking remote method '[^']+': (Error: )?/,'').trim()||'Nieznany błąd'
}

// dvi:updateItem ustawia decision=PENDING dla każdej zapisanej pozycji „Do naprawy” –
// edycja pozycji z decyzją klienta cofa ją do „Oczekuje na decyzję”.
export function dviEditWarning(item,form){
 if(!item||form?.status!=='REPAIR'||item.status!=='REPAIR')return ''
 if(!['APPROVED','DECLINED'].includes(item.decision))return ''
 return `Klient już podjął decyzję („${DVI_DECISION_LABELS[item.decision]}”). Zapis zmian przywróci status „Oczekuje na decyzję” – decyzję trzeba będzie zebrać ponownie.`
}

export const formatDviAmount=value=>`${(Number(value)||0).toLocaleString('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:2})} zł`

// Kwota w potwierdzeniu z groszami (moneyWhole zaokrągla 1250,50 do 1 251 zł).
export function dviDecisionPrompt(item,decision,money=formatDviAmount){
 const approve=decision==='APPROVED'
 return {
  title:approve?'Zapisać akceptację klienta?':'Zapisać odmowę klienta?',
  message:`${item.area||'Pozycja DVI'} — ${item.description||''}`.trim(),
  details:[
   `Kwota: ${money(item.proposed_amount)}`,
   approve?'Po akceptacji pozycję można zamienić w naprawę przyciskiem „Utwórz naprawę”.':'Odrzucona pozycja nie trafi do zakresu napraw.',
   'Decyzja zostanie zapisana jako decyzja klienta w historii DVI.'
  ],
  confirmLabel:approve?'Zapisz akceptację':'Zapisz odmowę',
  tone:approve?'primary':'danger'
 }
}

export function dviSaveMessage({editing,remindNext,reminderError}){
 if(editing)return {tone:'ok',text:'Zaktualizowano obserwację.'}
 if(remindNext&&reminderError)return {tone:'warn',text:`Obserwacja zapisana, ale nie utworzono przypomnienia na kolejną wizytę: ${reminderError}. Dodaj je w zakładce Stan pojazdu.`}
 return {tone:'ok',text:remindNext?'Zapisano DVI i przypomnienie na kolejną wizytę.':'Dodano obserwację.'}
}

export function mediaCountLabel(count){
 const n=Math.max(0,Number(count)||0),mod10=n%10,mod100=n%100
 const word=n===1?'plik':mod10>=2&&mod10<=4&&(mod100<12||mod100>14)?'pliki':'plików'
 return `${n} ${word}`
}
