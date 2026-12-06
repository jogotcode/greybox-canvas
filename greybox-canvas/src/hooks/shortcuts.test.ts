import { beforeEach, expect, test, vi } from 'vitest'
import { makeShape, useLayoutStore } from '../state/layoutStore'
import {
  addAppWindow,
  handleAppBlur,
  handlePopOutShortcut,
  handleShortcut,
  handleSpaceKey,
  keyIsForCanvas,
} from './shortcuts'
import type { ShortcutEvent } from './shortcuts'

const s = () => useLayoutStore.getState()
const sq = () =>
  makeShape({
    position: [100, 100],
    footprint: [
      [-50, -50],
      [50, -50],
      [50, 50],
      [-50, 50],
    ],
  })

let prevented = 0
const key = (k: string, extra: Partial<ShortcutEvent> = {}): ShortcutEvent => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  target: null,
  preventDefault: () => {
    prevented++
  },
  ...extra,
})
const press = (k: string, extra: Partial<ShortcutEvent> = {}, pointerDown = false) =>
  handleShortcut(key(k, extra), { pointerDown })

beforeEach(() => {
  s().newDocument()
  s().setTool('select')
  s().setSpaceHeld(false)
  prevented = 0
})

test('tool keys switch tools', () => {
  press('p')
  expect(s().tool).toBe('pen')
  press('A')
  expect(s().tool).toBe('editPoints')
})

test('every shortcut is ignored while a mouse button is held', () => {
  const id = s().addShape(sq())
  press('Delete', {}, true)
  press('z', { ctrlKey: true }, true)
  press('p', {}, true)
  press('Escape', {}, true)
  expect(s().doc.shapes.map((sh) => sh.id)).toEqual([id])
  expect(s().tool).toBe('select')
  expect(s().selection).toEqual([id])
})

test('every shortcut is ignored while a gesture is in progress', () => {
  s().addShape(sq())
  s().beginGesture()
  press('Delete')
  press('v')
  expect(s().doc.shapes).toHaveLength(1)
  s().endGesture()
})

test('shortcuts are ignored while typing in a text field', () => {
  s().addShape(sq())
  press('Delete', { target: { tagName: 'INPUT' } })
  press('p', { target: { tagName: 'TEXTAREA' } })
  expect(s().doc.shapes).toHaveLength(1)
  expect(s().tool).toBe('select')
})

test('with the grid dropdown focused, tool keys and delete still work but arrows are left to it', () => {
  const id = s().addShape(sq())
  const select = { target: { tagName: 'SELECT' } }
  press('ArrowRight', select)
  expect(s().doc.shapes[0].position).toEqual([100, 100])
  press('p', select)
  expect(s().tool).toBe('pen')
  s().setTool('select')
  s().select([id])
  press('Delete', select)
  expect(s().doc.shapes).toHaveLength(0)
})

test('in the pen tool with points placed, Backspace and Ctrl+Z remove the last point only', () => {
  const id = s().addShape(sq())
  s().setTool('pen')
  s().setPenPoints([
    [0, 0],
    [100, 0],
    [100, 100],
  ])
  press('Backspace')
  expect(s().penPoints).toHaveLength(2)
  press('z', { ctrlKey: true })
  expect(s().penPoints).toHaveLength(1)
  expect(s().doc.shapes.map((sh) => sh.id)).toEqual([id])
})

test('in the pen tool with no points, Ctrl+Z undoes as usual', () => {
  s().addShape(sq())
  s().setTool('pen')
  press('z', { ctrlKey: true })
  expect(s().doc.shapes).toHaveLength(0)
})

test('Alt on its own is swallowed so the browser menu does not take focus', () => {
  press('Alt', { altKey: true })
  expect(prevented).toBe(1)
})

test('undo, redo, duplicate, nudge and escape', () => {
  const id = s().addShape(sq())
  press('ArrowRight')
  expect(s().doc.shapes[0].position).toEqual([200, 100])
  press('z', { ctrlKey: true })
  expect(s().doc.shapes[0].position).toEqual([100, 100])
  press('z', { ctrlKey: true, shiftKey: true })
  expect(s().doc.shapes[0].position).toEqual([200, 100])
  press('d', { ctrlKey: true })
  expect(s().doc.shapes).toHaveLength(2)
  const token = s().cancelToken
  press('Escape')
  expect(s().cancelToken).toBe(token + 1)
  expect(id).toBeTruthy()
})

