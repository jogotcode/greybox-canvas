import * as THREE from 'three'
import { beforeEach, expect, test } from 'vitest'
import { solidsFor } from '../model/solids'
import { presetById } from '../model/presets'
import { bounds, toWorld } from '../model/geometry'
import { activeGrid, gridOn } from '../model/grids'
import { emptyDocument } from '../model/types'
import type { Shape, Vec2 } from '../model/types'
import { makeShape, useLayoutStore } from '../state/layoutStore'
import { attachEditing } from './editing'
import type { EditingView, Readout } from './editing'
import { geometryFor } from './geometry'
import type { FaceMark, ToolMark } from './LevelView'
import { pickHit, pickHits } from './picking'
import type { Ray } from './rays'

const store = () => useLayoutStore.getState()
const WIDTH = 1000
const HEIGHT = 700

interface FakeEvent {
  pointerId?: number
  button?: number
  buttons?: number
  shiftKey?: boolean
  altKey?: boolean
  clientX?: number
  clientY?: number
}
type Listener = (e: Required<FakeEvent> & { stopImmediatePropagation(): void }) => void

/** Something listeners can be put on and events fired at, capture listeners first. */
class FakeTarget {
  listeners: { type: string; fn: Listener; capture: boolean }[] = []
  addEventListener(type: string, fn: Listener, capture = false) {
    this.listeners.push({ type, fn, capture })
  }
  removeEventListener(type: string, fn: Listener, capture = false) {
    this.listeners = this.listeners.filter(
      (l) => !(l.type === type && l.fn === fn && l.capture === capture),
    )
  }
  fire(type: string, init: FakeEvent = {}) {
    let stopped = false
    const event = {
      pointerId: 1,
      button: 0,
      buttons: 0,
      shiftKey: false,
      altKey: false,
      clientX: 0,
      clientY: 0,
      ...init,
      stopImmediatePropagation() {
        stopped = true
      },
    }
    const ordered = [
      ...this.listeners.filter((l) => l.capture),
      ...this.listeners.filter((l) => !l.capture),
    ]
    for (const l of ordered) {
      if (stopped) break
      if (l.type === type) l.fn(event)
    }
    return event
  }
}

/** The canvas, as far as editing uses it: listeners and pointer capture. */
class FakeCanvas extends FakeTarget {
  captured = new Set<number>()
  window = new FakeTarget()
  ownerDocument = { defaultView: this.window }
  setPointerCapture(id: number) {
    this.captured.add(id)
  }
  hasPointerCapture(id: number) {
    return this.captured.has(id)
  }
  releasePointerCapture(id: number) {
    if (this.captured.delete(id)) this.fire('lostpointercapture', { pointerId: id })
  }
  fire(type: string, init: FakeEvent = {}) {
    const event = super.fire(type, init)
    // A browser lets go of a captured pointer once it is released or cancelled.
    if (type === 'pointerup' || type === 'pointercancel') this.releasePointerCapture(event.pointerId)
    return event
  }
}

