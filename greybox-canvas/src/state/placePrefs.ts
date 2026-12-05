import type { StorageLike } from './persistence'

export const LOCK_KEY = 'greybox-canvas:lock-to-grid'

/**
 * Whether Lock to grid was left on. Kept in the browser and never in the layout file. Anything
 * missing or unreadable, or a storage that cannot be read, means off.
 */
export function loadLockToGrid(storage: StorageLike | null): boolean {
  try {
    return storage?.getItem(LOCK_KEY) === 'true'
  } catch {
    return false
  }
}

/** Saves Lock to grid. A full or blocked storage is ignored. */
export function saveLockToGrid(storage: StorageLike | null, on: boolean): void {
  try {
    storage?.setItem(LOCK_KEY, on ? 'true' : 'false')
  } catch {
    // Nothing useful to do; the setting still holds for this visit.
  }
}
