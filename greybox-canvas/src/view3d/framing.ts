import type { Box3 } from '../model/solids'
import { toThree } from './geometry'

/** Where the camera stands and what it looks at, in three.js coordinates. */
export interface Framing {
  target: [number, number, number]
  position: [number, number, number]
}

/** The direction the camera looks from: above, in front and to one side. Unit length. */
const FROM: [number, number, number] = (() => {
  const raw: [number, number, number] = [0.55, 0.62, 0.72]
  const length = Math.hypot(...raw)
  return [raw[0] / length, raw[1] / length, raw[2] / length]
})()
/** How much further back than a tight fit the camera stands. */
const MARGIN = 1.15
/** The smallest radius framed, in cm, so a single small shape or an empty level is not cramped. */
const MIN_RADIUS = 400

/**
 * A camera placing that takes in a whole level: it looks at the middle of the level's box from
 * far enough back that the box fits whichever way the view is narrower. An empty level is
 * framed around the origin.
 */
export function frameFor(bounds: Box3 | null, fovDegrees: number, aspect: number): Framing {
  const target: [number, number, number] = bounds
    ? toThree(
        (bounds.min[0] + bounds.max[0]) / 2,
        (bounds.min[1] + bounds.max[1]) / 2,
        (bounds.min[2] + bounds.max[2]) / 2,
      )
    : [0, 0, 0]
  const radius = bounds
    ? Math.max(
        MIN_RADIUS,
        Math.hypot(
          bounds.max[0] - bounds.min[0],
          bounds.max[1] - bounds.min[1],
          bounds.max[2] - bounds.min[2],
        ) / 2,
      )
    : MIN_RADIUS
  // The field of view given is top to bottom; side to side it is narrower in a tall window.
  const vertical = (fovDegrees * Math.PI) / 360
  const horizontal = Math.atan(Math.tan(vertical) * aspect)
  const distance = (radius / Math.sin(Math.min(vertical, horizontal))) * MARGIN
  return {
    target,
    position: [
      target[0] + FROM[0] * distance,
      target[1] + FROM[1] * distance,
      target[2] + FROM[2] * distance,
    ],
  }
}

/** The lowest the camera's point of interest may go: the ground, or the lowest thing below it. */
export function floorHeight(bounds: Box3 | null): number {
  return bounds ? Math.min(0, bounds.min[2]) : 0
}
