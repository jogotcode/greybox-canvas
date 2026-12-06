import { expect, test } from 'vitest'
import {
  GROUND,
  activeGrid,
  activeShapes,
  allGrids,
  defaultNewHeight,
  baseGridOf,
  dimmedShapes,
  gridById,
  gridChoices,
  gridHeightProblem,
  gridIdOf,
  gridNameProblem,
  gridOn,
  visibleShapesOn,
  moveShapesToGrid,
  nextLevelName,
  plainGrids,
  resolveActive,
  roundHeight,
  settleTopGrids,
  stepTarget,
  supportName,
  topGridName,
  topOf,
  withActiveGrid,
  withGridHeight,
  withoutGrid,
  wouldLoop,
} from './grids'
import type { GridDef, LayoutDocument, Shape } from './types'

const l1: GridDef = { id: 'g_1', name: 'Level 1', height: 300 }
const roof: GridDef = { id: 'g_2', name: 'Roof', height: 600 }
const base: GridDef = { id: 'g_b', name: 'Basement', height: -300 }
const ALL = [l1, roof, base]

const shape = (over: Partial<Shape>): Shape => ({
  id: 's',
  role: 'block',
  position: [0, 0],
  rotation: 0,
  footprint: [
    [-50, -50],
    [50, -50],
    [50, 50],
    [-50, 50],
  ],
  height: 300,
  elevation: 0,
  color: '#8fa3bf',
  ...over,
})
const doc = (shapes: Shape[], grids: GridDef[] = ALL, active?: string): LayoutDocument => ({
  gridSize: 100,
  shapes,
  ...(grids.length > 0 ? { grids } : {}),
  ...(active !== undefined ? { activeGrid: active } : {}),
})
const d = doc([])
const ids = (shapes: Shape[]) => shapes.map((sh) => sh.id)

test('lists Ground and the grids highest first', () => {
  expect(allGrids(d).map((g) => g.name)).toEqual(['Roof', 'Level 1', 'Ground', 'Basement'])
})

test('a layout with no grids has only Ground', () => {
  expect(allGrids({ gridSize: 100, shapes: [] })).toEqual([GROUND])
})

test('ties keep the order in the layout', () => {
  const tied = doc([], [
    { id: 'a', name: 'A', height: 300 },
    { id: 'b', name: 'B', height: 300 },
  ])
  expect(allGrids(tied).map((g) => g.id)).toEqual(['a', 'b', 'ground'])
})

test('finds grids by id, Ground included', () => {
  expect(gridById(d, 'ground')).toBe(GROUND)
  expect(gridById(d, 'g_2')).toBe(roof)
  expect(gridById(d, 'nope')).toBeUndefined()
})

test('a shape with no grid is on Ground', () => {
  expect(gridIdOf(shape({}))).toBe('ground')
  expect(gridIdOf(shape({ grid: 'g_1' }))).toBe('g_1')
})

test('the active grid defaults to Ground', () => {
  expect(activeGrid(d)).toBe(GROUND)
  expect(activeGrid(doc([], ALL, 'g_1'))).toBe(l1)
  expect(activeGrid(doc([], ALL, 'gone'))).toBe(GROUND)
})

test('above and below go by height', () => {
  const on = (id: string) => doc([], ALL, id)
  expect(stepTarget(on('g_1'), -1)).toBe(GROUND)
  expect(stepTarget(d, -1)).toBe(base)
  expect(stepTarget(on('g_b'), -1)).toBeUndefined()
  expect(stepTarget(on('g_1'), 1)).toBe(roof)
  expect(stepTarget(on('g_2'), 1)).toBeUndefined()
})

const spread = [
  shape({ id: 'a' }),
  shape({ id: 'b', grid: 'g_1', elevation: 300 }),
  shape({ id: 'c', grid: 'g_2', elevation: 600 }),
  shape({ id: 'e', grid: 'g_b', elevation: -300 }),
]

