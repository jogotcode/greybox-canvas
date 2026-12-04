import { formatCm } from '../model/format'

/** Reads a number typed by the user. Returns null for anything that is not a finite number. */
export function parseNumber(text: string, min?: number): number | null {
  const trimmed = text.trim()
  if (trimmed === '') return null
  const value = Number(trimmed)
  if (!Number.isFinite(value)) return null
  return min !== undefined ? Math.max(min, value) : value
}

/**
 * Decides what a number box should commit when it loses focus. Returns null when the text is
 * unchanged from what the box was showing (so a value with hidden decimals is not rewritten just
 * by clicking in and out) or is not a number.
 */
export function fieldCommit(text: string, value: number, min?: number): number | null {
  if (text.trim() === formatCm(value)) return null
  return parseNumber(text, min)
}
