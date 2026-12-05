import { Suspense, lazy, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  addAppWindow,
  handleAppBlur,
  handlePopOutShortcut,
  handleSpaceKey,
} from '../hooks/shortcuts'
import { useLayoutStore } from '../state/layoutStore'
import { View3DBoundary } from './View3DBoundary'

const View3D = lazy(() => import('../view3d/View3D'))

const BLOCKED = 'The browser blocked the 3D window. Allow pop-ups for this page to use it.'

/**
 * The 3D view in a browser window of its own, for a second screen. The window is opened and
 * owned by this one, and the view is drawn into it from here, so there is still one layout, one
 * selection and one undo history: the two windows cannot disagree. It renders nothing unless the
 * view is popped out.
 */
export function View3DWindow() {
  const mode = useLayoutStore((s) => s.view3d)
  const [host, setHost] = useState<HTMLElement | null>(null)

  useEffect(() => {
    if (mode !== 'popped') return
    const store = () => useLayoutStore.getState()
    const popup = window.open('', 'greybox-canvas-3d', 'popup,width=960,height=720')
    if (!popup) {
      store().setView3d('docked')
      store().showMessage(BLOCKED)
      return
    }

    // The window may be one left over from before; start it clean either way.
    const doc = popup.document
    doc.head.replaceChildren()
    doc.body.replaceChildren()
    for (const node of document.head.querySelectorAll('style, link[rel="stylesheet"]')) {
      doc.head.appendChild(node.cloneNode(true))
    }
    // After the head is cleared, or the title would be cleared with it.
    doc.title = 'Greybox Canvas 3D'
    const root = doc.createElement('div')
    root.className = 'view3d-window'
    doc.body.appendChild(root)

    // Closing the window with its own close button closes the view. Closing it from here,
    // because the view was docked or closed in the app, must not report back a second time.
    let closedFromHere = false
    const onWindowGone = () => {
      if (!closedFromHere && store().view3d === 'popped') store().setView3d('closed')
    }
    // This window's keys act on the selection as the main window's do. Whether a mouse
    // button is held is tracked here too, so a key pressed mid-drag is ignored.
    let pointerDown = false
    const onMouseDown = () => {
      pointerDown = true
    }
    const onMouseUp = (event: MouseEvent) => {
      pointerDown = event.buttons !== 0
    }
    const onKey = (event: KeyboardEvent) => {
      handleSpaceKey(event)
      handlePopOutShortcut(event, { pointerDown })
    }
    const onKeyUp = (event: KeyboardEvent) => {
      handleSpaceKey(event)
      if (event.key === 'Alt') event.preventDefault()
    }
    // A key or button let go while this window is not the one in front is never heard here.
    // Space is let go too, unless the keyboard went to the main window (handleAppBlur).
    const onBlur = () => {
      pointerDown = false
      handleAppBlur()
    }
    const removeWindow = addAppWindow(popup)
    // The main window going away takes the other with it. That is not the user closing the 3D
    // view, so it must not be remembered as closed: after a reload the view comes back docked.
    const closeWithMain = () => {
      closedFromHere = true
      popup.close()
    }
    popup.addEventListener('pagehide', onWindowGone)
    popup.addEventListener('keydown', onKey)
    popup.addEventListener('keyup', onKeyUp)
    popup.addEventListener('blur', onBlur)
    popup.addEventListener('mousedown', onMouseDown, true)
    popup.addEventListener('mouseup', onMouseUp, true)
    window.addEventListener('pagehide', closeWithMain)
    // Not every browser reports a closed window with an event, so it is also looked at.
    const watch = window.setInterval(() => {
      if (popup.closed) onWindowGone()
    }, 500)
    popup.focus()
    // Show the view once this effect has finished setting the window up.
    queueMicrotask(() => setHost(root))

    return () => {
      closedFromHere = true
      window.clearInterval(watch)
      window.removeEventListener('pagehide', closeWithMain)
      popup.removeEventListener('pagehide', onWindowGone)
      popup.removeEventListener('keydown', onKey)
      popup.removeEventListener('keyup', onKeyUp)
      popup.removeEventListener('blur', onBlur)
      removeWindow()
      store().setSpaceHeld(false)
      popup.removeEventListener('mousedown', onMouseDown, true)
      popup.removeEventListener('mouseup', onMouseUp, true)
      setHost(null)
      popup.close()
    }
  }, [mode])

  if (mode !== 'popped' || !host) return null
  return createPortal(
    <View3DBoundary>
      <Suspense fallback={<p className="view3d-note">Loading the 3D view…</p>}>
        <View3D />
      </Suspense>
    </View3DBoundary>,
    host,
  )
}
