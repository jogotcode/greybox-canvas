import { parseLayout, serializeLayout } from '../model/layoutFile'
import { emptyDocument } from '../model/types'
import type { LayoutDocument } from '../model/types'

export const STORAGE_KEY = 'greybox-canvas:layout'

/** The slice of window.localStorage this module needs, so tests can pass a fake. */
export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** Reads the autosaved layout. Anything missing, unreadable or invalid yields an empty layout. */
export function loadFromStorage(storage: StorageLike): LayoutDocument {
  try {
    const text = storage.getItem(STORAGE_KEY)
    if (text === null) return emptyDocument()
    const result = parseLayout(text)
    return result.ok ? result.doc : emptyDocument()
  } catch {
    return emptyDocument()
  }
}

/** Autosaves the layout. A full or blocked storage is ignored: export still works. */
export function saveToStorage(storage: StorageLike, doc: LayoutDocument): void {
  try {
    storage.setItem(STORAGE_KEY, serializeLayout(doc))
  } catch {
    // Nothing useful to do; the layout is still in memory.
  }
}

/**
 * Gets hold of the browser's storage. Some browsers throw on merely touching localStorage when
 * site data is blocked; in that case this returns null and the app runs without autosave.
 */
export function openStorage(get: () => StorageLike): StorageLike | null {
  try {
    return get()
  } catch {
    return null
  }
}
