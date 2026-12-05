import type Konva from 'konva'
import type { KonvaEventObject } from 'konva/lib/Node'
import { useEffect } from 'react'
import type { RefObject } from 'react'
import { activeGrid } from '../model/grids'
import { lockedFor, surfaceAt, surfaceText } from '../model/surfaces'
import type { Surface } from '../model/surfaces'
import type { LayoutDocument, Vec2 } from '../model/types'
import { useLayoutStore } from '../state/layoutStore'
import { pointerWorld } from './toolProps'

/**
 * The surface a 2D press at a point lands on. Lock to grid, or Shift held while unlocked, means
 * the grid being worked on; otherwise the top of the shape pressed on, or the open floor.
 */
export function surfaceFor2d(point: Vec2, shift: boolean): Surface {
  const { doc, lockToGrid } = useLayoutStore.getState()
  return lockedFor(lockToGrid, shift)
    ? { kind: 'floor', gridId: activeGrid(doc).id }
    : surfaceAt(doc, point)
}

/** What the canvas and the status bar are told about a surface. */
export function aimOf(doc: LayoutDocument, surface: Surface): { targetId: string | null; text: string } {
  return {
    targetId: surface.kind === 'top' ? surface.shapeId : null,
    text: surfaceText(doc, surface),
  }
}

/**
 * Keeps the store's placeAim up to date for a 2D tool that places shapes: where a press at the
 * pointer would land, as the pointer moves, as Shift goes down or up, and as the layout or Lock
 * to grid change. `fixed` gives a surface already decided, such as the Pen's after its first
 * point. The aim is cleared when the pointer leaves the canvas and when the tool goes away.
 */
export function usePlaceAim(
  stageRef: RefObject<Konva.Stage | null>,
  fixed: () => Surface | null = () => null,
): void {
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    let at: Vec2 | null = null
    let shift = false
    // Only clear an aim this tool set, so it never clears the 3D view's.
    let aiming = false
    const update = () => {
      const store = useLayoutStore.getState()
      const surface = fixed() ?? (at ? surfaceFor2d(at, shift) : null)
      if (surface) {
        aiming = true
        store.setPlaceAim(aimOf(store.doc, surface))
      } else if (aiming) {
        aiming = false
        store.setPlaceAim(null)
      }
    }
    const onMove = (e: KonvaEventObject<MouseEvent>) => {
      at = pointerWorld(stage)
      shift = e.evt.shiftKey
      update()
    }
    const onLeave = () => {
      at = null
      update()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Shift' || shift === (e.type === 'keydown')) return
      shift = e.type === 'keydown'
      update()
    }
    const unsubscribe = useLayoutStore.subscribe((state, previous) => {
      if (
        state.doc !== previous.doc ||
        state.lockToGrid !== previous.lockToGrid ||
        state.penSurface !== previous.penSurface
      ) {
        update()
      }
    })
    stage.on('mousemove.aim', onMove)
    stage.on('mouseleave.aim', onLeave)
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    return () => {
      stage.off('.aim')
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
      unsubscribe()
      if (aiming) useLayoutStore.getState().setPlaceAim(null)
    }
    // The fixed surface is read through the store each time, so it need not be a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stageRef])
}
