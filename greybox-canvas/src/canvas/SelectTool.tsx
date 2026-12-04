import type Konva from 'konva'
import type { KonvaEventObject } from 'konva/lib/Node'
import { useEffect, useRef, useState } from 'react'
import { Rect, Transformer } from 'react-konva'
import { useAltKey } from '../hooks/useAltKey'
import { useOnCancel } from '../hooks/useOnCancel'
import { formatCm } from '../model/format'
import {
  bakeScale,
  bounds,
  isAxisAlignedRect,
  resizeFootprint,
  rotatePoint,
  toWorld,
} from '../model/geometry'
import { ROTATION_STEP, snapAngle, snapPoint, snapValue } from '../model/snap'
import type { Shape, Vec2 } from '../model/types'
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
/** A marquee smaller than this many pixels counts as a plain click. */
const CLICK_SLOP_PX = 3
const EPSILON = 1e-6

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

const roundCm = (v: number) => Math.round(v * 1000) / 1000
const normalizeAngle = (deg: number) => ((deg % 360) + 360) % 360

/**
 * The Select tool: click, shift-click and marquee selection, dragging to move, and a transform
 * frame for resizing and rotating. Positions snap to the grid and rotation to 15 degree steps
 * unless Alt is held.
 */
export function SelectTool({ stageRef, scale, spaceHeld }: ToolProps) {
  const selection = useLayoutStore((s) => s.selection)
  const shapes = useLayoutStore((s) => s.doc.shapes)
  const altHeld = useAltKey()
  const trRef = useRef<Konva.Transformer>(null)
  const dragRef = useRef<DragState | null>(null)
  const anchorRef = useRef<string | null>(null)
  const [marquee, setMarquee] = useState<Marquee | null>(null)
  const [live, setLive] = useState<LiveLabel | null>(null)

  const single = selection.length === 1 ? shapes.find((sh) => sh.id === selection[0]) : undefined
  const rectLike = single ? isAxisAlignedRect(single.footprint) : false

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
          if (!additive) store().select([])
          return
        }
        const box = bounds([start, end])
        const hit = store()
          .doc.shapes.filter((sh) => {
            const b = bounds(toWorld(sh))
            return (
              b.min[0] <= box.max[0] &&
              b.max[0] >= box.min[0] &&
              b.min[1] <= box.max[1] &&
              b.max[1] >= box.min[1]
            )
          })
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
      if (!e.evt.altKey) {
        const grid = store().doc.gridSize
        const snappedMin = snapPoint(
          [drag.startMin[0] + delta[0], drag.startMin[1] + delta[1]],
          grid,
        )
        delta = [snappedMin[0] - drag.startMin[0], snappedMin[1] - drag.startMin[1]]
      }

      const patches: Record<string, Partial<Shape>> = {}
      for (const [id, from] of drag.starts) {
        const position: Vec2 = [from[0] + delta[0], from[1] + delta[1]]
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
    }
  }, [stageRef, spaceHeld])

  /** Works out what a node being resized or rotated will become once the handle is released. */
  const resolveTransform = (node: Konva.Node, shape: Shape, alt: boolean, onlyNode: boolean) => {
    const grid = useLayoutStore.getState().doc.gridSize
    const anchor = anchorRef.current ?? ''
    const sx = Math.abs(node.scaleX())
    const sy = Math.abs(node.scaleY())
    const scaledX = Math.abs(sx - 1) > EPSILON
    const scaledY = Math.abs(sy - 1) > EPSILON
    const rotating = anchor === 'rotater'

    let rotation = shape.rotation
    if (rotating) {
      rotation = alt ? normalizeAngle(Math.round(node.rotation() * 100) / 100) : snapAngle(node.rotation())
    }

    let footprint = shape.footprint
    let position: Vec2 = [roundCm(node.x()), roundCm(node.y())]
    if (scaledX || scaledY) {
      const b = bounds(shape.footprint)
      const rawW = b.width * sx
      const rawH = b.height * sy
      let width = scaledX ? rawW : b.width
      let height = scaledY ? rawH : b.height
      if (!alt) {
        if (scaledX) width = Math.max(grid, snapValue(rawW, grid))
        if (scaledY) height = Math.max(grid, snapValue(rawH, grid))
      }
      width = Math.max(1, width)
      height = Math.max(1, height)
      // Snapping changed the size, so shift the centre to keep the edge opposite the handle still.
      const dirX = anchor.includes('left') ? -1 : anchor.includes('right') ? 1 : 0
      const dirY = anchor.includes('top') ? -1 : anchor.includes('bottom') ? 1 : 0
      const shift = rotatePoint(
        [(dirX * (width - rawW)) / 2, (dirY * (height - rawH)) / 2],
        shape.rotation,
      )
      position = [roundCm(node.x() + shift[0]), roundCm(node.y() + shift[1])]
      footprint = resizeFootprint(shape.footprint, width, height)
    } else if (onlyNode) {
      // A lone shape rotates about its own centre, so its position does not change.
      position = shape.position
    }
    return { rotation, footprint, position, rotating }
  }

  const onTransform = () => {
    const tr = trRef.current
    if (!tr) return
    anchorRef.current = tr.getActiveAnchor() ?? anchorRef.current
    const nodes = tr.nodes()
    if (nodes.length !== 1) return
    const node = nodes[0]
    const shape = useLayoutStore.getState().doc.shapes.find((sh) => sh.id === node.id())
    if (!shape) return
    const resolved = resolveTransform(node, shape, altHeld, true)
    setLive({
      shape: {
        position: [node.x(), node.y()],
        rotation: node.rotation(),
        footprint: bakeScale(shape.footprint, node.scaleX(), node.scaleY()),
      },
      text: resolved.rotating
        ? `${formatCm(resolved.rotation)}°`
        : `${formatCm(bounds(resolved.footprint).width)} x ${formatCm(bounds(resolved.footprint).height)}`,
    })
  }

  const onTransformEnd = () => {
    const tr = trRef.current
    if (!tr) return
    const store = useLayoutStore.getState()
    const nodes = tr.nodes()
    const patches: Record<string, Partial<Shape>> = {}
    for (const node of nodes) {
      const shape = store.doc.shapes.find((sh) => sh.id === node.id())
      if (!shape) continue
      const { rotation, footprint, position } = resolveTransform(
        node,
        shape,
        altHeld,
        nodes.length === 1,
      )
      patches[shape.id] = { rotation, footprint, position }
      // The store now holds the result; clear what Konva applied to the node directly.
      node.scaleX(1)
      node.scaleY(1)
      node.rotation(rotation)
      node.position({ x: position[0], y: position[1] })
    }
    anchorRef.current = null
    setLive(null)
    store.updateShapes(patches)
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
        resizeEnabled={selection.length === 1}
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
        single && <DimensionLabel shape={single} scale={scale} />
      )}
    </>
  )
}
