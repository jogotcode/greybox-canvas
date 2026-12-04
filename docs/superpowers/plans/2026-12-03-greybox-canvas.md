# Greybox Canvas (Feature One) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A browser canvas where primitive shapes are placed on an Unreal-unit grid, drawn with a pen, vertex-edited, moved, resized and rotated, autosaved, and exported as a JSON layout file.

**Architecture:** A pure TypeScript model layer (types, geometry, snapping, presets, file format) with no React or Konva imports, fully unit tested. A zustand store holds the layout document, selection, active tool and an undo/redo snapshot history. React components render a react-konva Stage; each tool is its own component that reads the store and dispatches actions. No backend.

**Tech Stack:** Vite, React 19, TypeScript, Konva + react-konva, zustand, vitest.

**Spec:** `docs/superpowers/specs/2026-12-03-greybox-canvas-design.md`

## Global Constraints

- All lengths are centimeters; all angles are degrees, positive clockwise on screen. Never scale or convert in storage.
- Grid sizes: `10, 25, 50, 100`; default `100`. Rotation snap step: `15`.
- Defaults for a new shape: `height 300`, `elevation 0`, `role "block"`, `rotation 0`, default placed size `100 x 100`.
- Circle preset is a 16-sided polygon. Every shape is stored as a polygon.
- Footprint is local to the shape, centred on the footprint's bounding-box centre; `position` + `rotation` place it in the world. World vertex = `rotate(local, rotation) + position`.
- Footprint winding is normalised to clockwise on screen on save. With y down, clockwise on screen means shoelace signed area `> 0`.
- File header: `format: "greybox-layout"`, `version: 1`, `units: "cm"`. Unknown fields on the document and on each shape are preserved through import and export.
- Coordinate convention: canvas +x = Unreal +X, canvas +y (down) = Unreal +Y, height and elevation along Unreal +Z.
- Runtime dependencies are exactly: `react`, `react-dom`, `konva`, `react-konva`, `zustand`. Dev tooling may add `vitest` and the Vite/TypeScript toolchain. Nothing else without a reason noted in the commit.
- Snapping is on by default; holding Alt during a gesture disables it for that gesture.
- Keyboard: V select, R shape, P pen, A edit points, Delete/Backspace delete, Ctrl+D duplicate, Ctrl+Z undo, Ctrl+Shift+Z redo, arrows nudge one grid cell, Escape cancel, Enter close pen polygon. Shortcuts are ignored while an input element has focus.
- Commits: one per task, Conventional Commits style, ending with `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`.

## Review Focus

1. **A malformed or foreign JSON file is imported.** Expect a clear error message and the current layout untouched. Test added to Task 5.
2. **A shape is resized through its opposite edge or to zero size.** Expect a minimum of 1 cm per side, never a zero-area or mirrored footprint. Test added to Task 2 (`bakeScale`).
3. **A vertex edit would drop a shape below three vertices or make it self-intersect.** Expect the edit refused and the shape unchanged. Test added to Task 6 (`setFootprint`).
4. **The grid size is changed while shapes exist.** Expect every shape to keep its exact position and size; only future snapping changes. Test added to Task 6.
5. **Local storage holds a corrupt or stale document on startup.** Expect the app to start with an empty layout rather than crash. Test added to Task 6 (`loadFromStorage`).

---

## File Structure

```
greybox-canvas/
  package.json, vite.config.ts, tsconfig.json, index.html
  src/
    main.tsx                 React root
    App.tsx                  Layout: toolbar, canvas, inspector, status bar
    styles.css
    model/
      types.ts               Vec2, Shape, LayoutDocument, Tool, defaults
      ids.ts                 newShapeId()
      geometry.ts            rotation, local<->world, bounds, winding, intersection, rect detection, bakeScale
      snap.ts                GRID_SIZES, snapValue/snapPoint/snapAngle
      presets.ts             PRESETS and polygon generators
      layoutFile.ts          serializeLayout / parseLayout
    state/
      layoutStore.ts         zustand store: doc, selection, tool, history, actions
      persistence.ts         loadFromStorage / saveToStorage against a Storage-like interface
      useAutosave.ts         hook wiring store -> localStorage
    canvas/
      viewport.ts            Viewport type, screenToWorld / worldToScreen, zoomAt
      Canvas.tsx             Stage, pan/zoom, layers, mounts the active tool
      GridLayer.tsx
      ShapeNode.tsx          One shape as a closed Konva Line
      DimensionLabel.tsx     "600 x 400" / "45°" text near a shape
      SelectTool.tsx         click/shift/marquee select, drag move, Transformer
      ShapeTool.tsx          drag-to-place preset
      PenTool.tsx
      EditPointsTool.tsx
    ui/
      Toolbar.tsx            tool buttons, grid selector, file menu
      ShapeMenu.tsx          preset pop-up
      Inspector.tsx
      StatusBar.tsx          cursor cm readout, grid size, transient message
      FileMenu.tsx           New / Export / Import
    hooks/
      useKeyboardShortcuts.ts
      useAltKey.ts           tracks whether Alt is held
```

All model and state files have a sibling `*.test.ts`.

---

### Task 1: Project scaffold

**Files:**
- Create: `greybox-canvas/` via Vite template, `vite.config.ts` (with vitest config), `src/model/smoke.test.ts`

**Interfaces:**
- Produces: a runnable Vite app, `npm test` running vitest, `npm run build` passing.

- [ ] **Step 1: Initialise git at the repository root and scaffold the app**

Run from `C:/Users/josia/Claude Code/UnrealLevelBuildingAplication`:
```bash
git init
npm create vite@latest greybox-canvas -- --template react-ts
cd greybox-canvas
npm install
npm install konva react-konva zustand
npm install -D vitest
```

- [ ] **Step 2: Add vitest to `vite.config.ts` and a `test` script**

