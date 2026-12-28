// Gotowa wiadomość dla domyślnego programu pocztowego. AutoLogika niczego nie wysyła.
// Windows przyjmuje adres do 2081 znaków, a polska litera zajmuje w nim 6. Za długą treść oddajemy
// w całości do schowka zamiast ją ucinać.
const LIMIT=2000
const ADDRESS=/^[^\s@,;:<>()"'?&%#/\\]+@[^\s@,;:<>()"'?&%#/\\]+\.[^\s@,;:<>()"'?&%#/\\]+$/
function mailDraft({to='',subject='',body=''}={}){
 const address=String(to||'').trim();if(address&&!ADDRESS.test(address))throw new Error('Sprawdź adres e-mail odbiorcy.')
 const text=String(body||'').replace(/\r?\n/g,'\r\n'),base=`mailto:${address}?subject=${encodeURIComponent(String(subject||'').replace(/\s+/g,' ').trim().slice(0,200))}`,full=`${base}&body=${encodeURIComponent(text)}`
 return full.length<=LIMIT?{url:full,paste:false}:{url:base,paste:true}
}
module.exports={mailDraft,LIMIT}