/** A stand-in for the 3D view: a real camera, and real picking against the layout's solids. */
function makeView(cameraAt: [number, number, number], lookAt: [number, number, number]) {
  const camera = new THREE.PerspectiveCamera(50, WIDTH / HEIGHT, 10, 400000)
  camera.position.set(...cameraAt)
  camera.lookAt(...lookAt)
  camera.updateMatrixWorld()
  const raycaster = new THREE.Raycaster()
  const log = {
    camera: [] as boolean[],
    onArrow: false,
    marks: [] as (ToolMark | null)[],
    faces: [] as (FaceMark | null)[],
  }
  const view: EditingView = {
    rayAt(x, y): Ray {
      raycaster.setFromCamera(new THREE.Vector2((x / WIDTH) * 2 - 1, 1 - (y / HEIGHT) * 2), camera)
      const { origin: o, direction: d } = raycaster.ray
      return { origin: [o.x, o.y, o.z], direction: [d.x, d.y, d.z] }
    },
    hitAt(ray) {
      const meshes = store().doc.shapes.flatMap((sh) =>
        solidsFor(sh).map((solid) => {
          const mesh = new THREE.Mesh(geometryFor(solid))
          mesh.userData.shapeId = sh.id
          return mesh
        }),
      )
      return pickHit(ray, meshes)
    },
    hitsAt(ray) {
      const meshes = store().doc.shapes.flatMap((sh) =>
        solidsFor(sh).map((solid) => {
          const mesh = new THREE.Mesh(geometryFor(solid))
          mesh.userData.shapeId = sh.id
          mesh.userData.kind = solid.kind
          return mesh
        }),
      )
      return pickHits(ray, meshes)
    },
    arrowAt: () => log.onArrow,
    setHover() {},
    setOutline(mark) {
      log.marks.push(mark)
    },
    setFaceOutline(face) {
      log.faces.push(face)
    },
    setCameraEnabled(on) {
      log.camera.push(on)
    },
    screenPoint: () => [0, 0],
  }
  /** Where a point of the level is on the canvas. */
  const screen = (x: number, height: number, y: number): Vec2 => {
    const p = new THREE.Vector3(x, height, y).project(camera)
    return [((p.x + 1) / 2) * WIDTH, ((1 - p.y) / 2) * HEIGHT]
  }
  return { view, log, screen }
}

const SQUARE: Vec2[] = [
  [-50, -50],
  [50, -50],
  [50, 50],
  [-50, 50],
]

let detach: (() => void) | null = null

/**
 * One selected 100 cm block at a position, the Select tool, and editing attached. The camera
 * looks down at the block from one side unless it is given a place to stand.
 */
function setup(
  position: Vec2,
  extra: Partial<Shape> = {},
  camera?: { at: [number, number, number]; lookAt: [number, number, number] },
) {
  detach?.()
  store().loadDocument(emptyDocument())
  store().setTool('select')
  const id = store().addShape(makeShape({ position, footprint: SQUARE, height: 100, ...extra }))
  store().select([id])
  const el = new FakeCanvas()
  const rig = makeView(
    camera?.at ?? [position[0] + 30, 900, position[1] + 700],
    camera?.lookAt ?? [position[0], 50, position[1]],
  )
  const readouts: (Readout | null)[] = []
  detach = attachEditing(
    el as unknown as HTMLCanvasElement,
    () => rig.view,
    (readout) => readouts.push(readout),
  )
  /** The middle of the block's top face, on the canvas. */
  const [x, y] = rig.screen(position[0], (extra.elevation ?? 0) + 100, position[1])
  return { id, el, x, y, readouts, ...rig }
}
const shapeOf = (id: string) => store().doc.shapes.find((sh) => sh.id === id)!

beforeEach(() => {
  detach?.()
  detach = null
  store().setSpaceHeld(false)
  store().setLockToGrid(false)
  store().setPlaceAim(null)
})

// --- A click is not a drag ---

test('a click on a selected shape that is off the cell lines does not move it', () => {
  const { id, el, x, y } = setup([80, 120]) // its bounding-box corner is at [30, 70]
  const steps = store().past.length
  el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  el.fire('pointermove', { clientX: x + 1, clientY: y, buttons: 1 })
  el.fire('pointerup', { clientX: x + 1, clientY: y })
  expect(shapeOf(id).position).toEqual([80, 120])
  expect(store().past.length).toBe(steps)
  expect(store().selection).toEqual([id])
})

test('a Shift-click on a selected shape takes it out of the selection without moving it', () => {
  const { id, el, x, y } = setup([80, 120])
  const steps = store().past.length
  el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1, shiftKey: true })
  el.fire('pointermove', { clientX: x + 1, clientY: y + 1, buttons: 1, shiftKey: true })
  el.fire('pointerup', { clientX: x + 1, clientY: y + 1, shiftKey: true })
  expect(shapeOf(id).position).toEqual([80, 120])
  expect(store().selection).toEqual([])
  expect(store().past.length).toBe(steps)
})