In `vite.config.ts` use `defineConfig` from `vitest/config` and add `test: { environment: 'node', include: ['src/**/*.test.ts'] }`. In `package.json` scripts add `"test": "vitest run"`.

- [ ] **Step 3: Write the smoke test**

```ts
// src/model/smoke.test.ts
import { expect, test } from 'vitest'
test('vitest runs', () => { expect(1 + 1).toBe(2) })
```

- [ ] **Step 4: Verify tests and build pass**

Run: `npm test` → Expected: 1 passed.
Run: `npm run build` → Expected: exits 0, `dist/` created.

- [ ] **Step 5: Delete the Vite template demo content**

Replace `src/App.tsx` body with `<div>Greybox Canvas</div>`, merge `src/App.css` and `src/index.css` into one `src/styles.css`, remove `src/assets/react.svg` and `public/vite.svg`. `npm run build` must still pass.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "chore: scaffold greybox-canvas with Vite, React, Konva, zustand, vitest"
```

---

### Task 2: Types and geometry

**Files:**
- Create: `src/model/types.ts`, `src/model/ids.ts`, `src/model/geometry.ts`
- Test: `src/model/geometry.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  ```ts
  export type Vec2 = [number, number]
  export type Role = 'block'
  export type Tool = 'select' | 'shape' | 'pen' | 'editPoints'
  export interface Shape {
    id: string; name?: string; role: Role
    position: Vec2; rotation: number; footprint: Vec2[]
    height: number; elevation: number; color: string
    extra?: Record<string, unknown>
  }
  export interface LayoutDocument {
    gridSize: number; shapes: Shape[]; extra?: Record<string, unknown>
  }
  export const DEFAULT_HEIGHT = 300, DEFAULT_ELEVATION = 0, DEFAULT_SIZE = 100
  export const DEFAULT_COLOR = '#8fa3bf'
  export const COLOR_PALETTE: string[]  // 6 entries, first is DEFAULT_COLOR
  export const emptyDocument = (): LayoutDocument => ({ gridSize: 100, shapes: [] })
  ```
- Produces (`ids.ts`): `newShapeId(): string` returning `'s_' + 12 base36 chars`.
- Produces (`geometry.ts`):
  ```ts
  rotatePoint(p: Vec2, degrees: number): Vec2            // clockwise on screen (y down)
  toWorld(shape: Pick<Shape,'position'|'rotation'|'footprint'>): Vec2[]
  bounds(points: Vec2[]): { min: Vec2; max: Vec2; width: number; height: number; center: Vec2 }
  recenter(points: Vec2[]): { footprint: Vec2[]; center: Vec2 }   // local = points - bbox center
  signedArea(points: Vec2[]): number                       // shoelace; > 0 is clockwise on screen
  normalizeClockwise(points: Vec2[]): Vec2[]
  isSelfIntersecting(points: Vec2[]): boolean              // non-adjacent edges only
  isAxisAlignedRect(points: Vec2[]): boolean               // 4 points, 2 distinct x, 2 distinct y
  bakeScale(points: Vec2[], sx: number, sy: number, minSize?: number): Vec2[]  // minSize default 1
  nearestEdgeIndex(points: Vec2[], p: Vec2): number        // index i of edge (i, i+1) closest to p
  ```

- [ ] **Step 1: Write the failing tests**

```ts
// src/model/geometry.test.ts
import { expect, test } from 'vitest'
import { rotatePoint, toWorld, bounds, recenter, signedArea, normalizeClockwise,
  isSelfIntersecting, isAxisAlignedRect, bakeScale, nearestEdgeIndex } from './geometry'

const sq: [number,number][] = [[-50,-50],[50,-50],[50,50],[-50,50]]

test('rotatePoint 90° is clockwise on screen', () => {
  const [x, y] = rotatePoint([100, 0], 90)
  expect(x).toBeCloseTo(0); expect(y).toBeCloseTo(100)
})
test('toWorld applies rotation then position', () => {
  const w = toWorld({ position: [1000, 500], rotation: 90, footprint: [[100, 0]] })
  expect(w[0][0]).toBeCloseTo(1000); expect(w[0][1]).toBeCloseTo(600)
})
test('bounds and recenter', () => {
  const b = bounds([[0,0],[800,0],[800,20],[0,20]])
  expect(b).toMatchObject({ width: 800, height: 20, center: [400, 10] })
  expect(recenter([[0,0],[800,0],[800,20],[0,20]]))
    .toEqual({ center: [400,10], footprint: [[-400,-10],[400,-10],[400,10],[-400,10]] })
})
test('signedArea positive for clockwise-on-screen square', () => {
  expect(signedArea(sq)).toBeGreaterThan(0)
  expect(signedArea([...sq].reverse())).toBeLessThan(0)
})
test('normalizeClockwise reverses counter-clockwise input only', () => {
  expect(normalizeClockwise([...sq].reverse())).toEqual(sq)
  expect(normalizeClockwise(sq)).toEqual(sq)
})
test('isSelfIntersecting detects a bow-tie', () => {
  expect(isSelfIntersecting([[0,0],[100,100],[100,0],[0,100]])).toBe(true)
  expect(isSelfIntersecting(sq)).toBe(false)
})
test('isAxisAlignedRect', () => {
  expect(isAxisAlignedRect(sq)).toBe(true)
  expect(isAxisAlignedRect([[0,0],[100,0],[100,100]])).toBe(false)
  expect(isAxisAlignedRect([[0,0],[100,10],[100,100],[0,90]])).toBe(false)
})
test('bakeScale scales about origin and clamps to minSize, never mirrors', () => {
  expect(bakeScale(sq, 2, 0.5)).toEqual([[-100,-25],[100,-25],[100,25],[-100,25]])
  const tiny = bakeScale(sq, 0, -1)
  const b = bounds(tiny)
  expect(b.width).toBeCloseTo(1); expect(b.height).toBeCloseTo(100)
  expect(signedArea(tiny)).toBeGreaterThan(0)
})
test('nearestEdgeIndex', () => {
  expect(nearestEdgeIndex(sq, [0, -60])).toBe(0)
  expect(nearestEdgeIndex(sq, [-60, 0])).toBe(3)
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/model/geometry.test.ts` → Expected: FAIL, module not found.

