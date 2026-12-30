// JSON z sieci: poprawne UTF-8, bez powtórzonych kluczy i bez połówek znaków. Zwykłe JSON.parse po cichu bierze ostatni
// z powtórzonych kluczy, więc dwie strony mogłyby zobaczyć inną treść tego samego żądania.
const MAX_DEPTH=16
function strictJson(buffer){
 const source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(buffer),value=JSON.parse(source),open=[]
 if(/\\u[dD][89a-fA-F]|[\ud800-\udfff]/.test(source))assertWellFormed(value)
 for(const [token] of source.matchAll(/"(?:[^"\\]|\\.)*"|[{}[\],:]/g)){
  const top=open[open.length-1]
  if(token==='{'||token==='['){open.push(token==='{'?{keys:new Set(),key:true}:{});if(open.length>MAX_DEPTH)throw new SyntaxError('depth')}
  else if(token==='}'||token===']')open.pop()
  else if(token===','){if(top?.keys)top.key=true}
  else if(token!==':'&&top?.key){const name=JSON.parse(token);if(top.keys.has(name))throw new SyntaxError('duplicate');top.keys.add(name);top.key=false}
 }
 return value
}
function assertWellFormed(value){
 if(typeof value==='string'){if(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(value))throw new SyntaxError('surrogate')}
 else if(value&&typeof value==='object')for(const [key,item] of Object.entries(value)){assertWellFormed(key);assertWellFormed(item)}
}
module.exports={strictJson}
