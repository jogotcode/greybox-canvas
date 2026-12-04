import type { Context } from 'konva/lib/Context'
import type { Shape as KonvaShape } from 'konva/lib/Shape'
import { Line } from 'react-konva'
import { roomInner } from '../model/room'
import type { Shape, Vec2 } from '../model/types'

interface ShapeNodeProps {
  shape: Shape
  selected: boolean
  draggable: boolean
  /** True for a shape on the grid below the active one: shown faintly, and not touchable. */
  dimmed?: boolean
  /** True for the dimmed shape that the active relative grid is built on: outlined to stand out. */
  support?: boolean
}

/** How visible a dimmed shape is next to a normal one. */
const DIMMED = 0.3
/** The same for the shape being built on, which is shown a little stronger than its neighbours. */
const SUPPORT = 0.55
/** How strongly a room's floor is tinted with the room's color. */
const FLOOR_OPACITY = 0.2

const trace = (ctx: Context, points: Vec2[]) => {
  ctx.moveTo(points[0][0], points[0][1])
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1])
  ctx.closePath()
}

/**
 * One shape, drawn in its own local space and placed by position and rotation. A block is a
 * filled polygon. A room is its walls, with the floor inside shown as a light tint.
 */
export function ShapeNode({
  shape,
  selected,
  draggable,
  dimmed = false,
  support = false,
}: ShapeNodeProps) {
  const inner = roomInner(shape)
  const outer = shape.footprint
  // Winding the inside the opposite way to the outside makes it a hole in the fill.
  const hole = inner ? [...inner].reverse() : null

  const walls = (ctx: Context, node: KonvaShape) => {
    ctx.beginPath()
    trace(ctx, outer)
    if (hole) trace(ctx, hole)
    ctx.fillStrokeShape(node)
  }

  const room = inner
    ? {
        sceneFunc: (ctx: Context, node: KonvaShape) => {
          ctx.save()
          ctx.beginPath()
          trace(ctx, inner)
          ctx.setAttr('globalAlpha', FLOOR_OPACITY)
          ctx.setAttr('fillStyle', shape.color)
          ctx.fill()
          ctx.restore()
          walls(ctx, node)
        },
        // An unselected room is grabbed by its walls only, so a press on its floor reaches
        // whatever is beneath: the canvas, which starts a selection box. Once selected, the
        // whole room can be dragged.
        hitFunc: selected
          ? (ctx: Context, node: KonvaShape) => {
              ctx.beginPath()
              trace(ctx, outer)
              ctx.fillStrokeShape(node)
            }
          : walls,
      }
    : {}

  return (
    <Line
      // A dimmed shape carries no id or "shape" name and does not listen, so no tool can find
      // it and every press passes through it to the canvas.
      id={dimmed ? undefined : shape.id}
      name={dimmed ? 'dimmed' : 'shape'}
      listening={!dimmed}
      x={shape.position[0]}
      y={shape.position[1]}
      rotation={shape.rotation}
      points={shape.footprint.flat()}
      closed
      fill={shape.color}
      opacity={dimmed ? 0.9 * (support ? SUPPORT : DIMMED) : 0.9}
      stroke={selected || support ? '#ffd166' : '#f2f6fb'}
      strokeWidth={selected ? 2 : support ? 1.5 : dimmed ? 0.75 : 1.25}
      dash={support ? [6, 4] : undefined}
      dashEnabled={support}
      strokeScaleEnabled={false}
      lineJoin="round"
      draggable={draggable && !dimmed}
      {...room}
    />
  )
}