- [ ] **Step 3: Implement `types.ts`, `ids.ts`, `geometry.ts` with the signatures above**

`bakeScale`: compute the input bbox first; the effective factor per axis is `max(|s|, minSize / originalExtent)` (so a zero or tiny factor becomes the one that yields exactly `minSize`), then multiply each point by the effective factors. Negative scale factors are treated as their absolute value so the footprint is never mirrored.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/model/geometry.test.ts` → Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/model
git commit -m "feat(model): shape types and geometry helpers"
```

---

### Task 3: Snapping

**Files:**
- Create: `src/model/snap.ts`
- Test: `src/model/snap.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const GRID_SIZES = [10, 25, 50, 100] as const
  export const DEFAULT_GRID = 100
  export const ROTATION_STEP = 15
  snapValue(v: number, step: number): number
  snapPoint(p: Vec2, step: number): Vec2
  snapAngle(deg: number): number          // to ROTATION_STEP, normalised to [0, 360)
  maybeSnapPoint(p: Vec2, step: number, snapping: boolean): Vec2
  ```

- [ ] **Step 1: Write the failing tests**

```ts
// src/model/snap.test.ts
import { expect, test } from 'vitest'
import { snapValue, snapPoint, snapAngle, maybeSnapPoint, GRID_SIZES } from './snap'
test('grid sizes match Unreal snap steps', () => expect([...GRID_SIZES]).toEqual([10,25,50,100]))
test('snapValue rounds to nearest step', () => {
  expect(snapValue(149, 100)).toBe(100); expect(snapValue(150, 100)).toBe(200)
  expect(snapValue(-37, 25)).toBe(-25)
})
test('snapPoint snaps both axes', () => expect(snapPoint([149, 151], 100)).toEqual([100, 200]))
test('snapAngle to 15° and wraps', () => {
  expect(snapAngle(22)).toBe(15); expect(snapAngle(23)).toBe(30); expect(snapAngle(-7)).toBe(0)
  expect(snapAngle(367)).toBe(0); expect(snapAngle(359)).toBe(0)
})
test('maybeSnapPoint passes through when snapping is off', () =>
  expect(maybeSnapPoint([149, 151], 100, false)).toEqual([149, 151]))
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/model/snap.test.ts` → Expected: FAIL.

- [ ] **Step 3: Implement `snap.ts`**

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/model/snap.test.ts` → Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/model/snap.ts src/model/snap.test.ts
git commit -m "feat(model): grid and rotation snapping"
```

---

### Task 4: Shape presets

**Files:**
- Create: `src/model/presets.ts`
- Test: `src/model/presets.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type PresetId = 'rectangle' | 'square' | 'triangle' | 'rightTriangle'
    | 'pentagon' | 'hexagon' | 'octagon' | 'circle'
  export interface Preset { id: PresetId; label: string; lockAspect: boolean
    generate(width: number, height: number): Vec2[] }   // local footprint centred on (0,0)
  export const PRESETS: Preset[]   // in the order listed in PresetId
  export function presetById(id: PresetId): Preset
  ```
- Geometry pinned: rectangle corners at `(±w/2, ±h/2)`. Triangle apex `(0,-h/2)`, base `(-w/2,h/2)`,`(w/2,h/2)`. Right triangle `(-w/2,-h/2)`, `(-w/2,h/2)`, `(w/2,h/2)` (right angle bottom-left). Regular n-gons: vertex k at angle `-90° + k·360/n`, `x = (w/2)cos, y = (h/2)sin`, first vertex at top. Circle is n = 16. All outputs clockwise on screen.

- [ ] **Step 1: Write the failing tests**

```ts
// src/model/presets.test.ts
import { expect, test } from 'vitest'
import { PRESETS, presetById } from './presets'
import { bounds, signedArea, isAxisAlignedRect } from './geometry'
test('eight presets in spec order', () =>
  expect(PRESETS.map(p => p.id)).toEqual(['rectangle','square','triangle','rightTriangle','pentagon','hexagon','octagon','circle']))
test('every preset fits its box, is centred and clockwise', () => {
  for (const p of PRESETS) {
    const pts = p.generate(600, 400)
    const b = bounds(pts)
    expect(b.width).toBeCloseTo(600); expect(b.height).toBeCloseTo(400)
    expect(b.center[0]).toBeCloseTo(0); expect(b.center[1]).toBeCloseTo(0)
    expect(signedArea(pts)).toBeGreaterThan(0)
  }
})
test('vertex counts', () => {
  const n = (id: any) => presetById(id).generate(100, 100).length
  expect(n('rectangle')).toBe(4); expect(n('triangle')).toBe(3); expect(n('rightTriangle')).toBe(3)
  expect(n('pentagon')).toBe(5); expect(n('hexagon')).toBe(6); expect(n('octagon')).toBe(8); expect(n('circle')).toBe(16)
})
test('rectangle and square are axis-aligned rects; square locks aspect', () => {
  expect(isAxisAlignedRect(presetById('rectangle').generate(300, 100))).toBe(true)
  expect(presetById('square').lockAspect).toBe(true)
  expect(presetById('rectangle').lockAspect).toBe(false)
})
```

- [ ] **Step 2: Run tests to verify they fail** → `npx vitest run src/model/presets.test.ts` → FAIL.

- [ ] **Step 3: Implement `presets.ts`**

