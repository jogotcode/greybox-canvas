import { bounds, resizeFootprint, rotatePoint } from './geometry'
import { roundFree, snapAngle, snapValue } from './snap'
import type { Vec2 } from './types'

const EPSILON = 1e-6
const roundPosition = (v: number) => Math.round(v * 1000) / 1000 + 0

export interface ResizeInput {
  /** The shape's local footprint before the resize, centred on its origin. */
  footprint: Vec2[]
  /** The shape's rotation in degrees. */
  rotation: number
  /** Where the transform frame left the shape's origin, in world cm. */
  nodePosition: Vec2
  /** Scale the transform frame applied along the shape's own axes. */
  scaleX: number
  scaleY: number
  /** Name of the handle being dragged, such as 'middle-right' or 'top-left'. */
  anchor: string
  gridSize: number
  /** False while Alt is held. */
  snapping: boolean
}

export interface ResizeResult {
  footprint: Vec2[]
  position: Vec2
  /** False when the frame did not change the size, in which case footprint is the input. */
  scaled: boolean
}

/**
 * Turns what the transform frame did to a shape into its new footprint and position. The size
 * snaps to whole grid cells (at least one), or with snapping off to a tenth of a centimeter (at
 * least 1 cm). Only the axes the handle changed are touched, and the edge opposite the handle
 * stays exactly where it was.
 */
export function resolveResize(input: ResizeInput): ResizeResult {
  const { footprint, rotation, nodePosition, anchor, gridSize, snapping } = input
  const sx = Math.abs(input.scaleX)
  const sy = Math.abs(input.scaleY)
  const scaledX = Math.abs(sx - 1) > EPSILON
  const scaledY = Math.abs(sy - 1) > EPSILON
  if (!scaledX && !scaledY) {
    return {
      footprint,
      position: [roundPosition(nodePosition[0]), roundPosition(nodePosition[1])],
      scaled: false,
    }
  }

  const b = bounds(footprint)
  const rawWidth = b.width * sx
  const rawHeight = b.height * sy
  const settle = (raw: number) =>
    snapping ? Math.max(gridSize, snapValue(raw, gridSize)) : Math.max(1, roundFree(raw))
  const width = scaledX ? settle(rawWidth) : b.width
  const height = scaledY ? settle(rawHeight) : b.height

  // Settling changed the size a little, so shift the centre to keep the far edge still.
  const dirX = anchor.includes('left') ? -1 : anchor.includes('right') ? 1 : 0
  const dirY = anchor.includes('top') ? -1 : anchor.includes('bottom') ? 1 : 0
  const shift = rotatePoint(
    [scaledX ? (dirX * (width - rawWidth)) / 2 : 0, scaledY ? (dirY * (height - rawHeight)) / 2 : 0],
    rotation,
  )
  return {
    footprint: resizeFootprint(footprint, width, height),
    position: [roundPosition(nodePosition[0] + shift[0]), roundPosition(nodePosition[1] + shift[1])],
    scaled: true,
  }
}

/** Settles a rotation: to 15 degree steps, or with snapping off to a tenth of a degree, in [0, 360). */
export function resolveRotation(degrees: number, snapping: boolean): number {
  if (snapping) return snapAngle(degrees)
  // Wrap first, then round, so the wrap cannot reintroduce floating-point noise.
  const rounded = roundFree(((degrees % 360) + 360) % 360)
  return rounded >= 360 ? 0 : rounded
}

/**
 * Resizes a shape to an exact width and depth, as typed into the inspector, keeping the corner
 * at the shape's own top-left fixed. Growing a wall that sits on the grid leaves it on the grid.
 */
export function resizeFromCorner(
  shape: { position: Vec2; rotation: number; footprint: Vec2[] },
  width: number,
  height: number,
): { footprint: Vec2[]; position: Vec2 } {
  const b = bounds(shape.footprint)
  const shift = rotatePoint([(width - b.width) / 2, (height - b.height) / 2], shape.rotation)
  return {
    footprint: resizeFootprint(shape.footprint, width, height),
    position: [
      roundPosition(shape.position[0] + shift[0]),
      roundPosition(shape.position[1] + shift[1]),
    ],
  }
}
