import { expect, test } from 'vitest'
import { GRID_SIZES, maybeSnapPoint, roundFree, snapAngle, snapPoint, snapValue } from './snap'

test('grid sizes match Unreal snap steps', () => {
  expect([...GRID_SIZES]).toEqual([10, 25, 50, 100])
})

test('snapValue rounds to nearest step', () => {
  expect(snapValue(149, 100)).toBe(100)
  expect(snapValue(150, 100)).toBe(200)
  expect(snapValue(-37, 25)).toBe(-25)
})

test('snapValue never returns negative zero', () => {
  expect(Object.is(snapValue(-3, 100), 0)).toBe(true)
})

test('snapPoint snaps both axes', () => {
  expect(snapPoint([149, 151], 100)).toEqual([100, 200])
})

test('snapAngle to 15° and wraps', () => {
  expect(snapAngle(22)).toBe(15)
  expect(snapAngle(23)).toBe(30)
  expect(snapAngle(-7)).toBe(0)
  expect(snapAngle(367)).toBe(0)
  expect(snapAngle(359)).toBe(0)
  expect(snapAngle(-90)).toBe(270)
})

test('maybeSnapPoint passes through when snapping is off', () => {
  expect(maybeSnapPoint([149, 151], 100, false)).toEqual([149, 151])
  expect(maybeSnapPoint([149, 151], 100, true)).toEqual([100, 200])
})

test('with snapping off, points still land on a tenth of a centimeter so labels stay truthful', () => {
  expect(maybeSnapPoint([149.26, 151.04], 100, false)).toEqual([149.3, 151])
  expect(roundFree(582.842712474619)).toBe(582.8)
  expect(Object.is(roundFree(-0.04), 0)).toBe(true)
})
