import { formatCm } from './format'
import { docGrids } from './types'
import type { GridDef, LayoutDocument, Shape } from './types'
import { isHidden, visibleShapes, zoneIdOf } from './zones'

export const GROUND_ID = 'ground'
/** The built-in grid at height 0. It is never stored in a layout. */
export const GROUND: GridDef = { id: GROUND_ID, name: 'Ground', height: 0 }

/** How far above the highest grid a new grid is offered, in cm: one storey. */
const STOREY = 300
/** The furthest from the ground a typed grid height may be, in cm. */
const HEIGHT_LIMIT = 1_000_000

/** Grid heights are kept to a tenth of a centimeter. */
export function roundHeight(value: number): number {
  return Math.round(value * 10) / 10 + 0
}

const tidy = (value: number) => Math.round(value * 1000) / 1000 + 0

/**
 * Ground and every grid of the layout, highest first. Grids at the same height keep their order
 * in the layout; phase one never allows that, but the order is stable so a later phase can.
 */
export function allGrids(doc: LayoutDocument): GridDef[] {
  return [...docGrids(doc), GROUND].sort((a, b) => b.height - a.height)
}

export function gridById(doc: LayoutDocument, id: string): GridDef | undefined {
  return id === GROUND_ID ? GROUND : docGrids(doc).find((g) => g.id === id)
}

/** The id of the grid a shape is on. A shape that names none is on Ground. */
export function gridIdOf(shape: Pick<Shape, 'grid'>): string {
  return shape.grid ?? GROUND_ID
}

/** The grid being worked on. Ground when the layout names none, or one that no longer exists. */
export function activeGrid(doc: LayoutDocument): GridDef {
  return (doc.activeGrid !== undefined ? gridById(doc, doc.activeGrid) : undefined) ?? GROUND
}

/** A relative grid is built on a shape and follows the top of it. Any other grid is plain. */
export function isRelative(grid: GridDef): boolean {
  return grid.on !== undefined
}

/** The height of a shape's top face above the ground. For a room that is the top of the ceiling. */
export function topOf(shape: Pick<Shape, 'elevation' | 'height'>): number {
  return tidy(shape.elevation + shape.height)
}

/** The relative grid built on a shape, if it has one. A shape has at most one. */
export function gridOn(doc: LayoutDocument, shapeId: string): GridDef | undefined {
  return docGrids(doc).find((g) => g.on === shapeId)
}

/** Ground and the plain grids, highest first. These are the storeys; relative grids branch off them. */
export function plainGrids(doc: LayoutDocument): GridDef[] {
  return allGrids(doc).filter((g) => !isRelative(g))
}

/** For a relative grid, the grid its shape is on. Undefined for a plain grid or a missing shape. */
export function baseGridOf(doc: LayoutDocument, grid: GridDef): GridDef | undefined {
  if (grid.on === undefined) return undefined
  const shape = doc.shapes.find((sh) => sh.id === grid.on)
  return shape ? gridById(doc, gridIdOf(shape)) : undefined
}

/** The next plain grid down from a plain grid, if there is one. */
function plainBelow(doc: LayoutDocument, grid: GridDef): GridDef | undefined {
  const order = plainGrids(doc)
  const at = order.findIndex((g) => g.id === grid.id)
  return at >= 0 ? order[at + 1] : undefined
}

/**
 * Where Page Up (1) or Page Down (-1) leads from the active grid. Plain grids are stepped
 * through by height. From a relative grid, down is the grid its shape is on, and up is the
 * lowest plain grid at or above it.
 */
export function stepTarget(doc: LayoutDocument, direction: 1 | -1): GridDef | undefined {
  const active = activeGrid(doc)
  const order = plainGrids(doc)
  if (!isRelative(active)) {
    const at = order.findIndex((g) => g.id === active.id)
    if (at < 0) return undefined
    return direction > 0 ? order[at - 1] : order[at + 1]
  }
  if (direction < 0) return baseGridOf(doc, active) ?? order.find((g) => g.height <= active.height)
  const above = order.filter((g) => g.height >= active.height)
  return above[above.length - 1]
}

