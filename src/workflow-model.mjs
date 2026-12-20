// Czysta logika tablicy Workflow (Kanban): sąsiednie etapy i walidacja upuszczenia karty.

export function adjacentStage(stages=[],status,direction=1){
 const index=stages.indexOf(status)
 if(index<0)return null
 const next=index+(direction<0?-1:1)
 return next>=0&&next<stages.length?stages[next]:null
}

// Zwraca {id,status} gdy przeniesienie ma sens, w przeciwnym razie null
// (nieprawidłowy identyfikator z obcego przeciągnięcia, nieznany etap lub ten sam etap).
export function stageMove(rows=[],rawId,status,stages=[]){
 const id=Number(String(rawId??'').trim())
 if(!Number.isInteger(id)||id<=0||!stages.includes(status))return null
 const row=rows.find(item=>Number(item.id)===id)
 if(!row||row.status===status)return null
 return {id,status}
}
