import { useEffect } from 'react'
import { useLayoutStore } from './layoutStore'
import { openStorage } from './persistence'
import { loadLockToGrid, saveLockToGrid } from './placePrefs'

/** Restores Lock to grid as it was left, and saves it whenever it changes. */
export function usePlacePrefs(): void {
  useEffect(() => {
    const storage = openStorage(() => window.localStorage)
    useLayoutStore.getState().setLockToGrid(loadLockToGrid(storage))
    return useLayoutStore.subscribe((state, previous) => {
      if (state.lockToGrid !== previous.lockToGrid) saveLockToGrid(storage, state.lockToGrid)
    })
  }, [])
}
