import { useState } from 'react'
import { useOnUnmount } from '../hooks/useOnUnmount'
import { formatCm } from '../model/format'
import { bounds } from '../model/geometry'
import { allRooms, commonLabel, isShapeLabel, labelSummary } from '../model/labels'
import type { LabelChanges } from '../model/labels'
import type { LabelDef, Shape } from '../model/types'
import { useLayoutStore } from '../state/layoutStore'
import { parseNumber } from './numberField'

const NO_LABELS: LabelDef[] = []
const store = () => useLayoutStore.getState()

type Measure = 'width' | 'depth' | 'height'
const MEASURES: [Measure, string][] = [
  ['width', 'Width'],
  ['depth', 'Depth'],
  ['height', 'Height'],
]

/** A label's width, depth or height as it stands. A shape label's width and depth are its outline's. */
function measureOf(label: LabelDef, key: Measure): number | undefined {
  if (key === 'height') return label.height
  if (label.footprint) {
    const size = bounds(label.footprint)
    return key === 'width' ? size.width : size.height
  }
  return label[key]
}

interface EditFieldProps {
  label: string
  unit?: string
  initial: string
  /** Applies the text. Returning false means it was refused and the box goes back. */
  onCommit(text: string): boolean
}

/** A text box in the pop-out: applies on Enter or when it loses focus, reverts on Escape. */
function EditField({ label, unit, initial, onCommit }: EditFieldProps) {
  const [text, setText] = useState(initial)
  const commit = () => {
    if (text.trim() === initial) return
    if (!onCommit(text)) setText(initial)
  }
  // Closing the pop-out by clicking outside removes the box before it loses focus, so what was
  // typed is applied here instead. Applying the same text twice changes nothing the second time.
  useOnUnmount(() => {
    if (text.trim() !== initial) onCommit(text)
  })
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="text"
        className={unit ? undefined : 'wide'}
        inputMode={unit ? 'decimal' : undefined}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            setText(initial)
            // Leave the box without applying; the pop-out stays open.
            e.stopPropagation()
            const input = e.currentTarget
            setTimeout(() => input.blur())
          }
        }}
      />
      {unit && <span className="unit">{unit}</span>}
    </label>
  )
}

/** The name and numbers of one label, opened in place for editing. */
function LabelEditor({ label }: { label: LabelDef }) {
  const shapeLabel = isShapeLabel(label)
  const change = (changes: LabelChanges) => store().updateLabel(label.id, changes)

  const commitMeasure = (key: Measure, text: string): boolean => {
    if (text.trim() === '') {
      // A shape label needs all three; a measurement label may drop one.
      return shapeLabel ? false : change({ [key]: null })
    }
    const value = parseNumber(text, 1)
    if (value === null) return false
    return change({ [key]: value })
  }

  return (
    <div className="label-editor">
      <EditField
        key={`n${label.name}`}
        label="Name"
        initial={label.name}
        onCommit={(text) => change({ name: text })}
      />
      {MEASURES.map(([key, title]) => {
        const value = measureOf(label, key)
        const initial = value === undefined ? '' : formatCm(value)
        return (
          <EditField
            key={`${key}${initial}`}
            label={title}
            unit="cm"
            initial={initial}
            onCommit={(text) => commitMeasure(key, text)}
          />
        )
      })}
      {!shapeLabel && <p className="dim note">Leave a box empty to leave that value alone.</p>}
    </div>
  )
}

interface LabelRowProps {
  label: LabelDef
  marked: boolean
  ids: string[]
  /** The one selected shape, when exactly one is selected. */
  only: Shape | undefined
}

function LabelRow({ label, marked, ids, only }: LabelRowProps) {
  const [editing, setEditing] = useState(false)
  return (
    <li>
      <div className="label-row">
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={marked}
          className={marked ? 'pick on' : 'pick'}
          onClick={() => store().assignLabel(ids, marked ? null : label.id)}
        >
          <span className="mark" aria-hidden="true">
            {marked ? '✓' : ''}
          </span>
          <span className="label-name">{label.name}</span>
          <span className="dim">{labelSummary(label)}</span>
        </button>
        {isShapeLabel(label) && only && (
          <button
            type="button"
            className="mini"
            title="Redefine from this shape: the label takes the selected shape's outline and height"
            aria-label={`Redefine ${label.name} from this shape`}
            onClick={() => store().redefineLabel(label.id, only.id)}
          >
            ⟳
          </button>
        )}
        <button
          type="button"
          className={editing ? 'mini on' : 'mini'}
          title="Edit label"
          aria-label={`Edit ${label.name}`}
          aria-expanded={editing}
          onClick={() => setEditing(!editing)}
        >
          ✎
        </button>
        <button
          type="button"
          className="mini"
          title="Delete label"
          aria-label={`Delete ${label.name}`}
          onClick={() => store().deleteLabel(label.id)}
        >
          🗑
        </button>
      </div>
      {editing && <LabelEditor label={label} />}
    </li>
  )
}

