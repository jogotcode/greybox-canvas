import { useEffect, useRef } from 'react'
import { useLayoutStore } from '../state/layoutStore'

/** Runs the callback each time Escape is pressed while the calling tool is mounted. */
export function useOnCancel(callback: () => void): void {
  const cancelToken = useLayoutStore((s) => s.cancelToken)
  const seen = useRef(cancelToken)
  const latest = useRef(callback)
  useEffect(() => {
    latest.current = callback
  })
  useEffect(() => {
    if (cancelToken === seen.current) return
    seen.current = cancelToken
    latest.current()
  }, [cancelToken])
}
