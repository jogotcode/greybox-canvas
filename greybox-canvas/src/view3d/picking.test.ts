import * as THREE from 'three'
import { expect, test } from 'vitest'
import { solidsFor } from '../model/solids'
import type { Shape, Vec2 } from '../model/types'
import { geometryFor } from './geometry'
import { pickHit, pickHits, pickShape } from './picking'
import type { Ray } from './rays'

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
  height: 100,
  elevation: 0,
  color: '#8fa3bf',
  ...over,
})

/** The meshes the 3D view would hold for a shape, ceilings hidden as they are by default. */
const meshesFor = (sh: Shape): THREE.Mesh[] =>
  solidsFor(sh).map((solid) => {
    const mesh = new THREE.Mesh(geometryFor(solid))
    mesh.userData.shapeId = sh.id
    if (solid.kind === 'ceiling') mesh.visible = false
    return mesh
  })

const alongX: Ray = { origin: [-1000, 50, 0], direction: [1, 0, 0] }
const nearer = shape({ id: 'near', position: [-300, 0] })
const further = shape({ id: 'far', position: [300, 0] })

test('picking finds the nearest shape', () => {
  expect(pickShape(alongX, [...meshesFor(further), ...meshesFor(nearer)])).toBe('near')
})

test('picking misses', () => {
  const past: Ray = { origin: [-1000, 500, 0], direction: [1, 0, 0] }
  expect(pickShape(past, [...meshesFor(nearer), ...meshesFor(further)])).toBeNull()
  expect(pickShape(alongX, [])).toBeNull()
})

test('picking skips what is not drawn', () => {
  const hidden = meshesFor(nearer)
  for (const mesh of hidden) mesh.visible = false
  expect(pickShape(alongX, [...hidden, ...meshesFor(further)])).toBe('far')
})

test('picking a room through its hidden ceiling reaches what is inside', () => {
  const room = shape({
    id: 'room',
    role: 'room',
    room: { wallThickness: 20 },
    footprint: rect(600, 400),
    height: 300,
  })
  const inside = shape({ id: 'inside', elevation: 20 })
  const down: Ray = { origin: [0, 1000, 0], direction: [0, -1, 0] }
  expect(pickShape(down, [...meshesFor(room), ...meshesFor(inside)])).toBe('inside')
  // Beside the block, the same ray reaches the room's floor.
  const beside: Ray = { origin: [200, 1000, 0], direction: [0, -1, 0] }
  expect(pickShape(beside, [...meshesFor(room), ...meshesFor(inside)])).toBe('room')
})

test('picking a room by its wall selects the room', () => {
  const room = shape({
    id: 'room',
    role: 'room',
    room: { wallThickness: 20 },
    footprint: rect(600, 400),
    height: 300,
  })
  const atWall: Ray = { origin: [-1000, 150, 0], direction: [1, 0, 0] }
  expect(pickShape(atWall, meshesFor(room))).toBe('room')
})

test('a pick also says where on the shape the ray landed', () => {
  const down: Ray = { origin: [20, 1000, -10], direction: [0, -1, 0] }
  const hit = pickHit(down, meshesFor(shape({ id: 'block', elevation: 50 })))
  expect(hit?.shapeId).toBe('block')
  expect(hit!.point[0]).toBeCloseTo(20, 6)
  expect(hit!.point[1]).toBeCloseTo(150, 6)
  expect(hit!.point[2]).toBeCloseTo(-10, 6)
  expect(pickHit(down, [])).toBeNull()
})

test('pickHits reports every hit nearest first, with the solid kind and whether the face looks up', () => {
  const meshes = meshesFor(shape({ height: 100 }))
  for (const m of meshes) m.userData.kind = 'block'
  const down: Ray = { origin: [0, 500, 0], direction: [0, -1, 0] }
  const hits = pickHits(down, meshes)
  expect(hits[0]).toMatchObject({ shapeId: 's', kind: 'block', facingUp: true })
  expect(hits[0].height).toBeCloseTo(100)
  expect(hits[0].distance).toBeCloseTo(400)
  const side: Ray = { origin: [500, 50, 0], direction: [-1, 0, 0] }
  expect(pickHits(side, meshes)[0].facingUp).toBe(false)
})

// --- Building off side faces ---

test('pickHits gives the point met and the face normal on the level', () => {
  const meshes = meshesFor(shape({ height: 100 }))
  for (const m of meshes) m.userData.kind = 'block'
  const side: Ray = { origin: [500, 50, 20], direction: [-1, 0, 0] }
  const h = pickHits(side, meshes)[0]
  expect(h.point![0]).toBeCloseTo(50)
  expect(h.point![1]).toBeCloseTo(20)
  expect(h.normal![0]).toBeCloseTo(1)
  expect(h.normal![1]).toBeCloseTo(0)
})
