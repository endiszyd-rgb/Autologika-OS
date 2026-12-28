// GPT-102: odczyty Bridge v1 przez prawdziwe HTTP, na pełnym schemacie z getDb() i danych syntetycznych.
// SQLite z node:sqlite zastępuje better-sqlite3; natywny Electron sprawdza się osobno.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),os=require('node:os'),path=require('node:path'),Module=require('node:module')
const {DatabaseSync}=require('node:sqlite')
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'autologika-bridge-'))
class SQLite{
 constructor(file){this.db=new DatabaseSync(file);this.depth=0}
 prepare(sql){return this.db.prepare(sql)}
 exec(sql){this.db.exec(sql);return this}
 pragma(sql,{simple=false}={}){const rows=this.db.prepare('PRAGMA '+sql).all();return simple?Object.values(rows[0]||{})[0]:rows}
 transaction(fn){
  const run=mode=>(...args)=>{const name='s'+this.depth;this.db.exec(this.depth?`SAVEPOINT ${name}`:`BEGIN ${mode}`);this.depth++;try{const value=fn(...args);this.depth--;this.db.exec(this.depth?`RELEASE ${name}`:'COMMIT');return value}catch(error){this.depth--;this.db.exec(this.depth?`ROLLBACK TO ${name};RELEASE ${name}`:'ROLLBACK');throw error}}
  return Object.assign(run(''),{immediate:run('IMMEDIATE')})
 }
 close(){this.db.close()}
}
const stub=(id,exports)=>{const m=new Module(id);m.filename=id;m.loaded=true;m.exports=exports;require.cache[id]=m}
stub(require.resolve('electron'),{app:{getPath:()=>profile,getVersion:()=>'0.0.0'}})
stub(require.resolve('better-sqlite3'),SQLite)
const {getDb}=require('../electron/db.cjs'),{createBridge,keyVerifier}=require('../electron/bridge/server.cjs'),{strictJson}=require('../electron/bridge/strict-json.cjs'),{instant}=require('../electron/bridge/reads.cjs')
const {createCustomer,createVehicle}=require('../electron/record-editing.cjs'),{createAppointment,createResource,updateResource,createUnavailability}=require('../electron/appointments.cjs')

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
  else if(!['description','title'].includes(word))assert.fail('Nieobsługiwane słowo schematu: '+word)
 }
 return out
}

const KEY='k'.repeat(43),NARROW='n'.repeat(43),REVOKED='r'.repeat(43),ALL=['customers:read','vehicles:read','calendar:read','intake:commit','operations:read']
let db,server,port,state,devices,clock,errors,limits={}
const ids={}
test.before(async()=>{
 db=getDb()
 for(const [name,phone,company] of [['Jan Testowy','600 100 200',''],['Jan Testowy','+48 600-100-201',''],['Łukasz Próbny','601000001, 601000002','Żółw Serwis']])ids[phone]=Number(createCustomer(db,{name,phone,company}).id)
 ids.car=Number(createVehicle(db,{customer_id:ids['600 100 200'],make:'Demo',model:'Jeden',plate:'WA 12345',vin:'W'.repeat(11)+'123456'}).id)
 ids.orphan=Number(createVehicle(db,{customer_id:null,make:'Demo',plate:'XX 999'}).id)
 ids.bay=createResource(db,{resource_type:'BAY',name:'Bridge A',calendar:{weekdays:[1,2,3,4,5],start:'08:00',end:'17:00'}}).id
 ids.lift=createResource(db,{resource_type:'LIFT',name:'Podnośnik A',calendar:{weekdays:[1,2,3,4,5],start:'08:00',end:'17:00'}}).id
 createAppointment(db,{title:'Zajęte',bay:'Bridge A',start_at:'2027-01-05T10:00:00+01:00',end_at:'2027-01-05T11:00:00+01:00'})
 createUnavailability(db,{resource_id:ids.lift,start_at:'2027-01-05T12:00:00+01:00',end_at:'2027-01-05T13:00:00+01:00',reason:'Przegląd'})
 server=http.createServer((req,res)=>server.bridge(req,res).then(done=>{if(!done){res.writeHead(418);res.end()}}))
 await new Promise(ready=>server.listen(0,'127.0.0.1',ready));port=server.address().port
})
test.after(async()=>{await new Promise(done=>{server.close(done);server.closeAllConnections()});db.close();fs.rmSync(profile,{recursive:true,force:true})})
test.beforeEach(()=>{
 clock=Date.parse('2027-01-04T09:00:00Z');errors=[]
 state={enabled:true,recovery:false,provider_id:'provider_demo',workshop_id:'workshop_demo',generation:'gen_demo',default_diagnostic_minutes:60}
 devices=[{principal_id:'jarvis',key_sha256:keyVerifier(KEY),scopes:ALL,revoked:false},{principal_id:'waski',key_sha256:keyVerifier(NARROW),scopes:['calendar:read'],revoked:false},{principal_id:'stary',key_sha256:keyVerifier(REVOKED),scopes:ALL,revoked:true}]
 server.bridge=createBridge({getDb:()=>db,getState:()=>state,getDevices:()=>devices,onError:item=>errors.push(item),now:()=>clock,...limits})
})

