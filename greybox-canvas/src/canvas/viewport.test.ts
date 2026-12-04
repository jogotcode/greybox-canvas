import { expect, test } from 'vitest'
import { MAX_SCALE, MIN_SCALE, screenToWorld, worldToScreen, zoomAt } from './viewport'

const v = { x: 100, y: 50, scale: 0.5 }

test('screenToWorld removes the pan then the zoom', () => {
  expect(screenToWorld(v, [100, 50])).toEqual([0, 0])
  expect(screenToWorld(v, [200, 50])).toEqual([200, 0])
})

test('worldToScreen is the inverse of screenToWorld', () => {
  expect(worldToScreen(v, screenToWorld(v, [333, 77]))).toEqual([333, 77])
})

test('zoomAt keeps the point under the cursor fixed', () => {
  const z = zoomAt(v, [300, 300], 2)
  expect(z.scale).toBe(1)
  const before = screenToWorld(v, [300, 300])
  const after = screenToWorld(z, [300, 300])
  expect(after[0]).toBeCloseTo(before[0])
  expect(after[1]).toBeCloseTo(before[1])
})

test('zoomAt clamps to the scale limits', () => {
  expect(zoomAt(v, [0, 0], 1000).scale).toBe(MAX_SCALE)
  expect(zoomAt(v, [0, 0], 0.0001).scale).toBe(MIN_SCALE)
})
