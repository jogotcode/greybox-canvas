import type { Tool } from '../model/types'
import { useLayoutStore } from '../state/layoutStore'

const TOOL_KEYS: Record<string, Tool> = { v: 'select', r: 'shape', p: 'pen', a: 'editPoints' }
const ARROWS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])

/** The parts of a keyboard event the shortcuts need. A real KeyboardEvent fits. */
export interface ShortcutEvent {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
  altKey: boolean
  target: unknown
  preventDefault(): void
}

export interface ShortcutContext {
  /** True while any mouse button is held, meaning a drag may be in progress. */
  pointerDown: boolean
}

function tagOf(target: unknown): string {
  const tag = (target as { tagName?: unknown } | null)?.tagName
  return typeof tag === 'string' ? tag.toUpperCase() : ''
}

/** Removes the point picked in the Edit Points tool, unless that would leave fewer than three. */
function deleteSelectedVertex(): void {
  const store = useLayoutStore.getState()
  const shape = store.doc.shapes.find((sh) => sh.id === store.selection[0])
  const index = store.selectedVertex
  if (!shape || index === null) return
  const footprint = shape.footprint.filter((_, i) => i !== index)
  if (footprint.length < 3) {
    store.showMessage('A shape needs at least 3 points')
    return
  }
  if (store.setFootprint(shape.id, footprint)) store.setSelectedVertex(null)
  else store.showMessage(useLayoutStore.getState().lastRefusal ?? 'That point cannot be removed')
}

/**
 * True when a key press is meant for the canvas: no text box or dropdown has the keyboard and
 * no pop-out is open. Tools that listen for keys themselves, like the Pen's Enter, ask this
 * first, so Enter pressed to make a grid or apply a typed value never also closes an outline.
 */
export function keyIsForCanvas(e: { target: unknown }): boolean {
  const tag = tagOf(e.target)
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return false
  const store = useLayoutStore.getState()
  return !store.labelMenuOpen && !store.gridMenuOpen && !store.zoneMenuOpen
}

/**
 * Keeps track of whether the Space bar is held, for whichever window the key was pressed in.
 * Space typed into a text box or pressed on a dropdown is left alone. Otherwise it is kept
 * from scrolling the page and is held until it comes up.
 */
export function handleSpaceKey(e: {
  type: string
  code: string
  target: unknown
  preventDefault(): void
}): void {
  if (e.code !== 'Space') return
  const store = useLayoutStore.getState()
  if (e.type === 'keyup') {
    store.setSpaceHeld(false)
    return
  }
  if (e.type !== 'keydown') return
  const tag = tagOf(e.target)
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
  e.preventDefault()
  store.setSpaceHeld(true)
}

/** A window of the app, as far as Space cares: whether its document has the keyboard. */
interface AppWindow {
  document: { hasFocus(): boolean }
}

/** The windows the app is shown in: the main one, and the 3D view's own while it is open. */
const appWindows = new Set<AppWindow>()

/** Counts a window as part of the app until the function it returns is called. */
export function addAppWindow(win: AppWindow): () => void {
  appWindows.add(win)
  return () => {
    appWindows.delete(win)
  }
}

/** How long after a window loses the keyboard to look where it went, in milliseconds. */
const BLUR_GRACE = 250

/**
 * Call when a window of the app loses the keyboard. A key let go while no window of the app
 * has it is never heard, so Space is let go then, unless the keyboard went to the app's other
 * window. That is what a click from one window into the other does, and the press that made
 * the click must still find Space held: so the windows are looked at a moment later, not now.
 */
export function handleAppBlur(): void {
  setTimeout(() => {
    for (const win of appWindows) if (win.document.hasFocus()) return
    useLayoutStore.getState().setSpaceHeld(false)
  }, BLUR_GRACE)
}

/** Keys that mean something only in the main window and do nothing in the 3D view's own. */
const NOT_IN_POP_OUT = new Set(['l', 'g', 'z', '3', 'p', 'a'])

/**
 * Acts on one key press in the 3D view's own window. Most keys do what they do in the main
 * window, since they act on the selection, which the two windows share. Left out are L and G,
 * which would open a menu in the main window where the user may not be looking; 3, which would
 * close the window being worked in; and P and A, which pick tools the 3D view cannot use yet.
 * F frames the level without the pointer having to be anywhere in particular.
 */
