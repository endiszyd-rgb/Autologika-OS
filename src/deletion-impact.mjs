const n=value=>Number(value)||0
const qty=value=>n(value).toLocaleString('pl-PL',{maximumFractionDigits:3})

// Skutki trwałego usunięcia pokazane przed potwierdzeniem. Magazyn i płatności tylko wtedy, gdy ich dotyczy.
export function deletionImpactLines(preview,money=value=>`${n(value).toFixed(2)} zł`){
 const c=preview?.counts||{},stock=preview?.stock||{},payments=preview?.payments||{}
 const lines=[`Pojazdy: ${n(c.vehicles)}`,`Zlecenia i ich dane: ${n(c.orders)}`,`Załączniki: ${n(c.attachments)}`,`Terminy odłączone od rekordu: ${n(c.appointments)}`]
 if(n(stock.returnedQty)>0)lines.push(`Części wrócą na magazyn: ${qty(stock.returnedQty)}`)
 if(n(stock.keptQty)>0)lines.push(`Części z zamkniętych zleceń, które nie wrócą na magazyn: ${qty(stock.keptQty)}`)
 if(n(payments.count)>0)lines.push(`Uwaga: znikną zapisane płatności: ${n(payments.count)}, razem ${money(payments.total)}`)
 return lines
}
