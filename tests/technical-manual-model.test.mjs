import test from 'node:test'
import assert from 'node:assert/strict'
import {createLatestGuard,filterPages,matchesTokens,mergeRows,pluralModel,normalizeSearch,pageMatches,pluralKrok,pluralPunkt,readableError,searchTokens,serverQuery} from '../src/technical-manual-model.mjs'

test('normalizes Polish diacritics including ł', () => {
 assert.equal(normalizeSearch('  Głowica ŁOŻYSKO  '), 'glowica lozysko')
 assert.deepEqual(searchTokens(' Golf   AVQ '), ['golf', 'avq'])
 assert.deepEqual(searchTokens(''), [])
})

test('tokens match in any order across values, ignoring separators', () => {
 const t = searchTokens('avq golf')
 assert.equal(matchesTokens(t, 'Volkswagen', 'Golf', '1.9 TDI', 'AVQ/ATD'), true)
 assert.equal(matchesTokens(searchTokens('golf bkc'), 'Volkswagen', 'Golf', 'AVQ'), false)
 assert.equal(matchesTokens(searchTokens('1.9tdi'), 'Golf', '1.9 TDI'), true)
 assert.equal(matchesTokens(searchTokens('rozrzad'), 'Rozrząd – wymiana'), true)
 assert.equal(matchesTokens([], 'anything'), true)
 assert.equal(matchesTokens(['x'], '', null, undefined), false)
 assert.equal(matchesTokens(searchTokens('110'), 'Golf', 110, 'AVQ'), true)
})

test('pages match on documentation fields only', () => {
 const rows = [
  {id: 1, title: 'Głowica – momenty', section: 'Silnik', make: 'Volkswagen', model: 'Golf', engine_code: 'AVQ'},
  {id: 2, title: 'Hamulce przód', section: 'Podwozie', make: 'Audi', model: 'A3', work_tags: 'klocki tarcze'},
  {id: 3, title: 'Ogólne', file_path: 'C:/glowica.pdf'}
 ]
 assert.deepEqual(filterPages(rows, 'golf glowica').map(r => r.id), [1])
 assert.deepEqual(filterPages(rows, 'tarcze a3').map(r => r.id), [2])
 assert.deepEqual(filterPages(rows, '').map(r => r.id), [1, 2, 3])
 assert.equal(pageMatches(rows[2], searchTokens('glowica')), false)
})

test('server query is the longest word so the server result is a superset', () => {
 assert.equal(serverQuery('golf rozrząd'), 'rozrząd')
 assert.equal(serverQuery('  AVQ  '), 'AVQ')
 assert.equal(serverQuery(''), '')
 assert.equal(serverQuery(null), '')
})

test('readable IPC errors', () => {
 assert.equal(readableError(new Error("Error invoking remote method 'technicalManual:update': Error: SQLITE_BUSY")), 'SQLITE_BUSY')
 assert.equal(readableError('plain'), 'plain')
 assert.equal(readableError(null), 'Nieznany błąd.')
})

test('latest guard ignores superseded responses', () => {
 const guard = createLatestGuard()
 const a = guard.begin(), b = guard.begin()
 assert.equal(guard.isLatest(a), false)
 assert.equal(guard.isLatest(b), true)
})

test('Polish plural forms for points and steps', () => {
 assert.deepEqual([0, 1, 2, 4, 5, 12, 14, 22, 25, 112].map(pluralPunkt), ['punktów', 'punkt', 'punkty', 'punkty', 'punktów', 'punktów', 'punktów', 'punkty', 'punktów', 'punktów'])
 assert.deepEqual([1, 3, 13, 23].map(pluralKrok), ['krok', 'kroki', 'kroków', 'kroki'])
})

test('mergeRows keeps order and removes duplicates by id', () => {
 assert.deepEqual(mergeRows([{id: 1}, {id: 2}], [{id: 2}, {id: 3}]).map(r => r.id), [1, 2, 3])
 assert.deepEqual(mergeRows(null, [{id: 5}]).map(r => r.id), [5])
})

test('Polish plural form for models', () => {
 assert.deepEqual([1, 2, 5, 22, 27].map(pluralModel), ['model', 'modele', 'modeli', 'modele', 'modeli'])
})
