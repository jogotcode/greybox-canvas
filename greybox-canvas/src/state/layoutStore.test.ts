import { beforeEach, expect, test } from 'vitest'
import { toWorld } from '../model/geometry'
import { GROUND_ID, activeGrid, gridIdOf, gridOn } from '../model/grids'
import { lockedFor } from '../model/surfaces'
import { docGrids } from '../model/types'
import type { Vec2 } from '../model/types'
import { parseLayout, serializeLayout } from '../model/layoutFile'
import { makeShape, useLayoutStore } from './layoutStore'

const sq = () =>
  makeShape({
    position: [100, 100],
    footprint: [
      [-50, -50],
      [50, -50],
      [50, 50],
      [-50, 50],
    ],
  })
const s = () => useLayoutStore.getState()

beforeEach(() => s().newDocument())

test('makeShape fills defaults', () => {
  expect(sq()).toMatchObject({
    role: 'block',
    rotation: 0,
    height: 300,
    elevation: 0,
    color: '#8fa3bf',
  })
})

test('addShape returns id, selects it, records history', () => {
  const id = s().addShape(sq())
  expect(s().doc.shapes[0].id).toBe(id)
  expect(s().selection).toEqual([id])
  expect(s().past.length).toBe(1)
})

test('undo and redo', () => {
  const id = s().addShape(sq())
  s().undo()
  expect(s().doc.shapes).toHaveLength(0)
  s().redo()
  expect(s().doc.shapes[0].id).toBe(id)
})

test('undo drops selection of shapes that no longer exist', () => {
  s().addShape(sq())
  s().undo()
  expect(s().selection).toEqual([])
})

test('undo with no history does nothing', () => {
  s().undo()
  s().redo()
  expect(s().doc).toEqual({ gridSize: 100, shapes: [] })
})

test('a new change clears the redo stack', () => {
  s().addShape(sq())
  s().undo()
  s().addShape(sq())
  expect(s().future).toEqual([])
})

test('gesture records one history entry for many transient updates', () => {
  const id = s().addShape(sq())
  const before = s().past.length
  s().beginGesture()
  s().updateShapes({ [id]: { position: [200, 100] } }, { transient: true })
  s().updateShapes({ [id]: { position: [300, 100] } }, { transient: true })
  expect(s().past.length).toBe(before + 1)
  expect(s().doc.shapes[0].position).toEqual([300, 100])
  s().endGesture()
  s().undo()
  expect(s().doc.shapes[0].position).toEqual([100, 100])
})

test('non-transient updateShapes records history', () => {
  const id = s().addShape(sq())
  s().updateShapes({ [id]: { height: 500 } })
  expect(s().doc.shapes[0].height).toBe(500)
  s().undo()
  expect(s().doc.shapes[0].height).toBe(300)
})

test('setFootprint refuses fewer than three points', () => {
  const id = s().addShape(sq())
  expect(
    s().setFootprint(id, [
      [0, 0],
      [1, 1],
    ]),
  ).toBe(false)
  expect(s().doc.shapes[0].footprint).toHaveLength(4)
})

test('setFootprint refuses a self-intersecting polygon', () => {
  const id = s().addShape(sq())
  expect(
    s().setFootprint(id, [
      [0, 0],
      [100, 100],
      [100, 0],
      [0, 100],
    ]),
  ).toBe(false)
  expect(s().doc.shapes[0].footprint).toEqual(sq().footprint)
})

test('setFootprint recenters and keeps world vertices where they were put', () => {
  const id = s().addShape(sq())
  expect(
    s().setFootprint(id, [
      [-50, -50],
      [150, -50],
      [150, 50],
      [-50, 50],
    ]),
  ).toBe(true)
  const sh = s().doc.shapes[0]
  expect(sh.position).toEqual([150, 100])
  expect(toWorld(sh)[1]).toEqual([250, 50])
})

test('setFootprint keeps world vertices fixed on a rotated shape', () => {
  const id = s().addShape({ ...sq(), rotation: 90 })
  const before = toWorld(s().doc.shapes[0])
  // Move local vertex 1 from (50,-50) to (150,-50); the others must not move in the world.
  s().setFootprint(id, [
    [-50, -50],
    [150, -50],
    [50, 50],
    [-50, 50],
  ])
  const after = toWorld(s().doc.shapes[0])
  for (const i of [0, 2, 3]) {
    expect(after[i][0]).toBeCloseTo(before[i][0])
    expect(after[i][1]).toBeCloseTo(before[i][1])
  }
  // Local +x is world +y at 90°, so vertex 1 moved 100 cm down the screen.
  expect(after[1][0]).toBeCloseTo(before[1][0])
  expect(after[1][1]).toBeCloseTo(before[1][1] + 100)
})

test('duplicate offsets by grid size and selects copies', () => {
  const id = s().addShape(sq())
  const [copy] = s().duplicateShapes([id])
  expect(copy).not.toBe(id)
  expect(s().doc.shapes.find((x) => x.id === copy)!.position).toEqual([200, 200])
  expect(s().selection).toEqual([copy])
})

test('nudge moves the selection and delete removes it', () => {
  const id = s().addShape(sq())
  s().nudgeSelection(100, 0)
  expect(s().doc.shapes[0].position).toEqual([200, 100])
  s().deleteShapes([id])
  expect(s().doc.shapes).toHaveLength(0)
  expect(s().selection).toEqual([])
})

test('nudge and delete with nothing selected record no history', () => {
  s().nudgeSelection(100, 0)
  s().deleteShapes([])
  expect(s().past).toEqual([])
})

test('changing grid size leaves shapes untouched and records no history', () => {
  s().addShape(sq())
  const before = s().past.length
  s().setGridSize(25)
  expect(s().doc.gridSize).toBe(25)
  expect(s().doc.shapes[0].position).toEqual([100, 100])
  expect(s().doc.shapes[0].footprint).toEqual(sq().footprint)
  expect(s().past.length).toBe(before)
})

test('loadDocument clears history and selection', () => {
  s().addShape(sq())
  s().loadDocument({ gridSize: 100, shapes: [] })
  expect(s().past).toEqual([])
  expect(s().selection).toEqual([])
})

test('cancelCurrent bumps the token and closes transient UI', () => {
  s().openShapeMenu([10, 10])
  s().setSelectedVertex(2)
  const token = s().cancelToken
  s().cancelCurrent()
  expect(s().cancelToken).toBe(token + 1)
  expect(s().shapeMenuAt).toBeNull()
  expect(s().selectedVertex).toBeNull()
})

test('setFootprint refuses a polygon with no area', () => {
  const id = s().addShape(sq())
  expect(
    s().setFootprint(id, [
      [0, 0],
      [100, 0],
      [200, 0],
    ]),
  ).toBe(false)
  expect(s().doc.shapes[0].footprint).toEqual(sq().footprint)
})

test('cancelGesture restores the document from before the gesture and leaves no undo or redo step', () => {
  const id = s().addShape(sq())
  const before = s().past.length
  s().beginGesture()
  s().updateShapes({ [id]: { position: [900, 900] } }, { transient: true })
  s().cancelGesture()
  expect(s().doc.shapes[0].position).toEqual([100, 100])
  expect(s().past.length).toBe(before)
  expect(s().future).toEqual([])
})

// --- Final review fixes ---

test('a gesture that changes nothing leaves no undo step and keeps redo', () => {
  const id = s().addShape(sq())
  s().updateShapes({ [id]: { height: 500 } })
  s().undo()
  const past = s().past.length
  const future = s().future.length
  expect(future).toBe(1)
  s().beginGesture()
  s().updateShapes({ [id]: { position: [100, 100] } }, { transient: true })
  s().endGesture()
  expect(s().past.length).toBe(past)
  expect(s().future.length).toBe(future)
  expect(s().gestureActive).toBe(false)
})

test('a gesture that changes something keeps exactly one undo step', () => {
  const id = s().addShape(sq())
  const past = s().past.length
  s().beginGesture()
  expect(s().gestureActive).toBe(true)
  s().updateShapes({ [id]: { position: [300, 100] } }, { transient: true })
  s().endGesture()
  expect(s().past.length).toBe(past + 1)
  s().undo()
  expect(s().doc.shapes[0].position).toEqual([100, 100])
})

