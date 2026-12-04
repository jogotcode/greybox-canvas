import { expect, test } from 'vitest'
import {
  bakeScale,
  bounds,
  distanceToSegment,
  isAxisAlignedRect,
  isSelfIntersecting,
  nearestEdgeIndex,
  normalizeClockwise,
  polygonProblem,
  recenter,
  resizeFootprint,
  rotatePoint,
  signedArea,
  toLocal,
  toWorld,
} from './geometry'
import type { Vec2 } from './types'

const sq: Vec2[] = [
  [-50, -50],
  [50, -50],
  [50, 50],
  [-50, 50],
]

test('rotatePoint 90° is clockwise on screen', () => {
  const [x, y] = rotatePoint([100, 0], 90)
  expect(x).toBeCloseTo(0)
  expect(y).toBeCloseTo(100)
})

test('toWorld applies rotation then position', () => {
  const w = toWorld({ position: [1000, 500], rotation: 90, footprint: [[100, 0]] })
  expect(w[0][0]).toBeCloseTo(1000)
  expect(w[0][1]).toBeCloseTo(600)
})

test('toWorld with zero rotation returns exact numbers', () => {
  const w = toWorld({ position: [100, 100], rotation: 0, footprint: [[-50, -50]] })
  expect(w).toEqual([[50, 50]])
})

test('bounds and recenter', () => {
  const b = bounds([
    [0, 0],
    [800, 0],
    [800, 20],
    [0, 20],
  ])
  expect(b).toMatchObject({ width: 800, height: 20, center: [400, 10] })
  expect(
    recenter([
      [0, 0],
      [800, 0],
      [800, 20],
      [0, 20],
    ]),
  ).toEqual({
    center: [400, 10],
    footprint: [
      [-400, -10],
      [400, -10],
      [400, 10],
      [-400, 10],
    ],
  })
})

test('signedArea positive for clockwise-on-screen square', () => {
  expect(signedArea(sq)).toBeGreaterThan(0)
  expect(signedArea([...sq].reverse())).toBeLessThan(0)
})

test('normalizeClockwise reverses counter-clockwise input only', () => {
  const ccw: Vec2[] = [
    [-50, -50],
    [-50, 50],
    [50, 50],
    [50, -50],
  ]
  expect(signedArea(normalizeClockwise(ccw))).toBeGreaterThan(0)
  expect(normalizeClockwise(ccw)).toHaveLength(4)
  expect(normalizeClockwise(sq)).toEqual(sq)
})

test('isSelfIntersecting detects a bow-tie', () => {
  expect(
    isSelfIntersecting([
      [0, 0],
      [100, 100],
      [100, 0],
      [0, 100],
    ]),
  ).toBe(true)
  expect(isSelfIntersecting(sq)).toBe(false)
})

test('isAxisAlignedRect', () => {
  expect(isAxisAlignedRect(sq)).toBe(true)
  expect(
    isAxisAlignedRect([
      [0, 0],
      [100, 0],
      [100, 100],
    ]),
  ).toBe(false)
  expect(
    isAxisAlignedRect([
      [0, 0],
      [100, 10],
      [100, 100],
      [0, 90],
    ]),
  ).toBe(false)
})

test('bakeScale scales about origin', () => {
  expect(bakeScale(sq, 2, 0.5)).toEqual([
    [-100, -25],
    [100, -25],
    [100, 25],
    [-100, 25],
  ])
})

test('bakeScale clamps to minSize and never mirrors', () => {
  const tiny = bakeScale(sq, 0, -1)
  const b = bounds(tiny)
  expect(b.width).toBeCloseTo(1)
  expect(b.height).toBeCloseTo(100)
  expect(signedArea(tiny)).toBeGreaterThan(0)
})

test('nearestEdgeIndex', () => {
  expect(nearestEdgeIndex(sq, [0, -60])).toBe(0)
  expect(nearestEdgeIndex(sq, [-60, 0])).toBe(3)
})

test('resizeFootprint sets exact dimensions and keeps vertex order', () => {
  expect(resizeFootprint(sq, 300, 20)).toEqual([
    [-150, -10],
    [150, -10],
    [150, 10],
    [-150, 10],
  ])
})

test('resizeFootprint puts edge vertices exactly on the new edge', () => {
  // 400/300 is not exact in floating point; edge coordinates must still be exactly ±200.
  const wide: Vec2[] = [
    [-150, -50],
    [0, -20],
    [150, -50],
    [150, 50],
    [-150, 50],
  ]
  const out = resizeFootprint(wide, 400, 100)
  expect(out[0]).toEqual([-200, -50])
  expect(out[2]).toEqual([200, -50])
  expect(out[1]).toEqual([0, -20])
})

test('resizeFootprint leaves a zero-width footprint alone on that axis', () => {
  const line: Vec2[] = [
    [0, -50],
    [0, 0],
    [0, 50],
  ]
  expect(resizeFootprint(line, 100, 200)).toEqual([
    [0, -100],
    [0, 0],
    [0, 100],
  ])
})

test('polygonProblem accepts a simple polygon', () => {
  expect(polygonProblem(sq)).toBeNull()
})

test('polygonProblem reports too few points', () => {
  expect(
    polygonProblem([
      [0, 0],
      [1, 1],
    ]),
  ).toBe('tooFew')
})

test('polygonProblem reports a polygon with no area', () => {
  expect(
    polygonProblem([
      [0, 0],
      [100, 0],
      [200, 0],
    ]),
  ).toBe('noArea')
})

test('polygonProblem reports crossing edges', () => {
  expect(
    polygonProblem([
      [0, 0],
      [100, 100],
      [100, 0],
      [0, 100],
    ]),
  ).toBe('crossing')
})

test('polygonProblem reports a repeated neighbouring point as no area or crossing', () => {
  expect(
    polygonProblem([
      [0, 0],
      [100, 0],
      [100, 0],
      [0, 100],
    ]),
  ).not.toBeNull()
})

test('distanceToSegment measures to the nearest point on the segment', () => {
  expect(distanceToSegment([50, 30], [0, 0], [100, 0])).toBe(30)
  expect(distanceToSegment([130, 40], [0, 0], [100, 0])).toBe(50)
})

test('toLocal undoes toWorld for a rotated, moved shape', () => {
  const shape = { position: [1000, 500] as Vec2, rotation: 90, footprint: [[100, 0]] as Vec2[] }
  const [world] = toWorld(shape)
  const local = toLocal(shape, world)
  expect(local[0]).toBeCloseTo(100)
  expect(local[1]).toBeCloseTo(0)
})

test('toLocal is exact for an unrotated shape', () => {
  expect(toLocal({ position: [100, 100], rotation: 0 }, [250, 50])).toEqual([150, -50])
})
