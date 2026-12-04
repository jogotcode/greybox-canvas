import { useRef, useState } from 'react'
import { useOnUnmount } from '../hooks/useOnUnmount'
import { bounds } from '../model/geometry'
import { allGrids, gridIdOf, gridOn } from '../model/grids'
import { labelOf, locksFor } from '../model/labels'
import { isRoom } from '../model/room'
import { resizeFromCorner } from '../model/transform'
import { COLOR_PALETTE, DEFAULT_WALL_THICKNESS } from '../model/types'
import type { LabelDef, Shape } from '../model/types'
import { formatCm } from '../model/format'
import { useLayoutStore } from '../state/layoutStore'
import { LabelSection } from './LabelSection'
import { fieldCommit } from './numberField'

const NO_LABELS: LabelDef[] = []

interface NumberFieldProps {
  label: string
  unit: string
  value: number
  /** Smallest value allowed; smaller entries are raised to it. */
  min?: number
  /** Name of the label that sets this value. The box is then read-only. */
  lockedBy?: string
  /** Applies the value. Returning false means it was refused, and the box goes back. */
  onCommit(value: number): boolean
}

/**
 * A number box that applies on Enter or when it loses focus, and reverts on Escape or bad input.
 * Give it a key that changes with the value so it starts afresh when the shape changes.
 */
function NumberField({ label, unit, value, min, lockedBy, onCommit }: NumberFieldProps) {
  const [text, setText] = useState(formatCm(value))
  // Set by Escape so the blur it causes does not apply the text being abandoned.
  const reverting = useRef(false)

  const commit = () => {
    if (reverting.current) {
      reverting.current = false
      return
    }
    // Nothing is committed unless the text was actually edited into a valid number.
    const parsed = fieldCommit(text, value, min)
    if (parsed === null) {
      setText(formatCm(value))
      return
    }
    setText(formatCm(parsed))
    if (!onCommit(parsed)) setText(formatCm(value))
  }

  useOnUnmount(() => {
    const parsed = fieldCommit(text, value, min)
    if (parsed !== null) onCommit(parsed)
  })

  if (lockedBy !== undefined) {
    return (
      <label className="field locked" title={`Set by label ${lockedBy}. Remove the label to change it.`}>
        <span>{label}</span>
        <input type="text" value={formatCm(value)} readOnly aria-readonly="true" />
        <span className="unit">{unit}</span>
        <span className="from">from {lockedBy}</span>
      </label>
    )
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
            reverting.current = true
            setText(formatCm(value))
            e.currentTarget.blur()
          }
        }}
      />
      <span className="unit">{unit}</span>
    </label>
  )
}

/**
 * Which grid the selected shapes are on, as a dropdown. Choosing another moves them there;
 * they keep their height above their grid and leave the selection, being no longer in view.
 */
function GridField({ shapes }: { shapes: Shape[] }) {
  const doc = useLayoutStore((s) => s.doc)
  return (
    <label className="field">
      <span>Grid</span>
      <select
        className="wide"
        value={gridIdOf(shapes[0])}
        onChange={(e) => {
          useLayoutStore.getState().moveToGrid(
            shapes.map((sh) => sh.id),
            e.target.value,
          )
          // Hand the keyboard back to the canvas.
          e.target.blur()
        }}
      >
        {allGrids(doc).map((grid) => (
          <option key={grid.id} value={grid.id}>
            {grid.name} · {formatCm(grid.height)} cm
          </option>
        ))}
      </select>
    </label>
  )
}

/**
 * Makes a grid at the top of the shape and switches to it, so the next shapes land on top.
 * The grid follows the shape's height from then on. A shape that already has one just goes to it.
 */
function BuildOnTop({ shape }: { shape: Shape }) {
  const hasTop = useLayoutStore((s) => gridOn(s.doc, shape.id) !== undefined)
  return (
    <button
      type="button"
      className="label-open build-on-top"
      title="Make a grid at the top of this shape and build on it (T). It follows the shape's height."
      onClick={() => useLayoutStore.getState().buildOnTop(shape.id)}
    >
      {hasTop ? 'Go to its top grid' : 'Build on top'} <kbd>T</kbd>
    </button>
  )
}

function ShapeFields({ shape }: { shape: Shape }) {
  const updateShapes = useLayoutStore((s) => s.updateShapes)
  const labels = useLayoutStore((s) => s.doc.labels) ?? NO_LABELS
  const patch = (changes: Partial<Shape>) => updateShapes({ [shape.id]: changes })
  const size = bounds(shape.footprint)
  const label = labelOf(shape, labels)
  const locks = locksFor(label)
  const lockedBy = (locked: boolean) => (locked ? label?.name : undefined)
  const [name, setName] = useState(shape.name ?? '')
  const revertingName = useRef(false)
  const commitName = () => {
    if (name !== (shape.name ?? '')) patch({ name: name.trim() || undefined })
  }
  useOnUnmount(commitName)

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
            if (revertingName.current) revertingName.current = false
            else commitName()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') {
              revertingName.current = true
              setName(shape.name ?? '')
              e.currentTarget.blur()
            }
          }}
        />
      </label>
      <NumberField
        key={`w${size.width}`}
        label="Width"
        unit="cm"
        value={size.width}
        min={1}
        lockedBy={lockedBy(locks.width)}
        onCommit={(width) => patch(resizeFromCorner(shape, width, size.height))}
      />
      <NumberField
        key={`d${size.height}`}
        label="Depth"
        unit="cm"
        value={size.height}
        min={1}
        lockedBy={lockedBy(locks.depth)}
        onCommit={(depth) => patch(resizeFromCorner(shape, size.width, depth))}
      />
      <NumberField
        key={`r${shape.rotation}`}
        label="Rotation"
        unit="°"
        value={shape.rotation}
        onCommit={(rotation) => patch({ rotation: ((rotation % 360) + 360) % 360 })}
      />
      <NumberField
        key={`h${shape.height}`}
        label="Height"
        unit="cm"
        value={shape.height}
        min={1}
        lockedBy={lockedBy(locks.height)}
        onCommit={(height) => patch({ height })}
      />
      {isRoom(shape) && (
        <NumberField
          key={`t${shape.room?.wallThickness}`}
          label="Wall"
          unit="cm"
          value={shape.room?.wallThickness ?? DEFAULT_WALL_THICKNESS}
          min={1}
          onCommit={(wallThickness) => patch({ room: { wallThickness } })}
        />
      )}
      <NumberField
        key={`e${shape.elevation}`}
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
  ['L', 'Labels for the selection'],
  ['G', 'Grids: levels to build on'],
  ['T', 'Build on top of the selected shape'],
  ['PgUp', 'Grid above. PgDn: grid below'],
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
  const selected = shapes.filter((sh) => selection.includes(sh.id))

  return (
    <aside className="inspector">
      {shape ? (
        <>
          <h2>Shape</h2>
          {/* The key resets the fields' typed text when another shape is picked or it is renamed. */}
          <ShapeFields key={`${shape.id}:${shape.name ?? ''}`} shape={shape} />
          <GridField shapes={selected} />
          <BuildOnTop shape={shape} />
          <LabelSection shapes={selected} />
        </>
      ) : selection.length > 1 ? (
        <>
          <h2>Selection</h2>
          <p className="dim">{selection.length} shapes selected</p>
          <GridField shapes={selected} />
          <LabelSection shapes={selected} />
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
