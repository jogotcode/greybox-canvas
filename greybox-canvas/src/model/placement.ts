import type { Preset } from './presets'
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
