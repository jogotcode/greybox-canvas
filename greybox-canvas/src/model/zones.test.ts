import { expect, test } from 'vitest'
import {
  WORLD,
  WORLD_ID,
  activeZone,
  allZones,
  isHidden,
  moveShapesToZone,
  resolveZoneView,
  visibleShapes,
  withActiveZone,
  withZone,
  withZoneHidden,
  withZoneName,
  withoutZone,
  zoneById,
  zoneIdOf,
  zoneNameProblem,
} from './zones'
import { emptyDocument } from './types'
import type { LayoutDocument, Shape } from './types'

const shape = (id: string, zone?: string): Shape => ({
  id,
  role: 'block',
  position: [0, 0],
  rotation: 0,
  footprint: [[-50, -50], [50, -50], [50, 50], [-50, 50]],
  height: 100,
  elevation: 0,
  color: '#8fa3bf',
  ...(zone ? { zone } : {}),
})
const HALL = { id: 'z_hall', name: 'Hallway' }
const ARENA = { id: 'z_arena', name: 'Boss arena' }
const doc = (over: Partial<LayoutDocument> = {}): LayoutDocument => ({
  ...emptyDocument(),
  shapes: [shape('a'), shape('b', 'z_hall'), shape('c', 'z_arena')],
  zones: [HALL, ARENA],
  ...over,
})

test('allZones lists World first, then the stored zones', () => {
  expect(allZones(emptyDocument())).toEqual([WORLD])
  expect(allZones(doc())).toEqual([WORLD, HALL, ARENA])
})

test('zoneIdOf and zoneById', () => {
  expect(zoneIdOf(shape('a'))).toBe(WORLD_ID)
  expect(zoneIdOf(shape('b', 'z_hall'))).toBe('z_hall')
  expect(zoneById(doc(), WORLD_ID)).toEqual(WORLD)
  expect(zoneById(doc(), 'z_hall')).toEqual(HALL)
  expect(zoneById(doc(), 'nope')).toBeUndefined()
})

test('activeZone is World unless a stored zone is named', () => {
  expect(activeZone(doc())).toEqual(WORLD)
  expect(activeZone(doc({ activeZone: 'z_arena' }))).toEqual(ARENA)
  expect(activeZone(doc({ activeZone: 'gone' }))).toEqual(WORLD)
})

test('visibleShapes leaves out hidden zones, World too, and is the same list when nothing is hidden', () => {
  const d = doc()
  expect(visibleShapes(d)).toBe(d.shapes)
  expect(visibleShapes(doc({ hiddenZones: ['world'] })).map((sh) => sh.id)).toEqual(['b', 'c'])
  expect(visibleShapes(doc({ hiddenZones: ['z_hall', 'z_arena'] })).map((sh) => sh.id)).toEqual(['a'])
  expect(isHidden(doc({ hiddenZones: ['world'] }), WORLD_ID)).toBe(true)
  expect(isHidden(doc(), 'z_hall')).toBe(false)
})

test('zoneNameProblem', () => {
  expect(zoneNameProblem('  ', [])).toBe('Give the zone a name.')
  expect(zoneNameProblem('x'.repeat(61), [])).toBe('A zone needs a name of 60 characters or fewer.')
  expect(zoneNameProblem('world', [])).toBe('World is the built-in zone.')
  expect(zoneNameProblem(' hallway ', [HALL])).toBe('There is already a zone called Hallway.')
  expect(zoneNameProblem('Hallway', [HALL], 'z_hall')).toBeNull()
  expect(zoneNameProblem('Garden', [HALL])).toBeNull()
})

test('withZone adds a zone and withZoneName renames one', () => {
  const added = withZone(doc(), { id: 'z_new', name: 'Garden' })
  expect(allZones(added).map((z) => z.name)).toEqual(['World', 'Hallway', 'Boss arena', 'Garden'])
  expect(zoneById(withZoneName(doc(), 'z_hall', 'Corridor'), 'z_hall')?.name).toBe('Corridor')
})

test('withoutZone moves its shapes to World and forgets it everywhere', () => {
  const two = doc({
    shapes: [shape('a'), shape('b', 'z_hall'), shape('d', 'z_hall')],
    activeZone: 'z_hall',
    hiddenZones: ['world'],
  })
  const { doc: next, moved } = withoutZone(two, 'z_hall')
  expect(moved).toBe(2)
  expect(next.shapes.every((sh) => sh.zone === undefined)).toBe(true)
  expect(next.zones).toEqual([ARENA])
  expect(next.activeZone).toBeUndefined()
  // World became active, so it is shown.
  expect(next.hiddenZones).toBeUndefined()
})

test('withoutZone drops a hidden zone from the hidden list', () => {
  const { doc: next } = withoutZone(doc({ hiddenZones: ['z_arena', 'z_hall'] }), 'z_arena')
  expect(next.hiddenZones).toEqual(['z_hall'])
})

test('moveShapesToZone, World leaving the field out', () => {
  const moved = moveShapesToZone(doc(), ['a', 'c'], 'z_hall')
  expect(moved.shapes.map((sh) => sh.zone)).toEqual(['z_hall', 'z_hall', 'z_hall'])
  const back = moveShapesToZone(moved, ['a'], WORLD_ID)
  expect('zone' in back.shapes[0]).toBe(false)
})

test('withZoneHidden: the active zone cannot be hidden; the list is left out when empty', () => {
  const d = doc({ activeZone: 'z_hall' })
  expect(withZoneHidden(d, 'z_hall', true)).toBe(d)
  const hidden = withZoneHidden(d, WORLD_ID, true)
  expect(hidden.hiddenZones).toEqual(['world'])
  expect('hiddenZones' in withZoneHidden(hidden, WORLD_ID, false)).toBe(false)
})

test('withActiveZone shows the zone it makes active, and leaves the field out for World', () => {
  const d = withActiveZone(doc({ hiddenZones: ['z_arena'] }), 'z_arena')
  expect(d.activeZone).toBe('z_arena')
  expect(d.hiddenZones).toBeUndefined()
  expect('activeZone' in withActiveZone(d, WORLD_ID)).toBe(false)
})

test('resolveZoneView carries the active zone and the hidden list across undo', () => {
  const from = doc({ activeZone: 'z_arena', hiddenZones: ['world', 'z_hall'] })
  const target = doc()
  const carried = resolveZoneView(target, from)
  expect(carried.activeZone).toBe('z_arena')
  expect(carried.hiddenZones).toEqual(['world', 'z_hall'])
})

test('resolveZoneView falls back to World, shown, when the active zone is gone', () => {
  const from = doc({ activeZone: 'z_new', hiddenZones: ['world', 'z_new'] })
  const carried = resolveZoneView(doc(), from)
  expect(carried.activeZone).toBeUndefined()
  expect(carried.hiddenZones).toBeUndefined()
})
