import { expect, test } from 'vitest'
import { bounds, isAxisAlignedRect, signedArea } from './geometry'
import { PRESETS, presetById } from './presets'
import type { PresetId } from './presets'

test('eight presets in spec order', () => {
  expect(PRESETS.map((p) => p.id)).toEqual([
    'rectangle',
    'square',
    'triangle',
    'rightTriangle',
    'pentagon',
    'hexagon',
    'octagon',
    'circle',
  ])
})

test('every preset fits its box, is centred and clockwise', () => {
  for (const p of PRESETS) {
    const pts = p.generate(600, 400)
    const b = bounds(pts)
    expect(b.width).toBeCloseTo(600)
    expect(b.height).toBeCloseTo(400)
    expect(b.center[0]).toBeCloseTo(0)
    expect(b.center[1]).toBeCloseTo(0)
    expect(signedArea(pts)).toBeGreaterThan(0)
  }
})

test('vertex counts', () => {
  const n = (id: PresetId) => presetById(id).generate(100, 100).length
  expect(n('rectangle')).toBe(4)
  expect(n('square')).toBe(4)
  expect(n('triangle')).toBe(3)
  expect(n('rightTriangle')).toBe(3)
  expect(n('pentagon')).toBe(5)
  expect(n('hexagon')).toBe(6)
  expect(n('octagon')).toBe(8)
  expect(n('circle')).toBe(16)
})

test('rectangle and square are exact axis-aligned rects', () => {
  expect(presetById('rectangle').generate(300, 100)).toEqual([
    [-150, -50],
    [150, -50],
    [150, 50],
    [-150, 50],
  ])
  expect(isAxisAlignedRect(presetById('square').generate(200, 200))).toBe(true)
})

test('only the square locks its aspect', () => {
  expect(PRESETS.filter((p) => p.lockAspect).map((p) => p.id)).toEqual(['square'])
})

test('right triangle has its right angle bottom-left', () => {
  expect(presetById('rightTriangle').generate(200, 100)).toEqual([
    [-100, -50],
    [100, 50],
    [-100, 50],
  ])
})

test('regular polygons come out as clean numbers, with no floating-point noise', () => {
  expect(presetById('hexagon').generate(300, 300)).toEqual([
    [0, -150],
    [150, -75],
    [150, 75],
    [0, 150],
    [-150, 75],
    [-150, -75],
  ])
  for (const id of ['pentagon', 'octagon', 'circle'] as const) {
    for (const [x, y] of presetById(id).generate(400, 200)) {
      expect(Math.abs(x)).toBeLessThanOrEqual(200)
      expect(Math.abs(y)).toBeLessThanOrEqual(100)
      // Every coordinate is a multiple of a millionth of a centimeter.
      expect(Math.round(x * 1e6) / 1e6).toBe(x)
      expect(Math.round(y * 1e6) / 1e6).toBe(y)
    }
  }
})
