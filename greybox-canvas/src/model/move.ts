import { formatCm } from './format'
import { roundFree, snapPoint, snapValue } from './snap'
import type { Vec2 } from './types'

/**
 * How far a drag really moves things, given how far the pointer went. This is the one place
 * that decides it, used by the 2D canvas and the 3D view alike, so a move made in one can only
 * land where a move made in the other could.
 *
 * Snapped: the grabbed shape's bounding-box corner, which started at startMin, lands on the
 * lines of the cell size. Free (Alt held): the movement lands on a tenth of a centimeter.
 */
export function moveDelta(startMin: Vec2, raw: Vec2, gridSize: number, free: boolean): Vec2 {
  if (free) return [roundFree(raw[0]), roundFree(raw[1])]
  const snappedMin = snapPoint([startMin[0] + raw[0], startMin[1] + raw[1]], gridSize)
  // Adding 0 turns a negative zero into a plain zero.
  return [snappedMin[0] - startMin[0] + 0, snappedMin[1] - startMin[1] + 0]
}

/** Where a shape that started at "from" is after a move. A free move lands on a tenth. */
export function movedPosition(from: Vec2, delta: Vec2, free: boolean): Vec2 {
  return free
    ? [roundFree(from[0] + delta[0]), roundFree(from[1] + delta[1])]
    : [from[0] + delta[0], from[1] + delta[1]]
}

const tidy = (value: number) => Math.round(value * 1000) / 1000 + 0

/**
 * How far a lift really raises things, given how far up the pointer went. The lowest bottom in
 * the selection is what counts. Snapped: it lands a whole number of cells above its grid.
 * Free (Alt held): it lands on a tenth of a centimeter. Everything selected moves by the result.
 */
export function liftDelta(input: {
  lowestBottom: number
  gridHeight: number
  raw: number
  gridSize: number
  free: boolean
}): number {
  const { lowestBottom, gridHeight, raw, gridSize, free } = input
  const wanted = lowestBottom + raw
  const landed = free
    ? roundFree(wanted)
    : gridHeight + snapValue(wanted - gridHeight, gridSize)
  return tidy(landed - lowestBottom)
}

/** What the lift's readout says: how far the lowest bottom is above or below its grid. */
export function liftReadout(lowestBottom: number, gridHeight: number, gridName: string): string {
  const above = tidy(lowestBottom - gridHeight)
  if (above === 0) return `level with ${gridName}`
  return `${formatCm(Math.abs(above))} cm ${above > 0 ? 'above' : 'below'} ${gridName}`
}
