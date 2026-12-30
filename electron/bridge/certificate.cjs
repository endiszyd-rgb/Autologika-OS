// Certyfikat tej instalacji dla połączenia z JARVIS-em. Node umie go sprawdzić, ale nie umie wystawić, stąd ten krótki zapis DER.
// Nikt go nie podpisuje: JARVIS przypina dokładnie ten certyfikat po odcisku przeniesionym w kodzie parowania.
const {generateKeyPairSync,sign,randomBytes,X509Certificate}=require('node:crypto')

const size=n=>n<128?[n]:n<256?[0x81,n]:[0x82,n>>8,n&255]
const der=(tag,...parts)=>{const body=Buffer.concat(parts);return Buffer.concat([Buffer.from([tag,...size(body.length)]),body])}
const seq=(...parts)=>der(0x30,...parts),bytes=hex=>Buffer.from(hex,'hex')
const ECDSA_SHA256=seq(der(0x06,bytes('2a8648ce3d040302'))),COMMON_NAME=der(0x06,bytes('550403'))

function createCertificate(name='AutoLogika Bridge'){
 const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
 const serial=randomBytes(16);serial[0]=serial[0]&0x7f|0x40
 const subject=seq(der(0x31,seq(COMMON_NAME,der(0x0c,Buffer.from(name)))))
 const validity=seq(der(0x17,Buffer.from('240101000000Z')),der(0x17,Buffer.from('491231235959Z')))
 const body=seq(der(0xa0,der(0x02,Buffer.from([2]))),der(0x02,serial),ECDSA_SHA256,subject,validity,subject,publicKey.export({type:'spki',format:'der'}))
 const cert=new X509Certificate(seq(body,ECDSA_SHA256,der(0x03,Buffer.from([0]),sign('sha256',body,privateKey))))
 return {cert:cert.toString(),key:privateKey.export({type:'pkcs8',format:'pem'})}
}
const fingerprint=pem=>new X509Certificate(pem).fingerprint256.replace(/:/g,'').toLowerCase()

module.exports={createCertificate,fingerprint}
