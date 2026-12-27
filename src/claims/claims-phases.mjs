// 14 statusów złożonych w kolejne etapy sprawy. Spór jest odnogą, nie kolejnym krokiem.
export const PHASES=[['START','Zgłoszenie',['PRZYJETA','ZGLOSZONA']],['VISIT','Oględziny',['OGLEDZINY']],['QUOTE','Kosztorys',['KOSZTORYS','AKCEPTACJA','ZAAKCEPTOWANY_CZESCIOWO','ZAAKCEPTOWANY']],['REPAIR','Naprawa',['NAPRAWA','DODATKOWE_OGLEDZINY']],['PAYOUT','Wypłata',['WYPLATA','NIEDOPLATA','ODWOLANIE']],['DONE','Koniec',['ROZLICZONA','ZAMKNIETA']]]
export const phaseIndex=status=>PHASES.findIndex(([,,list])=>list.includes(status))
export const isDispute=status=>['NIEDOPLATA','ODWOLANIE'].includes(status)
// Udział wypłaty w kwocie dochodzonej, 0–100.
export const paidShare=money=>money.claimed>0?Math.max(0,Math.min(100,money.paid/money.claimed*100)):0
export const upcoming=(rows,limit=5)=>rows.filter(r=>r.days_left!=null&&!(r.money.balance!=null&&r.money.balance<=.01)).sort((a,b)=>a.days_left-b.days_left).slice(0,limit)
export function owedByInsurer(rows){const map=new Map();for(const r of rows)if(r.settlement_method==='BEZGOTOWKOWA'&&r.status!=='ZAMKNIETA'&&r.money.underpaid>0){const key=r.insurer||'Bez ubezpieczyciela';map.set(key,(map.get(key)||0)+r.money.underpaid)}return[...map].map(([name,sum])=>({name,sum:Math.round(sum*100)/100})).sort((a,b)=>b.sum-a.sum)}
