import { expect, test } from 'vitest'
import { readoutFlips } from './readout'

test('a readout near the right edge goes to the left of its point', () => {
  expect(readoutFlips(100, 400)).toBe(false)
  expect(readoutFlips(210, 400)).toBe(false)
  expect(readoutFlips(211, 400)).toBe(true)
  expect(readoutFlips(390, 400)).toBe(true)
})
