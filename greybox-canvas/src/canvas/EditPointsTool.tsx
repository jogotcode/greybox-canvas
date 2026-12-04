import type Konva from 'konva'
import type { KonvaEventObject } from 'konva/lib/Node'
import { useEffect, useRef } from 'react'
import { Circle } from 'react-konva'
import { useOnCancel } from '../hooks/useOnCancel'
import { distanceToSegment, nearestEdgeIndex, toLocal, toWorld } from '../model/geometry'
import { activeShapes } from '../model/grids'
import { editPointsProblem } from '../model/labels'
import { roomAt } from '../model/room'
import { maybeSnapPoint } from '../model/snap'
import { docLabels } from '../model/types'
import type { LabelDef } from '../model/types'
import { useLayoutStore } from '../state/layoutStore'
import { isToolPress, pointerWorld } from './toolProps'
import type { ToolProps } from './toolProps'

const NO_LABELS: LabelDef[] = []
/** What to say when a point is refused for a reason the store did not name. */
const CANNOT_GO = 'A point cannot go there'
/** A click this close to an edge, in pixels, inserts a point on it. */
const EDGE_HIT_PX = 8

/**
 * The Edit Points tool: click a shape to show its points, drag a point to move it, click an edge
 * to add a point, and press Delete to remove the selected point.
 */
export function EditPointsTool({ stageRef, scale, spaceHeld }: ToolProps) {
  const selection = useLayoutStore((s) => s.selection)
  const shapes = useLayoutStore((s) => s.doc.shapes)
  const labels = useLayoutStore((s) => s.doc.labels) ?? NO_LABELS
  const selectedVertex = useLayoutStore((s) => s.selectedVertex)
  // Whether the latest move of the point being dragged was refused.
  const refusedRef = useRef(false)

  const shape = selection.length === 1 ? shapes.find((sh) => sh.id === selection[0]) : undefined
  const world = shape ? toWorld(shape) : []

  useOnCancel(() => useLayoutStore.getState().setTool('select'))

  // Editing points only makes sense for one shape, so trim a multi-selection on entry.
  useEffect(() => {
    const { selection: current, select } = useLayoutStore.getState()
    if (current.length > 1) select([current[0]])
  }, [])

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const store = () => useLayoutStore.getState()

    const onMouseDown = (e: KonvaEventObject<MouseEvent>) => {
      if (!isToolPress(e.evt, spaceHeld)) return
      const target = e.target
      if (target === stage) {
        // The floor of an unselected room lets presses through; such a press picks the room.
        const pointer = pointerWorld(stage)
        const room = pointer ? roomAt(activeShapes(store().doc), pointer) : undefined
        pick(room ? room.id : null)
        return
      }
      if (!target.hasName('shape')) return
      const id = target.id()
      const current = store().selection
      if (current.length !== 1 || current[0] !== id) {
        pick(id)
        return
      }
      if (!explainIfLocked(id)) insertPointAtPointer(id, e.evt.altKey)
    }

    /** Shows why a shape's points cannot be edited. Returns true when they cannot. */
    const explainIfLocked = (id: string): boolean => {
      const { doc } = store()
      const target = doc.shapes.find((sh) => sh.id === id)
      const problem = target ? editPointsProblem(target, docLabels(doc)) : null
      if (problem) store().showMessage(problem)
      return problem !== null
    }

    const pick = (id: string | null) => {
      store().select(id ? [id] : [])
      if (id) explainIfLocked(id)
    }

    const insertPointAtPointer = (id: string, alt: boolean) => {
      const target = store().doc.shapes.find((sh) => sh.id === id)
      const pointer = pointerWorld(stage)
      if (!target || !pointer) return
      const local = toLocal(target, pointer)
      const edge = nearestEdgeIndex(target.footprint, local)
      const a = target.footprint[edge]
      const b = target.footprint[(edge + 1) % target.footprint.length]
      if (distanceToSegment(local, a, b) * stage.scaleX() > EDGE_HIT_PX) return

      const inserted = toLocal(target, maybeSnapPoint(pointer, store().doc.gridSize, !alt))
      const footprint = [
        ...target.footprint.slice(0, edge + 1),
        inserted,
        ...target.footprint.slice(edge + 1),
      ]
      if (store().setFootprint(id, footprint)) {
        store().setSelectedVertex(edge + 1)
      } else {
        store().showMessage(store().lastRefusal ?? CANNOT_GO)
      }
    }

    stage.on('mousedown.editPoints', onMouseDown)
    return () => {
      stage.off('.editPoints')
    }
  }, [stageRef, spaceHeld])

  // A label that fixes this shape's outline or size leaves no points to drag.
  if (!shape || editPointsProblem(shape, labels) !== null) return null

  const onDragStart = (index: number) => {
    refusedRef.current = false
    const store = useLayoutStore.getState()
    store.beginGesture()
    store.setSelectedVertex(index)
  }

  const onDragMove = (index: number, e: KonvaEventObject<DragEvent>) => {
    const store = useLayoutStore.getState()
    const current = store.doc.shapes.find((sh) => sh.id === shape.id)
    if (!current) return
    const node = e.target
    const snapped = maybeSnapPoint([node.x(), node.y()], store.doc.gridSize, !e.evt.altKey)
    node.position({ x: snapped[0], y: snapped[1] })
    const footprint = current.footprint.map((p, i) => (i === index ? toLocal(current, snapped) : p))
    refusedRef.current = !store.setFootprint(current.id, footprint, { transient: true })
  }

  const onDragEnd = (index: number, e: KonvaEventObject<DragEvent>) => {
    const store = useLayoutStore.getState()
    // A drag that ends somewhere the point cannot go is abandoned whole, so the shape is exactly
    // as it was before. Otherwise the gesture ends normally, which also drops its undo step if
    // the point ended up where it started.
    if (refusedRef.current) {
      const why = store.lastRefusal ?? CANNOT_GO
      store.cancelGesture()
      store.showMessage(why)
    } else {
      store.endGesture()
    }
    // Put the handle back on the point as the store now has it.
    const current = useLayoutStore.getState().doc.shapes.find((sh) => sh.id === shape.id)
    const at = current ? toWorld(current)[index] : undefined
    if (at) (e.target as Konva.Node).position({ x: at[0], y: at[1] })
  }

  const px = 1 / scale
  return (
    <>
      {world.map((p, i) => (
        <Circle
          key={i}
          name="vertex"
          x={p[0]}
          y={p[1]}
          radius={(i === selectedVertex ? 6.5 : 5) * px}
          fill={i === selectedVertex ? '#ffd166' : '#16202e'}
          stroke="#ffd166"
          strokeWidth={1.5}
          strokeScaleEnabled={false}
          hitStrokeWidth={10 * px}
          draggable={!spaceHeld}
          onMouseDown={() => useLayoutStore.getState().setSelectedVertex(i)}
          onDragStart={() => onDragStart(i)}
          onDragMove={(e) => onDragMove(i, e)}
          onDragEnd={(e) => onDragEnd(i, e)}
        />
      ))}
    </>
  )
}
