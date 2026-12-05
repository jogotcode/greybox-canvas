import { expect, test } from 'vitest'
import { heightOnAxis, hitLevelPlane, isClick, pressAction } from './rays'
import type { Ray } from './rays'

const unit = (x: number, y: number, z: number): [number, number, number] => {
  const length = Math.hypot(x, y, z)
  return [x / length, y / length, z / length]
}
/** A direction heading along +x and dipping below level by so many degrees. */
const dipping = (degrees: number): [number, number, number] => {
  const r = (degrees * Math.PI) / 180
  return [Math.cos(r), -Math.sin(r), 0]
}
const ray = (origin: [number, number, number], direction: [number, number, number]): Ray => ({
  origin,
  direction,
})
const near = (got: [number, number] | null, want: [number, number]) => {
  expect(got).not.toBeNull()
  expect(got![0]).toBeCloseTo(want[0], 6)
  expect(got![1]).toBeCloseTo(want[1], 6)
}

test('a ray straight down hits the plane below it', () => {
  near(hitLevelPlane(ray([10, 500, 20], [0, -1, 0]), 0), [10, 20])
  near(hitLevelPlane(ray([10, 500, 20], [0, -1, 0]), 300), [10, 20])
})

test('a slanted ray hits where it should', () => {
  near(hitLevelPlane(ray([0, 100, 0], unit(1, -1, 0)), 0), [100, 0])
  near(hitLevelPlane(ray([0, 100, 0], unit(0, -1, 2)), 0), [0, 200])
})

test('a ray pointing away from the plane hits nothing', () => {
  expect(hitLevelPlane(ray([0, 100, 0], unit(1, 1, 0)), 0)).toBeNull()
})

test('a ray from below hits a plane above it', () => {
  near(hitLevelPlane(ray([0, -100, 0], [0, 1, 0]), 0), [0, 0])
})

test('a nearly level ray hits nothing', () => {
  expect(hitLevelPlane(ray([0, 100, 0], dipping(2)), 0)).toBeNull()
  expect(hitLevelPlane(ray([0, 100, 0], dipping(5)), 0)).not.toBeNull()
})

test('a hit too far away is nothing', () => {
  expect(hitLevelPlane(ray([0, 20000, 0], dipping(5)), 0)).toBeNull()
})

test('the height on an upright line nearest a level ray', () => {
  expect(heightOnAxis(ray([-500, 250, 0], [1, 0, 0]), [0, 0])).toBeCloseTo(250, 6)
})

test('a slanted ray gives the height where it passes the line', () => {
  expect(heightOnAxis(ray([-100, 0, 0], unit(1, 1, 0)), [0, 0])).toBeCloseTo(100, 6)
})

test('a ray that misses the line gives the nearest height', () => {
  expect(heightOnAxis(ray([-100, 50, 30], [1, 0, 0]), [0, 0])).toBeCloseTo(50, 6)
})

test('the line may stand anywhere', () => {
  expect(heightOnAxis(ray([200, 0, -400], unit(0, 1, 1)), [200, -100])).toBeCloseTo(300, 6)
})

test('looking straight down the line gives nothing', () => {
  expect(heightOnAxis(ray([0, 900, 0], [0, -1, 0]), [0, 0])).toBeNull()
  expect(heightOnAxis(ray([5, 900, 0], dipping(88.5)), [0, 0])).toBeNull()
})

const press = (over: Partial<Parameters<typeof pressAction>[0]>) =>
  pressAction({ tool: 'select', onArrow: false, shapeId: null, selection: [], space: false, ...over })

test('a press on the arrow lifts', () => {
  expect(press({ onArrow: true, selection: ['a'] })).toBe('lift')
  expect(press({ onArrow: true, shapeId: 'c', selection: ['a'] })).toBe('lift')
})

test('a press on a selected shape moves', () => {
  expect(press({ shapeId: 'a', selection: ['a', 'b'] })).toBe('move')
})

test('a press on an unselected shape belongs to the camera', () => {
  expect(press({ shapeId: 'c', selection: ['a'] })).toBe('camera')
})

test('a press on empty space belongs to the camera', () => {
  expect(press({ selection: ['a'] })).toBe('camera')
})

test('with the Pen or Edit Points every press belongs to the camera', () => {
  expect(press({ tool: 'pen', onArrow: true, selection: ['a'] })).toBe('camera')
  expect(press({ tool: 'editPoints', shapeId: 'a', selection: ['a'] })).toBe('camera')
})

test('a click is within four pixels', () => {
  expect(isClick([10, 10], [13, 12])).toBe(true)
  expect(isClick([10, 10], [15, 10])).toBe(false)
  expect(isClick([10, 10], [10, 10])).toBe(true)
})

test('with Space held every press belongs to the camera', () => {
  expect(press({ space: true, onArrow: true, selection: ['a'] })).toBe('camera')
  expect(press({ space: true, shapeId: 'a', selection: ['a'] })).toBe('camera')
  expect(press({ space: true, tool: 'shape' })).toBe('camera')
})

test('with the Shape tool a press places, whatever is under the pointer', () => {
  expect(press({ tool: 'shape' })).toBe('place')
  expect(press({ tool: 'shape', shapeId: 'a', selection: ['a'] })).toBe('place')
})

test('the Pen and Edit Points still leave every press to the camera', () => {
  expect(press({ tool: 'pen', shapeId: 'a', selection: ['a'] })).toBe('camera')
  expect(press({ tool: 'editPoints' })).toBe('camera')
})