export function shapesOn(doc: LayoutDocument, gridId: string): Shape[] {
  return doc.shapes.filter((shape) => gridIdOf(shape) === gridId)
}

/**
 * The shapes on the active grid, in zones that are not hidden: the only ones that can be seen in
 * full, clicked or edited.
 */
export function activeShapes(doc: LayoutDocument): Shape[] {
  const visible = visibleShapes(doc)
  // A layout with only Ground is the common case; every shape is active and nothing is copied.
  if (docGrids(doc).length === 0 && visible.every((shape) => shape.grid === undefined)) {
    return visible
  }
  const active = activeGrid(doc).id
  return visible.filter((shape) => gridIdOf(shape) === active)
}

/**
 * The shapes shown dimmed for reference. Under a plain grid that is the next plain grid down.
 * Under a relative grid it is the grid of the shape being built on, so that shape and what
 * stands around it are in view.
 */
export function dimmedShapes(doc: LayoutDocument): Shape[] {
  const active = activeGrid(doc)
  const below = isRelative(active) ? baseGridOf(doc, active) : plainBelow(doc, active)
  return below ? visibleShapes(doc).filter((shape) => gridIdOf(shape) === below.id) : []
}

/** Says what is wrong with a grid name, or null. Pass ignoreId when renaming that grid. */
export function gridNameProblem(name: string, grids: GridDef[], ignoreId?: string): string | null {
  const trimmed = name.trim()
  if (trimmed === '') return 'A grid needs a name.'
  const lower = trimmed.toLowerCase()
  if (lower === GROUND.name.toLowerCase()) return 'Ground is built in. Pick another name.'
  const taken = grids.some((g) => g.id !== ignoreId && g.name.trim().toLowerCase() === lower)
  return taken ? `There is already a grid called ${trimmed}.` : null
}

/**
 * Says a typed height is too far from the ground to be sensible, or null. It applies only to a
 * height the user types for a plain grid. A grid on top of a shape sits wherever that shape's
 * top is, and a file is never refused over how high a grid is.
 */
export function heightRangeProblem(height: number): string | null {
  return Math.abs(height) > HEIGHT_LIMIT
    ? 'A grid height must be between -1,000,000 and 1,000,000 cm.'
    : null
}

/**
 * Says what is wrong with a height typed for a plain grid, or null. Pass ignoreId when moving
 * that grid. Only plain grids are compared: a relative grid may sit at any height.
 */
export function gridHeightProblem(
  height: number,
  grids: GridDef[],
  ignoreId?: string,
): string | null {
  if (!Number.isFinite(height)) return 'A grid height must be a number of cm.'
  const range = heightRangeProblem(height)
  if (range) return range
  const rounded = roundHeight(height)
  if (rounded === 0) return 'Ground is already at 0. Pick another height.'
  const other = grids.find(
    (g) => g.id !== ignoreId && !isRelative(g) && roundHeight(g.height) === rounded,
  )
  return other
    ? `${other.name} is already at ${formatCm(rounded)} cm. Pick another height.`
    : null
}

/** "Level N" for the lowest N no grid is already called. */
export function nextLevelName(grids: GridDef[]): string {
  const taken = new Set(grids.map((g) => g.name.trim().toLowerCase()))
  let n = 1
  while (taken.has(`level ${n}`)) n++
  return `Level ${n}`
}

/**
 * The height offered for a new grid: one storey above the highest plain grid, Ground included.
 * Grids on top of shapes are side branches, not storeys, so they do not count.
 */
export function defaultNewHeight(grids: GridDef[]): number {
  const storeys = grids.filter((g) => !isRelative(g)).map((g) => g.height)
  return roundHeight(Math.max(0, ...storeys) + STOREY)
}

/**
 * True when a layout holds a height or elevation that is not a finite number. Such a number
 * cannot be written to a file, so the layout could not be saved and read back. Nothing typed is
 * infinite, but two enormous numbers added together, a shape's elevation and its height, can be.
 */
export function hasUnsavableNumber(doc: LayoutDocument): boolean {
  return (
    doc.shapes.some((sh) => !Number.isFinite(sh.elevation) || !Number.isFinite(sh.height)) ||
    docGrids(doc).some((g) => !Number.isFinite(g.height))
  )
}

