const test=require('node:test'),assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const {SCHEMA_VERSION}=require('../electron/db.cjs')
const {CLAIM_TABLES,migrateSchemaV19,migrateSchemaV20}=require('../electron/claims-schema.cjs')
const shape=db=>Object.fromEntries(CLAIM_TABLES.map(t=>[t,db.prepare(`PRAGMA table_info(${t})`).all().map(c=>c.name).sort()]))
const base=()=>{const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE orders(id INTEGER PRIMARY KEY);CREATE TABLE vehicles(id INTEGER PRIMARY KEY);CREATE TABLE customers(id INTEGER PRIMARY KEY);CREATE TABLE payments(id INTEGER PRIMARY KEY)');return db}

test('baza v19 sprzed superseded_at dostaje kolumny, a dane, podpisy i kolejka zostają',()=>{
 const db=base(),fresh=base();migrateSchemaV19(db);migrateSchemaV19(fresh);migrateSchemaV20(fresh)
 // Stan z kandydata 1.1.27 (ffc88c7): numer schematu 19 bez tych kolumn.
 db.exec(`ALTER TABLE claim_documents DROP COLUMN superseded_at;ALTER TABLE insurance_claims DROP COLUMN body_type;
  INSERT INTO insurance_claims(id,claim_no) VALUES(1,'PL/1');INSERT INTO claim_documents(claim_id,type,title,body,status,signatures_json,content_hash) VALUES(1,'CESJA','Cesja','treść','SIGNED','[{"role":"Warsztat"}]','abc');
  UPDATE insurers SET name='Nazwa zmieniona przez warsztat' WHERE id=1;UPDATE insurers SET deleted_at='2026-12-20' WHERE id=2`)
 assert.throws(()=>db.exec("UPDATE claim_documents SET superseded_at='x'"),/no such column/)
 const rows=t=>db.prepare(`SELECT * FROM ${t} ORDER BY id`).all(),before={doc:rows('claim_documents')[0],insurers:rows('insurers'),queue:rows('sync_queue')}
 migrateSchemaV20(db);migrateSchemaV20(db)
 assert.deepEqual(shape(db),shape(fresh));assert.deepEqual({...rows('claim_documents')[0]},{...before.doc,superseded_at:null})
 assert.deepEqual(rows('insurers'),before.insurers,'nazwy i usunięcia użytkownika bez zmian');assert.deepEqual(rows('sync_queue'),before.queue,'aktualizacja nie wysyła niczego do chmury')
 db.exec("UPDATE claim_documents SET superseded_at='2026-12-25' WHERE id=1")
})

test('numer 19 zajęty przez inną gałąź nie blokuje tabel szkód',()=>{const db=base();migrateSchemaV20(db);assert.ok(Object.values(shape(db)).every(c=>c.length));assert.ok(SCHEMA_VERSION>=20)})