test('a click on the lift arrow does not lift a shape that is off the cell lines', () => {
  const { id, el, x, y, log } = setup([50, 50], { elevation: 30 })
  log.onArrow = true
  const steps = store().past.length
  el.fire('pointerdown', { clientX: x, clientY: y - 40, buttons: 1 })
  el.fire('pointermove', { clientX: x, clientY: y - 39, buttons: 1 })
  el.fire('pointerup', { clientX: x, clientY: y - 39 })
  expect(shapeOf(id).elevation).toBe(30)
  expect(store().past.length).toBe(steps)
})

test('no gesture is open while a press has not yet become a drag', () => {
  const { el, x, y } = setup([50, 50])
  el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  el.fire('pointermove', { clientX: x + 2, clientY: y, buttons: 1 })
  expect(store().gestureActive).toBe(false)
  el.fire('pointermove', { clientX: x + 40, clientY: y, buttons: 1 })
  expect(store().gestureActive).toBe(true)
  el.fire('pointerup', { clientX: x + 40, clientY: y })
  expect(store().gestureActive).toBe(false)
})

test('a drag that comes back to where it was pressed is still not a click', () => {
  const { id, el, x, y } = setup([50, 50])
  el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1, shiftKey: true })
  el.fire('pointermove', { clientX: x + 80, clientY: y, buttons: 1, shiftKey: true })
  el.fire('pointermove', { clientX: x, clientY: y, buttons: 1, shiftKey: true })
  el.fire('pointerup', { clientX: x, clientY: y, shiftKey: true })
  expect(store().selection).toEqual([id])
})

// --- What already worked, pinned ---

test('a drag past the click range moves the selected shape in one undo step', () => {
  const { id, el, x, y, log } = setup([50, 50])
  const steps = store().past.length
  el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  expect(log.camera).toEqual([false])
  el.fire('pointermove', { clientX: x + 60, clientY: y, buttons: 1 })
  el.fire('pointermove', { clientX: x + 120, clientY: y, buttons: 1 })
  el.fire('pointerup', { clientX: x + 120, clientY: y })
  const [px, py] = shapeOf(id).position
  expect(px).toBeGreaterThan(50)
  expect(px % 50).toBe(0)
  expect(py).toBe(50)
  expect(store().past.length).toBe(steps + 1)
  expect(log.camera).toEqual([false, true])
  expect(el.captured.size).toBe(0)
})

test('a press on a shape that is not selected belongs to the camera, and a click picks it', () => {
  const { id, el, x, y, log } = setup([50, 50])
  store().select([])
  el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  el.fire('pointermove', { clientX: x + 200, clientY: y, buttons: 1 })
  expect(shapeOf(id).position).toEqual([50, 50])
  expect(log.camera).toEqual([])
  el.fire('pointerup', { clientX: x + 200, clientY: y })
  expect(store().selection).toEqual([])
  el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  el.fire('pointerup', { clientX: x, clientY: y })
  expect(store().selection).toEqual([id])
})

test('with a menu open a press only closes it, and the camera never hears of it', () => {
  const { id, el, x, y } = setup([50, 50])
  store().openGridMenu()
  let cameraHeard = false
  el.addEventListener('pointerdown', () => {
    cameraHeard = true
  })
  el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  el.fire('pointermove', { clientX: x + 60, clientY: y, buttons: 1 })
  el.fire('pointerup', { clientX: x + 60, clientY: y })
  expect(store().gridMenuOpen).toBe(false)
  expect(cameraHeard).toBe(false)
  expect(shapeOf(id).position).toEqual([50, 50])
  expect(store().gestureActive).toBe(false)
})

