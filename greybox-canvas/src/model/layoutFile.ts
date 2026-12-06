import { normalizeClockwise, polygonProblem, recenter, rotatePoint } from './geometry'
import { GROUND_ID, gridIdOf, gridNameProblem, topOf, wouldLoop } from './grids'
import { labelNameProblem, labelProblem, shapeProblem, syncShapes } from './labels'
import { DEFAULT_COLOR, DEFAULT_WALL_THICKNESS, docGrids, docLabels, docZones } from './types'
import type { GridDef, LabelDef, LayoutDocument, Shape, Vec2, ZoneDef } from './types'
import { WORLD_ID, zoneNameProblem } from './zones'

export const FILE_FORMAT = 'greybox-layout'
export const FILE_VERSION = 5

const DOCUMENT_KEYS = new Set([
  'format',
  'version',
  'units',
  'gridSize',
  'grids',
  'activeGrid',
  'zones',
  'activeZone',
  'hiddenZones',
  'labels',
  'shapes',
])
const GRID_KEYS = new Set(['id', 'name', 'height', 'on'])
const ZONE_KEYS = new Set(['id', 'name'])
const LABEL_KEYS = new Set(['id', 'name', 'footprint', 'width', 'depth', 'height'])
const SHAPE_KEYS = new Set([
  'id',
  'name',
  'role',
  'room',
  'label',
  'grid',
  'zone',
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
  const labels = docLabels(doc).map((label) => ({
    id: label.id,
    name: label.name,
    // A shape label's width and depth are those of its outline, so they are not written.
    ...(label.footprint !== undefined
      ? { footprint: normalizeClockwise(label.footprint) }
      : {
          ...(label.width !== undefined ? { width: label.width } : {}),
          ...(label.depth !== undefined ? { depth: label.depth } : {}),
        }),
    ...(label.height !== undefined ? { height: label.height } : {}),
    ...label.extra,
  }))
  const grids = docGrids(doc).map((grid) => ({
    id: grid.id,
    name: grid.name,
    height: grid.height,
    ...(grid.on !== undefined ? { on: grid.on } : {}),
    ...grid.extra,
  }))
  const zones = docZones(doc).map((zone) => ({ id: zone.id, name: zone.name, ...zone.extra }))
  const hidden = doc.hiddenZones ?? []
  const out = {
    format: FILE_FORMAT,
    version: FILE_VERSION,
    units: 'cm',
    gridSize: doc.gridSize,
    // Ground is built in, so it is never written: not as a grid, not as the active grid, and
    // not on the shapes that are on it.
    ...(grids.length > 0 ? { grids } : {}),
    ...(doc.activeGrid !== undefined ? { activeGrid: doc.activeGrid } : {}),
    // World is built in too: never written as a zone, as the active zone, or on its shapes.
    ...(zones.length > 0 ? { zones } : {}),
    ...(doc.activeZone !== undefined ? { activeZone: doc.activeZone } : {}),
    ...(hidden.length > 0 ? { hiddenZones: hidden } : {}),
    ...(labels.length > 0 ? { labels } : {}),
    shapes: doc.shapes.map((shape) => ({
      id: shape.id,
      ...(shape.name !== undefined ? { name: shape.name } : {}),
      role: shape.role,
      ...(shape.role === 'room' && shape.room ? { room: shape.room } : {}),
      ...(shape.label !== undefined ? { label: shape.label } : {}),
      ...(shape.grid !== undefined ? { grid: shape.grid } : {}),
      ...(shape.zone !== undefined ? { zone: shape.zone } : {}),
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

/** Returns the parsed grid, or a string saying what is wrong with it. */
function parseGrid(raw: unknown, where: string, earlier: GridDef[]): GridDef | string {
  if (!isRecord(raw)) return `${where} must be an object`
  if (typeof raw.id !== 'string' || raw.id === '') return `${where}.id must be a non-empty string`
  if (raw.id === GROUND_ID) return `${where}.id "${GROUND_ID}" is kept for the built-in grid`
  if (earlier.some((g) => g.id === raw.id)) return `${where}.id "${raw.id}" is used more than once`
  if (typeof raw.name !== 'string') return `${where}.name must be text`
  const nameProblem = gridNameProblem(raw.name, earlier)
  if (nameProblem) return `${where}.name: ${nameProblem}`
  if (!isNumber(raw.height)) return `${where}.height must be a number of cm`
  // A height is read as written. The rules for a typed height (to a tenth, not 0, not shared,
  // within a million centimeters of the ground) are not checked here: a grid on top of a shape
  // breaks every one of them honestly, and a layout the editor can make must always load.
  if (raw.on !== undefined && (typeof raw.on !== 'string' || raw.on === '')) {
    return `${where}.on must be the id of a shape`
  }
  const grid: GridDef = { id: raw.id, name: raw.name.trim(), height: raw.height }
  if (raw.on !== undefined) grid.on = raw.on
  const extra = unknownFields(raw, GRID_KEYS)
  if (extra) grid.extra = extra
  return grid
}

/** Returns the parsed zone, or a string saying what is wrong with it. */
function parseZone(raw: unknown, where: string, earlier: ZoneDef[]): ZoneDef | string {
  if (!isRecord(raw)) return `${where} must be an object`
  if (typeof raw.id !== 'string' || raw.id === '') return `${where}.id must be a non-empty string`
  if (raw.id === WORLD_ID) return `${where}.id "${WORLD_ID}" is kept for the built-in zone`
  if (earlier.some((z) => z.id === raw.id)) return `${where}.id "${raw.id}" is used more than once`
  if (typeof raw.name !== 'string') return `${where}.name must be text`
  const nameProblem = zoneNameProblem(raw.name, earlier)
  if (nameProblem) return `${where}.name: ${nameProblem}`
  const zone: ZoneDef = { id: raw.id, name: raw.name.trim() }
  const extra = unknownFields(raw, ZONE_KEYS)
  if (extra) zone.extra = extra
  return zone
}

/** Returns the parsed label, or a string saying what is wrong with it. */
function parseLabel(raw: unknown, where: string): LabelDef | string {
  if (!isRecord(raw)) return `${where} must be an object`
  if (typeof raw.id !== 'string' || raw.id === '') return `${where}.id must be a non-empty string`
  if (typeof raw.name !== 'string') return `${where}.name must be text`
  const label: LabelDef = { id: raw.id, name: raw.name.trim() }

  for (const key of ['width', 'depth', 'height'] as const) {
    if (raw[key] === undefined) continue
    if (!isNumber(raw[key])) return `${where}.${key} must be a number of cm`
  }
  if (raw.height !== undefined) label.height = raw.height as number

  if (raw.footprint !== undefined) {
    if (!Array.isArray(raw.footprint) || raw.footprint.length < 3) {
      return `${where}.footprint must have at least 3 points`
    }
    if (!raw.footprint.every(isVec2)) return `${where}.footprint points must each be [x, y] in cm`
    const problem = polygonProblem(raw.footprint as Vec2[])
    if (problem === 'crossing') return `${where}.footprint crosses itself`
    if (problem === 'noArea') return `${where}.footprint has no area`
    label.footprint = recenter(raw.footprint as Vec2[]).footprint
  } else {
    if (raw.width !== undefined) label.width = raw.width as number
    if (raw.depth !== undefined) label.depth = raw.depth as number
  }

  const problem = labelProblem(label)
  if (problem) return `${where}: ${problem}`
  const extra = unknownFields(raw, LABEL_KEYS)
  if (extra) label.extra = extra
  return label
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

  if (raw.label !== undefined && typeof raw.label !== 'string') {
    return `${where}.label must be the id of a label`
  }
  if (raw.grid !== undefined && typeof raw.grid !== 'string') {
    return `${where}.grid must be the id of a grid`
  }
  if (raw.zone !== undefined && typeof raw.zone !== 'string') {
    return `${where}.zone must be the id of a zone`
  }
  const isRoom = raw.role === 'room'
  let wallThickness = DEFAULT_WALL_THICKNESS
  if (isRoom && raw.room !== undefined) {
    const thickness = isRecord(raw.room) ? raw.room.wallThickness : undefined
    if (!isNumber(thickness) || thickness <= 0) {
      return `${where}.room.wallThickness must be a positive number of cm`
    }
    wallThickness = thickness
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
  // A room object on anything but a room means nothing and is dropped.
  if (isRoom) shape.room = { wallThickness }
  if (raw.label !== undefined) shape.label = raw.label
  // A shape on Ground names no grid; one that spells it out means the same.
  if (raw.grid !== undefined && raw.grid !== GROUND_ID) shape.grid = raw.grid
  if (raw.zone !== undefined && raw.zone !== WORLD_ID) shape.zone = raw.zone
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
  if (raw.grids !== undefined && !Array.isArray(raw.grids)) {
    return { ok: false, error: 'grids must be a list' }
  }
  const grids: GridDef[] = []
  const rawGrids = (raw.grids as unknown[] | undefined) ?? []
  for (let i = 0; i < rawGrids.length; i++) {
    const parsed = parseGrid(rawGrids[i], `grids[${i}]`, grids)
    if (typeof parsed === 'string') return { ok: false, error: parsed }
    grids.push(parsed)
  }

  if (raw.labels !== undefined && !Array.isArray(raw.labels)) {
    return { ok: false, error: 'labels must be a list' }
  }

  const labels: LabelDef[] = []
  const rawLabels = (raw.labels as unknown[] | undefined) ?? []
  for (let i = 0; i < rawLabels.length; i++) {
    const where = `labels[${i}]`
    const parsed = parseLabel(rawLabels[i], where)
    if (typeof parsed === 'string') return { ok: false, error: parsed }
    if (labels.some((l) => l.id === parsed.id)) {
      return { ok: false, error: `${where}.id "${parsed.id}" is used more than once` }
    }
    const nameProblem = labelNameProblem(parsed.name, labels)
    if (nameProblem) return { ok: false, error: `${where}.name: ${nameProblem}` }
    labels.push(parsed)
  }

  if (raw.zones !== undefined && !Array.isArray(raw.zones)) {
    return { ok: false, error: 'zones must be a list' }
  }
  const zones: ZoneDef[] = []
  const rawZones = (raw.zones as unknown[] | undefined) ?? []
  for (let i = 0; i < rawZones.length; i++) {
    const parsed = parseZone(rawZones[i], `zones[${i}]`, zones)
    if (typeof parsed === 'string') return { ok: false, error: parsed }
    zones.push(parsed)
  }
  if (raw.activeZone !== undefined && raw.activeZone !== WORLD_ID) {
    if (typeof raw.activeZone !== 'string' || !zones.some((z) => z.id === raw.activeZone)) {
      return { ok: false, error: `activeZone "${String(raw.activeZone)}" is not a zone in this file` }
    }
  }
  if (raw.hiddenZones !== undefined && !Array.isArray(raw.hiddenZones)) {
    return { ok: false, error: 'hiddenZones must be a list of zone ids' }
  }

  const shapes: Shape[] = []
  const seen = new Set<string>()
  for (let i = 0; i < raw.shapes.length; i++) {
    const parsed = parseShape(raw.shapes[i], `shapes[${i}]`)
    if (typeof parsed === 'string') return { ok: false, error: parsed }
    if (seen.has(parsed.id)) {
      return { ok: false, error: `shapes[${i}].id "${parsed.id}" is used more than once` }
    }
    if (parsed.label !== undefined && !labels.some((l) => l.id === parsed.label)) {
      return {
        ok: false,
        error: `shapes[${i}].label "${parsed.label}" is not a label in this file`,
      }
    }
    if (parsed.zone !== undefined && !zones.some((z) => z.id === parsed.zone)) {
      return {
        ok: false,
        error: `shapes[${i}].zone "${parsed.zone}" is not a zone in this file`,
      }
    }
    if (parsed.grid !== undefined && !grids.some((g) => g.id === parsed.grid)) {
      return {
        ok: false,
        error: `shapes[${i}].grid "${parsed.grid}" is not a grid in this file`,
      }
    }
    seen.add(parsed.id)
    shapes.push(parsed)
  }

  // A file edited by hand may hold a shape that disagrees with its label. The label wins, so the
  // editor never starts from a layout that breaks its own rule.
  const synced = syncShapes({ gridSize: raw.gridSize, shapes, labels })
  for (let i = 0; i < synced.shapes.length; i++) {
    const problem = shapeProblem(synced.shapes[i], labels)
    if (problem) return { ok: false, error: `shapes[${i}]: ${problem}` }
  }

  // Relative grids: each must be built on a shape of this file, one grid to a shape, and no
  // shape may stand on its own top.
  const draft: LayoutDocument = { gridSize: raw.gridSize, shapes: synced.shapes, grids }
  for (let i = 0; i < grids.length; i++) {
    const on = grids[i].on
    if (on === undefined) continue
    const support = synced.shapes.find((sh) => sh.id === on)
    if (!support) return { ok: false, error: `grids[${i}].on "${on}" is not a shape in this file` }
    if (grids.findIndex((g) => g.on === on) !== i) {
      return { ok: false, error: `grids[${i}].on "${on}" already has a grid on top of it` }
    }
    if (wouldLoop(draft, on, gridIdOf(support))) {
      return { ok: false, error: `grids[${i}]: a shape cannot stand on its own top` }
    }
  }
  // A relative grid's height is the top of its shape, whatever the file says. Shapes are not
  // moved to match: their elevations are taken as true.
  const settledGrids = grids.map((grid) => {
    const support =
      grid.on === undefined ? undefined : synced.shapes.find((sh) => sh.id === grid.on)
    return support ? { ...grid, height: topOf(support) } : grid
  })

  const doc: LayoutDocument = { gridSize: raw.gridSize, shapes: synced.shapes }
  if (labels.length > 0) doc.labels = labels
  if (settledGrids.length > 0) doc.grids = settledGrids
  // An active grid the file does not have falls back to Ground, which is never written down.
  if (typeof raw.activeGrid === 'string' && grids.some((g) => g.id === raw.activeGrid)) {
    doc.activeGrid = raw.activeGrid
  }
  if (zones.length > 0) doc.zones = zones
  if (typeof raw.activeZone === 'string' && raw.activeZone !== WORLD_ID) doc.activeZone = raw.activeZone
  // Hidden zones the file does not have are dropped, and the active zone is never hidden.
  const known = new Set([WORLD_ID, ...zones.map((z) => z.id)])
  const active = doc.activeZone ?? WORLD_ID
  const hidden = ((raw.hiddenZones as unknown[] | undefined) ?? []).filter(
    (id): id is string => typeof id === 'string' && known.has(id) && id !== active,
  )
  if (hidden.length > 0) doc.hiddenZones = [...new Set(hidden)]
  const extra = unknownFields(raw, DOCUMENT_KEYS) ?? {}
  // A file from a newer editor keeps its version number when it is saved again.
  if (raw.version > FILE_VERSION) extra.version = raw.version
  if (Object.keys(extra).length > 0) doc.extra = extra
  return { ok: true, doc }
}
