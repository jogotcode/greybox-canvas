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
  expect(json).toMatchObject({ format: 'greybox-layout', version: 5, units: 'cm', gridSize: 50 })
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

// --- Version 2: labels and rooms ---

const header2 = { ...header, version: 2 }
const tallLabel = { id: 'l_t', name: 'tall wall', height: 500 }
const square = [
  [-50, -50],
  [50, -50],
  [50, 50],
  [-50, 50],
]
const boxShape = { ...validShape, footprint: square }
const file = (extra: Record<string, unknown>) => parseLayout(JSON.stringify({ ...header2, ...extra }))

const roomDoc: LayoutDocument = {
  gridSize: 100,
  labels: [tallLabel],
  shapes: [
    {
      id: 's_room',
      role: 'room',
      room: { wallThickness: 25 },
      label: 'l_t',
      position: [0, 0],
      rotation: 0,
      footprint: square as [number, number][],
      height: 500,
      elevation: 0,
      color: '#8fa3bf',
    },
  ],
}

test('serialize writes version 2 with labels, label links and room settings', () => {
  const json = JSON.parse(serializeLayout(roomDoc))
  expect(json.version).toBe(5)
  expect(json.labels).toEqual([tallLabel])
  expect(json.shapes[0].label).toBe('l_t')
  expect(json.shapes[0].room).toEqual({ wallThickness: 25 })
  expect(Object.keys(json)).toEqual(['format', 'version', 'units', 'gridSize', 'labels', 'shapes'])
})

test('a document with no labels writes no labels key', () => {
  expect('labels' in JSON.parse(serializeLayout({ gridSize: 50, shapes: [] }))).toBe(false)
})

test('a shape label writes its outline and height but no width or depth', () => {
  const json = JSON.parse(
    serializeLayout({
      gridSize: 100,
      shapes: [],
      labels: [{ id: 'l_p', name: 'pillar', footprint: square as [number, number][], height: 400 }],
    }),
  )
  expect(json.labels[0]).toEqual({ id: 'l_p', name: 'pillar', footprint: square, height: 400 })
})

test('round trip keeps labels and rooms', () => {
  const r = parseLayout(serializeLayout(roomDoc))
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(r.doc.labels).toEqual([tallLabel])
  expect(r.doc.shapes[0]).toMatchObject({ label: 'l_t', role: 'room', room: { wallThickness: 25 } })
})

test('a version 1 file still loads', () => {
  const r = parseLayout(JSON.stringify({ ...header, shapes: [boxShape] }))
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect('labels' in r.doc).toBe(false)
  expect('label' in r.doc.shapes[0]).toBe(false)
  expect('room' in r.doc.shapes[0]).toBe(false)
})

test("a label's unknown fields survive", () => {
  const r = file({ labels: [{ ...tallLabel, tint: 'red' }], shapes: [] })
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(JSON.parse(serializeLayout(r.doc)).labels[0].tint).toBe('red')
})

test("a shape label's outline is centred on import", () => {
  const r = file({
    labels: [
      {
        id: 'l_p',
        name: 'pillar',
        height: 400,
        footprint: [
          [0, 0],
          [100, 0],
          [100, 100],
          [0, 100],
        ],
      },
    ],
    shapes: [],
  })
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(r.doc.labels![0].footprint).toEqual(square)
})

test('a shape that disagrees with its label is brought into line', () => {
  const r = file({ labels: [tallLabel], shapes: [{ ...boxShape, label: 'l_t' }] })
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(r.doc.shapes[0].height).toBe(500)
  expect(r.doc.shapes[0].label).toBe('l_t')
})

test('a room with no room object gets the default thickness', () => {
  const r = file({ shapes: [{ ...boxShape, role: 'room' }] })
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(r.doc.shapes[0].room).toEqual({ wallThickness: 20 })
})

test('a room object on a block is dropped', () => {
  const r = file({ shapes: [{ ...boxShape, room: { wallThickness: 20 } }] })
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect('room' in r.doc.shapes[0]).toBe(false)
})

const rejected = (extra: Record<string, unknown>): string => {
  const r = file(extra)
  expect(r.ok).toBe(false)
  return r.ok ? '' : r.error
}

