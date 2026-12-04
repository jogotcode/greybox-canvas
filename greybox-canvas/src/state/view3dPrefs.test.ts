import { expect, test } from 'vitest'
import type { StorageLike } from './persistence'
import { VIEW3D_KEY, loadView3dPrefs, saveView3dPrefs, splitAt } from './view3dPrefs'

const DEFAULTS = { open: false, split: 0.5, ceilings: false }

const memory = (initial?: string): StorageLike & { value: string | null } => {
  const box = {
    value: initial ?? null,
    getItem: (key: string) => (key === VIEW3D_KEY ? box.value : null),
    setItem: (key: string, value: string) => {
      if (key === VIEW3D_KEY) box.value = value
    },
  }
  return box
}

test('prefs load with defaults', () => {
  expect(loadView3dPrefs(null)).toEqual(DEFAULTS)
  expect(loadView3dPrefs(memory())).toEqual(DEFAULTS)
  expect(loadView3dPrefs(memory('not json'))).toEqual(DEFAULTS)
  expect(loadView3dPrefs(memory('[1,2]'))).toEqual(DEFAULTS)
})

test('prefs round trip', () => {
  const storage = memory()
  saveView3dPrefs(storage, { open: true, split: 0.3, ceilings: true })
  expect(loadView3dPrefs(storage)).toEqual({ open: true, split: 0.3, ceilings: true })
})

test('a bad split or type falls back per field', () => {
  expect(loadView3dPrefs(memory('{"open":"yes","split":7,"ceilings":1}'))).toEqual(DEFAULTS)
  expect(loadView3dPrefs(memory('{"open":true,"split":"wide","ceilings":true}'))).toEqual({
    open: true,
    split: 0.5,
    ceilings: true,
  })
})

test('saving never throws', () => {
  const broken: StorageLike = {
    getItem: () => {
      throw new Error('blocked')
    },
    setItem: () => {
      throw new Error('full')
    },
  }
  expect(() => saveView3dPrefs(broken, DEFAULTS)).not.toThrow()
  expect(() => saveView3dPrefs(null, DEFAULTS)).not.toThrow()
  expect(loadView3dPrefs(broken)).toEqual(DEFAULTS)
})

test('a divider dragged along a stretch leaves the far panel the rest', () => {
  expect(splitAt(100, 800, 100)).toBe(1)
  expect(splitAt(100, 800, 500)).toBe(0.5)
  expect(splitAt(100, 800, 900)).toBe(0)
  expect(splitAt(0, 0, 50)).toBe(0.5)
})
