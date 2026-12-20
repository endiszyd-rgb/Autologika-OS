import test from 'node:test'
import assert from 'node:assert/strict'
import {saveThenReload,cleanApiError,fillTemplate,formatContactTime,hasPhone,parseContactTime,pendingRepliesLabel,replyPreset,replyState,sortContacts,validateContactDraft} from '../src/communication-model.mjs'

test('SQLite created_at is UTC, datetime-local reply term is local, ISO with zone kept', () => {
  assert.equal(parseContactTime('2026-12-15 17:05:00').toISOString(), '2026-12-15T17:05:00.000Z')
  assert.equal(parseContactTime('2026-12-15 17:05').toISOString(), '2026-12-15T17:05:00.000Z')
  const local = parseContactTime('2026-12-15T18:30')
  assert.deepEqual([local.getFullYear(), local.getMonth(), local.getDate(), local.getHours(), local.getMinutes()], [2026, 11, 15, 18, 30])
  assert.equal(parseContactTime('2026-12-15T17:05:00.000Z').toISOString(), '2026-12-15T17:05:00.000Z')
  assert.equal(parseContactTime('2026-12-15T18:05:00+01:00').toISOString(), '2026-12-15T17:05:00.000Z')
  for (const bad of ['', null, undefined, 'jutro', '2026-02-30 10:00:00', '2026-13-01T10:00']) assert.equal(parseContactTime(bad), null)
})

