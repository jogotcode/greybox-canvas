import type { Vec2 } from '../model/types'

/** Where the world sits on screen: the stage's pixel offset and its scale in pixels per cm. */
export interface Viewport {
  x: number
  y: number
  scale: number
}

export const MIN_SCALE = 0.02
export const MAX_SCALE = 4
export const INITIAL_SCALE = 0.5

export function screenToWorld(v: Viewport, p: Vec2): Vec2 {
  return [(p[0] - v.x) / v.scale, (p[1] - v.y) / v.scale]
}

export function worldToScreen(v: Viewport, p: Vec2): Vec2 {
  return [p[0] * v.scale + v.x, p[1] * v.scale + v.y]
}

/** Zooms by factor while keeping the world point under screenPoint where it is. */
export function zoomAt(v: Viewport, screenPoint: Vec2, factor: number): Viewport {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale * factor))
  const [wx, wy] = screenToWorld(v, screenPoint)
  return { scale, x: screenPoint[0] - wx * scale, y: screenPoint[1] - wy * scale }
}
