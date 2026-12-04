import { expect, test } from 'vitest'
import { bounds, toWorld } from './geometry'
import { resizeFromCorner, resolveResize, resolveRotation } from './transform'
import type { Vec2 } from './types'

const rect: Vec2[] = [
  [-200, -100],
  [200, -100],
  [200, 100],
  [-200, 100],
]

// What Konva reports after the right-middle handle of a 400 x 200 shape at (0,0) is pulled out so
// the width becomes `rawWidth`: the left edge stays put, so the centre moves by half the growth.
const pulledRight = (rawWidth: number, rotation = 0) => {
  const growth = rawWidth - 400
  const rad = (rotation * Math.PI) / 180
  return {
    footprint: rect,
    rotation,
    nodePosition: [(growth / 2) * Math.cos(rad), (growth / 2) * Math.sin(rad)] as Vec2,
    scaleX: rawWidth / 400,
    scaleY: 1,
    anchor: 'middle-right',
    gridSize: 100,
  }
}

test('resize snaps the width to the grid and keeps the opposite edge where it was', () => {
  const r = resolveResize({ ...pulledRight(554), snapping: true })
  expect(bounds(r.footprint)).toMatchObject({ width: 600, height: 200 })
  expect(r.position).toEqual([100, 0])
  const world = toWorld({ ...r, rotation: 0 })
  expect(Math.min(...world.map((p) => p[0]))).toBe(-200)
})

test('resize only touches the axis the handle changed', () => {
  const thin: Vec2[] = [
    [-200, -10],
    [200, -10],
    [200, 10],
    [-200, 10],
  ]
  const r = resolveResize({ ...pulledRight(554), footprint: thin, snapping: true })
  expect(bounds(r.footprint)).toMatchObject({ width: 600, height: 20 })
})

test('resize of a rotated shape keeps its far end fixed in the world', () => {
  const r = resolveResize({ ...pulledRight(554, 90), snapping: true })
  expect(bounds(r.footprint)).toMatchObject({ width: 600, height: 200 })
  // At 90° the shape's length runs down the screen; its far end was at world y = -200.
  const world = toWorld({ ...r, rotation: 90 })
  expect(Math.min(...world.map((p) => p[1]))).toBeCloseTo(-200)
  expect(r.position[0]).toBeCloseTo(0)
  expect(r.position[1]).toBeCloseTo(100)
})

test('a left-handle resize keeps the right edge fixed', () => {
  const r = resolveResize({
    footprint: rect,
    rotation: 0,
    nodePosition: [-77, 0],
    scaleX: 554 / 400,
    scaleY: 1,
    anchor: 'middle-left',
    gridSize: 100,
    snapping: true,
  })
  expect(bounds(r.footprint).width).toBe(600)
  const world = toWorld({ ...r, rotation: 0 })
  expect(Math.max(...world.map((p) => p[0]))).toBe(200)
})

test('a snapped resize never goes below one grid cell', () => {
  const r = resolveResize({ ...pulledRight(12), snapping: true })
  expect(bounds(r.footprint).width).toBe(100)
})

test('with snapping off the size lands on a tenth of a centimeter and at least 1 cm', () => {
  const free = resolveResize({ ...pulledRight(554.3271), snapping: false })
  expect(bounds(free.footprint).width).toBe(554.3)
  const tiny = resolveResize({ ...pulledRight(0.2), snapping: false })
  expect(bounds(tiny.footprint).width).toBe(1)
})

test('a transform that did not scale returns the footprint untouched', () => {
  const r = resolveResize({ ...pulledRight(400), snapping: true })
  expect(r.footprint).toBe(rect)
  expect(r.scaled).toBe(false)
})

test('resolveRotation snaps to 15 degrees, or to a tenth of a degree when free', () => {
  expect(resolveRotation(52, true)).toBe(45)
  expect(resolveRotation(-30, true)).toBe(330)
  expect(resolveRotation(52.3449, false)).toBe(52.3)
  expect(resolveRotation(-0.04, false)).toBe(0)
  expect(resolveRotation(359.97, false)).toBe(0)
})

test('typing a new width keeps the left edge where it is, so a wall on the grid stays on the grid', () => {
  const r = resizeFromCorner({ position: [0, 0], rotation: 0, footprint: rect }, 500, 200)
  expect(bounds(r.footprint)).toMatchObject({ width: 500, height: 200 })
  expect(r.position).toEqual([50, 0])
  const world = toWorld({ ...r, rotation: 0 })
  expect(Math.min(...world.map((p) => p[0]))).toBe(-200)
  expect(Math.min(...world.map((p) => p[1]))).toBe(-100)
})

test('typing a new depth on a rotated shape keeps its own top-left corner fixed in the world', () => {
  const shape = { position: [1000, 500] as Vec2, rotation: 90, footprint: rect }
  const before = toWorld(shape)[0]
  const r = resizeFromCorner(shape, 400, 300)
  const after = toWorld({ ...r, rotation: 90 })[0]
  expect(after[0]).toBeCloseTo(before[0])
  expect(after[1]).toBeCloseTo(before[1])
  expect(bounds(r.footprint)).toMatchObject({ width: 400, height: 300 })
})