test('taking the view away in the middle of a drag closes the gesture and frees the camera', () => {
  const { el, x, y, log } = setup([50, 50])
  const steps = store().past.length
  el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  el.fire('pointermove', { clientX: x + 60, clientY: y, buttons: 1 })
  detach?.()
  detach = null
  expect(store().gestureActive).toBe(false)
  expect(store().past.length).toBe(steps + 1)
  expect(log.camera).toEqual([false, true])
  expect(el.listeners).toEqual([])
  expect(el.window.listeners).toEqual([])
  expect(el.captured.size).toBe(0)
})

// --- A drag whose release goes missing ---

test('a drag ends when the left button is no longer down, even if no release was heard', () => {
  const { id, el, x, y, log } = setup([50, 50])
  el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  el.fire('pointermove', { clientX: x + 60, clientY: y, buttons: 1 })
  const held = shapeOf(id).position
  el.fire('pointermove', { clientX: x + 300, clientY: y, buttons: 0 })
  expect(shapeOf(id).position).toEqual(held)
  expect(store().gestureActive).toBe(false)
  expect(log.camera).toEqual([false, true])
})

test('letting go of left while right is held ends the drag', () => {
  const { id, el, x, y } = setup([50, 50])
  el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  el.fire('pointermove', { clientX: x + 60, clientY: y, buttons: 1 })
  el.fire('pointermove', { clientX: x + 60, clientY: y, buttons: 3 })
  const held = shapeOf(id).position
  el.fire('pointermove', { clientX: x + 200, clientY: y, buttons: 2 })
  expect(shapeOf(id).position).toEqual(held)
  expect(store().gestureActive).toBe(false)
})

test('another pointer does not steer or end a drag', () => {
  const { id, el, x, y } = setup([50, 50])
  el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  el.fire('pointermove', { clientX: x + 60, clientY: y, buttons: 1 })
  const held = shapeOf(id).position
  el.fire('pointermove', { pointerId: 2, clientX: x + 300, clientY: y, buttons: 1 })
  el.fire('pointerup', { pointerId: 2, clientX: x + 300, clientY: y })
  expect(shapeOf(id).position).toEqual(held)
  expect(store().gestureActive).toBe(true)
  el.fire('pointerup', { clientX: x + 60, clientY: y })
  expect(store().gestureActive).toBe(false)
})

test('the window losing focus ends a drag', () => {
  const { el, x, y, log } = setup([50, 50])
  el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  el.fire('pointermove', { clientX: x + 60, clientY: y, buttons: 1 })
  el.window.fire('blur')
  expect(store().gestureActive).toBe(false)
  expect(log.camera).toEqual([false, true])
  expect(el.captured.size).toBe(0)
})

test('a cancelled press is forgotten: a later stray release picks nothing', () => {
  const { el, x, y } = setup([50, 50])
  store().select([])
  el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  el.fire('pointercancel', { clientX: x, clientY: y })
  el.fire('pointerup', { clientX: x + 1, clientY: y })
  expect(store().selection).toEqual([])
})

// --- Placing shapes with the Shape tool ---

/** Switches to the Shape tool with nothing selected; returns where a point of the ground is on the canvas. */
const placing = (rig: ReturnType<typeof setup>) => {
  store().setTool('shape')
  store().select([])
  return (x: number, y: number, height = 0) => rig.screen(x, height, y)
}
const added = () => store().doc.shapes.slice(1)
const square100 = presetById('rectangle').generate(100, 100)

test('with the Shape tool a click places the preset at the default size on the cell under the pointer', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const steps = store().past.length
  const [x, y] = at(230, 170)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x, clientY: y })
  expect(added()).toHaveLength(1)
  const [placed] = added()
  expect(placed.position).toEqual([250, 150])
  expect(placed.footprint).toEqual(square100)
  expect(placed.height).toBe(300)
  expect(placed.name).toBe('Rectangle')
  expect(store().selection).toEqual([placed.id])
  expect(store().past.length).toBe(steps + 1)
  expect(store().tool).toBe('shape')
  expect(rig.log.camera).toEqual([false, true])
})

