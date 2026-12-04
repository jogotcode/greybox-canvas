import { expect, test } from 'vitest'
import { fieldCommit, parseNumber } from './numberField'

test('parses whole and decimal numbers, ignoring surrounding spaces', () => {
  expect(parseNumber('600')).toBe(600)
  expect(parseNumber('  62.5 ')).toBe(62.5)
  expect(parseNumber('-90')).toBe(-90)
})

test('rejects empty, non-numeric and non-finite text', () => {
  expect(parseNumber('')).toBeNull()
  expect(parseNumber('   ')).toBeNull()
  expect(parseNumber('abc')).toBeNull()
  expect(parseNumber('12abc')).toBeNull()
  expect(parseNumber('Infinity')).toBeNull()
  expect(parseNumber('NaN')).toBeNull()
})

test('clamps to the minimum when one is given', () => {
  expect(parseNumber('0', 1)).toBe(1)
  expect(parseNumber('-20', 1)).toBe(1)
  expect(parseNumber('20', 1)).toBe(20)
})

test('fieldCommit returns nothing when the text was not edited, even if the value has hidden decimals', () => {
  // The field shows 123.456 as "123.5"; leaving it untouched must not rewrite the value.
  expect(fieldCommit('123.5', 123.456)).toBeNull()
  expect(fieldCommit(' 600 ', 600)).toBeNull()
})

test('fieldCommit returns the new number when the text was edited', () => {
  expect(fieldCommit('650', 600)).toBe(650)
  expect(fieldCommit('0', 600, 1)).toBe(1)
})

test('fieldCommit returns nothing for text that is not a number', () => {
  expect(fieldCommit('abc', 600)).toBeNull()
  expect(fieldCommit('', 600)).toBeNull()
})