test("the active grid's shapes and the dimmed ones", () => {
  const onRoof = doc(spread, ALL, 'g_2')
  expect(ids(activeShapes(onRoof))).toEqual(['c'])
  expect(ids(dimmedShapes(onRoof))).toEqual(['b'])
  const onGround = doc(spread)
  expect(ids(activeShapes(onGround))).toEqual(['a'])
  expect(ids(dimmedShapes(onGround))).toEqual(['e'])
})

test('nothing is dimmed under the lowest grid', () => {
  expect(dimmedShapes(doc(spread, ALL, 'g_b'))).toEqual([])
})

test('name rules', () => {
  expect(gridNameProblem('  ', ALL)).toBe('A grid needs a name.')
  expect(gridNameProblem(' GROUND ', ALL)).toBe('Ground is built in. Pick another name.')
  expect(gridNameProblem('level 1', ALL)).toBe('There is already a grid called level 1.')
  expect(gridNameProblem('Level 1', ALL, 'g_1')).toBeNull()
  expect(gridNameProblem('Attic', ALL)).toBeNull()
})

test('height rules', () => {
  expect(gridHeightProblem(NaN, ALL)).toBe('A grid height must be a number of cm.')
  expect(gridHeightProblem(0, ALL)).toBe('Ground is already at 0. Pick another height.')
  expect(gridHeightProblem(600, ALL)).toBe('Roof is already at 600 cm. Pick another height.')
  expect(gridHeightProblem(600, ALL, 'g_2')).toBeNull()
  expect(gridHeightProblem(450, ALL)).toBeNull()
  expect(gridHeightProblem(300.04, ALL)).toBe('Level 1 is already at 300 cm. Pick another height.')
  expect(gridHeightProblem(0.04, ALL)).toBe('Ground is already at 0. Pick another height.')
})

test('heights round to a tenth', () => {
  expect(roundHeight(300.04)).toBe(300)
  expect(roundHeight(12.36)).toBe(12.4)
  expect(Object.is(roundHeight(-0.04), 0)).toBe(true)
})

test('the next level name is the lowest free one', () => {
  expect(nextLevelName([])).toBe('Level 1')
  expect(nextLevelName([l1, { id: 'x', name: 'Level 3', height: 900 }])).toBe('Level 2')
  expect(nextLevelName([l1, { id: 'x', name: 'LEVEL 2', height: 900 }])).toBe('Level 3')
})

test('a new grid defaults to 300 above the highest', () => {
  expect(defaultNewHeight([])).toBe(300)
  expect(defaultNewHeight(ALL)).toBe(900)
  expect(defaultNewHeight([base])).toBe(300)
})

test('withActiveGrid leaves the key out for Ground', () => {
  expect('activeGrid' in withActiveGrid(doc([], ALL, 'g_1'), 'ground')).toBe(false)
  expect(withActiveGrid(d, 'g_1').activeGrid).toBe('g_1')
})

test('resolveActive keeps a grid that still exists', () => {
  expect(resolveActive(d, l1)).toBe('g_1')
  expect(resolveActive(d, GROUND)).toBe('ground')
})

test('resolveActive falls to the next grid below', () => {
  const two = doc([], [roof, base])
  const gone = (height: number): GridDef => ({ id: 'gone', name: 'Gone', height })
  expect(resolveActive(two, l1)).toBe('ground')
  expect(resolveActive(two, gone(700))).toBe('g_2')
  expect(resolveActive(two, gone(-100))).toBe('g_b')
  expect(resolveActive(two, gone(-900))).toBe('ground')
})

test("changing a grid's height moves its shapes and no others", () => {
  const onGround = shape({ id: 'g' })
  const out = withGridHeight(
    doc([
      shape({ id: 'x', grid: 'g_1', elevation: 300 }),
      shape({ id: 'y', grid: 'g_1', elevation: 350 }),
      onGround,
    ]),
    'g_1',
    400,
  )
  expect(out.grids!.find((g) => g.id === 'g_1')!.height).toBe(400)
  expect(out.shapes[0].elevation).toBe(400)
  expect(out.shapes[1].elevation).toBe(450)
  expect(out.shapes[2]).toBe(onGround)
})

