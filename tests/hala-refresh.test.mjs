import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createRefreshGate,localDayKey,needsClosed,STALE_LOAD_MS} from '../src/hala/hala-refresh.mjs'

const fakeClock=(start=1_000_000)=>{let time=start;const clock=()=>time;clock.advance=ms=>{time+=ms};return clock}

test('background cycle is skipped while a load is still running, so a slow load is not discarded',()=>{
 const clock=fakeClock(),gate=createRefreshGate({clock})
 const first=gate.begin(true)
 assert.ok(first)
 clock.advance(15_000)
 assert.equal(gate.begin(false),0,'cykl po 15 s nie unieważnia wczytania trwającego 20 s')
 clock.advance(5_000)
 assert.ok(gate.isCurrent(first),'wynik wolnego wczytania nadal trafia na ekran')
 gate.finish(first)
 assert.equal(gate.busy(),false)
 const next=gate.begin(false)
 assert.ok(next>first,'po zakończeniu kolejny cykl startuje normalnie')
})

test('manual refresh and post-save refresh always supersede a running load',()=>{
 const clock=fakeClock(),gate=createRefreshGate({clock})
 const background=gate.begin(false)
 const manual=gate.begin(true)
 assert.ok(manual>background)
 assert.equal(gate.isCurrent(background),false,'stara odpowiedź (np. ustawienia sprzed zapisu) jest odrzucana')
 gate.finish(background)
 assert.equal(gate.busy(),true,'zakończenie starego wczytania nie zwalnia nowego')
 assert.equal(gate.begin(false),0)
 gate.finish(manual)
 assert.equal(gate.busy(),false)
})

test('a hung request does not block refreshing forever',()=>{
 const clock=fakeClock(),gate=createRefreshGate({clock})
 const hung=gate.begin(false)
 clock.advance(STALE_LOAD_MS-1)
 assert.equal(gate.begin(false),0)
 clock.advance(1)
 const retry=gate.begin(false)
 assert.ok(retry>hung,'po limicie wieku nowy cykl startuje')
 assert.equal(gate.isCurrent(hung),false,'spóźniona odpowiedź zawieszonego żądania jest odrzucana')
})

test('cancel discards running results and does not block the next start',()=>{
 const clock=fakeClock(),gate=createRefreshGate({clock})
 const running=gate.begin(false)
 gate.cancel()
 assert.equal(gate.isCurrent(running),false,'wynik po odmontowaniu nie zmienia stanu')
 assert.equal(gate.busy(),false)
 assert.ok(gate.begin(false)>running)
 assert.equal(gate.isCurrent(0),false,'pominięty cykl (0) nigdy nie jest aktualny')
})

test('closed-today list is refreshed on manual, first load, every 20th cycle and after midnight',()=>{
 const today='2026-12-19'
 assert.equal(needsClosed({manual:true,cycle:7,closedDay:today,today}),true)
 assert.equal(needsClosed({cycle:7,closedDay:null,today}),true,'pierwsze wczytanie')
 assert.equal(needsClosed({cycle:7,closedDay:today,today}),false)
 assert.equal(needsClosed({cycle:20,closedDay:today,today}),true)
 assert.equal(needsClosed({cycle:7,closedDay:'2026-12-18',today}),true,'po północy wczorajsze wydania nie zostają jako „dziś”')
})

test('localDayKey uses the local calendar day',()=>{
 assert.equal(localDayKey(new Date(2026,0,5,23,59)),'2026-01-05')
 assert.equal(localDayKey(new Date(2026,11,31,0,0)),'2026-12-31')
 assert.equal(localDayKey('zepsute'),'')
})

test('useHala routes every load through the refresh gate',()=>{
 const file=fs.readFileSync(new URL('../src/hala/use-hala.js',import.meta.url),'utf8')
 const source=file.slice(file.indexOf('export function useHala'),file.indexOf('export function useNewsFeed'))
 for(const part of ['createRefreshGate()','gate.current.begin(force)','gate.current.isCurrent(id)','gate.current.finish(id)','gate.current.cancel()','load(false,true)','needsClosed('])assert.ok(source.includes(part),part)
 assert.ok(!source.includes('sequence.current++')&&!source.includes('++sequence.current'),'useHala nie unieważnia już wczytań licznikiem bez bramki')
})