test('rejects a duplicate label id', () => {
  expect(
    rejected({ labels: [tallLabel, { ...tallLabel, name: 'other' }], shapes: [] }),
  ).toContain('labels[1]')
})

test('rejects a duplicate label name ignoring case', () => {
  expect(
    rejected({ labels: [tallLabel, { id: 'l_2', name: 'Tall Wall', height: 1 }], shapes: [] }),
  ).toContain('labels[1]')
})

test('rejects an empty label name', () => {
  expect(rejected({ labels: [{ id: 'l_1', name: '  ', height: 5 }], shapes: [] })).toContain(
    'labels[0]',
  )
  expect(rejected({ labels: [{ id: 'l_1', height: 5 }], shapes: [] })).toContain('labels[0]')
})

test('rejects a label called room', () => {
  expect(rejected({ labels: [{ id: 'l_1', name: 'Room', height: 5 }], shapes: [] })).toContain(
    'labels[0]',
  )
})

test('rejects a measurement label with no values', () => {
  expect(rejected({ labels: [{ id: 'l_1', name: 'x' }], shapes: [] })).toContain('labels[0]')
})

test('rejects a measurement under 1 or not a number', () => {
  expect(rejected({ labels: [{ id: 'l_1', name: 'x', width: 0 }], shapes: [] })).toContain('labels[0]')
  expect(rejected({ labels: [{ id: 'l_1', name: 'x', height: 'tall' }], shapes: [] })).toContain(
    'labels[0]',
  )
})

test('rejects a shape label whose outline crosses itself', () => {
  expect(
    rejected({
      labels: [
        {
          id: 'l_1',
          name: 'x',
          height: 100,
          footprint: [
            [0, 0],
            [100, 100],
            [100, 0],
            [0, 100],
          ],
        },
      ],
      shapes: [],
    }),
  ).toContain('labels[0].footprint')
})

test('rejects labels that is not a list', () => {
  expect(rejected({ labels: {}, shapes: [] })).toContain('labels')
})

test('rejects a shape whose label is not in the file', () => {
  expect(rejected({ shapes: [{ ...boxShape, label: 'l_missing' }] })).toContain('shapes[0].label')
})

test('rejects a wall thickness that is not positive', () => {
  expect(
    rejected({ shapes: [{ ...boxShape, role: 'room', room: { wallThickness: 0 } }] }),
  ).toContain('shapes[0].room')
  expect(rejected({ shapes: [{ ...boxShape, role: 'room', room: 'thick' }] })).toContain(
    'shapes[0].room',
  )
})

test('rejects a room whose walls do not fit, naming the shape', () => {
  const thin = {
    ...boxShape,
    role: 'room',
    footprint: [
      [-50, -15],
      [50, -15],
      [50, 15],
      [-50, 15],
    ],
  }
  expect(rejected({ shapes: [thin] })).toContain('shapes[0]')
})

test('rejects a room that its label makes too low', () => {
  const low = { id: 'l_low', name: 'low', height: 30 }
  expect(
    rejected({ labels: [low], shapes: [{ ...boxShape, role: 'room', label: 'l_low' }] }),
  ).toContain('shapes[0]')
})

// --- Final review fixes ---

test('rejects a wall thickness under 1 cm', () => {
  expect(
    rejected({ shapes: [{ ...boxShape, role: 'room', room: { wallThickness: 0.5 } }] }),
  ).toContain('shapes[0]')
})

// --- Version 3: grids ---

const header3 = { ...header, version: 3 }
const g1 = { id: 'g_1', name: 'Level 1', height: 300 }
const file3 = (extra: Record<string, unknown>) => parseLayout(JSON.stringify({ ...header3, ...extra }))
const rejected3 = (extra: Record<string, unknown>): string => {
  const r = file3(extra)
  expect(r.ok).toBe(false)
  return r.ok ? '' : r.error
}

const gridDoc: LayoutDocument = {
  gridSize: 100,
  grids: [g1],
  activeGrid: 'g_1',
  shapes: [
    {
      id: 's_up',
      role: 'block',
      grid: 'g_1',
      position: [0, 0],
      rotation: 0,
      footprint: square as [number, number][],
      height: 300,
      elevation: 350,
      color: '#8fa3bf',
    },
  ],
}

