import { normalizeClockwise, polygonProblem, recenter, rotatePoint } from './geometry'
import { DEFAULT_COLOR } from './types'
import type { LayoutDocument, Shape, Vec2 } from './types'

export const FILE_FORMAT = 'greybox-layout'
export const FILE_VERSION = 1

const DOCUMENT_KEYS = new Set(['format', 'version', 'units', 'gridSize', 'shapes'])
const SHAPE_KEYS = new Set([
  'id',
  'name',
  'role',
  'position',
  'rotation',
  'footprint',
  'height',
  'elevation',
  'color',
])

export type ParseResult = { ok: true; doc: LayoutDocument } | { ok: false; error: string }

/** Writes the layout as pretty JSON. All lengths are plain centimeters, all angles plain degrees. */
export function serializeLayout(doc: LayoutDocument): string {
  const out = {
    format: FILE_FORMAT,
    version: FILE_VERSION,
    units: 'cm',
    gridSize: doc.gridSize,
    shapes: doc.shapes.map((shape) => ({
      id: shape.id,
      ...(shape.name !== undefined ? { name: shape.name } : {}),
      role: shape.role,
      position: shape.position,
      rotation: shape.rotation,
      footprint: normalizeClockwise(shape.footprint),
      height: shape.height,
      elevation: shape.elevation,
      color: shape.color,
      ...shape.extra,
    })),
    ...doc.extra,
  }
  return JSON.stringify(out, null, 2)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isVec2(value: unknown): value is Vec2 {
  return Array.isArray(value) && value.length === 2 && isNumber(value[0]) && isNumber(value[1])
}

function unknownFields(
  raw: Record<string, unknown>,
  known: Set<string>,
): Record<string, unknown> | undefined {
  const extra: Record<string, unknown> = {}
  let found = false
  for (const key of Object.keys(raw)) {
    if (!known.has(key)) {
      extra[key] = raw[key]
      found = true
    }
  }
  return found ? extra : undefined
}

/** Returns the parsed shape, or a string saying what is wrong with it. */
function parseShape(raw: unknown, where: string): Shape | string {
  if (!isRecord(raw)) return `${where} must be an object`
  if (typeof raw.id !== 'string' || raw.id === '') return `${where}.id must be a non-empty string`
  if (!isVec2(raw.position)) return `${where}.position must be [x, y] in cm`
  if (!isNumber(raw.rotation)) return `${where}.rotation must be a number of degrees`
  if (!isNumber(raw.height)) return `${where}.height must be a number of cm`
  if (!isNumber(raw.elevation)) return `${where}.elevation must be a number of cm`
  if (!Array.isArray(raw.footprint) || raw.footprint.length < 3) {
    return `${where}.footprint must have at least 3 points`
  }
  if (!raw.footprint.every(isVec2)) return `${where}.footprint points must each be [x, y] in cm`
  if (raw.name !== undefined && typeof raw.name !== 'string') {
    return `${where}.name must be text`
  }
  if (raw.role !== undefined && typeof raw.role !== 'string') {
    return `${where}.role must be text`
  }
  if (raw.color !== undefined && typeof raw.color !== 'string') {
    return `${where}.color must be text`
  }

  const problem = polygonProblem(raw.footprint as Vec2[])
  if (problem === 'crossing') return `${where}.footprint crosses itself`
  if (problem === 'noArea') return `${where}.footprint has no area`

  // The editor relies on footprints being centred on their own origin. A file written by hand or
  // by another tool may not be, so centre it here and move the origin to match; the shape stays
  // exactly where it was in the world.
  const { footprint, center } = recenter(raw.footprint as Vec2[])
  const offset = rotatePoint(center, raw.rotation)

  const shape: Shape = {
    id: raw.id,
    role: raw.role ?? 'block',
    position: [raw.position[0] + offset[0] + 0, raw.position[1] + offset[1] + 0],
    rotation: raw.rotation,
    footprint,
    height: raw.height,
    elevation: raw.elevation,
    color: raw.color ?? DEFAULT_COLOR,
  }
  if (raw.name !== undefined) shape.name = raw.name
  const extra = unknownFields(raw, SHAPE_KEYS)
  if (extra) shape.extra = extra
  return shape
}

/** Reads a layout file. Never throws: a bad file comes back as { ok: false, error }. */
export function parseLayout(text: string): ParseResult {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'the file is not valid JSON' }
  }
  if (!isRecord(raw)) return { ok: false, error: 'the file is not a layout object' }
  if (raw.format !== FILE_FORMAT) {
    return { ok: false, error: `format must be "${FILE_FORMAT}"` }
  }
  if (!isNumber(raw.version) || raw.version < 1) {
    return { ok: false, error: 'version must be a number, 1 or higher' }
  }
  if (raw.units !== undefined && raw.units !== 'cm') {
    return { ok: false, error: 'units must be "cm"; this editor only reads centimeters' }
  }
  if (!isNumber(raw.gridSize) || raw.gridSize <= 0) {
    return { ok: false, error: 'gridSize must be a positive number of cm' }
  }
  if (!Array.isArray(raw.shapes)) return { ok: false, error: 'shapes must be a list' }

  const shapes: Shape[] = []
  const seen = new Set<string>()
  for (let i = 0; i < raw.shapes.length; i++) {
    const parsed = parseShape(raw.shapes[i], `shapes[${i}]`)
    if (typeof parsed === 'string') return { ok: false, error: parsed }
    if (seen.has(parsed.id)) {
      return { ok: false, error: `shapes[${i}].id "${parsed.id}" is used more than once` }
    }
    seen.add(parsed.id)
    shapes.push(parsed)
  }

  const doc: LayoutDocument = { gridSize: raw.gridSize, shapes }
  const extra = unknownFields(raw, DOCUMENT_KEYS) ?? {}
  // A file from a newer editor keeps its version number when it is saved again.
  if (raw.version > FILE_VERSION) extra.version = raw.version
  if (Object.keys(extra).length > 0) doc.extra = extra
  return { ok: true, doc }
}