/** The layout with another grid made active. The key is left out for Ground. */
export function withActiveGrid(doc: LayoutDocument, id: string): LayoutDocument {
  const { activeGrid: _old, ...rest } = doc
  return id === GROUND_ID ? rest : { ...rest, activeGrid: id }
}

/**
 * Which grid should be active in a layout, given the one that was. If that grid is still there
 * it stays. If it was a relative grid and its shape is still there, the grid that shape is on
 * takes over. Otherwise the next plain grid below where it was does, or Ground. A relative grid
 * is never picked this way: it would be the top of some unrelated shape.
 */
export function resolveActive(doc: LayoutDocument, wanted: GridDef): string {
  if (gridById(doc, wanted.id)) return wanted.id
  const base = baseGridOf(doc, wanted)
  if (base) return base.id
  const below = plainGrids(doc).find((g) => g.height < wanted.height)
  return below ? below.id : GROUND_ID
}

/** A name for the relative grid built on a shape: "Top of Crate", numbered if that is taken. */
export function topGridName(shape: Pick<Shape, 'name'>, grids: GridDef[]): string {
  const taken = new Set(grids.map((g) => g.name.trim().toLowerCase()))
  const base = `Top of ${shape.name?.trim() || 'shape'}`
  if (!taken.has(base.toLowerCase())) return base
  let n = 2
  while (taken.has(`${base} ${n}`.toLowerCase())) n++
  return `${base} ${n}`
}

/**
 * Whether putting a shape on a grid would make it stand on its own top: the grid is built on
 * that shape, or on a shape that stands on a grid built on it, and so on down.
 */
export function wouldLoop(doc: LayoutDocument, shapeId: string, gridId: string): boolean {
  let grid = gridById(doc, gridId)
  // Each step goes one grid down, so there cannot be more steps than grids.
  for (let steps = docGrids(doc).length; grid?.on !== undefined && steps > 0; steps--) {
    if (grid.on === shapeId) return true
    const support = doc.shapes.find((sh) => sh.id === grid!.on)
    if (!support) return false
    grid = gridById(doc, gridIdOf(support))
  }
  return false
}

const withGrids = (doc: LayoutDocument, grids: GridDef[]): LayoutDocument => {
  const { grids: _old, ...rest } = doc
  return grids.length > 0 ? { ...rest, grids } : rest
}

/**
 * Moves a grid to a typed height and every shape on it by the same amount, so each shape keeps
 * its height above the grid. Shapes on other grids are returned as they are.
 */
export function withGridHeight(doc: LayoutDocument, id: string, height: number): LayoutDocument {
  return shiftGrid(doc, id, roundHeight(height))
}

/** As withGridHeight, to an exact height that is not rounded to a tenth. */
function shiftGrid(doc: LayoutDocument, id: string, next: number): LayoutDocument {
  const grid = docGrids(doc).find((g) => g.id === id)
  if (!grid) return doc
  const delta = next - grid.height
  return {
    ...withGrids(doc, docGrids(doc).map((g) => (g.id === id ? { ...g, height: next } : g))),
    shapes: doc.shapes.map((shape) =>
      shape.grid === id ? { ...shape, elevation: tidy(shape.elevation + delta) } : shape,
    ),
  }
}

/**
 * Puts shapes on another grid. Each keeps its height above its grid: a shape 50 cm above the
 * old grid ends up 50 cm above the new one.
 */
export function moveShapesToGrid(
  doc: LayoutDocument,
  shapeIds: string[],
  gridId: string,
): LayoutDocument {
  const target = gridById(doc, gridId)
  if (!target) return doc
  const moving = new Set(shapeIds)
  return {
    ...doc,
    shapes: doc.shapes.map((shape) => {
      if (!moving.has(shape.id) || gridIdOf(shape) === target.id) return shape
      const from = gridById(doc, gridIdOf(shape)) ?? GROUND
      const { grid: _grid, ...rest } = shape
      const moved: Shape = { ...rest, elevation: tidy(shape.elevation + target.height - from.height) }
      if (target.id !== GROUND_ID) moved.grid = target.id
      return moved
    }),
  }
}

