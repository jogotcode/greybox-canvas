/** A point or vector in centimeters: [x, y]. Canvas +x is Unreal +X, canvas +y (down) is Unreal +Y. */
export type Vec2 = [number, number]

/** What a shape is in the level. Feature one only writes 'block'; readers must accept other values. */
export type Role = 'block' | (string & {})

export type Tool = 'select' | 'shape' | 'pen' | 'editPoints'

export interface Shape {
  id: string
  name?: string
  role: Role
  /** World position of the footprint's local origin, in cm. */
  position: Vec2
  /** Degrees, positive clockwise on screen (positive yaw in Unreal). */
  rotation: number
  /** Closed polygon in local cm, centred on its bounding-box centre. */
  footprint: Vec2[]
  /** Extent along Unreal +Z, in cm. */
  height: number
  /** Height of the shape's bottom above the ground, in cm. */
  elevation: number
  color: string
  /** Fields this editor does not understand, preserved through import and export. */
  extra?: Record<string, unknown>
}

export interface LayoutDocument {
  gridSize: number
  shapes: Shape[]
  extra?: Record<string, unknown>
}

export const DEFAULT_HEIGHT = 300
export const DEFAULT_ELEVATION = 0
export const DEFAULT_SIZE = 100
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
