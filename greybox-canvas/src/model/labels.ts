import { dimensionText, formatCm } from './format'
import { bounds, polygonProblem, resizeFootprint, rotatePoint } from './geometry'
import { isRoom, roomProblem } from './room'
import { resizeFromCorner } from './transform'
import { docLabels } from './types'
import type { LabelDef, LayoutDocument, Shape, Vec2 } from './types'

const EPSILON = 1e-6
const MIN_MEASUREMENT = 1
const roundPosition = (v: number) => Math.round(v * 1000) / 1000 + 0
const copyOutline = (points: Vec2[]): Vec2[] => points.map(([x, y]) => [x, y])
const sameOutline = (a: Vec2[], b: Vec2[]) =>
  a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1])

/** A shape label carries an outline; a measurement label carries only numbers. */
export function isShapeLabel(label: LabelDef): boolean {
  return label.footprint !== undefined
}

/** Says what is wrong with a label name, or null. Pass ignoreId when renaming that label. */
export function labelNameProblem(
  name: string,
  labels: LabelDef[],
  ignoreId?: string,
): string | null {
  const trimmed = name.trim()
  if (trimmed === '') return 'A label needs a name.'
  const lower = trimmed.toLowerCase()
  if (lower === 'room') return 'Room is built in. Pick another name.'
  const taken = labels.some((l) => l.id !== ignoreId && l.name.trim().toLowerCase() === lower)
  return taken ? `There is already a label called ${trimmed}.` : null
}

const badMeasurement = (value: number | undefined) =>
  value !== undefined && !(Number.isFinite(value) && value >= MIN_MEASUREMENT)

/** Says what is wrong with what a label holds, or null. Names are checked by labelNameProblem. */
export function labelProblem(label: LabelDef): string | null {
  const tooSmall = 'Label measurements must be at least 1 cm.'
  if (label.footprint !== undefined) {
    if (polygonProblem(label.footprint) !== null) {
      return "A label's outline needs at least 3 points, some area, and no crossing edges."
    }
    if (label.height === undefined || badMeasurement(label.height)) return tooSmall
    return null
  }
  if (label.width === undefined && label.depth === undefined && label.height === undefined) {
    return 'A label needs at least one measurement.'
  }
  if (badMeasurement(label.width) || badMeasurement(label.depth) || badMeasurement(label.height)) {
    return tooSmall
  }
  return null
}

/** What a label stops being changed on a shape that wears it. */
export interface Locks {
  outline: boolean
  width: boolean
  depth: boolean
  height: boolean
}

export function locksFor(label: LabelDef | undefined): Locks {
  if (!label) return { outline: false, width: false, depth: false, height: false }
  if (isShapeLabel(label)) return { outline: true, width: true, depth: true, height: true }
  return {
    outline: false,
    width: label.width !== undefined,
    depth: label.depth !== undefined,
    height: label.height !== undefined,
  }
}

export function labelOf(shape: Pick<Shape, 'label'>, labels: LabelDef[]): LabelDef | undefined {
  return shape.label === undefined ? undefined : labels.find((l) => l.id === shape.label)
}

/**
 * Gives a shape a label: the shape takes everything the label holds and is marked as wearing it.
 * Its own top-left corner stays where it is in the world, the same rule typed sizes follow.
 * Applying a label the shape already matches returns an equal shape.
 */
export function applyLabel(shape: Shape, label: LabelDef): Shape {
  const next: Shape = { ...shape, label: label.id }
  if (label.height !== undefined) next.height = label.height

  if (label.footprint !== undefined) {
    const before = bounds(shape.footprint)
    const after = bounds(label.footprint)
    next.footprint = copyOutline(label.footprint)
    const dx = (after.width - before.width) / 2
    const dy = (after.height - before.height) / 2
    if (dx !== 0 || dy !== 0) {
      const shift = rotatePoint([dx, dy], shape.rotation)
      next.position = [
        roundPosition(shape.position[0] + shift[0]),
        roundPosition(shape.position[1] + shift[1]),
      ]
    }
    return next
  }

  const size = bounds(shape.footprint)
  const width = label.width ?? size.width
  const depth = label.depth ?? size.height
  if (Math.abs(width - size.width) > EPSILON || Math.abs(depth - size.height) > EPSILON) {
    const resized = resizeFromCorner(shape, width, depth)
    next.footprint = resized.footprint
    next.position = resized.position
  }
  return next
}

/**
 * The one rule every shape in a layout must satisfy: it agrees with the label it wears, and if
 * it is a room its walls fit. Returns the message to show when it does not, or null.
 */
