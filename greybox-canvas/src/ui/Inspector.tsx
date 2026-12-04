import { useEffect, useState } from 'react'
import { bounds, resizeFootprint } from '../model/geometry'
import { COLOR_PALETTE } from '../model/types'
import type { Shape } from '../model/types'
import { formatCm } from '../canvas/DimensionLabel'
import { useLayoutStore } from '../state/layoutStore'
import { parseNumber } from './numberField'

interface NumberFieldProps {
  label: string
  unit: string
  value: number
  /** Smallest value allowed; smaller entries are raised to it. */
  min?: number
  onCommit(value: number): void
}

/** A number box that applies on Enter or when it loses focus, and reverts on Escape or bad input. */
function NumberField({ label, unit, value, min, onCommit }: NumberFieldProps) {
  const [text, setText] = useState(formatCm(value))
  useEffect(() => setText(formatCm(value)), [value])

  const commit = () => {
    const parsed = parseNumber(text, min)
    if (parsed === null) {
      setText(formatCm(value))
      return
    }
    setText(formatCm(parsed))
    if (parsed !== value) onCommit(parsed)
  }

  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="text"
        inputMode="decimal"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            setText(formatCm(value))
            e.currentTarget.blur()
          }
        }}
      />
      <span className="unit">{unit}</span>
    </label>
  )
}

function ShapeFields({ shape }: { shape: Shape }) {
  const updateShapes = useLayoutStore((s) => s.updateShapes)
  const patch = (changes: Partial<Shape>) => updateShapes({ [shape.id]: changes })
  const size = bounds(shape.footprint)
  const [name, setName] = useState(shape.name ?? '')
  useEffect(() => setName(shape.name ?? ''), [shape.id, shape.name])

  return (
    <>
      <label className="field">
        <span>Name</span>
        <input
          type="text"
          className="wide"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            if (name !== (shape.name ?? '')) patch({ name: name.trim() || undefined })
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
          }}
        />
      </label>
      <NumberField
        label="Width"
        unit="cm"
        value={size.width}
        min={1}
        onCommit={(width) => patch({ footprint: resizeFootprint(shape.footprint, width, size.height) })}
      />
      <NumberField
        label="Depth"
        unit="cm"
        value={size.height}
        min={1}
        onCommit={(depth) => patch({ footprint: resizeFootprint(shape.footprint, size.width, depth) })}
      />
      <NumberField
        label="Rotation"
        unit="°"
        value={shape.rotation}
        onCommit={(rotation) => patch({ rotation: ((rotation % 360) + 360) % 360 })}
      />
      <NumberField
        label="Height"
        unit="cm"
        value={shape.height}
        min={1}
        onCommit={(height) => patch({ height })}
      />
      <NumberField
        label="Elevation"
        unit="cm"
        value={shape.elevation}
        onCommit={(elevation) => patch({ elevation })}
      />
      <div className="field">
        <span>Color</span>
        <div className="swatches">
          {COLOR_PALETTE.map((color) => (
            <button
              key={color}
              type="button"
              className={color === shape.color ? 'swatch active' : 'swatch'}
              style={{ background: color }}
              aria-label={`Color ${color}`}
              aria-pressed={color === shape.color}
              onClick={() => patch({ color })}
            />
          ))}
        </div>
      </div>
    </>
  )
}

const HINTS: [string, string][] = [
  ['V', 'Select, move, resize, rotate'],
  ['R', 'Place a shape'],
  ['P', 'Pen: click points, Enter to close'],
  ['A', 'Edit points'],
  ['Alt', 'Hold to turn off snapping'],
  ['Space', 'Hold and drag to pan'],
  ['Wheel', 'Zoom'],
  ['Ctrl+D', 'Duplicate'],
  ['Ctrl+Z', 'Undo'],
  ['Del', 'Delete'],
]

/** The side panel: the selected shape's properties, or the controls cheat-sheet when nothing is selected. */
export function Inspector() {
  const selection = useLayoutStore((s) => s.selection)
  const shapes = useLayoutStore((s) => s.doc.shapes)
  const shape = selection.length === 1 ? shapes.find((sh) => sh.id === selection[0]) : undefined

  return (
    <aside className="inspector">
      {shape ? (
        <>
          <h2>Shape</h2>
          <ShapeFields shape={shape} />
        </>
      ) : selection.length > 1 ? (
        <>
          <h2>Selection</h2>
          <p className="dim">{selection.length} shapes selected</p>
        </>
      ) : (
        <>
          <h2>Controls</h2>
          <dl className="hints">
            {HINTS.map(([key, text]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </aside>
  )
}
