import { formatCm } from './format'
import { docGrids } from './types'
import type { GridDef, LayoutDocument, Shape } from './types'

export const GROUND_ID = 'ground'
/** The built-in grid at height 0. It is never stored in a layout. */
export const GROUND: GridDef = { id: GROUND_ID, name: 'Ground', height: 0 }

/** How far above the highest grid a new grid is offered, in cm: one storey. */
const STOREY = 300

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

/** The next grid up by height, if there is one. */
export function gridAbove(doc: LayoutDocument, id: string): GridDef | undefined {
  const order = allGrids(doc)
  const at = order.findIndex((g) => g.id === id)
  return at > 0 ? order[at - 1] : undefined
}

/** The next grid down by height, if there is one. */
export function gridBelow(doc: LayoutDocument, id: string): GridDef | undefined {
  const order = allGrids(doc)
  const at = order.findIndex((g) => g.id === id)
  return at >= 0 ? order[at + 1] : undefined
}

export function shapesOn(doc: LayoutDocument, gridId: string): Shape[] {
  return doc.shapes.filter((shape) => gridIdOf(shape) === gridId)
}

/** The shapes on the active grid: the only ones that can be seen in full, clicked or edited. */
export function activeShapes(doc: LayoutDocument): Shape[] {
  // A layout with only Ground is the common case; every shape is active and nothing is copied.
  if (docGrids(doc).length === 0 && doc.shapes.every((shape) => shape.grid === undefined)) {
    return doc.shapes
  }
  return shapesOn(doc, activeGrid(doc).id)
}

/** The shapes on the grid just below the active one, shown dimmed for reference. */
export function dimmedShapes(doc: LayoutDocument): Shape[] {
  const below = gridBelow(doc, activeGrid(doc).id)
  return below ? shapesOn(doc, below.id) : []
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

/** Says what is wrong with a grid height, or null. Pass ignoreId when moving that grid. */
export function gridHeightProblem(
  height: number,
  grids: GridDef[],
  ignoreId?: string,
): string | null {
  if (!Number.isFinite(height)) return 'A grid height must be a number of cm.'
  const rounded = roundHeight(height)
  if (rounded === 0) return 'Ground is already at 0. Pick another height.'
  const other = grids.find((g) => g.id !== ignoreId && roundHeight(g.height) === rounded)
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

/** The height offered for a new grid: one storey above the highest grid, Ground included. */
export function defaultNewHeight(grids: GridDef[]): number {
  return roundHeight(Math.max(0, ...grids.map((g) => g.height)) + STOREY)
}

/** The layout with another grid made active. The key is left out for Ground. */
export function withActiveGrid(doc: LayoutDocument, id: string): LayoutDocument {
  const { activeGrid: _old, ...rest } = doc
  return id === GROUND_ID ? rest : { ...rest, activeGrid: id }
}

/**
 * Which grid should be active in a layout, given the one that was. If that grid is still there
 * it stays. Otherwise the next grid below where it was takes over, or Ground.
 */
export function resolveActive(doc: LayoutDocument, wantedId: string, wantedHeight: number): string {
  if (gridById(doc, wantedId)) return wantedId
  const below = allGrids(doc).find((g) => g.height < wantedHeight)
  return below ? below.id : GROUND_ID
}

const withGrids = (doc: LayoutDocument, grids: GridDef[]): LayoutDocument => {
  const { grids: _old, ...rest } = doc
  return grids.length > 0 ? { ...rest, grids } : rest
}

/**
 * Moves a grid to a new height and every shape on it by the same amount, so each shape keeps
 * its height above the grid. Shapes on other grids are returned as they are.
 */
export function withGridHeight(doc: LayoutDocument, id: string, height: number): LayoutDocument {
  const grid = docGrids(doc).find((g) => g.id === id)
  if (!grid) return doc
  const next = roundHeight(height)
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
  if (doc.activeGrid === id) next = withActiveGrid(next, resolveActive(next, id, grid.height))
  return { doc: next, removed: doc.shapes.length - kept.length }
}
