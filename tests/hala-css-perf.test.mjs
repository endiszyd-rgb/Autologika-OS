// PERF-01: Pulpit (Hala) stoi otwarty cały dzień. Animacje nieskończone utrzymywały ~17% CPU renderera
// i ~65% procesu GPU w bezczynności (perf-probe, Electron/Xvfb). Test pilnuje, żeby ozdobny ruch
// nie wrócił jako `infinite` i żeby puls kropki nie animował box-shadow (przemalowanie co klatkę).
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const css = fs.readFileSync(new URL('../src/hala/hala.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector.trim(), body }))
const animated = rules.filter(rule => /(^|;)\s*animation\s*:/.test(rule.body))
const keyframes = name => css.match(new RegExp(`@keyframes ${name}\\{((?:[^{}]*\\{[^{}]*\\})*)\\}`))?.[1] || ''

// Dozwolone pętle bez końca: pasek wiadomości (treść), szkielet ładowania (tylko w trakcie wczytywania),
// linia „teraz” w wykresie (sama przezroczystość, ~0% CPU w pomiarze).
const ENDLESS_ALLOWED = new Set(['hala-ticker', 'hala-shimmer', 'hala-glowline'])

test('Hala: ozdobne animacje mają skończoną liczbę powtórzeń', () => {
  const endless = animated.filter(rule => /\binfinite\b/.test(rule.body)).map(rule => rule.body.match(/animation\s*:\s*(hala-[\w-]+)/)?.[1] || rule.selector)
  assert.deepEqual(endless.filter(name => !ENDLESS_ALLOWED.has(name)), [])
  for (const name of ['hala-radar', 'hala-spark', 'hala-idle', 'hala-hoist', 'hala-scan', 'hala-pulse']) {
    assert.ok(animated.some(rule => rule.body.includes(name)), `brak animacji ${name}`)
  }
})

test('Hala: puls kropki to transform/opacity, nie box-shadow', () => {
  const pulse = keyframes('hala-pulse')
  assert.match(pulse, /transform:scale/)
  assert.doesNotMatch(pulse, /box-shadow/)
  const dot = rules.find(rule => rule.selector === '.halaDot')
  assert.ok(dot && !/animation/.test(dot.body), 'animacja pulsu ma być na .halaDot::after')
  assert.ok(rules.some(rule => rule.selector === '.halaDot::after' && /opacity:0/.test(rule.body) && /hala-pulse/.test(rule.body)), 'po zakończeniu pulsu krążek znika')
})

test('Hala: animacje SVG aut i paska wiadomości z ograniczoną liczbą klatek', () => {
  for (const name of ['hala-idle', 'hala-hoist', 'hala-ticker']) {
    assert.ok(animated.some(rule => new RegExp(`${name}\\s+[\\d.]+s\\s+steps\\(\\d+\\)`).test(rule.body)), `${name} bez steps()`)
  }
})

test('Hala: elementy kończące animację wracają do wyglądu z końca klatek', () => {
  const sparkle = rules.find(rule => rule.selector === '.halaSparkle')
  assert.match(sparkle.body, /opacity:0/, 'iskra po ostatnim powtórzeniu ma zniknąć (jak w klatce 100%)')
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{[^}]*\.halaPage \*::after\{animation:none!important/)
})
