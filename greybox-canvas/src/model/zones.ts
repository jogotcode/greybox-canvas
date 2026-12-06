import { docZones } from './types'
import type { LayoutDocument, Shape, ZoneDef } from './types'

/**
 * Zones: named sets of shapes for areas of the level. Each stored zone is meant to become one
 * World Partition data layer in Unreal; World is the level itself and is never stored.
 */
export const WORLD_ID = 'world'
export const WORLD: ZoneDef = { id: WORLD_ID, name: 'World' }

/** The longest a zone name may be. */
const NAME_LIMIT = 60

/** World first, then the stored zones in their order. */
export function allZones(doc: LayoutDocument): ZoneDef[] {
  return [WORLD, ...docZones(doc)]
}

/** The id of the zone a shape is in. A shape that names none is in World. */
export function zoneIdOf(shape: Pick<Shape, 'zone'>): string {
  return shape.zone ?? WORLD_ID
}

export function zoneById(doc: LayoutDocument, id: string): ZoneDef | undefined {
  return id === WORLD_ID ? WORLD : docZones(doc).find((zone) => zone.id === id)
}

/** The zone new shapes go into: World when none is named, or the named one is gone. */
export function activeZone(doc: LayoutDocument): ZoneDef {
  return (doc.activeZone !== undefined ? zoneById(doc, doc.activeZone) : undefined) ?? WORLD
}

export function isHidden(doc: LayoutDocument, zoneId: string): boolean {
  return doc.hiddenZones?.includes(zoneId) ?? false
}

/**
 * The shapes in zones that are not hidden: the only ones any view or tool may show or touch.
 * With nothing hidden it is the layout's own list, unchanged.
 */
export function visibleShapes(doc: LayoutDocument): Shape[] {
  const hidden = doc.hiddenZones
  if (!hidden || hidden.length === 0) return doc.shapes
  return doc.shapes.filter((shape) => !hidden.includes(zoneIdOf(shape)))
}

/** Says what is wrong with a zone name, or null. Pass ignoreId when renaming that zone. */
export function zoneNameProblem(name: string, zones: ZoneDef[], ignoreId?: string): string | null {
  const trimmed = name.trim()
  if (trimmed === '') return 'Give the zone a name.'
  if (trimmed.length > NAME_LIMIT) return `A zone needs a name of ${NAME_LIMIT} characters or fewer.`
  if (trimmed.toLowerCase() === WORLD.name.toLowerCase()) return 'World is the built-in zone.'
  const clash = zones.find(
    (zone) => zone.id !== ignoreId && zone.name.trim().toLowerCase() === trimmed.toLowerCase(),
  )
  return clash ? `There is already a zone called ${clash.name}.` : null
}

/** A layout with its zone list replaced; the key is left out when the list is empty. */
function withZones(doc: LayoutDocument, zones: ZoneDef[]): LayoutDocument {
  const { zones: _old, ...rest } = doc
  return zones.length > 0 ? { ...rest, zones } : rest
}

/** A layout with its hidden list replaced; the key is left out when nothing is hidden. */
function withHidden(doc: LayoutDocument, hidden: string[]): LayoutDocument {
  const { hiddenZones: _old, ...rest } = doc
  return hidden.length > 0 ? { ...rest, hiddenZones: hidden } : rest
}

/** Adds a zone at the end of the list. */
export function withZone(doc: LayoutDocument, zone: ZoneDef): LayoutDocument {
  return withZones(doc, [...docZones(doc), { ...zone, name: zone.name.trim() }])
}

/** Renames a stored zone. */
export function withZoneName(doc: LayoutDocument, id: string, name: string): LayoutDocument {
  return withZones(
    doc,
    docZones(doc).map((zone) => (zone.id === id ? { ...zone, name: name.trim() } : zone)),
  )
}

/** Puts shapes in a zone. A shape put in World leaves the field out. */
export function moveShapesToZone(
  doc: LayoutDocument,
  shapeIds: string[],
  zoneId: string,
): LayoutDocument {
  const ids = new Set(shapeIds)
  return {
    ...doc,
    shapes: doc.shapes.map((shape) => {
      if (!ids.has(shape.id)) return shape
      const { zone: _old, ...rest } = shape
      return zoneId === WORLD_ID ? rest : { ...rest, zone: zoneId }
    }),
  }
}

/** Makes a zone the active one, and shows it: new shapes must never land where they are hidden. */
export function withActiveZone(doc: LayoutDocument, id: string): LayoutDocument {
  const { activeZone: _old, ...rest } = doc
  const next = id === WORLD_ID ? rest : { ...rest, activeZone: id }
  return withHidden(next, (doc.hiddenZones ?? []).filter((hidden) => hidden !== id))
}

/** Hides or shows a zone. The active zone cannot be hidden, and is left as it is. */
export function withZoneHidden(doc: LayoutDocument, id: string, hidden: boolean): LayoutDocument {
  if (hidden && activeZone(doc).id === id) return doc
  const others = (doc.hiddenZones ?? []).filter((zone) => zone !== id)
  return withHidden(doc, hidden ? [...others, id] : others)
}

/**
 * Deletes a stored zone. Its shapes move to World; none is deleted. It leaves the hidden list,
 * and if it was the active zone, World becomes active and is shown.
 */
export function withoutZone(doc: LayoutDocument, id: string): { doc: LayoutDocument; moved: number } {
  const inside = doc.shapes.filter((shape) => shape.zone === id).map((shape) => shape.id)
  let next = withZones(
    moveShapesToZone(doc, inside, WORLD_ID),
    docZones(doc).filter((zone) => zone.id !== id),
  )
  next = withHidden(next, (next.hiddenZones ?? []).filter((zone) => zone !== id))
  if (doc.activeZone === id) next = withActiveZone(next, WORLD_ID)
  return { doc: next, moved: inside.length }
}

/**
 * A layout from the undo history, given the zone view of the current one: the same active zone
 * and hidden zones, as far as they exist there. If the active zone does not, World becomes
 * active and is shown.
 */
export function resolveZoneView(target: LayoutDocument, from: LayoutDocument): LayoutDocument {
  const known = new Set(allZones(target).map((zone) => zone.id))
  const { activeZone: _a, hiddenZones: _h, ...rest } = target
  let next: LayoutDocument = withHidden(
    rest,
    (from.hiddenZones ?? []).filter((id) => known.has(id)),
  )
  const wanted = from.activeZone
  next = wanted !== undefined && known.has(wanted) ? { ...next, activeZone: wanted } : next
  return withActiveZone(next, next.activeZone ?? WORLD_ID)
}
