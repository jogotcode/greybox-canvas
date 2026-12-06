import { useEffect, useRef, useState } from 'react'
import { useOnCancel } from '../hooks/useOnCancel'
import { bounds, toWorld } from '../model/geometry'
import { activeGrid } from '../model/grids'
import { PRESETS, presetById } from '../model/presets'
import type { Preset } from '../model/presets'
import type { Shape, Vec2 } from '../model/types'
import { useLayoutStore } from '../state/layoutStore'
import type { LayoutState } from '../state/layoutStore'
import { visibleShapes } from '../model/zones'

/**
 * The visible shapes, kept as the same list while it holds the same shapes, so the view does not
 * redraw for nothing: with a zone hidden, visibleShapes makes a new filtered list on every call.
 */
let lastVisible: ReturnType<typeof visibleShapes> = []
function useShallowVisible(state: LayoutState) {
  const next = visibleShapes(state.doc)
  if (next.length === lastVisible.length && next.every((sh, i) => sh === lastVisible[i])) {
    return lastVisible
  }
  lastVisible = next
  return next
}
import { PresetIcon } from '../ui/ShapeMenu'
import { LevelView } from './LevelView'
import { useEditing } from './useEditing'

/**
 * Where the lift arrow stands for a selection: over the middle of it, on its top. There is no
 * arrow with nothing selected, or with a tool other than Select, which is the only one that
 * edits in 3D.
 */
function arrowFor(
  shapes: Shape[],
  selection: string[],
  selecting: boolean,
): { at: Vec2; height: number } | null {
  if (!selecting || selection.length === 0) return null
  const chosen = shapes.filter((sh) => selection.includes(sh.id))
  if (chosen.length === 0) return null
  return {
    at: bounds(chosen.flatMap((sh) => toWorld(sh))).center,
    height: Math.max(...chosen.map((sh) => sh.elevation + sh.height)),
  }
}

/**
 * The 3D view: a small header and the canvas the level is drawn on. It is the same component
 * whether it is docked beside the 2D canvas or shown in the pop-out window; the header offers
 * whichever of Pop out and Dock makes sense. It is the default export so that this file, and
 * three.js with it, can be loaded only when the view is first opened.
 */
