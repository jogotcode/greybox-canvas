import { Label, Tag, Text } from 'react-konva'
import { dimensionText } from '../model/format'
import { bounds, toWorld } from '../model/geometry'
import type { Shape } from '../model/types'

interface DimensionLabelProps {
  shape: Pick<Shape, 'position' | 'rotation' | 'footprint'>
  /** Pixels per cm, used to keep the label the same size on screen at any zoom. */
  scale: number
  /** Replaces the default "width x depth" text, for example with an angle. */
  text?: string
}

/** A small tag below a shape showing its size in cm. It sits below so it never covers the rotate handle. */
export function DimensionLabel({ shape, scale, text }: DimensionLabelProps) {
  const world = bounds(toWorld(shape))
  const k = 1 / scale
  return (
    <Label
      x={world.center[0]}
      y={world.max[1] + 10 * k}
      scaleX={k}
      scaleY={k}
      listening={false}
    >
      <Tag fill="#0d1622" opacity={0.85} cornerRadius={3} pointerDirection="up" pointerWidth={8} pointerHeight={5} />
      <Text text={text ?? dimensionText(shape.footprint)} fill="#ffd166" fontSize={12} padding={4} fontFamily="system-ui, Segoe UI, sans-serif" />
    </Label>
  )
}