// --- Labels pop-out ---

test('L opens the Labels pop-out when something is selected', () => {
  s().addShape(sq())
  press('l')
  expect(s().labelMenuOpen).toBe(true)
})

test('L does nothing with no selection', () => {
  press('l')
  expect(s().labelMenuOpen).toBe(false)
})

test('Escape closes the pop-out and keeps the selection', () => {
  const id = s().addShape(sq())
  s().openLabelMenu()
  const token = s().cancelToken
  press('Escape')
  expect(s().labelMenuOpen).toBe(false)
  expect(s().selection).toEqual([id])
  expect(s().cancelToken).toBe(token)
})

// --- Final review fixes ---

test('with the Labels pop-out open, keys that change the layout do nothing', () => {
  const id = s().addShape(sq())
  s().openLabelMenu()
  press('Backspace')
  press('Delete')
  press('ArrowRight')
  press('d', { ctrlKey: true })
  press('p')
  expect(s().doc.shapes).toHaveLength(1)
  expect(s().doc.shapes[0].position).toEqual([100, 100])
  expect(s().selection).toEqual([id])
  expect(s().tool).toBe('select')
  expect(s().labelMenuOpen).toBe(true)
})

test('undo and redo still work with the Labels pop-out open', () => {
  const id = s().addShape(sq())
  s().addLabel({ name: 'tall wall', height: 500 }, [id])
  s().openLabelMenu()
  press('z', { ctrlKey: true })
  expect(s().doc.labels ?? []).toEqual([])
  expect(s().labelMenuOpen).toBe(true)
  press('z', { ctrlKey: true, shiftKey: true })
  expect(s().doc.labels).toHaveLength(1)
})

// --- Grid layers ---

const activeId = () => s().doc.activeGrid ?? 'ground'

test('G opens the Grids pop-out', () => {
  press('g')
  expect(s().gridMenuOpen).toBe(true)
})

test('Page Up and Page Down step between grids', () => {
  const level = s().addGrid({ name: 'Level 1', height: 300 })!
  s().setActiveGrid('ground')
  press('PageUp')
  expect(activeId()).toBe(level)
  press('PageDown')
  expect(activeId()).toBe('ground')
  expect(prevented).toBe(2)
})

test('Escape closes the Grids pop-out and keeps the selection', () => {
  const id = s().addShape(sq())
  s().openGridMenu()
  const token = s().cancelToken
  press('Escape')
  expect(s().gridMenuOpen).toBe(false)
  expect(s().selection).toEqual([id])
  expect(s().cancelToken).toBe(token)
})

test('with the Grids pop-out open, other keys do nothing', () => {
  const level = s().addGrid({ name: 'Level 1', height: 300 })!
  s().setActiveGrid('ground')
  const id = s().addShape(sq())
  s().openGridMenu()
  press('Backspace')
  press('Delete')
  press('ArrowRight')
  press('d', { ctrlKey: true })
  press('p')
  press('l')
  press('PageUp')
  expect(s().doc.shapes).toHaveLength(1)
  expect(s().doc.shapes[0].position).toEqual([100, 100])
  expect(s().selection).toEqual([id])
  expect(s().tool).toBe('select')
  expect(activeId()).toBe('ground')
  expect(s().gridMenuOpen).toBe(true)
  press('z', { ctrlKey: true })
  expect(s().doc.shapes).toHaveLength(0)
  expect(level).toBeDefined()
})

test('G does not also type a g into the pop-out it opens', () => {
  // The pop-out focuses its name box at once, so the key that opened it must not reach the box.
  press('g')
  expect(prevented).toBe(1)
})

// --- Final review fixes: grid layers ---

const select = { tagName: 'SELECT' }

test('a letter shortcut pressed on a focused dropdown does not also pick an option', () => {
  // Without this the browser's type-ahead would pick the grid whose name starts with the letter.
  s().addShape(sq())
  press('l', { target: select })
  expect(prevented).toBe(1)
  expect(s().labelMenuOpen).toBe(true)
  s().closeLabelMenu()
  prevented = 0
  press('r', { target: select })
  expect(prevented).toBe(1)
  expect(s().tool).toBe('shape')
})

