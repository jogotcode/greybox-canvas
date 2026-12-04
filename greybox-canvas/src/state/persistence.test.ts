import { expect, test } from 'vitest'
import { loadFromStorage, openStorage, saveToStorage, STORAGE_KEY } from './persistence'

const mem = () => {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      m.set(k, v)
    },
  }
}

test('round trip', () => {
  const st = mem()
  saveToStorage(st, { gridSize: 50, shapes: [] })
  expect(loadFromStorage(st)).toEqual({ gridSize: 50, shapes: [] })
})

test('missing storage yields an empty document', () => {
  expect(loadFromStorage(mem())).toEqual({ gridSize: 100, shapes: [] })
})

test('corrupt storage yields an empty document', () => {
  const st = mem()
  st.setItem(STORAGE_KEY, '{bad')
  expect(loadFromStorage(st)).toEqual({ gridSize: 100, shapes: [] })
})

test('storage that throws does not crash load or save', () => {
  const broken = {
    getItem: (): string | null => {
      throw new Error('denied')
    },
    setItem: () => {
      throw new Error('quota')
    },
  }
  expect(loadFromStorage(broken)).toEqual({ gridSize: 100, shapes: [] })
  expect(() => saveToStorage(broken, { gridSize: 50, shapes: [] })).not.toThrow()
})

test('openStorage returns null instead of throwing when the browser blocks storage', () => {
  expect(
    openStorage(() => {
      throw new Error('SecurityError')
    }),
  ).toBeNull()
  const st = mem()
  expect(openStorage(() => st)).toBe(st)
})
