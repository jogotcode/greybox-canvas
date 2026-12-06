import { expect, test } from 'vitest'
import { GROUND_ID } from './grids'
import { openFloor, surfaceAlongRay, surfaceAt, surfaceHeight, surfaceText } from './surfaces'
import type { RayHit } from './surfaces'
import { emptyDocument } from './types'
import type { GridDef, LayoutDocument, Shape, Vec2 } from './types'

const square = (size: number): Vec2[] => [
  [-size / 2, -size / 2],
  [size / 2, -size / 2],
  [size / 2, size / 2],
  [-size / 2, size / 2],
]

/** A block of a given width and depth (square), height and place. */
const block = (id: string, position: Vec2, size: number, height: number, extra: Partial<Shape> = {}): Shape => ({
  id,
  role: 'block',
  position,
  rotation: 0,
  footprint: square(size),
  height,
  elevation: 0,
  color: '#8fa3bf',
  ...extra,
})

const doc = (shapes: Shape[], extra: Partial<LayoutDocument> = {}): LayoutDocument => ({
  ...emptyDocument(),
  shapes,
  ...extra,
})

const L1: GridDef = { id: 'g_l1', name: 'Level 1', height: 300 }

test('open floor is the active grid when it is plain', () => {
  expect(openFloor(doc([])).id).toBe(GROUND_ID)
  expect(openFloor(doc([], { grids: [L1], activeGrid: 'g_l1' })).id).toBe('g_l1')
})

test('open floor on a relative grid is the grid its shape stands on', () => {
  const crate = block('c', [0, 0], 100, 100)
  const top = { id: 'g_t', name: 'Top of Crate', height: 100, on: 'c' }
  expect(openFloor(doc([crate], { grids: [top], activeGrid: 'g_t' })).id).toBe(GROUND_ID)
  const platform = block('p', [0, 0], 400, 100)
  const crate2 = block('c', [0, 0], 100, 100, { grid: 'g_p', elevation: 100 })
  const grids = [{ id: 'g_p', name: 'Top of Platform', height: 100, on: 'p' }, { id: 'g_c', name: 'Top of Crate', height: 200, on: 'c' }]
  expect(openFloor(doc([platform, crate2], { grids, activeGrid: 'g_c' })).id).toBe('g_p')
})

test('2D: inside a shape on the active grid is its top; outside is open floor', () => {
  const d = doc([block('c', [0, 0], 100, 100)])
  expect(surfaceAt(d, [10, 10])).toEqual({ kind: 'top', shapeId: 'c' })
  expect(surfaceAt(d, [200, 0])).toEqual({ kind: 'floor', gridId: GROUND_ID })
})

test('2D: the highest top wins where outlines overlap', () => {
  const d = doc([block('low', [0, 0], 200, 50), block('high', [0, 0], 100, 120)])
  expect(surfaceAt(d, [0, 0])).toEqual({ kind: 'top', shapeId: 'high' })
  expect(surfaceAt(d, [80, 0])).toEqual({ kind: 'top', shapeId: 'low' })
})

test("2D: inside a room's floor is open floor; on its walls is its top", () => {
  const room = block('r', [0, 0], 400, 300, { role: 'room', room: { wallThickness: 20 } })
  const d = doc([room])
  expect(surfaceAt(d, [0, 0])).toEqual({ kind: 'floor', gridId: GROUND_ID })
  expect(surfaceAt(d, [190, 0])).toEqual({ kind: 'top', shapeId: 'r' })
})

test('2D: on a plain grid the dimmed storey below never counts', () => {
  const wall = block('w', [0, 0], 100, 300)
  expect(surfaceAt(doc([wall], { grids: [L1], activeGrid: 'g_l1' }), [0, 0])).toEqual({ kind: 'floor', gridId: 'g_l1' })
})

