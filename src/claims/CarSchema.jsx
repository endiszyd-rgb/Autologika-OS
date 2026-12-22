import React from 'react'
import {M} from './claims-common.jsx'

// Rozwinięty rzut auta (przód po lewej). Górna krawędź to prawa strona pojazdu.
const SHAPES={
 ZDERZAK_P:'M50 118Q26 130 24 200Q26 270 50 282L62 276Q48 240 48 200Q48 160 62 124Z',
 REFLEKTOR_R:'M66 124L104 116L104 140L62 148Z',REFLEKTOR_L:'M66 276L104 284L104 260L62 252Z',
 MASKA:'M108 116Q160 110 190 118Q180 160 180 200Q180 240 190 282Q160 290 108 284L108 256L60 248Q52 224 52 200Q52 176 60 152L108 144Z',
 SZYBA_P:'M194 120L240 134Q232 168 232 200Q232 232 240 266L194 280Q184 240 184 200Q184 160 194 120Z',
 DACH:'M244 134Q330 128 412 134Q418 168 418 200Q418 232 412 266Q330 272 244 266Q236 232 236 200Q236 168 244 134Z',
 SZYBA_T:'M416 134L462 124Q472 162 472 200Q472 238 462 276L416 266Q422 232 422 200Q422 168 416 134Z',
 KLAPA:'M466 123Q520 116 558 124L564 148L564 252L558 276Q520 284 466 277Q476 238 476 200Q476 162 466 123Z',
 LAMPA_R:'M562 122L588 128L592 152L568 148Z',LAMPA_L:'M562 278L588 272L592 248L568 252Z',
 ZDERZAK_T:'M592 126Q616 140 616 200Q616 260 592 274L590 266L596 246L596 154L590 134Z',
 BLOTNIK_PR:'M66 106Q70 78 100 70L190 62L190 110Q150 104 104 110Z',DRZWI_PR:'M194 62L304 58L304 112L236 116L194 108Z',DRZWI_TR:'M308 58L404 60L426 84L420 112L308 112Z',BLOTNIK_TR:'M408 60Q500 62 560 78Q580 88 584 110Q520 104 424 112L430 84Z',PROG_R:'M194 44L408 44L408 55L194 55Z',LUSTERKO_R:'M200 112L228 118L224 130L202 122Z',
 BLOTNIK_PL:'M66 294Q70 322 100 330L190 338L190 290Q150 296 104 290Z',DRZWI_PL:'M194 338L304 342L304 288L236 284L194 292Z',DRZWI_TL:'M308 342L404 340L426 316L420 288L308 288Z',BLOTNIK_TL:'M408 340Q500 338 560 322Q580 312 584 290Q520 296 424 288L430 316Z',PROG_L:'M194 356L408 356L408 345L194 345Z',LUSTERKO_L:'M200 288L228 282L224 270L202 278Z'
}
const WHEELS={KOLO_PR:[136,44],KOLO_TR:[488,44],KOLO_PL:[136,356],KOLO_TL:[488,356]}
const EXTRA=['PODWOZIE','WNETRZE','MECHANIKA']
export function CarSchema({damages,selected,onSelect,disabled=false}){
 const state=zone=>{const own=damages.filter(d=>d.zone===zone);return own.length?(own.some(d=>d.confirmed)?'confirmed':'pending'):''},title=zone=>`${M.ZONES[zone].label}${{confirmed:', uszkodzenie potwierdzone',pending:', do potwierdzenia'}[state(zone)]||''}`
 const props=zone=>({role:'button',tabIndex:disabled?-1:0,'aria-label':title(zone),'aria-pressed':selected===zone,'data-zone':zone,className:`clZone ${state(zone)} ${selected===zone?'selected':''}`,onClick:()=>!disabled&&onSelect(zone),onKeyDown:event=>{if(!disabled&&(event.key==='Enter'||event.key===' ')){event.preventDefault();onSelect(zone)}}})
 return <div className="clSchema"><svg viewBox="8 14 624 372" aria-label="Schemat uszkodzeń pojazdu"><text x="28" y="34">PRZÓD</text><text x="612" y="34" textAnchor="end">TYŁ</text><text x="320" y="34" textAnchor="middle">STRONA PRAWA</text><text x="320" y="379" textAnchor="middle">STRONA LEWA</text>
  {Object.entries(WHEELS).map(([zone,[x,y]])=><g key={zone} {...props(zone)}><title>{title(zone)}</title><circle cx={x} cy={y} r="22"/><circle cx={x} cy={y} r="9" className="hub"/></g>)}
  {Object.entries(SHAPES).map(([zone,d])=><g key={zone} {...props(zone)}><title>{title(zone)}</title><path d={d}/></g>)}
 </svg><div className="clChips">{EXTRA.map(zone=><button type="button" key={zone} disabled={disabled} aria-pressed={selected===zone} className={`${state(zone)} ${selected===zone?'active':''}`} onClick={()=>onSelect(zone)}>{M.ZONES[zone].label}</button>)}</div></div>
}
