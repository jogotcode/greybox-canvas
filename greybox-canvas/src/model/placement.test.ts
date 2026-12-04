import { expect, test } from 'vitest'
import { bounds } from './geometry'
import { isClickDrag, placementFromClick, placementFromDrag } from './placement'
import { presetById } from './presets'

const rect = presetById('rectangle')
const square = presetById('square')

test('drag box becomes a centred footprint of the dragged size', () => {
  const p = placementFromDrag([0, 0], [600, 400], rect, 100)
  expect(p.position).toEqual([300, 200])
  expect(p.footprint).toEqual([
    [-300, -200],
    [300, -200],
    [300, 200],
    [-300, 200],
  ])
})

test('dragging up and left works the same as down and right', () => {
  const p = placementFromDrag([600, 400], [0, 0], rect, 100)
  expect(p.position).toEqual([300, 200])
  expect(bounds(p.footprint)).toMatchObject({ width: 600, height: 400 })
})

test('each side is at least the minimum size, growing in the drag direction', () => {
  const p = placementFromDrag([0, 0], [500, 0], rect, 100)
  expect(bounds(p.footprint)).toMatchObject({ width: 500, height: 100 })
  expect(p.position).toEqual([250, 50])
  const up = placementFromDrag([0, 0], [-500, -10], rect, 100)
  expect(up.position).toEqual([-250, -50])
})

test('a locked-aspect preset uses the longer side for both', () => {
  const p = placementFromDrag([0, 0], [300, -200], square, 100)
  expect(bounds(p.footprint)).toMatchObject({ width: 300, height: 300 })
  expect(p.position).toEqual([150, -150])
})

test('a click fills the default 100 x 100 from the grid cell corner under the pointer', () => {
  const p = placementFromClick([130, 260], rect, 100)
  expect(p.position).toEqual([150, 250])
  expect(bounds(p.footprint)).toMatchObject({ width: 100, height: 100 })
  expect(placementFromClick([-30, -30], rect, 25).position).toEqual([0, 0])
})

test('isClickDrag is true only when the pointer moved less than one cell on both axes', () => {
  expect(isClickDrag([0, 0], [50, 99], 100)).toBe(true)
  expect(isClickDrag([0, 0], [100, 0], 100)).toBe(false)
  expect(isClickDrag([0, 0], [0, -100], 100)).toBe(false)
})
