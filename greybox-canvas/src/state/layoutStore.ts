import { create } from 'zustand'
import { polygonProblem, recenter, rotatePoint } from '../model/geometry'
import {
  GROUND_ID,
  activeGrid,
  baseGridOf,
  gridById,
  gridOn,
  hasUnsavableNumber,
  gridHeightProblem,
  gridIdOf,
  gridNameProblem,
  isRelative,
  moveShapesToGrid,
  resolveActive,
  roundHeight,
  settleTopGrids,
  stepTarget,
  topGridName,
  topOf,
  withActiveGrid,
  withGridHeight,
  withoutGrid,
  supportHidden,
  wouldLoop,
} from '../model/grids'
import { newGridId, newLabelId, newShapeId, newZoneId } from '../model/ids'
import {
  applyLabel,
  isShapeLabel,
  labelNameProblem,
  labelProblem,
  shapeProblem,
  withLabelChanges,
} from '../model/labels'
import type { LabelChanges } from '../model/labels'
import type { Surface } from '../model/surfaces'
import {
  WORLD_ID,
  activeZone,
  isHidden,
  moveShapesToZone,
  resolveZoneView,
  withActiveZone,
  withZone,
  withZoneHidden,
  withZoneName,
  withoutZone,
  zoneById,
  zoneIdOf,
  zoneNameProblem,
} from '../model/zones'
import { docZones } from '../model/types'
import type { PresetId } from '../model/presets'
import {
  DEFAULT_COLOR,
  DEFAULT_ELEVATION,
  DEFAULT_HEIGHT,
  DEFAULT_WALL_THICKNESS,
  docGrids,
  docLabels,
  emptyDocument,
} from '../model/types'
import type { GridDef, LabelDef, LayoutDocument, Shape, Tool, Vec2 } from '../model/types'
import { MAX_SPLIT, MIN_SPLIT } from './view3dPrefs'

