import { Suspense, lazy } from 'react'
import { useLayoutStore } from '../state/layoutStore'
import { splitAt } from '../state/view3dPrefs'
import { View3DBoundary } from './View3DBoundary'

// three.js and everything that draws with it are in this one lazily loaded piece, so the 2D
// editor starts exactly as fast as before and pays nothing while the 3D view is closed.
const View3D = lazy(() => import('../view3d/View3D'))

interface View3DDockProps {
  /** True when the 2D canvas and the 3D view are one above the other, false when side by side. */
  stacked: boolean
  /** The element the two share, which the divider is dragged across. */
  area: () => HTMLElement | null
}

/**
 * The docked 3D view: a divider that can be dragged, then the view itself. It renders nothing
 * unless the view is docked.
 */
export function View3DDock({ stacked, area }: View3DDockProps) {
  const mode = useLayoutStore((s) => s.view3d)
  const split = useLayoutStore((s) => s.split)
  if (mode !== 'docked') return null

  const startDrag = (e: React.MouseEvent) => {
    e.preventDefault()
    const move = (event: MouseEvent) => {
      const box = area()?.getBoundingClientRect()
      if (!box) return
      useLayoutStore
        .getState()
        .setSplit(
          stacked
            ? splitAt(box.top, box.height, event.clientY)
            : splitAt(box.left, box.width, event.clientX),
        )
    }
    const stop = () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', stop)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', stop)
  }

  return (
    <>
      <div
        className="dock-divider"
        role="separator"
        aria-orientation={stacked ? 'horizontal' : 'vertical'}
        title="Drag to share the space between the 2D canvas and the 3D view"
        onMouseDown={startDrag}
      />
      <div className="view3d-dock" style={{ flexBasis: `${split * 100}%` }}>
        <View3DBoundary>
          <Suspense fallback={<p className="view3d-note">Loading the 3D view…</p>}>
            <View3D />
          </Suspense>
        </View3DBoundary>
      </div>
    </>
  )
}
