import { expect, test } from 'vitest'
import { levelBounds, solidsFor } from './solids'
import type { Shape, Vec2 } from './types'

const rect = (w: number, h: number): Vec2[] => [
  [-w / 2, -h / 2],
  [w / 2, -h / 2],
  [w / 2, h / 2],
  [-w / 2, h / 2],
]
const sq = rect(100, 100)
const inner = rect(60, 60)
const shape = (over: Partial<Shape>): Shape => ({
  id: 's',
  role: 'block',
  position: [0, 0],
  rotation: 0,
  footprint: sq,
  height: 300,
  elevation: 0,
  color: '#8fa3bf',
  ...over,
})
const room = (over: Partial<Shape>): Shape =>
  shape({ role: 'room', room: { wallThickness: 20 }, ...over })

test('a block is one solid from its elevation to its top', () => {
  const solids = solidsFor(shape({ elevation: 50, height: 300 }))
  expect(solids).toEqual([
    { shapeId: 's', kind: 'block', outline: sq, bottom: 50, top: 350, color: '#8fa3bf' },
  ])
  expect('hole' in solids[0]).toBe(false)
})

test("a block's outline is in world space", () => {
  const [solid] = solidsFor(shape({ position: [1000, 0], rotation: 90, footprint: rect(200, 100) }))
  expect(solid.outline).toEqual([
    [1050, -100],
    [1050, 100],
    [950, 100],
    [950, -100],
  ])
})

test('a room is walls, a floor and a ceiling', () => {
  expect(solidsFor(room({})).map((s) => s.kind)).toEqual(['wall', 'floor', 'ceiling'])
})

test("a room's walls run its full height with the inside cut out", () => {
  const [wall] = solidsFor(room({}))
  expect(wall).toMatchObject({ kind: 'wall', outline: sq, hole: inner, bottom: 0, top: 300 })
})

test("a room's slabs fill the inside and are as thick as the walls", () => {
  const [, floor, ceiling] = solidsFor(room({}))
  expect(floor).toMatchObject({ kind: 'floor', outline: inner, bottom: 0, top: 20 })
  expect(ceiling).toMatchObject({ kind: 'ceiling', outline: inner, bottom: 280, top: 300 })
  expect('hole' in floor).toBe(false)
  expect('hole' in ceiling).toBe(false)
})

test("a room's slabs never share space with its walls", () => {
  const [wall, floor] = solidsFor(room({ footprint: rect(400, 300), rotation: 30, position: [70, -20] }))
  expect(floor.outline).toEqual(wall.hole)
})

test('a room that is not on the ground keeps its heights', () => {
  const [wall, floor, ceiling] = solidsFor(room({ elevation: 300 }))
  expect([wall.bottom, wall.top]).toEqual([300, 600])
  expect([floor.bottom, floor.top]).toEqual([300, 320])
  expect([ceiling.bottom, ceiling.top]).toEqual([580, 600])
})

test("a rotated room's hole turns with it", () => {
  const [wall] = solidsFor(room({ rotation: 90, footprint: rect(200, 100) }))
  // The inside of a 200 x 100 room with 20 cm walls is 160 x 60; turned 90 degrees it is 60 x 160.
  expect(wall.hole).toEqual([
    [30, -80],
    [30, 80],
    [-30, 80],
    [-30, -80],
  ])
})

test('bounds take in every shape', () => {
  expect(
    levelBounds([shape({}), shape({ id: 'b', position: [1000, 0], elevation: 600, height: 100 })]),
  ).toEqual({ min: [-50, -50, 0], max: [1050, 50, 700] })
})

test('bounds take in shapes below the ground', () => {
  expect(levelBounds([shape({ elevation: -300 })])!.min[2]).toBe(-300)
})

test('an empty level has no bounds', () => {
  expect(levelBounds([])).toBeNull()
})
