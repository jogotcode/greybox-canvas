import { expect, test } from 'vitest'
import { liftDelta, liftReadout, moveDelta, movedPosition } from './move'

test('a snapped move puts the grabbed corner on the cell lines', () => {
  expect(moveDelta([30, 70], [40, 0], 100, false)).toEqual([70, 30])
})

test('a small snapped move does nothing', () => {
  const delta = moveDelta([0, 0], [40, -40], 100, false)
  expect(delta).toEqual([0, 0])
  expect(Object.is(delta[0], 0) && Object.is(delta[1], 0)).toBe(true)
})

test('a free move rounds to a tenth', () => {
  expect(moveDelta([30, 70], [12.34, -5.67], 100, true)).toEqual([12.3, -5.7])
})

test('a position follows the delta', () => {
  expect(movedPosition([100, 100], [70, 30], false)).toEqual([170, 130])
})

test('a free position is rounded to a tenth', () => {
  expect(movedPosition([100.04, 100], [12.3, 0], true)).toEqual([112.3, 100])
})

const lift = (lowestBottom: number, raw: number, free = false) =>
  liftDelta({ lowestBottom, gridHeight: 300, raw, gridSize: 100, free })

test('a lift snaps the lowest bottom to whole cells above its grid', () => {
  expect(lift(300, 130)).toBe(100)
})

test('a lift from an odd height lands on a cell line', () => {
  expect(lift(340, 30)).toBe(60)
})

test('a lift may go below the grid', () => {
  expect(lift(300, -260)).toBe(-300)
})

test('a free lift rounds to a tenth', () => {
  expect(lift(300, 12.34, true)).toBe(12.3)
})

test('a free lift from an odd height lands on a tenth', () => {
  expect(lift(300.04, 12.3, true)).toBeCloseTo(12.26, 10)
})

test('a lift of nothing is nothing', () => {
  expect(Object.is(lift(300, 0), 0)).toBe(true)
  expect(Object.is(lift(300, -20), 0)).toBe(true)
})

test('the readout says how far above, below or level', () => {
  expect(liftReadout(450, 300, 'Level 1')).toBe('150 cm above Level 1')
  expect(liftReadout(250, 300, 'Level 1')).toBe('50 cm below Level 1')
  expect(liftReadout(300, 300, 'Level 1')).toBe('level with Level 1')
  expect(liftReadout(12.5, 0, 'Ground')).toBe('12.5 cm above Ground')
})
