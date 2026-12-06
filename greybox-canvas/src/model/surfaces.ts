import { toLocal } from './geometry'
import {
  activeGrid,
  activeShapes,
  baseGridOf,
  dimmedShapes,
  gridById,
  gridOn,
  isRelative,
  topGridName,
  topOf,
} from './grids'
import { pointInPolygon, roomInner } from './room'
import type { SolidKind } from './solids'
import { docGrids } from './types'
import type { GridDef, LayoutDocument, Vec2 } from './types'

/**
 * Where a new shape lands: on the top of a shape, which means on that shape's relative grid,
 * or on the open floor of a grid.
 */
export type Surface = { kind: 'top'; shapeId: string } | { kind: 'floor'; gridId: string }

/**
 * The grid a new shape lands on when it is placed over nothing: the grid being worked on if it
 * is a plain grid, or, on a relative grid, the grid its shape stands on, which is the level the
 * 2D canvas shows dimmed underneath. A stack is stepped down one level at a time.
 */
export function openFloor(doc: LayoutDocument): GridDef {
  const active = activeGrid(doc)
  if (!isRelative(active)) return active
  return baseGridOf(doc, active) ?? active
}

/**
 * The surface under a point of the 2D canvas. The shapes that count are those on the grid
 * being worked on and, on a relative grid, the shapes shown dimmed underneath it. On a plain
 * grid the dimmed storey below never counts. Inside a room's floor is open floor; on its walls
 * is the room's top. Where several shapes contain the point, the highest top wins.
 */
export function surfaceAt(doc: LayoutDocument, point: Vec2): Surface {
  const candidates = isRelative(activeGrid(doc))
    ? [...activeShapes(doc), ...dimmedShapes(doc)]
    : activeShapes(doc)
  let best: { id: string; top: number } | null = null
  for (const shape of candidates) {
    const local = toLocal(shape, point)
    if (!pointInPolygon(local, shape.footprint)) continue
    const inner = roomInner(shape)
    if (inner && pointInPolygon(local, inner)) continue
    const top = topOf(shape)
    if (!best || top >= best.top) best = { id: shape.id, top }
  }
  return best ? { kind: 'top', shapeId: best.id } : { kind: 'floor', gridId: openFloor(doc).id }
}

/** The height a surface is at: a shape's top, or a grid's height. */
export function surfaceHeight(doc: LayoutDocument, surface: Surface): number {
  if (surface.kind === 'floor') return gridById(doc, surface.gridId)?.height ?? 0
  const shape = doc.shapes.find((sh) => sh.id === surface.shapeId)
  return shape ? topOf(shape) : 0
}

/**
 * What the status bar says a press would do, such as "Places on Top of Crate". A top that has
 * no relative grid yet is named as Build on top would name it.
 */
export function surfaceText(doc: LayoutDocument, surface: Surface): string {
  if (surface.kind === 'floor') {
    return `Places on ${gridById(doc, surface.gridId)?.name ?? 'Ground'}`
  }
  const existing = gridOn(doc, surface.shapeId)
  if (existing) return `Places on ${existing.name}`
  const shape = doc.shapes.find((sh) => sh.id === surface.shapeId)
  return `Places on ${shape ? topGridName(shape, docGrids(doc)) : 'Top of shape'}`
}

/** One place a pointer's ray meets a solid in the 3D view. */
export interface RayHit {
  shapeId: string
  kind: SolidKind
  /** Whether the face met looks upward: a top, not a side or an underside. */
  facingUp: boolean
  /** How far along the ray, in cm. */
  distance: number
  /** The height of the point met. */
  height: number
  /** Where the face was met, on the level. */
  point?: Vec2
  /** The face's outward direction on the level, of unit length; absent for a face near flat. */
  normal?: Vec2
}

/** A side face met along a ray, which a new shape can be built off. */
export interface SideHit {
  shapeId: string
  point: Vec2
  normal: Vec2
  /** How high up the face it was met. */
  height: number
}

/** A top must be this much above the open floor to count, so float noise cannot decide it. */
const ABOVE = 0.01

/**
 * The surface along a pointer's ray in 3D. Anything at or below the open floor's height is
 * under the floor being worked on and is passed over. Of the rest, the nearest decides: the top
 * of a block, of a room's walls or of a room's ceiling is that shape's top; a side, an
 * underside or a room's floor means the open floor. The open floor's plane wins when it is
 * nearer. Null when there is nowhere sensible to land.
 */
export function surfaceAlongRay(
  hits: RayHit[],
  floor: { gridId: string; height: number },
  floorDistance: number | null,
): { surface: Surface; distance: number; side?: SideHit } | null {
  const onFloor = () =>
    floorDistance === null
      ? null
      : { surface: { kind: 'floor', gridId: floor.gridId } as Surface, distance: floorDistance }
  let nearest: RayHit | null = null
  for (const hit of hits) {
    if (hit.height <= floor.height + ABOVE) continue
    if (!nearest || hit.distance < nearest.distance) nearest = hit
  }
  if (!nearest) return onFloor()
  if (floorDistance !== null && floorDistance < nearest.distance) return onFloor()
  if (nearest.facingUp && nearest.kind !== 'floor') {
    return { surface: { kind: 'top', shapeId: nearest.shapeId }, distance: nearest.distance }
  }
  const floorHit = onFloor()
  // The side of a block or of a room's wall. The new shape is built off it, level with that
  // shape, so it is reported whether or not the open floor is in reach; the caller decides
  // where the new shape stands.
  if ((nearest.kind === 'block' || nearest.kind === 'wall') && nearest.point && nearest.normal) {
    return {
      surface: { kind: 'floor', gridId: floor.gridId },
      distance: floorHit?.distance ?? nearest.distance,
      side: {
        shapeId: nearest.shapeId,
        point: nearest.point,
        normal: nearest.normal,
        height: nearest.height,
      },
    }
  }
  return floorHit
}

/**
 * Whether a press puts its new shape on the grid being worked on, without looking for a top.
 * Lock to grid says yes; Shift held at the press does the opposite of the button, for that
 * press only.
 */
export function lockedFor(lockToGrid: boolean, shift: boolean): boolean {
  return lockToGrid !== shift
}
