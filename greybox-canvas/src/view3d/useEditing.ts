import { useEffect, useState } from 'react'
import { attachEditing } from './editing'
import type { Readout } from './editing'
import type { LevelView } from './LevelView'

/**
 * Wires selecting, moving and lifting (editing.ts) to the 3D view's canvas for as long as the
 * view is on screen, and holds the readout shown by the lift arrow.
 */
export function useEditing(
  view: () => LevelView | null,
  canvas: () => HTMLCanvasElement | null,
): { readout: Readout | null } {
  const [readout, setReadout] = useState<Readout | null>(null)

  useEffect(() => {
    const el = canvas()
    if (!el) return
    return attachEditing(el, view, setReadout)
    // The canvas and the view are created once, when this component mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return { readout }
}
