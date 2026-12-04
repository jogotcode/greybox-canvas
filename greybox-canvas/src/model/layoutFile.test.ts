import { expect, test } from 'vitest'
import { parseLayout, serializeLayout } from './layoutFile'
import type { LayoutDocument } from './types'

const doc: LayoutDocument = {
  gridSize: 50,
  shapes: [
    {
      id: 's_abc',
      name: 'north wall',
      role: 'block',
      position: [400, 10],
      rotation: 0,
      // Counter-clockwise on purpose: serialize must normalise it.
      footprint: [
        [-400, 10],
        [400, 10],
        [400, -10],
        [-400, -10],
      ],
      height: 300,
      elevation: 0,
      color: '#8fa3bf',
    },
  ],
}

const validShape = {
  id: 's_1',
  position: [0, 0],
  rotation: 0,
  height: 300,
  elevation: 0,
  footprint: [
    [0, 0],
    [100, 0],
    [100, 100],
  ],
}
const header = { format: 'greybox-layout', version: 1, units: 'cm', gridSize: 100 }

test('serialize writes header, units and clockwise footprint', () => {
  const json = JSON.parse(serializeLayout(doc))
  expect(json).toMatchObject({ format: 'greybox-layout', version: 1, units: 'cm', gridSize: 50 })
  expect(json.shapes[0].footprint).toEqual([
    [-400, -10],
    [400, -10],
    [400, 10],
    [-400, 10],
  ])
})

test('round trip preserves known fields', () => {
  const r = parseLayout(serializeLayout(doc))
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(r.doc.gridSize).toBe(50)
  expect(r.doc.shapes[0]).toMatchObject({
    id: 's_abc',
    name: 'north wall',
    role: 'block',
    position: [400, 10],
    rotation: 0,
    height: 300,
    elevation: 0,
    color: '#8fa3bf',
  })
})

test('a document with no unknown fields parses without an extra key', () => {
  const r = parseLayout(serializeLayout({ gridSize: 50, shapes: [] }))
  expect(r).toEqual({ ok: true, doc: { gridSize: 50, shapes: [] } })
})

test('unknown fields survive import and export', () => {
  const text = JSON.stringify({
    ...header,
    version: 2,
    futureDocField: 1,
    shapes: [{ ...validShape, role: 'room', doorways: [1] }],
  })
  const r = parseLayout(text)
  expect(r.ok).toBe(true)
  if (!r.ok) return
  const out = JSON.parse(serializeLayout(r.doc))
  expect(out.futureDocField).toBe(1)
  expect(out.shapes[0].doorways).toEqual([1])
  expect(out.shapes[0].role).toBe('room')
})

test('fills defaults for optional fields', () => {
  const r = parseLayout(JSON.stringify({ ...header, shapes: [validShape] }))
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(r.doc.shapes[0].role).toBe('block')
  expect(r.doc.shapes[0].color).toBe('#8fa3bf')
})

test('rejects text that is not JSON', () => {
  const r = parseLayout('not json')
  expect(r.ok).toBe(false)
  if (!r.ok) expect(r.error).toMatch(/JSON/)
})

test('rejects JSON that is not an object', () => {
  expect(parseLayout('[1,2]').ok).toBe(false)
  expect(parseLayout('null').ok).toBe(false)
})

test('rejects a foreign format', () => {
  const r = parseLayout('{"format":"other"}')
  expect(r.ok).toBe(false)
  if (!r.ok) expect(r.error).toContain('format')
})

test('rejects a shape with too few points and names it', () => {
  const r = parseLayout(
    JSON.stringify({
      ...header,
      shapes: [
        validShape,
        {
          ...validShape,
          footprint: [
            [0, 0],
            [1, 1],
          ],
        },
      ],
    }),
  )
  expect(r.ok).toBe(false)
  if (!r.ok) expect(r.error).toContain('shapes[1].footprint')
})

test('rejects non-numeric coordinates and non-finite numbers', () => {
  const bad = (shape: unknown) => parseLayout(JSON.stringify({ ...header, shapes: [shape] })).ok
  expect(bad({ ...validShape, position: ['a', 0] })).toBe(false)
  expect(bad({ ...validShape, height: 'tall' })).toBe(false)
  expect(bad({ ...validShape, height: null })).toBe(false)
  expect(bad({ ...validShape, footprint: [[0, 0], [1], [2, 2]] })).toBe(false)
})

test('rejects a missing or invalid grid size', () => {
  expect(parseLayout(JSON.stringify({ ...header, gridSize: 0, shapes: [] })).ok).toBe(false)
  expect(parseLayout(JSON.stringify({ format: 'greybox-layout', version: 1, shapes: [] })).ok).toBe(
    false,
  )
})

test('rejects duplicate shape ids', () => {
  const r = parseLayout(JSON.stringify({ ...header, shapes: [validShape, validShape] }))
  expect(r.ok).toBe(false)
  if (!r.ok) expect(r.error).toContain('s_1')
})

// --- Final review fixes ---

test('rejects a file whose units are not centimeters', () => {
  const r = parseLayout(JSON.stringify({ ...header, units: 'm', shapes: [validShape] }))
  expect(r.ok).toBe(false)
  if (!r.ok) expect(r.error).toContain('units')
})

test('recentres an off-centre footprint on import without moving the shape in the world', () => {
  const offCentre = {
    ...validShape,
    position: [1000, 500],
    rotation: 90,
    footprint: [
      [0, 0],
      [400, 0],
      [400, 200],
      [0, 200],
    ],
  }
  const r = parseLayout(JSON.stringify({ ...header, shapes: [offCentre] }))
  expect(r.ok).toBe(true)
  if (!r.ok) return
  const shape = r.doc.shapes[0]
  expect(shape.footprint).toEqual([
    [-200, -100],
    [200, -100],
    [200, 100],
    [-200, 100],
  ])
  // Local centre (200,100) rotated 90° clockwise is (-100,200); the origin moves there.
  expect(shape.position).toEqual([900, 700])
})

test('rejects a footprint that crosses itself or has no area', () => {
  const bowTie = {
    ...validShape,
    footprint: [
      [0, 0],
      [100, 100],
      [100, 0],
      [0, 100],
    ],
  }
  const flat = {
    ...validShape,
    footprint: [
      [0, 0],
      [100, 0],
      [200, 0],
    ],
  }
  const a = parseLayout(JSON.stringify({ ...header, shapes: [bowTie] }))
  const b = parseLayout(JSON.stringify({ ...header, shapes: [flat] }))
  expect(a.ok).toBe(false)
  expect(b.ok).toBe(false)
  if (!a.ok) expect(a.error).toContain('shapes[0].footprint')
})
