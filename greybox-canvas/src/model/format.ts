import { bounds } from './geometry'
import type { Vec2 } from './types'

/** Formats a length or angle: whole numbers as they are, anything else to one decimal place. */
export function formatCm(value: number): string {
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

/** A footprint's own width and depth, measured along its own axes, as "width x depth" in cm. */
export function dimensionText(footprint: Vec2[]): string {
  const b = bounds(footprint)
  return `${formatCm(b.width)} x ${formatCm(b.height)}`
}
