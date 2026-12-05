/** The room, in pixels, a readout needs to the right of the point it is shown beside. */
const READOUT_ROOM = 190

/**
 * Whether a readout shown beside a point this many pixels from the left of the view should go
 * to the left of the point instead, because it would run off the right edge.
 */
export function readoutFlips(x: number, hostWidth: number): boolean {
  return hostWidth - x < READOUT_ROOM
}
