import { useState } from 'react'
import { docZones } from '../model/types'
import type { ZoneDef } from '../model/types'
import { WORLD_ID, activeZone, allZones, isHidden, zoneIdOf } from '../model/zones'
import { useLayoutStore } from '../state/layoutStore'
import { EditField } from './EditField'

const store = () => useLayoutStore.getState()

interface ZoneRowProps {
  zone: ZoneDef
  active: boolean
  hidden: boolean
  /** How many shapes are in this zone. */
  count: number
}

function ZoneRow({ zone, active, hidden, count }: ZoneRowProps) {
  const [editing, setEditing] = useState(false)
  // World is built in: it can be made active and hidden, and nothing else.
  const builtIn = zone.id === WORLD_ID
  return (
    <li>
      <div className="label-row">
        <button
          type="button"
          className={hidden ? 'mini eye off' : 'mini eye'}
          aria-pressed={!hidden}
          disabled={active}
          title={
            active
              ? 'The active zone cannot be hidden. Make another zone active first.'
              : hidden
                ? `Show ${zone.name}`
                : `Hide ${zone.name}`
          }
          aria-label={hidden ? `Show ${zone.name}` : `Hide ${zone.name}`}
          onClick={() => store().setZoneHidden(zone.id, !hidden)}
        >
          {hidden ? '◌' : '◉'}
        </button>
        <button
          type="button"
          role="menuitemradio"
          aria-checked={active}
          className={active ? 'pick on' : 'pick'}
          title="Make this the zone new shapes go into"
          onClick={() => store().setActiveZone(zone.id)}
        >
          <span className="mark" aria-hidden="true">
            {active ? '✓' : ''}
          </span>
          <span className={hidden ? 'label-name dim' : 'label-name'}>{zone.name}</span>
          <span className="dim">
            {count} {count === 1 ? 'shape' : 'shapes'}
            {hidden ? ' · hidden' : ''}
          </span>
        </button>
        {!builtIn && (
          <>
            <button
              type="button"
              className={editing ? 'mini on' : 'mini'}
              title="Rename zone"
              aria-label={`Rename ${zone.name}`}
              aria-expanded={editing}
              onClick={() => setEditing(!editing)}
            >
              ✎
            </button>
            <button
              type="button"
              className="mini"
              title="Delete zone; its shapes move to World"
              aria-label={`Delete ${zone.name}`}
              onClick={() => store().deleteZone(zone.id)}
            >
              🗑
            </button>
          </>
        )}
      </div>
      {editing && !builtIn && (
        <div className="label-editor">
          <EditField
            key={`n${zone.name}`}
            label="Name"
            initial={zone.name}
            onCommit={(text) => store().renameZone(zone.id, text)}
          />
        </div>
      )}
    </li>
  )
}

/** The form that makes a zone. The new zone becomes the active one. */
function NewZone() {
  const [name, setName] = useState('')
  return (
    <form
      className="label-new"
      onSubmit={(e) => {
        e.preventDefault()
        if (store().addZone(name)) setName('')
      }}
    >
      <h3>New zone</h3>
      <div className="label-new-row">
        <input
          type="text"
          aria-label="Name of the new zone"
          placeholder="Hallway, Boss arena…"
          value={name}
          autoFocus
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit">Make</button>
      </div>
    </form>
  )
}

/** Space kept between the pop-out and the edge of the window, in pixels. */
const EDGE = 8
const WIDTH = 340

/** Slides the pop-out back in when its button sits near the right edge of a narrow window. */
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
 * The Zones pop-out, shown under the Zones button. It lists World and the zones, each with an eye
 * to hide or show it, makes one active, adds, renames and deletes them. Each zone is meant to
 * become a Data Layer in Unreal.
 */
export function ZoneMenu() {
  const open = useLayoutStore((s) => s.zoneMenuOpen)
  const doc = useLayoutStore((s) => s.doc)
  if (!open) return null
  const current = activeZone(doc).id
  const counts = new Map<string, number>()
  for (const shape of doc.shapes) {
    const id = zoneIdOf(shape)
    counts.set(id, (counts.get(id) ?? 0) + 1)
  }

  return (
    <>
      <div className="menu-backdrop" onMouseDown={() => store().closeZoneMenu()} />
      <div
        className="label-menu zone-menu"
        ref={keepOnScreen}
        role="dialog"
        aria-label="Zones"
        onKeyDown={(e) => {
          // The global shortcuts ignore keys typed in a text box, so Escape is handled here too.
          if (e.key === 'Escape') store().closeZoneMenu()
        }}
      >
        <h2>
          Zones
          <span className="dim">each a Data Layer in Unreal</span>
        </h2>
        <ul role="menu">
          {allZones(doc).map((zone) => (
            <ZoneRow
              key={zone.id}
              zone={zone}
              active={zone.id === current}
              hidden={isHidden(doc, zone.id)}
              count={counts.get(zone.id) ?? 0}
            />
          ))}
        </ul>
        {docZones(doc).length === 0 && (
          <p className="dim note">
            Every shape is in World. Make a zone for an area of the level; new shapes go into the
            active zone.
          </p>
        )}
        <NewZone />
      </div>
    </>
  )
}
