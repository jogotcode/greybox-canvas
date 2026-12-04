import * as THREE from 'three'
import { expect, test } from 'vitest'
import { solidsFor } from '../model/solids'
import type { Shape, Vec2 } from '../model/types'
import { geometryFor, toThree } from './geometry'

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
  footprint: rect(100, 100),
  height: 300,
  elevation: 0,
  color: '#8fa3bf',
  ...over,
})

/** Every triangle of a geometry, as three corner points. */
function triangles(geometry: THREE.BufferGeometry): THREE.Vector3[][] {
  const position = geometry.getAttribute('position')
  const index = geometry.getIndex()
  const count = index ? index.count : position.count
  const corner = (i: number) =>
    new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(i) : i)
  const out: THREE.Vector3[][] = []
  for (let i = 0; i < count; i += 3) out.push([corner(i), corner(i + 1), corner(i + 2)])
  return out
}

/** The volume a closed, outward-facing mesh encloses. Negative if its faces point inward. */
const volume = (geometry: THREE.BufferGeometry) =>
  triangles(geometry).reduce((sum, [a, b, c]) => sum + a.dot(b.clone().cross(c)) / 6, 0)

const boxOf = (geometry: THREE.BufferGeometry) => {
  geometry.computeBoundingBox()
  return geometry.boundingBox!
}

test('layout coordinates map to three.js with height up', () => {
  expect(toThree(1, 2, 3)).toEqual([1, 3, 2])
})

const placed = shape({ footprint: rect(200, 100), position: [1000, 500], elevation: 50 })

test("a block's geometry fills its box in the world", () => {
  const box = boxOf(geometryFor(solidsFor(placed)[0]))
  expect(box.min.x).toBeCloseTo(900, 6)
  expect(box.min.y).toBeCloseTo(50, 6)
  expect(box.min.z).toBeCloseTo(450, 6)
  expect(box.max.x).toBeCloseTo(1100, 6)
  expect(box.max.y).toBeCloseTo(350, 6)
  expect(box.max.z).toBeCloseTo(550, 6)
})

test('height runs up the three.js Y axis', () => {
  const box = boxOf(geometryFor(solidsFor(placed)[0]))
  expect(box.max.y - box.min.y).toBeCloseTo(300, 6)
  expect(box.max.z - box.min.z).toBeCloseTo(100, 6)
})

test('the view is not mirrored', () => {
  // A right triangle with its right angle at the origin and legs along the layout's +x and +y.
  const [solid] = solidsFor(
    shape({
      footprint: [
        [0, 0],
        [100, 0],
        [0, 100],
      ],
    }),
  )
  const points = triangles(geometryFor(solid)).flat()
  const near = (v: number, target: number) => Math.abs(v - target) < 1e-6
  expect(points.some((p) => near(p.x, 100) && near(p.z, 0))).toBe(true)
  expect(points.some((p) => near(p.x, 0) && near(p.z, 100))).toBe(true)
  expect(points.every((p) => p.x > -1e-6 && p.z > -1e-6)).toBe(true)
})

test('faces point outward', () => {
  const geometry = geometryFor(solidsFor(shape({}))[0])
  const centre = boxOf(geometry).getCenter(new THREE.Vector3())
  for (const [a, b, c] of triangles(geometry)) {
    const normal = b.clone().sub(a).cross(c.clone().sub(a))
    const middle = a.clone().add(b).add(c).divideScalar(3)
    expect(normal.dot(middle.sub(centre))).toBeGreaterThan(0)
  }
  expect(volume(geometry)).toBeCloseTo(100 * 100 * 300, 3)
})

test("a wall's geometry has its hole", () => {
  const [wall] = solidsFor(shape({ role: 'room', room: { wallThickness: 20 } }))
  const geometry = geometryFor(wall)
  const inside = (p: THREE.Vector3) => Math.abs(p.x) < 30 - 1e-6 && Math.abs(p.z) < 30 - 1e-6
  expect(triangles(geometry).flat().some(inside)).toBe(false)
  expect(volume(geometry)).toBeCloseTo((100 * 100 - 60 * 60) * 300, 3)
})

test('geometry carries normals for lighting', () => {
  expect(geometryFor(solidsFor(shape({}))[0]).getAttribute('normal')).toBeDefined()
})

test('a room faces outward whichever way its outline was drawn', () => {
  // A pen-drawn outline may run either way round; the walls must not turn inside out.
  const clockwise = shape({ role: 'room', room: { wallThickness: 20 } })
  const counter = { ...clockwise, footprint: [...clockwise.footprint].reverse() }
  for (const room of [clockwise, counter]) {
    const [wall, floor] = solidsFor(room)
    expect(volume(geometryFor(wall))).toBeCloseTo((100 * 100 - 60 * 60) * 300, 3)
    expect(volume(geometryFor(floor))).toBeCloseTo(60 * 60 * 20, 3)
  }
})