test('contact time label uses calendar days in local time', () => {
  const now = new Date(2026, 11, 15, 12, 0)
  const utc = value => { const d = new Date(value); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}:00` }
  assert.equal(formatContactTime(utc(new Date(2026, 11, 15, 9, 7)), now), 'dziś 09:07')
  assert.equal(formatContactTime(utc(new Date(2026, 11, 14, 23, 50)), now), 'wczoraj 23:50')
  assert.equal(formatContactTime('2026-12-16T09:00', now), 'jutro 09:00')
  assert.equal(formatContactTime('2026-11-02T08:05', now), '02.11.2026 08:05')
  assert.equal(formatContactTime('zły', now), '')
})

test('phone check matches backend filter (no phone = buttons disabled)', () => {
  assert.equal(hasPhone('600 100 200'), true)
  assert.equal(hasPhone('+48 600-100-200'), true)
  for (const bad of ['', null, undefined, 'brak', '12']) assert.equal(hasPhone(bad), false)
})

test('validation: message required, invalid or past reply term, trimmed payload', () => {
  const now = new Date(2026, 11, 15, 12, 0)
  const empty = validateContactDraft({ message: '   ', channel: 'SMS' }, { now })
  assert.equal(empty.ok, false)
  assert.match(empty.errors[0], /treść/)
  const past = validateContactDraft({ message: ' Wycena wysłana ', channel: 'SMS', needs_reply: true, reply_due_at: '2026-12-15T09:00', contact_name: ' Jan ' }, { now })
  assert.equal(past.ok, true)
  assert.match(past.warnings[0], /już minął/)
  assert.deepEqual(past.data, { direction: 'OUT', channel: 'SMS', message: 'Wycena wysłana', contact_name: 'Jan', needs_reply: true, reply_due_at: '2026-12-15T09:00' })
  const future = validateContactDraft({ message: 'x', channel: 'TELEFON', direction: 'IN', needs_reply: true, reply_due_at: '2026-12-16T09:00' }, { now })
  assert.deepEqual([future.ok, future.warnings.length, future.data.direction], [true, 0, 'IN'])
  assert.equal(validateContactDraft({ message: 'x', channel: 'SMS', needs_reply: true, reply_due_at: '2026-02-31T10:00' }, { now }).ok, false)
  assert.equal(validateContactDraft({ message: 'x', channel: 'FAX' }, { now }).ok, false)
  const noReply = validateContactDraft({ message: 'x', channel: 'SMS', needs_reply: false, reply_due_at: '2020-01-01T10:00' }, { now })
  assert.deepEqual([noReply.warnings.length, noReply.data.reply_due_at], [0, ''])
})

test('reply state: pending, overdue, closed', () => {
  const now = new Date(2026, 11, 15, 12, 0)
  assert.deepEqual(replyState({ needs_reply: 0 }, now), { pending: false, overdue: false, label: '' })
  assert.equal(replyState({ needs_reply: 1, resolved: 1 }, now).label, 'zamknięte')
  assert.deepEqual(replyState({ needs_reply: 1, resolved: 0 }, now), { pending: true, overdue: false, label: 'oczekujemy odpowiedzi' })
  assert.deepEqual(replyState({ needs_reply: 1, resolved: 0, reply_due_at: '2026-12-15T09:00' }, now), { pending: true, overdue: true, label: 'termin minął dziś 09:00' })
  assert.equal(replyState({ needs_reply: true, resolved: false, reply_due_at: '2026-12-16T09:00' }, now).label, 'odpowiedź do jutro 09:00')
})

test('template placeholders, sorting, plural and IPC error text', () => {
  const order = { make: 'Skoda', model: 'Octavia', plate: 'PO 3WN90', total: 1234, customer: 'Jan Kowalski' }
  assert.equal(fillTemplate('Dzień dobry {imie}, {auto} {rej} gotowe – {kwota}. {imie}', order, value => `${value} zł`), 'Dzień dobry Jan, Skoda Octavia PO 3WN90 gotowe – 1234 zł. Jan')
  assert.equal(fillTemplate('{imie}|{auto}|{rej}', {}), '||')
  assert.deepEqual(sortContacts([{ id: 1, created_at: '2026-12-15 08:00:00' }, { id: 3, created_at: '2026-12-15T10:00:00Z' }, { id: 2, created_at: '2026-12-15 08:00:00' }]).map(x => x.id), [3, 2, 1])
  assert.deepEqual([1, 2, 4, 5, 12, 22, 25].map(pendingRepliesLabel), ['1 kontakt czeka na odpowiedź', '2 kontakty czekają na odpowiedź', '4 kontakty czekają na odpowiedź', '5 kontaktów czeka na odpowiedź', '12 kontaktów czeka na odpowiedź', '22 kontakty czekają na odpowiedź', '25 kontaktów czeka na odpowiedź'])
  assert.equal(cleanApiError(new Error("Error invoking remote method 'communications:add': Error: SQLITE_BUSY")), 'SQLITE_BUSY')
  assert.match(replyPreset('tomorrow', new Date(2026, 11, 31, 22, 0)), /^2027-01-01T09:00$/)
  assert.match(replyPreset('2h', new Date(2026, 11, 15, 12, 30)), /^2026-12-15T14:30$/)
})

test('out-of-range clock values are rejected, not normalized (RV-22)', () => {
  for (const bad of ['2026-12-15T10:60', '2026-12-15T24:00', '2026-12-15T10:00:60', '2026-12-15 10:60:00', '2026-12-15 24:00:00', '2026-12-15 10:59:60', '2026-12-15T10:60:00Z', '2026-12-15T25:00:00+01:00']) assert.equal(parseContactTime(bad), null, bad)
  assert.equal(parseContactTime('2026-12-15 23:59:59').toISOString(), '2026-12-15T23:59:59.000Z')
  assert.equal(parseContactTime('2026-12-15T00:00').getHours(), 0)
  const now = new Date(2026, 11, 15, 12, 0)
  assert.equal(validateContactDraft({ message: 'x', channel: 'SMS', needs_reply: true, reply_due_at: '2026-12-15T10:60' }, { now }).ok, false)
})

test('save succeeded but reload failed is reported as saved (RV-22)', async () => {
  const calls = []
  const outcome = await saveThenReload(async () => { calls.push('add'); return { id: 7 } }, async () => { calls.push('reload'); throw new Error("Error invoking remote method 'communications:list': Error: SQLITE_BUSY") })
  assert.deepEqual(calls, ['add', 'reload'])
  assert.deepEqual(outcome, { saved: true, result: { id: 7 }, refreshError: 'SQLITE_BUSY' })
  assert.deepEqual(await saveThenReload(async () => 1, async () => {}), { saved: true, result: 1, refreshError: null })
  let reloaded = false
  await assert.rejects(saveThenReload(async () => { throw new Error('zamknięte zlecenie') }, async () => { reloaded = true }), /zamknięte zlecenie/)
  assert.equal(reloaded, false)
})

test('ISO zone does not normalize impossible calendar dates', () => {
  for (const bad of ['2026-02-29T10:00:00Z', '2026-04-31T10:00:00+02:00', '2026-02-30T10:00:00Z']) assert.equal(parseContactTime(bad), null, bad)
  assert.equal(parseContactTime('2028-02-29T10:00:00+01:00').toISOString(), '2028-02-29T09:00:00.000Z')
})

test('nonexistent local DST time is rejected instead of silently shifted (RV-22)', () => {
  const previous = process.env.TZ
  try {
    process.env.TZ = 'Europe/Warsaw'
    assert.equal(parseContactTime('2026-03-29T02:30'), null)
    assert.equal(parseContactTime('2026-03-29T03:30').toISOString(), '2026-03-29T01:30:00.000Z')
    assert.equal(validateContactDraft({message:'x', channel:'SMS', needs_reply:true, reply_due_at:'2026-03-29T02:30'}).ok, false)
  } finally {
    if (previous === undefined) delete process.env.TZ
    else process.env.TZ = previous
  }
})

test('stored reply deadline in DST gap stays visible and can become overdue (QA-10)', () => {
  const previous = process.env.TZ
  try {
    process.env.TZ = 'Europe/Warsaw'
    const row = {needs_reply:true, resolved:false, reply_due_at:'2026-03-29T02:30'}
    const before = replyState(row, new Date('2026-03-29T00:00:00Z'))
    assert.equal(before.overdue, false)
    assert.match(before.label, /^odpowiedź do .*03:30$/)
    assert.equal(replyState(row, new Date('2026-03-29T02:00:00Z')).overdue, true)
    assert.equal(formatContactTime('2026-03-29T02:30', new Date('2026-03-29T00:00:00Z')), 'dziś 03:30')
    assert.equal(parseContactTime('2026-03-29T02:30', {strictLocal:false}).toISOString(), '2026-03-29T01:30:00.000Z')
    assert.equal(parseContactTime('2026-02-30T10:00', {strictLocal:false}), null)
    assert.equal(parseContactTime('2026-03-29T02:30'), null)
  } finally {
    if (previous === undefined) delete process.env.TZ
    else process.env.TZ = previous
  }
})
