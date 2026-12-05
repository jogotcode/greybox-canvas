import { dimensionText } from '../model/format'
import { bounds, toWorld } from '../model/geometry'
import { activeGrid } from '../model/grids'
import { liftDelta, liftReadout, moveDelta, movedPosition } from '../model/move'
import { placementBetween, placementOutline } from '../model/placement'
import type { Placement } from '../model/placement'
import { presetById } from '../model/presets'
import type { Preset } from '../model/presets'
import type { Shape, Vec2 } from '../model/types'
import { makeShape, useLayoutStore } from '../state/layoutStore'
import type { LevelView, ToolMark } from './LevelView'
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
  /** Whether Space was held, which makes the press the camera's and nothing else. */
  space: boolean
  /** What dragging this press will do. Null when the camera has the drag. */
  drag: MoveDrag | LiftDrag | PlaceDrag | null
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

/**
 * A shape being placed with the Shape tool: where on the plane of the grid being worked on the
 * press landed, and where the pointer last was on it. Nothing is in the layout until the
 * release.
 */
interface PlaceDrag {
  kind: 'place'
  planeHeight: number
  /** Null when the press was where the pointer's ray does not meet the plane. */
  start: Vec2 | null
  /** The last point the ray met the plane at; it stays put while the ray does not. */
  last: Vec2 | null
  /** Whether Alt was held when each end was set, which leaves that end off the cell lines. */
  startFree: boolean
  endFree: boolean
  preset: Preset
  gridSize: number
}

/** What a draw would place if it were released now. A press still in click range is a click. */
function placementOf(drag: PlaceDrag, started: boolean): Placement | null {
  if (!drag.start) return null
  const end = started ? (drag.last ?? drag.start) : drag.start
  return placementBetween(drag.start, end, drag.preset, drag.gridSize, {
    start: drag.startFree,
    end: drag.endFree,
  }).placement
}

const markOf = (placement: Placement, height: number, drawing: boolean): ToolMark => ({
  points: placementOutline(placement),
  height,
  drawing,
})

const tidy = (value: number) => Math.round(value * 1000) / 1000 + 0

/** The parts of the 3D view that editing needs. */
export type EditingView = Pick<
  LevelView,
  'rayAt' | 'hitAt' | 'arrowAt' | 'setHover' | 'setOutline' | 'setCameraEnabled' | 'screenPoint'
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
 * With the Shape tool a press places a shape: a click at the default size, a drag at the size
 * drawn. The store hears of it only at the release, through addShape, so a draw that is
 * interrupted leaves nothing behind.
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
      space: state.spaceHeld,
      drag: null,
      started: false,
    }
    press = held
    if (action === 'camera') return

    let drag: MoveDrag | LiftDrag | PlaceDrag
    const shapes = selectedShapes()
    if (action === 'place') {
      // The press is held even where there is no floor under it, so that with the Shape tool
      // a left-drag never turns the camera, wherever it starts.
      const planeHeight = activeGrid(state.doc).height
      const start = hitLevelPlane(ray, planeHeight)
      drag = {
        kind: 'place',
        planeHeight,
        start,
        last: start,
        startFree: e.altKey,
        endFree: e.altKey,
        preset: presetById(state.activePreset),
        gridSize: state.doc.gridSize,
      }
    } else if (shapes.length === 0) {
      return
    } else if (action === 'move') {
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
      // Nothing held: show what a click here would do.
      if (e.buttons !== 0) return
      const state = store()
      const ray = level.rayAt(e.clientX, e.clientY)
      if (state.tool === 'shape' && !state.spaceHeld) {
        // The Shape tool: the outline of what a click would place, on the grid worked on.
        level.setHover(null)
        const planeHeight = activeGrid(state.doc).height
        const at = hitLevelPlane(ray, planeHeight)
        const preset = presetById(state.activePreset)
        const free = { start: false, end: false }
        level.setOutline(
          at
            ? markOf(placementBetween(at, at, preset, state.doc.gridSize, free).placement, planeHeight, false)
            : null,
        )
      } else {
        // The Select tool: an outline round the shape a click would pick.
        level.setOutline(null)
        level.setHover(state.tool === 'select' ? (level.hitAt(ray)?.shapeId ?? null) : null)
      }
      return
    }
    if (e.pointerId !== press.pointerId) return
    // The left button is up and no release was heard, as when it was let go while another
    // button was held, or outside the window: the drag is over. A draw is also given up when
    // another button goes down, which is the quick way to back out of one.
    const otherButton = (e.buttons & ~1) !== 0
    if ((e.buttons & 1) === 0 || (drag.kind === 'place' && otherButton)) {
      release()
      return
    }
    if (!press.started) {
      if (isClick(press.at, [e.clientX, e.clientY])) return
      press.started = true
      // A draw sends nothing to the store until its release, so it opens no gesture.
      if (drag.kind !== 'place') store().beginGesture()
    }
    const ray = level.rayAt(e.clientX, e.clientY)
    if (drag.kind === 'place') {
      // Where the ray does not meet the plane, the far end stays where it last was.
      const hit = hitLevelPlane(ray, drag.planeHeight)
      if (hit) {
        drag.last = hit
        drag.endFree = e.altKey
      }
      const placement = placementOf(drag, true)
      if (!placement || !drag.last) return
      level.setOutline(markOf(placement, drag.planeHeight, true))
      setReadout({
        text: dimensionText(placement.footprint),
        at: level.screenPoint(drag.last[0], drag.last[1], drag.planeHeight),
      })
      return
    }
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
   * gesture closes, where one was begun, and the camera comes back, as on a release. A shape
   * being drawn is placed only when `place` says the button was truly released; any other
   * end to a draw leaves nothing behind.
   */
  const release = (place = false): Press | null => {
    const was = press
    press = null
    const drag = was?.drag
    if (was && drag) {
      if (drag.kind === 'place') view()?.setOutline(null)
      else if (was.started) store().endGesture()
      view()?.setCameraEnabled(true)
      setReadout(null)
      if (el.hasPointerCapture(was.pointerId)) el.releasePointerCapture(was.pointerId)
      const placement = drag.kind === 'place' && place ? placementOf(drag, was.started) : null
      if (placement && drag.kind === 'place') {
        store().addShape(makeShape({ ...placement, name: drag.preset.label }))
      }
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
    const was = release(true)
    // A drag that began is never a click, even if it ends where it was pressed. With Space
    // held the press was only ever the camera's.
    if (!was || was.started || was.space || !isClick(was.at, [e.clientX, e.clientY])) return
    // A click. On a shape that was not selected, or on empty space, it picks. On a selected
    // shape it changes nothing, except with Shift, which takes the shape out of the selection.
    if (was.action === 'camera') store().pick3d(was.shapeId, was.shift)
    else if (was.action === 'move' && was.shift) store().pick3d(was.shapeId, true)
  }

  const onLeave = () => {
    view()?.setHover(null)
    if (!press?.drag) view()?.setOutline(null)
  }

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
