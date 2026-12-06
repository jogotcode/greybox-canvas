import { useRef, useState } from 'react'
import { useOnUnmount } from '../hooks/useOnUnmount'
import { bounds } from '../model/geometry'
import {
  activeGrid,
  baseGridOf,
  gridChoices,
  gridIdOf,
  gridOn,
  isRelative,
  shapesOn,
  supportName,
} from '../model/grids'
import { labelOf, locksFor } from '../model/labels'
import { isRoom } from '../model/room'
import { resizeFromCorner } from '../model/transform'
import { COLOR_PALETTE, DEFAULT_WALL_THICKNESS } from '../model/types'
import type { GridDef, LabelDef, Shape } from '../model/types'
import { formatCm } from '../model/format'
import { allZones, zoneIdOf } from '../model/zones'
import { useLayoutStore } from '../state/layoutStore'
import { EditField } from './EditField'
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
  // World grids and relative grids are offered apart, and a grid that would be refused, such as
  // a shape's own top, is not offered at all.
  const choices = gridChoices(
    doc,
    shapes.map((sh) => sh.id),
  )
  const option = (grid: GridDef) => (
    <option key={grid.id} value={grid.id}>
      {grid.name} · {formatCm(grid.height)} cm
    </option>
  )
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
        {choices.world.map(option)}
        {choices.relative.length > 0 && (
          <optgroup label="On top of a shape">{choices.relative.map(option)}</optgroup>
        )}
      </select>
    </label>
  )
}

/**
 * Which zone the selected shapes are in, as a dropdown: "Mixed" when they differ. Choosing one
 * moves them all into it, as one undo step.
 */
function ZoneField({ shapes }: { shapes: Shape[] }) {
  const doc = useLayoutStore((s) => s.doc)
  const ids = new Set(shapes.map((sh) => zoneIdOf(sh)))
  const value = ids.size === 1 ? [...ids][0] : 'mixed'
  return (
    <label className="field">
      <span>Zone</span>
      <select
        className="wide"
        value={value}
        onChange={(e) => {
          if (e.target.value === 'mixed') return
          useLayoutStore.getState().moveToZone(
            shapes.map((sh) => sh.id),
            e.target.value,
          )
          // Hand the keyboard back to the canvas.
          e.target.blur()
        }}
      >
        {value === 'mixed' && (
          <option value="mixed" disabled>
            Mixed
          </option>
        )}
        {allZones(doc).map((zone) => (
          <option key={zone.id} value={zone.id}>
            {zone.name}
          </option>
        ))}
      </select>
    </label>
  )
}

/**
 * The selected shape's relative grid: the grid on top of it that follows its height. A relative
 * grid belongs to its shape, so it is made, renamed, visited and deleted here, and is not in the
 * list of world grids.
 */
function RelativeGridSection({ shape }: { shape: Shape }) {
  const doc = useLayoutStore((s) => s.doc)
  const grid = gridOn(doc, shape.id)
  const store = () => useLayoutStore.getState()
  const count = grid ? shapesOn(doc, grid.id).length : 0
  return (
    <section className="label-section">
      <div className="label-head">
        <h2>Relative grid</h2>
      </div>
      {grid ? (
        <>
          <EditField
            key={`n${grid.name}`}
            label="Name"
            initial={grid.name}
            onCommit={(text) => store().updateGrid(grid.id, { name: text })}
          />
          <label className="field locked" title="A relative grid sits at the top of its shape.">
            <span>Height</span>
            <input type="text" value={formatCm(grid.height)} readOnly aria-readonly="true" />
            <span className="unit">cm</span>
            <span className="from">follows this shape's top</span>
          </label>
          <p className="dim note">
            {count} {count === 1 ? 'shape' : 'shapes'} on it
          </p>
          <div className="button-row">
            <button
              type="button"
              className="label-open"
              title="Switch to this grid and build on top of the shape (T)"
              onClick={() => store().setActiveGrid(grid.id)}
            >
              Go to <kbd>T</kbd>
            </button>
            <button
              type="button"
              className="label-open"
              title="Delete this grid and every shape on it. The shape underneath stays."
              onClick={() => store().deleteGrid(grid.id)}
            >
              Delete
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          className="label-open build-on-top"
          title="Make a grid at the top of this shape and build on it (T). It follows the shape's height."
          onClick={() => store().buildOnTop(shape.id)}
        >
          Build on top <kbd>T</kbd>
        </button>
      )}
    </section>
  )
}

/**
 * Shown with nothing selected while a relative grid is active: which shape is being built on,
 * and the way back to it. The shape itself is dimmed and cannot be selected from here, and
 * several shapes may share its name, so Back goes to its grid and selects it: its properties,
 * where this relative grid is renamed and deleted, are then what the panel shows.
 */
function BuildingOn() {
  const doc = useLayoutStore((s) => s.doc)
  const grid = activeGrid(doc)
  if (!isRelative(grid)) return null
  const base = baseGridOf(doc, grid)
  return (
    <section className="building-on">
      <h2>Building on</h2>
      <p className="building-on-name">{supportName(doc, grid)}</p>
      <p className="dim note">
        {grid.name} · {formatCm(grid.height)} cm
      </p>
      {base && (
        <button
          type="button"
          className="label-open build-on-top"
          title="Go back to the grid this shape is on and select the shape, to manage its relative grid"
          onClick={() => useLayoutStore.getState().backToSupport()}
        >
          <span className="clip">Back to {supportName(doc, grid)}</span>
        </button>
      )}
    </section>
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
  ['3', '3D view. F frames the level in it'],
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
          <ZoneField shapes={selected} />
          <RelativeGridSection shape={shape} />
          <LabelSection shapes={selected} />
        </>
      ) : selection.length > 1 ? (
        <>
          <h2>Selection</h2>
          <p className="dim">{selection.length} shapes selected</p>
          <GridField shapes={selected} />
          <ZoneField shapes={selected} />
          <LabelSection shapes={selected} />
        </>
      ) : (
        <>
          <BuildingOn />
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