test('cancelGesture also brings back the redo stack', () => {
  const id = s().addShape(sq())
  s().updateShapes({ [id]: { height: 500 } })
  s().undo()
  s().beginGesture()
  s().updateShapes({ [id]: { position: [900, 900] } }, { transient: true })
  s().cancelGesture()
  expect(s().future.length).toBe(1)
  expect(s().gestureActive).toBe(false)
  s().redo()
  expect(s().doc.shapes[0].height).toBe(500)
})

test('undo and redo do nothing while a gesture is in progress', () => {
  const id = s().addShape(sq())
  s().nudgeSelection(100, 0)
  s().beginGesture()
  s().updateShapes({ [id]: { position: [700, 700] } }, { transient: true })
  s().undo()
  expect(s().doc.shapes[0].position).toEqual([700, 700])
  s().endGesture()
})

test('updateShapes with values that change nothing records no undo step', () => {
  const id = s().addShape(sq())
  const past = s().past.length
  s().updateShapes({ [id]: { rotation: 0, position: [100, 100], footprint: sq().footprint } })
  expect(s().past.length).toBe(past)
})

test('undo and redo leave the grid size alone', () => {
  s().addShape(sq())
  s().setGridSize(25)
  s().undo()
  expect(s().doc.gridSize).toBe(25)
  expect(s().doc.shapes).toHaveLength(0)
  s().setGridSize(50)
  s().redo()
  expect(s().doc.gridSize).toBe(50)
  expect(s().doc.shapes).toHaveLength(1)
})

test('pen points live in the store and are dropped when the tool changes', () => {
  s().setTool('pen')
  s().setPenPoints([
    [0, 0],
    [100, 0],
  ])
  expect(s().penPoints).toHaveLength(2)
  s().setTool('select')
  expect(s().penPoints).toEqual([])
})

// --- Labels and rooms ---

const rectFp = (w: number, h: number): [number, number][] => [
  [-w / 2, -h / 2],
  [w / 2, -h / 2],
  [w / 2, h / 2],
  [-w / 2, h / 2],
]
const box = (w: number, h: number) => makeShape({ position: [0, 0], footprint: rectFp(w, h) })
const labels = () => s().doc.labels ?? []
const shapeById = (id: string) => s().doc.shapes.find((sh) => sh.id === id)!
const TALL = { name: 'tall wall', height: 500 }

test('addLabel makes a label and gives it to the shapes named', () => {
  const id = s().addShape(sq())
  const labelId = s().addLabel(TALL, [id])
  expect(labelId).toMatch(/^l_/)
  expect(labels()).toEqual([{ id: labelId, name: 'tall wall', height: 500 }])
  expect(shapeById(id)).toMatchObject({ height: 500, label: labelId })
})

test('addLabel is one undo step', () => {
  const id = s().addShape(sq())
  s().addLabel(TALL, [id])
  s().undo()
  expect(labels()).toEqual([])
  expect(shapeById(id).height).toBe(300)
  expect(shapeById(id).label).toBeUndefined()
})

test('addLabel refuses a taken name', () => {
  s().addLabel(TALL)
  const before = s().doc
  const steps = s().past.length
  expect(s().addLabel({ name: 'Tall Wall', height: 1 })).toBeNull()
  expect(s().doc).toBe(before)
  expect(s().past.length).toBe(steps)
  expect(s().message).toBe('There is already a label called Tall Wall.')
})

test('addLabel refuses a bad body', () => {
  expect(s().addLabel({ name: 'x' })).toBeNull()
  expect(labels()).toEqual([])
})

test('updateLabel rewrites every wearer', () => {
  const a = s().addShape(sq())
  const b = s().addShape(sq())
  const labelId = s().addLabel(TALL, [a, b])!
  expect(s().updateLabel(labelId, { height: 600 })).toBe(true)
  expect(shapeById(a).height).toBe(600)
  expect(shapeById(b).height).toBe(600)
  expect(labels()[0].height).toBe(600)
})

test('undo after a label edit restores the label and the shapes together', () => {
  const a = s().addShape(sq())
  const b = s().addShape(sq())
  const labelId = s().addLabel(TALL, [a, b])!
  s().updateLabel(labelId, { height: 600 })
  s().undo()
  expect(labels()[0].height).toBe(500)
  expect(shapeById(a).height).toBe(500)
  expect(shapeById(b).height).toBe(500)
})

test('a label edit that would break one room changes nothing', () => {
  const a = s().addShape(sq())
  const b = s().addShape(sq())
  const labelId = s().addLabel({ name: 'h', height: 300 }, [a, b])!
  s().setRoom([a], true)
  const before = s().doc
  const steps = s().past.length
  expect(s().updateLabel(labelId, { height: 40 })).toBe(false)
  expect(s().doc).toBe(before)
  expect(s().past.length).toBe(steps)
  expect(s().message).toBe('A room must be taller than twice its wall thickness.')
})

test('updateLabel renames', () => {
  const labelId = s().addLabel(TALL)!
  s().addLabel({ name: 'other', height: 100 })
  expect(s().updateLabel(labelId, { name: 'high' })).toBe(true)
  expect(labels()[0].name).toBe('high')
  expect(s().updateLabel(labelId, { name: 'Other' })).toBe(false)
  expect(labels()[0].name).toBe('high')
})

test('a locked value cannot be changed on the shape', () => {
  const id = s().addShape(sq())
  s().addLabel(TALL, [id])
  const before = s().doc
  const steps = s().past.length
  expect(s().updateShapes({ [id]: { height: 300 } })).toBe(false)
  expect(s().doc).toBe(before)
  expect(s().past.length).toBe(steps)
  expect(s().message).toBe('Height comes from label tall wall. Remove the label to change it.')
  expect(s().lastRefusal).toBe(s().message)
})

test('a locked shape can still move', () => {
  const id = s().addShape(sq())
  s().addLabel(TALL, [id])
  expect(s().updateShapes({ [id]: { position: [5, 5] } })).toBe(true)
  expect(shapeById(id).position).toEqual([5, 5])
  expect(s().lastRefusal).toBeNull()
})

test('setFootprint is refused on a shape label wearer', () => {
  const id = s().addShape(sq())
  s().addLabel({ name: 'pillar', footprint: rectFp(100, 100), height: 300 }, [id])
  const before = s().doc
  const steps = s().past.length
  expect(s().setFootprint(id, rectFp(100, 80))).toBe(false)
  expect(s().doc).toBe(before)
  expect(s().past.length).toBe(steps)
  expect(s().lastRefusal).toBe('Outline comes from label pillar. Remove the label to edit it.')
})

test('a refused polygon leaves no refusal reason', () => {
  const id = s().addShape(sq())
  expect(s().setFootprint(id, [[0, 0], [1, 1]])).toBe(false)
  expect(s().lastRefusal).toBeNull()
})

test('setRoom hollows a shape', () => {
  const id = s().addShape(sq())
  expect(s().setRoom([id], true)).toBe(true)
  expect(shapeById(id).role).toBe('room')
  expect(shapeById(id).room).toEqual({ wallThickness: 20 })
})

test('setRoom off makes a block again', () => {
  const id = s().addShape(sq())
  s().setRoom([id], true)
  expect(s().setRoom([id], false)).toBe(true)
  expect(shapeById(id).role).toBe('block')
  expect(shapeById(id).room).toBeUndefined()
  expect('room' in shapeById(id)).toBe(false)
})

test('setRoom is all or nothing', () => {
  const a = s().addShape(box(100, 100))
  const b = s().addShape(box(100, 30))
  expect(s().setRoom([a, b], true)).toBe(false)
  expect(shapeById(a).role).toBe('block')
  expect(shapeById(b).role).toBe('block')
  expect(s().message).toBe('Walls are too thick for this shape.')
})

test('wall thickness goes through the same check', () => {
  const id = s().addShape(box(100, 100))
  s().setRoom([id], true)
  expect(s().updateShapes({ [id]: { room: { wallThickness: 60 } } })).toBe(false)
  expect(shapeById(id).room).toEqual({ wallThickness: 20 })
  expect(s().updateShapes({ [id]: { room: { wallThickness: 30 } } })).toBe(true)
  expect(shapeById(id).room).toEqual({ wallThickness: 30 })
})