export default function View3D() {
  const hostRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const viewRef = useRef<LevelView | null>(null)
  const [failed, setFailed] = useState(false)

  // Shapes in hidden zones are not drawn, picked or framed.
  const shapes = useLayoutStore(useShallowVisible)
  const selection = useLayoutStore((s) => s.selection)
  const ceilings = useLayoutStore((s) => s.ceilings)
  const activeHeight = useLayoutStore((s) => activeGrid(s.doc).height)
  const mode = useLayoutStore((s) => s.view3d)
  const frameToken = useLayoutStore((s) => s.frameToken)
  const tool = useLayoutStore((s) => s.tool)
  const selecting = tool === 'select'
  const placing = tool === 'shape'
  const spaceHeld = useLayoutStore((s) => s.spaceHeld)
  const activePreset = useLayoutStore((s) => s.activePreset)
  /** Where the list of shapes is open, in this window's pixels; null when it is closed. */
  const [listAt, setListAt] = useState<Vec2 | null>(null)
  useOnCancel(() => setListAt(null))
  const store = () => useLayoutStore.getState()
  const { readout } = useEditing(
    () => viewRef.current,
    () => canvasRef.current,
  )

  // Start the view once the canvas exists, and keep it the size of the space it is shown in.
  useEffect(() => {
    const canvas = canvasRef.current
    const host = hostRef.current
    if (!canvas || !host) return
    let view: LevelView
    try {
      view = new LevelView(canvas)
    } catch {
      // No 3D graphics here: an old browser, or graphics switched off. Say so once this
      // effect has finished.
      queueMicrotask(() => setFailed(true))
      return
    }
    viewRef.current = view
    const win = canvas.ownerDocument.defaultView ?? window
    const fit = () => view.resize(host.clientWidth, host.clientHeight)
    const observer = new win.ResizeObserver(fit)
    observer.observe(host)
    fit()
    const state = useLayoutStore.getState()
    view.update({
      shapes: visibleShapes(state.doc),
      selection: state.selection,
      ceilings: state.ceilings,
      activeHeight: activeGrid(state.doc).height,
      arrow: arrowFor(visibleShapes(state.doc), state.selection, state.tool === 'select'),
    })
    return () => {
      observer.disconnect()
      view.dispose()
      viewRef.current = null
    }
  }, [])

  useEffect(() => {
    viewRef.current?.update({
      shapes,
      selection,
      ceilings,
      activeHeight,
      arrow: arrowFor(shapes, selection, selecting),
    })
  }, [shapes, selection, ceilings, activeHeight, selecting])

  // The mark of what a click would place belongs to the Shape tool with Space up. When either
  // changes by a key, the pointer may not move again to clear it.
  useEffect(() => {
    if (!placing || spaceHeld) {
      viewRef.current?.setOutline(null)
      viewRef.current?.setFaceOutline(null)
    }
  }, [placing, spaceHeld])

  const pickPreset = (preset: Preset) => {
    store().setActivePreset(preset.id)
    store().setTool('shape')
    setListAt(null)
  }

  // The first value is where the token happened to be; only a later bump is a request.
  const firstToken = useRef(frameToken)
  useEffect(() => {
    if (frameToken === firstToken.current) return
    firstToken.current = frameToken
    viewRef.current?.frameAll()
  }, [frameToken])

  const docked = mode === 'docked'

  return (
    <section
      className="view3d"
      aria-label="3D view"
      onMouseEnter={() => docked && store().setPointerIn3d(true)}
      onMouseLeave={() => store().setPointerIn3d(false)}
    >
      <header className="view3d-head">
        <h2>3D</h2>
        <label className="view3d-check" title="Show the ceilings of rooms">
          <input
            type="checkbox"
            checked={ceilings}
            onChange={(e) => {
              store().setCeilings(e.target.checked)
              e.target.blur()
            }}
          />
          Ceilings
        </label>
        <button
          type="button"
          title="Put the whole level back in view (F)"
          onClick={(e) => {
            store().frameAll()
            e.currentTarget.blur()
          }}
        >
          Frame all
        </button>
        <button
          type="button"
          className="view3d-shape"
          aria-pressed={placing}
          aria-haspopup="menu"
          title="Place shapes in 3D (R)"
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect()
            // Kept inside the window the view is in, which may be a narrow pop-out.
            const width = e.currentTarget.ownerDocument.defaultView?.innerWidth ?? Infinity
            setListAt(listAt ? null : [Math.max(0, Math.min(box.left, width - 190)), box.bottom + 4])
            e.currentTarget.blur()
          }}
        >
          {presetById(activePreset).label} ▾
        </button>
        <span className="view3d-gap" />
        {docked ? (
          <button
            type="button"
            title="Move the 3D view into its own window, for a second screen"
            onClick={() => store().setView3d('popped')}
          >
            Pop out
          </button>
        ) : (
          <button
            type="button"
            title="Bring the 3D view back beside the 2D canvas"
            onClick={() => store().setView3d('docked')}
          >
            Dock
          </button>
        )}
        <button
          type="button"
          title={docked ? 'Close the 3D view (3)' : 'Close the 3D view'}
          aria-label="Close the 3D view"
          onClick={() => store().setView3d('closed')}
        >
          ✕
        </button>
      </header>
      {listAt && (
        <>
          <div
            className="menu-backdrop"
            onMouseDown={() => setListAt(null)}
            onContextMenu={(e) => {
              e.preventDefault()
              setListAt(null)
            }}
          />
          <ul
            className="shape-menu"
            role="menu"
            aria-label="Shapes"
            style={{ left: listAt[0], top: listAt[1] }}
          >
            {PRESETS.map((preset) => (
              <li key={preset.id} role="none">
                <button
                  type="button"
                  role="menuitem"
                  className={preset.id === activePreset ? 'active' : undefined}
                  onClick={() => pickPreset(preset)}
                >
                  <PresetIcon preset={preset} />
                  {preset.label}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <div
        className={`view3d-host${spaceHeld ? ' orbiting' : placing ? ' placing' : ''}`}
        ref={hostRef}
      >
        {failed ? (
          <p className="view3d-note">This browser could not start 3D graphics.</p>
        ) : (
          <canvas ref={canvasRef} />
        )}
        {readout && (
          <div
            className={readout.flip ? 'view3d-readout flip' : 'view3d-readout'}
            style={{ left: readout.at[0], top: readout.at[1] }}
          >
            {readout.text}
          </div>
        )}
      </div>
      <p className="view3d-help">
        {selecting
          ? 'Click to select · drag a selected shape to move it · drag the arrow to lift · drag elsewhere to orbit'
          : placing
            ? 'Click to place · drag to draw · Alt for any size · Space+drag to orbit · right-drag to pan'
            : 'Drag to orbit · right-drag to pan · wheel to zoom · V to select in 3D'}
      </p>
    </section>
  )
}
