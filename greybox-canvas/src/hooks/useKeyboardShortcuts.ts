import { useEffect } from 'react'
import type { Tool } from '../model/types'
import { useLayoutStore } from '../state/layoutStore'

const TOOL_KEYS: Record<string, Tool> = { v: 'select', r: 'shape', p: 'pen', a: 'editPoints' }

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)
}

/** Global keyboard shortcuts. Ignored while the user is typing in a field. */
export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return
      const store = useLayoutStore.getState()
      const key = e.key.toLowerCase()
      const ctrl = e.ctrlKey || e.metaKey

      if (ctrl && key === 'z') {
        e.preventDefault()
        if (e.shiftKey) store.redo()
        else store.undo()
        return
      }
      if (ctrl && key === 'y') {
        e.preventDefault()
        store.redo()
        return
      }
      if (ctrl && key === 'd') {
        e.preventDefault()
        store.duplicateShapes(store.selection)
        return
      }
      if (ctrl || e.altKey) return

      if (TOOL_KEYS[key]) {
        store.setTool(TOOL_KEYS[key])
        return
      }
      const grid = store.doc.gridSize
      switch (e.key) {
        case 'Delete':
        case 'Backspace':
          e.preventDefault()
          store.deleteShapes(store.selection)
          break
        case 'Escape':
          store.cancelCurrent()
          break
        case 'ArrowLeft':
          e.preventDefault()
          store.nudgeSelection(-grid, 0)
          break
        case 'ArrowRight':
          e.preventDefault()
          store.nudgeSelection(grid, 0)
          break
        case 'ArrowUp':
          e.preventDefault()
          store.nudgeSelection(0, -grid)
          break
        case 'ArrowDown':
          e.preventDefault()
          store.nudgeSelection(0, grid)
          break
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