test('a room cannot be resized below its walls', () => {
  const id = s().addShape(box(100, 100))
  s().setRoom([id], true)
  expect(s().updateShapes({ [id]: { footprint: rectFp(100, 30) } })).toBe(false)
  expect(shapeById(id).footprint).toEqual(rectFp(100, 100))
})

test('a transient refusal shows no message but records the reason', () => {
  const id = s().addShape(box(100, 100))
  s().setRoom([id], true)
  s().showMessage('untouched')
  expect(s().updateShapes({ [id]: { footprint: rectFp(100, 30) } }, { transient: true })).toBe(false)
  expect(s().message).toBe('untouched')
  expect(s().lastRefusal).toBe('Walls are too thick for this shape.')
})

test('assignLabel swaps and removes', () => {
  const id = s().addShape(sq())
  s().addLabel(TALL, [id])
  const b = s().addLabel({ name: 'short', height: 100 })!
  expect(s().assignLabel([id], b)).toBe(true)
  expect(shapeById(id)).toMatchObject({ label: b, height: 100 })
  expect(s().assignLabel([id], null)).toBe(true)
  expect(shapeById(id).label).toBeUndefined()
  expect('label' in shapeById(id)).toBe(false)
  expect(shapeById(id).height).toBe(100)
})

test('assignLabel is all or nothing', () => {
  const a = s().addShape(sq())
  const b = s().addShape(sq())
  s().setRoom([b], true)
  const low = s().addLabel({ name: 'low', height: 30 })!
  expect(s().assignLabel([a, b], low)).toBe(false)
  expect(shapeById(a).label).toBeUndefined()
  expect(shapeById(a).height).toBe(300)
  expect(shapeById(b).label).toBeUndefined()
})

test('deleteLabel frees its wearers', () => {
  const a = s().addShape(sq())
  const b = s().addShape(sq())
  const labelId = s().addLabel(TALL, [a, b])!
  s().deleteLabel(labelId)
  expect(labels()).toEqual([])
  expect('labels' in s().doc).toBe(false)
  expect(shapeById(a).label).toBeUndefined()
  expect(shapeById(a).height).toBe(500)
  expect(s().message).toBe('Removed label tall wall from 2 shapes.')
  s().undo()
  expect(labels()).toHaveLength(1)
  expect(shapeById(a).label).toBe(labelId)
  expect(shapeById(b).label).toBe(labelId)
})

test("redefineLabel takes a shape's outline", () => {
  const a = s().addShape(box(100, 100))
  const b = s().addShape(box(200, 50))
  const pillar = s().addLabel({ name: 'pillar', footprint: rectFp(100, 100), height: 300 }, [a])!
  expect(s().redefineLabel(pillar, b)).toBe(true)
  expect(labels()[0].footprint).toEqual(rectFp(200, 50))
  expect(shapeById(b).label).toBe(pillar)
  expect(shapeById(a).footprint).toEqual(rectFp(200, 50))
})

test('redefineLabel refuses a measurement label', () => {
  const a = s().addShape(box(100, 100))
  const tall = s().addLabel(TALL)!
  expect(s().redefineLabel(tall, a)).toBe(false)
})

test('duplicate keeps label and room', () => {
  const id = s().addShape(sq())
  const labelId = s().addLabel(TALL, [id])
  s().setRoom([id], true)
  const [copy] = s().duplicateShapes([id])
  expect(shapeById(copy).label).toBe(labelId)
  expect(shapeById(copy).room).toEqual({ wallThickness: 20 })
  expect(shapeById(copy).role).toBe('room')
})

test('label menu flag', () => {
  s().addShape(sq())
  s().openLabelMenu()
  expect(s().labelMenuOpen).toBe(true)
  s().closeLabelMenu()
  expect(s().labelMenuOpen).toBe(false)
  s().openLabelMenu()
  s().select([])
  expect(s().labelMenuOpen).toBe(false)
  s().openLabelMenu()
  s().newDocument()
  expect(s().labelMenuOpen).toBe(false)
})

test('unlabelled blocks are unaffected', () => {
  const id = s().addShape(sq())
  expect(s().updateShapes({ [id]: { height: 10 } })).toBe(true)
  expect(shapeById(id).height).toBe(10)
})

// --- Final review fixes ---

test('the store refuses a wall thickness under 1 cm', () => {
  const id = s().addShape(box(100, 100))
  s().setRoom([id], true)
  expect(s().updateShapes({ [id]: { room: { wallThickness: -5 } } })).toBe(false)
  expect(s().updateShapes({ [id]: { room: { wallThickness: 0 } } })).toBe(false)
  expect(s().updateShapes({ [id]: { room: undefined } })).toBe(false)
  expect(shapeById(id).room).toEqual({ wallThickness: 20 })
  expect(s().message).toBe('Walls must be at least 1 cm thick.')
})

test('an undo that empties the selection closes the Labels pop-out', () => {
  s().addShape(sq())
  s().openLabelMenu()
  s().undo()
  expect(s().selection).toEqual([])
  expect(s().labelMenuOpen).toBe(false)
})

test('a redo that leaves nothing selected closes the Labels pop-out', () => {
  const id = s().addShape(sq())
  s().deleteShapes([id])
  s().undo()
  s().select([id])
  s().openLabelMenu()
  s().redo()
  expect(s().selection).toEqual([])
  expect(s().labelMenuOpen).toBe(false)
})

// --- Grid layers ---

const active = () => s().doc.activeGrid ?? 'ground'
const LEVEL1 = { name: 'Level 1', height: 300 }

test('addGrid makes a grid and switches to it', () => {
  const id = s().addGrid(LEVEL1)
  expect(id).toMatch(/^g_/)
  expect(s().doc.grids).toEqual([{ id, name: 'Level 1', height: 300 }])
  expect(s().doc.activeGrid).toBe(id)
})

test('addGrid is one undo step and the active grid falls back', () => {
  s().addGrid(LEVEL1)
  s().undo()
  expect('grids' in s().doc).toBe(false)
  expect('activeGrid' in s().doc).toBe(false)
})

test('addGrid refuses a taken name or height', () => {
  s().addGrid(LEVEL1)
  const before = s().doc
  expect(s().addGrid({ name: 'level 1', height: 500 })).toBeNull()
  expect(s().message).toBe('There is already a grid called level 1.')
  expect(s().addGrid({ name: 'x', height: 300 })).toBeNull()
  expect(s().message).toBe('Level 1 is already at 300 cm. Pick another height.')
  expect(s().doc).toBe(before)
})

test('addGrid rounds the height', () => {
  s().addGrid({ name: 'a', height: 250.04 })
  expect(s().doc.grids![0].height).toBe(250)
})

test('a new shape lands on the active grid at its height', () => {
  const ground = s().addShape(sq())
  expect('grid' in shapeById(ground)).toBe(false)
  expect(shapeById(ground).elevation).toBe(0)
  const grid = s().addGrid(LEVEL1)!
  const id = s().addShape(sq())
  expect(shapeById(id).grid).toBe(grid)
  expect(shapeById(id).elevation).toBe(300)
})

test('setActiveGrid switches and clears what cannot stay selected', () => {
  const grid = s().addGrid(LEVEL1)!
  s().setActiveGrid('ground')
  const id = s().addShape(sq())
  s().setPenPoints([[0, 0]])
  s().setSelectedVertex(1)
  const steps = s().past.length
  s().setActiveGrid(grid)
  expect(active()).toBe(grid)
  expect(s().selection).toEqual([])
  expect(s().penPoints).toEqual([])
  expect(s().selectedVertex).toBeNull()
  expect(s().past.length).toBe(steps)
  expect(shapeById(id)).toBeDefined()
})

test('setActiveGrid is ignored for an unknown grid and during a gesture', () => {
  const grid = s().addGrid(LEVEL1)!
  const before = s().doc
  s().setActiveGrid('nope')
  expect(s().doc).toBe(before)
  s().beginGesture()
  s().setActiveGrid('ground')
  expect(active()).toBe(grid)
  s().endGesture()
})

test('select keeps only shapes on the active grid', () => {
  const ground = s().addShape(sq())
  s().addGrid(LEVEL1)
  const upper = s().addShape(sq())
  s().select([ground, upper])
  expect(s().selection).toEqual([upper])
})

