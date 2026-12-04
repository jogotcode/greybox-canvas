import { expect, test } from 'vitest'
import { bounds } from './geometry'
import {
  allRooms,
  applyLabel,
  commonLabel,
  editPointsProblem,
  labelFromShape,
  labelNameProblem,
  labelProblem,
  labelSummary,
  locksFor,
  shapeCaption,
  shapeProblem,
  syncShapes,
  withLabelChanges,
} from './labels'
import type { LabelDef, Shape, Vec2 } from './types'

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
const room = (over: Partial<Shape>): Shape =>
  shape({ role: 'room', room: { wallThickness: 20 }, ...over })

const wall = shape({ footprint: rect(400, 20), position: [200, 10] })
const tall: LabelDef = { id: 'l_tall', name: 'tall wall', height: 500 }
const wide: LabelDef = { id: 'l_wide', name: 'wide', width: 600 }
const pillar: LabelDef = { id: 'l_pillar', name: 'pillar', footprint: rect(100, 100), height: 400 }

test('name must not be empty', () => {
  expect(labelNameProblem('   ', [])).toBe('A label needs a name.')
})

test('name must not be room', () => {
  expect(labelNameProblem(' Room ', [])).toBe('Room is built in. Pick another name.')
})

test('name must be unique ignoring case', () => {
  expect(labelNameProblem('Tall Wall', [tall])).toBe('There is already a label called Tall Wall.')
})

test('a label may keep its own name', () => {
  expect(labelNameProblem('tall wall', [tall], 'l_tall')).toBeNull()
})

test('measurement label needs a value', () => {
  expect(labelProblem({ id: 'x', name: 'x' })).toBe('A label needs at least one measurement.')
})

test('measurements are at least 1 cm', () => {
  const message = 'Label measurements must be at least 1 cm.'
  expect(labelProblem({ id: 'x', name: 'x', width: 0.5 })).toBe(message)
  expect(labelProblem({ id: 'x', name: 'x', height: NaN })).toBe(message)
})

test('shape label needs a height and a sound outline', () => {
  expect(labelProblem({ ...pillar, height: undefined })).not.toBeNull()
  expect(
    labelProblem({
      ...pillar,
      footprint: [
        [0, 0],
        [100, 100],
        [100, 0],
        [0, 100],
      ],
    }),
  ).not.toBeNull()
  expect(labelProblem(pillar)).toBeNull()
})

test('locks', () => {
  expect(locksFor(undefined)).toEqual({ outline: false, width: false, depth: false, height: false })
  expect(locksFor(pillar)).toEqual({ outline: true, width: true, depth: true, height: true })
  expect(locksFor(wide)).toEqual({ outline: false, width: true, depth: false, height: false })
  expect(locksFor(tall)).toEqual({ outline: false, width: false, depth: false, height: true })
})

test('height label sets only height', () => {
  const out = applyLabel(wall, tall)
  expect(out.height).toBe(500)
  expect(out.label).toBe('l_tall')
  expect(out.footprint).toEqual(wall.footprint)
  expect(out.position).toEqual(wall.position)
})

test('width label grows from the top-left corner', () => {
  const out = applyLabel(wall, wide)
  expect(out.footprint).toEqual(rect(600, 20))
  expect(out.position).toEqual([300, 10])
})

test('a rotated shape keeps its own top-left corner', () => {
  expect(applyLabel({ ...wall, position: [0, 0], rotation: 90 }, wide).position).toEqual([0, 100])
})

test('shape label replaces the outline', () => {
  const out = applyLabel(shape({ footprint: rect(200, 200), position: [100, 100] }), pillar)
  expect(out.footprint).toEqual(rect(100, 100))
  expect(out.height).toBe(400)
  expect(out.position).toEqual([50, 50])
})

test("the label's outline is copied, not shared", () => {
  const out = applyLabel(shape({}), pillar)
  expect(out.footprint).not.toBe(pillar.footprint)
  expect(out.footprint[0]).not.toBe(pillar.footprint![0])
})

test('applying twice changes nothing more', () => {
  const once = applyLabel(wall, wide)
  expect(applyLabel(once, wide)).toEqual(once)
  const odd = applyLabel({ ...wall, position: [0.1234567, 0] }, wide)
  expect(applyLabel(odd, wide)).toEqual(odd)
  const matching = { ...wall, footprint: rect(600, 20), position: [0.1234567, 0] as Vec2 }
  expect(applyLabel(matching, wide).position).toEqual([0.1234567, 0])
})

test('a conforming shape has no problem', () => {
  expect(shapeProblem(applyLabel(wall, tall), [tall])).toBeNull()
  expect(shapeProblem(wall, [])).toBeNull()
})