async function call(method,route,body,{key=KEY,headers={},raw}={}){
 const payload=raw??(body===undefined?undefined:JSON.stringify(body))
 const response=await new Promise((resolve,reject)=>{
  const req=http.request({port,host:'127.0.0.1',method,path:'/bridge/v1'+route,agent:false,headers:{...(key?{authorization:'Bearer '+key}:{}),'x-bridge-generation':'gen_demo',...(payload===undefined?{}:{'content-type':'application/json','content-length':Buffer.byteLength(payload)}),...headers}},res=>{const parts=[];res.on('data',x=>parts.push(x)).on('end',()=>resolve({status:res.statusCode,headers:res.headers,data:JSON.parse(Buffer.concat(parts))}))})
  req.on('error',reject);req.end(payload)
 })
 const operation=spec.paths[route]?.[method.toLowerCase()],schema=operation?.responses[response.status]?.content['application/json'].schema
 if(operation)assert.ok(schema,`${route} nie przewiduje ${response.status}`)
 assert.deepEqual(violations(schema||{$ref:'#/components/schemas/Error'},response.data),[])
 assert.equal(response.headers['cache-control'],'no-store')
 return response
}
const ok=async(...args)=>{const r=await call(...args);assert.equal(r.status,200,JSON.stringify(r.data));return r.data}
const refused=async(status,code,...args)=>{const r=await call(...args);assert.deepEqual([r.status,r.data.code],[status,code]);return r}
const customers=(field,query)=>ok('POST','/customers/search',{field,query})
const vehicles=(field,query)=>ok('POST','/vehicles/search',{field,query})
const slot=(from,to,extra={})=>({start_at:`2027-01-05T${from}:00+01:00`,end_at:`2027-01-05T${to}:00+01:00`,bay_ref:ids.bayRef,...extra})
const snapshot=()=>JSON.stringify(db.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(({name,sql})=>[name,sql,db.prepare(`SELECT * FROM "${name}"`).all()]))
async function resources(){const list=(await ok('GET','/calendar/resources')).resources;ids.bayRef=list.find(r=>r.label==='Bridge A').ref;ids.liftRef=list.find(r=>r.label==='Podnośnik A').ref;return list}

