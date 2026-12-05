import type { Preset } from './presets'
import { maybeSnapPoint } from './snap'
import { DEFAULT_SIZE } from './types'
import type { Vec2 } from './types'

/** Where a new shape goes and what its local footprint is. */
export interface Placement {
  position: Vec2
  footprint: Vec2[]
}

/** True when a press and release are close enough to count as a click rather than a drag. */
export function isClickDrag(start: Vec2, end: Vec2, gridSize: number): boolean {
  return Math.abs(end[0] - start[0]) < gridSize && Math.abs(end[1] - start[1]) < gridSize
}

/**
 * Fits a preset to the box dragged from start to end. Each side is at least minSize and grows
 * in the direction of the drag. Presets with a locked aspect use the longer side for both.
 */
export function placementFromDrag(start: Vec2, end: Vec2, preset: Preset, minSize: number): Placement {
  const dx = end[0] - start[0]
  const dy = end[1] - start[1]
  let width = Math.max(Math.abs(dx), minSize)
  let height = Math.max(Math.abs(dy), minSize)
  if (preset.lockAspect) {
    width = height = Math.max(width, height)
  }
  const signX = dx < 0 ? -1 : 1
  const signY = dy < 0 ? -1 : 1
  return {
    position: [start[0] + (signX * width) / 2, start[1] + (signY * height) / 2],
    footprint: preset.generate(width, height),
  }
}

/** Places a preset at the default size with its top-left on the grid cell corner under the pointer. */
export function placementFromClick(point: Vec2, preset: Preset, gridSize: number): Placement {
  const left = Math.floor(point[0] / gridSize) * gridSize
  const top = Math.floor(point[1] / gridSize) * gridSize
  return {
    position: [left + DEFAULT_SIZE / 2, top + DEFAULT_SIZE / 2],
    footprint: preset.generate(DEFAULT_SIZE, DEFAULT_SIZE),
  }
}

/**
 * What a press at one point of the layout, released at another, places. This is the whole of
 * the Shape tool's arithmetic, shared by the 2D canvas and the 3D view so that the same press
 * and release give the same shape in both.
 *
 * Ends within one cell of each other place the preset at the default size, and `drawn` is
 * false. Otherwise the preset is fitted between the two ends, each snapped to the cell size
 * unless it is free (Alt held when that end was set).
 */
export function placementBetween(
  rawStart: Vec2,
  rawEnd: Vec2,
  preset: Preset,
  gridSize: number,
  free: { start: boolean; end: boolean },
): { placement: Placement; drawn: boolean } {
  if (isClickDrag(rawStart, rawEnd, gridSize)) {
    return { placement: placementFromClick(rawStart, preset, gridSize), drawn: false }
  }
  const start = maybeSnapPoint(rawStart, gridSize, !free.start)
  const end = maybeSnapPoint(rawEnd, gridSize, !free.end)
  return { placement: placementFromDrag(start, end, preset, free.end ? 1 : gridSize), drawn: true }
}

/** A placement's outline as points of the layout. */
export function placementOutline(placement: Placement): Vec2[] {
  const [x, y] = placement.position
  return placement.footprint.map(([px, py]): Vec2 => [px + x, py + y])
}