test('the offset survives without float noise', () => {
  const start = doc([shape({ grid: 'g_1', elevation: 300.1 })], [{ ...l1, height: 300.1 }])
  expect(withGridHeight(start, 'g_1', 300.3).shapes[0].elevation).toBe(300.3)
})

test('moving a shape to another grid keeps its height above its grid', () => {
  const start = doc([shape({ grid: 'g_1', elevation: 350 })])
  const up = moveShapesToGrid(start, ['s'], 'g_2')
  expect(up.shapes[0].grid).toBe('g_2')
  expect(up.shapes[0].elevation).toBe(650)
  const down = moveShapesToGrid(start, ['s'], 'ground')
  expect('grid' in down.shapes[0]).toBe(false)
  expect(down.shapes[0].elevation).toBe(50)
})

test('moving ignores ids that are not in the layout', () => {
  const start = doc([shape({})])
  expect(moveShapesToGrid(start, ['nope'], 'g_2')).toEqual(start)
})

test('withoutGrid removes the grid and its shapes', () => {
  const out = withoutGrid(
    doc([
      shape({ id: 'x', grid: 'g_1' }),
      shape({ id: 'y', grid: 'g_1' }),
      shape({ id: 'z' }),
      shape({ id: 'w', grid: 'g_2' }),
    ]),
    'g_1',
  )
  expect(out.removed).toBe(2)
  expect(ids(out.doc.shapes)).toEqual(['z', 'w'])
  expect(out.doc.grids).toHaveLength(2)
})

test('removing the last grid leaves no grids key', () => {
  expect('grids' in withoutGrid(doc([], [l1]), 'g_1').doc).toBe(false)
})

test('removing the active grid falls to the one below', () => {
  const fromL1 = withoutGrid(doc([], ALL, 'g_1'), 'g_1').doc
  expect(activeGrid(fromL1)).toBe(GROUND)
  expect('activeGrid' in fromL1).toBe(false)
  expect(activeGrid(withoutGrid(doc([], ALL, 'g_2'), 'g_2').doc)).toBe(l1)
})

test('removing another grid leaves the active one alone', () => {
  expect(withoutGrid(doc([], ALL, 'g_1'), 'g_2').doc.activeGrid).toBe('g_1')
})

// --- Relative grids ---

const crate = shape({ id: 'crate', name: 'Crate', height: 100 })
const top: GridDef = { id: 'g_t', name: 'Top of Crate', height: 100, on: 'crate' }
const WITH_TOP = [...ALL, top]
const gridOf = (layout: LayoutDocument, id: string) => layout.grids!.find((g) => g.id === id)!
const shapeOf = (layout: LayoutDocument, id: string) => layout.shapes.find((sh) => sh.id === id)!

test("a shape's top is its elevation plus its height", () => {
  expect(topOf({ elevation: 300, height: 120.5 })).toBe(420.5)
  expect(topOf({ elevation: 0.1, height: 0.2 })).toBe(0.3)
})

test('finds the relative grid built on a shape', () => {
  const layout = doc([crate, shape({ id: 'other' })], WITH_TOP)
  expect(gridOn(layout, 'crate')).toBe(top)
  expect(gridOn(layout, 'other')).toBeUndefined()
})

test('plain grids leave relative ones out', () => {
  expect(plainGrids(doc([crate], WITH_TOP)).map((g) => g.name)).toEqual([
    'Roof',
    'Level 1',
    'Ground',
    'Basement',
  ])
})

test('the base of a relative grid is the grid its shape is on', () => {
  expect(baseGridOf(doc([{ ...crate, grid: 'g_1' }], WITH_TOP), top)).toBe(l1)
  expect(baseGridOf(doc([crate], WITH_TOP), top)).toBe(GROUND)
  expect(baseGridOf(doc([], WITH_TOP), top)).toBeUndefined()
  expect(baseGridOf(doc([crate], WITH_TOP), l1)).toBeUndefined()
})

