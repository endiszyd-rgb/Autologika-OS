// Tekst dokumentu: najpierw warstwa tekstowa PDF, a dla skanów i zdjęć OCR.
const MIN_TEXT=80
// Podwójna spacja oznacza odstęp między kolumnami. Bez niej „953  701.81” wygląda jak kwota 953 701,81.
export function linesFromItems(items){
 const rows=[]
 for(const item of items){if(!item.str?.trim())continue;const x=item.transform[4],y=item.transform[5],row=rows.find(r=>Math.abs(r.y-y)<3);if(row)row.parts.push([x,item.str,item.width]);else rows.push({y,parts:[[x,item.str,item.width]]})}
 return rows.sort((a,b)=>b.y-a.y).map(row=>{let end=null;return row.parts.sort((a,b)=>a[0]-b[0]).map(([x,str,width])=>{const letter=str.trim().length?(width||0)/str.length:0,gap=end==null||x-end<=1?'':x-end>Math.max(4,letter*1.6)?'  ':' ';end=x+(width||0);return gap+str}).join('').replace(/\s{2,}/g,'  ').replace(/[^\S ]/g,' ').trim()}).join('\n')
}
async function openPdf(bytes){
 const [pdf,worker]=await Promise.all([import('pdfjs-dist/legacy/build/pdf.min.mjs'),import('pdfjs-dist/legacy/build/pdf.worker.min.mjs')])
 globalThis.pdfjsWorker=worker // bez osobnego pliku workera: działa też z file:// w Electronie
 return pdf.getDocument({data:bytes.slice(),isEvalSupported:false,disableFontFace:true}).promise
}
async function pageImage(page){
 const base=page.getViewport({scale:1}),viewport=page.getViewport({scale:Math.min(3,2400/Math.max(base.width,base.height))}),canvas=document.createElement('canvas')
 canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height)
 try{await page.render({canvas,canvasContext:canvas.getContext('2d'),viewport}).promise;const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));return new Uint8Array(await blob.arrayBuffer())}finally{canvas.width=canvas.height=0}
}
export async function documentText({bytes,mime,recognize,onProgress=()=>{},maxPages=30}){
 if(mime!=='application/pdf'){onProgress('Odczytuję zdjęcie…');const r=await recognize({bytes});return{text:r.text,method:'OCR',confidence:r.confidence,pages:1}}
 const doc=await openPdf(bytes)
 try{
  const pages=Math.min(doc.numPages,maxPages),out=[];let ocr=0,confidence=0
  for(let n=1;n<=pages;n++){
   onProgress(`Strona ${n} z ${pages}…`);const page=await doc.getPage(n),text=linesFromItems((await page.getTextContent()).items)
   if(text.length>=MIN_TEXT)out.push(text)
   else{onProgress(`Strona ${n} z ${pages}: odczyt skanu…`);const r=await recognize({bytes:await pageImage(page)});out.push(r.text);ocr++;confidence+=r.confidence}
   page.cleanup()
  }
  return{text:out.join('\n'),method:ocr?(ocr===pages?'OCR':'PDF i OCR'):'PDF',confidence:ocr?Math.round(confidence/ocr):100,pages,truncated:doc.numPages>pages}
 }finally{await doc.destroy?.()}
}
