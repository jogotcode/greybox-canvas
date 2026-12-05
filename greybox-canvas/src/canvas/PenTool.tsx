import type { KonvaEventObject } from 'konva/lib/Node'
import { useEffect, useState } from 'react'
import { Circle, Line } from 'react-konva'
import { keyIsForCanvas } from '../hooks/shortcuts'
import { useOnCancel } from '../hooks/useOnCancel'
import { polygonProblem, recenter } from '../model/geometry'
import { activeGrid } from '../model/grids'
import { maybeSnapPoint } from '../model/snap'
import type { Vec2 } from '../model/types'
import { makeShape, useLayoutStore } from '../state/layoutStore'
import { DimensionLabel } from './DimensionLabel'
import { surfaceFor2d, usePlaceAim } from './placeAim'
import { isToolPress, pointerWorld } from './toolProps'
import type { ToolProps } from './toolProps'

/** Clicking this close to the first point, in pixels, closes the polygon. */
const CLOSE_RADIUS_PX = 10

const PROBLEM_TEXT = {
  tooFew: 'A shape needs at least 3 points',
  noArea: 'Shape has no area',
  crossing: 'Shape crosses itself',
} as const

const samePoint = (a: Vec2, b: Vec2) => a[0] === b[0] && a[1] === b[1]

/**
 * The Pen tool: click to place points, then click the first point, press Enter or double-click
 * to close the polygon into a shape. Escape discards the points; a second Escape leaves the tool.
 * The first point decides what the outline stands on: a shape's top, or the open floor.
 */
export function PenTool({ stageRef, scale, spaceHeld }: ToolProps) {
  // The points live in the store so Backspace and Ctrl+Z can take the last one back.
  const points = useLayoutStore((s) => s.penPoints)
  const [cursor, setCursor] = useState<Vec2 | null>(null)
  usePlaceAim(stageRef, () => useLayoutStore.getState().penSurface)

  useOnCancel(() => {
    const store = useLayoutStore.getState()
    if (store.penPoints.length > 0) store.setPenPoints([])
    else store.setTool('select')
  })

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const store = () => useLayoutStore.getState()

    const snapped = (alt: boolean): Vec2 | null => {
      const p = pointerWorld(stage)
      return p ? maybeSnapPoint(p, store().doc.gridSize, !alt) : null
    }

    const close = () => {
      const current = store().penPoints
      if (current.length < 3) return
      const problem = polygonProblem(current)
      if (problem) {
        store().showMessage(PROBLEM_TEXT[problem])
        return
      }
      const { footprint, center } = recenter(current)
      const { doc, penSurface } = store()
      const surface = penSurface ?? { kind: 'floor' as const, gridId: activeGrid(doc).id }
      store().placeOn(makeShape({ position: center, footprint, name: 'Polygon' }), surface)
      store().setPenPoints([])
    }

    const onMouseDown = (e: KonvaEventObject<MouseEvent>) => {
      if (!isToolPress(e.evt, spaceHeld)) return
      const raw = pointerWorld(stage)
      const p = snapped(e.evt.altKey)
      if (!raw || !p) return
      const current = store().penPoints
      if (current.length >= 3) {
        const first = current[0]
        const distancePx = Math.hypot(raw[0] - first[0], raw[1] - first[1]) * stage.scaleX()
        if (distancePx <= CLOSE_RADIUS_PX || samePoint(p, first)) {
          close()
          return
        }
      }
      // The second press of a double-click lands on the point just placed: close instead of adding
      // it twice. Konva's own dblclick event is not used because it fires for any two quick clicks,
      // even far apart, which would close the shape while points are being placed quickly.
      if (current.length > 0 && samePoint(p, current[current.length - 1])) {
        if (e.evt.detail >= 2) close()
        return
      }
      // A point on top of one already placed could never be part of a valid shape.
      if (current.some((existing) => samePoint(existing, p))) return
      if (current.length === 0) store().setPenSurface(surfaceFor2d(raw, e.evt.shiftKey))
      store().setPenPoints([...current, p])
    }

    const onMouseMove = (e: KonvaEventObject<MouseEvent>) => setCursor(snapped(e.evt.altKey))
    const onKeyDown = (e: KeyboardEvent) => {
      // Enter typed into a text box or a pop-out belongs there, not to the outline.
      if (e.key === 'Enter' && keyIsForCanvas(e)) close()
    }

    stage.on('mousedown.pen', onMouseDown)
    stage.on('mousemove.pen', onMouseMove)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      stage.off('.pen')
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [stageRef, spaceHeld])

  const px = 1 / scale
  const outline = cursor ? [...points, cursor] : points

  return (
    <>
      {cursor && points.length === 0 && (
        <Circle x={cursor[0]} y={cursor[1]} radius={3 * px} fill="#ffd166" listening={false} />
      )}
      {points.length > 0 && (
        <>
          <Line
            points={points.flat()}
            stroke="#ffd166"
            strokeWidth={2}
            strokeScaleEnabled={false}
            listening={false}
          />
          {cursor && (
            <Line
              points={[...points[points.length - 1], ...cursor]}
              stroke="#ffd166"
              strokeWidth={1.5}
              strokeScaleEnabled={false}
              dash={[6, 4]}
              listening={false}
            />
          )}
          {points.map((p, i) => (
            <Circle
              key={i}
              x={p[0]}
              y={p[1]}
              radius={(i === 0 ? 6 : 4) * px}
              fill={i === 0 ? '#ffd166' : '#16202e'}
              stroke="#ffd166"
              strokeWidth={1.5}
              strokeScaleEnabled={false}
              listening={false}
            />
          ))}
          {outline.length >= 2 && (
            <DimensionLabel shape={{ position: [0, 0], rotation: 0, footprint: outline }} scale={scale} />
          )}
        </>
      )}
    </>
  )
}
