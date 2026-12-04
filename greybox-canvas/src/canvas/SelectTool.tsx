import type Konva from 'konva'
import type { KonvaEventObject } from 'konva/lib/Node'
import { useEffect, useRef, useState } from 'react'
import { Rect, Transformer } from 'react-konva'
import { useAltKey } from '../hooks/useAltKey'
import { useOnCancel } from '../hooks/useOnCancel'
import { formatCm } from '../model/format'
import { bakeScale, bounds, isAxisAlignedRect, toWorld } from '../model/geometry'
import { activeShapes } from '../model/grids'
import { labelOf, locksFor, shapeCaption } from '../model/labels'
import { boxSelects, isRoom, roomAt } from '../model/room'
import { ROTATION_STEP, roundFree, snapPoint } from '../model/snap'
import { resolveResize, resolveRotation } from '../model/transform'
import type { LabelDef, Shape, Vec2 } from '../model/types'
import { useLayoutStore } from '../state/layoutStore'
import { DimensionLabel } from './DimensionLabel'
import { isToolPress, pointerWorld } from './toolProps'
import type { ToolProps } from './toolProps'

const ALL_ANCHORS = [
  'top-left',
  'top-center',
  'top-right',
  'middle-right',
  'bottom-right',
  'bottom-center',
  'bottom-left',
  'middle-left',
]
const CORNER_ANCHORS = ['top-left', 'top-right', 'bottom-right', 'bottom-left']
const ROTATION_SNAPS = Array.from({ length: 360 / ROTATION_STEP }, (_, i) => i * ROTATION_STEP)
const NO_LABELS: LabelDef[] = []
/** A marquee smaller than this many pixels counts as a plain click. */
const CLICK_SLOP_PX = 3

interface DragState {
  /** Where each dragged shape was when the drag began. */
  starts: Map<string, Vec2>
  /** Top-left of the grabbed shape's world bounding box when the drag began. Snapping anchors here. */
  startMin: Vec2
  lastDelta: Vec2
}

interface Marquee {
  start: Vec2
  end: Vec2
}

interface LiveLabel {
  shape: Pick<Shape, 'position' | 'rotation' | 'footprint'>
  text: string
}

/**
 * The Select tool: click, shift-click and marquee selection, dragging to move, and a transform
 * frame for resizing and rotating. Positions snap to the grid and rotation to 15 degree steps
 * unless Alt is held.
 */