/** Makes a shape label from the one selected shape. */
function NewFromShape({ shape }: { shape: Shape }) {
  const [name, setName] = useState('')
  const make = () => {
    const made = store().addLabel(
      { name, footprint: shape.footprint, height: shape.height },
      [shape.id],
    )
    if (made) setName('')
  }
  return (
    <form
      className="label-new"
      onSubmit={(e) => {
        e.preventDefault()
        make()
      }}
    >
      <h3>New label from this shape</h3>
      <div className="label-new-row">
        <input
          type="text"
          placeholder="Name"
          aria-label="Name of the new shape label"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit">Make</button>
      </div>
    </form>
  )
}

/** Makes a measurement label and gives it to the selection. */
function NewMeasurement({ ids }: { ids: string[] }) {
  const [name, setName] = useState('')
  const [values, setValues] = useState<Record<Measure, string>>({ width: '', depth: '', height: '' })
  const make = () => {
    const label: { name: string } & Partial<Record<Measure, number>> = { name }
    for (const [key] of MEASURES) {
      if (values[key].trim() === '') continue
      const value = Number(values[key])
      if (!Number.isFinite(value) || value < 1) {
        store().showMessage('Label measurements must be at least 1 cm.')
        return
      }
      label[key] = value
    }
    if (store().addLabel(label, ids)) {
      setName('')
      setValues({ width: '', depth: '', height: '' })
    }
  }
  return (
    <form
      className="label-new"
      onSubmit={(e) => {
        e.preventDefault()
        make()
      }}
    >
      <h3>New measurement label</h3>
      <div className="label-new-row">
        <input
          type="text"
          placeholder="Name"
          aria-label="Name of the new measurement label"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit">Make</button>
      </div>
      <div className="label-new-row three">
        {MEASURES.map(([key, title]) => (
          <input
            key={key}
            type="text"
            inputMode="decimal"
            placeholder={`${title} cm`}
            aria-label={`${title} in cm`}
            value={values[key]}
            onChange={(e) => setValues({ ...values, [key]: e.target.value })}
          />
        ))}
      </div>
    </form>
  )
}

/**
 * The Labels pop-out. It opens beside the side panel for the selected shapes and assigns,
 * removes, creates, edits and deletes labels. Room is always listed first.
 */
export function LabelMenu() {
  const open = useLayoutStore((s) => s.labelMenuOpen)
  const selection = useLayoutStore((s) => s.selection)
  const shapes = useLayoutStore((s) => s.doc.shapes)
  const labels = useLayoutStore((s) => s.doc.labels) ?? NO_LABELS
  const selected = shapes.filter((sh) => selection.includes(sh.id))
  if (!open || selected.length === 0) return null

  const ids = selected.map((sh) => sh.id)
  const rooms = allRooms(selected)
  const worn = commonLabel(selected)
  const only = selected.length === 1 ? selected[0] : undefined

  return (
    <>
      <div className="menu-backdrop" onMouseDown={() => store().closeLabelMenu()} />
      <div className="label-menu" role="dialog" aria-label="Labels">
        <h2>
          Labels
          <span className="dim">
            {selected.length === 1 ? '1 shape' : `${selected.length} shapes`}
          </span>
        </h2>
        <ul role="menu">
          <li>
            <div className="label-row">
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={rooms}
                className={rooms ? 'pick on' : 'pick'}
                onClick={() => store().setRoom(ids, !rooms)}
              >
                <span className="mark" aria-hidden="true">
                  {rooms ? '✓' : ''}
                </span>
                <span className="label-name">Room</span>
                <span className="dim">walls, floor, ceiling</span>
              </button>
            </div>
          </li>
          {labels.map((label) => (
            <LabelRow key={label.id} label={label} marked={worn === label.id} ids={ids} only={only} />
          ))}
        </ul>
        {only && <NewFromShape shape={only} />}
        <NewMeasurement ids={ids} />
      </div>
    </>
  )
}
