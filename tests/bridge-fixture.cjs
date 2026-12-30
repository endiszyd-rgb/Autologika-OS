// Wspólne dla testów Bridge: pełny schemat z getDb() na node:sqlite i sprawdzanie odpowiedzi z kontraktem.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),Module=require('node:module')
// BRIDGE_NATIVE=1 (npm run test:bridge:native): prawdziwy better-sqlite3 w Electronie zamiast node:sqlite.
const native=process.env.BRIDGE_NATIVE==='1',{DatabaseSync}=native?{}:require('node:sqlite')
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'autologika-bridge-'))
class SQLite{
 constructor(file){this.db=new DatabaseSync(file);this.depth=0}
 get inTransaction(){return this.db.isTransaction}
 prepare(sql){return this.db.prepare(sql)}
 exec(sql){this.db.exec(sql);return this}
 pragma(sql,{simple=false}={}){const rows=this.db.prepare('PRAGMA '+sql).all();return simple?Object.values(rows[0]||{})[0]:rows}
 transaction(fn){
  const run=mode=>(...args)=>{const name='s'+this.depth,nested=this.db.isTransaction;this.db.exec(nested?`SAVEPOINT ${name}`:`BEGIN ${mode}`);this.depth++;try{const value=fn(...args);this.depth--;this.db.exec(nested?`RELEASE ${name}`:'COMMIT');return value}catch(error){this.depth--;this.db.exec(nested?`ROLLBACK TO ${name};RELEASE ${name}`:'ROLLBACK');throw error}}
  return Object.assign(run(''),{immediate:run('IMMEDIATE')})
 }
 close(){this.db.close()}
}
const stub=(id,exports)=>{const m=new Module(id);m.filename=id;m.loaded=true;m.exports=exports;require.cache[id]=m}
stub(require.resolve('electron'),{app:{getPath:()=>profile,getVersion:()=>'0.0.0'}})
if(!native)stub(require.resolve('better-sqlite3'),SQLite)

const spec=JSON.parse(fs.readFileSync(path.join(__dirname,'..','docs','jarvis-bridge','contract-v1.openapi.json'),'utf8'))
// Sprawdza tylko słowa kluczowe użyte w kontrakcie; nieznane słowo przerywa test, zamiast przejść po cichu.
function violations(schema,value,at='$'){
 if(schema.$ref)return violations(spec.components.schemas[schema.$ref.split('/').pop()],value,at)
 const out=[],bad=what=>out.push(`${at}: ${what}`)
 for(const [word,rule] of Object.entries(schema)){
  if(word==='type'){const ok={object:value&&typeof value==='object'&&!Array.isArray(value),array:Array.isArray(value),string:typeof value==='string',boolean:typeof value==='boolean',integer:Number.isInteger(value)}[rule];if(!ok){bad(rule);return out}}
  else if(word==='const'){if(value!==rule)bad('const')}
  else if(word==='enum'){if(!rule.includes(value))bad('enum')}
  else if(word==='required'){for(const name of rule)if(!Object.hasOwn(value,name))bad('brak '+name)}
  else if(word==='properties'){for(const [name,item] of Object.entries(rule))if(Object.hasOwn(value,name))out.push(...violations(item,value[name],`${at}.${name}`))}
  else if(word==='additionalProperties'){assert.equal(rule,false);for(const name of Object.keys(value))if(!Object.hasOwn(schema.properties,name))bad('nadmiarowe '+name)}
  else if(word==='items')value.forEach((item,i)=>out.push(...violations(rule,item,`${at}[${i}]`)))
  else if(word==='minItems'||word==='maxItems'){if(word==='minItems'?value.length<rule:value.length>rule)bad(word)}
  else if(word==='uniqueItems'){if(new Set(value).size!==value.length)bad(word)}
  else if(word==='minLength'||word==='maxLength'){const size=Array.from(value).length;if(word==='minLength'?size<rule:size>rule)bad(word)}
  else if(word==='minimum'||word==='maximum'){if(word==='minimum'?value<rule:value>rule)bad(word)}
  else if(word==='pattern'){if(!new RegExp(rule,'u').test(value))bad(word)}
  else if(word==='format'){if(rule==='uuid'&&!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value))bad(rule)}
  else if(word==='oneOf'||word==='anyOf'){const fits=rule.filter(item=>!violations(item,value,at).length).length;if(word==='oneOf'?fits!==1:!fits)bad(word)}
  else if(word==='allOf')for(const item of rule){if(!item.if)out.push(...violations(item,value,at));else if(!violations(item.if,value,at).length)out.push(...violations(item.then,value,at))}
  else if(!['description','title'].includes(word))assert.fail('Nieobsługiwane słowo schematu: '+word)
 }
 return out
}
module.exports={profile,violations,spec}
