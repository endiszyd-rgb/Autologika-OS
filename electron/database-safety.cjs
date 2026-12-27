const fs=require('node:fs')
const path=require('node:path')
const {createHash}=require('node:crypto')

function assertDatabaseHealthy(database,{expectedSchemaVersion}={}){
 const quick=database.pragma('quick_check').map(row=>String(Object.values(row)[0]))
 if(quick.length!==1||quick[0]!=='ok')throw new Error('Baza nie przeszła kontroli SQLite quick_check. Zapis i aktualizacja zostały zatrzymane.')
 const foreignKeys=database.pragma('foreign_key_check')
 if(foreignKeys.length)throw new Error(`Baza ma niespójne powiązania (${foreignKeys.length}). Aktualizacja została zatrzymana bez automatycznego usuwania danych.`)
 const schemaVersion=Number(database.pragma('user_version',{simple:true}))
 if(expectedSchemaVersion!==undefined&&schemaVersion!==expectedSchemaVersion)throw new Error('Wersja schematu kopii lub migracji nie zgadza się z oczekiwaną.')
 return{quickCheck:'ok',foreignKeyErrors:0,schemaVersion}
}

function syncFile(file){const fd=fs.openSync(file,'r+');try{fs.fsyncSync(fd)}finally{fs.closeSync(fd)}}
function syncDirectory(dir){
 // Windows does not permit opening directories with fs.openSync in this mode.
 if(process.platform==='win32')return
 const fd=fs.openSync(dir,'r');try{fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
}
function sha256File(file){
 const hash=createHash('sha256'),buffer=Buffer.alloc(64*1024),fd=fs.openSync(file,'r')
 try{let size;while((size=fs.readSync(fd,buffer,0,buffer.length,null)))hash.update(buffer.subarray(0,size))}finally{fs.closeSync(fd)}
 return hash.digest('hex')
}

function finalizeBackup(partial,file,{Database,expectedSchemaVersion}){
 if(!fs.existsSync(partial)||!fs.statSync(partial).size)throw new Error('Kopia bazy jest pusta lub nie istnieje.')
 const copy=new Database(partial,{readonly:true,fileMustExist:true})
 let verification
 try{verification=assertDatabaseHealthy(copy,{expectedSchemaVersion})}finally{copy.close()}
 syncFile(partial)
 const result={...verification,bytes:fs.statSync(partial).size,sha256:sha256File(partial)}
 fs.renameSync(partial,file)
 try{syncDirectory(path.dirname(file))}catch(error){error.backupPath=file;throw error}
 return result
}

function writeBackupManifest(file,manifest){
 const manifestPath=file.replace(/\.db$/,'.json'),partial=manifestPath+'.partial'
 try{
  fs.writeFileSync(partial,JSON.stringify(manifest,null,2),'utf8')
  syncFile(partial);fs.renameSync(partial,manifestPath);syncDirectory(path.dirname(file))
  return manifestPath
 }catch(error){error.backupPath=file;throw error}
 finally{try{fs.unlinkSync(partial)}catch{}}
}

module.exports={assertDatabaseHealthy,finalizeBackup,writeBackupManifest,sha256File}
