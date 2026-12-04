import { bounds } from './geometry'
import type { Vec2 } from './types'

export type PresetId =
  | 'rectangle'
  | 'square'
  | 'triangle'
  | 'rightTriangle'
  | 'pentagon'
  | 'hexagon'
  | 'octagon'
  | 'circle'

export interface Preset {
  id: PresetId
  label: string
  /** When true the shape is always placed with equal width and height. */
  lockAspect: boolean
  /** Local footprint in cm, centred on the origin, clockwise on screen, filling width x height. */
  generate(width: number, height: number): Vec2[]
}

function rectangle(w: number, h: number): Vec2[] {
  return [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ]
}

/** A regular polygon with its first vertex at the top, stretched to fill width x height exactly. */
function regularPolygon(sides: number) {
  return (w: number, h: number): Vec2[] => {
    const unit: Vec2[] = []
    for (let k = 0; k < sides; k++) {
      const angle = ((-90 + (k * 360) / sides) * Math.PI) / 180
      unit.push([Math.cos(angle), Math.sin(angle)])
    }
    const b = bounds(unit)
    // Rounding to a millionth of a cm removes the noise sine and cosine leave behind, so a
    // hexagon's points are 75 and 150 rather than 74.99999999999999.
    const clean = (v: number) => Math.round(v * 1e6) / 1e6 + 0
    return unit.map(([x, y]) => [
      clean(((x - b.center[0]) / b.width) * w),
      clean(((y - b.center[1]) / b.height) * h),
    ])
  }
}

export const PRESETS: Preset[] = [
  { id: 'rectangle', label: 'Rectangle', lockAspect: false, generate: rectangle },
  { id: 'square', label: 'Square', lockAspect: true, generate: rectangle },
  {
    id: 'triangle',
    label: 'Triangle',
    lockAspect: false,
    generate: (w, h) => [
      [0, -h / 2],
      [w / 2, h / 2],
      [-w / 2, h / 2],
    ],
  },
  {
    id: 'rightTriangle',
    label: 'Right triangle',
    lockAspect: false,
    generate: (w, h) => [
      [-w / 2, -h / 2],
      [w / 2, h / 2],
      [-w / 2, h / 2],
    ],
  },
  { id: 'pentagon', label: 'Pentagon', lockAspect: false, generate: regularPolygon(5) },
  { id: 'hexagon', label: 'Hexagon', lockAspect: false, generate: regularPolygon(6) },
  { id: 'octagon', label: 'Octagon', lockAspect: false, generate: regularPolygon(8) },
  { id: 'circle', label: 'Circle', lockAspect: false, generate: regularPolygon(16) },
]

export function presetById(id: PresetId): Preset {
  const preset = PRESETS.find((p) => p.id === id)
  if (!preset) throw new Error(`Unknown preset: ${id}`)
  return preset
}
