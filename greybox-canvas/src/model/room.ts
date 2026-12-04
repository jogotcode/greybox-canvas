import { bounds, polygonProblem, signedArea, toLocal, toWorld } from './geometry'
import type { Bounds } from './geometry'
import type { Shape, Vec2 } from './types'

const EPSILON = 1e-9
const tidy = (v: number) => Math.round(v * 1e6) / 1e6 + 0

/**
 * Moves every edge of a polygon inward by `distance`, keeping sharp corners and the same number
 * of points in the same order. Returns null when no sound inside is left: an edge has no length,
 * the result crosses itself or has no area, or an edge has been squeezed until it flipped.
 */
export function insetPolygon(points: Vec2[], distance: number): Vec2[] | null {
  const n = points.length
  if (n < 3) return null
  const area = signedArea(points)
  if (area === 0) return null
  const sign = Math.sign(area)

  // Unit inward normal of the edge leaving each point.
  const normals: Vec2[] = []
  for (let i = 0; i < n; i++) {
    const a = points[i]
    const b = points[(i + 1) % n]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const length = Math.hypot(dx, dy)
    if (length < EPSILON) return null
    normals.push([(sign * -dy) / length, (sign * dx) / length])
  }

  const result: Vec2[] = []
  for (let i = 0; i < n; i++) {
    const before = normals[(i + n - 1) % n]
    const after = normals[i]
    const k = 1 + before[0] * after[0] + before[1] * after[1]
    // The outline doubles back on itself here, so there is no corner to keep.
    if (k < EPSILON) return null
    result.push([
      tidy(points[i][0] + (distance * (before[0] + after[0])) / k),
      tidy(points[i][1] + (distance * (before[1] + after[1])) / k),
    ])
  }

  if (polygonProblem(result) !== null) return null
  if (Math.sign(signedArea(result)) !== sign) return null
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const dot =
      (result[j][0] - result[i][0]) * (points[j][0] - points[i][0]) +
      (result[j][1] - result[i][1]) * (points[j][1] - points[i][1])
    if (dot <= EPSILON) return null
  }
  return result
}

export type RoomProblem = 'walls' | 'height'

/** Says why an outline cannot be a room with walls this thick, or null when it can. */
export function roomProblem(
  footprint: Vec2[],
  height: number,
  wallThickness: number,
): RoomProblem | null {
  if (insetPolygon(footprint, wallThickness) === null) return 'walls'
  // The floor and ceiling are as thick as the walls and sit inside the height.
  if (height <= wallThickness * 2) return 'height'
  return null
}

export function isRoom(shape: Pick<Shape, 'role'>): boolean {
  return shape.role === 'room'
}

/** The inside face of a room's walls, in the shape's local space. Null for anything else. */
export function roomInner(shape: Pick<Shape, 'role' | 'room' | 'footprint'>): Vec2[] | null {
  if (!isRoom(shape) || !shape.room) return null
  return insetPolygon(shape.footprint, shape.room.wallThickness)
}

/** Even-odd test. A point exactly on an edge may land either way. */
export function pointInPolygon(point: Vec2, polygon: Vec2[]): boolean {
  const [x, y] = point
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]
    const [xj, yj] = polygon[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/**
 * The order shapes are drawn in, bottom first. Rooms go beneath everything else, larger rooms
 * beneath smaller ones, so whatever stands inside a room is always visible and clickable.
 * The order in the file is not changed.
 */
export function drawOrder(shapes: Shape[]): Shape[] {
  const rooms = shapes
    .filter(isRoom)
    .map((shape) => ({ shape, area: Math.abs(signedArea(shape.footprint)) }))
    .sort((a, b) => b.area - a.area)
    .map((entry) => entry.shape)
  return [...rooms, ...shapes.filter((shape) => !isRoom(shape))]
}

/** The room drawn topmost whose outline contains a world point, if there is one. */
export function roomAt(shapes: Shape[], world: Vec2): Shape | undefined {
  const rooms = drawOrder(shapes).filter(isRoom)
  for (let i = rooms.length - 1; i >= 0; i--) {
    if (pointInPolygon(toLocal(rooms[i], world), rooms[i].footprint)) return rooms[i]
  }
  return undefined
}

/**
 * Whether a selection box picks a shape. A block is picked when the box touches its bounds.
 * A room is picked only when the box also reaches its walls: a box drawn wholly on its floor
 * picks what stands inside the room and not the room itself.
 */
export function boxSelects(shape: Shape, box: Bounds): boolean {
  const b = bounds(toWorld(shape))
  const touches =
    b.min[0] <= box.max[0] &&
    b.max[0] >= box.min[0] &&
    b.min[1] <= box.max[1] &&
    b.max[1] >= box.min[1]
  if (!touches) return false
  const inner = roomInner(shape)
  if (!inner) return true
  const corners: Vec2[] = [
    [box.min[0], box.min[1]],
    [box.max[0], box.min[1]],
    [box.max[0], box.max[1]],
    [box.min[0], box.max[1]],
  ]
  return !corners.every((corner) => pointInPolygon(toLocal(shape, corner), inner))
}
