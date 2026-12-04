import { useEffect, useRef } from 'react'

/**
 * Runs the callback when the component goes away. A text box uses it to apply what was typed
 * but not yet confirmed, for example when another shape is clicked, or a pop-out is closed,
 * straight after typing. The latest callback is the one that runs.
 */
export function useOnUnmount(callback: () => void): void {
  const latest = useRef(callback)
  useEffect(() => {
    latest.current = callback
  })
  useEffect(() => () => latest.current(), [])
}
