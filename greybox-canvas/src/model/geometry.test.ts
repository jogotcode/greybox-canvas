import { expect, test } from 'vitest'
import {
  bakeScale,
  bounds,
  isAxisAlignedRect,
  isSelfIntersecting,
  nearestEdgeIndex,
  normalizeClockwise,
  recenter,
  rotatePoint,
  signedArea,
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