test('serialize writes version 3 with grids, the active grid and shape links', () => {
  const json = JSON.parse(serializeLayout(gridDoc))
  expect(json.version).toBe(5)
  expect(json.grids).toEqual([g1])
  expect(json.activeGrid).toBe('g_1')
  expect(json.shapes[0].grid).toBe('g_1')
  expect(json.shapes[0].elevation).toBe(350)
  expect(Object.keys(json)).toEqual([
    'format',
    'version',
    'units',
    'gridSize',
    'grids',
    'activeGrid',
    'shapes',
  ])
})

test('a layout with only Ground writes none of the grid keys', () => {
  const json = JSON.parse(serializeLayout(doc))
  expect('grids' in json).toBe(false)
  expect('activeGrid' in json).toBe(false)
  expect('grid' in json.shapes[0]).toBe(false)
})

test('round trip keeps grids, the active grid and shape links', () => {
  const r = parseLayout(serializeLayout(gridDoc))
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(r.doc.grids).toEqual([g1])
  expect(r.doc.activeGrid).toBe('g_1')
  expect(r.doc.shapes[0].grid).toBe('g_1')
  expect(r.doc.shapes[0].elevation).toBe(350)
})

test('a version 2 file loads with every shape on Ground', () => {
  const r = parseLayout(JSON.stringify({ ...header2, shapes: [{ ...boxShape, elevation: 120 }] }))
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect('grids' in r.doc).toBe(false)
  expect('activeGrid' in r.doc).toBe(false)
  expect('grid' in r.doc.shapes[0]).toBe(false)
  expect(r.doc.shapes[0].elevation).toBe(120)
})

test("a grid's unknown fields survive", () => {
  const r = file3({ grids: [{ ...g1, tint: 'red' }], shapes: [] })
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(JSON.parse(serializeLayout(r.doc)).grids[0].tint).toBe('red')
})

test('an unknown active grid becomes Ground', () => {
  const r = file3({ grids: [g1], activeGrid: 'gone', shapes: [] })
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect('activeGrid' in r.doc).toBe(false)
  const odd = file3({ grids: [g1], activeGrid: 7, shapes: [] })
  expect(odd.ok && !('activeGrid' in odd.doc)).toBe(true)
})

test('a grid height is read as written', () => {
  const r = file3({ grids: [{ ...g1, height: 300.04 }], shapes: [] })
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(r.doc.grids![0].height).toBe(300.04)
})

test('elevations are not changed on import', () => {
  const r = file3({ grids: [g1], shapes: [{ ...boxShape, grid: 'g_1', elevation: 12 }] })
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(r.doc.shapes[0].elevation).toBe(12)
  expect(r.doc.shapes[0].grid).toBe('g_1')
})

test('rejects a repeated grid id', () => {
  expect(
    rejected3({ grids: [g1, { id: 'g_1', name: 'Other', height: 600 }], shapes: [] }),
  ).toContain('grids[1]')
})

test('rejects a repeated grid name ignoring case', () => {
  expect(
    rejected3({ grids: [g1, { id: 'g_2', name: 'LEVEL 1', height: 600 }], shapes: [] }),
  ).toContain('grids[1]')
})

test('rejects an empty grid name and a name of ground', () => {
  expect(rejected3({ grids: [{ ...g1, name: ' ' }], shapes: [] })).toContain('grids[0]')
  expect(rejected3({ grids: [{ ...g1, name: 'Ground' }], shapes: [] })).toContain('grids[0]')
  expect(rejected3({ grids: [{ id: 'g_1', height: 300 }], shapes: [] })).toContain('grids[0]')
})

test('rejects a grid height that is not a number', () => {
  expect(rejected3({ grids: [{ ...g1, height: 'high' }], shapes: [] })).toContain('grids[0]')
})

test('repeated and zero heights are accepted', () => {
  // Both arise honestly: a grid on top of a 300 cm wall shares Level 1's height.
  expect(file3({ grids: [g1, { id: 'g_2', name: 'Other', height: 300 }], shapes: [] }).ok).toBe(true)
  expect(file3({ grids: [{ ...g1, height: 0 }], shapes: [] }).ok).toBe(true)
})

test('rejects grids that is not a list', () => {
  expect(rejected3({ grids: {}, shapes: [] })).toContain('grids')
})

