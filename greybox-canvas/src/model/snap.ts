import type { Vec2 } from './types'

/** Grid cell sizes in cm, matching Unreal's standard snap steps. */
export const GRID_SIZES = [10, 25, 50, 100] as const
export const DEFAULT_GRID = 100
/** Rotation snap step in degrees. */
export const ROTATION_STEP = 15

export function snapValue(v: number, step: number): number {
  // Adding 0 turns a negative zero into a plain zero.
  return Math.round(v / step) * step + 0
}

export function snapPoint(p: Vec2, step: number): Vec2 {
  return [snapValue(p[0], step), snapValue(p[1], step)]
}

/** Snaps to ROTATION_STEP and normalises into [0, 360). */
export function snapAngle(deg: number): number {
  const snapped = snapValue(deg, ROTATION_STEP)
  return ((snapped % 360) + 360) % 360
}

/**
 * Rounds a freely placed value to a tenth of a centimeter (or degree). Readouts show one decimal,
 * so this keeps what is stored identical to what is shown.
 */
export function roundFree(v: number): number {
  return Math.round(v * 10) / 10 + 0
}

/** Snaps to the grid, or with snapping off (Alt held) to a tenth of a centimeter. */
export function maybeSnapPoint(p: Vec2, step: number, snapping: boolean): Vec2 {
  return snapping ? snapPoint(p, step) : [roundFree(p[0]), roundFree(p[1])]
}