test('on a relative grid the dimmed shapes are those of its base grid', () => {
  const layout = doc(
    [
      crate,
      shape({ id: 'neighbour' }),
      shape({ id: 'onTop', grid: 'g_t', elevation: 100 }),
      shape({ id: 'cellar', grid: 'g_b', elevation: -300 }),
    ],
    WITH_TOP,
    'g_t',
  )
  expect(ids(activeShapes(layout))).toEqual(['onTop'])
  expect(ids(dimmedShapes(layout))).toEqual(['crate', 'neighbour'])
})

test('a plain grid never dims a relative grid', () => {
  const layout = doc(
    [crate, shape({ id: 'onTop', grid: 'g_t', elevation: 100 })],
    WITH_TOP,
    'g_1',
  )
  expect(ids(dimmedShapes(layout))).toEqual(['crate'])
})

test('Page keys step through plain grids only', () => {
  expect(stepTarget(doc([crate], WITH_TOP), 1)).toBe(l1)
  expect(stepTarget(doc([crate], WITH_TOP, 'g_1'), -1)).toBe(GROUND)
})

test('from a relative grid, down goes to its base', () => {
  expect(stepTarget(doc([crate], WITH_TOP, 'g_t'), -1)).toBe(GROUND)
  expect(stepTarget(doc([{ ...crate, grid: 'g_1', elevation: 300 }], WITH_TOP, 'g_t'), -1)).toBe(l1)
})

test('from a relative grid, up goes to the plain grid at or above it', () => {
  const at = (height: number) => doc([crate], [...ALL, { ...top, height }], 'g_t')
  expect(stepTarget(at(100), 1)).toBe(l1)
  expect(stepTarget(at(300), 1)).toBe(l1)
  expect(stepTarget(at(700), 1)).toBeUndefined()
})

test("the top grid's name comes from the shape", () => {
  expect(topGridName(crate, ALL)).toBe('Top of Crate')
  expect(topGridName(shape({}), ALL)).toBe('Top of shape')
  expect(topGridName(crate, WITH_TOP)).toBe('Top of Crate 2')
  expect(topGridName(crate, [...WITH_TOP, { id: 'x', name: 'top of crate 2', height: 5 }])).toBe(
    'Top of Crate 3',
  )
})

test('typed heights are checked against plain grids only', () => {
  expect(gridHeightProblem(100, [l1, top])).toBeNull()
  expect(gridHeightProblem(300, [l1, top])).toBe('Level 1 is already at 300 cm. Pick another height.')
})

test('typed heights have a range', () => {
  const message = 'A grid height must be between -1,000,000 and 1,000,000 cm.'
  expect(gridHeightProblem(2e6, [])).toBe(message)
  expect(gridHeightProblem(-2e6, [])).toBe(message)
  expect(gridHeightProblem(1e6, [])).toBeNull()
})

test('settling does nothing, and copies nothing, without relative grids', () => {
  const out = settleTopGrids(d)
  expect(out.doc).toBe(d)
  expect(out.detached).toEqual([])
})

test('settling moves a relative grid and its shapes to the new top', () => {
  const out = settleTopGrids(
    doc(
      [
        { ...crate, height: 150 },
        shape({ id: 'a', grid: 'g_t', elevation: 100 }),
        shape({ id: 'b', grid: 'g_t', elevation: 130 }),
      ],
      WITH_TOP,
    ),
  ).doc
  expect(gridOf(out, 'g_t').height).toBe(150)
  expect(shapeOf(out, 'a').elevation).toBe(150)
  expect(shapeOf(out, 'b').elevation).toBe(180)
})

const onA: GridDef = { id: 'g_a', name: 'Top of A', height: 100, on: 'A' }
const onB: GridDef = { id: 'g_bb', name: 'Top of B', height: 150, on: 'B' }
const chain = (grids: GridDef[], aHeight = 100) =>
  doc(
    [
      shape({ id: 'A', height: aHeight }),
      shape({ id: 'B', grid: 'g_a', elevation: 100, height: 50 }),
      shape({ id: 'C', grid: 'g_bb', elevation: 150 }),
    ],
    grids,
  )