const HISTORY_LIMIT = 200
/** Shown when a change would make a height or elevation too big to be written to a file. */
const TOO_FAR = 'That is too far from the ground to keep.'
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
  /** True between beginGesture and endGesture or cancelGesture, while a drag is in progress. */
  gestureActive: boolean
  /** Points placed so far by the Pen tool, in world cm. */
  penPoints: Vec2[]
  /** Where the Pen's outline will be placed, decided by its first point. Null with no points. */
  penSurface: Surface | null
  /** True while the Labels pop-out is showing. */
  labelMenuOpen: boolean
  /** True while the Grids pop-out is showing. Only one pop-out is open at a time. */
  gridMenuOpen: boolean
  /** Whether the Zones pop-out is open. */
  zoneMenuOpen: boolean
  /**
   * Where the 3D view is: not shown, docked beside the 2D canvas, or in a window of its own.
   * Like everything about the 3D view it is a view setting: not in the layout, not in undo.
   */
  view3d: 'closed' | 'docked' | 'popped'
  /** Whether the 3D view draws the ceilings of rooms. Off lets the insides be seen. */
  ceilings: boolean
  /** The docked 3D panel's share of the space it splits with the 2D canvas, 0.2 to 0.8. */
  split: number
  /** True while the pointer is over the docked 3D view, so its own keys know to act. */
  pointerIn3d: boolean
  /**
   * True while the Space bar is held outside a text box, in either window. Space gives a
   * left-drag back to the view: it pans the 2D canvas and turns the 3D camera.
   */
  spaceHeld: boolean
  /**
   * Lock to grid: when on, every new shape goes on the grid being worked on and tops are not
   * looked for. Shift held at a press does the opposite, for that press.
   */
  lockToGrid: boolean
  /**
   * What a press of the Shape tool or the Pen would build on, as the pointer stands: the shape
   * whose top it is, if any, and the words for the status bar. Null when nothing is aimed.
   */
  placeAim: { targetId: string | null; text: string } | null
  /** Bumped to ask the 3D view to put the whole level back in sight. */
  frameToken: number
  /**
   * Why the latest updateShapes or setFootprint was refused on account of a label or a room, or
   * null. A tool that shows its own text for a refusal should prefer this when it is set.
   */
  lastRefusal: string | null

  setTool(tool: Tool): void
  setActivePreset(id: PresetId): void
  /** Changes the grid for future snapping. Existing shapes are not moved. Not undoable. */
  setGridSize(size: number): void
  /** Selects shapes. Only shapes on the active grid can be selected; other ids are dropped. */
  select(ids: string[]): void
  /**
   * Adds a shape on the active grid, selects it, and returns its new id. The elevation it is
   * given is taken as its height above that grid.
   */
  addShape(shape: Omit<Shape, 'id'>): string
  /** Call once at the start of a drag. Records one undo step for the whole gesture. */
  beginGesture(): void
  /** Call when the drag finishes. If it changed nothing, its undo step is dropped and redo kept. */
  endGesture(): void
  /** Abandons the gesture: restores the layout and redo stack, and drops its undo step. */
  cancelGesture(): void
  /**
   * Patches shapes by id. Pass transient during a gesture so no extra undo steps are made.
   * Refuses the whole call (returns false, changes nothing) if any patched shape would disagree
   * with its label or stop being a sound room; unless transient, it also shows why.
   */
  updateShapes(patches: Record<string, Partial<Shape>>, opts?: { transient?: boolean }): boolean
  /**
   * Replaces a shape's local footprint, keeping every vertex where it is in the world.
   * Refuses (returns false, changes nothing) under three points, with no area, if edges cross,
   * or if the shape's label or room does not allow it. It shows no message; see lastRefusal.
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
  setPenPoints(points: Vec2[]): void
  setPenSurface(surface: Surface | null): void
  cancelCurrent(): void
  openLabelMenu(): void
  closeLabelMenu(): void
  openGridMenu(): void
  closeGridMenu(): void
  openZoneMenu(): void
  closeZoneMenu(): void
  /** Adds a zone and makes it active, as one undo step. Returns its id, or null if the name is refused. */
  addZone(name: string): string | null
  /** Renames a zone, as one undo step. False if the name is refused. */
  renameZone(id: string, name: string): boolean
  /** Deletes a zone, moving its shapes to World, as one undo step. */
  deleteZone(id: string): void
  /** Makes a zone the one new shapes go into, and shows it. A view setting, not an undo step. */
  setActiveZone(id: string): void
  /** Hides or shows a zone. The active zone cannot be hidden. A view setting, not an undo step. */
  setZoneHidden(id: string, hidden: boolean): void
  /** Puts shapes in a zone, as one undo step. */
  moveToZone(shapeIds: string[], zoneId: string): boolean
  setView3d(mode: 'closed' | 'docked' | 'popped'): void
  /** Opens the 3D view docked, or closes it wherever it is. */
  toggleView3d(): void
  setCeilings(on: boolean): void
  /** Sets the docked panel's share of the space. Kept between 0.2 and 0.8; not a number is ignored. */
  setSplit(value: number): void
  setPointerIn3d(inside: boolean): void
  setSpaceHeld(held: boolean): void
  setLockToGrid(on: boolean): void
  setPlaceAim(aim: { targetId: string | null; text: string } | null): void
  frameAll(): void
  /**
   * Makes a grid the one being worked on. Not an undo step. Whatever is selected leaves the
   * selection, since it is on another grid. Ignored for an unknown grid and during a drag.
   */
  setActiveGrid(id: string): void
  /** Makes the next grid up (1) or down (-1) by height active. Does nothing at the ends. */
  stepActiveGrid(direction: 1 | -1): void
  /** Makes a grid and switches to it. Returns its id, or null (with a message) if refused. */
  addGrid(grid: { name: string; height: number }): string | null
  /** Renames a grid or moves it, taking every shape on it along. Ground cannot be changed. */
  updateGrid(id: string, changes: { name?: string; height?: number }): boolean
  /** Deletes a grid and every shape on it, as one undo step. Ground cannot be deleted. */
  deleteGrid(id: string): void
  /**
   * Puts shapes on another grid, keeping each one's height above its grid. Refused if any of
   * them would end up standing on its own top.
   */
  moveToGrid(shapeIds: string[], gridId: string): boolean
  /**
   * Switches to the grid on top of a shape, making it first if the shape has none. That grid
   * follows the shape's top from then on. Returns its id, or null if the shape is not on the
   * active grid.
   */
  buildOnTop(shapeId: string): string | null
  /**
   * Places a new shape on a surface, as one undo step: on the top of a shape, which means on
   * its relative grid, made now as Build on top makes it if it has none, or on a grid's open
   * floor. That grid becomes the one being worked on, and the new shape the selection. Undoing
   * it goes back to the grid that was being worked on before. Returns the new shape's id, or
   * null if it could not be placed, in which case nothing changes.
   */
  placeOn(shape: Omit<Shape, 'id'>, surface: Surface): string | null
  /**
   * What a click in the 3D view does. A shape is selected; if it is on another grid, that grid
   * is switched to first. With "additive" (Shift) a shape of the active grid is added to the
   * selection or taken out. Null, empty space, clears the selection, or with Shift leaves it.
   * Only the Select tool picks; with another tool a click on a shape says so and does nothing.
   * With a menu open, the click only closes the menu.
   */
  pick3d(shapeId: string | null, additive: boolean): void
  /**
   * Leaves the active relative grid for the grid its shape is on, and selects that shape, so
   * its properties, where the relative grid is managed, are what the panel shows next. Does
   * nothing on a plain grid.
   */
  backToSupport(): void
  /**
   * Makes a label and gives it to the shapes named. Returns its id, or null (with a message)
   * if the name or contents are not allowed or a shape could not take it. One undo step.
   */
  addLabel(label: Omit<LabelDef, 'id'>, assignTo?: string[]): string | null
  /** Edits a label and rewrites every shape wearing it. All or nothing. One undo step. */
  updateLabel(id: string, changes: LabelChanges): boolean
  /** Makes a shape label take a shape's outline and height, and gives that shape the label. */
  redefineLabel(id: string, shapeId: string): boolean
  /** Deletes a label. Shapes wearing it keep their values and become free. */
  deleteLabel(id: string): void
  /** Gives shapes a label, replacing any they wear, or with null removes it. All or nothing. */
  assignLabel(shapeIds: string[], labelId: string | null): boolean
  /** Turns shapes into rooms or back into blocks. All or nothing. */
  setRoom(shapeIds: string[], on: boolean): boolean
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