Regular polygons from the pinned formula will not have an exact bbox of `(w, h)` for odd n; after generating, rescale and recenter so the bbox is exactly `(w, h)` centred on the origin (use `bounds` and `recenter` from geometry).

- [ ] **Step 4: Run tests to verify they pass** → PASS.

- [ ] **Step 5: Commit**

```bash
git add src/model/presets.ts src/model/presets.test.ts
git commit -m "feat(model): primitive shape presets"
```

---

### Task 5: Layout file format

**Files:**
- Create: `src/model/layoutFile.ts`
- Test: `src/model/layoutFile.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const FILE_FORMAT = 'greybox-layout', FILE_VERSION = 1
  serializeLayout(doc: LayoutDocument): string          // pretty JSON, 2-space
  parseLayout(text: string): { ok: true; doc: LayoutDocument } | { ok: false; error: string }
  ```
- Serialisation writes `format`, `version`, `units: "cm"`, `gridSize`, `shapes`, then spreads `doc.extra`; each shape writes its known fields with `footprint` passed through `normalizeClockwise`, then spreads `shape.extra`.
- Parsing accepts `format === 'greybox-layout'` and any `version >= 1`; requires `shapes` to be an array; each shape requires `id` string, `position` Vec2, `footprint` array of ≥3 Vec2, numeric `rotation`, `height`, `elevation`; fills `role` (default `'block'`), `color` (default) and `name` if missing; any other keys go to `extra`. Any failure returns `ok: false` with an error naming what was wrong (e.g. `shapes[2].footprint must have at least 3 points`).

- [ ] **Step 1: Write the failing tests**

```ts
// src/model/layoutFile.test.ts
import { expect, test } from 'vitest'
import { serializeLayout, parseLayout } from './layoutFile'
import type { LayoutDocument } from './types'

const doc: LayoutDocument = { gridSize: 50, shapes: [{
  id: 's_abc', name: 'north wall', role: 'block', position: [400, 10], rotation: 0,
  footprint: [[-400,10],[400,10],[400,-10],[-400,-10]], height: 300, elevation: 0, color: '#8fa3bf',
}] }

test('serialize writes header, units and clockwise footprint', () => {
  const json = JSON.parse(serializeLayout(doc))
  expect(json).toMatchObject({ format: 'greybox-layout', version: 1, units: 'cm', gridSize: 50 })
  expect(json.shapes[0].footprint).toEqual([[-400,-10],[400,-10],[400,10],[-400,10]])
})
test('round trip preserves known fields', () => {
  const r = parseLayout(serializeLayout(doc))
  expect(r.ok).toBe(true)
  if (r.ok) expect(r.doc.shapes[0]).toMatchObject({ id: 's_abc', position: [400,10], height: 300 })
})
test('unknown fields survive import and export', () => {
  const text = JSON.stringify({ format: 'greybox-layout', version: 2, units: 'cm', gridSize: 100,
    futureDocField: 1, shapes: [{ id: 's_1', position: [0,0], rotation: 0, height: 300, elevation: 0,
    footprint: [[0,0],[100,0],[100,100]], role: 'room', doorways: [1] }] })
  const r = parseLayout(text); expect(r.ok).toBe(true)
  if (!r.ok) return
  const out = JSON.parse(serializeLayout(r.doc))
  expect(out.futureDocField).toBe(1); expect(out.shapes[0].doorways).toEqual([1]); expect(out.shapes[0].role).toBe('room')
})
test('fills defaults for optional fields', () => {
  const r = parseLayout(JSON.stringify({ format: 'greybox-layout', version: 1, units: 'cm', gridSize: 100,
    shapes: [{ id: 's_1', position: [0,0], rotation: 0, height: 300, elevation: 0, footprint: [[0,0],[100,0],[100,100]] }] }))
  expect(r.ok && r.doc.shapes[0].role).toBe('block')
  expect(r.ok && r.doc.shapes[0].color).toBe('#8fa3bf')
})
test('rejects garbage, wrong format and bad shapes with a message', () => {
  expect(parseLayout('not json')).toMatchObject({ ok: false })
  expect(parseLayout('{"format":"other"}')).toMatchObject({ ok: false, error: expect.stringContaining('format') })
  const bad = parseLayout(JSON.stringify({ format: 'greybox-layout', version: 1, units: 'cm', gridSize: 100,
    shapes: [{ id: 's_1', position: [0,0], rotation: 0, height: 300, elevation: 0, footprint: [[0,0],[1,1]] }] }))
  expect(bad).toMatchObject({ ok: false, error: expect.stringContaining('shapes[0]') })
})
```

Note: `Role` in `types.ts` is `'block'` only, but parsed files may carry other role strings. Widen `Role` to `string` with `'block'` as the documented default, or type it as `'block' | (string & {})`, so the unknown-fields test compiles.

- [ ] **Step 2: Run tests to verify they fail** → FAIL.

- [ ] **Step 3: Implement `layoutFile.ts`**

- [ ] **Step 4: Run tests to verify they pass** → PASS.

- [ ] **Step 5: Commit**

```bash
git add src/model
git commit -m "feat(model): layout file serialize and parse"
```

---

### Task 6: Layout store, history and persistence

**Files:**
- Create: `src/state/layoutStore.ts`, `src/state/persistence.ts`, `src/state/useAutosave.ts`
- Test: `src/state/layoutStore.test.ts`, `src/state/persistence.test.ts`