test('a click with a few pixels of hand movement, far from the floor, still places the default size', () => {
  // From this far away three pixels cover more than one 10 cm cell.
  const rig = setup([50, 50], {}, { at: [50, 9000, 8050], lookAt: [50, 50, 50] })
  const at = placing(rig)
  store().setGridSize(10)
  const [x, y] = at(233, 174)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x + 3, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x + 3, clientY: y })
  expect(added()[0].footprint).toEqual(square100)
  expect(added()[0].position).toEqual([280, 220])
})

test('a drag draws the preset between the snapped ends, in one undo step', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const steps = store().past.length
  const [x0, y0] = at(210, 90)
  const [x1, y1] = at(490, 310)
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x1, clientY: y1 })
  const [placed] = added()
  expect(placed.position).toEqual([350, 200])
  expect(placed.footprint).toEqual(presetById('rectangle').generate(300, 200))
  expect(store().past.length).toBe(steps + 1)
})

test('nothing is in the layout until the release, and the mark shows what is being drawn', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const steps = store().past.length
  const [x0, y0] = at(210, 90)
  const [x1, y1] = at(490, 310)
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1 })
  expect(added()).toHaveLength(0)
  expect(store().past.length).toBe(steps)
  expect(store().gestureActive).toBe(false)
  expect(rig.log.marks.at(-1)).toEqual({
    points: [[200, 100], [500, 100], [500, 300], [200, 300]],
    height: 0,
    drawing: true,
  })
  expect(rig.readouts.at(-1)?.text).toBe('300 x 200')
  rig.el.fire('pointerup', { clientX: x1, clientY: y1 })
  expect(rig.log.marks.at(-1)).toBeNull()
  expect(rig.readouts.at(-1)).toBeNull()
})

test('Alt draws freely', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x0, y0] = at(210, 90)
  const [x1, y1] = at(487, 312)
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1, altKey: true })
  rig.el.fire('pointerup', { clientX: x1, clientY: y1, altKey: true })
  const [placed] = added()
  // The start was snapped to [200, 100]; the free end is where the pointer was, to a tenth.
  expect(placed.position[0]).toBeCloseTo(343.5, 0)
  expect(placed.position[1]).toBeCloseTo(206, 0)
})

test('a drag that covers less than a cell places the default size', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x0, y0] = at(210, 110)
  const [x1, y1] = at(270, 160)
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x1, clientY: y1 })
  expect(added()[0].position).toEqual([250, 150])
  expect(added()[0].footprint).toEqual(square100)
})

test('before a press, a mark shows what a click would place', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x, y] = at(230, 170)
  rig.el.fire('pointermove', { clientX: x, clientY: y, buttons: 0 })
  expect(rig.log.marks.at(-1)).toEqual({
    points: [[200, 100], [300, 100], [300, 200], [200, 200]],
    height: 0,
    drawing: false,
  })
})

test('the mark goes when the tool is not the Shape tool, and when Space is held', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x, y] = at(230, 170)
  store().setSpaceHeld(true)
  rig.el.fire('pointermove', { clientX: x, clientY: y, buttons: 0 })
  expect(rig.log.marks.at(-1)).toBeNull()
  store().setSpaceHeld(false)
  store().setTool('pen')
  rig.el.fire('pointermove', { clientX: x, clientY: y, buttons: 0 })
  expect(rig.log.marks.at(-1)).toBeNull()
})

test('the shape lands on the grid being worked on, even over another shape', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const gridId = store().addGrid({ name: 'Level 1', height: 300 })!
  store().setActiveGrid(gridId)
  const [x, y] = at(30, 40, 300) // straight above the block, on the plane 300 up
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x, clientY: y })
  const placed = store().doc.shapes.at(-1)!
  expect(placed.position).toEqual([50, 50])
  expect(placed.elevation).toBe(300)
  expect(placed.grid).toBe(gridId)
})