test('atrapa schematu wykrywa odpowiedź niezgodną z kontraktem',()=>{
 const schema={$ref:'#/components/schemas/CustomerSearchResult'}
 assert.deepEqual(violations(schema,{matches:[{ref:'customer_1',version:1,name:'A'}],truncated:false}),[])
 for(const wrong of [{matches:[]},{matches:[{ref:'a b',version:1,name:'A'}],truncated:false},{matches:[{ref:'a',version:0,name:''}],truncated:false},{matches:[],truncated:false,x:1}])assert.notEqual(violations(schema,wrong).length,0)
})
test('capabilities: tylko odczyt i tylko uprawnienia tego urządzenia',async()=>{
 const data=await ok('GET','/capabilities',undefined,{headers:{'x-bridge-generation':'stara'}})
 assert.equal(data.mode,'READ_ONLY');assert.deepEqual(data.capabilities,['customers:read','vehicles:read','calendar:read'])
 assert.deepEqual((await ok('GET','/capabilities',undefined,{key:NARROW})).capabilities,['calendar:read'])
})
test('klient po telefonie i nazwie; kilku pasujących wraca jako lista, bez wyboru',async()=>{
 const one=await customers('phone','+48 600100200');assert.equal(one.matches.length,1);assert.equal(one.matches[0].name,'Jan Testowy');assert.equal(one.matches[0].phone_hint,'***200')
 assert.equal((await customers('phone','601000002')).matches[0].name,'Łukasz Próbny (Żółw Serwis)')
 const two=await customers('name','testowy  JAN');assert.equal(two.matches.length,2);assert.equal(two.truncated,false);assert.equal(new Set(two.matches.map(m=>m.ref)).size,2)
 assert.equal((await customers('name','lukasz zolw')).matches.length,1);assert.equal((await customers('name','nikt taki')).matches.length,0)
 assert.ok(!JSON.stringify(two).includes('600'),'pełny numer nie wychodzi')
 await refused(400,'INVALID_INPUT','POST','/customers/search',{field:'phone',query:'12345'})
 await refused(400,'INVALID_INPUT','POST','/customers/search',{field:'name',query:'  a '})
})
test('więcej niż 20 klientów: ucięta lista jest oznaczona, a dokładna nazwa jest pierwsza',async()=>{
 db.exec('SAVEPOINT tlum')
 try{for(let i=0;i<24;i++)createCustomer(db,{name:'Tłum '+i});createCustomer(db,{name:'Tłum'});const data=await customers('name','tłum');assert.equal(data.matches.length,20);assert.equal(data.truncated,true);assert.equal(data.matches[0].name,'Tłum')}
 finally{db.exec('ROLLBACK TO tlum;RELEASE tlum')}
})
test('auto po rejestracji, VIN i kliencie; wersja i właściciel z bazy',async()=>{
 const [car]=(await vehicles('plate','wa-123 45')).matches;assert.equal(car.plate,'WA 12345');assert.equal(car.vin_hint,'123456');assert.equal(car.make,'Demo')
 assert.deepEqual((await vehicles('vin','123456')).matches,[car]);assert.deepEqual((await vehicles('customer_ref',car.customer_ref)).matches,[car])
 assert.equal(car.version,Number(db.prepare('SELECT version FROM vehicles WHERE id=?').get(ids.car).version))
 assert.equal(car.customer_ref,'customer_'+db.prepare('SELECT cloud_id FROM customers WHERE id=?').get(ids['600 100 200']).cloud_id)
 assert.equal((await vehicles('plate','WA 1234')).matches.length,0,'część numeru to nie to samo auto')
 for(const body of [{field:'plate',query:'W'},{field:'vin',query:'12345'},{field:'customer_ref',query:String(ids.car)},{field:'customer_ref',query:car.ref}])await refused(400,'INVALID_INPUT','POST','/vehicles/search',body)
})
test('auto bez właściciela jest zgłaszane, a nie pomijane',async()=>{await refused(409,'IDENTITY_CONFLICT','POST','/vehicles/search',{field:'plate',query:'XX999'})})
test('stanowiska: tylko czynne; termin: wolny, zajęty, niedostępny i poza kalendarzem',async()=>{
 const spare=createResource(db,{resource_type:'BAY',name:'Zlikwidowane'}).id;db.prepare('UPDATE work_resources SET active=0 WHERE id=?').run(spare)
 assert.ok(!(await resources()).some(r=>r.label==='Zlikwidowane'))
 const check=(...args)=>ok('POST','/calendar/check',slot(...args))
 assert.deepEqual(await check('08:00','10:00'),{available:true,conflicts:[]})
 assert.deepEqual((await check('10:30','11:30')).conflicts,[{code:'OCCUPIED',resource_ref:ids.bayRef}])
 assert.deepEqual((await check('12:30','13:30',{resource_refs:[ids.liftRef,ids.bayRef]})).conflicts,[{code:'UNAVAILABLE',resource_ref:ids.liftRef}])
 assert.deepEqual((await check('16:30','17:30')).conflicts,[{code:'OUTSIDE_CALENDAR',resource_ref:ids.bayRef}])
 updateResource(db,ids.bay,{capacity:2});assert.equal((await check('10:30','11:30')).available,true);updateResource(db,ids.bay,{capacity:1})
 assert.equal((await ok('POST','/calendar/check',{...slot('08:00','10:00'),start_at:'2027-01-05T07:00:00Z'})).available,true)
})
test('termin: zły odnośnik, kolejność i przesunięcie czasu są odrzucane',async()=>{
 await resources()
 const wrong=[slot('10:00','10:00'),slot('11:00','10:00'),slot('08:00','09:00',{bay_ref:'bay_nieznane00'}),slot('08:00','09:00',{bay_ref:ids.liftRef}),slot('08:00','09:00',{resource_refs:['lift_nieznane0']}),slot('08:00','09:00',{resource_refs:[ids.liftRef,ids.liftRef]}),
  {...slot('08:00','09:00'),start_at:'2027-01-05T08:00:00+02:00'},{...slot('08:00','09:00'),start_at:'2027-01-05T08:00:00'},{...slot('08:00','09:00'),start_at:'2027-02-30T08:00:00+01:00',end_at:'2027-03-05T09:00:00+01:00'}]
 for(const body of wrong)await refused(400,'INVALID_INPUT','POST','/calendar/check',body)
 assert.equal(instant('2027-07-05T08:00:00+02:00'),'2027-07-05T06:00:00.000Z')
 assert.throws(()=>instant('2027-03-28T02:30:00+01:00'),/przesunięcie/) // tej godziny nie ma, zegar przeskakuje na 03:00
 assert.notEqual(instant('2027-10-31T02:30:00+02:00'),instant('2027-10-31T02:30:00+01:00')) // ta jest dwa razy
})
test('brak, zły i odwołany klucz oraz brak uprawnienia',async()=>{
 for(const key of [null,'krotki','x'.repeat(43),REVOKED])await refused(401,'UNAUTHENTICATED','GET','/capabilities',undefined,{key})
 for(const [route,body] of [['/customers/search',{field:'name',query:'jan'}],['/vehicles/search',{field:'plate',query:'WA12345'}]])await refused(403,'FORBIDDEN','POST',route,body,{key:NARROW})
 await refused(403,'FORBIDDEN','GET','/capabilities',undefined,{headers:{origin:'https://zla.test'}})
 devices[0].scopes=undefined;await refused(403,'FORBIDDEN','GET','/calendar/resources')
})
test('zgadywanie klucza i nadmiar zapytań są ograniczane, po minucie wolno znowu',async()=>{
 for(let i=0;i<10;i++)await refused(401,'UNAUTHENTICATED','GET','/capabilities',undefined,{key:'z'.repeat(43)})
 const blocked=await refused(429,'RATE_LIMITED','GET','/capabilities');assert.equal(blocked.headers['retry-after'],'60')
 clock+=60001;await ok('GET','/capabilities')
 limits={requestsPerMinute:2};server.bridge=createBridge({getDb:()=>db,getState:()=>state,getDevices:()=>devices,now:()=>clock,...limits});limits={}
 await ok('GET','/capabilities');await ok('GET','/capabilities');await refused(429,'RATE_LIMITED','GET','/capabilities');await ok('GET','/capabilities',undefined,{key:NARROW})
})
test('wyłączony, niegotowy, odtwarzany i zmieniony stan zamyka dostęp',async()=>{
 await refused(409,'GENERATION_CHANGED','GET','/calendar/resources',undefined,{headers:{'x-bridge-generation':'gen_stara'}})
 for(const [change,code] of [[{enabled:undefined},'BRIDGE_DISABLED'],[{recovery:true},'RECOVERY_REQUIRED'],[{recovery:undefined},'RECOVERY_REQUIRED'],[{generation:''},'UNAVAILABLE'],[{default_diagnostic_minutes:0},'UNAVAILABLE']]){const saved=state;state={...state,...change};await refused(503,code,'GET','/capabilities');await refused(503,code,'GET','/calendar/resources');state=saved}
})
test('zmiana bazy, odwołanie klucza i odebranie uprawnienia w trakcie odbierania treści',async()=>{
 const during=async change=>{
  const body=JSON.stringify({field:'name',query:'jan'})
  return new Promise((resolve,reject)=>{const req=http.request({port,host:'127.0.0.1',method:'POST',path:'/bridge/v1/customers/search',agent:false,headers:{authorization:'Bearer '+KEY,'x-bridge-generation':'gen_demo','content-type':'application/json','content-length':body.length}},res=>{let text='';res.on('data',x=>text+=x).on('end',()=>resolve(JSON.parse(text).code))});req.on('error',reject);req.write(body.slice(0,5));setTimeout(()=>{change();req.end(body.slice(5))},50)})
 }
 assert.equal(await during(()=>{state={...state,generation:'gen_nowa'}}),'GENERATION_CHANGED');state={...state,generation:'gen_demo'}
 const [device]=devices
 for(const change of [()=>{device.revoked=true},()=>{devices=[{...device,revoked:true}]},()=>{devices=[]},()=>{devices=[{...device,principal_id:'inny'}]}]){devices=[device];device.revoked=false;assert.equal(await during(change),'UNAUTHENTICATED')}
 device.revoked=false
 for(const change of [()=>{device.scopes=['calendar:read']},()=>{devices=[{...device,scopes:[]}]}]){devices=[device];device.scopes=ALL;assert.equal(await during(change),'FORBIDDEN')}
})
test('treść żądania: nieznane pola, powtórzony klucz, zły JSON, typ i rozmiar',async()=>{
 const post=(raw,headers)=>refused(400,'INVALID_INPUT','POST','/customers/search',undefined,{raw,headers})
 for(const raw of ['','[]','null','{"field":"name"}','{"field":"name","query":"jan","limit":999}','{"field":"name","query":"jan","query":"inny"}','{"field":"name","qu\\u0065ry":"jan","query":"inny"}','{"field":"name","query":["jan"]}','{"field":"sql","query":"jan"}','{"__proto__":{"field":"name"},"field":"name","query":"jan"}','{"field":"name","query":"\\ud800jan"}',Buffer.from([0x7b,0xff,0x7d]),JSON.stringify({field:'name',query:'a'.repeat(161)}),JSON.stringify({field:'name',query:'jan',x:'a'.repeat(20000)})])await post(raw)
 await post('{"field":"name","query":"jan"}',{'content-type':'text/plain'})
 assert.deepEqual(strictJson(Buffer.from('{"a":[{"b":"x,{\\"b\\":1"},{"b":2}],"b":"😀 \\ud83d\\ude00"}')),{a:[{b:'x,{"b":1'},{b:2}],b:'😀 😀'})
 assert.throws(()=>strictJson(Buffer.from('['.repeat(17)+']'.repeat(17))))
})
test('operacje zapisu, inne metody i parametry w adresie nie istnieją',async()=>{
 for(const [method,route] of [['POST','/intake/preview'],['POST','/intake/commit'],['GET','/operations/33333333-3333-4333-8333-333333333333'],['GET','/customers/search'],['GET','/calendar/resources?limit=1'],['DELETE','/calendar/resources'],['GET','/constructor']]){
  const r=await new Promise((resolve,reject)=>http.request({port,host:'127.0.0.1',method,path:'/bridge/v1'+route,agent:false,headers:{authorization:'Bearer '+KEY,'x-bridge-generation':'gen_demo'}},res=>{let text='';res.on('data',x=>text+=x).on('end',()=>resolve([res.statusCode,JSON.parse(text).code]))}).on('error',reject).end());assert.deepEqual(r,[404,'NOT_FOUND'],route)
 }
 const other=await new Promise(resolve=>http.get({port,host:'127.0.0.1',path:'/api/orders',agent:false},res=>{res.resume();resolve(res.statusCode)}));assert.equal(other,418,'cudze trasy zostają nietknięte')
})
test('odczyty nie zmieniają bazy, a próba zapisu w odczycie jest odrzucana przez SQLite',async()=>{
 await resources();const before=snapshot()
 await customers('name','jan');await customers('phone','600100200');await vehicles('plate','WA12345');await resources();await ok('POST','/calendar/check',slot('08:00','09:00'));await call('POST','/calendar/check',slot('08:00','09:00',{bay_ref:'bay_nieznane00'}))
 assert.equal(snapshot(),before)
 server.bridge=createBridge({getDb:()=>({exec:sql=>db.exec(sql),prepare:sql=>{db.exec("INSERT INTO customers(name) VALUES('zapis')");return db.prepare(sql)}}),getState:()=>state,getDevices:()=>devices,onError:item=>errors.push(item),now:()=>clock})
 await refused(503,'UNAVAILABLE','GET','/calendar/resources');assert.equal(snapshot(),before)
 db.exec('SAVEPOINT zapis');createCustomer(db,{name:'Po odczycie zapis znowu działa'});db.exec('ROLLBACK TO zapis;RELEASE zapis')
})
test('błąd bazy nie ujawnia treści zapytania ani danych',async()=>{
 server.bridge=createBridge({getDb:()=>({exec(){},prepare(){throw Object.assign(new Error('sekret Jan 600100200'),{code:'SQLITE_X'})}}),getState:()=>state,getDevices:()=>devices,onError:item=>errors.push(item),now:()=>clock})
 const r=await refused(503,'UNAVAILABLE','POST','/customers/search',{field:'name',query:'jan'});assert.equal(r.data.retryable,true)
 assert.ok(!JSON.stringify([r.data,errors]).includes('sekret'));assert.deepEqual(errors,[{request_id:r.data.request_id,name:'Error',code:'SQLITE_X'}])
})
test('spoza tego komputera tylko z szyfrowaniem',async()=>{
 const ask=async socket=>{let status,body;await server.bridge({method:'GET',url:'/bridge/v1/capabilities',headers:{authorization:'Bearer '+KEY},socket,complete:true},{writeHead:code=>{status=code},end:data=>{body=JSON.parse(data)}});return [status,body.code]}
 assert.deepEqual(await ask({remoteAddress:'192.168.1.20'}),[403,'FORBIDDEN']);assert.deepEqual(await ask({remoteAddress:'192.168.1.20',encrypted:true}),[200,undefined]);assert.deepEqual(await ask({remoteAddress:'::ffff:127.0.0.1'}),[200,undefined])
})
test('działająca aplikacja nie podłącza Bridge',()=>{for(const file of ['main.cjs','preload.cjs'])assert.ok(!/bridge\/|createBridge/.test(fs.readFileSync(path.join(__dirname,'..','electron',file),'utf8')))})