**Interfaces:**
- Produces (`layoutStore.ts`, zustand `create`):
  ```ts
  export interface LayoutState {
    doc: LayoutDocument
    selection: string[]
    tool: Tool                       // default 'select'
    activePreset: PresetId           // default 'rectangle'
    past: LayoutDocument[]; future: LayoutDocument[]
    cursorWorld: Vec2 | null         // set by the canvas, read by the status bar
    message: string | null           // transient status message
    shapeMenuAt: Vec2 | null         // screen position of the open shape menu
    selectedVertex: number | null    // used by the Edit Points tool
    cancelToken: number              // incremented by Escape; tools reset when it changes
    setTool(tool: Tool): void
    setActivePreset(id: PresetId): void
    setGridSize(size: number): void                   // no history entry
    select(ids: string[]): void
    addShape(shape: Omit<Shape, 'id'>): string        // history; returns id; selects it
    beginGesture(): void                              // pushes history once; clears future
    updateShapes(patches: Record<string, Partial<Shape>>, opts?: { transient?: boolean }): void
                                                      // transient: no history (use after beginGesture)
    setFootprint(id: string, footprint: Vec2[]): boolean  // false and no change if <3 points or self-intersecting; recenters
    deleteShapes(ids: string[]): void
    duplicateShapes(ids: string[]): string[]          // offset by +gridSize on both axes; selects copies
    nudgeSelection(dx: number, dy: number): void      // history
    undo(): void; redo(): void
    loadDocument(doc: LayoutDocument): void           // clears history and selection
    newDocument(): void
    setCursorWorld(p: Vec2 | null): void
    showMessage(text: string): void                   // auto-clears after 2500 ms
    openShapeMenu(at: Vec2): void; closeShapeMenu(): void
    setSelectedVertex(i: number | null): void
    cancelCurrent(): void                             // cancelToken++, closes menu, selectedVertex null
  }
  export const useLayoutStore = create<LayoutState>(...)
  export function makeShape(partial: Partial<Shape> & Pick<Shape,'position'|'footprint'>): Omit<Shape,'id'>
      // fills role 'block', rotation 0, height 300, elevation 0, color DEFAULT_COLOR
  ```
- Produces (`persistence.ts`):
  ```ts
  export const STORAGE_KEY = 'greybox-canvas:layout'
  export interface StorageLike { getItem(k: string): string | null; setItem(k: string, v: string): void }
  loadFromStorage(storage: StorageLike): LayoutDocument   // emptyDocument() on missing or invalid
  saveToStorage(storage: StorageLike, doc: LayoutDocument): void
  ```
- Produces (`useAutosave.ts`): `useAutosave(): void`, subscribes to `doc` and calls `saveToStorage(window.localStorage, doc)` on every change; on mount calls `loadDocument(loadFromStorage(window.localStorage))` once.
- History: `past` holds snapshots of `doc` before each history-recording change; `undo` moves current to `future`; any new recorded change clears `future`. `setFootprint` recenters via `recenter` and adjusts `position` by the rotated center offset so world vertices stay put.

- [ ] **Step 1: Write the failing store tests**

```ts
// src/state/layoutStore.test.ts
import { beforeEach, expect, test } from 'vitest'
import { useLayoutStore, makeShape } from './layoutStore'
import { toWorld } from '../model/geometry'

const sq = () => makeShape({ position: [100, 100], footprint: [[-50,-50],[50,-50],[50,50],[-50,50]] })
const s = () => useLayoutStore.getState()
beforeEach(() => s().newDocument())

test('makeShape fills defaults', () =>
  expect(sq()).toMatchObject({ role: 'block', rotation: 0, height: 300, elevation: 0, color: '#8fa3bf' }))
test('addShape returns id, selects it, records history', () => {
  const id = s().addShape(sq())
  expect(s().doc.shapes[0].id).toBe(id); expect(s().selection).toEqual([id]); expect(s().past.length).toBe(1)
})
test('undo and redo', () => {
  const id = s().addShape(sq()); s().undo()
  expect(s().doc.shapes).toHaveLength(0); s().redo(); expect(s().doc.shapes[0].id).toBe(id)
})
test('gesture records one history entry for many transient updates', () => {
  const id = s().addShape(sq()); const before = s().past.length
  s().beginGesture()
  s().updateShapes({ [id]: { position: [200, 100] } }, { transient: true })
  s().updateShapes({ [id]: { position: [300, 100] } }, { transient: true })
  expect(s().past.length).toBe(before + 1)
  s().undo(); expect(s().doc.shapes[0].position).toEqual([100, 100])
})
test('setFootprint refuses <3 points and self-intersection, keeps world position', () => {
  const id = s().addShape(sq())
  expect(s().setFootprint(id, [[0,0],[1,1]])).toBe(false)
  expect(s().setFootprint(id, [[0,0],[100,100],[100,0],[0,100]])).toBe(false)
  expect(s().doc.shapes[0].footprint).toHaveLength(4)
  expect(s().setFootprint(id, [[-50,-50],[150,-50],[150,50],[-50,50]])).toBe(true)
  const sh = s().doc.shapes[0]
  expect(sh.position).toEqual([150, 100])
  expect(toWorld(sh)[1]).toEqual([250, 50])
})
test('duplicate offsets by grid size and selects copies', () => {
  const id = s().addShape(sq()); const [copy] = s().duplicateShapes([id])
  expect(s().doc.shapes.find(x => x.id === copy)!.position).toEqual([200, 200])
  expect(s().selection).toEqual([copy])
})
test('delete, nudge', () => {
  const id = s().addShape(sq()); s().nudgeSelection(100, 0)
  expect(s().doc.shapes[0].position).toEqual([200, 100])
  s().deleteShapes([id]); expect(s().doc.shapes).toHaveLength(0); expect(s().selection).toEqual([])
})
test('changing grid size leaves shapes untouched', () => {
  s().addShape(sq()); s().setGridSize(25)
  expect(s().doc.gridSize).toBe(25); expect(s().doc.shapes[0].position).toEqual([100, 100])
})
test('loadDocument clears history and selection', () => {
  s().addShape(sq()); s().loadDocument({ gridSize: 100, shapes: [] })
  expect(s().past).toEqual([]); expect(s().selection).toEqual([])
})
```

