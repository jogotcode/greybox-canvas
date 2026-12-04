import { expect, test } from 'vitest'
import type { Box3 } from '../model/solids'
import { floorHeight, frameFor } from './framing'

const box: Box3 = { min: [0, 0, 0], max: [2000, 1000, 300] }
const distance = (a: number[], b: number[]) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

test('framing an empty level looks at the origin', () => {
  const frame = frameFor(null, 50, 1.5)
  expect(frame.target).toEqual([0, 0, 0])
  expect(frame.position[1]).toBeGreaterThan(0)
})

test('framing takes in the whole level', () => {
  const frame = frameFor(box, 50, 1.5)
  // three.js coordinates: x, height, the layout's y.
  expect(frame.target).toEqual([1000, 150, 500])
  const radius = Math.hypot(2000, 1000, 300) / 2
  const needed = radius / Math.sin((50 / 2) * (Math.PI / 180))
  expect(distance(frame.position, frame.target)).toBeGreaterThanOrEqual(needed)
})

test('framing a narrow view stands further back', () => {
  const narrow = frameFor(box, 50, 0.5)
  const wide = frameFor(box, 50, 2)
  expect(distance(narrow.position, narrow.target)).toBeGreaterThan(
    distance(wide.position, wide.target),
  )
})

test('framing looks from above and to one side', () => {
  const frame = frameFor(box, 50, 1.5)
  expect(frame.position[1]).toBeGreaterThan(frame.target[1])
  expect(frame.position[0]).not.toBe(frame.target[0])
  expect(frame.position[2]).not.toBe(frame.target[2])
})

test('framing a single point still stands back', () => {
  const dot: Box3 = { min: [5, 5, 0], max: [5, 5, 0] }
  const frame = frameFor(dot, 50, 1.5)
  expect(distance(frame.position, frame.target)).toBeGreaterThan(100)
})

test('the floor is the ground unless something is lower', () => {
  expect(floorHeight(null)).toBe(0)
  expect(floorHeight(box)).toBe(0)
  expect(floorHeight({ min: [0, 0, -300], max: [1, 1, 0] })).toBe(-300)
})
