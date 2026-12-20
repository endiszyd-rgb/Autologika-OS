import test from 'node:test'
import assert from 'node:assert/strict'
import {parseDbTime,formatDbDateTime,dbTimeIso} from '../src/db-time.mjs'

const W='Europe/Warsaw'

test('SQLite CURRENT_TIMESTAMP is UTC regardless of process time zone', () => {
  assert.equal(parseDbTime('2026-12-14 19:30:00').getTime(), Date.UTC(2026, 11, 14, 19, 30, 0))
  assert.equal(parseDbTime('2026-07-01 08:05').getTime(), Date.UTC(2026, 6, 1, 8, 5))
  assert.equal(parseDbTime('2026-12-14 19:30:00.25').getTime(), Date.UTC(2026, 11, 14, 19, 30, 0, 250))
  assert.equal(parseDbTime(' 2026-12-14 19:30:00 ').getTime(), Date.UTC(2026, 11, 14, 19, 30, 0))
})

test('ISO with zone keeps its instant, local forms stay local', () => {
  assert.equal(parseDbTime('2026-12-14T19:30:00.000Z').getTime(), Date.UTC(2026, 11, 14, 19, 30))
  assert.equal(parseDbTime('2026-12-14T20:30:00+01:00').getTime(), Date.UTC(2026, 11, 14, 19, 30))
  assert.equal(parseDbTime('2026-12-14T09:15').getTime(), new Date(2026, 11, 14, 9, 15).getTime())
  assert.equal(parseDbTime('2026-12-14').getTime(), new Date(2026, 11, 14).getTime())
})

test('invalid and empty values', () => {
  for (const value of [null, undefined, '', 'jutro', '14.12.2026', '2026-13-45 99:99', '2026-02-30 10:00', '2026-12-14T25:00Z', NaN, new Date('x')]) assert.equal(parseDbTime(value), null, String(value))
  assert.equal(parseDbTime(0).getTime(), 0)
  const d = new Date(Date.UTC(2026, 0, 1))
  assert.notEqual(parseDbTime(d), d)
  assert.equal(parseDbTime(d).getTime(), d.getTime())
})

test('Warsaw display: winter +1 h, summer +2 h (BUG-01)', () => {
  const opts = {timeZone: W, relative: false}
  assert.equal(formatDbDateTime('2026-12-14 19:30:00', opts), '14.12.2026 20:30')
  assert.equal(formatDbDateTime('2026-07-01 08:05:00', opts), '01.07.2026 10:05')
  assert.equal(formatDbDateTime('2026-12-31 23:30:00', opts), '01.01.2027 00:30')
  assert.equal(formatDbDateTime('2026-12-14T19:30:00.000Z', opts), '14.12.2026 20:30')
})

test('relative labels dziś / wczoraj by calendar day in the target zone', () => {
  const now = new Date(Date.UTC(2026, 11, 14, 22, 0)) // 23:00 w Warszawie
  assert.equal(formatDbDateTime('2026-12-14 19:30:00', {timeZone: W, now}), 'dziś 20:30')
  assert.equal(formatDbDateTime('2026-12-13 23:10:00', {timeZone: W, now}), 'dziś 00:10')
  assert.equal(formatDbDateTime('2026-12-13 22:59:00', {timeZone: W, now}), 'wczoraj 23:59')
  assert.equal(formatDbDateTime('2026-12-12 23:30:00', {timeZone: W, now}), 'wczoraj 00:30')
  assert.equal(formatDbDateTime('2026-12-12 22:30:00', {timeZone: W, now}), '12.12.2026 23:30')
  // dzień po zmianie czasu na letni (29.03.2026 ma 23 h)
  const afterDst = new Date(Date.UTC(2026, 2, 29, 22, 30)) // 30.03 00:30 CEST
  assert.equal(formatDbDateTime('2026-03-29 10:00:00', {timeZone: W, now: afterDst}), 'wczoraj 12:00')
  // przełom miesiąca/roku
  const newYear = new Date(Date.UTC(2027, 0, 1, 10, 0))
  assert.equal(formatDbDateTime('2026-12-31 12:00:00', {timeZone: W, now: newYear}), 'wczoraj 13:00')
})

test('unknown text is shown unchanged, empty stays empty', () => {
  assert.equal(formatDbDateTime('wczoraj rano'), 'wczoraj rano')
  assert.equal(formatDbDateTime(null), '')
  assert.equal(formatDbDateTime(''), '')
  assert.equal(dbTimeIso('2026-12-14 19:30:00'), '2026-12-14T19:30:00.000Z')
  assert.equal(dbTimeIso('nic'), '')
})