/**
 * Undo and redo usually carry the grid being worked on across, because it is a view setting. A
 * placement switched grid itself, so undoing it goes back to the grid it was made from, and
 * redoing it to the grid it landed on. These mark the entries of the undo history that are the
 * two sides of a placement: one in `past` that an undo of the placement returns to, one in
 * `future` that a redo of it returns to. The mark is moved to whichever layout takes the
 * entry's place each time the step is undone or redone, so it holds however many times round.
 */
const placedBefore = new WeakSet<LayoutDocument>()
const placedAfter = new WeakSet<LayoutDocument>()

/** What the layout and redo stack were when the current gesture began. */
let gesture: { doc: LayoutDocument; future: LayoutDocument[] } | null = null

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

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

  /** The first problem among the named shapes of a candidate layout, or null. */
  const problemIn = (next: LayoutDocument, touched: string[]): string | null => {
    const labels = docLabels(next)
    const ids = new Set(touched)
    for (const sh of next.shapes) {
      if (!ids.has(sh.id)) continue
      const problem = shapeProblem(sh, labels)
      if (!problem) continue
      // A shape the user cannot see is named by its hidden zone, so the refusal makes sense.
      const zone = zoneIdOf(sh)
      if (isHidden(next, zone)) {
        const kind = sh.role === 'room' ? 'A room' : 'A shape'
        return `${kind} in ${zoneById(next, zone)?.name ?? 'a zone'} (hidden): ${problem}`
      }
      return problem
    }
    return null
  }

  const clearRefusal = () => {
    if (get().lastRefusal !== null) set({ lastRefusal: null })
  }

  const refuse = (text: string): false => {
    get().showMessage(text)
    return false
  }

  /**
   * Makes every relative grid in a candidate layout agree with its shape, and words the note
   * for any grid that lost its shape and became an ordinary one.
   */
  const settle = (candidate: LayoutDocument): { doc: LayoutDocument; note: string | null } => {
    const { doc, detached } = settleTopGrids(candidate)
    if (detached.length === 0) return { doc, note: null }
    return {
      doc,
      note:
        detached.length === 1
          ? `${detached[0].name} is now an ordinary grid.`
          : `${detached.length} grids are now ordinary grids.`,
    }
  }

  /**
   * Makes a candidate layout the current one as a single undo step, provided every touched
   * shape is sound in it. Otherwise shows why and changes nothing.
   *
   * The candidate is settled first, so relative grids always agree with their shapes. The
   * layout, the undo history and the selection change in one update: whatever is no longer on
   * the active grid leaves the selection at the same moment.
   */
  const commit = (next: LayoutDocument, touched: string[], message?: string): boolean => {
    const { doc, past, selection, selectedVertex, labelMenuOpen } = get()
    const settled = settle(next)
    if (sameValue(settled.doc, doc)) return true
    // Every layout the store holds must be one that can be saved and read back.
    if (hasUnsavableNumber(settled.doc)) return refuse(TOO_FAR)
    const problem = problemIn(settled.doc, touched)
    if (problem) return refuse(problem)
    const kept = onActive(settled.doc, selection)
    const sameSelection = kept.length === selection.length
    set({
      doc: settled.doc,
      past: [...past, doc].slice(-HISTORY_LIMIT),
      future: [],
      selection: kept,
      selectedVertex: sameSelection ? selectedVertex : null,
      labelMenuOpen: kept.length > 0 && labelMenuOpen,
      // A Pen outline belongs to the grid it was started on.
      ...(activeGrid(settled.doc).id !== activeGrid(doc).id ? { penPoints: [], penSurface: null } : {}),
    })
    const text = [message, settled.note].filter(Boolean).join(' ')
    if (text) get().showMessage(text)
    return true
  }

  /** A layout with its label list replaced. The key is left out when the list is empty. */
  const withLabels = (doc: LayoutDocument, labels: LabelDef[]): LayoutDocument => {
    const { labels: _old, ...rest } = doc
    return labels.length > 0 ? { ...rest, labels } : rest
  }

  const withoutLabel = (shape: Shape): Shape => {
    const { label: _label, ...rest } = shape
    return rest
  }

  /** The ids that name shapes on the layout's active grid: the only ones that may be selected. */
  const onActive = (doc: LayoutDocument, ids: string[]) => {
    if (ids.length === 0) return ids
    const active = activeGrid(doc).id
    const byId = new Map(doc.shapes.map((sh) => [sh.id, sh]))
    // On the grid being worked on, and in a zone that is not hidden.
    return ids.filter((id) => {
      const sh = byId.get(id)
      return sh !== undefined && gridIdOf(sh) === active && !isHidden(doc, zoneIdOf(sh))
    })
  }

  /** Carries the active grid into a layout taken from history, where it is not recorded. */
  const carryActive = (target: LayoutDocument, from: LayoutDocument): LayoutDocument => {
    return withActiveGrid(target, resolveActive(target, activeGrid(from)))
  }

  /**
   * The layout to go back or forward to in the undo history, with the grid being worked on
   * carried over from the current one, or, when the step is a placement, its own.
   */
  const historyStep = (
    stored: LayoutDocument,
    current: LayoutDocument,
    placement: boolean,
  ): LayoutDocument => {
    const target = { ...stored, gridSize: current.gridSize }
    return placement
      ? withActiveGrid(target, resolveActive(target, activeGrid(stored)))
      : carryActive(target, current)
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
    gestureActive: false,
    penPoints: [],
    penSurface: null,
    labelMenuOpen: false,
    gridMenuOpen: false,
    zoneMenuOpen: false,
    view3d: 'closed',
    ceilings: false,
    split: 0.5,
    pointerIn3d: false,
    spaceHeld: false,
    lockToGrid: false,
    placeAim: null,
    frameToken: 0,
    lastRefusal: null,

    setTool: (tool) => set({ tool, selectedVertex: null, penPoints: [], penSurface: null }),
    setActivePreset: (activePreset) => set({ activePreset }),
    setGridSize: (gridSize) => set({ doc: { ...get().doc, gridSize } }),
    select: (ids) => {
      const kept = onActive(get().doc, ids)
      set({
        selection: kept,
        selectedVertex: null,
        labelMenuOpen: kept.length > 0 && get().labelMenuOpen,
      })
    },

    addShape: (shape) => {
      const id = newShapeId()
      record()
      const { doc } = get()
      const grid = activeGrid(doc)
      const { grid: _given, zone: _zone, ...rest } = shape
      const placed: Shape = { ...rest, id }
      if (grid.id !== GROUND_ID) {
        placed.grid = grid.id
        placed.elevation = Math.round((shape.elevation + grid.height) * 1000) / 1000 + 0
      }
      // A new shape goes into the active zone, which is never hidden.
      const zone = activeZone(doc).id
      if (zone !== WORLD_ID) placed.zone = zone
      set({ doc: { ...doc, shapes: [...doc.shapes, placed] }, selection: [id] })
      return id
    },

    beginGesture: () => {
      if (gesture) return
      gesture = { doc: get().doc, future: get().future }
      record()
      set({ gestureActive: true })
    },

    endGesture: () => {
      if (!gesture) return
      const { doc, past } = get()
      if (sameValue(gesture.doc.shapes, doc.shapes)) {
        // Nothing moved, so this gesture should not cost an undo step or the redo stack.
        set({ doc: { ...gesture.doc, gridSize: doc.gridSize }, past: past.slice(0, -1), future: gesture.future })
      }
      gesture = null
      set({ gestureActive: false })
    },

    cancelGesture: () => {
      if (!gesture) return
      const { doc, past } = get()
      set({
        doc: { ...gesture.doc, gridSize: doc.gridSize },
        past: past.slice(0, -1),
        future: gesture.future,
        gestureActive: false,
      })
      gesture = null
    },

    updateShapes: (patches, opts) => {
      clearRefusal()
      if (Object.keys(patches).length === 0) return true
      const { doc } = get()
      const patched = doc.shapes
        .filter((sh) => patches[sh.id])
        .map((sh) => ({ ...sh, ...patches[sh.id] }))
      const labels = docLabels(doc)
      for (const sh of patched) {
        const problem = shapeProblem(sh, labels)
        if (!problem) continue
        set({ lastRefusal: problem })
        if (!opts?.transient) get().showMessage(problem)
        return false
      }
      // A drag in progress. Most drags only move things sideways or reshape them. The lift
      // arrow of the 3D view changes an elevation, and that moves the shape's top, so its
      // relative grid and whatever stands on it are brought along at every step of the drag.
      if (opts?.transient) {
        const lifts = Object.values(patches).some(
          (patch) => 'elevation' in patch || 'height' in patch,
        )
        if (!lifts) {
          applyPatches(patches)
          return true
        }
        set({
          doc: settleTopGrids({
            ...doc,
            shapes: doc.shapes.map((sh) => (patches[sh.id] ? { ...sh, ...patches[sh.id] } : sh)),
          }).doc,
        })
        return true
      }
      // An edit that leaves every value as it was is not worth an undo step.
      const changes = doc.shapes.some((sh) => {
        const patch = patches[sh.id] as Record<string, unknown> | undefined
        if (!patch) return false
        const current = sh as unknown as Record<string, unknown>
        return Object.keys(patch).some((key) => !sameValue(patch[key], current[key]))
      })
      if (!changes) return true
      // A typed height or elevation moves the shape's top, and its relative grid with it, in
      // the same update.
      const next = settleTopGrids({
        ...doc,
        shapes: doc.shapes.map((sh) => (patches[sh.id] ? { ...sh, ...patches[sh.id] } : sh)),
      }).doc
      if (hasUnsavableNumber(next)) {
        set({ lastRefusal: TOO_FAR })
        get().showMessage(TOO_FAR)
        return false
      }
      record()
      set({ doc: next })
      return true
    },

    setFootprint: (id, footprint, opts) => {
      clearRefusal()
      const shape = get().doc.shapes.find((sh) => sh.id === id)
      if (!shape) return false
      if (polygonProblem(footprint) !== null) return false
      const { footprint: local, center } = recenter(footprint)
      const [ox, oy] = rotatePoint(center, shape.rotation)
      const position: Vec2 = [shape.position[0] + ox, shape.position[1] + oy]
      const problem = shapeProblem({ ...shape, footprint: local, position }, docLabels(get().doc))
      if (problem) {
        set({ lastRefusal: problem })
        return false
      }
      if (!opts?.transient) record()
      applyPatches({ [id]: { footprint: local, position } })
      return true
    },

    deleteShapes: (ids) => {
      const { doc, past, selection } = get()
      // Only what is on the active grid can be deleted this way, whatever ids are passed.
      const doomed = new Set(onActive(doc, ids))
      if (doomed.size === 0) return
      // A relative grid built on a deleted shape stays, with what is on it, as an ordinary grid.
      const settled = settle({ ...doc, shapes: doc.shapes.filter((sh) => !doomed.has(sh.id)) })
      set({
        doc: settled.doc,
        past: [...past, doc].slice(-HISTORY_LIMIT),
        future: [],
        selection: selection.filter((id) => !doomed.has(id)),
        selectedVertex: null,
        labelMenuOpen: false,
      })
      if (settled.note) get().showMessage(settled.note)
    },

    duplicateShapes: (ids) => {
      const { doc } = get()
      const wanted = new Set(onActive(doc, ids))
      const sources = doc.shapes.filter((sh) => wanted.has(sh.id))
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
      const { past, future, doc, selection, gestureActive } = get()
      if (past.length === 0 || gestureActive) return
      // The grid size and the active grid are view settings, not part of history, so they
      // carry over. If the active grid does not exist back then, the next one below takes over.
      const stored = past[past.length - 1]
      const placement = placedBefore.has(stored)
      // The zone view (active zone, hidden zones) carries across, as the active grid does.
      const previous = resolveZoneView(historyStep(stored, doc, placement), doc)
      // The layout being left goes to the redo list: mark it if this step is a placement.
      if (placement) placedAfter.add(doc)
      else placedAfter.delete(doc)
      const kept = onActive(previous, selection)
      set({
        doc: previous,
        past: past.slice(0, -1),
        future: [doc, ...future],
        selection: kept,
        selectedVertex: null,
        // The pop-out belongs to the selection, so it goes when the selection does.
        labelMenuOpen: kept.length > 0 && get().labelMenuOpen,
      })
    },

    redo: () => {
      const { past, future, doc, selection, gestureActive } = get()
      if (future.length === 0 || gestureActive) return
      const stored = future[0]
      const placement = placedAfter.has(stored)
      const next = resolveZoneView(historyStep(stored, doc, placement), doc)
      // The layout being left goes back to the undo list: mark it if this step is a placement.
      if (placement) placedBefore.add(doc)
      else placedBefore.delete(doc)
      const kept = onActive(next, selection)
      set({
        doc: next,
        past: [...past, doc],
        future: future.slice(1),
        selection: kept,
        selectedVertex: null,
        labelMenuOpen: kept.length > 0 && get().labelMenuOpen,
      })
    },

    loadDocument: (doc) => {
      gesture = null
      set({
        doc,
        past: [],
        future: [],
        selection: [],
        selectedVertex: null,
        gestureActive: false,
        penPoints: [],
        penSurface: null,
        labelMenuOpen: false,
        gridMenuOpen: false,
        zoneMenuOpen: false,
        lastRefusal: null,
      })
    },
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
    setPenPoints: (penPoints) =>
      set(penPoints.length === 0 ? { penPoints, penSurface: null } : { penPoints }),
    setPenSurface: (penSurface) => set({ penSurface }),
    cancelCurrent: () =>
      set({ cancelToken: get().cancelToken + 1, shapeMenuAt: null, selectedVertex: null }),

    openLabelMenu: () => set({ labelMenuOpen: true, gridMenuOpen: false, zoneMenuOpen: false }),
    closeLabelMenu: () => set({ labelMenuOpen: false }),
    openGridMenu: () =>
      set({ gridMenuOpen: true, labelMenuOpen: false, zoneMenuOpen: false, shapeMenuAt: null }),
    closeGridMenu: () => set({ gridMenuOpen: false }),
    openZoneMenu: () =>
      set({ zoneMenuOpen: true, labelMenuOpen: false, gridMenuOpen: false, shapeMenuAt: null }),
    closeZoneMenu: () => set({ zoneMenuOpen: false }),

    setView3d: (view3d) => set({ view3d, ...(view3d === 'docked' ? {} : { pointerIn3d: false }) }),
    toggleView3d: () => get().setView3d(get().view3d === 'closed' ? 'docked' : 'closed'),
    setCeilings: (ceilings) => set({ ceilings }),
    setSplit: (value) => {
      if (!Number.isFinite(value)) return
      set({ split: Math.min(MAX_SPLIT, Math.max(MIN_SPLIT, value)) })
    },
    setPointerIn3d: (pointerIn3d) => set({ pointerIn3d }),
    setLockToGrid: (lockToGrid) => {
      if (get().lockToGrid !== lockToGrid) set({ lockToGrid })
    },
    setPlaceAim: (placeAim) => {
      if (sameValue(get().placeAim, placeAim)) return
      set({ placeAim })
    },
    setSpaceHeld: (spaceHeld) => {
      // A held key repeats; say so only when it changes.
      if (get().spaceHeld !== spaceHeld) set({ spaceHeld })
    },
    frameAll: () => set({ frameToken: get().frameToken + 1 }),

    setActiveGrid: (id) => {
      const { doc, gestureActive, selection } = get()
      if (gestureActive || id === activeGrid(doc).id || !gridById(doc, id)) return
      const next = withActiveGrid(doc, id)
      // One update: nothing selected on the grid being left is ever seen with the new one.
      set({
        doc: next,
        selection: onActive(next, selection),
        selectedVertex: null,
        penPoints: [],
        penSurface: null,
        labelMenuOpen: false,
      })
    },

    stepActiveGrid: (direction) => {
      const target = stepTarget(get().doc, direction)
      if (target) get().setActiveGrid(target.id)
    },

    addGrid: (grid) => {
      const { doc } = get()
      const grids = docGrids(doc)
      const problem = gridNameProblem(grid.name, grids) ?? gridHeightProblem(grid.height, grids)
      if (problem) {
        refuse(problem)
        return null
      }
      const def: GridDef = {
        id: newGridId(),
        name: grid.name.trim(),
        height: roundHeight(grid.height),
      }
      return commit(withActiveGrid({ ...doc, grids: [...grids, def] }, def.id), [])
        ? def.id
        : null
    },

    updateGrid: (id, changes) => {
      const { doc } = get()
      const grids = docGrids(doc)
      const grid = grids.find((g) => g.id === id)
      if (!grid) return false
      if (changes.height !== undefined && isRelative(grid)) {
        return refuse(`${grid.name} follows the top of its shape. Its height cannot be typed.`)
      }
      const name = changes.name !== undefined ? changes.name.trim() : grid.name
      // A height is checked only when one was typed: a grid that came from a shape's top may
      // sit at a height no typed grid could, and renaming it must still work.
      const problem =
        gridNameProblem(name, grids, id) ??
        (changes.height !== undefined ? gridHeightProblem(changes.height, grids, id) : null)
      if (problem) return refuse(problem)
      const renamed = {
        ...doc,
        grids: grids.map((g) => (g.id === id ? { ...g, name } : g)),
      }
      return commit(
        changes.height !== undefined ? withGridHeight(renamed, id, changes.height) : renamed,
        [],
      )
    },

    deleteGrid: (id) => {
      const { doc } = get()
      const grid = docGrids(doc).find((g) => g.id === id)
      if (!grid) return
      const { doc: next, removed } = withoutGrid(doc, id)
      const shapes = removed === 1 ? '1 shape' : `${removed} shapes`
      // Shapes in hidden zones go too; say how many, since they could not be seen.
      const kept = new Set(next.shapes.map((sh) => sh.id))
      const hidden = doc.shapes.filter((sh) => !kept.has(sh.id) && isHidden(doc, zoneIdOf(sh))).length
      const note = hidden > 0 ? ` (${hidden} in hidden zones)` : ''
      commit(
        next,
        [],
        removed === 0
          ? `Deleted grid ${grid.name}.`
          : `Deleted grid ${grid.name} and ${shapes}${note}.`,
      )
    },

    moveToGrid: (shapeIds, gridId) => {
      const { doc } = get()
      if (!gridById(doc, gridId)) return false
      const ids = onActive(doc, shapeIds)
      if (ids.some((id) => wouldLoop(doc, id, gridId))) {
        return refuse('A shape cannot stand on its own top.')
      }
      const target = gridById(doc, gridId)
      if (target && supportHidden(doc, target)) {
        return refuse('That grid is on top of a shape in a hidden zone.')
      }
      return commit(moveShapesToGrid(doc, ids, gridId), [])
    },

    buildOnTop: (shapeId) => {
      const { doc, gestureActive } = get()
      const shape = doc.shapes.find((sh) => sh.id === shapeId)
      if (gestureActive || !shape || gridIdOf(shape) !== activeGrid(doc).id) return null
      const already = gridOn(doc, shapeId)
      if (already) {
        get().setActiveGrid(already.id)
        return already.id
      }
      const grids = docGrids(doc)
      const def: GridDef = {
        id: newGridId(),
        name: topGridName(shape, grids),
        height: topOf(shape),
        on: shapeId,
      }
      return commit(withActiveGrid({ ...doc, grids: [...grids, def] }, def.id), [])
        ? def.id
        : null
    },

    placeOn: (shape, surface) => {
      const { doc, gestureActive } = get()
      if (gestureActive) return null
      let grids = docGrids(doc)
      let target: GridDef | undefined
      if (surface.kind === 'top') {
        const below = doc.shapes.find((sh) => sh.id === surface.shapeId)
        if (!below) return null
        // Nothing is built on a shape that cannot be seen.
        if (isHidden(doc, zoneIdOf(below))) {
          refuse('That shape is in a hidden zone.')
          return null
        }
        target = gridOn(doc, below.id)
        if (!target) {
          // Made as Build on top makes it.
          target = { id: newGridId(), name: topGridName(below, grids), height: topOf(below), on: below.id }
          grids = [...grids, target]
        }
      } else {
        target = gridById(doc, surface.gridId)
        if (!target) return null
      }
      const id = newShapeId()
      const { grid: _given, zone: _zone, ...rest } = shape
      const placed: Shape = { ...rest, id }
      if (target.id !== GROUND_ID) {
        placed.grid = target.id
        placed.elevation = Math.round((shape.elevation + target.height) * 1000) / 1000 + 0
      }
      const zone = activeZone(doc).id
      if (zone !== WORLD_ID) placed.zone = zone
      const withGrids = grids === docGrids(doc) ? doc : { ...doc, grids }
      const next = withActiveGrid({ ...withGrids, shapes: [...doc.shapes, placed] }, target.id)
      if (!commit(next, [id])) return null
      const after = get()
      // Only the entry this placement put in the undo list is marked: a later step that starts
      // from the new layout is not a placement and carries the grid as usual.
      placedBefore.add(after.past[after.past.length - 1])
      set({ selection: [id] })
      return id
    },

    addZone: (name) => {
      const { doc } = get()
      const problem = zoneNameProblem(name, docZones(doc))
      if (problem) {
        refuse(problem)
        return null
      }
      const id = newZoneId()
      return commit(withActiveZone(withZone(doc, { id, name }), id), []) ? id : null
    },

    renameZone: (id, name) => {
      const { doc } = get()
      if (!docZones(doc).some((zone) => zone.id === id)) return false
      const problem = zoneNameProblem(name, docZones(doc), id)
      if (problem) return refuse(problem)
      return commit(withZoneName(doc, id, name), [])
    },

    deleteZone: (id) => {
      const { doc } = get()
      const zone = docZones(doc).find((z) => z.id === id)
      if (!zone) return
      const { doc: next, moved } = withoutZone(doc, id)
      const shapes = moved === 1 ? '1 shape' : `${moved} shapes`
      commit(
        next,
        [],
        moved === 0
          ? `Deleted zone ${zone.name}.`
          : `Deleted zone ${zone.name}; ${shapes} moved to World.`,
      )
    },

    setActiveZone: (id) => {
      const { doc, selection } = get()
      if (!zoneById(doc, id)) return
      const next = withActiveZone(doc, id)
      set({ doc: next, selection: onActive(next, selection) })
    },

    setZoneHidden: (id, hidden) => {
      const { doc, selection } = get()
      if (!zoneById(doc, id)) return
      if (hidden && activeZone(doc).id === id) {
        get().showMessage('Make another zone active before hiding this one.')
        return
      }
      const next = withZoneHidden(doc, id, hidden)
      const kept = onActive(next, selection)
      // A Pen outline started on the top of a shape that is now hidden would be built on it.
      const pen = get().penSurface
      const penBelow =
        pen?.kind === 'top' ? next.shapes.find((sh) => sh.id === pen.shapeId) : undefined
      const dropPen = penBelow !== undefined && isHidden(next, zoneIdOf(penBelow))
      set({
        doc: next,
        ...(dropPen ? { penPoints: [], penSurface: null } : {}),
        selection: kept,
        selectedVertex: kept.length === selection.length ? get().selectedVertex : null,
        labelMenuOpen: kept.length > 0 && get().labelMenuOpen,
      })
    },

    moveToZone: (shapeIds, zoneId) => {
      const { doc } = get()
      const zone = zoneById(doc, zoneId)
      if (!zone || shapeIds.length === 0) return false
      const moved = shapeIds.filter((id) => doc.shapes.some((sh) => sh.id === id))
      const hidden = isHidden(doc, zoneId)
      const shapes = moved.length === 1 ? '1 shape' : `${moved.length} shapes`
      return commit(
        moveShapesToZone(doc, moved, zoneId),
        [],
        hidden ? `${shapes} moved to ${zone.name}, which is hidden.` : undefined,
      )
    },

    pick3d: (shapeId, additive) => {
      const state = get()
      if (state.labelMenuOpen || state.gridMenuOpen || state.zoneMenuOpen) {
        set({ labelMenuOpen: false, gridMenuOpen: false, zoneMenuOpen: false })
        return
      }
      if (state.tool !== 'select') {
        if (shapeId !== null) {
          state.showMessage('Switch to the Select tool (V) to pick things in 3D.')
        }
        return
      }
      if (state.gestureActive) return
      if (shapeId === null) {
        if (!additive) state.select([])
        return
      }
      const shape = state.doc.shapes.find((sh) => sh.id === shapeId)
      if (!shape) return
      // Only shapes of the grid being worked on can be selected, so a shape of another grid
      // brings its grid with it, and the 2D canvas follows.
      if (gridIdOf(shape) !== activeGrid(state.doc).id) {
        state.setActiveGrid(gridIdOf(shape))
        get().select([shapeId])
        return
      }
      if (!additive) {
        state.select([shapeId])
        return
      }
      const current = state.selection
      state.select(
        current.includes(shapeId) ? current.filter((id) => id !== shapeId) : [...current, shapeId],
      )
    },

    backToSupport: () => {
      const { doc } = get()
      const grid = activeGrid(doc)
      const base = baseGridOf(doc, grid)
      if (grid.on === undefined || !base) return
      get().setActiveGrid(base.id)
      get().select([grid.on])
    },

    addLabel: (label, assignTo) => {
      const { doc } = get()
      const labels = docLabels(doc)
      const def: LabelDef = { ...label, name: label.name.trim(), id: newLabelId() }
      if (def.footprint) def.footprint = recenter(def.footprint).footprint
      const problem = labelNameProblem(def.name, labels) ?? labelProblem(def)
      if (problem) {
        refuse(problem)
        return null
      }
      const ids = onActive(doc, assignTo ?? [])
      const next = {
        ...withLabels(doc, [...labels, def]),
        shapes: doc.shapes.map((sh) => (ids.includes(sh.id) ? applyLabel(sh, def) : sh)),
      }
      return commit(next, ids) ? def.id : null
    },

    updateLabel: (id, changes) => {
      const { doc } = get()
      const labels = docLabels(doc)
      const label = labels.find((l) => l.id === id)
      if (!label) return false
      const def = withLabelChanges(label, changes)
      const problem = labelNameProblem(def.name, labels, id) ?? labelProblem(def)
      if (problem) return refuse(problem)
      const wearers = doc.shapes.filter((sh) => sh.label === id).map((sh) => sh.id)
      const next = {
        ...withLabels(doc, labels.map((l) => (l.id === id ? def : l))),
        shapes: doc.shapes.map((sh) => (sh.label === id ? applyLabel(sh, def) : sh)),
      }
      return commit(next, wearers)
    },

    redefineLabel: (id, shapeId) => {
      const { doc } = get()
      const labels = docLabels(doc)
      const label = labels.find((l) => l.id === id)
      const source = doc.shapes.find((sh) => sh.id === shapeId)
      if (!label || !source || !isShapeLabel(label)) return false
      const def: LabelDef = {
        ...label,
        footprint: source.footprint.map(([x, y]) => [x, y]),
        height: source.height,
      }
      const problem = labelProblem(def)
      if (problem) return refuse(problem)
      const touched = doc.shapes
        .filter((sh) => sh.label === id || sh.id === shapeId)
        .map((sh) => sh.id)
      const next = {
        ...withLabels(doc, labels.map((l) => (l.id === id ? def : l))),
        shapes: doc.shapes.map((sh) => (touched.includes(sh.id) ? applyLabel(sh, def) : sh)),
      }
      return commit(next, touched)
    },

    deleteLabel: (id) => {
      const { doc } = get()
      const labels = docLabels(doc)
      const label = labels.find((l) => l.id === id)
      if (!label) return
      const count = doc.shapes.filter((sh) => sh.label === id).length
      const next = {
        ...withLabels(doc, labels.filter((l) => l.id !== id)),
        shapes: doc.shapes.map((sh) => (sh.label === id ? withoutLabel(sh) : sh)),
      }
      if (commit(next, [])) {
        get().showMessage(
          `Removed label ${label.name} from ${count} ${count === 1 ? 'shape' : 'shapes'}.`,
        )
      }
    },

    assignLabel: (shapeIds, labelId) => {
      const { doc } = get()
      const ids = onActive(doc, shapeIds)
      const label = labelId === null ? null : docLabels(doc).find((l) => l.id === labelId)
      if (label === undefined) return false
      const next = {
        ...doc,
        shapes: doc.shapes.map((sh) => {
          if (!ids.includes(sh.id)) return sh
          return label ? applyLabel(sh, label) : withoutLabel(sh)
        }),
      }
      return commit(next, ids)
    },

    setRoom: (shapeIds, on) => {
      const { doc } = get()
      const ids = onActive(doc, shapeIds)
      const next = {
        ...doc,
        shapes: doc.shapes.map((sh): Shape => {
          if (!ids.includes(sh.id)) return sh
          if (on) {
            return { ...sh, role: 'room', room: sh.room ?? { wallThickness: DEFAULT_WALL_THICKNESS } }
          }
          const { room: _room, ...rest } = sh
          return { ...rest, role: 'block' }
        }),
      }
      return commit(next, ids)
    },
  }
})
