import { useEffect } from 'react'
import { handleShortcut } from './shortcuts'

/** Installs the global keyboard shortcuts and tracks whether a mouse button is held. */
export function useKeyboardShortcuts(): void {
  useEffect(() => {
    let pointerDown = false
    const onMouseDown = () => {
      pointerDown = true
    }
    const onMouseUp = (e: MouseEvent) => {
      pointerDown = e.buttons !== 0
    }
    const onBlur = () => {
      pointerDown = false
    }
    const onKeyDown = (e: KeyboardEvent) => handleShortcut(e, { pointerDown })
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') e.preventDefault()
    }
    // Capture phase, so a handler that stops the event further down cannot hide it from us.
    window.addEventListener('mousedown', onMouseDown, true)
    window.addEventListener('mouseup', onMouseUp, true)
    window.addEventListener('blur', onBlur)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('mousedown', onMouseDown, true)
      window.removeEventListener('mouseup', onMouseUp, true)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [])
}
