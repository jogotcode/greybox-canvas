import { expect, test } from 'vitest'
import { bounds, rotatePoint, toWorld } from './geometry'
import { presetById } from './presets'
import { faceAngle, faceEdge, placementOffFace } from './sides'
import type { Shape, Vec2 } from './types'

const block = (over: Partial<Shape> = {}): Shape => ({
  id: 'b', role: 'block', position: [0, 0], rotation: 0, height: 100, elevation: 0, color: '#8fa3bf',
  footprint: [[-100, -100], [100, -100], [100, 100], [-100, 100]], ...over,
})
const rect = presetById('rectangle')
const fixed = { start: false, end: false }

test('faceEdge finds the east side of a square block', () => {
  const e = faceEdge(block(), [100, 30], [1, 0])!
  expect(e.out).toEqual([1, 0])
  expect(e.along[0]).toBeCloseTo(0)
  expect(e.along[1]).toBeCloseTo(1)
  expect(e.origin).toEqual([100, -100])
  expect(e.length).toBeCloseTo(200)
  expect(faceAngle(e)).toBeCloseTo(90)
})

test('faceEdge finds the inner side of a room wall, facing into the room', () => {
  const room = block({ role: 'room', room: { wallThickness: 20 }, footprint: [[-200, -200], [200, -200], [200, 200], [-200, 200]] })
  const e = faceEdge(room, [180, 0], [-1, 0])!
  expect(e.out).toEqual([-1, 0])
  expect(e.origin[0]).toBeCloseTo(180)
})

test('drawing off the east side: flush, as long and as deep as dragged, no turn', () => {
  const e = faceEdge(block(), [100, 30], [1, 0])!
  const p = placementOffFace(e, [100, 30], [420, 260], rect, 100, fixed, true)
  expect(p.rotation).toBe(0)
  expect(p.length).toBe(200)
  expect(p.depth).toBe(300)
  expect(bounds(toWorld(p))).toMatchObject({ min: [100, 0], max: [400, 200] })
})

test('a click off a side places the default size flush from the pressed point', () => {
  const e = faceEdge(block(), [100, 30], [1, 0])!
  const p = placementOffFace(e, [100, 30], [100, 30], rect, 100, fixed, false)
  expect(bounds(toWorld(p))).toMatchObject({ min: [100, 0], max: [200, 100] })
})

test('dragging into the shape gives the smallest depth', () => {
  const e = faceEdge(block(), [100, 30], [1, 0])!
  const p = placementOffFace(e, [100, 30], [-200, 260], rect, 100, fixed, true)
  expect(p.depth).toBe(100)
  expect(bounds(toWorld(p)).min[0]).toBe(100)
})

test('off a face at 30 degrees: turned 30, back edge on the face, sizes as dragged', () => {
  const shape = block({ rotation: 30 })
  const out = rotatePoint([1, 0], 30)
  const at = [shape.position[0] + rotatePoint([100, 30], 30)[0], shape.position[1] + rotatePoint([100, 30], 30)[1]] as Vec2
  const e = faceEdge(shape, at, out)!
  // 230 along the face and 320 away from it.
  const current: Vec2 = [at[0] + e.along[0] * 230 + out[0] * 320, at[1] + e.along[1] * 230 + out[1] * 320]
  const p = placementOffFace(e, at, current, rect, 100, fixed, true)
  expect(p.rotation).toBeCloseTo(30)
  const world = toWorld(p)
  const away = world.map(([x, y]) => (x - e.origin[0]) * out[0] + (y - e.origin[1]) * out[1])
  expect(Math.min(...away)).toBeCloseTo(0, 6)
  expect(Math.max(...away)).toBeCloseTo(300, 6)
  const size = bounds(p.footprint)
  expect([size.width, size.height].sort()).toEqual([200, 300])
})

test('a triangle off a side has its point away from the face', () => {
  const e = faceEdge(block(), [100, 30], [1, 0])!
  const p = placementOffFace(e, [100, 30], [420, 260], presetById('triangle'), 100, fixed, true)
  const world = toWorld(p)
  const xs = world.map(([x]) => x)
  // Two corners on the face, the point 300 out.
  expect(xs.filter((x) => Math.abs(x - 100) < 1e-6)).toHaveLength(2)
  expect(Math.max(...xs)).toBeCloseTo(400)
})

test('Alt sizes freely and starts where pressed', () => {
  const e = faceEdge(block(), [100, 33], [1, 0])!
  const p = placementOffFace(e, [100, 33], [237.4, 210], rect, 100, { start: true, end: true }, true)
  expect(p.depth).toBe(137.4)
  expect(p.length).toBe(177)
  expect(bounds(toWorld(p)).min[1]).toBeCloseTo(33)
})

test('faceEdge takes its direction from the outline, not from a slightly-off normal', () => {
  const shape = block({ rotation: 30 })
  const out = rotatePoint([1, 0], 30.0000004)
  const at = [rotatePoint([100, 0], 30)[0], rotatePoint([100, 0], 30)[1]] as Vec2
  const e = faceEdge(shape, at, out)!
  expect(faceAngle(e) - 90 * Math.round(faceAngle(e) / 90)).toBeCloseTo(30, 9)
})

// --- Review findings ---

test('the Square stays square off a face', () => {
  const e = faceEdge(block(), [100, 30], [1, 0])!
  const p = placementOffFace(e, [100, 30], [420, 260], presetById('square'), 100, fixed, true)
  expect(p.length).toBe(300)
  expect(p.depth).toBe(300)
})

test('a click near the end of a face places the shape on that face, over the pressed cell', () => {
  const e = faceEdge(block(), [100, 65], [1, 0])!
  const p = placementOffFace(e, [100, 65], [100, 65], rect, 100, fixed, false)
  expect(bounds(toWorld(p))).toMatchObject({ min: [100, 0], max: [200, 100] })
})

test('a drag the other way along the face also keeps the pressed point inside the shape', () => {
  const e = faceEdge(block(), [100, 30], [1, 0])!
  // 230 back along the face, 120 away from it.
  const p = placementOffFace(e, [100, 30], [220, -200], rect, 100, fixed, true)
  const b = bounds(toWorld(p))
  expect(b.max[1]).toBe(100)
  expect(b.min[1]).toBe(-100)
})
