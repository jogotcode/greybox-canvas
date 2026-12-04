/** Reads a number typed by the user. Returns null for anything that is not a finite number. */
export function parseNumber(text: string, min?: number): number | null {
  const trimmed = text.trim()
  if (trimmed === '') return null
  const value = Number(trimmed)
  if (!Number.isFinite(value)) return null
  return min !== undefined ? Math.max(min, value) : value
}