test('stepActiveGrid moves by height and stops at the ends', () => {
  const l1 = s().addGrid(LEVEL1)!
  const roof = s().addGrid({ name: 'Roof', height: 600 })!
  s().setActiveGrid('ground')
  s().stepActiveGrid(-1)
  expect(active()).toBe('ground')
  s().stepActiveGrid(1)
  expect(active()).toBe(l1)
  s().stepActiveGrid(1)
  expect(active()).toBe(roof)
  s().stepActiveGrid(1)
  expect(active()).toBe(roof)
})

test("updateGrid moves the grid's shapes with it", () => {
  const grid = s().addGrid(LEVEL1)!
  const id = s().addShape(sq())
  s().updateShapes({ [id]: { elevation: 350 } })
  expect(s().updateGrid(grid, { height: 400 })).toBe(true)
  expect(s().doc.grids![0].height).toBe(400)
  expect(shapeById(id).elevation).toBe(450)
  s().undo()
  expect(s().doc.grids![0].height).toBe(300)
  expect(shapeById(id).elevation).toBe(350)
})

test('updateGrid renames, and refuses a taken name or height', () => {
  const grid = s().addGrid(LEVEL1)!
  s().addGrid({ name: 'Roof', height: 600 })
  expect(s().updateGrid(grid, { name: ' First floor ' })).toBe(true)
  expect(s().doc.grids![0].name).toBe('First floor')
  expect(s().updateGrid(grid, { height: 0 })).toBe(false)
  expect(s().message).toBe('Ground is already at 0. Pick another height.')
  expect(s().updateGrid(grid, { name: 'roof' })).toBe(false)
  expect(s().message).toBe('There is already a grid called roof.')
  expect(s().doc.grids![0]).toEqual({ id: grid, name: 'First floor', height: 300 })
})

test('updateGrid cannot touch Ground', () => {
  s().addGrid(LEVEL1)
  const before = s().doc
  expect(s().updateGrid('ground', { height: 50 })).toBe(false)
  expect(s().doc).toBe(before)
})

test('deleteGrid removes the grid and its shapes in one step', () => {
  const kept = s().addShape(sq())
  const grid = s().addGrid(LEVEL1)!
  const a = s().addShape(sq())
  const b = s().addShape(sq())
  s().deleteGrid(grid)
  expect(s().doc.shapes.map((sh) => sh.id)).toEqual([kept])
  expect('grids' in s().doc).toBe(false)
  expect(s().message).toBe('Deleted grid Level 1 and 2 shapes.')
  s().undo()
  expect(s().doc.grids).toHaveLength(1)
  expect(shapeById(a)).toBeDefined()
  expect(shapeById(b)).toBeDefined()
})

test('deleteGrid words the message for one shape and for none', () => {
  const one = s().addGrid(LEVEL1)!
  s().addShape(sq())
  s().deleteGrid(one)
  expect(s().message).toBe('Deleted grid Level 1 and 1 shape.')
  const none = s().addGrid({ name: 'Empty', height: 900 })!
  s().deleteGrid(none)
  expect(s().message).toBe('Deleted grid Empty.')
})

test('deleting the active grid empties the selection', () => {
  const grid = s().addGrid(LEVEL1)!
  s().addShape(sq())
  expect(s().selection).toHaveLength(1)
  s().deleteGrid(grid)
  expect(s().selection).toEqual([])
  expect(active()).toBe('ground')
})

test('deleteGrid cannot remove Ground', () => {
  s().addShape(sq())
  const before = s().doc
  s().deleteGrid('ground')
  expect(s().doc).toBe(before)
})

test('moveToGrid keeps height above the grid and drops the shape from the selection', () => {
  const id = s().addShape(sq())
  s().updateShapes({ [id]: { elevation: 50 } })
  const grid = s().addGrid(LEVEL1)!
  s().setActiveGrid('ground')
  s().select([id])
  const steps = s().past.length
  expect(s().moveToGrid([id], grid)).toBe(true)
  expect(shapeById(id).grid).toBe(grid)
  expect(shapeById(id).elevation).toBe(350)
  expect(s().selection).toEqual([])
  expect(s().past.length).toBe(steps + 1)
})

test('moveToGrid is refused for an unknown grid', () => {
  const id = s().addShape(sq())
  const before = s().doc
  expect(s().moveToGrid([id], 'nope')).toBe(false)
  expect(s().doc).toBe(before)
})

test('duplicate stays on the same grid', () => {
  const grid = s().addGrid(LEVEL1)!
  const id = s().addShape(sq())
  const [copy] = s().duplicateShapes([id])
  expect(shapeById(copy).grid).toBe(grid)
  expect(shapeById(copy).elevation).toBe(300)
  expect(s().selection).toEqual([copy])
})

test('an undo that removes the active grid falls to the next one below', () => {
  const l1 = s().addGrid(LEVEL1)!
  s().addGrid({ name: 'Roof', height: 600 })
  s().undo()
  expect(active()).toBe(l1)
  s().undo()
  expect(active()).toBe('ground')
})

test('an undo never leaves a shape from another grid selected', () => {
  const id = s().addShape(sq())
  const grid = s().addGrid(LEVEL1)!
  s().setActiveGrid('ground')
  s().moveToGrid([id], grid)
  s().setActiveGrid(grid)
  s().select([id])
  expect(s().selection).toEqual([id])
  s().undo()
  expect('grid' in shapeById(id)).toBe(false)
  expect(active()).toBe(grid)
  expect(s().selection).toEqual([])
})

test('the active grid is not part of history', () => {
  s().addGrid(LEVEL1)
  s().setActiveGrid('ground')
  s().addShape(sq())
  s().undo()
  expect(active()).toBe('ground')
  s().redo()
  expect(active()).toBe('ground')
})

test('a label edit still checks shapes on hidden grids', () => {
  s().addGrid(LEVEL1)
  const id = s().addShape(sq())
  const labelId = s().addLabel({ name: 'h', height: 300 }, [id])!
  s().setRoom([id], true)
  s().setActiveGrid('ground')
  const before = s().doc
  expect(s().updateLabel(labelId, { height: 30 })).toBe(false)
  expect(s().doc).toBe(before)
  expect(s().updateLabel(labelId, { height: 400 })).toBe(true)
  expect(shapeById(id).height).toBe(400)
})

test('grid menu flag', () => {
  s().addShape(sq())
  s().openLabelMenu()
  s().openGridMenu()
  expect(s().gridMenuOpen).toBe(true)
  expect(s().labelMenuOpen).toBe(false)
  s().openLabelMenu()
  expect(s().gridMenuOpen).toBe(false)
  s().openGridMenu()
  s().closeGridMenu()
  expect(s().gridMenuOpen).toBe(false)
  s().openGridMenu()
  s().newDocument()
  expect(s().gridMenuOpen).toBe(false)
})

// --- Relative grids ---

const crate = () =>
  makeShape({ position: [0, 0], footprint: rectFp(100, 100), height: 100, name: 'Crate' })
const block = (height: number) =>
  makeShape({ position: [0, 0], footprint: rectFp(100, 100), height })
const grids = () => s().doc.grids ?? []
const gridNamed = (id: string) => grids().find((g) => g.id === id)!

test("buildOnTop makes a grid at the shape's top and switches to it", () => {
  const id = s().addShape(crate())
  const steps = s().past.length
  const top = s().buildOnTop(id)!
  expect(gridNamed(top)).toEqual({ id: top, name: 'Top of Crate', height: 100, on: id })
  expect(active()).toBe(top)
  expect(s().selection).toEqual([])
  expect(s().past.length).toBe(steps + 1)
  s().setActiveGrid('ground')
  const plain = s().addShape(sq())
  expect(gridNamed(s().buildOnTop(plain)!).name).toBe('Top of shape')
})

test('buildOnTop a second time only switches', () => {
  const id = s().addShape(crate())
  const top = s().buildOnTop(id)
  s().setActiveGrid('ground')
  const steps = s().past.length
  expect(s().buildOnTop(id)).toBe(top)
  expect(grids()).toHaveLength(1)
  expect(s().past.length).toBe(steps)
  expect(active()).toBe(top)
})

test('buildOnTop is refused for a shape that is not on the active grid', () => {
  const id = s().addShape(crate())
  s().addGrid(LEVEL1)
  const before = s().doc
  expect(s().buildOnTop(id)).toBeNull()
  expect(s().doc).toBe(before)
})

