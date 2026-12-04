import { useState } from 'react'
import { formatCm } from '../model/format'
import {
  GROUND_ID,
  activeGrid,
  allGrids,
  defaultNewHeight,
  nextLevelName,
  shapesOn,
} from '../model/grids'
import { docGrids } from '../model/types'
import type { GridDef, LayoutDocument } from '../model/types'
import { useLayoutStore } from '../state/layoutStore'
import { EditField } from './EditField'

const store = () => useLayoutStore.getState()
const NOT_A_NUMBER = 'A grid height must be a number of cm.'

/** Reads a typed height. Shows why and returns null when it is not a number. */
function readHeight(text: string): number | null {
  const value = Number(text)
  if (text.trim() === '' || !Number.isFinite(value)) {
    store().showMessage(NOT_A_NUMBER)
    return null
  }
  return value
}

interface GridRowProps {
  grid: GridDef
  active: boolean
  /** How many shapes are on this grid. */
  count: number
  /** For a relative grid, what to call the shape it is built on. */
  onName?: string
}

function GridRow({ grid, active, count, onName }: GridRowProps) {
  const [editing, setEditing] = useState(false)
  // Ground is built in: it can be switched to, and nothing else.
  const builtIn = grid.id === GROUND_ID
  return (
    <li>
      <div className="label-row">
        <button
          type="button"
          role="menuitemradio"
          aria-checked={active}
          className={active ? 'pick on' : 'pick'}
          onClick={() => {
            store().setActiveGrid(grid.id)
            store().closeGridMenu()
          }}
        >
          <span className="mark" aria-hidden="true">
            {active ? '✓' : ''}
          </span>
          <span className="label-name">{grid.name}</span>
          <span className="dim">
            {formatCm(grid.height)} cm{onName ? ` · on ${onName}` : ''} · {count}{' '}
            {count === 1 ? 'shape' : 'shapes'}
          </span>
        </button>
        {!builtIn && (
          <>
            <button
              type="button"
              className={editing ? 'mini on' : 'mini'}
              title="Edit grid"
              aria-label={`Edit ${grid.name}`}
              aria-expanded={editing}
              onClick={() => setEditing(!editing)}
            >
              ✎
            </button>
            <button
              type="button"
              className="mini"
              title="Delete grid and every shape on it"
              aria-label={`Delete ${grid.name}`}
              onClick={() => store().deleteGrid(grid.id)}
            >
              🗑
            </button>
          </>
        )}
      </div>
      {editing && !builtIn && (
        <div className="label-editor">
          <EditField
            key={`n${grid.name}`}
            label="Name"
            initial={grid.name}
            onCommit={(text) => store().updateGrid(grid.id, { name: text })}
          />
          {onName ? (
            <p className="dim note">Follows the top of {onName}. Its height cannot be typed.</p>
          ) : (
            <>
              <EditField
                key={`h${grid.height}`}
                label="Height"
                unit="cm"
                initial={formatCm(grid.height)}
                onCommit={(text) => {
                  const height = readHeight(text)
                  return height !== null && store().updateGrid(grid.id, { height })
                }}
              />
              <p className="dim note">Shapes on this grid move with it.</p>
            </>
          )}
        </div>
      )}
    </li>
  )
}

/** What to call the shape a relative grid is built on. Undefined for a plain grid. */
function supportName(doc: LayoutDocument, grid: GridDef): string | undefined {
  if (grid.on === undefined) return undefined
  const name = doc.shapes.find((sh) => sh.id === grid.on)?.name?.trim()
  return name || 'a shape'
}

/** The form that makes a grid. It opens already filled in, so Enter alone makes one. */
function NewGrid({ grids }: { grids: GridDef[] }) {
  const [name, setName] = useState(() => nextLevelName(grids))
  const [height, setHeight] = useState(() => formatCm(defaultNewHeight(grids)))
  const make = () => {
    const value = readHeight(height)
    if (value === null) return
    // The new grid becomes the active one, so the pop-out has done its job.
    if (store().addGrid({ name, height: value })) store().closeGridMenu()
  }
  return (
    <form
      className="label-new"
      onSubmit={(e) => {
        e.preventDefault()
        make()
      }}
    >
      <h3>New grid</h3>
      <div className="label-new-row grid-new">
        <input
          type="text"
          aria-label="Name of the new grid"
          value={name}
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setName(e.target.value)}
        />
        <input
          type="text"
          inputMode="decimal"
          aria-label="Height of the new grid in cm"
          value={height}
          onChange={(e) => setHeight(e.target.value)}
        />
        <span className="unit">cm</span>
        <button type="submit">Make</button>
      </div>
    </form>
  )
}

/** Space kept between the pop-out and the edge of the window, in pixels. */
const EDGE = 8
const WIDTH = 340

/**
 * The pop-out hangs from the left edge of its button. In a narrow window that would push its
 * right side, with the Make, edit and delete buttons, off screen; this slides it back in.
 */
function keepOnScreen(el: HTMLDivElement | null): void {
  const anchor = el?.parentElement
  if (!el || !anchor) return
  const width = Math.min(WIDTH, window.innerWidth - EDGE * 2)
  const anchorLeft = anchor.getBoundingClientRect().left
  const left = Math.max(EDGE, Math.min(anchorLeft, window.innerWidth - EDGE - width))
  el.style.width = `${width}px`
  el.style.left = `${left - anchorLeft}px`
}

/**
 * The Grids pop-out, shown under the Grids button. It lists every grid, highest first, and
 * switches between them, adds, edits and deletes them.
 */
export function GridMenu() {
  const open = useLayoutStore((s) => s.gridMenuOpen)
  const doc = useLayoutStore((s) => s.doc)
  if (!open) return null
  const current = activeGrid(doc).id

  return (
    <>
      <div className="menu-backdrop" onMouseDown={() => store().closeGridMenu()} />
      <div
        className="label-menu grid-menu"
        ref={keepOnScreen}
        role="dialog"
        aria-label="Grids"
        onKeyDown={(e) => {
          // The global shortcuts ignore keys typed in a text box, so Escape is handled here too.
          if (e.key === 'Escape') store().closeGridMenu()
        }}
      >
        <h2>
          Grids
          <span className="dim">highest first</span>
        </h2>
        <ul role="menu">
          {allGrids(doc).map((grid) => (
            <GridRow
              key={grid.id}
              grid={grid}
              active={grid.id === current}
              count={shapesOn(doc, grid.id).length}
              onName={supportName(doc, grid)}
            />
          ))}
        </ul>
        <NewGrid grids={docGrids(doc)} />
      </div>
    </>
  )
}