test('arrow keys are still left to a focused dropdown', () => {
  const id = s().addShape(sq())
  press('ArrowDown', { target: select })
  expect(prevented).toBe(0)
  expect(s().doc.shapes.find((sh) => sh.id === id)!.position).toEqual([100, 100])
})

test('a key belongs to the canvas only when no text box or pop-out has it', () => {
  expect(keyIsForCanvas({ target: null })).toBe(true)
  expect(keyIsForCanvas({ target: { tagName: 'BUTTON' } })).toBe(true)
  expect(keyIsForCanvas({ target: { tagName: 'INPUT' } })).toBe(false)
  expect(keyIsForCanvas({ target: { tagName: 'textarea' } })).toBe(false)
  expect(keyIsForCanvas({ target: select })).toBe(false)
  s().openGridMenu()
  expect(keyIsForCanvas({ target: null })).toBe(false)
  s().closeGridMenu()
  s().addShape(sq())
  s().openLabelMenu()
  expect(keyIsForCanvas({ target: null })).toBe(false)
})

// --- Relative grids ---

const topGrids = () => (s().doc.grids ?? []).filter((g) => g.on !== undefined)

test('T builds on top of the one selected shape', () => {
  const id = s().addShape(sq())
  press('t')
  expect(topGrids()).toHaveLength(1)
  expect(topGrids()[0].on).toBe(id)
  expect(s().doc.activeGrid).toBe(topGrids()[0].id)
})

test('T does nothing with none or several selected', () => {
  press('t')
  const a = s().addShape(sq())
  const b = s().addShape(sq())
  s().select([a, b])
  press('t')
  expect(topGrids()).toHaveLength(0)
})

test('T does nothing while a pop-out is open', () => {
  s().addShape(sq())
  s().openGridMenu()
  press('t')
  s().closeGridMenu()
  s().openLabelMenu()
  press('t')
  expect(topGrids()).toHaveLength(0)
})

// --- 3D view ---

test('3 toggles the 3D view', () => {
  s().setView3d('closed')
  press('3')
  expect(s().view3d).toBe('docked')
  press('3')
  expect(s().view3d).toBe('closed')
})

test('F frames the level only while the pointer is over the 3D view', () => {
  s().setPointerIn3d(false)
  const token = s().frameToken
  press('f')
  expect(s().frameToken).toBe(token)
  s().setPointerIn3d(true)
  press('f')
  expect(s().frameToken).toBe(token + 1)
  s().setPointerIn3d(false)
})

test('3 and F do nothing while a pop-out menu is open', () => {
  s().setView3d('closed')
  s().setPointerIn3d(true)
  const token = s().frameToken
  s().openGridMenu()
  press('3')
  press('f')
  expect(s().view3d).toBe('closed')
  expect(s().frameToken).toBe(token)
  s().setPointerIn3d(false)
})

// --- The pop-out window's keys ---

const popOut = (k: string, extra: Partial<ShortcutEvent> = {}) =>
  handlePopOutShortcut(key(k, extra), { pointerDown: false })

test("the pop-out window's keys act on the selection", () => {
  const id = s().addShape(sq())
  popOut('ArrowRight')
  expect(s().doc.shapes[0].position).toEqual([200, 100])
  popOut('z', { ctrlKey: true })
  expect(s().doc.shapes[0].position).toEqual([100, 100])
  s().setTool('pen')
  popOut('v')
  expect(s().tool).toBe('select')
  const token = s().cancelToken
  popOut('Escape')
  expect(s().cancelToken).toBe(token + 1)
  s().select([id])
  popOut('t')
  expect((s().doc.grids ?? []).some((g) => g.on === id)).toBe(true)
  s().setActiveGrid('ground')
  s().select([id])
  popOut('Delete')
  expect(s().doc.shapes).toHaveLength(0)
})

test('F frames the level from the pop-out window', () => {
  s().setPointerIn3d(false)
  const token = s().frameToken
  popOut('f')
  expect(s().frameToken).toBe(token + 1)
})

