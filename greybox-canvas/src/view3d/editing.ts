import { bounds, toWorld } from '../model/geometry'
import { activeGrid } from '../model/grids'
import { liftDelta, liftReadout, moveDelta, movedPosition } from '../model/move'
import type { Shape, Vec2 } from '../model/types'
import { useLayoutStore } from '../state/layoutStore'
import type { LevelView } from './LevelView'
import { heightOnAxis, hitLevelPlane, isClick, pressAction } from './rays'
import type { PressAction } from './rays'

/** A small label shown by the lift arrow while it is dragged, in canvas pixels. */
export interface Readout {
  text: string
  at: Vec2
}

/** A left press that is still held: what was under the pointer, and what it may turn into. */
interface Press {
  pointerId: number
  at: Vec2
  action: PressAction
  shapeId: string | null
  shift: boolean
  /** What dragging this press will do to the selection. Null when the camera has the drag. */
  drag: MoveDrag | LiftDrag | null
  /** True once the pointer has left the click range, which is when the drag begins. */
  started: boolean
}

/** A sideways drag: where it was grabbed, and where everything stood. */
interface MoveDrag {
  kind: 'move'
  /** The height of the level plane the pointer is followed on: where the shape was grabbed. */
  planeHeight: number
  startHit: Vec2
  /** The grabbed shape's bounding-box corner, which is what snaps. */
  startMin: Vec2
  starts: Map<string, Vec2>
}

/** A lift: the upright line the arrow stands on, and how high everything was. */
interface LiftDrag {
  kind: 'lift'
  axis: Vec2
  startHeight: number
  lowestBottom: number
  gridHeight: number
  gridName: string
  /** The top of the selection when the lift began, for placing the readout. */
  startTop: number
  starts: Map<string, number>
}

const tidy = (value: number) => Math.round(value * 1000) / 1000 + 0

/** The parts of the 3D view that editing needs. */
export type EditingView = Pick<
  LevelView,
  'rayAt' | 'hitAt' | 'arrowAt' | 'setHover' | 'setCameraEnabled' | 'screenPoint'
>

/**
 * Selecting, moving and lifting in the 3D view. It listens to the pointer on the canvas, turns
 * what happens into a decision and an amount with the plain functions in rays.ts and
 * model/move.ts, and passes the result to the store through the same gesture actions the 2D
 * Select tool uses. It never changes the layout any other way.
 *
 * Its listeners are added in the capture phase so they run before the camera's. For a press
 * that can move a shape the camera is switched off until the button comes up; every other press
 * is left to the camera untouched.
 *
 * A press becomes a drag only once the pointer leaves the click range. Until then nothing is
 * sent to the store, so a click on a selected shape can never nudge it.
 *
 * Returns the function that takes the listeners off again.
 */