test('a shape placed on a relative grid sits on the top', () => {
  const id = s().addShape(crate())
  const top = s().buildOnTop(id)!
  const onTop = s().addShape(sq())
  expect(shapeById(onTop).elevation).toBe(100)
  expect(shapeById(onTop).grid).toBe(top)
})

/** A crate on Ground with a grid on top and one shape on that grid. Ends on Ground. */
const stack = () => {
  const support = s().addShape(crate())
  const top = s().buildOnTop(support)!
  const onTop = s().addShape(sq())
  s().setActiveGrid('ground')
  return { support, top, onTop }
}

test('growing the shape lifts its grid and what is on it', () => {
  const { support, top, onTop } = stack()
  expect(s().updateShapes({ [support]: { height: 250 } })).toBe(true)
  expect(gridNamed(top).height).toBe(250)
  expect(shapeById(onTop).elevation).toBe(250)
  s().undo()
  expect(gridNamed(top).height).toBe(100)
  expect(shapeById(onTop).elevation).toBe(100)
})

test('raising the shape lifts them too', () => {
  const { support, top, onTop } = stack()
  s().updateShapes({ [support]: { elevation: 40 } })
  expect(gridNamed(top).height).toBe(140)
  expect(shapeById(onTop).elevation).toBe(140)
})

test('a chain follows', () => {
  const a = s().addShape(crate())
  const topA = s().buildOnTop(a)!
  const b = s().addShape(block(50))
  const topB = s().buildOnTop(b)!
  const c = s().addShape(sq())
  expect(shapeById(c).elevation).toBe(150)
  s().setActiveGrid('ground')
  s().updateShapes({ [a]: { height: 300 } })
  expect(gridNamed(topA).height).toBe(300)
  expect(shapeById(b).elevation).toBe(300)
  expect(gridNamed(topB).height).toBe(350)
  expect(shapeById(c).elevation).toBe(350)
  s().undo()
  expect(gridNamed(topA).height).toBe(100)
  expect(shapeById(b).elevation).toBe(100)
  expect(gridNamed(topB).height).toBe(150)
  expect(shapeById(c).elevation).toBe(150)
})

test('a label that changes the height carries the grid', () => {
  const id = s().addShape(crate())
  const labelId = s().addLabel({ name: 'h', height: 100 }, [id])!
  const top = s().buildOnTop(id)!
  const onTop = s().addShape(sq())
  s().setActiveGrid('ground')
  expect(s().updateLabel(labelId, { height: 180 })).toBe(true)
  expect(gridNamed(top).height).toBe(180)
  expect(shapeById(onTop).elevation).toBe(180)
})

test('a plain grid moved under the shape carries its top grid', () => {
  const level = s().addGrid(LEVEL1)!
  const id = s().addShape(crate())
  const top = s().buildOnTop(id)!
  expect(gridNamed(top).height).toBe(400)
  const onTop = s().addShape(sq())
  expect(s().updateGrid(level, { height: 500 })).toBe(true)
  expect(shapeById(id).elevation).toBe(500)
  expect(gridNamed(top).height).toBe(600)
  expect(shapeById(onTop).elevation).toBe(600)
})

test('moving the shape sideways changes nothing above it', () => {
  const { support, top, onTop } = stack()
  const before = shapeById(onTop)
  s().updateShapes({ [support]: { position: [900, 900], rotation: 45 } })
  expect(shapeById(onTop)).toBe(before)
  expect(gridNamed(top).height).toBe(100)
})

test('a refused change moves nothing', () => {
  const id = s().addShape(box(100, 100))
  const labelId = s().addLabel({ name: 'h', height: 300 }, [id])!
  s().setRoom([id], true)
  s().buildOnTop(id)
  s().addShape(sq())
  s().setActiveGrid('ground')
  const before = s().doc
  expect(s().updateLabel(labelId, { height: 30 })).toBe(false)
  expect(s().doc).toBe(before)
})

test("a relative grid's height cannot be typed", () => {
  const { top } = stack()
  expect(s().updateGrid(top, { height: 500 })).toBe(false)
  expect(s().message).toBe('Top of Crate follows the top of its shape. Its height cannot be typed.')
  expect(gridNamed(top).height).toBe(100)
  expect(s().updateGrid(top, { name: 'Deck' })).toBe(true)
  expect(gridNamed(top).name).toBe('Deck')
})

test('deleting the shape leaves its grid and what is on it', () => {
  const { support, top, onTop } = stack()
  s().select([support])
  s().deleteShapes([support])
  expect('on' in gridNamed(top)).toBe(false)
  expect(gridNamed(top).height).toBe(100)
  expect(shapeById(onTop).elevation).toBe(100)
  expect(s().message).toBe('Top of Crate is now an ordinary grid.')
  s().undo()
  expect(gridNamed(top).on).toBe(support)
})

test('deleting the plain grid under the shape does the same', () => {
  const level = s().addGrid(LEVEL1)!
  const id = s().addShape(crate())
  const top = s().buildOnTop(id)!
  const onTop = s().addShape(sq())
  s().deleteGrid(level)
  expect(shapeById(id)).toBeUndefined()
  expect('on' in gridNamed(top)).toBe(false)
  expect(shapeById(onTop)).toBeDefined()
  expect(s().message).toBe(
    'Deleted grid Level 1 and 1 shape. Top of Crate is now an ordinary grid.',
  )
})

test('deleting a relative grid leaves the shape and lands on its base', () => {
  const id = s().addShape(crate())
  const top = s().buildOnTop(id)!
  s().addShape(sq())
  s().deleteGrid(top)
  expect(shapeById(id)).toBeDefined()
  expect(s().doc.shapes).toHaveLength(1)
  expect(active()).toBe('ground')
})

test("undoing Build on top lands on the shape's grid", () => {
  const other = s().addShape(block(350))
  s().buildOnTop(other)
  const level = s().addGrid(LEVEL1)!
  const id = s().addShape(crate())
  s().buildOnTop(id)
  s().undo()
  expect(active()).toBe(level)
})

test('a shape cannot be moved onto its own top', () => {
  const { support, top } = stack()
  s().select([support])
  const before = s().doc
  expect(s().moveToGrid([support], top)).toBe(false)
  expect(s().message).toBe('A shape cannot stand on its own top.')
  expect(s().doc).toBe(before)
})

test('a loop through a chain is refused', () => {
  const a = s().addShape(crate())
  s().buildOnTop(a)
  const b = s().addShape(block(50))
  const topB = s().buildOnTop(b)!
  s().setActiveGrid('ground')
  expect(s().moveToGrid([a], topB)).toBe(false)
  expect('grid' in shapeById(a)).toBe(false)
})

test('Page Down from a relative grid goes to its base, Page Up to the plain grid above', () => {
  const level = s().addGrid(LEVEL1)!
  s().setActiveGrid('ground')
  const id = s().addShape(crate())
  const top = s().buildOnTop(id)!
  s().stepActiveGrid(-1)
  expect(active()).toBe('ground')
  s().setActiveGrid(top)
  s().stepActiveGrid(1)
  expect(active()).toBe(level)
})

test('Page keys from a plain grid skip relative grids', () => {
  const level = s().addGrid(LEVEL1)!
  s().setActiveGrid('ground')
  s().buildOnTop(s().addShape(crate()))
  s().setActiveGrid('ground')
  s().stepActiveGrid(1)
  expect(active()).toBe(level)
})

test('duplicating the shape does not copy its grid', () => {
  const { support } = stack()
  s().select([support])
  const [copy] = s().duplicateShapes([support])
  expect(grids()).toHaveLength(1)
  expect(gridOn(s().doc, copy)).toBeUndefined()
})

test('actions on shape ids ignore shapes that are not on the active grid', () => {
  const ground = s().addShape(sq())
  const labelId = s().addLabel({ name: 't', height: 500 })!
  const level = s().addGrid(LEVEL1)!
  const before = s().doc
  s().deleteShapes([ground])
  expect(s().duplicateShapes([ground])).toEqual([])
  s().setRoom([ground], true)
  s().assignLabel([ground], labelId)
  s().moveToGrid([ground], level)
  expect(s().doc).toBe(before)
})

