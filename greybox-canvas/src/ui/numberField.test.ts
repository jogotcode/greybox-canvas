import { expect, test } from 'vitest'
import { parseNumber } from './numberField'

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
