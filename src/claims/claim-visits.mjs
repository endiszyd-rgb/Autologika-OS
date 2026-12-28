// Oględziny umówione z karty szkody żyją w terminarzu. Tu tylko je odnajdujemy, bez drugiego zapisu.
export const VISIT_TITLE='Oględziny szkody'
const same=(a,b)=>a!=null&&b!=null&&String(a)===String(b)
export const visitTitle=claim=>`${VISIT_TITLE} ${claim.claim_no||claim.plate||''}`.trim()
export function claimVisits(claim,appointments){
 return appointments.filter(a=>{
  const title=String(a.title||'').trim();if(!title.startsWith(VISIT_TITLE)||a.status==='ANULOWANY')return false
  if(claim.order_id&&same(a.order_id,claim.order_id))return true
  // To samo auto może mieć kilka szkód: bez wspólnego zlecenia rozstrzyga numer albo tablica z tytułu.
  const mark=title.slice(VISIT_TITLE.length).trim();return same(a.vehicle_id,claim.vehicle_id)&&(!mark||mark===claim.claim_no||mark===claim.plate)
 }).sort((a,b)=>new Date(a.start_at)-new Date(b.start_at))
}
