import { toWorld } from './geometry'
import { roomInner } from './room'
import type { Shape, Vec2 } from './types'

/** What part of a shape a solid is. A block is one solid; a room is three. */
export type SolidKind = 'block' | 'wall' | 'floor' | 'ceiling'

/**
 * One solid piece of the level, ready to be drawn in 3D: an outline raised from one height to
 * another. Everything is in world centimeters, with heights measured up from the ground.
 */
export interface Solid {
  /** The shape this solid is a part of. */
  shapeId: string
  kind: SolidKind
  /** The outline, in the layout's own x and y. */
  outline: Vec2[]
  /** For walls, the inside outline that is cut out of the middle. */
  hole?: Vec2[]
  bottom: number
  top: number
  color: string
}

/**
 * The solid pieces a shape is made of. A block is its outline raised from its elevation to its
 * top. A room is its walls, the outline with the inside cut out, at full height; a floor slab
 * at the bottom and a ceiling slab at the top, each as thick as the walls. The slabs fill only
 * the inside, so no two pieces of a room occupy the same space.
 */
export function solidsFor(shape: Shape): Solid[] {
  const outline = toWorld(shape)
  const bottom = shape.elevation
  const top = shape.elevation + shape.height
  const base = { shapeId: shape.id, color: shape.color }

  const innerLocal = roomInner(shape)
  const thickness = shape.room?.wallThickness
  if (!innerLocal || thickness === undefined) {
    return [{ ...base, kind: 'block', outline, bottom, top }]
  }
  const inner: Vec2[] = toWorld({ ...shape, footprint: innerLocal })
  return [
    { ...base, kind: 'wall', outline, hole: inner, bottom, top },
    { ...base, kind: 'floor', outline: inner, bottom, top: bottom + thickness },
    { ...base, kind: 'ceiling', outline: inner, bottom: top - thickness, top },
  ]
}

/** A box in the level: x and y of the layout, then height. */
export interface Box3 {
  min: [number, number, number]
  max: [number, number, number]
}

/** The box that holds every shape of a level, below the ground included. Null when it is empty. */
export function levelBounds(shapes: Shape[]): Box3 | null {
  if (shapes.length === 0) return null
  const min: [number, number, number] = [Infinity, Infinity, Infinity]
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity]
  for (const shape of shapes) {
    for (const [x, y] of toWorld(shape)) {
      min[0] = Math.min(min[0], x)
      min[1] = Math.min(min[1], y)
      max[0] = Math.max(max[0], x)
      max[1] = Math.max(max[1], y)
    }
    min[2] = Math.min(min[2], shape.elevation)
    max[2] = Math.max(max[2], shape.elevation + shape.height)
  }
  return { min, max }
}