test('rejects a shape whose grid is not in the file', () => {
  expect(rejected3({ grids: [g1], shapes: [{ ...boxShape, grid: 'g_9' }] })).toContain(
    'shapes[0].grid',
  )
  expect(rejected3({ shapes: [{ ...boxShape, grid: 5 }] })).toContain('shapes[0].grid')
})

// --- Version 4: relative grids ---

const header4 = { ...header, version: 4 }
const crateShape = { ...boxShape, id: 's_crate', height: 100 }
const topGrid = { id: 'g_t', name: 'Top of Crate', height: 100, on: 's_crate' }
const file4 = (extra: Record<string, unknown>) => parseLayout(JSON.stringify({ ...header4, ...extra }))
const rejected4 = (extra: Record<string, unknown>): string => {
  const r = file4(extra)
  expect(r.ok).toBe(false)
  return r.ok ? '' : r.error
}

test("serialize writes version 5 and a relative grid's link", () => {
  const r = file4({ grids: [topGrid], shapes: [crateShape] })
  expect(r.ok).toBe(true)
  if (!r.ok) return
  const json = JSON.parse(serializeLayout(r.doc))
  expect(json.version).toBe(5)
  expect(json.grids[0]).toEqual(topGrid)
  expect(Object.keys(json.grids[0])).toEqual(['id', 'name', 'height', 'on'])
})

test('round trip keeps the link', () => {
  const first = file4({ grids: [topGrid], shapes: [crateShape] })
  expect(first.ok).toBe(true)
  if (!first.ok) return
  const again = parseLayout(serializeLayout(first.doc))
  expect(again.ok && again.doc.grids![0].on).toBe('s_crate')
})

test('a version 3 file still loads', () => {
  const r = file3({ grids: [g1], shapes: [{ ...boxShape, grid: 'g_1' }] })
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect('on' in r.doc.grids![0]).toBe(false)
})

test("a relative grid's height is set to its shape's top", () => {
  const r = file4({ grids: [{ ...topGrid, height: 250 }], shapes: [crateShape] })
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(r.doc.grids![0].height).toBe(100)
})

test('that repair does not move shapes', () => {
  const r = file4({
    grids: [{ ...topGrid, height: 250 }],
    shapes: [crateShape, { ...boxShape, id: 's_on', grid: 'g_t', elevation: 250 }],
  })
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(r.doc.shapes[1].elevation).toBe(250)
})

test('rejects an on that names no shape', () => {
  expect(rejected4({ grids: [topGrid], shapes: [] })).toContain('grids[0].on')
  expect(rejected4({ grids: [{ ...topGrid, on: 7 }], shapes: [crateShape] })).toContain(
    'grids[0].on',
  )
})

test('rejects two grids on the same shape', () => {
  expect(
    rejected4({
      grids: [topGrid, { ...topGrid, id: 'g_t2', name: 'Other top' }],
      shapes: [crateShape],
    }),
  ).toContain('grids[1].on')
})

test('rejects a loop', () => {
  expect(
    rejected4({ grids: [topGrid], shapes: [{ ...crateShape, grid: 'g_t', elevation: 100 }] }),
  ).toContain('grids[0]')
})

test('rejects a loop through two grids', () => {
  const a = { ...crateShape, id: 's_a', grid: 'g_on_b' }
  const b = { ...crateShape, id: 's_b', grid: 'g_on_a' }
  expect(
    rejected4({
      grids: [
        { id: 'g_on_a', name: 'On A', height: 100, on: 's_a' },
        { id: 'g_on_b', name: 'On B', height: 100, on: 's_b' },
      ],
      shapes: [a, b],
    }),
  ).toContain('grids[')
})

test('rejects a grid whose id is ground', () => {
  expect(rejected4({ grids: [{ ...g1, id: 'ground' }], shapes: [] })).toContain('grids[0].id')
})

test('reads a shape that says grid "ground" as on Ground', () => {
  const r = file4({ shapes: [{ ...boxShape, grid: 'ground' }] })
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect('grid' in r.doc.shapes[0]).toBe(false)
})

test('a grid far from the ground is read as written', () => {
  // The limit is on typing a height. A grid on top of a tall stack can honestly be beyond it,
  // and a layout the editor made must always load.
  const r = file4({ grids: [{ ...g1, height: 2e6 }], shapes: [] })
  expect(r.ok && r.doc.grids![0].height).toBe(2e6)
})

