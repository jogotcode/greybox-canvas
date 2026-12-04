import type { Shape } from '../model/types'

/**
 * Keeps what was built for each shape and rebuilds only what changed. A shape in the layout is
 * never edited in place: a change makes a new object, so the object itself is the key. A shape
 * that is the same object as last time keeps what was built for it.
 */
export class MeshCache<T> {
  private items = new Map<Shape, T>()
  private readonly build: (shape: Shape) => T
  private readonly dispose: (built: T) => void

  constructor(build: (shape: Shape) => T, dispose: (built: T) => void) {
    this.build = build
    this.dispose = dispose
  }

  /**
   * Brings the cache into line with the shapes now in the layout. Returns what was newly built,
   * what was dropped (already disposed) and what was kept.
   */
  sync(shapes: Shape[]): { added: T[]; removed: T[]; kept: T[] } {
    const next = new Map<Shape, T>()
    const added: T[] = []
    const kept: T[] = []
    for (const shape of shapes) {
      const existing = this.items.get(shape)
      if (existing !== undefined) {
        kept.push(existing)
        next.set(shape, existing)
      } else {
        const built = this.build(shape)
        added.push(built)
        next.set(shape, built)
      }
    }
    const removed: T[] = []
    for (const [shape, built] of this.items) {
      if (next.has(shape)) continue
      removed.push(built)
      this.dispose(built)
    }
    this.items = next
    return { added, removed, kept }
  }

  /** Disposes everything. */
  clear(): void {
    for (const built of this.items.values()) this.dispose(built)
    this.items = new Map()
  }
}
