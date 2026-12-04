import { create } from 'zustand'
import { polygonProblem, recenter, rotatePoint } from '../model/geometry'
import { newShapeId } from '../model/ids'
import type { PresetId } from '../model/presets'
import {
  DEFAULT_COLOR,
  DEFAULT_ELEVATION,
  DEFAULT_HEIGHT,
  emptyDocument,
} from '../model/types'
import type { LayoutDocument, Shape, Tool, Vec2 } from '../model/types'

const HISTORY_LIMIT = 200
const MESSAGE_MS = 2500

export interface LayoutState {
  doc: LayoutDocument
  selection: string[]
  tool: Tool
  activePreset: PresetId
  past: LayoutDocument[]
  future: LayoutDocument[]
  /** Pointer position in world cm, or null when it is off the canvas. */
  cursorWorld: Vec2 | null
  /** Short status text that clears itself. */
  message: string | null
  /** Screen position of the open shape menu, or null when closed. */
  shapeMenuAt: Vec2 | null
  /** Vertex picked in the Edit Points tool. */
  selectedVertex: number | null
  /** Bumped by Escape. Tools drop any in-progress work when it changes. */
  cancelToken: number

  setTool(tool: Tool): void
  setActivePreset(id: PresetId): void
  /** Changes the grid for future snapping. Existing shapes are not moved. Not undoable. */
  setGridSize(size: number): void
  select(ids: string[]): void
  /** Adds a shape, selects it, and returns its new id. */
  addShape(shape: Omit<Shape, 'id'>): string
  /** Call once at the start of a drag. Records one undo step for the whole gesture. */
  beginGesture(): void
  /** Abandons the gesture begun with beginGesture: restores the layout and drops its undo step. */
  cancelGesture(): void
  /** Patches shapes by id. Pass transient during a gesture so no extra undo steps are made. */
  updateShapes(patches: Record<string, Partial<Shape>>, opts?: { transient?: boolean }): void
  /**
   * Replaces a shape's local footprint, keeping every vertex where it is in the world.
   * Refuses (returns false, changes nothing) under three points, with no area, or if edges cross.
   */
  setFootprint(id: string, footprint: Vec2[], opts?: { transient?: boolean }): boolean
  deleteShapes(ids: string[]): void
  /** Copies shapes one grid cell down and right, selects the copies, returns their ids. */
  duplicateShapes(ids: string[]): string[]
  nudgeSelection(dx: number, dy: number): void
  undo(): void
  redo(): void
  /** Replaces the whole layout and clears undo history and selection. */
  loadDocument(doc: LayoutDocument): void
  newDocument(): void
  setCursorWorld(p: Vec2 | null): void
  showMessage(text: string): void
  openShapeMenu(at: Vec2): void
  closeShapeMenu(): void
  setSelectedVertex(i: number | null): void
  cancelCurrent(): void
}

/** Fills in the defaults every new shape starts with. */
export function makeShape(
  partial: Partial<Shape> & Pick<Shape, 'position' | 'footprint'>,
): Omit<Shape, 'id'> {
  return {
    role: 'block',
    rotation: 0,
    height: DEFAULT_HEIGHT,
    elevation: DEFAULT_ELEVATION,
    color: DEFAULT_COLOR,
    ...partial,
  }
}

let messageTimer: ReturnType<typeof setTimeout> | undefined