test('2D: on a relative grid the shapes dimmed underneath count', () => {
  const crate = block('c', [0, 0], 100, 100)
  const wall = block('w', [300, 0], 100, 250)
  const top = { id: 'g_t', name: 'Top of Crate', height: 100, on: 'c' }
  const d = doc([crate, wall], { grids: [top], activeGrid: 'g_t' })
  expect(surfaceAt(d, [0, 0])).toEqual({ kind: 'top', shapeId: 'c' })
  expect(surfaceAt(d, [300, 0])).toEqual({ kind: 'top', shapeId: 'w' })
  expect(surfaceAt(d, [600, 0])).toEqual({ kind: 'floor', gridId: GROUND_ID })
})

test('surfaceHeight and surfaceText', () => {
  const crate = block('c', [0, 0], 100, 100, { name: 'Crate', elevation: 20 })
  const d = doc([crate])
  expect(surfaceHeight(d, { kind: 'top', shapeId: 'c' })).toBe(120)
  expect(surfaceText(d, { kind: 'top', shapeId: 'c' })).toBe('Places on Top of Crate')
  expect(surfaceText(d, { kind: 'floor', gridId: GROUND_ID })).toBe('Places on Ground')
})

const hit = (over: Partial<RayHit>): RayHit => ({ shapeId: 'c', kind: 'block', facingUp: true, distance: 500, height: 100, ...over })
const ground = { gridId: GROUND_ID, height: 0 }

test('3D: a top facing up, above the floor, nearer than the floor, is the surface', () => {
  expect(surfaceAlongRay([hit({})], ground, 600)).toEqual({ surface: { kind: 'top', shapeId: 'c' }, distance: 500 })
})

test('3D: a side face, or a room floor, means open floor', () => {
  expect(surfaceAlongRay([hit({ facingUp: false })], ground, 600)).toEqual({ surface: { kind: 'floor', gridId: GROUND_ID }, distance: 600 })
  expect(surfaceAlongRay([hit({ kind: 'floor', height: 20 })], ground, 600)?.surface.kind).toBe('floor')
})

test('3D: tops at or below the open floor are passed over', () => {
  const level1 = { gridId: 'g_l1', height: 300 }
  expect(surfaceAlongRay([hit({ height: 300, distance: 610 })], level1, 600)?.surface).toEqual({ kind: 'floor', gridId: 'g_l1' })
  expect(surfaceAlongRay([hit({ height: 20, distance: 900 })], level1, 600)?.surface).toEqual({ kind: 'floor', gridId: 'g_l1' })
})

test('3D: the top of room walls and a shown ceiling count', () => {
  expect(surfaceAlongRay([hit({ kind: 'wall' })], ground, 600)?.surface.kind).toBe('top')
  expect(surfaceAlongRay([hit({ kind: 'ceiling' })], ground, 600)?.surface.kind).toBe('top')
})

test('3D: nothing hit and no floor in reach is nowhere', () => {
  expect(surfaceAlongRay([], ground, null)).toBeNull()
  expect(surfaceAlongRay([hit({ facingUp: false })], ground, null)).toBeNull()
})

// --- Building off side faces ---

test('3D: a side face above the floor is open floor, and says which side', () => {
  const side = hit({ facingUp: false, point: [100, 30], normal: [1, 0] })
  expect(surfaceAlongRay([side], ground, 600)).toEqual({
    surface: { kind: 'floor', gridId: GROUND_ID },
    distance: 600,
    side: { shapeId: 'c', point: [100, 30], normal: [1, 0], height: 100 },
  })
})

test('3D: a room floor is never a side', () => {
  expect(surfaceAlongRay([hit({ kind: 'floor', facingUp: false, height: 20, point: [0, 0], normal: [1, 0] })], ground, 600)?.side).toBeUndefined()
})

test('3D: a side face is reported even when the floor is out of reach', () => {
  const side = hit({ facingUp: false, point: [100, 30], normal: [1, 0], distance: 450 })
  const found = surfaceAlongRay([side], ground, null)
  expect(found?.side).toEqual({ shapeId: 'c', point: [100, 30], normal: [1, 0], height: 100 })
  expect(found?.distance).toBe(450)
})