// --- Version 5: zones ---

const header5 = { ...header, version: 5 }
const file5 = (extra: Record<string, unknown>) => parseLayout(JSON.stringify({ ...header5, ...extra }))
const rejected5 = (extra: Record<string, unknown>): string => {
  const r = file5(extra)
  expect(r.ok).toBe(false)
  return r.ok ? '' : r.error
}
const hall = { id: 'z_hall', name: 'Hallway' }
const arena = { id: 'z_arena', name: 'Boss arena' }

test('zones, the active zone, hidden zones and shape zones survive a round trip', () => {
  const r = file5({
    zones: [hall, arena],
    activeZone: 'z_hall',
    hiddenZones: ['world'],
    shapes: [
      { ...boxShape, id: 's_a' },
      { ...boxShape, id: 's_b', zone: 'z_hall' },
      { ...boxShape, id: 's_c', zone: 'z_arena' },
    ],
  })
  expect(r.ok).toBe(true)
  if (!r.ok) return
  // Read as zones, not carried as fields this editor does not know.
  expect(r.doc.zones).toEqual([hall, arena])
  expect(r.doc.shapes[1].zone).toBe('z_hall')
  expect(r.doc.extra).toBeUndefined()
  const json = JSON.parse(serializeLayout(r.doc))
  expect(json.version).toBe(5)
  expect(json.zones).toEqual([hall, arena])
  expect(json.activeZone).toBe('z_hall')
  expect(json.hiddenZones).toEqual(['world'])
  expect(json.shapes.map((sh: { zone?: string }) => sh.zone)).toEqual([undefined, 'z_hall', 'z_arena'])
  const again = parseLayout(serializeLayout(r.doc))
  expect(again.ok && again.doc).toEqual(r.doc)
})

test('a layout with no zones writes none of the zone keys', () => {
  const r = file5({ shapes: [boxShape] })
  expect(r.ok).toBe(true)
  if (!r.ok) return
  const json = JSON.parse(serializeLayout(r.doc))
  expect('zones' in json || 'activeZone' in json || 'hiddenZones' in json).toBe(false)
  expect('zone' in json.shapes[0]).toBe(false)
})

test('a version 4 file opens with every shape in World', () => {
  const r = file4({ shapes: [boxShape] })
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(r.doc.zones).toBeUndefined()
  expect(r.doc.shapes[0].zone).toBeUndefined()
})

test('zone import checks name the item', () => {
  expect(rejected5({ zones: 'x', shapes: [] })).toContain('zones must be a list')
  expect(rejected5({ zones: [{ id: '', name: 'A' }], shapes: [] })).toContain('zones[0].id')
  expect(rejected5({ zones: [{ id: 'world', name: 'A' }], shapes: [] })).toContain('zones[0].id')
  expect(rejected5({ zones: [hall, { ...hall }], shapes: [] })).toContain('zones[1].id')
  expect(rejected5({ zones: [hall, { id: 'z_2', name: 'hallway' }], shapes: [] })).toContain('zones[1].name')
  expect(rejected5({ zones: [{ id: 'z_w', name: 'World' }], shapes: [] })).toContain('zones[0].name')
  expect(rejected5({ zones: [hall], shapes: [{ ...boxShape, zone: 'z_nope' }] })).toContain('shapes[0].zone')
  expect(rejected5({ zones: [hall], activeZone: 'z_nope', shapes: [] })).toContain('activeZone')
})

test('zone import repairs: an unknown hidden zone is dropped, a hidden active zone is shown', () => {
  const r = file5({ zones: [hall], activeZone: 'z_hall', hiddenZones: ['z_hall', 'z_gone', 'world'], shapes: [] })
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(r.doc.hiddenZones).toEqual(['world'])
  expect(r.doc.activeZone).toBe('z_hall')
})

test('a zone keeps fields this editor does not know', () => {
  const r = file5({ zones: [{ ...hall, dataLayerAsset: '/Game/DL_Hallway' }], shapes: [] })
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(JSON.parse(serializeLayout(r.doc)).zones[0].dataLayerAsset).toBe('/Game/DL_Hallway')
})
