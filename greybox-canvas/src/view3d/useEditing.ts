import { useEffect, useState } from 'react'
import { attachEditing } from './editing'
import type { Readout } from './editing'
import type { LevelView } from './LevelView'
import { readoutFlips } from './readout'

/** A readout as it is shown: with which side of its point it goes on. */
export type ShownReadout = Readout & { flip: boolean }

/**
 * Wires selecting, moving and lifting (editing.ts) to the 3D view's canvas for as long as the
 * view is on screen, and holds the readout shown by the lift arrow.
 */
export function useEditing(
  view: () => LevelView | null,
  canvas: () => HTMLCanvasElement | null,
): { readout: ShownReadout | null } {
  const [readout, setReadout] = useState<ShownReadout | null>(null)

  useEffect(() => {
    const el = canvas()
    if (!el) return
    // Near the right edge of the view a readout goes to the left of its point, so it is not
    // cut off. The canvas fills the space the readout is placed in.
    return attachEditing(el, view, (next) =>
      setReadout(next && { ...next, flip: readoutFlips(next.at[0], el.clientWidth) }),
    )
    // The canvas and the view are created once, when this component mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return { readout }
}
