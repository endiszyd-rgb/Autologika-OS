// QA-13: audyt układu (scripts/ui-layout-audit.cjs) nie może zależeć od treści żywego kanału RSS na Pulpicie,
// ale reguły kwot nadal muszą łapać kwoty formatowane przez aplikację.
const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const {measure,moneyIssues,EXTERNAL_TEXT_SELECTOR}=require('../scripts/layout-measure.cjs')

test('kwoty aplikacji: brak odstępu tysięcy i cyfry proporcjonalne są wykrywane',()=>{
 assert.deepEqual(moneyIssues('Do zapłaty 12500,00 zł','tabular-nums'),['badMoney'])
 assert.deepEqual(moneyIssues('Do zapłaty 12 500,00 zł','normal'),['proportional'])
 assert.deepEqual(moneyIssues('Do zapłaty 12\u00a0500,00\u00a0zł','tabular-nums'),[])
 assert.deepEqual(moneyIssues('380,00 zł','tabular-nums'),[])
 assert.deepEqual(moneyIssues('Brak kwoty','normal'),[])
})

test('skrypt pomiaru jest poprawnym kodem do wykonania w oknie i zna selektor tekstu obcego',()=>{
 const source=measure('.pageBody')
 assert.doesNotThrow(()=>new vm.Script(source))
 assert.ok(source.includes(JSON.stringify(EXTERNAL_TEXT_SELECTOR)))
 assert.match(EXTERNAL_TEXT_SELECTOR,/\.halaNewsItem/)
})

let playwright=null
try{playwright=require('playwright')}catch{}

test('wiadomość RSS z kwotą „5000 zł” nie zgłasza badMoney, kwota aplikacji nadal tak',{skip:!playwright&&'brak Playwright (test DOM uruchamiany lokalnie)'},async t=>{
 let browser
 try{browser=await playwright.chromium.launch()}catch(error){return t.skip(`Chromium niedostępny: ${error.message}`)}
 try{
  const page=await browser.newPage()
  await page.setContent(`<main class="pageBody" style="font-size:14px">
   <div class="halaNews"><a class="halaNewsItem" href="#"><span class="halaNewsText"><b>Nowe kary</b><small>Radca prawny kwestionuje mandat 5000 zł i 1500,50 zł opłaty</small></span></a></div>
   <div data-external-text><p>Cena rynkowa 2300 zł</p></div>
   <p class="appTotal" style="font-variant-numeric:tabular-nums">Do zapłaty 12500,00 zł</p>
   <p class="appOk" style="font-variant-numeric:tabular-nums">Razem 12\u00a0500,00\u00a0zł</p>
  </main>`)
  const result=await page.evaluate(measure('.pageBody'))
  assert.equal(result.badMoney.length,1,JSON.stringify(result.badMoney))
  assert.match(result.badMoney[0],/^p\.appTotal/)
  assert.deepEqual(result.proportional,[])
 }finally{await browser.close()}
})