export function attachEditing(
  el: HTMLCanvasElement,
  view: () => EditingView | null,
  setReadout: (readout: Readout | null) => void,
): () => void {
  const store = () => useLayoutStore.getState()
  let press: Press | null = null

  const selectedShapes = (): Shape[] => {
    const { doc, selection } = store()
    return doc.shapes.filter((sh) => selection.includes(sh.id))
  }

  const onDown = (e: PointerEvent) => {
    const level = view()
    if (!level || e.button !== 0 || press?.drag) return
    const state = store()
    // With a menu open in the main window, a press here only closes it, as a press outside
    // the menu does there.
    if (state.labelMenuOpen || state.gridMenuOpen) {
      state.pick3d(null, false)
      press = null
      e.stopImmediatePropagation()
      return
    }
    const ray = level.rayAt(e.clientX, e.clientY)
    const onArrow = level.arrowAt(ray)
    const hit = onArrow ? null : level.hitAt(ray)
    const action = pressAction({
      tool: state.tool,
      onArrow,
      shapeId: hit?.shapeId ?? null,
      selection: state.selection,
      space: state.spaceHeld,
    })
    const held: Press = {
      pointerId: e.pointerId,
      at: [e.clientX, e.clientY],
      action,
      shapeId: hit?.shapeId ?? null,
      shift: e.shiftKey,
      drag: null,
      started: false,
    }
    press = held
    if (action === 'camera' || action === 'place') return

    const shapes = selectedShapes()
    if (shapes.length === 0) return
    let drag: MoveDrag | LiftDrag
    if (action === 'move') {
      const grabbed = shapes.find((sh) => sh.id === hit?.shapeId)
      if (!grabbed || !hit) return
      drag = {
        kind: 'move',
        planeHeight: hit.point[1],
        startHit: [hit.point[0], hit.point[2]],
        startMin: bounds(toWorld(grabbed)).min,
        starts: new Map(shapes.map((sh) => [sh.id, sh.position])),
      }
    } else {
      const box = bounds(shapes.flatMap((sh) => toWorld(sh)))
      const top = Math.max(...shapes.map((sh) => sh.elevation + sh.height))
      const grid = activeGrid(state.doc)
      drag = {
        kind: 'lift',
        axis: box.center,
        startHeight: heightOnAxis(ray, box.center) ?? top,
        lowestBottom: Math.min(...shapes.map((sh) => sh.elevation)),
        gridHeight: grid.height,
        gridName: grid.name,
        startTop: top,
        starts: new Map(shapes.map((sh) => [sh.id, sh.elevation])),
      }
    }
    // Hold the pointer first: if that fails, nothing has been switched off or begun.
    el.setPointerCapture(e.pointerId)
    level.setCameraEnabled(false)
    level.setHover(null)
    held.drag = drag
  }

  const onMove = (e: PointerEvent) => {
    const level = view()
    if (!level) return
    const drag = press?.drag
    if (!press || !drag) {
      // Nothing held: show what a click here would pick.
      if (e.buttons === 0) {
        const pickable = store().tool === 'select'
        level.setHover(pickable ? (level.hitAt(level.rayAt(e.clientX, e.clientY))?.shapeId ?? null) : null)
      }
      return
    }
    if (e.pointerId !== press.pointerId) return
    // The left button is up and no release was heard, as when it was let go while another
    // button was held, or outside the window: the drag is over.
    if ((e.buttons & 1) === 0) {
      release()
      return
    }
    if (!press.started) {
      if (isClick(press.at, [e.clientX, e.clientY])) return
      press.started = true
      store().beginGesture()
    }
    const ray = level.rayAt(e.clientX, e.clientY)
    const free = e.altKey
    const gridSize = store().doc.gridSize
    const patches: Record<string, Partial<Shape>> = {}
    if (drag.kind === 'move') {
      // Nowhere sensible to go, such as a ray nearly level with the floor: stay put.
      const hit = hitLevelPlane(ray, drag.planeHeight)
      if (!hit) return
      const delta = moveDelta(
        drag.startMin,
        [hit[0] - drag.startHit[0], hit[1] - drag.startHit[1]],
        gridSize,
        free,
      )
      for (const [id, from] of drag.starts) {
        patches[id] = { position: movedPosition(from, delta, free) }
      }
    } else {
      const height = heightOnAxis(ray, drag.axis)
      if (height === null) return
      const delta = liftDelta({
        lowestBottom: drag.lowestBottom,
        gridHeight: drag.gridHeight,
        raw: height - drag.startHeight,
        gridSize,
        free,
      })
      for (const [id, from] of drag.starts) patches[id] = { elevation: tidy(from + delta) }
      setReadout({
        text: liftReadout(drag.lowestBottom + delta, drag.gridHeight, drag.gridName),
        at: level.screenPoint(drag.axis[0], drag.axis[1], drag.startTop + delta),
      })
    }
    store().updateShapes(patches, { transient: true })
  }

  /**
   * Forgets the held press and hands back what it was. If it had hold of the selection, the
   * gesture closes, where one was begun, and the camera comes back, as on a release.
   */
  const release = (): Press | null => {
    const was = press
    press = null
    if (was?.drag) {
      if (was.started) store().endGesture()
      view()?.setCameraEnabled(true)
      setReadout(null)
      if (el.hasPointerCapture(was.pointerId)) el.releasePointerCapture(was.pointerId)
    }
    return was
  }

  /** The press is over without a release: cancelled, capture lost, or the window left. */
  const onLost = (e: PointerEvent) => {
    if (press && e.pointerId === press.pointerId) release()
  }
  const onBlur = () => {
    release()
  }

  const onUp = (e: PointerEvent) => {
    if (e.button !== 0) return
    if (press && e.pointerId !== press.pointerId) return
    const was = release()
    // A drag that began is never a click, even if it ends where it was pressed.
    if (!was || was.started || !isClick(was.at, [e.clientX, e.clientY])) return
    // A click. On a shape that was not selected, or on empty space, it picks. On a selected
    // shape it changes nothing, except with Shift, which takes the shape out of the selection.
    if (was.action === 'camera') store().pick3d(was.shapeId, was.shift)
    else if (was.action === 'move' && was.shift) store().pick3d(was.shapeId, true)
  }

  const onLeave = () => view()?.setHover(null)

  // The window the canvas is in, which for a popped-out view is not the main one.
  const win = el.ownerDocument.defaultView
  el.addEventListener('pointerdown', onDown, true)
  el.addEventListener('pointermove', onMove, true)
  el.addEventListener('pointerup', onUp, true)
  el.addEventListener('pointercancel', onLost, true)
  el.addEventListener('lostpointercapture', onLost, true)
  el.addEventListener('pointerleave', onLeave)
  win?.addEventListener('blur', onBlur)
  return () => {
    el.removeEventListener('pointerdown', onDown, true)
    el.removeEventListener('pointermove', onMove, true)
    el.removeEventListener('pointerup', onUp, true)
    el.removeEventListener('pointercancel', onLost, true)
    el.removeEventListener('lostpointercapture', onLost, true)
    el.removeEventListener('pointerleave', onLeave)
    win?.removeEventListener('blur', onBlur)
    // If the view goes away mid-drag, close the gesture so the store is not left waiting.
    release()
  }
}
