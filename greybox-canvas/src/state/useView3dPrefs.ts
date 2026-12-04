import { useEffect } from 'react'
import { useLayoutStore } from './layoutStore'
import { openStorage } from './persistence'
import { loadView3dPrefs, saveView3dPrefs } from './view3dPrefs'

/**
 * Restores how the 3D view was left (open or not, the divider, ceilings) and saves it whenever
 * it changes. These are kept in the browser, apart from the layout.
 */
export function useView3dPrefs(): void {
  useEffect(() => {
    const storage = openStorage(() => window.localStorage)
    const saved = loadView3dPrefs(storage)
    const store = useLayoutStore.getState()
    store.setSplit(saved.split)
    store.setCeilings(saved.ceilings)
    // A browser will not open a window by itself, so a view that was popped out comes back docked.
    if (saved.open) store.setView3d('docked')
    return useLayoutStore.subscribe((state, previous) => {
      if (
        state.view3d === previous.view3d &&
        state.split === previous.split &&
        state.ceilings === previous.ceilings
      ) {
        return
      }
      saveView3dPrefs(storage, {
        open: state.view3d !== 'closed',
        split: state.split,
        ceilings: state.ceilings,
      })
    })
  }, [])
}