test('with Space held a drag belongs to the camera and nothing is placed, even by a click', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  store().setSpaceHeld(true)
  const [x, y] = at(230, 170)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x + 80, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x + 80, clientY: y })
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x, clientY: y })
  expect(added()).toHaveLength(0)
  expect(rig.log.camera).toEqual([])
})

test('with Select, Space and drag over a selected shape turns the camera and not the shape', () => {
  const { id, el, x, y, log } = setup([50, 50])
  store().setSpaceHeld(true)
  el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  el.fire('pointermove', { clientX: x + 80, clientY: y, buttons: 1 })
  el.fire('pointerup', { clientX: x + 80, clientY: y })
  expect(shapeOf(id).position).toEqual([50, 50])
  expect(log.camera).toEqual([])
  expect(store().selection).toEqual([id])
})

test('a press where the pointer is above the horizon places nothing and does not turn the camera', () => {
  const rig = setup([50, 50], {}, { at: [50, 100, 800], lookAt: [50, 100, 50] })
  placing(rig)
  rig.el.fire('pointerdown', { clientX: 500, clientY: 100, buttons: 1 })
  rig.el.fire('pointermove', { clientX: 560, clientY: 120, buttons: 1 })
  rig.el.fire('pointerup', { clientX: 560, clientY: 120 })
  expect(added()).toHaveLength(0)
  expect(rig.log.camera).toEqual([false, true])
})

test('a draw that wanders above the horizon keeps its last size', () => {
  const rig = setup([50, 50], {}, { at: [250, 400, 1200], lookAt: [250, 0, 200] })
  const at = placing(rig)
  const [x0, y0] = at(210, 290)
  const [x1, y1] = at(490, 110)
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: 2, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x1, clientY: 2 })
  expect(added()[0].footprint).toEqual(presetById('rectangle').generate(300, 200))
})

test('a draw whose button is seen to be up places nothing', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x0, y0] = at(210, 90)
  const [x1, y1] = at(490, 310)
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 0 })
  rig.el.fire('pointerup', { clientX: x1, clientY: y1 })
  expect(added()).toHaveLength(0)
  expect(rig.log.marks.at(-1)).toBeNull()
  expect(rig.log.camera).toEqual([false, true])
})

test('pressing another button during a draw abandons it', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x0, y0] = at(210, 90)
  const [x1, y1] = at(490, 310)
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 3 })
  rig.el.fire('pointerup', { clientX: x1, clientY: y1 })
  expect(added()).toHaveLength(0)
  expect(rig.log.camera).toEqual([false, true])
})

test('the window losing focus, or the view going away, mid-draw places nothing', () => {
  for (const interrupt of ['blur', 'unmount']) {
    const rig = setup([50, 50])
    const at = placing(rig)
    const [x0, y0] = at(210, 90)
    const [x1, y1] = at(490, 310)
    rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
    rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1 })
    if (interrupt === 'blur') rig.el.window.fire('blur')
    else {
      detach?.()
      detach = null
    }
    expect(added()).toHaveLength(0)
    expect(rig.log.camera).toEqual([false, true])
    expect(rig.el.captured.size).toBe(0)
  }
})

test('with the Pen a click in 3D places nothing', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  store().setTool('pen')
  const [x, y] = at(230, 170)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x, clientY: y })
  expect(added()).toHaveLength(0)
})

// --- Placing on top of shapes ---

test('placing over the top of a block puts the new shape on its top and switches to it', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x, y] = at(50, 50, 100)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x, clientY: y })
  const placed = added()[0]
  expect(placed.elevation).toBe(100)
  expect(placed.grid).toBe(gridOn(store().doc, rig.id)!.id)
  expect(activeGrid(store().doc).id).toBe(placed.grid)
})

test('with Shift held a press over a block places on the grid being worked on', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x, y] = at(50, 50, 100)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1, shiftKey: true })
  rig.el.fire('pointerup', { clientX: x, clientY: y, shiftKey: true })
  expect(added()[0].elevation).toBe(0)
  expect(gridOn(store().doc, rig.id)).toBeUndefined()
})

