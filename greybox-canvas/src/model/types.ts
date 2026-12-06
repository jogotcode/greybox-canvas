/** A point or vector in centimeters: [x, y]. Canvas +x is Unreal +X, canvas +y (down) is Unreal +Y. */
export type Vec2 = [number, number]

/** What a shape is in the level: a solid block, or a room hollowed into walls, floor and ceiling. */
export type Role = 'block' | 'room' | (string & {})

export type Tool = 'select' | 'shape' | 'pen' | 'editPoints'

/**
 * A user label. With a footprint it is a shape label: wearers take that outline and height.
 * Without one it is a measurement label: wearers take whichever of width, depth and height it has.
 */
export interface LabelDef {
  id: string
  name: string
  /** Shape labels only. Closed polygon in local cm, centred on its bounding-box centre. */
  footprint?: Vec2[]
  /** Measurement labels only. */
  width?: number
  /** Measurement labels only. */
  depth?: number
  height?: number
  /** Fields this editor does not understand, preserved through import and export. */
  extra?: Record<string, unknown>
}

/** A plane to build on at some height. Ground, at 0, is built in and never stored. */
export interface GridDef {
  id: string
  name: string
  /**
   * Height above the ground in cm. A height the user types is kept to a tenth, is never 0 and
   * is not shared with another plain grid. A relative grid's height is the top of its shape.
   */
  height: number
  /** Id of the shape this grid is built on. Present only on a relative grid. */
  on?: string
  /** Fields this editor does not understand, preserved through import and export. */
  extra?: Record<string, unknown>
}

/**
 * A zone: a named set of shapes for one area of the level, meant to become a World Partition data
 * layer in Unreal. World is built in and is never stored.
 */
export interface ZoneDef {
  id: string
  name: string
  /** Fields this editor does not understand, preserved through import and export. */
  extra?: Record<string, unknown>
}

export interface RoomSettings {
  /** How far the walls grow inward from the outline, in cm. Floor and ceiling are as thick. */
  wallThickness: number
}

export interface Shape {
  id: string
  name?: string
  role: Role
  /** Present while role is 'room'. */
  room?: RoomSettings
  /** Id of the user label this shape wears, if any. */
  label?: string
  /** Id of the grid this shape is on. Left out for a shape on Ground. */
  grid?: string
  /** Id of the zone this shape is in. Left out for a shape in World. */
  zone?: string
  /** World position of the footprint's local origin, in cm. */
  position: Vec2
  /** Degrees, positive clockwise on screen (positive yaw in Unreal). */
  rotation: number
  /** Closed polygon in local cm, centred on its bounding-box centre. */
  footprint: Vec2[]
  /** Extent along Unreal +Z, in cm. */
  height: number
  /** Height of the shape's bottom above the ground, in cm. Real, whatever grid it is on. */
  elevation: number
  color: string
  /** Fields this editor does not understand, preserved through import and export. */
  extra?: Record<string, unknown>
}

export interface LayoutDocument {
  gridSize: number
  shapes: Shape[]
  /** User labels. Left out when there are none; read it through docLabels. */
  labels?: LabelDef[]
  /** Grids other than Ground. Left out when there are none; read it through docGrids. */
  grids?: GridDef[]
  /** Id of the grid being worked on. Left out for Ground. A view setting, not part of undo. */
  activeGrid?: string
  /** Zones other than World. Left out when there are none; read it through docZones. */
  zones?: ZoneDef[]
  /** Id of the zone new shapes go into. Left out for World. A view setting, not part of undo. */
  activeZone?: string
  /** Ids of the zones whose shapes are hidden, World's among them. A view setting. */
  hiddenZones?: string[]
  extra?: Record<string, unknown>
}

export const DEFAULT_HEIGHT = 300
export const DEFAULT_ELEVATION = 0
export const DEFAULT_SIZE = 100
export const DEFAULT_WALL_THICKNESS = 20
export const DEFAULT_COLOR = '#8fa3bf'
export const COLOR_PALETTE: string[] = [
  DEFAULT_COLOR,
  '#c9a26b',
  '#8fbf9a',
  '#bf8f8f',
  '#b49ad1',
  '#9a9a9a',
]

export const emptyDocument = (): LayoutDocument => ({ gridSize: 100, shapes: [] })

export const docLabels = (doc: LayoutDocument): LabelDef[] => doc.labels ?? []

export const docGrids = (doc: LayoutDocument): GridDef[] => doc.grids ?? []

export const docZones = (doc: LayoutDocument): ZoneDef[] => doc.zones ?? []
