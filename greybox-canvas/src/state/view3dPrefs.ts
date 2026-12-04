import type { StorageLike } from './persistence'

export const VIEW3D_KEY = 'greybox-canvas:view3d'

/** How the 3D view was left, kept in the browser and never in the layout file. */
export interface View3dPrefs {
  /** Whether the view was open. A view that was popped out is saved as open and comes back docked. */
  open: boolean
  /** The 3D panel's share of the space it splits with the 2D canvas. */
  split: number
  ceilings: boolean
}

export const MIN_SPLIT = 0.2
export const MAX_SPLIT = 0.8
const DEFAULTS: View3dPrefs = { open: false, split: 0.5, ceilings: false }

/** Reads the saved settings. Anything missing, unreadable or of the wrong kind keeps its default. */
export function loadView3dPrefs(storage: StorageLike | null): View3dPrefs {
  try {
    const text = storage?.getItem(VIEW3D_KEY)
    if (!text) return { ...DEFAULTS }
    const raw: unknown = JSON.parse(text)
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ...DEFAULTS }
    const saved = raw as Record<string, unknown>
    const split = saved.split
    return {
      open: typeof saved.open === 'boolean' ? saved.open : DEFAULTS.open,
      split:
        typeof split === 'number' && split >= MIN_SPLIT && split <= MAX_SPLIT
          ? split
          : DEFAULTS.split,
      ceilings: typeof saved.ceilings === 'boolean' ? saved.ceilings : DEFAULTS.ceilings,
    }
  } catch {
    return { ...DEFAULTS }
  }
}

/** Saves the settings. A full or blocked storage is ignored. */
export function saveView3dPrefs(storage: StorageLike | null, prefs: View3dPrefs): void {
  try {
    storage?.setItem(VIEW3D_KEY, JSON.stringify(prefs))
  } catch {
    // Nothing useful to do; the settings still hold for this visit.
  }
}

/**
 * The share of a stretch that lies beyond a point: what a divider dragged to "at" leaves the
 * panel on its far side. A stretch with no size gives an even split.
 */
export function splitAt(start: number, size: number, at: number): number {
  return size > 0 ? 1 - (at - start) / size : 0.5
}
