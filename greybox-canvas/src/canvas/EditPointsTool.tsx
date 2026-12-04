import type Konva from 'konva'
import type { KonvaEventObject } from 'konva/lib/Node'
import { useEffect, useRef } from 'react'
import { Circle } from 'react-konva'
import { useOnCancel } from '../hooks/useOnCancel'
import { distanceToSegment, nearestEdgeIndex, toLocal, toWorld } from '../model/geometry'
import { maybeSnapPoint } from '../model/snap'
import { useLayoutStore } from '../state/layoutStore'
import { isToolPress, pointerWorld } from './toolProps'
import type { ToolProps } from './toolProps'

/** A click this close to an edge, in pixels, inserts a point on it. */
const EDGE_HIT_PX = 8

/**
 * The Edit Points tool: click a shape to show its points, drag a point to move it, click an edge
 * to add a point, and press Delete to remove the selected point.
 */
export function EditPointsTool({ stageRef, scale, spaceHeld }: ToolProps) {
  const selection = useLayoutStore((s) => s.selection)
  const shapes = useLayoutStore((s) => s.doc.shapes)
  const selectedVertex = useLayoutStore((s) => s.selectedVertex)
  // Per-drag bookkeeping: whether any move was accepted and whether the latest one was refused.
  const dragRef = useRef({ changed: false, refused: false })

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
        store().select([])
        return
      }
      if (!target.hasName('shape')) return
      const id = target.id()
      const current = store().selection
      if (current.length !== 1 || current[0] !== id) {
        store().select([id])
        return
      }
      insertPointAtPointer(id, e.evt.altKey)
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
        store().showMessage('A point cannot go there')
      }
    }

    stage.on('mousedown.editPoints', onMouseDown)
    return () => {
      stage.off('.editPoints')
    }
  }, [stageRef, spaceHeld])

  if (!shape) return null

  const onDragStart = (index: number) => {
    dragRef.current = { changed: false, refused: false }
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
    const ok = store.setFootprint(current.id, footprint, { transient: true })
    if (ok) dragRef.current.changed = true
    dragRef.current.refused = !ok
  }

  const onDragEnd = (index: number, e: KonvaEventObject<DragEvent>) => {
    const store = useLayoutStore.getState()
    // A drag that ends somewhere the point cannot go is abandoned whole, so the shape is exactly
    // as it was before. A drag that changed nothing leaves no undo step either.
    if (dragRef.current.refused) {
      store.cancelGesture()
      store.showMessage('Shape crosses itself')
    } else if (!dragRef.current.changed) {
      store.cancelGesture()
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
