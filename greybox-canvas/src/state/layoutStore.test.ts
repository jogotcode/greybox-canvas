import { beforeEach, expect, test } from 'vitest'
import { toWorld } from '../model/geometry'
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
