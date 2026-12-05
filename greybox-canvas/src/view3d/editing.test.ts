import * as THREE from 'three'
import { beforeEach, expect, test } from 'vitest'
import { solidsFor } from '../model/solids'
import { emptyDocument } from '../model/types'
import type { Shape, Vec2 } from '../model/types'
import { makeShape, useLayoutStore } from '../state/layoutStore'
import { attachEditing } from './editing'
import type { EditingView, Readout } from './editing'
import { geometryFor } from './geometry'
import { pickHit } from './picking'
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
  const log = { camera: [] as boolean[], onArrow: false }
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
    arrowAt: () => log.onArrow,
    setHover() {},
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

/** One selected 100 cm block at a position, the Select tool, and editing attached. */
function setup(position: Vec2, extra: Partial<Shape> = {}) {
  store().loadDocument(emptyDocument())
  store().setTool('select')
  const id = store().addShape(makeShape({ position, footprint: SQUARE, height: 100, ...extra }))
  store().select([id])
  const el = new FakeCanvas()
  const rig = makeView([position[0] + 30, 900, position[1] + 700], [position[0], 50, position[1]])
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