test('settling follows a chain', () => {
  const out = settleTopGrids(chain([onA, onB], 300)).doc
  expect(gridOf(out, 'g_a').height).toBe(300)
  expect(shapeOf(out, 'B').elevation).toBe(300)
  expect(gridOf(out, 'g_bb').height).toBe(350)
  expect(shapeOf(out, 'C').elevation).toBe(350)
})

test('settling works whatever order the grids are listed in', () => {
  const out = settleTopGrids(chain([onB, onA], 300)).doc
  expect(gridOf(out, 'g_a').height).toBe(300)
  expect(shapeOf(out, 'B').elevation).toBe(300)
  expect(gridOf(out, 'g_bb').height).toBe(350)
  expect(shapeOf(out, 'C').elevation).toBe(350)
})

test('settling turns a grid whose shape is gone into an ordinary one', () => {
  const out = settleTopGrids(doc([shape({ id: 'onTop', grid: 'g_t', elevation: 100 })], WITH_TOP))
  const grid = gridOf(out.doc, 'g_t')
  expect(grid.height).toBe(100)
  expect('on' in grid).toBe(false)
  expect(shapeOf(out.doc, 'onTop').elevation).toBe(100)
  expect(out.detached.map((g) => g.id)).toEqual(['g_t'])
})

test('settling a settled layout changes nothing', () => {
  const settled = chain([onA, onB])
  expect(settleTopGrids(settled).doc).toBe(settled)
})

test('settling does not hang on a loop', () => {
  const looped = doc([{ ...crate, grid: 'g_t', elevation: 100 }], WITH_TOP)
  expect(() => settleTopGrids(looped)).not.toThrow()
})

test('moving a shape onto its own top would loop', () => {
  const layout = doc([crate], WITH_TOP)
  expect(wouldLoop(layout, 'crate', 'g_t')).toBe(true)
  expect(wouldLoop(layout, 'crate', 'g_1')).toBe(false)
  expect(wouldLoop(layout, 'crate', 'ground')).toBe(false)
})

test('a loop through a chain is caught', () => {
  const layout = chain([onA, onB])
  expect(wouldLoop(layout, 'A', 'g_bb')).toBe(true)
  expect(wouldLoop(layout, 'B', 'g_a')).toBe(false)
  expect(wouldLoop(layout, 'C', 'g_a')).toBe(false)
})

test('a vanished relative grid falls to its base', () => {
  expect(resolveActive(doc([crate]), top)).toBe('ground')
  expect(resolveActive(doc([{ ...crate, grid: 'g_1' }]), top)).toBe('g_1')
})

test('a vanished grid never falls to a relative one', () => {
  expect(resolveActive(doc([crate], [roof, base, top]), l1)).toBe('ground')
})

test('a vanished relative grid whose shape is gone too falls to the plain grid below', () => {
  expect(resolveActive(doc([]), { ...top, height: 400 })).toBe('g_1')
})

test('removing a relative grid leaves its shape and falls to its base', () => {
  const out = withoutGrid(
    doc([crate, shape({ id: 'onTop', grid: 'g_t', elevation: 100 })], WITH_TOP, 'g_t'),
    'g_t',
  )
  expect(ids(out.doc.shapes)).toEqual(['crate'])
  expect(out.removed).toBe(1)
  expect(activeGrid(out.doc)).toBe(GROUND)
})

// --- Final review fixes: relative grids ---

test('a new grid defaults to a storey above the highest plain grid, ignoring top grids', () => {
  expect(defaultNewHeight([top])).toBe(300)
  expect(defaultNewHeight([l1, { ...top, height: 750 }])).toBe(600)
})

// --- Relative grids in the object's properties ---

test('the dropdown offers world grids and relative grids apart', () => {
  const out = gridChoices(doc([crate, shape({ id: 'x' })], WITH_TOP), ['x'])
  expect(out.world.map((g) => g.name)).toEqual(['Roof', 'Level 1', 'Ground', 'Basement'])
  expect(out.relative.map((g) => g.id)).toEqual(['g_t'])
})

