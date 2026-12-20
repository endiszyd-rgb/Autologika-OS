import React,{useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {usePwaOverlayViewport} from './platform/pwa-overlay.jsx'
import {bytesToBase64,cameraErrorMessage} from './aztec-camera-utils.mjs'
import {decodeAztec,aztecRegions} from './aztec-wasm.mjs'

export default function AztecCamera({onDetected,onClose}){
 const viewportStyle=usePwaOverlayViewport()
 const videoRef=useRef(null),streamRef=useRef(null),timerRef=useRef(null)
 const attemptRef=useRef(0),busyRef=useRef(false),doneRef=useRef(false),indexRef=useRef(0)
 const [status,setStatus]=useState('Uruchamiam tylny aparat…')
 const [error,setError]=useState(''),[starting,setStarting]=useState(true)
 const [torchAvailable,setTorchAvailable]=useState(false),[torch,setTorch]=useState(false)
 const stop=()=>{
  attemptRef.current++
  if(timerRef.current!==null){clearInterval(timerRef.current);timerRef.current=null}
  streamRef.current?.getTracks?.().forEach(track=>track.stop())
  streamRef.current=null
  if(videoRef.current){videoRef.current.pause?.();videoRef.current.srcObject=null}
  setTorch(false);setTorchAvailable(false)
 }
 const deliver=decoded=>{
  if(!decoded||doneRef.current)return
  doneRef.current=true
  stop()
  onDetected?.({raw:decoded.raw,base64:decoded.bytes.length?bytesToBase64(decoded.bytes):'',source:'IOS_CAMERA',format:'AZTEC'})
 }
 const decodeFrame=async(attempt,photo=false)=>{
  if(busyRef.current||doneRef.current||attempt!==attemptRef.current)return null
  const video=videoRef.current
  if(!video||video.readyState<2||!video.videoWidth||!video.videoHeight)return null
  busyRef.current=true
  try{
   const regions=aztecRegions(video.videoWidth,video.videoHeight,false)
   const area=regions[indexRef.current++%regions.length]
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true})
   if(!ctx)return null
   const [x,y,w,h]=area,scale=Math.min(1,1500/Math.max(w,h))
   canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale))
   ctx.drawImage(video,x,y,w,h,0,0,canvas.width,canvas.height)
   const decoded=await decodeAztec(ctx.getImageData(0,0,canvas.width,canvas.height))
   if(attempt===attemptRef.current)deliver(decoded)
   return decoded
  }catch(reason){
   if(attempt===attemptRef.current)setError('Błąd dekodera AZTEC: '+String(reason?.message||reason))
   return null
  }finally{busyRef.current=false}
 }
 const start=async()=>{
  stop();doneRef.current=false;setError('');setStarting(true);setStatus('Uruchamiam aparat i dekoder AZTEC…')
  const attempt=attemptRef.current
  try{
   if(!navigator.mediaDevices?.getUserMedia)throw new Error('Przeglądarka nie udostępnia aparatu.')
   let stream
   try{stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}})}
   catch(reason){
    if(reason?.name==='NotAllowedError'||reason?.name==='SecurityError')throw reason
    stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'environment'}})
   }
   if(attempt!==attemptRef.current){stream.getTracks().forEach(track=>track.stop());return}
   streamRef.current=stream
   const video=videoRef.current
   video.srcObject=stream
   await video.play()
   if(attempt!==attemptRef.current)return
   const track=stream.getVideoTracks()[0]
   setTorchAvailable(Boolean(track?.getCapabilities?.()?.torch))
   setStarting(false)
   setStatus('Szukam kodu AZTEC… Umieść cały kod w kadrze.')
   timerRef.current=setInterval(()=>{void decodeFrame(attempt)},480)
   void decodeFrame(attempt)
  }catch(reason){
   if(attempt!==attemptRef.current)return
   // A rejected video.play() can leave an acquired camera stream active.
   stop()
   setStarting(false);setError(cameraErrorMessage(reason))
   setStatus('Możesz również wykonać zdjęcie lub wybrać je z galerii.')
  }
 }
 const selectPhoto=async event=>{
  const file=event.target.files?.[0];event.target.value=''
  if(!file)return
  stop();doneRef.current=false
  const attempt=attemptRef.current
  setError('');setStarting(true);setStatus('Analizuję zdjęcie dekoderem ZXing-C++…')
  const url=URL.createObjectURL(file)
  try{
   const image=new Image()
   image.src=url
   await image.decode()
   if(attempt!==attemptRef.current)return
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true})
   if(!ctx)throw new Error('Nie można przygotować obrazu.')
   const regions=aztecRegions(image.naturalWidth,image.naturalHeight,true)
   for(const [x,y,w,h] of regions){
    if(attempt!==attemptRef.current)return
    const scale=Math.min(1,1800/Math.max(w,h))
    canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale))
    ctx.drawImage(image,x,y,w,h,0,0,canvas.width,canvas.height)
    const result=await decodeAztec(ctx.getImageData(0,0,canvas.width,canvas.height))
    if(result){if(attempt===attemptRef.current)deliver(result);return}
   }
   if(attempt===attemptRef.current)setError('Nie rozpoznano kodu AZTEC na zdjęciu (ZXing-C++). Spróbuj innego ujęcia.')
  }catch(reason){if(attempt===attemptRef.current)setError('Błąd odczytu zdjęcia: '+String(reason?.message||reason))}
  finally{
   URL.revokeObjectURL(url)
   if(attempt===attemptRef.current){setStarting(false);setStatus('Możesz wybrać inne zdjęcie lub ponownie uruchomić aparat.')}
  }
 }
 const toggleTorch=async()=>{
  const next=!torch
  try{await streamRef.current?.getVideoTracks?.()[0]?.applyConstraints?.({advanced:[{torch:next}]});setTorch(next)}
  catch{setTorchAvailable(false);setError('Safari nie pozwala włączyć lampy dla tego aparatu.')}
 }
 useEffect(()=>{void start();return()=>stop()},[])
 return createPortal(<div className="aztecCamera" style={viewportStyle} role="dialog" aria-modal="true" aria-label="Skanowanie kodu AZTEC">
  <div className="aztecCameraTop"><div><small>IOS · ZXING-C++ WASM</small><b>Skanuj AZTEC dowodu</b></div><button type="button" className="aztecClose" aria-label="Zamknij skaner" onClick={()=>{stop();onClose?.()}}>×</button></div>
  <div className="aztecViewport"><video ref={videoRef} autoPlay muted playsInline/><div className="aztecShade"/><div className="aztecFrame"><i/><i/><i/><i/><span/></div>{starting&&<div className="aztecLoading"><i/>Uruchamianie…</div>}</div>
  <div className="aztecCameraPanel"><p className={error?'error':''}>{error||status}</p><div className="aztecCameraActions">{torchAvailable&&<button type="button" className={torch?'active':''} onClick={toggleTorch}>{torch?'Wyłącz lampę':'Włącz lampę'}</button>}<label className="pwaNativeFile">Zrób zdjęcie kodu<input aria-label="Zrób zdjęcie kodu AZTEC" type="file" accept="image/*" capture="environment" onChange={selectPhoto}/></label><label className="pwaNativeFile">Wybierz z galerii<input aria-label="Wybierz kod AZTEC z galerii" type="file" accept="image/*" onChange={selectPhoto}/></label><button type="button" onClick={()=>{void start()}}>Uruchom ponownie</button></div><small>Dane dowodu są dekodowane lokalnie i nie są wysyłane do OCR.</small></div>
 </div>,document.body)
}