export const useLayoutStore = create<LayoutState>()((set, get) => {
  /** Pushes the current document onto the undo stack and clears redo. */
  const record = () => {
    const { doc, past } = get()
    set({ past: [...past, doc].slice(-HISTORY_LIMIT), future: [] })
  }

  const applyPatches = (patches: Record<string, Partial<Shape>>) => {
    const { doc } = get()
    set({
      doc: {
        ...doc,
        shapes: doc.shapes.map((sh) => (patches[sh.id] ? { ...sh, ...patches[sh.id] } : sh)),
      },
    })
  }

  const existing = (doc: LayoutDocument, ids: string[]) => {
    const present = new Set(doc.shapes.map((sh) => sh.id))
    return ids.filter((id) => present.has(id))
  }

  return {
    doc: emptyDocument(),
    selection: [],
    tool: 'select',
    activePreset: 'rectangle',
    past: [],
    future: [],
    cursorWorld: null,
    message: null,
    shapeMenuAt: null,
    selectedVertex: null,
    cancelToken: 0,

    setTool: (tool) => set({ tool, selectedVertex: null }),
    setActivePreset: (activePreset) => set({ activePreset }),
    setGridSize: (gridSize) => set({ doc: { ...get().doc, gridSize } }),
    select: (ids) => set({ selection: ids, selectedVertex: null }),

    addShape: (shape) => {
      const id = newShapeId()
      record()
      const { doc } = get()
      set({ doc: { ...doc, shapes: [...doc.shapes, { ...shape, id }] }, selection: [id] })
      return id
    },

    beginGesture: () => record(),

    cancelGesture: () => {
      const { past } = get()
      if (past.length === 0) return
      set({ doc: past[past.length - 1], past: past.slice(0, -1) })
    },

    updateShapes: (patches, opts) => {
      if (Object.keys(patches).length === 0) return
      if (!opts?.transient) record()
      applyPatches(patches)
    },

    setFootprint: (id, footprint, opts) => {
      const shape = get().doc.shapes.find((sh) => sh.id === id)
      if (!shape) return false
      if (polygonProblem(footprint) !== null) return false
      const { footprint: local, center } = recenter(footprint)
      const [ox, oy] = rotatePoint(center, shape.rotation)
      const position: Vec2 = [shape.position[0] + ox, shape.position[1] + oy]
      if (!opts?.transient) record()
      applyPatches({ [id]: { footprint: local, position } })
      return true
    },

    deleteShapes: (ids) => {
      const { doc } = get()
      const doomed = new Set(existing(doc, ids))
      if (doomed.size === 0) return
      record()
      set({
        doc: { ...doc, shapes: doc.shapes.filter((sh) => !doomed.has(sh.id)) },
        selection: get().selection.filter((id) => !doomed.has(id)),
        selectedVertex: null,
      })
    },

    duplicateShapes: (ids) => {
      const { doc } = get()
      const sources = doc.shapes.filter((sh) => ids.includes(sh.id))
      if (sources.length === 0) return []
      record()
      const copies: Shape[] = sources.map((sh) => ({
        ...sh,
        id: newShapeId(),
        position: [sh.position[0] + doc.gridSize, sh.position[1] + doc.gridSize],
        footprint: sh.footprint.map(([x, y]) => [x, y]),
      }))
      set({
        doc: { ...doc, shapes: [...doc.shapes, ...copies] },
        selection: copies.map((sh) => sh.id),
      })
      return copies.map((sh) => sh.id)
    },

    nudgeSelection: (dx, dy) => {
      const { doc, selection } = get()
      const patches: Record<string, Partial<Shape>> = {}
      for (const sh of doc.shapes) {
        if (selection.includes(sh.id)) {
          patches[sh.id] = { position: [sh.position[0] + dx, sh.position[1] + dy] }
        }
      }
      get().updateShapes(patches)
    },

    undo: () => {
      const { past, future, doc, selection } = get()
      if (past.length === 0) return
      const previous = past[past.length - 1]
      set({
        doc: previous,
        past: past.slice(0, -1),
        future: [doc, ...future],
        selection: existing(previous, selection),
        selectedVertex: null,
      })
    },

    redo: () => {
      const { past, future, doc, selection } = get()
      if (future.length === 0) return
      const next = future[0]
      set({
        doc: next,
        past: [...past, doc],
        future: future.slice(1),
        selection: existing(next, selection),
        selectedVertex: null,
      })
    },

    loadDocument: (doc) => set({ doc, past: [], future: [], selection: [], selectedVertex: null }),
    newDocument: () => get().loadDocument(emptyDocument()),

    setCursorWorld: (cursorWorld) => set({ cursorWorld }),

    showMessage: (text) => {
      if (messageTimer) clearTimeout(messageTimer)
      set({ message: text })
      messageTimer = setTimeout(() => set({ message: null }), MESSAGE_MS)
    },

    openShapeMenu: (at) => set({ shapeMenuAt: at }),
    closeShapeMenu: () => set({ shapeMenuAt: null }),
    setSelectedVertex: (selectedVertex) => set({ selectedVertex }),
    cancelCurrent: () =>
      set({ cancelToken: get().cancelToken + 1, shapeMenuAt: null, selectedVertex: null }),
  }
})