test('the pop-out window ignores keys that belong to the main window', () => {
  s().addShape(sq())
  s().setView3d('popped')
  for (const k of ['l', 'g', '3', 'p', 'a']) popOut(k)
  expect(s().labelMenuOpen).toBe(false)
  expect(s().gridMenuOpen).toBe(false)
  expect(s().view3d).toBe('popped')
  expect(s().tool).toBe('select')
  s().setView3d('closed')
})

test('the pop-out window ignores keys during a drag', () => {
  const token = s().frameToken
  handlePopOutShortcut(key('f'), { pointerDown: true })
  expect(s().frameToken).toBe(token)
})

const space = (type: string, target: unknown = null, code = 'Space') => {
  let stopped = 0
  handleSpaceKey({ type, code, target, preventDefault: () => (stopped += 1) })
  return stopped
}

test('Space is held from its keydown to its keyup', () => {
  expect(space('keydown')).toBe(1)
  expect(s().spaceHeld).toBe(true)
  space('keyup')
  expect(s().spaceHeld).toBe(false)
})

test('Space typed into a text box is not held and is left alone', () => {
  expect(space('keydown', { tagName: 'INPUT' })).toBe(0)
  expect(s().spaceHeld).toBe(false)
})

test('other keys do not touch Space', () => {
  space('keydown', null, 'KeyA')
  expect(s().spaceHeld).toBe(false)
})

test('R picks the Shape tool in the pop-out window', () => {
  s().setView3d('popped')
  popOut('r')
  expect(s().tool).toBe('shape')
  s().setView3d('closed')
})

// --- Space and the app's two windows ---

/** A window of the app, as far as Space cares: whether its document has the keyboard. */
const appWindow = (focused: boolean) => ({ document: { hasFocus: () => focused } })

test('clicking from one window of the app into the other keeps Space held', () => {
  vi.useFakeTimers()
  const main = appWindow(false)
  const popOut = appWindow(true)
  const removeMain = addAppWindow(main)
  const removePopOut = addAppWindow(popOut)
  space('keydown')
  // The main window loses the keyboard because the press went to the pop-out.
  handleAppBlur()
  vi.runAllTimers()
  expect(s().spaceHeld).toBe(true)
  removeMain()
  removePopOut()
  vi.useRealTimers()
})

test('a press in the other window right after the blur still finds Space held', () => {
  vi.useFakeTimers()
  const removeMain = addAppWindow(appWindow(false))
  space('keydown')
  handleAppBlur()
  // Before any window has been looked at, Space is still held.
  expect(s().spaceHeld).toBe(true)
  removeMain()
  vi.useRealTimers()
})

test('leaving the app altogether lets Space go', () => {
  vi.useFakeTimers()
  const removeMain = addAppWindow(appWindow(false))
  const removePopOut = addAppWindow(appWindow(false))
  space('keydown')
  handleAppBlur()
  vi.runAllTimers()
  expect(s().spaceHeld).toBe(false)
  removeMain()
  removePopOut()
  vi.useRealTimers()
})

test('a window taken away no longer counts as the app', () => {
  vi.useFakeTimers()
  const removePopOut = addAppWindow(appWindow(true))
  removePopOut()
  space('keydown')
  handleAppBlur()
  vi.runAllTimers()
  expect(s().spaceHeld).toBe(false)
  vi.useRealTimers()
})

// --- Zones ---

test('Z opens the Zones pop-out; Ctrl+Z still undoes', () => {
  press('z')
  expect(s().zoneMenuOpen).toBe(true)
  s().closeZoneMenu()
  s().addShape(sq())
  press('z', { ctrlKey: true })
  expect(s().doc.shapes).toHaveLength(0)
  expect(s().zoneMenuOpen).toBe(false)
})

test('with the Zones pop-out open, Escape closes it and other keys do nothing', () => {
  s().addShape(sq())
  s().openZoneMenu()
  press('Delete')
  expect(s().doc.shapes).toHaveLength(1)
  expect(keyIsForCanvas({ target: null })).toBe(false)
  press('Escape')
  expect(s().zoneMenuOpen).toBe(false)
})

test('the pop-out window ignores Z', () => {
  s().setView3d('popped')
  popOut('z')
  expect(s().zoneMenuOpen).toBe(false)
  s().setView3d('closed')
})
