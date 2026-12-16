'use strict'

// Terminy wpisywane w <input type="datetime-local"> (np. reply_due_at kontaktu,
// expected_at części) to czas lokalny warsztatu zapisany BEZ strefy:
// '2026-12-15T20:00'. SQLite datetime('now') zwraca czas UTC, więc proste
// datetime(kolumna)<=datetime('now') uznawało termin za miniony dopiero
// 1 h (zima) / 2 h (lato) po czasie. Wartości ze strefą ('…Z', '…+01:00')
// SQLite sam przelicza na UTC – te porównujemy z UTC.

const COLUMN=/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/
const OPERATORS=new Set(['<','<='])

function hasZoneSql(column){
  return `(${column} GLOB '*[Zz]' OR ${column} GLOB '*[+-][0-9][0-9]:[0-9][0-9]')`
}

// Fragment SQL: czy termin w kolumnie już minął (op '<=' – w chwili terminu, '<' – po nim).
// Puste lub nieczytelne wartości dają NULL (warunek niespełniony), jak wcześniej.
function localDueReachedSql(column,op='<='){
  if(!COLUMN.test(String(column)))throw new Error('Nieprawidłowa nazwa kolumny')
  if(!OPERATORS.has(op))throw new Error('Nieprawidłowy operator')
  return `(CASE WHEN ${hasZoneSql(column)} THEN datetime(${column})${op}datetime('now') ELSE datetime(${column})${op}datetime('now','localtime') END)`
}

module.exports={localDueReachedSql}
