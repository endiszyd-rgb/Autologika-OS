import {readBarcodes,prepareZXingModule} from 'zxing-wasm/reader'

// Load the binary from the same origin as the PWA. No document image leaves the phone.
let initialized=false
function ensureModule(){
 if(initialized)return
 const url=new URL('aztec/zxing_reader.wasm',document.baseURI).href
 prepareZXingModule({overrides:{locateFile:path=>path.endsWith('.wasm')?url:path}})
 initialized=true
}

export function asAztecResult(results){
 const barcode=results?.find(item=>item?.isValid!==false&&item?.valid!==false&&
  (item?.format==='Aztec'||item?.format==='AztecCode'))
 if(!barcode)return null
 const bytes=barcode.bytes instanceof Uint8Array?barcode.bytes:Uint8Array.from(barcode.bytes||[])
 if(!bytes.length&&!barcode.text)return null
 return {raw:String(barcode.text||''),bytes}
}

export async function decodeAztec(imageData){
 ensureModule()
 const results=await readBarcodes(imageData,{
  formats:['Aztec'],tryHarder:true,tryRotate:true,tryInvert:true,
  tryDownscale:false,maxNumberOfSymbols:1,textMode:'Plain'
 })
 return asAztecResult(results)
}

export function aztecRegions(width,height,photo=false){
 const regions=[[0,0,width,height]]
 const side=Math.min(width,height)
 const fractions=photo?[.95,.8,.65]:[.95,.72]
 const centers=photo?[[.5,.5],[.5,.72],[.5,.85],[.35,.72],[.65,.72]]:[[.5,.5],[.5,.65],[.5,.35]]
 for(const fraction of fractions){
  const size=Math.round(side*fraction)
  for(const [cx,cy] of centers){
   const x=Math.max(0,Math.min(width-size,Math.round(cx*width-size/2)))
   const y=Math.max(0,Math.min(height-size,Math.round(cy*height-size/2)))
   if(!regions.some(r=>r[0]===x&&r[1]===y&&r[2]===size))regions.push([x,y,size,size])
  }
 }
 return regions
}