test("a press on a block's side places on the open floor", () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x, y] = at(50, 100, 50) // the middle of the face toward the camera
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x, clientY: y })
  expect(added()[0].elevation).toBe(0)
})

test('locked to grid, a press over a block places on the grid being worked on, and Shift places on its top', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  store().setLockToGrid(true)
  const [x, y] = at(50, 50, 100)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x, clientY: y })
  expect(added()[0].elevation).toBe(0)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1, shiftKey: true })
  rig.el.fire('pointerup', { clientX: x, clientY: y, shiftKey: true })
  expect(added()[1].elevation).toBe(100)
})

test('the hint lies on the top under the pointer and says where it places', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x, y] = at(50, 50, 100)
  rig.el.fire('pointermove', { clientX: x, clientY: y, buttons: 0 })
  expect(rig.log.marks.at(-1)?.height).toBe(100)
  expect(store().placeAim?.text).toMatch(/^Places on Top of/)
  rig.el.fire('pointerleave', {})
  expect(store().placeAim).toBeNull()
})

test('a draw started on a top stays on that top', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x0, y0] = at(50, 50, 100)
  const [x1, y1] = at(350, 250, 100)
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x1, clientY: y1 })
  expect(added()[0].elevation).toBe(100)
  expect(bounds(added()[0].footprint).width).toBe(300)
})

// --- Building off side faces ---

test('drawing off a side face: flush against it, as long and as deep as dragged', () => {
  // The block runs over y 20 to 120, so its face toward the camera is off the cell lines and a
  // shape snapped to the grid could not be flush with it.
  const rig = setup([50, 70])
  const at = placing(rig)
  const [x0, y0] = at(30, 120, 50) // on the face toward the camera
  const [x1, y1] = at(-180, 350, 50) // 210 along the face, 230 away from it, at the height pressed
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x1, clientY: y1 })
  const placed = added()[0]
  expect(placed.elevation).toBe(0)
  expect(placed.rotation).toBe(0)
  // The pressed point, 70 along the face from its corner at x = 100, lies in the first cell.
  expect(bounds(toWorld(placed))).toMatchObject({ min: [-100, 120], max: [100, 320] })
})

test('the hint off a side face lies flush against it and says so', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x, y] = at(30, 100, 50)
  rig.el.fire('pointermove', { clientX: x, clientY: y, buttons: 0 })
  const mark = rig.log.marks.at(-1)!
  expect(bounds(mark.points)).toMatchObject({ min: [0, 100], max: [100, 200] })
  expect(store().placeAim?.text).toMatch(/against/)
})

test('with Shift held a side face turns nothing and is plain floor', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x, y] = at(30, 100, 50)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1, shiftKey: true })
  rig.el.fire('pointerup', { clientX: x, clientY: y, shiftKey: true })
  expect(store().placeAim).toBeNull()
  expect(added()[0].rotation).toBe(0)
  expect(bounds(toWorld(added()[0])).min[1]).not.toBe(100)
})

test('a few pixels of hand movement after pressing a side face is still a click, not a sliver', () => {
  const rig = setup([50, 70])
  const at = placing(rig)
  store().setGridSize(10)
  const [x, y] = at(30, 120, 50)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x + 6, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x + 6, clientY: y })
  const b = bounds(added()[0].footprint)
  expect([b.width, b.height]).toEqual([100, 100])
})

test('dragging along a side face on screen draws along it, measured at the height pressed', () => {
  const rig = setup([50, 70])
  const at = placing(rig)
  const [x0, y0] = at(30, 120, 50)
  const [x1, y1] = at(-170, 120, 50) // 200 along the face, at the same height on it
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x1, clientY: y1 })
  expect(bounds(toWorld(added()[0]))).toMatchObject({ min: [-100, 120], max: [100, 220] })
})

