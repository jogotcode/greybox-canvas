import { useEffect } from 'react'
import { useLayoutStore } from './layoutStore'
import { loadFromStorage, saveToStorage } from './persistence'

/** Restores the autosaved layout on mount and saves every later change to the browser. */
export function useAutosave(): void {
  useEffect(() => {
    useLayoutStore.getState().loadDocument(loadFromStorage(window.localStorage))
    return useLayoutStore.subscribe((state, previous) => {
      if (state.doc !== previous.doc) saveToStorage(window.localStorage, state.doc)
    })
  }, [])
}
