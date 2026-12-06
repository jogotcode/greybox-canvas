import Konva from 'konva'
import type { KonvaEventObject } from 'konva/lib/Node'
import { useEffect, useRef, useState } from 'react'
import { Layer, Stage } from 'react-konva'
import { addAppWindow, handleAppBlur, handleSpaceKey } from '../hooks/shortcuts'
import { toLocal } from '../model/geometry'
import { activeGrid, activeShapes, dimmedShapes } from '../model/grids'
import { drawOrder, pointInPolygon, roomInner } from '../model/room'
import { useLayoutStore } from '../state/layoutStore'
import { EditPointsTool } from './EditPointsTool'
import { GridLayer } from './GridLayer'
import { PenTool } from './PenTool'
import { SelectTool } from './SelectTool'
import { ShapeTool } from './ShapeTool'
import { ShapeNode } from './ShapeNode'
import type { ToolProps } from './toolProps'
import { INITIAL_SCALE, screenToWorld, zoomAt } from './viewport'
import type { Viewport } from './viewport'

const ZOOM_PER_TICK = 1.1

// Only the left button drags shapes and handles. Konva also allows the middle button by default,
// which would move a shape whenever a middle-button pan happened to start on top of it.
Konva.dragButtons = [0]

/** The drawing surface: a pannable, zoomable stage showing the grid, the shapes and the active tool. */
export function Canvas() {
  const containerRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Konva.Stage>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, scale: INITIAL_SCALE })
  const spaceHeld = useLayoutStore((s) => s.spaceHeld)
  const [panning, setPanning] = useState(false)
  const centered = useRef(false)

  const gridSize = useLayoutStore((s) => s.doc.gridSize)
  const tool = useLayoutStore((s) => s.tool)
  const doc = useLayoutStore((s) => s.doc)
  // Only the active grid's shapes can be seen in full and touched. The grid below shows dimmed.
  const shapes = activeShapes(doc)
  const dimmed = dimmedShapes(doc)
  // On a relative grid, the shape being built on is picked out among the dimmed ones.
  const supportId = activeGrid(doc).on
  // The shape a press of the Shape tool or the Pen would build on is picked out the same way.
  const aimedId = useLayoutStore((s) =>
    s.tool === 'shape' || s.tool === 'pen' ? (s.placeAim?.targetId ?? null) : null,
  )
  const selection = useLayoutStore((s) => s.selection)
  const setCursorWorld = useLayoutStore((s) => s.setCursorWorld)
  const openShapeMenu = useLayoutStore((s) => s.openShapeMenu)

  // Keep the stage the same size as its container.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const observer = new ResizeObserver(() => {
      setSize({ width: el.clientWidth, height: el.clientHeight })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Put the world origin in the middle of the canvas the first time its size is known.
  useEffect(() => {
    if (centered.current || size.width === 0) return
    centered.current = true
    setViewport((v) => ({ ...v, x: Math.round(size.width / 2), y: Math.round(size.height / 2) }))
  }, [size])

  // Space bar turns the left button into a pan. Whether it is held is kept in the store, so
  // the 3D view, which turns its camera with it, reads the same value.
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => handleSpaceKey(e)
    const onUp = (e: KeyboardEvent) => handleSpaceKey(e)
    const onBlur = () => handleAppBlur()
    const removeWindow = addAppWindow(window)
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', onBlur)
    return () => {
      removeWindow()
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  const onWheel = (e: KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault()
    const pointer = stageRef.current?.getPointerPosition()
    if (!pointer) return
    const factor = e.evt.deltaY < 0 ? ZOOM_PER_TICK : 1 / ZOOM_PER_TICK
    setViewport((v) => zoomAt(v, [pointer.x, pointer.y], factor))
  }

  const onMouseDown = (e: KonvaEventObject<MouseEvent>) => {
    const middle = e.evt.button === 1
    if (!middle && !(e.evt.button === 0 && spaceHeld)) return
    e.evt.preventDefault()
    const start = { x: e.evt.clientX, y: e.evt.clientY }
    const origin = viewport
    setPanning(true)
    const onMove = (move: MouseEvent) => {
      setViewport({
        ...origin,
        x: origin.x + move.clientX - start.x,
        y: origin.y + move.clientY - start.y,
      })
    }
    const onUp = () => {
      setPanning(false)
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const onMouseMove = () => {
    const pointer = stageRef.current?.getPointerPosition()
    setCursorWorld(pointer ? screenToWorld(viewport, [pointer.x, pointer.y]) : null)
  }

  // Right-click on empty canvas, or on the floor of a room, opens the shape menu at the pointer.
  const onContextMenu = (e: KonvaEventObject<PointerEvent>) => {
    e.evt.preventDefault()
    const stage = stageRef.current
    if (!stage) return
    let open = e.target === stage
    if (!open && e.target.hasName('shape')) {
      const shape = shapes.find((sh) => sh.id === e.target.id())
      const inner = shape ? roomInner(shape) : null
      const p = stage.getRelativePointerPosition()
      open = !!shape && !!inner && !!p && pointInPolygon(toLocal(shape, [p.x, p.y]), inner)
    }
    if (open) openShapeMenu([e.evt.clientX, e.evt.clientY])
  }

  const toolProps: ToolProps = { stageRef, scale: viewport.scale, spaceHeld }

  const cursor = panning ? 'grabbing' : spaceHeld ? 'grab' : tool === 'select' ? 'default' : 'crosshair'

  return (
    <div ref={containerRef} className="canvas" style={{ cursor }}>
      <Stage
        ref={stageRef}
        width={size.width}
        height={size.height}
        x={viewport.x}
        y={viewport.y}
        scaleX={viewport.scale}
        scaleY={viewport.scale}
        onWheel={onWheel}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseLeave={() => setCursorWorld(null)}
        onContextMenu={onContextMenu}
      >
        <GridLayer viewport={viewport} width={size.width} height={size.height} gridSize={gridSize} />
        <Layer>
          {drawOrder(dimmed).map((shape) => (
            <ShapeNode
              key={shape.id}
              shape={shape}
              selected={false}
              draggable={false}
              dimmed
              support={shape.id === supportId || shape.id === aimedId}
            />
          ))}
          {drawOrder(shapes).map((shape) => (
            <ShapeNode
              key={shape.id}
              shape={shape}
              selected={selection.includes(shape.id)}
              draggable={tool === 'select' && !spaceHeld}
              support={shape.id === aimedId}
            />
          ))}
        </Layer>
        <Layer>
          {tool === 'select' && <SelectTool {...toolProps} />}
          {tool === 'shape' && <ShapeTool {...toolProps} />}
          {tool === 'pen' && <PenTool {...toolProps} />}
          {tool === 'editPoints' && <EditPointsTool {...toolProps} />}
        </Layer>
      </Stage>
    </div>
  )
}