```ts
// src/state/persistence.test.ts
import { expect, test } from 'vitest'
import { loadFromStorage, saveToStorage, STORAGE_KEY } from './persistence'
const mem = () => { const m = new Map<string,string>(); return {
  getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } } }
test('round trip', () => {
  const st = mem(); saveToStorage(st, { gridSize: 50, shapes: [] })
  expect(loadFromStorage(st)).toEqual({ gridSize: 50, shapes: [] })
})
test('missing or corrupt storage yields an empty document', () => {
  expect(loadFromStorage(mem())).toEqual({ gridSize: 100, shapes: [] })
  const st = mem(); st.setItem(STORAGE_KEY, '{bad'); expect(loadFromStorage(st)).toEqual({ gridSize: 100, shapes: [] })
})
```

- [ ] **Step 2: Run tests to verify they fail** → `npx vitest run src/state` → FAIL.

- [ ] **Step 3: Implement `layoutStore.ts`, `persistence.ts`, `useAutosave.ts`**

Persistence stores `serializeLayout(doc)` and reads with `parseLayout`. The store test for persistence round trip compares with `toEqual`, so `loadFromStorage` must not add an `extra` key when the file has no unknown fields.

- [ ] **Step 4: Run tests to verify they pass** → `npm test` → all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/state
git commit -m "feat(state): layout store with undo history and local autosave"
```

---

### Task 7: Canvas shell, viewport, grid and status bar

**Files:**
- Create: `src/canvas/viewport.ts`, `src/canvas/Canvas.tsx`, `src/canvas/GridLayer.tsx`, `src/ui/StatusBar.tsx`, `src/hooks/useAltKey.ts`
- Modify: `src/App.tsx`, `src/styles.css`
- Test: `src/canvas/viewport.test.ts`

**Interfaces:**
- Produces (`viewport.ts`):
  ```ts
  export interface Viewport { x: number; y: number; scale: number }   // Konva stage position and scale; scale = px per cm
  export const MIN_SCALE = 0.02, MAX_SCALE = 4, INITIAL_SCALE = 0.5
  screenToWorld(v: Viewport, p: Vec2): Vec2
  worldToScreen(v: Viewport, p: Vec2): Vec2
  zoomAt(v: Viewport, screenPoint: Vec2, factor: number): Viewport   // keeps screenPoint fixed, clamps scale
  ```
- Produces (`Canvas.tsx`): `<Canvas />` renders a full-size react-konva `Stage`; owns `viewport` state; wheel zooms by `1.1` per tick around the cursor; middle-drag or space+left-drag pans; writes the pointer's world position with `setCursorWorld`. Renders `<GridLayer viewport size />`, a shapes `Layer` (empty until Task 8) and a tool overlay `Layer`.
- Produces (`GridLayer.tsx`): draws grid lines every `doc.gridSize` cm, a heavier line every 10 cells, and origin axes; skips minor lines when `gridSize * scale < 6` px.
- Produces (`useAltKey.ts`): `useAltKey(): boolean` via keydown/keyup/blur listeners.
- Produces (`StatusBar.tsx`): shows `X 1234 cm  Y -200 cm` (rounded) or `—` when the cursor is off-canvas, `Grid 100 cm`, and `message` when set.
- `App.tsx` layout: toolbar placeholder on top, canvas filling the middle, status bar at the bottom, inspector slot on the right (empty for now). `App` calls `useAutosave()`.

- [ ] **Step 1: Write the failing viewport tests**

```ts
// src/canvas/viewport.test.ts
import { expect, test } from 'vitest'
import { screenToWorld, worldToScreen, zoomAt, MAX_SCALE } from './viewport'
const v = { x: 100, y: 50, scale: 0.5 }
test('screen<->world inverse', () => {
  expect(screenToWorld(v, [100, 50])).toEqual([0, 0])
  expect(screenToWorld(v, [200, 50])).toEqual([200, 0])
  expect(worldToScreen(v, screenToWorld(v, [333, 77]))).toEqual([333, 77])
})
test('zoomAt keeps the point under the cursor fixed and clamps', () => {
  const z = zoomAt(v, [300, 300], 2)
  expect(screenToWorld(z, [300, 300])).toEqual(screenToWorld(v, [300, 300]))
  expect(zoomAt(v, [0, 0], 1000).scale).toBe(MAX_SCALE)
})
```

- [ ] **Step 2: Run to verify fail** → FAIL.

- [ ] **Step 3: Implement `viewport.ts`** → tests PASS.

- [ ] **Step 4: Implement `Canvas.tsx`, `GridLayer.tsx`, `useAltKey.ts`, `StatusBar.tsx`, wire `App.tsx` and `useAutosave`**

The Stage size tracks its container with a `ResizeObserver`.

- [ ] **Step 5: Verify in the browser**

Run: `npm run dev`, open the URL. Expected: a grid fills the window, wheel zooms around the cursor, middle-drag pans, the status bar shows the cursor position in cm changing as the mouse moves, and `npm run build` passes.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(canvas): stage with pan, zoom, grid and status bar"
```

---

### Task 8: Shape rendering and the Select tool

**Files:**
- Create: `src/canvas/ShapeNode.tsx`, `src/canvas/SelectTool.tsx`, `src/canvas/DimensionLabel.tsx`, `src/hooks/useKeyboardShortcuts.ts`
- Modify: `src/canvas/Canvas.tsx`, `src/App.tsx`