test('a grid change updates the layout and the selection together', () => {
  const a = s().addShape(crate())
  const b = s().addShape(sq())
  let strays = 0
  const stop = useLayoutStore.subscribe((state) => {
    const on = activeGrid(state.doc).id
    const where = new Map(state.doc.shapes.map((sh) => [sh.id, gridIdOf(sh)]))
    if (state.selection.some((id) => where.get(id) !== on)) strays++
  })
  s().select([a, b])
  const level = s().addGrid(LEVEL1)!
  s().setActiveGrid('ground')
  s().select([a, b])
  s().moveToGrid([b], level)
  s().select([a])
  s().buildOnTop(a)
  s().setActiveGrid(level)
  s().select([b])
  s().deleteGrid(level)
  stop()
  expect(strays).toBe(0)
})

// --- Final review fixes: relative grids ---

const reparses = () => parseLayout(serializeLayout(s().doc)).ok

test('a top grid far above the ground still saves and loads', () => {
  const id = s().addShape(crate())
  s().updateShapes({ [id]: { elevation: 1_000_000 } })
  s().buildOnTop(id)
  expect(grids()[0].height).toBe(1_000_100)
  expect(reparses()).toBe(true)
})

test('a top grid on the highest typed grid still saves and loads', () => {
  s().addGrid({ name: 'Sky', height: 1_000_000 })
  s().buildOnTop(s().addShape(crate()))
  expect(reparses()).toBe(true)
})

test('growing a shape under a top grid past the typed limit still saves and loads', () => {
  const { support } = stack()
  s().updateShapes({ [support]: { height: 1_000_001 } })
  expect(reparses()).toBe(true)
})

test('a change that would make a number too big to save is refused', () => {
  const { support, top } = stack()
  s().updateShapes({ [support]: { elevation: 1.7e308 } })
  const before = s().doc
  const steps = s().past.length
  expect(s().updateShapes({ [support]: { height: 1.7e308 } })).toBe(false)
  expect(s().doc).toBe(before)
  expect(s().past.length).toBe(steps)
  expect(s().message).toBe('That is too far from the ground to keep.')
  expect(Number.isFinite(gridNamed(top).height)).toBe(true)
  expect(reparses()).toBe(true)
})

test('building on a top that is too far to save is refused', () => {
  const id = s().addShape(block(1.7e308))
  s().updateShapes({ [id]: { elevation: 1.7e308 } })
  const before = s().doc
  expect(s().buildOnTop(id)).toBeNull()
  expect(s().doc).toBe(before)
})

// --- Final review fixes: relative grids in the object's properties ---

test('backToSupport leaves a relative grid for the grid its shape is on and selects that shape', () => {
  s().addShape(crate())
  const id = s().addShape(crate())
  s().buildOnTop(id)
  s().addShape(sq())
  s().backToSupport()
  expect(active()).toBe('ground')
  expect(s().selection).toEqual([id])
})

test('backToSupport in a stack goes down one level', () => {
  const a = s().addShape(crate())
  const topA = s().buildOnTop(a)!
  const b = s().addShape(block(50))
  s().buildOnTop(b)
  s().backToSupport()
  expect(active()).toBe(topA)
  expect(s().selection).toEqual([b])
})

test('backToSupport does nothing on a plain grid', () => {
  const id = s().addShape(crate())
  s().addGrid(LEVEL1)
  const before = s().doc
  s().backToSupport()
  expect(s().doc).toBe(before)
  expect(s().selection).toEqual([])
  expect(shapeById(id)).toBeDefined()
})

// --- 3D view state ---

const resetView = () => {
  s().setView3d('closed')
  s().setCeilings(false)
  s().setSplit(0.5)
  s().setPointerIn3d(false)
}

test('the 3D view starts closed and toggles to docked and back', () => {
  resetView()
  expect(s().view3d).toBe('closed')
  s().toggleView3d()
  expect(s().view3d).toBe('docked')
  s().toggleView3d()
  expect(s().view3d).toBe('closed')
})

test('toggling a popped-out view closes it', () => {
  resetView()
  s().setView3d('popped')
  s().toggleView3d()
  expect(s().view3d).toBe('closed')
})

test('the split is clamped', () => {
  resetView()
  s().setSplit(0.05)
  expect(s().split).toBe(0.2)
  s().setSplit(0.95)
  expect(s().split).toBe(0.8)
  s().setSplit(0.4)
  s().setSplit(NaN)
  expect(s().split).toBe(0.4)
})

test('view state is not part of the layout or of undo', () => {
  resetView()
  s().addShape(sq())
  const before = s().doc
  const steps = s().past.length
  s().toggleView3d()
  s().setCeilings(true)
  s().setSplit(0.3)
  s().setPointerIn3d(true)
  s().frameAll()
  expect(s().doc).toBe(before)
  expect(s().past.length).toBe(steps)
  s().newDocument()
  expect(s().view3d).toBe('docked')
  expect(s().ceilings).toBe(true)
  expect(s().split).toBe(0.3)
  resetView()
})

test('frameAll bumps the token', () => {
  const token = s().frameToken
  s().frameAll()
  expect(s().frameToken).toBe(token + 1)
})

// --- Selecting and moving in 3D ---

test('lifting a shape during a drag carries its relative grid', () => {
  const { support, top, onTop } = stack()
  s().beginGesture()
  s().updateShapes({ [support]: { elevation: 200 } }, { transient: true })
  expect(s().gestureActive).toBe(true)
  expect(gridNamed(top).height).toBe(300)
  expect(shapeById(onTop).elevation).toBe(300)
  s().endGesture()
})

test('ending the lift keeps it as one undo step', () => {
  const { support, top, onTop } = stack()
  const steps = s().past.length
  s().beginGesture()
  s().updateShapes({ [support]: { elevation: 100 } }, { transient: true })
  s().updateShapes({ [support]: { elevation: 200 } }, { transient: true })
  s().endGesture()
  expect(s().past.length).toBe(steps + 1)
  expect(gridNamed(top).height).toBe(300)
  s().undo()
  expect(shapeById(support).elevation).toBe(0)
  expect(gridNamed(top).height).toBe(100)
  expect(shapeById(onTop).elevation).toBe(100)
})

test('cancelling the lift puts the whole stack back', () => {
  const { support, top, onTop } = stack()
  s().beginGesture()
  s().updateShapes({ [support]: { elevation: 200 } }, { transient: true })
  s().cancelGesture()
  expect(shapeById(support).elevation).toBe(0)
  expect(gridNamed(top).height).toBe(100)
  expect(shapeById(onTop).elevation).toBe(100)
})

test('a lift that returns to where it began leaves no undo step', () => {
  const { support, top } = stack()
  const steps = s().past.length
  s().beginGesture()
  s().updateShapes({ [support]: { elevation: 200 } }, { transient: true })
  s().updateShapes({ [support]: { elevation: 0 } }, { transient: true })
  s().endGesture()
  expect(s().past.length).toBe(steps)
  expect(gridNamed(top).height).toBe(100)
})

test('a sideways drag does not disturb relative grids', () => {
  const { support } = stack()
  const before = s().doc.grids
  s().beginGesture()
  s().updateShapes({ [support]: { position: [300, 0] } }, { transient: true })
  expect(s().doc.grids).toBe(before)
  s().endGesture()
})

const withSelectTool = () => s().setTool('select')

test('pick3d selects a shape on the active grid', () => {
  withSelectTool()
  const a = s().addShape(sq())
  s().select([])
  s().pick3d(a, false)
  expect(s().selection).toEqual([a])
})

test('pick3d on a shape of another grid switches grid first', () => {
  withSelectTool()
  const ground = s().addShape(sq())
  s().addGrid(LEVEL1)
  s().pick3d(ground, false)
  expect(active()).toBe('ground')
  expect(s().selection).toEqual([ground])
})

test('pick3d with Shift adds and removes on the active grid', () => {
  withSelectTool()
  const a = s().addShape(sq())
  const b = s().addShape(sq())
  s().pick3d(a, false)
  s().pick3d(b, true)
  expect(s().selection).toEqual([a, b])
  s().pick3d(a, true)
  expect(s().selection).toEqual([b])
})

test('pick3d with Shift on a shape of another grid replaces the selection', () => {
  withSelectTool()
  const ground = s().addShape(sq())
  const level = s().addGrid(LEVEL1)!
  const upper = s().addShape(sq())
  expect(s().selection).toEqual([upper])
  s().pick3d(ground, true)
  expect(active()).toBe('ground')
  expect(s().selection).toEqual([ground])
  expect(level).toBeDefined()
})

