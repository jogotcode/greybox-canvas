import type { KonvaEventObject } from 'konva/lib/Node'
import { useEffect, useRef, useState } from 'react'
import { Line } from 'react-konva'
import { useOnCancel } from '../hooks/useOnCancel'
import { placementBetween } from '../model/placement'
import type { Placement } from '../model/placement'
import { presetById } from '../model/presets'
import { makeShape, useLayoutStore } from '../state/layoutStore'
import { DimensionLabel } from './DimensionLabel'
import { surfaceFor2d, usePlaceAim } from './placeAim'
import { isToolPress, pointerWorld } from './toolProps'
import type { ToolProps } from './toolProps'
import type { Surface } from '../model/surfaces'

/**
 * The Shape tool: drag to place the active preset sized to the drag, or click to place it at the
 * default size. The tool stays active so several shapes can be placed in a row. Pressed inside
 * a shape's outline, the new shape goes on that shape's top (see surfaceFor2d).
 */
export function ShapeTool({ stageRef, scale, spaceHeld }: ToolProps) {
  const [preview, setPreview] = useState<Placement | null>(null)

  useOnCancel(() => useLayoutStore.getState().setTool('select'))
  // While a drag is held, what it stands on was decided at the press, and the aim says so.
  const pressedRef = useRef<Surface | null>(null)
  usePlaceAim(stageRef, () => pressedRef.current)

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return

    const onMouseDown = (e: KonvaEventObject<MouseEvent>) => {
      if (!isToolPress(e.evt, spaceHeld)) return
      const rawStart = pointerWorld(stage)
      if (!rawStart) return
      const { doc, activePreset } = useLayoutStore.getState()
      const preset = presetById(activePreset)
      const grid = doc.gridSize
      const altAtPress = e.evt.altKey
      // Where the press is decides what the shape stands on, however far the drag goes.
      const surface = surfaceFor2d(rawStart, e.evt.shiftKey)
      pressedRef.current = surface
      let rawEnd = rawStart
      let alt = altAtPress

      const between = () =>
        placementBetween(rawStart, rawEnd, preset, grid, { start: altAtPress, end: alt })

      const onMove = (move: MouseEvent) => {
        stage.setPointersPositions(move)
        rawEnd = pointerWorld(stage) ?? rawEnd
        alt = move.altKey
        const { placement, drawn } = between()
        setPreview(drawn ? placement : null)
      }
      const onUp = () => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        pressedRef.current = null
        setPreview(null)
        const placed = between().placement
        useLayoutStore.getState().placeOn(makeShape({ ...placed, name: preset.label }), surface)
      }
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
    }

    stage.on('mousedown.shapeTool', onMouseDown)
    return () => {
      stage.off('.shapeTool')
    }
  }, [stageRef, spaceHeld])

  if (!preview) return null
  const previewShape = { ...preview, rotation: 0 }
  return (
    <>
      <Line
        x={preview.position[0]}
        y={preview.position[1]}
        points={preview.footprint.flat()}
        closed
        fill="rgba(255, 209, 102, 0.15)"
        stroke="#ffd166"
        strokeWidth={1.5}
        strokeScaleEnabled={false}
        dash={[6, 4]}
        listening={false}
      />
      <DimensionLabel shape={previewShape} scale={scale} />
    </>
  )
}