// --- The face being built off is outlined ---

/** The block from setup([50, 70]) is 100 tall over x 0-100, y 20-120; its face toward the camera is at y = 120. */
const FRONT_FACE = [
  [100, 0, 120],
  [0, 0, 120],
  [0, 100, 120],
  [100, 100, 120],
]

test('hovering a side face outlines the whole face', () => {
  const rig = setup([50, 70])
  const at = placing(rig)
  const [x, y] = at(30, 120, 50)
  rig.el.fire('pointermove', { clientX: x, clientY: y, buttons: 0 })
  expect(rig.log.faces.at(-1)).toEqual(FRONT_FACE)
})

test('the face stays outlined while dragging off it, and goes on release', () => {
  const rig = setup([50, 70])
  const at = placing(rig)
  const [x0, y0] = at(30, 120, 50)
  const [x1, y1] = at(-180, 350, 50)
  rig.el.fire('pointermove', { clientX: x0, clientY: y0, buttons: 0 })
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1 })
  expect(rig.log.faces.at(-1)).toEqual(FRONT_FACE)
  rig.el.fire('pointerup', { clientX: x1, clientY: y1 })
  expect(rig.log.faces.at(-1)).toBeNull()
})

test('no face is outlined over a top, with Shift, or when the pointer leaves', () => {
  const rig = setup([50, 70])
  const at = placing(rig)
  const [xs, ys] = at(30, 120, 50)
  rig.el.fire('pointermove', { clientX: xs, clientY: ys, buttons: 0 })
  const [xt, yt] = at(50, 70, 100)
  rig.el.fire('pointermove', { clientX: xt, clientY: yt, buttons: 0 })
  expect(rig.log.faces.at(-1)).toBeNull()
  rig.el.fire('pointermove', { clientX: xs, clientY: ys, buttons: 0 })
  rig.el.fire('pointermove', { clientX: xs, clientY: ys, buttons: 0, shiftKey: true })
  expect(rig.log.faces.at(-1)).toBeNull()
  rig.el.fire('pointermove', { clientX: xs, clientY: ys, buttons: 0 })
  rig.el.fire('pointerleave', {})
  expect(rig.log.faces.at(-1)).toBeNull()
})

// --- Building off a side lands on the face's own grid, level with its shape ---

test("building off a raised shape's side puts the new shape level with it, not on the ground", () => {
  const rig = setup([50, 70], { elevation: 300 })
  const at = placing(rig)
  const [x, y] = at(30, 120, 350) // on the face toward the camera, half way up the raised block
  rig.el.fire('pointermove', { clientX: x, clientY: y, buttons: 0 })
  expect(rig.log.marks.at(-1)?.height).toBe(300)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x, clientY: y })
  const placed = added()[0]
  expect(placed.elevation).toBe(300)
  expect(placed.grid).toBeUndefined() // the block is on Ground, raised
  expect(bounds(toWorld(placed)).min[1]).toBe(120)
})

test("building off the side of a shape on a top grid puts the new shape on that grid and switches to it", () => {
  const rig = setup([50, 70])
  // A crate on top of the block: on the block's top grid, 100 up.
  const top = store().buildOnTop(rig.id)!
  const crate = store().addShape(makeShape({ position: [50, 70], footprint: SQUARE, height: 100, name: 'Crate' }))
  store().setActiveGrid('ground')
  const at = placing(rig)
  const [x, y] = at(30, 120, 150) // the crate's face toward the camera
  rig.el.fire('pointermove', { clientX: x, clientY: y, buttons: 0 })
  expect(store().placeAim?.text).toBe('Places on Top of shape, against Crate')
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x, clientY: y })
  const placed = store().doc.shapes.at(-1)!
  expect(placed.id).not.toBe(crate)
  expect(placed.grid).toBe(top)
  expect(placed.elevation).toBe(100)
  expect(activeGrid(store().doc).id).toBe(top)
})
