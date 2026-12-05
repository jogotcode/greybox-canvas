import { useEffect, useState } from 'react'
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

/** What was under the pointer when the left button went down. */
interface Press {
  at: Vec2
  action: PressAction
  shapeId: string | null
  shift: boolean
}

/** A sideways drag: where it was grabbed, and where everything stood. */
interface MoveDrag {
  kind: 'move'
  pointerId: number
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
  pointerId: number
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

/**
 * Selecting, moving and lifting in the 3D view. It listens to the pointer on the canvas, turns
 * what happens into a decision and an amount with the plain functions in rays.ts and
 * model/move.ts, and passes the result to the store through the same gesture actions the 2D
 * Select tool uses. It never changes the layout any other way.
 *
 * Its listeners are added in the capture phase so they run before the camera's. For a drag
 * that moves a shape the camera is switched off until the button comes up; every other drag is
 * left to the camera untouched.
 */
export function useEditing(
  view: () => LevelView | null,
  canvas: () => HTMLCanvasElement | null,
): { readout: Readout | null } {
  const [readout, setReadout] = useState<Readout | null>(null)

  useEffect(() => {
    const el = canvas()
    if (!el) return
    const store = () => useLayoutStore.getState()
    let press: Press | null = null
    let drag: MoveDrag | LiftDrag | null = null

    const selectedShapes = (): Shape[] => {
      const { doc, selection } = store()
      return doc.shapes.filter((sh) => selection.includes(sh.id))
    }

    const onDown = (e: PointerEvent) => {
      const level = view()
      if (!level || e.button !== 0 || drag) return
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
      })
      press = { at: [e.clientX, e.clientY], action, shapeId: hit?.shapeId ?? null, shift: e.shiftKey }
      if (action === 'camera') return

      const shapes = selectedShapes()
      if (shapes.length === 0) return
      if (action === 'move') {
        const grabbed = shapes.find((sh) => sh.id === hit?.shapeId)
        if (!grabbed || !hit) return
        drag = {
          kind: 'move',
          pointerId: e.pointerId,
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
          pointerId: e.pointerId,
          axis: box.center,
          startHeight: heightOnAxis(ray, box.center) ?? top,
          lowestBottom: Math.min(...shapes.map((sh) => sh.elevation)),
          gridHeight: grid.height,
          gridName: grid.name,
          startTop: top,
          starts: new Map(shapes.map((sh) => [sh.id, sh.elevation])),
        }
      }
      level.setCameraEnabled(false)
      level.setHover(null)
      el.setPointerCapture(e.pointerId)
      state.beginGesture()
    }

    const onMove = (e: PointerEvent) => {
      const level = view()
      if (!level) return
      if (!drag) {
        // Nothing held: show what a click here would pick.
        if (e.buttons === 0) {
          const pickable = store().tool === 'select'
          level.setHover(pickable ? (level.hitAt(level.rayAt(e.clientX, e.clientY))?.shapeId ?? null) : null)
        }
        return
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

    /** Ends a drag as a release does: the gesture closes and the camera comes back. */
    const finish = () => {
      if (!drag) return
      const { pointerId } = drag
      drag = null
      store().endGesture()
      view()?.setCameraEnabled(true)
      setReadout(null)
      if (el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId)
    }

    const onUp = (e: PointerEvent) => {
      if (e.button !== 0) return
      const was = press
      press = null
      const dragged = drag !== null
      finish()
      if (!was || !isClick(was.at, [e.clientX, e.clientY])) return
      // A click. On a shape that was not selected, or on empty space, it picks. On a selected
      // shape it changes nothing, except with Shift, which takes the shape out of the selection.
      if (was.action === 'camera') store().pick3d(was.shapeId, was.shift)
      else if (dragged && was.action === 'move' && was.shift) store().pick3d(was.shapeId, true)
    }

    const onLeave = () => view()?.setHover(null)

    el.addEventListener('pointerdown', onDown, true)
    el.addEventListener('pointermove', onMove, true)
    el.addEventListener('pointerup', onUp, true)
    el.addEventListener('pointercancel', finish, true)
    el.addEventListener('lostpointercapture', finish, true)
    el.addEventListener('pointerleave', onLeave)
    return () => {
      el.removeEventListener('pointerdown', onDown, true)
      el.removeEventListener('pointermove', onMove, true)
      el.removeEventListener('pointerup', onUp, true)
      el.removeEventListener('pointercancel', finish, true)
      el.removeEventListener('lostpointercapture', finish, true)
      el.removeEventListener('pointerleave', onLeave)
      // If the view goes away mid-drag, close the gesture so the store is not left waiting.
      finish()
    }
    // The canvas and the view are created once, when this component mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return { readout }
}
