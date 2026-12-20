import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {collectSpeechResults,formatVoiceTranscript,joinVoiceText} from '../src/voice-entry.mjs'

test('keeps a line break typed before dictation instead of gluing the next sentence',()=>{
 assert.equal(joinVoiceText('Objawy:\n','szarpie na zimno'),'Objawy:\nszarpie na zimno')
 assert.equal(joinVoiceText('Objawy:\n  ','szarpie na zimno'),'Objawy:\nszarpie na zimno')
 assert.equal(joinVoiceText('P0300 ','wypadanie zapłonów'),'P0300 wypadanie zapłonów')
})

test('understands punctuation commands spoken at the start of a new dictation',()=>{
 assert.equal(formatVoiceTranscript('nowa linia kontrolka miga'),'\nkontrolka miga')
 assert.equal(joinVoiceText('Silnik szarpie','nowa linia kontrolka miga'),'Silnik szarpie\nkontrolka miga')
 assert.equal(joinVoiceText('Silnik szarpie','przecinek tylko na zimno'),'Silnik szarpie, tylko na zimno')
 assert.equal(joinVoiceText('Silnik szarpie','kropka'),'Silnik szarpie.')
})

test('does not start an empty field with punctuation or a blank line',()=>{
 assert.equal(joinVoiceText('','nowa linia stuki z przodu'),'Stuki z przodu')
 assert.equal(joinVoiceText('  ','przecinek łożysko'),'Łożysko')
})

test('supports colon and question mark commands for checklists and customer questions',()=>{
 assert.equal(formatVoiceTranscript('do sprawdzenia dwukropek klocki'),'do sprawdzenia: klocki')
 assert.equal(formatVoiceTranscript('czy wymieniać tarcze znak zapytania'),'czy wymieniać tarcze?')
 assert.equal(formatVoiceTranscript('kropkowany wzór'),'kropkowany wzór')
})

test('a trailing spoken line break survives so the next words start a new line',()=>{
 const results=[Object.assign([{transcript:'wymienić olej nowa linia'}],{isFinal:true}),Object.assign([{transcript:'filtr powietrza'}],{isFinal:false})]
 assert.equal(joinVoiceText('Zalecenia:',collectSpeechResults(results).transcript),'Zalecenia: wymienić olej\nfiltr powietrza')
 assert.equal(joinVoiceText('Zalecenia:',collectSpeechResults(results.slice(0,1)).transcript),'Zalecenia: wymienić olej\n')
})

test('typing during dictation ends the session and ignores late recognition results',async()=>{
 const source=await readFile(new URL('../src/voice-entry.jsx',import.meta.url),'utf8')
 assert.match(source,/onresult=event=>\{if\(recognition\.current!==instance\)return;/)
 assert.match(source,/onChange=\{onChange instanceof Function\?e=>typed\(e\.target\.value\)/)
 assert.match(source,/instance\.abort\(\)[^\n]*Dyktowanie zatrzymane/)
})
