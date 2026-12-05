import { useEffect, useRef, useState } from 'react'
import { bounds, toWorld } from '../model/geometry'
import { activeGrid } from '../model/grids'
import type { Shape, Vec2 } from '../model/types'
import { useLayoutStore } from '../state/layoutStore'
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

  const shapes = useLayoutStore((s) => s.doc.shapes)
  const selection = useLayoutStore((s) => s.selection)
  const ceilings = useLayoutStore((s) => s.ceilings)
  const activeHeight = useLayoutStore((s) => activeGrid(s.doc).height)
  const mode = useLayoutStore((s) => s.view3d)
  const frameToken = useLayoutStore((s) => s.frameToken)
  const selecting = useLayoutStore((s) => s.tool === 'select')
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
      shapes: state.doc.shapes,
      selection: state.selection,
      ceilings: state.ceilings,
      activeHeight: activeGrid(state.doc).height,
      arrow: arrowFor(state.doc.shapes, state.selection, state.tool === 'select'),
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
      <div className="view3d-host" ref={hostRef}>
        {failed ? (
          <p className="view3d-note">This browser could not start 3D graphics.</p>
        ) : (
          <canvas ref={canvasRef} />
        )}
        {readout && (
          <div className="view3d-readout" style={{ left: readout.at[0], top: readout.at[1] }}>
            {readout.text}
          </div>
        )}
      </div>
      <p className="view3d-help">
        {selecting
          ? 'Click to select · drag a selected shape to move it · drag the arrow to lift · drag elsewhere to orbit'
          : 'Drag to orbit · right-drag to pan · wheel to zoom · V to select in 3D'}
      </p>
    </section>
  )
}