test('a shape is not offered its own top', () => {
  expect(gridChoices(doc([crate], WITH_TOP), ['crate']).relative).toEqual([])
})

test('a shape is not offered a grid built up from it', () => {
  const layout = chain([onA, onB])
  expect(gridChoices(layout, ['A']).relative).toEqual([])
  expect(gridChoices(layout, ['C']).relative.map((g) => g.id)).toEqual(['g_bb', 'g_a'])
})

test('one looping shape in the selection hides the grid for all', () => {
  const layout = doc([crate, shape({ id: 'x' })], WITH_TOP)
  expect(gridChoices(layout, ['crate', 'x']).relative).toEqual([])
})

test('relative grids come highest first', () => {
  const tall = shape({ id: 'tall', height: 400 })
  const onTall: GridDef = { id: 'g_tall', name: 'Top of tall', height: 400, on: 'tall' }
  const out = gridChoices(doc([crate, tall, shape({ id: 'x' })], [top, onTall]), ['x'])
  expect(out.relative.map((g) => g.id)).toEqual(['g_tall', 'g_t'])
})

test('names the shape a relative grid is on', () => {
  expect(supportName(doc([crate], WITH_TOP), top)).toBe('Crate')
  expect(supportName(doc([shape({ id: 'crate' })], WITH_TOP), top)).toBe('a shape')
  expect(supportName(doc([crate], WITH_TOP), l1)).toBeUndefined()
})

test('activeShapes and dimmedShapes leave out shapes in a hidden zone', () => {
  const sq = (id: string, extra: Partial<Shape> = {}): Shape => ({
    id, role: 'block', position: [0, 0], rotation: 0, height: 100, elevation: 0, color: '#8fa3bf',
    footprint: [[-50, -50], [50, -50], [50, 50], [-50, 50]], ...extra,
  })
  const l1 = { id: 'g_l1', name: 'Level 1', height: 300 }
  const d: LayoutDocument = {
    gridSize: 100,
    shapes: [sq('a'), sq('b', { zone: 'z_h' }), sq('c', { grid: 'g_l1' }), sq('d', { grid: 'g_l1', zone: 'z_h' })],
    grids: [l1],
    zones: [{ id: 'z_h', name: 'Hallway' }],
    hiddenZones: ['z_h'],
  }
  expect(activeShapes(d).map((sh) => sh.id)).toEqual(['a'])
  expect(activeShapes({ ...d, activeGrid: 'g_l1' }).map((sh) => sh.id)).toEqual(['c'])
  expect(dimmedShapes({ ...d, activeGrid: 'g_l1' }).map((sh) => sh.id)).toEqual(['a'])
})

// --- Zones hide shapes from the grid choices and counts (review findings) ---

const zoned = (): LayoutDocument => {
  const box = (id: string, extra: Partial<Shape> = {}): Shape => ({
    id, role: 'block', position: [0, 0], rotation: 0, height: 100, elevation: 0, color: '#8fa3bf',
    footprint: [[-50, -50], [50, -50], [50, 50], [-50, 50]], ...extra,
  })
  return {
    gridSize: 100,
    shapes: [box('crate', { zone: 'z_b' }), box('wall'), box('lamp', { zone: 'z_b' })],
    grids: [{ id: 'g_top', name: 'Top of Crate', height: 100, on: 'crate' }],
    zones: [{ id: 'z_b', name: 'Boss' }],
    hiddenZones: ['z_b'],
  }
}

test("gridChoices leaves out the top of a hidden shape", () => {
  expect(gridChoices(zoned(), ['wall']).relative).toEqual([])
  expect(gridChoices({ ...zoned(), hiddenZones: undefined }, ['wall']).relative.map((g) => g.id)).toEqual(['g_top'])
})

test('visibleShapesOn counts only the shapes that can be seen', () => {
  expect(visibleShapesOn(zoned(), 'ground').map((sh) => sh.id)).toEqual(['wall'])
})
