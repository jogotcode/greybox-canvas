import { Layer, Shape } from 'react-konva'
import type { Viewport } from './viewport'

const MIN_LINE_GAP_PX = 6
const MINOR = 'rgba(255, 255, 255, 0.07)'
const MAJOR = 'rgba(255, 255, 255, 0.16)'
const AXIS = 'rgba(255, 255, 255, 0.4)'

interface GridLayerProps {
  viewport: Viewport
  width: number
  height: number
  /** Grid cell size in cm. */
  gridSize: number
}

/**
 * Draws the grid in world centimeters. Minor lines sit every grid cell and a heavier line every
 * ten cells. When cells get too small to see, the spacing steps up by tens.
 */
export function GridLayer({ viewport, width, height, gridSize }: GridLayerProps) {
  return (
    <Layer listening={false}>
      <Shape
        sceneFunc={(ctx) => {
          const { x, y, scale } = viewport
          let step = gridSize
          while (step * scale < MIN_LINE_GAP_PX) step *= 10
          const major = step * 10

          const left = -x / scale
          const top = -y / scale
          const right = left + width / scale
          const bottom = top + height / scale
          const firstX = Math.floor(left / step) * step
          const firstY = Math.floor(top / step) * step

          const draw = (color: string, wanted: (v: number) => boolean) => {
            ctx.beginPath()
            for (let gx = firstX; gx <= right; gx += step) {
              if (!wanted(gx)) continue
              ctx.moveTo(gx, top)
              ctx.lineTo(gx, bottom)
            }
            for (let gy = firstY; gy <= bottom; gy += step) {
              if (!wanted(gy)) continue
              ctx.moveTo(left, gy)
              ctx.lineTo(right, gy)
            }
            ctx.setAttr('strokeStyle', color)
            ctx.setAttr('lineWidth', 1 / scale)
            ctx.stroke()
          }

          const isMajor = (v: number) => Math.round(v / step) % 10 === 0
          draw(MINOR, (v) => !isMajor(v))
          draw(MAJOR, (v) => isMajor(v) && Math.round(v / major) !== 0)
          draw(AXIS, (v) => Math.round(v / step) === 0)
        }}
      />
    </Layer>
  )
}
