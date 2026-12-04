import { useEffect, useState } from 'react'

/** True while Alt is held. Alt turns snapping off for the current gesture. */
export function useAltKey(): boolean {
  const [held, setHeld] = useState(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Alt') return
      // Stops the browser from moving focus to its menu bar when Alt is released.
      e.preventDefault()
      setHeld(e.type === 'keydown')
    }
    const onBlur = () => setHeld(false)
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
      window.removeEventListener('blur', onBlur)
    }
  }, [])
  return held
}