/**
 * Removes a grid and every shape on it. If it was the active grid, the next grid below takes
 * over. Reports how many shapes went.
 */
export function withoutGrid(
  doc: LayoutDocument,
  id: string,
): { doc: LayoutDocument; removed: number } {
  const grid = docGrids(doc).find((g) => g.id === id)
  if (!grid) return { doc, removed: 0 }
  const kept = doc.shapes.filter((shape) => shape.grid !== id)
  let next: LayoutDocument = {
    ...withGrids(doc, docGrids(doc).filter((g) => g.id !== id)),
    shapes: kept,
  }
  if (doc.activeGrid === id) next = withActiveGrid(next, resolveActive(next, grid))
  return { doc: next, removed: doc.shapes.length - kept.length }
}

/**
 * Makes every relative grid agree with the shape it is built on. A grid whose shape got taller,
 * shorter, higher or lower moves to the new top, and every shape on it moves by the same amount;
 * that can move the top of one of those shapes, so the work repeats up the stack. A grid whose
 * shape is gone stops following: it keeps its height and its shapes and becomes a plain grid.
 *
 * Returns the same layout object when nothing needed doing, and the grids that became plain.
 */
export function settleTopGrids(doc: LayoutDocument): { doc: LayoutDocument; detached: GridDef[] } {
  const relative = docGrids(doc).filter(isRelative)
  if (relative.length === 0) return { doc, detached: [] }

  let current = doc
  const present = new Set(doc.shapes.map((sh) => sh.id))
  const detached = relative.filter((g) => !present.has(g.on!))
  if (detached.length > 0) {
    const gone = new Set(detached.map((g) => g.id))
    current = withGrids(
      current,
      docGrids(current).map((g) => {
        if (!gone.has(g.id)) return g
        const { on: _on, ...plain } = g
        return plain
      }),
    )
  }

  // One pass lifts each grid onto its shape. A stack needs a pass per level, and a loop, which
  // nothing should be able to make, would never settle, so the passes are counted.
  for (let pass = 0; pass <= relative.length; pass++) {
    let moved = false
    for (const grid of docGrids(current)) {
      if (grid.on === undefined) continue
      const support = current.shapes.find((sh) => sh.id === grid.on)
      if (!support) continue
      const top = topOf(support)
      if (top === grid.height) continue
      current = shiftGrid(current, grid.id, top)
      moved = true
    }
    if (!moved) break
  }
  return { doc: current, detached }
}

/** What to call the shape a relative grid is built on. Undefined for a plain grid. */
export function supportName(doc: LayoutDocument, grid: GridDef): string | undefined {
  if (grid.on === undefined) return undefined
  const name = doc.shapes.find((sh) => sh.id === grid.on)?.name?.trim()
  return name || 'a shape'
}

/**
 * The grids some shapes can be moved to, in two groups that are shown apart: the world grids
 * (Ground and the typed ones), then the relative grids, each highest first. A relative grid that
 * would be refused, because one of the shapes would end up standing on its own top, is left out.
 */
export function gridChoices(
  doc: LayoutDocument,
  shapeIds: string[],
): { world: GridDef[]; relative: GridDef[] } {
  return {
    world: plainGrids(doc),
    relative: allGrids(doc).filter(
      (grid) =>
        isRelative(grid) &&
        !supportHidden(doc, grid) &&
        !shapeIds.some((id) => wouldLoop(doc, id, grid.id)),
    ),
  }
}

/** Whether a relative grid stands on a shape in a hidden zone, where nothing may be built. */
export function supportHidden(doc: LayoutDocument, grid: GridDef): boolean {
  if (grid.on === undefined) return false
  const support = doc.shapes.find((shape) => shape.id === grid.on)
  return support !== undefined && isHidden(doc, zoneIdOf(support))
}

/** The shapes on a grid that can be seen: those not in a hidden zone. */
export function visibleShapesOn(doc: LayoutDocument, gridId: string): Shape[] {
  return visibleShapes(doc).filter((shape) => gridIdOf(shape) === gridId)
}