test('a height that disagrees is named', () => {
  expect(shapeProblem({ ...applyLabel(wall, tall), height: 300 }, [tall])).toBe(
    'Height comes from label tall wall. Remove the label to change it.',
  )
})

test('a width that disagrees is named', () => {
  expect(shapeProblem({ ...applyLabel(wall, wide), footprint: rect(500, 20) }, [wide])).toBe(
    'Width comes from label wide. Remove the label to change it.',
  )
})

test('an outline that disagrees is named', () => {
  expect(shapeProblem({ ...applyLabel(shape({}), pillar), footprint: rect(100, 90) }, [pillar])).toBe(
    'Outline comes from label pillar. Remove the label to edit it.',
  )
})

test('a room with walls too thick', () => {
  expect(shapeProblem(room({ footprint: rect(100, 30) }), [])).toBe(
    'Walls are too thick for this shape.',
  )
})

test('a room too low', () => {
  expect(shapeProblem(room({ height: 40 }), [])).toBe(
    'A room must be taller than twice its wall thickness.',
  )
})

test('syncShapes brings wearers into line', () => {
  const plain = shape({ id: 'plain' })
  const out = syncShapes({
    gridSize: 100,
    labels: [tall],
    shapes: [{ ...wall, label: 'l_tall' }, plain],
  })
  expect(out.shapes[0].height).toBe(500)
  expect(out.shapes[1]).toBe(plain)
})

test('labelFromShape', () => {
  const label = labelFromShape(wall, 'slab', 'l_1')
  expect(label).toEqual({ id: 'l_1', name: 'slab', footprint: rect(400, 20), height: 300 })
  expect(label.footprint).not.toBe(wall.footprint)
})

test("changing a shape label's width scales its outline", () => {
  const out = withLabelChanges(pillar, { width: 200 })
  expect(bounds(out.footprint!).width).toBe(200)
  expect(bounds(out.footprint!).height).toBe(100)
  expect('width' in out).toBe(false)
})

test('clearing a measurement removes it', () => {
  expect(withLabelChanges({ ...tall, width: 50 }, { height: null })).toEqual({
    id: 'l_tall',
    name: 'tall wall',
    width: 50,
  })
})

test('names are trimmed', () => {
  expect(withLabelChanges(tall, { name: '  high  ' }).name).toBe('high')
})

test('commonLabel and allRooms', () => {
  const a = shape({ id: 'a', label: 'l_tall' })
  const b = shape({ id: 'b', label: 'l_tall' })
  expect(commonLabel([a, b])).toBe('l_tall')
  expect(commonLabel([a, shape({ id: 'c' })])).toBeNull()
  expect(commonLabel([])).toBeNull()
  expect(allRooms([room({})])).toBe(true)
  expect(allRooms([room({}), shape({})])).toBe(false)
  expect(allRooms([])).toBe(false)
})

test('caption lists room then the label', () => {
  expect(shapeCaption(room({ footprint: rect(400, 300), label: 'l_tall' }), [tall])).toBe(
    '400 x 300 · room · tall wall',
  )
  expect(shapeCaption(shape({}), [])).toBe('100 x 100')
})

test('editPointsProblem names the label that fixes the outline or size', () => {
  expect(editPointsProblem(applyLabel(shape({}), pillar), [pillar])).toBe(
    'Outline comes from label pillar. Remove the label to edit it.',
  )
  expect(editPointsProblem(applyLabel(wall, wide), [wide])).toBe(
    'Label wide sets the size of this shape. Remove the label to edit its points.',
  )
  expect(editPointsProblem(applyLabel(wall, tall), [tall])).toBeNull()
  expect(editPointsProblem(wall, [])).toBeNull()
})

test('labelSummary says what a label holds', () => {
  expect(labelSummary(tall)).toBe('H 500')
  expect(labelSummary({ id: 'x', name: 'x', width: 600, depth: 20.5 })).toBe('W 600 · D 20.5')
  expect(labelSummary(pillar)).toBe('shape 100 x 100 · H 400')
})

// --- Final review fixes ---

test('a room needs a wall thickness of at least 1 cm', () => {
  const message = 'Walls must be at least 1 cm thick.'
  expect(shapeProblem(room({ room: { wallThickness: 0 } }), [])).toBe(message)
  expect(shapeProblem(room({ room: { wallThickness: -5 } }), [])).toBe(message)
  expect(shapeProblem(room({ room: { wallThickness: NaN } }), [])).toBe(message)
  expect(shapeProblem(room({ room: undefined }), [])).toBe(message)
  expect(shapeProblem(room({ room: { wallThickness: 1 } }), [])).toBeNull()
})
