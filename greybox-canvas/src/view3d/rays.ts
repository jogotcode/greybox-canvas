import type { Tool, Vec2 } from '../model/types'

/**
 * A ray in the 3D view's coordinates: x, height, then the layout's y. The direction is of unit
 * length. A ray is what the pointer becomes: it starts at the camera and runs through the spot
 * the pointer is over.
 */
export interface Ray {
  origin: [number, number, number]
  direction: [number, number, number]
}

/** A ray flatter to a plane, or closer to a line, than this many degrees is not trusted. */
const MIN_ANGLE = (3 * Math.PI) / 180
/** A point further along a ray than this, in cm, is not somewhere to put a shape. */
const MAX_REACH = 100000

/**
 * Where a ray meets the level plane at a height, as a point of the layout. Null when the ray
 * runs away from the plane, when it is nearly level with it, or when the meeting point is very
 * far off: in the last two a small movement of the hand would throw a dragged shape a long way,
 * so the drag is told there is nowhere to go and leaves the shape where it is.
 */
export function hitLevelPlane(ray: Ray, height: number): Vec2 | null {
  const fall = ray.direction[1]
  if (Math.abs(fall) < Math.sin(MIN_ANGLE)) return null
  const along = (height - ray.origin[1]) / fall
  if (along <= 0 || along > MAX_REACH) return null
  return [ray.origin[0] + ray.direction[0] * along, ray.origin[2] + ray.direction[2] * along]
}

/**
 * The height of the point on an upright line that is nearest to a ray. The line stands on a
 * point of the layout. This is how dragging the lift arrow is read: the pointer need not stay
 * on the arrow, only say how high up its line it is pointing. Null when the ray looks nearly
 * straight along the line, from above or below, where height cannot be told.
 */
export function heightOnAxis(ray: Ray, axis: Vec2): number | null {
  const [dx, dy, dz] = ray.direction
  // The line is A + s * up, with A on the ground; the ray is O + t * d. Let w = A - O.
  const wx = axis[0] - ray.origin[0]
  const wy = -ray.origin[1]
  const wz = axis[1] - ray.origin[2]
  const steepness = dy
  const apart = 1 - steepness * steepness
  if (apart < Math.sin(MIN_ANGLE) ** 2) return null
  const alongRay = wx * dx + wy * dy + wz * dz
  const height = (steepness * alongRay - wy) / apart
  // The nearest point must be in front of the camera, not behind it.
  if (alongRay + height * steepness <= 0) return null
  return height
}

/** What a press in the 3D view starts. */
export type PressAction = 'lift' | 'move' | 'place' | 'camera'

/**
 * Decides what a left press starts. With Space held it is always the camera's, whatever the
 * tool. With the Shape tool it places a shape, wherever it lands. With the Select tool the
 * arrow lifts and a shape that is already selected moves. Everything else, a shape that is not
 * selected, empty space, or any press with the Pen or Edit Points, belongs to the camera,
 * which is what keeps looking around from ever moving anything.
 */
export function pressAction(input: {
  tool: Tool
  onArrow: boolean
  shapeId: string | null
  selection: string[]
  /** Whether the Space bar is held. */
  space: boolean
}): PressAction {
  if (input.space) return 'camera'
  if (input.tool === 'shape') return 'place'
  if (input.tool !== 'select') return 'camera'
  if (input.onArrow) return 'lift'
  if (input.shapeId !== null && input.selection.includes(input.shapeId)) return 'move'
  return 'camera'
}

/** A press and release this close together, in pixels, is a click and not a drag. */
const CLICK_SLOP = 4

export function isClick(down: Vec2, up: Vec2): boolean {
  return Math.hypot(up[0] - down[0], up[1] - down[1]) <= CLICK_SLOP
}
