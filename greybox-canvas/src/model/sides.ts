import { isClickDrag } from './placement'
import type { Preset } from './presets'
import { rotatePoint, toWorld } from './geometry'
import { roomInner } from './room'
import { roundFree, snapValue } from './snap'
import { DEFAULT_SIZE } from './types'
import type { Shape, Vec2 } from './types'

/**
 * The edge of a shape's outline that a side face stands on, set up for building off it.
 *
 * - `out`: the face's outward direction on the level, of unit length.
 * - `along`: the unit direction along the face, chosen so that a shape turned by the face's
 *   angle has its own x running along the face and its own y running into the face. A preset's
 *   bottom edge, as drawn in the shape list, then lies against the face.
 * - `origin`: the end of the edge that `along` runs away from. The start of a new shape is
 *   measured from it, so pieces built along one face line up.
 * - `length`: how long the edge is.
 */
export interface FaceEdge {
  origin: Vec2
  along: Vec2
  out: Vec2
  length: number
}

/** An edge counts as the face's when it is within this many degrees of square to its normal. */
const PARALLEL = Math.sin((2 * Math.PI) / 180)

/** Clears float noise far below anything a level can show, keeping a face exactly flush. */
const clean = (value: number) => Math.round(value * 1e9) / 1e9 + 0

const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1]

/** How far a point is from a segment. */
function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const ab: Vec2 = [b[0] - a[0], b[1] - a[1]]
  const lengthSq = dot(ab, ab)
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, dot([p[0] - a[0], p[1] - a[1]], ab) / lengthSq))
  return Math.hypot(p[0] - (a[0] + ab[0] * t), p[1] - (a[1] + ab[1] * t))
}

/** The angle, in degrees, a shape is turned by to sit square against a face. */
export function faceAngle(edge: FaceEdge): number {
  return (Math.atan2(edge.out[0], -edge.out[1]) * 180) / Math.PI
}

/**
 * The edge a side face stands on: among the edges of the shape's outline, and of a room's inner
 * floor (whose faces are the insides of its walls), the one square to the face's normal and
 * nearest to the point the face was met at. Its outward direction is square to the edge, on the
 * side the normal points. Null if no edge lines up with that normal.
 */
export function faceEdge(shape: Shape, point: Vec2, normal: Vec2): FaceEdge | null {
  const size = Math.hypot(normal[0], normal[1])
  if (size === 0) return null
  const out: Vec2 = [normal[0] / size, normal[1] / size]
  const inner = roomInner(shape)
  const loops = [toWorld(shape)]
  if (inner) loops.push(toWorld({ ...shape, footprint: inner }))
  let best: { a: Vec2; b: Vec2; distance: number } | null = null
  for (const loop of loops) {
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i]
      const b = loop[(i + 1) % loop.length]
      const length = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (length === 0) continue
      const dir: Vec2 = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
      if (Math.abs(dot(dir, out)) > PARALLEL) continue
      const distance = distanceToSegment(point, a, b)
      if (!best || distance < best.distance) best = { a, b, distance }
    }
  }
  if (!best) return null
  // The direction is taken from the outline's own edge, which is exact, rather than from the
  // normal the 3D view measured on its mesh, which carries a little float error into the turn.
  const length = Math.hypot(best.b[0] - best.a[0], best.b[1] - best.a[1])
  const across: Vec2 = [(best.b[1] - best.a[1]) / length + 0, -(best.b[0] - best.a[0]) / length + 0]
  const facing: Vec2 = dot(across, out) >= 0 ? across : [-across[0] + 0, -across[1] + 0]
  const partial: FaceEdge = { origin: best.a, along: [0, 0], out: facing, length: 0 }
  const along = rotatePoint([1, 0], faceAngle(partial))
  const origin = dot(best.a, along) <= dot(best.b, along) ? best.a : best.b
  return { origin, along, out: facing, length }
}

/**
 * The shape drawn off a side face, the side-face counterpart of placementBetween.
 *
 * The shape starts at the cell line, counted in whole cells from the edge's origin, on the near
 * side of the press point in the way the shape runs (or at the press point itself when free),
 * its back edge on the face, so the pressed point is always inside it. Its length is how far the
 * drag went along the face, either way; its depth how far it went away from the face, or the
 * smallest depth if it went into the shape. Both snap to whole cells, at least one, or when free
 * to 0.1 cm, at least 1. A press that has not been dragged, or not past one cell either way, is
 * a click: the default size, running along the face from the start.
 *
 * The rotation is the face's angle brought to the smallest turn, between -45 and 45 degrees, and
 * the outline is turned by the rest, a whole number of quarter turns, so the shape in the level
 * is exactly the one drawn.
 */
export function placementOffFace(
  edge: FaceEdge,
  press: Vec2,
  current: Vec2,
  preset: Preset,
  gridSize: number,
  free: { start: boolean; end: boolean },
  started: boolean,
): { position: Vec2; rotation: number; footprint: Vec2[]; length: number; depth: number } {
  const rawStart = dot([press[0] - edge.origin[0], press[1] - edge.origin[1]], edge.along)
  const drag: Vec2 = [current[0] - press[0], current[1] - press[1]]
  const along = dot(drag, edge.along)
  const away = dot(drag, edge.out)
  const smallest = free.end ? 1 : gridSize
  const settle = (raw: number) =>
    free.end ? Math.max(1, roundFree(raw)) : Math.max(gridSize, snapValue(raw, gridSize))
  const clicked = !started || isClickDrag([0, 0], [along, away], gridSize)
  let length = clicked ? DEFAULT_SIZE : settle(Math.abs(along))
  let depth = clicked ? DEFAULT_SIZE : away > 0 ? settle(away) : smallest
  // A square stays square, as when it is drawn on the grid.
  if (preset.lockAspect) length = depth = Math.max(length, depth)
  const direction = clicked || along >= 0 ? 1 : -1
  // The start is the cell line on the near side of the pressed point, in the way the shape
  // runs, so the pressed point is always inside the shape: near the end of a face the shape
  // stays on the face instead of starting at or past its end.
  const cells = rawStart / gridSize
  const start = free.start
    ? roundFree(rawStart)
    : (direction > 0 ? Math.floor(cells + 1e-9) : Math.ceil(cells - 1e-9)) * gridSize + 0
  // In the face's own frame: x along the face from the origin, y into the face, so the shape
  // spans from -depth to 0 across and its back edge, y = 0, is on the face.
  const centre: Vec2 = [start + (direction * length) / 2, -depth / 2]
  const angle = faceAngle(edge)
  const quarters = Math.round(angle / 90)
  const offset = rotatePoint(centre, angle)
  return {
    position: [clean(edge.origin[0] + offset[0]), clean(edge.origin[1] + offset[1])],
    rotation: clean(angle - 90 * quarters),
    footprint: preset
      .generate(length, depth)
      .map((p) => rotatePoint(p, 90 * quarters))
      .map(([x, y]): Vec2 => [clean(x), clean(y)]),
    length,
    depth,
  }
}
