import React,{useEffect,useId,useMemo,useState} from 'react'
import {Segmented} from '../design-system/components.jsx'
import {M} from './claims-common.jsx'

// Rozwinięty rzut z góry (przód po lewej). Górna krawędź to prawa strona pojazdu.
const TOP={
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
const TOP_WHEELS={KOLO_PR:[136,44],KOLO_TR:[488,44],KOLO_PL:[136,356],KOLO_TL:[488,356]}
// Bok lewy; prawy to jego odbicie. „*” oznacza literę strony.
const SIDE={
 ZDERZAK_P:'M58 164L52 152Q38 164 38 190L46 218L114 218L114 214A54 54 0 0 1 122 186L117 166Z','REFLEKTOR_*':'M54 150L118 142Q117 156 106 164L58 163Z',
 MASKA:'M56 147Q116 124 212 117L214 126L120 141Z','BLOTNIK_P*':'M121 143L214 128L237 128L237 220L222 218L222 214A54 54 0 0 0 123 184L119 166Z',
 SZYBA_P:'M215 119L298 66L307 72L237 125L217 126Z',DACH:'M299 65C345 47 468 45 548 79L541 85C470 59 352 60 307 71Z',
 'DRZWI_P*':'M241 127L309 77C340 68 376 66 398 66L399 221L241 221Z','DRZWI_T*':'M403 66C450 66 500 74 534 87L559 126L559 167A54 54 0 0 0 534 214L533 221L403 221Z',
 'BLOTNIK_T*':'M538 87L545 85L608 123L688 131L665 150L668 174L633 184A54 54 0 0 0 563 166L563 125Z',SZYBA_T:'M550 80C578 92 602 107 618 119L609 122L546 84Z',
 KLAPA:'M620 119L692 125Q711 129 716 145L692 130L611 122Z','LAMPA_*':'M669 150L692 132L717 147L717 165L671 172Z',ZDERZAK_T:'M671 176L718 168L721 196L709 218L642 218L642 214A54 54 0 0 0 635 188Z',
 'SLUPEK_A*':'M239 126L306 74L322 72L258 124Z','SLUPEK_B*':'M392 68L409 67L409 126L392 126Z','SLUPEK_C*':'M522 88L538 87L563 126L545 126Z',
 'PROG_*':'M226 224L530 224L527 236L232 236Z','LUSTERKO_*':'M247 127Q240 109 261 109L275 114L271 129Z'
}
const SIDE_WHEELS={'KOLO_P*':[168,214],'KOLO_T*':[588,214]}
const GLASS=['M255 124L313 80C340 73 370 71 391 71L392 124Z','M409 71C450 71 490 78 523 90L545 124L408 124Z']
const HANDLES=['M362 142h24','M520 142h22']
const withSide=(map,side)=>Object.entries(map).map(([key,value])=>[key.replace('*',side),value])
const VIEWS=[['TOP','Z góry'],['L','Lewy bok'],['R','Prawy bok']]
const shapesOf=view=>view==='TOP'?Object.entries(TOP):withSide(SIDE,view)
const wheelsOf=view=>view==='TOP'?Object.entries(TOP_WHEELS):withSide(SIDE_WHEELS,view)
export const zoneInView=(zone,view)=>[...shapesOf(view),...wheelsOf(view)].some(([key])=>key===zone)
const preferredView=zone=>zoneInView(zone,'TOP')?'TOP':zone.endsWith('R')?'R':'L'
const center=d=>{const n=d.replace(/A[^A-Z]*?(-?[\d.]+ -?[\d.]+)(?=[A-Z])/g,'L$1').match(/-?\d+(\.\d+)?/g).map(Number),x=n.filter((_,i)=>i%2===0),y=n.filter((_,i)=>i%2);return[(Math.min(...x)+Math.max(...x))/2,(Math.min(...y)+Math.max(...y))/2]}
const material=zone=>zone.startsWith('SZYBA')?'glass':zone.startsWith('REFLEKTOR')?'lamp':zone.startsWith('LAMPA')?'tail':zone.startsWith('PROG')?'trim':'paint'
export const zoneState=(damages,zone)=>{const own=damages.filter(d=>d.zone===zone);return own.length?own.some(d=>d.confirmed)?'confirmed':'pending':''}

function Defs({id}){return <defs>
 <linearGradient id={id+'paint'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f3eef0"/><stop offset=".45" stopColor="#b9b0b4"/><stop offset="1" stopColor="#71676c"/></linearGradient>
 <linearGradient id={id+'glass'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#53606c"/><stop offset=".5" stopColor="#1d242b"/><stop offset="1" stopColor="#0e1216"/></linearGradient>
 <linearGradient id={id+'lamp'} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#fff"/><stop offset="1" stopColor="#a9bac6"/></linearGradient>
 <linearGradient id={id+'tail'} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#7c1220"/><stop offset="1" stopColor="#d8293f"/></linearGradient>
 <radialGradient id={id+'floor'}><stop offset="0" stopColor="#000" stopOpacity=".85"/><stop offset="1" stopColor="#000" stopOpacity="0"/></radialGradient>
</defs>}
const Wheel=({x,y,r})=><><circle cx={x} cy={y} r={r} className="tyre"/><circle cx={x} cy={y} r={r*.7} className="rim"/>{[0,72,144,216,288].map(a=><path key={a} className="spoke" d={`M${x} ${y}L${x+Math.cos((a-90)*Math.PI/180)*r*.64} ${y+Math.sin((a-90)*Math.PI/180)*r*.64}`} strokeWidth={r*.16}/>)}<circle cx={x} cy={y} r={r*.15} className="hub"/></>

// Mała sylwetka na listach: podświetla elementy uszkodzone w tej konkretnej sprawie.
export function MiniCar({damages=[]}){
 const id='m'+useId().replace(/\W/g,'')
 return <svg className="clMiniCar" viewBox="14 24 612 352" aria-hidden="true"><Defs id={id}/>{Object.values(TOP_WHEELS).map(([x,y])=><circle key={x+'-'+y} cx={x} cy={y} r="22" className="tyre"/>)}{Object.entries(TOP).map(([zone,d])=><path key={zone} d={d} fill={material(zone)==='trim'?'#3a3236':`url(#${id}${material(zone)})`} className={zoneState(damages,zone)}/>)}</svg>
}

export function CarSchema({damages,selected,onSelect,disabled=false,tools=null}){
 const id='c'+useId().replace(/\W/g,''),[view,setView]=useState(()=>selected?preferredView(selected):'TOP')
 useEffect(()=>{if(selected&&M.ZONES[selected]&&Object.hasOwn(M.ZONES,selected)&&[...shapesOf('TOP'),...shapesOf('L'),...shapesOf('R')].some(([key])=>key===selected)&&!zoneInView(selected,view))setView(preferredView(selected))},[selected])
 const shapes=useMemo(()=>shapesOf(view),[view]),wheels=useMemo(()=>wheelsOf(view),[view]),top=view==='TOP',mirror=view==='R'
 const count=zone=>damages.filter(d=>d.zone===zone).length,title=zone=>`${M.ZONES[zone].label}${{confirmed:', uszkodzenie potwierdzone',pending:', do potwierdzenia'}[zoneState(damages,zone)]||''}`
 const props=zone=>({role:'button',tabIndex:disabled?-1:0,'aria-label':title(zone),'aria-pressed':selected===zone,'data-zone':zone,className:`clZone ${zoneState(damages,zone)} ${selected===zone?'selected':''}`,onClick:()=>!disabled&&onSelect(zone),onKeyDown:event=>{if(!disabled&&(event.key==='Enter'||event.key===' ')){event.preventDefault();onSelect(zone)}}})
 const pins=[...shapes.map(([zone,d])=>[zone,...center(d)]),...wheels.map(([zone,[x,y]])=>[zone,x,y])].filter(([zone])=>count(zone)).map(([zone,x,y])=>[zone,mirror?760-x:x,y])
 return <div className="clStage"><div className="clStageBar"><Segmented label="Widok pojazdu" value={view} onChange={setView} options={VIEWS}/>{tools}<div className="clLegend"><span className="confirmed">potwierdzone</span><span className="pending">do potwierdzenia</span></div></div>
  <svg viewBox={top?'8 14 624 372':'0 20 760 268'} role="group" aria-label={`Schemat uszkodzeń: ${VIEWS.find(([key])=>key===view)[1].toLowerCase()}`}><Defs id={id}/>
   {top?<><ellipse cx="320" cy="200" rx="312" ry="180" fill={`url(#${id}floor)`}/><text x="28" y="34">przód</text><text x="612" y="34" textAnchor="end">tył</text><text x="312" y="34" textAnchor="middle">prawa strona</text><text x="312" y="378" textAnchor="middle">lewa strona</text></>
    :<><ellipse className="ring" cx="380" cy="252" rx="368" ry="26"/><ellipse className="ring ticks" cx="380" cy="252" rx="360" ry="22"/><ellipse cx="380" cy="254" rx="350" ry="20" fill={`url(#${id}floor)`}/></>}
   <g transform={mirror?'translate(760 0) scale(-1 1)':undefined}>
    {!top&&<path className="under" d="M112 224Q112 152 168 152Q224 152 224 224ZM532 224Q532 152 588 152Q644 152 644 224Z"/>}
    {wheels.map(([zone,[x,y]])=><g key={zone} {...props(zone)}><title>{title(zone)}</title><Wheel x={x} y={y} r={top?23:43}/><circle cx={x} cy={y} r={top?23:43} className="tint"/></g>)}
    {shapes.filter(([zone])=>!zone.startsWith('SLUPEK')).map(([zone,d])=><g key={zone} {...props(zone)}><title>{title(zone)}</title><path d={d} fill={material(zone)==='trim'?'#4a4145':`url(#${id}${material(zone)})`}/><path d={d} className="tint"/></g>)}
    {!top&&<g className="clCarDetail">{GLASS.map(d=><path key={d} d={d} fill={`url(#${id}glass)`}/>)}<path className="shine" d="M270 122L322 80L340 77L296 122Z M430 122L450 74L466 76L452 122Z"/>{HANDLES.map(d=><path key={d} className="handle" d={d}/>)}<path className="crease" d="M126 170Q330 148 664 166"/></g>}
    {shapes.filter(([zone])=>zone.startsWith('SLUPEK')).map(([zone,d])=><g key={zone} {...props(zone)}><title>{title(zone)}</title><path d={d} fill={material(zone)==='trim'?'#4a4145':`url(#${id}${material(zone)})`}/><path d={d} className="tint"/></g>)}
   </g>
   {pins.map(([zone,x,y])=><g key={zone} className={`clPin ${zoneState(damages,zone)}`} aria-hidden="true"><circle cx={x} cy={y} r="11"/><text x={x} y={y+4} textAnchor="middle">{count(zone)}</text></g>)}
  </svg></div>
}