**Interfaces:**
- Consumes: store actions from Task 6, `bakeScale`, `isAxisAlignedRect`, `toWorld`, `bounds` from Task 2, `snapPoint`, `snapAngle` from Task 3, `useAltKey`.
- Produces (`ShapeNode.tsx`): `<ShapeNode shape selected />` renders a closed `Line` with `points` from the local footprint, `x/y` = position, `rotation`, `fill` = color, stroke darker; `name="shape"` and `id={shape.id}` so the Transformer and hit tests can find it. Draggable only when the Select tool is active.
- Produces (`DimensionLabel.tsx`): `<DimensionLabel shape text? />` draws `"{w} x {h}"` (world bbox in whole cm) or the given text just above the shape's world bbox, scaled by `1 / viewport.scale` so it stays readable at any zoom.
- Produces (`SelectTool.tsx`): mounted inside the overlay layer when `tool === 'select'`:
  - click a shape selects it; shift-click toggles; click empty canvas clears; drag on empty canvas draws a marquee and selects every shape whose world bbox intersects it.
  - dragging a shape moves the whole selection; `dragstart` calls `beginGesture`, `dragmove` snaps the dragged node's position with `snapPoint(…, gridSize)` unless Alt is held and applies the same delta to other selected nodes transiently; `dragend` commits with a non-transient `updateShapes`.
  - a Konva `Transformer` attaches to the selected nodes with `rotateEnabled`, `rotationSnaps` = multiples of 15 (empty while Alt is held), `keepRatio` when Shift is held, `enabledAnchors` all eight for axis-aligned rect footprints and only the four corners otherwise, `boundBoxFunc` enforcing a 1 cm minimum.
  - on `transformend`, for each node: read `scaleX/scaleY/rotation/x/y`, call `bakeScale(footprint, scaleX, scaleY)`, reset node scale to 1, snap resulting bbox width and height to the grid for axis-aligned rects (unless Alt), snap rotation with `snapAngle` (unless Alt), snap position, and `updateShapes` non-transiently.
  - shows `DimensionLabel` on the selection while dragging or transforming, with the angle text while rotating.
- Produces (`useKeyboardShortcuts.ts`): `useKeyboardShortcuts()` installed in `App`: tool keys V/R/P/A, Delete/Backspace → `deleteShapes(selection)`, Ctrl+D → `duplicateShapes`, Ctrl+Z / Ctrl+Shift+Z → undo/redo, arrows → `nudgeSelection(±gridSize)`, Escape → `cancelCurrent()` then `select([])`. Ignored when `event.target` is an input, textarea or select.

- [ ] **Step 1: Mount shapes and the Select tool in `Canvas.tsx`; implement the files above**

- [ ] **Step 2: Add a temporary dev seed**

Behind `import.meta.env.DEV` and an empty document, add two shapes via `addShape(makeShape(...))` so there is something to select. Remove in Task 9 once the Shape tool exists.

- [ ] **Step 3: Verify in the browser**

Expected: shapes render; click and shift-click select; marquee works; dragging snaps to the grid and shows `w x h`; Alt-drag is free; corner handles resize and the label updates; the rotate handle snaps to 15° and shows the angle; after resizing a rotated rectangle its handles still align with its edges; Delete, Ctrl+D, arrows, Ctrl+Z all behave. `npm test` and `npm run build` pass.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat(canvas): shape rendering and select tool with move, resize, rotate"
```

---

### Task 9: Shape tool and shape menu

**Files:**
- Create: `src/canvas/ShapeTool.tsx`, `src/ui/ShapeMenu.tsx`, `src/ui/Toolbar.tsx`
- Modify: `src/canvas/Canvas.tsx`, `src/App.tsx`

**Interfaces:**
- Consumes: `PRESETS`, `presetById`, `makeShape`, `addShape`, `snapPoint`, `DimensionLabel`, `shapeMenuAt`, `openShapeMenu`, `closeShapeMenu`.
- Produces (`ShapeMenu.tsx`): `<ShapeMenu />` renders when `shapeMenuAt` is set, positioned at it, listing `PRESETS` by label; choosing one calls `setActivePreset(id)`, `setTool('shape')`, `closeShapeMenu()`. Escape or clicking outside closes it. Opened by the toolbar Shape button (anchored under the button) and by right-click on empty canvas (anchored at the pointer).
- Produces (`ShapeTool.tsx`): active when `tool === 'shape'`. Pointer down on empty canvas records a snapped start; drag shows a preview `Line` of `presetById(activePreset).generate(w, h)` positioned at the drag's bbox centre, with `DimensionLabel`; a `lockAspect` preset forces `h = w`. Pointer up: if the drag moved less than one grid cell on both axes, place at `DEFAULT_SIZE x DEFAULT_SIZE` centred on the snapped click point; otherwise place with the dragged size (minimum one grid cell per axis). Calls `addShape(makeShape({ position, footprint, name: preset.label }))`. Tool stays active for repeated placement; Escape returns to Select.
- Produces (`Toolbar.tsx`): buttons Select / Shape / Pen / Edit Points in that order with the active one highlighted and the shortcut letter in each `title`, a grid-size `<select>` over `GRID_SIZES` bound to `setGridSize`, and a slot for the file menu (Task 12).

- [ ] **Step 1: Implement the files and remove the Task 8 dev seed**

- [ ] **Step 2: Verify in the browser**

Expected: toolbar Shape button opens the menu; right-click on empty canvas opens it at the pointer; choosing Hexagon then dragging draws a hexagon fitted to the snapped drag box with its dimensions shown; a plain click places a 100 x 100 hexagon; Square stays square while dragging; grid selector changes the grid and snapping without moving existing shapes. Tests and build pass.

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat(canvas): shape tool with preset pop-up menu and toolbar"
```

---

### Task 10: Pen tool

**Files:**
- Create: `src/canvas/PenTool.tsx`
- Modify: `src/canvas/Canvas.tsx`

