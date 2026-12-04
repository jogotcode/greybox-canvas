import { useEffect } from 'react'
import { useLayoutStore } from './layoutStore'
import { loadFromStorage, openStorage, saveToStorage } from './persistence'

/** Restores the autosaved layout on mount and saves every later change to the browser. */
export function useAutosave(): void {
  useEffect(() => {
    const storage = openStorage(() => window.localStorage)
    if (!storage) {
      useLayoutStore.getState().showMessage('Autosave is off: this browser is blocking site storage')
      return
    }
    useLayoutStore.getState().loadDocument(loadFromStorage(storage))
    return useLayoutStore.subscribe((state, previous) => {
      if (state.doc !== previous.doc) saveToStorage(storage, state.doc)
    })
  }, [])
}