test('pick3d on empty space clears; with Shift it keeps', () => {
  withSelectTool()
  const a = s().addShape(sq())
  s().pick3d(null, true)
  expect(s().selection).toEqual([a])
  s().pick3d(null, false)
  expect(s().selection).toEqual([])
})

test('pick3d does nothing but say so with another tool active', () => {
  const ground = s().addShape(sq())
  const level = s().addGrid(LEVEL1)!
  s().setTool('pen')
  s().setPenPoints([[0, 0]])
  s().pick3d(ground, false)
  expect(active()).toBe(level)
  expect(s().selection).toEqual([])
  expect(s().penPoints).toEqual([[0, 0]])
  expect(s().message).toBe('Switch to the Select tool (V) to pick things in 3D.')
  s().showMessage('untouched')
  s().pick3d(null, false)
  expect(s().message).toBe('untouched')
  withSelectTool()
})

test('pick3d with a menu open closes the menu and nothing else', () => {
  withSelectTool()
  const a = s().addShape(sq())
  const b = s().addShape(sq())
  s().select([a])
  s().openGridMenu()
  s().pick3d(b, false)
  expect(s().gridMenuOpen).toBe(false)
  expect(s().selection).toEqual([a])
  s().openLabelMenu()
  s().pick3d(b, false)
  expect(s().labelMenuOpen).toBe(false)
  expect(s().selection).toEqual([a])
})

// --- Placing on a surface ---

const square = (size: number): Vec2[] => [
  [-size / 2, -size / 2],
  [size / 2, -size / 2],
  [size / 2, size / 2],
  [-size / 2, size / 2],
]
const crateAt = (position: Vec2) =>
  makeShape({ position, footprint: square(100), height: 100, name: 'Crate' })

test('placeOn a top with no grid makes Top of it, puts the shape there and switches to it, one undo step', () => {
  const crate = s().addShape(crateAt([0, 0]))
  const steps = s().past.length
  const id = s().placeOn(makeShape({ position: [0, 0], footprint: square(50) }), {
    kind: 'top',
    shapeId: crate,
  })!
  const grid = gridOn(s().doc, crate)!
  expect(grid.name).toBe('Top of Crate')
  const placed = s().doc.shapes.find((sh) => sh.id === id)!
  expect(placed.grid).toBe(grid.id)
  expect(placed.elevation).toBe(100)
  expect(activeGrid(s().doc).id).toBe(grid.id)
  expect(s().selection).toEqual([id])
  expect(s().past.length).toBe(steps + 1)
})

test('placeOn reuses the relative grid a shape already has', () => {
  const crate = s().addShape(crateAt([0, 0]))
  const grid = s().buildOnTop(crate)!
  s().setActiveGrid(GROUND_ID)
  s().placeOn(makeShape({ position: [0, 0], footprint: square(50) }), { kind: 'top', shapeId: crate })
  expect(docGrids(s().doc).filter((g) => g.on === crate)).toHaveLength(1)
  expect(activeGrid(s().doc).id).toBe(grid)
})

test('undoing a placement removes the shape and the grid it made, back on the grid the user was on', () => {
  const crate = s().addShape(crateAt([0, 0]))
  s().placeOn(makeShape({ position: [0, 0], footprint: square(50) }), { kind: 'top', shapeId: crate })
  s().undo()
  expect(s().doc.shapes).toHaveLength(1)
  expect(gridOn(s().doc, crate)).toBeUndefined()
  expect(activeGrid(s().doc).id).toBe(GROUND_ID)
  s().redo()
  expect(activeGrid(s().doc).id).toBe(gridOn(s().doc, crate)!.id)
})

test('undo goes back to the grid the user was on, not the one the shape below stands on', () => {
  const l1 = s().addGrid({ name: 'Level 1', height: 300 })!
  const l2 = s().addGrid({ name: 'Level 2', height: 600 })!
  s().setActiveGrid(l2)
  const platform = s().addShape(crateAt([0, 0]))
  s().setActiveGrid(l1)
  s().placeOn(makeShape({ position: [0, 0], footprint: square(50) }), {
    kind: 'top',
    shapeId: platform,
  })
  s().undo()
  expect(activeGrid(s().doc).id).toBe(l1)
})

test('placeOn open floor lands on that grid and switches to it', () => {
  const crate = s().addShape(crateAt([0, 0]))
  s().buildOnTop(crate)
  const id = s().placeOn(makeShape({ position: [300, 0], footprint: square(50) }), {
    kind: 'floor',
    gridId: GROUND_ID,
  })!
  expect(activeGrid(s().doc).id).toBe(GROUND_ID)
  expect(s().doc.shapes.find((sh) => sh.id === id)!.elevation).toBe(0)
  expect(s().selection).toEqual([id])
})

test('placeOn a shape that is gone is refused and changes nothing', () => {
  const before = s().doc
  expect(
    s().placeOn(makeShape({ position: [0, 0], footprint: square(50) }), { kind: 'top', shapeId: 'nope' }),
  ).toBeNull()
  expect(s().doc).toBe(before)
})

test('lockedFor: the button, and Shift doing the opposite for one press', () => {
  expect(lockedFor(false, false)).toBe(false)
  expect(lockedFor(false, true)).toBe(true)
  expect(lockedFor(true, false)).toBe(true)
  expect(lockedFor(true, true)).toBe(false)
})

test('Lock to grid starts off and can be turned on and off', () => {
  expect(s().lockToGrid).toBe(false)
  s().setLockToGrid(true)
  expect(s().lockToGrid).toBe(true)
  s().setLockToGrid(false)
  expect(s().lockToGrid).toBe(false)
})

test('placeAim is set only when it changes', () => {
  s().setPlaceAim({ targetId: 'a', text: 'Places on Top of A' })
  const first = s().placeAim
  s().setPlaceAim({ targetId: 'a', text: 'Places on Top of A' })
  expect(s().placeAim).toBe(first)
  s().setPlaceAim(null)
  expect(s().placeAim).toBeNull()
})

test('the Pen forgets its surface when its points are cleared', () => {
  s().setPenSurface({ kind: 'floor', gridId: GROUND_ID })
  s().setPenPoints([[0, 0]])
  s().setPenPoints([])
  expect(s().penSurface).toBeNull()
  s().setPenSurface({ kind: 'floor', gridId: GROUND_ID })
  s().setTool('select')
  expect(s().penSurface).toBeNull()
})

// --- Undo and redo of a placement, more than once (review finding) ---

test('undo and redo of a placement go to the right grid every time round', () => {
  const l1 = s().addGrid({ name: 'Level 1', height: 300 })!
  const l2 = s().addGrid({ name: 'Level 2', height: 600 })!
  s().setActiveGrid(l2)
  const platform = s().addShape(crateAt([0, 0]))
  s().setActiveGrid(l1)
  const id = s().placeOn(makeShape({ position: [0, 0], footprint: square(50) }), {
    kind: 'top',
    shapeId: platform,
  })!
  const top = gridOn(s().doc, platform)!.id
  for (let round = 0; round < 3; round++) {
    s().undo()
    expect(activeGrid(s().doc).id).toBe(l1)
    s().redo()
    expect(activeGrid(s().doc).id).toBe(top)
    expect(s().doc.shapes.some((sh) => sh.id === id)).toBe(true)
  }
})

test('a placement on a top that already had its grid undoes to the grid the user was on, every time', () => {
  const crate = s().addShape(crateAt([0, 0]))
  s().buildOnTop(crate)
  s().setActiveGrid(GROUND_ID)
  s().placeOn(makeShape({ position: [0, 0], footprint: square(50) }), { kind: 'top', shapeId: crate })
  for (let round = 0; round < 2; round++) {
    s().undo()
    expect(activeGrid(s().doc).id).toBe(GROUND_ID)
    s().redo()
    expect(activeGrid(s().doc).id).toBe(gridOn(s().doc, crate)!.id)
  }
})

