import type Konva from 'konva'
import type { RefObject } from 'react'
import type { Vec2 } from '../model/types'

/** What every tool component receives from the canvas. */
export interface ToolProps {
  stageRef: RefObject<Konva.Stage | null>
  /** Pixels per cm. Divide a pixel size by this to get a size that looks constant on screen. */
  scale: number
  /** True while the space bar is held, which means the left button pans instead of drawing. */
  spaceHeld: boolean
}

/** The pointer position in world cm, or null when the pointer is not over the stage. */
export function pointerWorld(stage: Konva.Stage | null): Vec2 | null {
  const p = stage?.getRelativePointerPosition()
  return p ? [p.x, p.y] : null
}

/** True for a plain left-button press that a tool should act on. */
export function isToolPress(evt: MouseEvent, spaceHeld: boolean): boolean {
  return evt.button === 0 && !spaceHeld
}