export function shapeProblem(shape: Shape, labels: LabelDef[]): string | null {
  const label = labelOf(shape, labels)
  if (label) {
    const change = (field: string) =>
      `${field} comes from label ${label.name}. Remove the label to change it.`
    if (label.footprint !== undefined) {
      if (!sameOutline(shape.footprint, label.footprint)) {
        return `Outline comes from label ${label.name}. Remove the label to edit it.`
      }
    } else {
      const size = bounds(shape.footprint)
      if (label.width !== undefined && Math.abs(size.width - label.width) > EPSILON) {
        return change('Width')
      }
      if (label.depth !== undefined && Math.abs(size.height - label.depth) > EPSILON) {
        return change('Depth')
      }
    }
    if (label.height !== undefined && Math.abs(shape.height - label.height) > EPSILON) {
      return change('Height')
    }
  }
  if (isRoom(shape)) {
    const thickness = shape.room?.wallThickness
    if (thickness === undefined || !Number.isFinite(thickness) || thickness < MIN_MEASUREMENT) {
      return 'Walls must be at least 1 cm thick.'
    }
    const problem = roomProblem(shape.footprint, shape.height, thickness)
    if (problem === 'walls') return 'Walls are too thick for this shape.'
    if (problem === 'height') return 'A room must be taller than twice its wall thickness.'
  }
  return null
}

/** Brings every labelled shape into line with its label. Other shapes are returned as they are. */
export function syncShapes(doc: LayoutDocument): LayoutDocument {
  const labels = docLabels(doc)
  if (labels.length === 0) return doc
  return {
    ...doc,
    shapes: doc.shapes.map((shape) => {
      const label = labelOf(shape, labels)
      return label ? applyLabel(shape, label) : shape
    }),
  }
}

/** Makes a shape label holding a shape's outline and height. */
export function labelFromShape(
  shape: Pick<Shape, 'footprint' | 'height'>,
  name: string,
  id: string,
): LabelDef {
  return { id, name: name.trim(), footprint: copyOutline(shape.footprint), height: shape.height }
}

/** Edits to a label. A null clears that measurement, which only a measurement label allows. */
export interface LabelChanges {
  name?: string
  width?: number | null
  depth?: number | null
  height?: number | null
}

/**
 * Returns the label with the changes made. On a shape label, width and depth scale its outline.
 * The result is not checked here; run labelNameProblem and labelProblem on it.
 */
export function withLabelChanges(label: LabelDef, changes: LabelChanges): LabelDef {
  const next: LabelDef = { ...label }
  if (changes.name !== undefined) next.name = changes.name.trim()

  if (changes.height === null) delete next.height
  else if (changes.height !== undefined) next.height = changes.height

  if (label.footprint !== undefined) {
    const size = bounds(label.footprint)
    const width = typeof changes.width === 'number' ? changes.width : size.width
    const depth = typeof changes.depth === 'number' ? changes.depth : size.height
    if (width !== size.width || depth !== size.height) {
      next.footprint = resizeFootprint(label.footprint, width, depth)
    }
    return next
  }

  if (changes.width === null) delete next.width
  else if (changes.width !== undefined) next.width = changes.width
  if (changes.depth === null) delete next.depth
  else if (changes.depth !== undefined) next.depth = changes.depth
  return next
}

/** The label id that every one of these shapes wears, or null. */
export function commonLabel(shapes: Shape[]): string | null {
  const first = shapes[0]?.label
  if (first === undefined) return null
  return shapes.every((shape) => shape.label === first) ? first : null
}

export function allRooms(shapes: Shape[]): boolean {
  return shapes.length > 0 && shapes.every(isRoom)
}

/** The text shown under a selected shape: its size, then "room" and its label name if it has them. */
export function shapeCaption(shape: Shape, labels: LabelDef[]): string {
  const parts = [dimensionText(shape.footprint)]
  if (isRoom(shape)) parts.push('room')
  const label = labelOf(shape, labels)
  if (label) parts.push(label.name)
  return parts.join(' · ')
}

/**
 * Says why the Edit Points tool must leave a shape alone, or null when it may edit it.
 * A label that fixes the outline, width or depth rules out moving points one at a time.
 */
export function editPointsProblem(shape: Shape, labels: LabelDef[]): string | null {
  const label = labelOf(shape, labels)
  if (!label) return null
  const locks = locksFor(label)
  if (locks.outline) return `Outline comes from label ${label.name}. Remove the label to edit it.`
  if (locks.width || locks.depth) {
    return `Label ${label.name} sets the size of this shape. Remove the label to edit its points.`
  }
  return null
}

/** A short description of what a label holds, for the Labels pop-out. */
export function labelSummary(label: LabelDef): string {
  const parts: string[] = []
  if (label.footprint !== undefined) parts.push(`shape ${dimensionText(label.footprint)}`)
  if (label.width !== undefined) parts.push(`W ${formatCm(label.width)}`)
  if (label.depth !== undefined) parts.push(`D ${formatCm(label.depth)}`)
  if (label.height !== undefined) parts.push(`H ${formatCm(label.height)}`)
  return parts.join(' · ')
}
