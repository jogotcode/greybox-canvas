import { expect, test } from 'vitest'
import {
  GROUND,
  activeGrid,
  activeShapes,
  allGrids,
  defaultNewHeight,
  dimmedShapes,
  gridAbove,
  gridBelow,
  gridById,
  gridHeightProblem,
  gridIdOf,
  gridNameProblem,
  moveShapesToGrid,
  nextLevelName,
  resolveActive,
  roundHeight,
  withActiveGrid,
  withGridHeight,
  withoutGrid,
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
  expect(gridBelow(d, 'g_1')).toBe(GROUND)
  expect(gridBelow(d, 'ground')).toBe(base)
  expect(gridBelow(d, 'g_b')).toBeUndefined()
  expect(gridAbove(d, 'g_1')).toBe(roof)
  expect(gridAbove(d, 'g_2')).toBeUndefined()
  expect(gridAbove(d, 'nope')).toBeUndefined()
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
  expect(resolveActive(d, 'g_1', 300)).toBe('g_1')
  expect(resolveActive(d, 'ground', 0)).toBe('ground')
})

test('resolveActive falls to the next grid below', () => {
  const two = doc([], [roof, base])
  expect(resolveActive(two, 'g_1', 300)).toBe('ground')
  expect(resolveActive(two, 'gone', 700)).toBe('g_2')
  expect(resolveActive(two, 'gone', -100)).toBe('g_b')
  expect(resolveActive(two, 'gone', -900)).toBe('ground')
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
