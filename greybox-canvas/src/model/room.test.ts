import { expect, test } from 'vitest'
import { bounds } from './geometry'
import {
  boxSelects,
  drawOrder,
  insetPolygon,
  pointInPolygon,
  roomAt,
  roomInner,
  roomProblem,
} from './room'
import type { Shape, Vec2 } from './types'

const sq: Vec2[] = [
  [-50, -50],
  [50, -50],
  [50, 50],
  [-50, 50],
]
const inner: Vec2[] = [
  [-30, -30],
  [30, -30],
  [30, 30],
  [-30, 30],
]
const ell: Vec2[] = [
  [0, 0],
  [200, 0],
  [200, 100],
  [100, 100],
  [100, 200],
  [0, 200],
]
const rect = (w: number, h: number): Vec2[] => [
  [-w / 2, -h / 2],
  [w / 2, -h / 2],
  [w / 2, h / 2],
  [-w / 2, h / 2],
]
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

test('insets a square inward', () => {
  expect(insetPolygon(sq, 20)).toEqual(inner)
})

test('insets a counter-clockwise outline inward, keeping point order', () => {
  expect(insetPolygon([...sq].reverse(), 20)).toEqual([
    [-30, 30],
    [30, 30],
    [30, -30],
    [-30, -30],
  ])
})

test('insets a concave outline', () => {
  expect(insetPolygon(ell, 20)).toEqual([
    [20, 20],
    [180, 20],
    [180, 80],
    [80, 80],
    [80, 180],
    [20, 180],
  ])
})

test('keeps a point that lies along an edge', () => {
  expect(
    insetPolygon(
      [
        [-50, -50],
        [0, -50],
        [50, -50],
        [50, 50],
        [-50, 50],
      ],
      20,
    ),
  ).toEqual([
    [-30, -30],
    [0, -30],
    [30, -30],
    [30, 30],
    [-30, 30],
  ])
})

test('refuses when the walls would meet', () => {
  expect(insetPolygon(rect(100, 40), 20)).toBeNull()
})

test('refuses when the walls would cross', () => {
  expect(insetPolygon(rect(100, 30), 20)).toBeNull()
})

test('refuses a repeated point', () => {
  expect(
    insetPolygon(
      [
        [-50, -50],
        [-50, -50],
        [50, -50],
        [50, 50],
        [-50, 50],
      ],
      20,
    ),
  ).toBeNull()
})

test('roomProblem passes a fitting room', () => {
  expect(roomProblem(sq, 300, 20)).toBeNull()
})

test('roomProblem reports walls', () => {
  expect(roomProblem(rect(100, 30), 300, 20)).toBe('walls')
})

test('roomProblem needs height above twice the thickness', () => {
  expect(roomProblem(sq, 40, 20)).toBe('height')
  expect(roomProblem(sq, 41, 20)).toBeNull()
})

test('roomInner is null for a block', () => {
  expect(roomInner(shape({}))).toBeNull()
})

test("roomInner gives a room's inside", () => {
  expect(roomInner(room({}))).toEqual(inner)
})

test('pointInPolygon', () => {
  expect(pointInPolygon([0, 0], sq)).toBe(true)
  expect(pointInPolygon([60, 0], sq)).toBe(false)
})

const blockA = shape({ id: 'a' })
const blockB = shape({ id: 'b' })
const roomSmall = room({ id: 'rs' })
const roomBig = room({ id: 'rb', footprint: rect(400, 400) })

test('drawOrder puts rooms first, larger first, blocks after in file order', () => {
  expect(drawOrder([blockA, roomSmall, blockB, roomBig]).map((sh) => sh.id)).toEqual([
    'rb',
    'rs',
    'a',
    'b',
  ])
})

test('roomAt finds the smallest room under a point', () => {
  expect(roomAt([roomSmall, roomBig, blockA], [0, 0])?.id).toBe('rs')
})

test('roomAt ignores blocks and misses', () => {
  expect(roomAt([shape({})], [0, 0])).toBeUndefined()
  expect(roomAt([room({})], [500, 0])).toBeUndefined()
})

test('roomAt respects position and rotation', () => {
  expect(roomAt([room({ position: [1000, 0], rotation: 45 })], [1000, 0])?.id).toBe('s')
  // The corner of the unrotated square; turned 45 degrees it lies outside.
  expect(roomAt([room({ position: [1000, 0], rotation: 45 })], [1049, 49])).toBeUndefined()
})

test('boxSelects a block whose bounds the box touches', () => {
  expect(boxSelects(shape({}), bounds([[40, 40], [90, 90]]))).toBe(true)
  expect(boxSelects(shape({}), bounds([[60, 60], [90, 90]]))).toBe(false)
})

test('boxSelects skips a room when the box is wholly on its floor', () => {
  expect(boxSelects(room({}), bounds([[-10, -10], [10, 10]]))).toBe(false)
})

test('boxSelects picks a room when the box reaches its walls', () => {
  expect(boxSelects(room({}), bounds([[-10, -10], [40, 10]]))).toBe(true)
})
