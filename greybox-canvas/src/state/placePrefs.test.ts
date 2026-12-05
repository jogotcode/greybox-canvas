import { expect, test } from 'vitest'
import type { StorageLike } from './persistence'
import { LOCK_KEY, loadLockToGrid, saveLockToGrid } from './placePrefs'

const memory = (): StorageLike & { items: Map<string, string> } => {
  const items = new Map<string, string>()
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value)
    },
  }
}

test('Lock to grid is off unless it was saved on', () => {
  expect(loadLockToGrid(null)).toBe(false)
  const storage = memory()
  expect(loadLockToGrid(storage)).toBe(false)
  saveLockToGrid(storage, true)
  expect(loadLockToGrid(storage)).toBe(true)
  saveLockToGrid(storage, false)
  expect(loadLockToGrid(storage)).toBe(false)
})

test('an unreadable value means off, and a storage that throws is ignored', () => {
  const storage = memory()
  storage.items.set(LOCK_KEY, 'maybe')
  expect(loadLockToGrid(storage)).toBe(false)
  const broken: StorageLike = {
    getItem: () => {
      throw new Error('blocked')
    },
    setItem: () => {
      throw new Error('full')
    },
  }
  expect(loadLockToGrid(broken)).toBe(false)
  expect(() => saveLockToGrid(broken, true)).not.toThrow()
})
