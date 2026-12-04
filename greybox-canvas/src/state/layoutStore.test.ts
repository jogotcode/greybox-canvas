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
