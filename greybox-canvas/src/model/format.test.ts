import { expect, test } from 'vitest'
import { dimensionText, formatCm } from './format'

test('formatCm keeps whole numbers and rounds others to one decimal', () => {
  expect(formatCm(600)).toBe('600')
  expect(formatCm(62.54)).toBe('62.5')
  expect(formatCm(199.99999999999997)).toBe('200')
  expect(formatCm(-0.04)).toBe('0')
})

test('dimensionText reports width x depth of the footprint', () => {
  expect(
    dimensionText([
      [-300, -100],
      [300, -100],
      [300, 100],
      [-300, 100],
    ]),
  ).toBe('600 x 200')
})