export function handlePopOutShortcut(e: ShortcutEvent, ctx: ShortcutContext): void {
  const key = e.key.toLowerCase()
  const plain = !e.ctrlKey && !e.metaKey && !e.altKey
  if (plain && NOT_IN_POP_OUT.has(key)) return
  if (plain && key === 'f') {
    const store = useLayoutStore.getState()
    if (!ctx.pointerDown && !store.gestureActive) store.frameAll()
    return
  }
  handleShortcut(e, ctx)
}

/**
 * Acts on one key press. Shortcuts are ignored while typing in a text field and for the whole of
 * a mouse drag, so a key pressed mid-drag can never leave a shape half moved or undo the wrong step.
 */
export function handleShortcut(e: ShortcutEvent, ctx: ShortcutContext): void {
  // Alt on its own would move keyboard focus to the browser's menu bar on Windows.
  if (e.key === 'Alt') {
    e.preventDefault()
    return
  }
  const tag = tagOf(e.target)
  if (tag === 'INPUT' || tag === 'TEXTAREA') return
  // A focused dropdown uses the arrow keys itself; everything else still works.
  if (tag === 'SELECT' && ARROWS.has(e.key)) return
  // A letter or digit pressed on a focused dropdown would also be taken by the browser's
  // type-ahead, which picks the option starting with it. On the Grid dropdown that would move
  // the selected shapes to another grid without a word, so the key is kept for the shortcut alone.
  if (tag === 'SELECT' && e.key.length === 1 && !e.ctrlKey && !e.metaKey) e.preventDefault()

  const store = useLayoutStore.getState()
  if (ctx.pointerDown || store.gestureActive) return

  const key = e.key.toLowerCase()
  const ctrl = e.ctrlKey || e.metaKey
  const penDrawing = store.tool === 'pen' && store.penPoints.length > 0
  const dropPenPoint = () => store.setPenPoints(store.penPoints.slice(0, -1))

  if (ctrl && key === 'z') {
    e.preventDefault()
    if (penDrawing && !e.shiftKey) dropPenPoint()
    else if (e.shiftKey) store.redo()
    else store.undo()
    return
  }
  if (ctrl && key === 'y') {
    e.preventDefault()
    store.redo()
    return
  }
  // The Labels pop-out is in front of the canvas. Undo and redo above still work, and Escape
  // closes it; nothing else may reach the shapes behind it, least of all Delete.
  if (store.labelMenuOpen || store.gridMenuOpen || store.zoneMenuOpen) {
    if (e.key === 'Escape') {
      store.closeLabelMenu()
      store.closeGridMenu()
      store.closeZoneMenu()
    }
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
  if (key === '3') {
    store.toggleView3d()
    return
  }
  if (key === 'f') {
    // F belongs to the 3D view, and only while the pointer is over it.
    if (store.pointerIn3d) store.frameAll()
    return
  }
  if (key === 'z' && !ctrl) {
    // The Zones pop-out, like the Grids one, focuses its name box as it opens.
    e.preventDefault()
    store.openZoneMenu()
    return
  }
  if (key === 'g') {
    // The pop-out focuses its name box as it opens. Without this the same key press would
    // type a "g" into that box.
    e.preventDefault()
    store.openGridMenu()
    return
  }
  if (key === 't') {
    // Build on top of the one selected shape. With none or several there is no one top to use.
    if (store.selection.length === 1) store.buildOnTop(store.selection[0])
    return
  }
  if (key === 'l') {
    if (store.selection.length > 0) store.openLabelMenu()
    return
  }
  const grid = store.doc.gridSize
  switch (e.key) {
    case 'Delete':
    case 'Backspace':
      e.preventDefault()
      if (penDrawing) dropPenPoint()
      else if (store.tool === 'editPoints' && store.selectedVertex !== null) deleteSelectedVertex()
      else store.deleteShapes(store.selection)
      break
    case 'Escape':
      store.cancelCurrent()
      break
    case 'PageUp':
      e.preventDefault()
      store.stepActiveGrid(1)
      break
    case 'PageDown':
      e.preventDefault()
      store.stepActiveGrid(-1)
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