export function SelectTool({ stageRef, scale, spaceHeld }: ToolProps) {
  const selection = useLayoutStore((s) => s.selection)
  const shapes = useLayoutStore((s) => s.doc.shapes)
  const labels = useLayoutStore((s) => s.doc.labels) ?? NO_LABELS
  const altHeld = useAltKey()
  const trRef = useRef<Konva.Transformer>(null)
  const dragRef = useRef<DragState | null>(null)
  const anchorRef = useRef<string | null>(null)
  const [marquee, setMarquee] = useState<Marquee | null>(null)
  const [live, setLive] = useState<LiveLabel | null>(null)

  const single = selection.length === 1 ? shapes.find((sh) => sh.id === selection[0]) : undefined
  const rectLike = single ? isAxisAlignedRect(single.footprint) : false
  // A label that fixes the outline, width or depth takes the resize handles away.
  const locks = locksFor(single ? labelOf(single, labels) : undefined)
  const sizeLocked = locks.outline || locks.width || locks.depth

  useOnCancel(() => useLayoutStore.getState().select([]))

  // Point the transform frame at the selected nodes, and refresh it whenever shapes change.
  useEffect(() => {
    const stage = stageRef.current
    const tr = trRef.current
    if (!stage || !tr) return
    const nodes = selection
      .map((id) => stage.findOne(`#${id}`))
      .filter((node): node is Konva.Node => node !== undefined && node !== null)
    tr.nodes(nodes)
    tr.forceUpdate()
    tr.getLayer()?.batchDraw()
  }, [selection, shapes, stageRef])

  // Selection and dragging, handled through events that bubble up to the stage.
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const store = () => useLayoutStore.getState()

    const onMouseDown = (e: KonvaEventObject<MouseEvent>) => {
      if (!isToolPress(e.evt, spaceHeld)) return
      const target = e.target
      if (target === stage) {
        startMarquee(e.evt.shiftKey)
        return
      }
      if (!target.hasName('shape')) return
      const id = target.id()
      const current = store().selection
      // A selected room is hit across its whole floor. If a smaller room stands on that floor
      // under the pointer, the press is meant for the smaller room.
      const pressed = store().doc.shapes.find((sh) => sh.id === id)
      const pointer = pointerWorld(stage)
      const top =
        pressed && isRoom(pressed) && pointer ? roomAt(activeShapes(store().doc), pointer) : undefined
      if (top && top.id !== id) {
        target.stopDrag()
        store().select(
          e.evt.shiftKey
            ? current.includes(top.id)
              ? current.filter((x) => x !== top.id)
              : [...current, top.id]
            : [top.id],
        )
        return
      }
      if (e.evt.shiftKey) {
        store().select(current.includes(id) ? current.filter((x) => x !== id) : [...current, id])
      } else if (!current.includes(id)) {
        store().select([id])
      }
    }

    const startMarquee = (additive: boolean) => {
      const start = pointerWorld(stage)
      if (!start) return
      let end = start
      setMarquee({ start, end })
      const onMove = (move: MouseEvent) => {
        stage.setPointersPositions(move)
        end = pointerWorld(stage) ?? end
        setMarquee({ start, end })
      }
      const onUp = () => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        setMarquee(null)
        const pxScale = stage.scaleX()
        const isClick =
          Math.abs(end[0] - start[0]) * pxScale < CLICK_SLOP_PX &&
          Math.abs(end[1] - start[1]) * pxScale < CLICK_SLOP_PX
        const before = additive ? store().selection : []
        if (isClick) {
          // A click on the floor of a room selects the room; on bare canvas it clears.
          const room = roomAt(activeShapes(store().doc), start)
          if (room) {
            store().select(
              additive
                ? before.includes(room.id)
                  ? before.filter((x) => x !== room.id)
                  : [...before, room.id]
                : [room.id],
            )
          } else if (!additive) {
            store().select([])
          }
          return
        }
        const box = bounds([start, end])
        // Only the active grid's shapes can be boxed; dimmed and hidden ones are left alone.
        const hit = activeShapes(store().doc)
          .filter((sh) => boxSelects(sh, box))
          .map((sh) => sh.id)
        store().select([...new Set([...before, ...hit])])
      }
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
    }

    const onDragStart = (e: KonvaEventObject<DragEvent>) => {
      const target = e.target
      if (!target.hasName('shape') || dragRef.current) return
      const { selection: current, doc } = store()
      const ids = current.includes(target.id()) ? current : [target.id()]
      const grabbed = doc.shapes.find((sh) => sh.id === target.id())
      if (!grabbed) return
      store().beginGesture()
      const starts = new Map<string, Vec2>()
      for (const sh of doc.shapes) {
        if (ids.includes(sh.id)) starts.set(sh.id, sh.position)
      }
      dragRef.current = { starts, startMin: bounds(toWorld(grabbed)).min, lastDelta: [0, 0] }
    }

    const onDragMove = (e: KonvaEventObject<DragEvent>) => {
      const drag = dragRef.current
      const target = e.target
      if (!drag || !target.hasName('shape')) return
      const start = drag.starts.get(target.id())
      if (!start) return

      // Every dragged node reports the same pointer movement; work out one delta for all of them.
      let delta: Vec2 = [target.x() - start[0], target.y() - start[1]]
      if (e.evt.altKey) {
        // Free movement still lands on a tenth of a centimeter.
        delta = [roundFree(delta[0]), roundFree(delta[1])]
      } else {
        const grid = store().doc.gridSize
        const snappedMin = snapPoint(
          [drag.startMin[0] + delta[0], drag.startMin[1] + delta[1]],
          grid,
        )
        delta = [snappedMin[0] - drag.startMin[0], snappedMin[1] - drag.startMin[1]]
      }

      const patches: Record<string, Partial<Shape>> = {}
      for (const [id, from] of drag.starts) {
        const position: Vec2 = e.evt.altKey
          ? [roundFree(from[0] + delta[0]), roundFree(from[1] + delta[1])]
          : [from[0] + delta[0], from[1] + delta[1]]
        patches[id] = { position }
        stage.findOne(`#${id}`)?.position({ x: position[0], y: position[1] })
      }
      if (delta[0] !== drag.lastDelta[0] || delta[1] !== drag.lastDelta[1]) {
        drag.lastDelta = delta
        store().updateShapes(patches, { transient: true })
      }
    }

    const onDragEnd = (e: KonvaEventObject<DragEvent>) => {
      if (!e.target.hasName('shape') || !dragRef.current) return
      dragRef.current = null
      // Drops the undo step again if the shapes ended up exactly where they started.
      store().endGesture()
      // Konva may have left nodes a fraction off; put them exactly where the store says.
      for (const sh of store().doc.shapes) {
        stage.findOne(`#${sh.id}`)?.position({ x: sh.position[0], y: sh.position[1] })
      }
    }

    stage.on('mousedown.select', onMouseDown)
    stage.on('dragstart.select', onDragStart)
    stage.on('dragmove.select', onDragMove)
    stage.on('dragend.select', onDragEnd)
    return () => {
      stage.off('.select')
      // If the tool is left mid-drag, close the gesture so the store is not left waiting.
      if (dragRef.current) {
        dragRef.current = null
        store().endGesture()
      }
    }
  }, [stageRef, spaceHeld])

  /** Works out what a node being resized or rotated will become once the handle is released. */
  const resolveTransform = (node: Konva.Node, shape: Shape, alt: boolean, onlyNode: boolean) => {
    const anchor = anchorRef.current ?? ''
    const rotating = anchor === 'rotater'
    const rotation = rotating ? resolveRotation(node.rotation(), !alt) : shape.rotation
    const resized = resolveResize({
      footprint: shape.footprint,
      rotation: shape.rotation,
      nodePosition: [node.x(), node.y()],
      scaleX: node.scaleX(),
      scaleY: node.scaleY(),
      anchor,
      gridSize: useLayoutStore.getState().doc.gridSize,
      snapping: !alt,
    })
    // A lone shape that was only rotated turns about its own centre, so its position is unchanged.
    const position = !resized.scaled && onlyNode ? shape.position : resized.position
    return { rotation, footprint: resized.footprint, position, rotating }
  }

  const onTransform = (e: KonvaEventObject<Event>) => {
    const tr = trRef.current
    if (!tr) return
    anchorRef.current = tr.getActiveAnchor() ?? anchorRef.current
    const nodes = tr.nodes()
    if (nodes.length !== 1) return
    const node = nodes[0]
    const shape = useLayoutStore.getState().doc.shapes.find((sh) => sh.id === node.id())
    if (!shape) return
    const alt = (e.evt as MouseEvent | undefined)?.altKey ?? altHeld
    const resolved = resolveTransform(node, shape, alt, true)
    const size = bounds(resolved.footprint)
    setLive({
      shape: {
        position: [node.x(), node.y()],
        rotation: node.rotation(),
        footprint: bakeScale(shape.footprint, node.scaleX(), node.scaleY()),
      },
      text: resolved.rotating
        ? `${formatCm(resolved.rotation)}°`
        : `${formatCm(size.width)} x ${formatCm(size.height)}`,
    })
  }

  const onTransformEnd = (e: KonvaEventObject<Event>) => {
    const tr = trRef.current
    if (!tr) return
    const store = useLayoutStore.getState()
    const nodes = tr.nodes()
    const alt = (e.evt as MouseEvent | undefined)?.altKey ?? altHeld
    const patches: Record<string, Partial<Shape>> = {}
    for (const node of nodes) {
      const shape = store.doc.shapes.find((sh) => sh.id === node.id())
      if (!shape) continue
      const { rotation, footprint, position } = resolveTransform(node, shape, alt, nodes.length === 1)
      patches[shape.id] = { rotation, footprint, position }
      // The store now holds the result; clear what Konva applied to the node directly.
      node.scaleX(1)
      node.scaleY(1)
      node.rotation(rotation)
      node.position({ x: position[0], y: position[1] })
    }
    anchorRef.current = null
    setLive(null)
    // updateShapes records no undo step when a handle was pressed and released without moving.
    if (!store.updateShapes(patches)) {
      // Refused, for example a room squeezed thinner than its walls. Put every node back
      // exactly as the store still has it.
      for (const node of nodes) {
        const shape = store.doc.shapes.find((sh) => sh.id === node.id())
        if (!shape) continue
        node.rotation(shape.rotation)
        node.position({ x: shape.position[0], y: shape.position[1] })
      }
      tr.forceUpdate()
      tr.getLayer()?.batchDraw()
    }
  }

  const marqueeBox = marquee ? bounds([marquee.start, marquee.end]) : null

  return (
    <>
      {marqueeBox && (
        <Rect
          x={marqueeBox.min[0]}
          y={marqueeBox.min[1]}
          width={marqueeBox.width}
          height={marqueeBox.height}
          fill="rgba(255, 209, 102, 0.08)"
          stroke="#ffd166"
          strokeWidth={1}
          strokeScaleEnabled={false}
          dash={[4, 4]}
          listening={false}
        />
      )}
      <Transformer
        ref={trRef}
        rotateEnabled
        resizeEnabled={selection.length === 1 && !sizeLocked}
        enabledAnchors={rectLike ? ALL_ANCHORS : CORNER_ANCHORS}
        rotationSnaps={altHeld ? [] : ROTATION_SNAPS}
        rotationSnapTolerance={ROTATION_STEP / 2 + 0.5}
        keepRatio={false}
        flipEnabled={false}
        ignoreStroke
        anchorSize={9}
        anchorCornerRadius={2}
        anchorStroke="#ffd166"
        anchorFill="#16202e"
        borderStroke="#ffd166"
        rotateAnchorOffset={26}
        boundBoxFunc={(oldBox, newBox) =>
          Math.abs(newBox.width) < scale || Math.abs(newBox.height) < scale ? oldBox : newBox
        }
        onTransformStart={() => {
          anchorRef.current = trRef.current?.getActiveAnchor() ?? null
        }}
        onTransform={onTransform}
        onTransformEnd={onTransformEnd}
      />
      {live ? (
        <DimensionLabel shape={live.shape} scale={scale} text={live.text} />
      ) : (
        single && (
          <DimensionLabel shape={single} scale={scale} text={shapeCaption(single, labels)} />
        )
      )}
    </>
  )
}