test('changing the cell size between undo and redo keeps the placement on its own grid', () => {
  const crate = s().addShape(crateAt([0, 0]))
  const id = s().placeOn(makeShape({ position: [0, 0], footprint: square(50) }), {
    kind: 'top',
    shapeId: crate,
  })!
  s().setGridSize(50)
  s().undo()
  expect(activeGrid(s().doc).id).toBe(GROUND_ID)
  s().setGridSize(25)
  s().redo()
  expect(activeGrid(s().doc).id).toBe(gridOn(s().doc, crate)!.id)
  expect(s().doc.shapes.some((sh) => sh.id === id)).toBe(true)
})

test('undoing a step that came after a placement keeps the user on the grid they are on', () => {
  const crate = s().addShape(crateAt([0, 0]))
  s().placeOn(makeShape({ position: [0, 0], footprint: square(50) }), { kind: 'top', shapeId: crate })
  s().nudgeSelection(100, 0)
  s().setActiveGrid(GROUND_ID)
  s().undo()
  expect(activeGrid(s().doc).id).toBe(GROUND_ID)
})

// --- Zones ---

const inZone = (id: string) => s().doc.shapes.find((sh) => sh.id === id)?.zone

test('addZone adds a zone, makes it active, one undo step; a bad name is refused', () => {
  const steps = s().past.length
  const id = s().addZone('Hallway')!
  expect(s().doc.zones).toEqual([{ id, name: 'Hallway' }])
  expect(s().doc.activeZone).toBe(id)
  expect(s().past.length).toBe(steps + 1)
  expect(s().addZone('hallway')).toBeNull()
  expect(s().message).toBe('There is already a zone called Hallway.')
})

test('new shapes go into the active zone, by addShape and by placeOn', () => {
  const hall = s().addZone('Hallway')!
  const a = s().addShape(sq())
  expect(inZone(a)).toBe(hall)
  const b = s().placeOn(makeShape({ position: [500, 0], footprint: square(50) }), { kind: 'floor', gridId: GROUND_ID })!
  expect(inZone(b)).toBe(hall)
})

test('a duplicate stays in the zone of what it copied', () => {
  const a = s().addShape(sq())
  s().addZone('Hallway')
  s().select([a])
  const [copy] = s().duplicateShapes([a])
  expect(inZone(copy)).toBeUndefined()
})

test('a hidden shape cannot be selected, and hiding a zone drops its shapes from the selection', () => {
  const a = s().addShape(sq())
  s().addZone('Hallway')
  s().setZoneHidden('world', true)
  s().select([a])
  expect(s().selection).toEqual([])
  s().setActiveZone('world')
  s().select([a])
  expect(s().selection).toEqual([a])
  const hall = s().doc.zones![0].id
  s().moveToZone([a], hall)
  s().select([a])
  s().setZoneHidden(hall, true)
  expect(s().selection).toEqual([])
})

test('the active zone cannot be hidden', () => {
  const hall = s().addZone('Hallway')!
  s().setZoneHidden(hall, true)
  expect(s().doc.hiddenZones).toBeUndefined()
  expect(s().message).toBe('Make another zone active before hiding this one.')
})

test('hiding and choosing the active zone are not undo steps', () => {
  const hall = s().addZone('Hallway')!
  const steps = s().past.length
  s().setZoneHidden('world', true)
  expect(s().doc.hiddenZones).toEqual(['world'])
  s().setActiveZone('world')
  // Making World active shows it.
  expect(s().doc.hiddenZones).toBeUndefined()
  s().setActiveZone(hall)
  expect(s().past.length).toBe(steps)
})

test("undoing a zone's creation falls back to World; redo brings the zone back with World still active", () => {
  const hall = s().addZone('Hallway')!
  s().undo()
  expect(s().doc.zones).toBeUndefined()
  expect(s().doc.activeZone).toBeUndefined()
  s().redo()
  expect(s().doc.zones?.[0].id).toBe(hall)
  expect(s().doc.activeZone).toBeUndefined()
})

test('a hidden zone stays hidden when an earlier step is undone', () => {
  const hall = s().addZone('Hallway')!
  s().setActiveZone('world')
  s().addShape(sq())
  s().setZoneHidden(hall, true)
  s().undo()
  expect(s().doc.hiddenZones).toEqual([hall])
})

test('renameZone renames; deleteZone moves its shapes to World in one undo step', () => {
  const hall = s().addZone('Hallway')!
  const a = s().addShape(sq())
  expect(s().renameZone(hall, 'Corridor')).toBe(true)
  expect(s().doc.zones?.[0].name).toBe('Corridor')
  const steps = s().past.length
  s().deleteZone(hall)
  expect(inZone(a)).toBeUndefined()
  expect(s().doc.zones).toBeUndefined()
  expect(s().past.length).toBe(steps + 1)
  expect(s().message).toBe('Deleted zone Corridor; 1 shape moved to World.')
  s().undo()
  expect(inZone(a)).toBe(hall)
})

test('moveToZone moves shapes in one undo step and says when the zone is hidden', () => {
  const a = s().addShape(sq())
  const hall = s().addZone('Hallway')!
  s().setActiveZone('world')
  s().setZoneHidden(hall, true)
  const steps = s().past.length
  expect(s().moveToZone([a], hall)).toBe(true)
  expect(inZone(a)).toBe(hall)
  expect(s().past.length).toBe(steps + 1)
  expect(s().message).toBe('1 shape moved to Hallway, which is hidden.')
})

test('deleting a grid says how many of its shapes were hidden', () => {
  const l2 = s().addGrid({ name: 'Level 2', height: 600 })!
  s().addShape(sq())
  const hall = s().addZone('Hallway')!
  s().addShape(sq())
  s().setActiveZone('world')
  s().setZoneHidden(hall, true)
  s().deleteGrid(l2)
  expect(s().message).toBe('Deleted grid Level 2 and 2 shapes (1 in hidden zones).')
})

test('opening the Zones pop-out closes the others', () => {
  s().openGridMenu()
  s().openZoneMenu()
  expect(s().zoneMenuOpen).toBe(true)
  expect(s().gridMenuOpen).toBe(false)
  s().openGridMenu()
  expect(s().zoneMenuOpen).toBe(false)
})

// --- Hidden shapes cannot be built on (review findings) ---

/** A crate in zone Boss with its top grid, and a visible wall in World; Boss hidden, World active. */
const hiddenCrate = () => {
  const boss = s().addZone('Boss')!
  const crate = s().addShape(crateAt([0, 0]))
  const top = s().buildOnTop(crate)!
  s().setActiveGrid(GROUND_ID)
  s().setActiveZone('world')
  const wall = s().addShape(crateAt([500, 0]))
  s().setZoneHidden(boss, true)
  return { boss, crate, top, wall }
}

test("moveToGrid refuses the top of a hidden shape", () => {
  const { top, wall } = hiddenCrate()
  expect(s().moveToGrid([wall], top)).toBe(false)
  expect(s().doc.shapes.find((sh) => sh.id === wall)!.grid).toBeUndefined()
  expect(s().message).toBe('That grid is on top of a shape in a hidden zone.')
})

test('placeOn refuses the top of a hidden shape', () => {
  const { crate } = hiddenCrate()
  const before = s().doc
  expect(s().placeOn(makeShape({ position: [0, 0], footprint: square(50) }), { kind: 'top', shapeId: crate })).toBeNull()
  expect(s().doc).toBe(before)
})

test('hiding the zone of the shape a Pen outline started on drops the outline', () => {
  const boss = s().addZone('Boss')!
  const crate = s().addShape(crateAt([0, 0]))
  s().setActiveZone('world')
  s().setTool('pen')
  s().setPenSurface({ kind: 'top', shapeId: crate })
  s().setPenPoints([[0, 0], [100, 0]])
  s().setZoneHidden(boss, true)
  expect(s().penPoints).toEqual([])
  expect(s().penSurface).toBeNull()
})

test('a label edit refused because of a hidden shape names its zone', () => {
  const a = s().addShape(sq())
  const boss = s().addZone('Boss')!
  const b = s().addShape(sq())
  const labelId = s().addLabel({ name: 'h', height: 300 }, [a, b])!
  s().setRoom([b], true)
  s().setActiveZone('world')
  s().setZoneHidden(boss, true)
  expect(s().updateLabel(labelId, { height: 40 })).toBe(false)
  expect(s().message).toBe('A room in Boss (hidden): A room must be taller than twice its wall thickness.')
})