**Interfaces:**
- Consumes: `maybeSnapPoint`, `isSelfIntersecting`, `recenter`, `makeShape`, `addShape`, `cancelToken`, `showMessage`.
- Produces: active when `tool === 'pen'`. Keeps `points: Vec2[]` in component state. Click adds a snapped point (Alt for free). Renders placed segments, a rubber-band segment to the cursor, and a highlighted first vertex. Closing happens on click within 10 screen px of the first vertex, Enter, or double-click; closing with fewer than 3 points is ignored. On close: if `isSelfIntersecting(points)` call `showMessage('Shape crosses itself')` and keep the points for editing; otherwise `recenter`, `addShape(makeShape({ position: center, footprint, name: 'Polygon' }))`, clear points. Escape (via `cancelToken`) clears the in-progress points on the first press and returns to Select on the second.

- [ ] **Step 1: Implement `PenTool.tsx` and mount it**

- [ ] **Step 2: Verify in the browser**

Expected: clicks place grid-snapped points with a rubber band; clicking the first point closes and creates a shape selectable with V; Enter closes; a bow-tie shows "Shape crosses itself" and nothing is created; Escape cancels. Tests and build pass.

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat(canvas): pen tool for custom polygons"
```

---

### Task 11: Edit Points tool

**Files:**
- Create: `src/canvas/EditPointsTool.tsx`
- Modify: `src/canvas/Canvas.tsx`, `src/hooks/useKeyboardShortcuts.ts`

**Interfaces:**
- Consumes: `toWorld`, `rotatePoint`, `nearestEdgeIndex`, `maybeSnapPoint`, `setFootprint`, `beginGesture`, `showMessage`, `selectedVertex`, `setSelectedVertex`.
- Produces: active when `tool === 'editPoints'`. Clicking a shape selects it (single selection). For the selected shape, draws a draggable circle handle at each world vertex. Dragging a handle: `dragstart` → `beginGesture`; `dragmove` → snap the world point, convert back to local (`rotatePoint(world - position, -rotation)`), build the new footprint and call `setFootprint` (which recenters; the handle positions re-derive from the store each render); if `setFootprint` returns false the handle snaps back and `showMessage('Shape crosses itself')`. Clicking on an edge (not a handle) inserts a vertex at the snapped click point after `nearestEdgeIndex`. Clicking a handle sets `selectedVertex`; in `useKeyboardShortcuts`, while `tool === 'editPoints'` and `selectedVertex !== null`, Delete removes that vertex via `setFootprint` instead of deleting the shape, with `showMessage('A shape needs at least 3 points')` when refused.

- [ ] **Step 1: Implement `EditPointsTool.tsx`, mount it, extend the Delete shortcut**

- [ ] **Step 2: Verify in the browser**

Expected: A then click a rotated rectangle shows four handles on its corners; dragging one moves only that corner, snapped, with the shape's other corners fixed in the world; clicking mid-edge adds a vertex; Delete on a triangle's vertex shows the refusal message; dragging a vertex across the shape shows "Shape crosses itself" and reverts. Switching back to V on an edited rectangle shows corner-only handles. Tests and build pass.

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat(canvas): edit points tool for vertex editing"
```

---

### Task 12: Inspector, file menu and polish

**Files:**
- Create: `src/ui/Inspector.tsx`, `src/ui/FileMenu.tsx`
- Modify: `src/ui/Toolbar.tsx`, `src/App.tsx`, `src/styles.css`

**Interfaces:**
- Consumes: `isAxisAlignedRect`, `bounds`, `bakeScale`, `COLOR_PALETTE`, `serializeLayout`, `parseLayout`, `loadDocument`, `newDocument`, `showMessage`.
- Produces (`Inspector.tsx`): shown when exactly one shape is selected (a short "N shapes selected" line for more). Fields: Name (text), Rotation (number, °), Height (number, cm), Elevation (number, cm), Color (palette swatches). For axis-aligned rect footprints also Width and Depth (cm): editing one calls `bakeScale(footprint, newW / w, newH / h)` and `updateShapes`. Numeric fields commit on blur or Enter, reject NaN, and clamp Height and Width/Depth to ≥ 1.
- Produces (`FileMenu.tsx`): three buttons. **New** → `window.confirm('Clear the current layout?')` then `newDocument()`. **Export** → downloads `serializeLayout(doc)` as `greybox-layout.json` via a blob URL. **Import** → hidden `<input type=file accept=.json>`; on pick, `parseLayout`; on failure `showMessage('Could not import: ' + error)` and leave the layout untouched; on success `window.confirm('Replace the current layout?')` then `loadDocument(doc)`.
- Polish: the page has no scrollbars and the canvas fills the remaining space; the inspector sits on the right.

- [ ] **Step 1: Implement the files and wire them in**

- [ ] **Step 2: Verify in the browser**

Expected: selecting a rectangle shows Width/Depth; typing 600 into Width resizes it to 600 cm wide on the grid; rotation field and canvas rotate handle agree; Export downloads a file whose coordinates are plain cm; editing that file's `height` to 500 and importing updates the shape; importing a text file shows "Could not import: …" and leaves the layout alone; refreshing the page restores the layout; New clears after confirmation. Tests and build pass.

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat(ui): inspector panel and file menu"
```

---

### Task 13: Acceptance pass and README

**Files:**
- Create: `greybox-canvas/README.md`

- [ ] **Step 1: Run the full suite and the production build**

Run: `npm test` → all PASS. Run: `npm run build` then `npm run preview` → the built app behaves like dev.

- [ ] **Step 2: Walk the spec's Decided design section against the built app**

Check each bullet under Canvas, Tools, Shape properties, Persistence. Fix anything missing in place (small fixes) or note it in the README's "Known gaps" section (anything larger), and tell the user which.

- [ ] **Step 3: Write `README.md`**

Sections: what it is (one paragraph), run (`npm install`, `npm run dev`), controls (the keyboard table from Global Constraints), file format (copy the JSON example from the spec and the coordinate convention), known gaps.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "docs: README for greybox canvas"
```
