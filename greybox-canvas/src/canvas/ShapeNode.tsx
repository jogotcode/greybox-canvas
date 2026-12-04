import { Line } from 'react-konva'
import type { Shape } from '../model/types'

interface ShapeNodeProps {
  shape: Shape
  selected: boolean
  draggable: boolean
}

/** One shape, drawn as a closed polygon in its own local space and placed by position and rotation. */
export function ShapeNode({ shape, selected, draggable }: ShapeNodeProps) {
  return (
    <Line
      id={shape.id}
      name="shape"
      x={shape.position[0]}
      y={shape.position[1]}
      rotation={shape.rotation}
      points={shape.footprint.flat()}
      closed
      fill={shape.color}
      opacity={0.9}
      stroke={selected ? '#ffd166' : '#f2f6fb'}
      strokeWidth={selected ? 2 : 1.25}
      strokeScaleEnabled={false}
      lineJoin="round"
      draggable={draggable}
    />
  )
}
