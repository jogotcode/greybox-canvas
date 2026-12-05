# Placing on Top of Shapes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Placing or drawing a shape over another shape's top, in either view, puts it on that top, making the shape's relative grid if needed and switching to it. A Lock to grid button turns that off, and Shift does the opposite of the button for one press.

**Architecture:** One idea, a *surface*: either a shape's top or a grid's open floor. Plain model functions decide the surface from a 2D point, or from the hits along a 3D ray, and say where it is and what it is called. One new store action places a shape on a surface in a single undo step, making and switching to the relative grid as Build on top would. The 2D Shape tool and Pen, and the 3D place drag, ask for the surface at the press and place through that action. A small `placeAim` in the store carries "what a press here would build on" to the 2D canvas's dashed outline and the status bar.

**Tech Stack:** Vite, React 19, TypeScript (erasableSyntaxOnly), Konva / react-konva, zustand, three.js, vitest (node), oxlint. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-05-place-on-tops-design.md`

**Branch:** `place-on-tops`, cut from `3d-place` (not merged to `main`). The 3D handles plan (`2026-12-05-3d-resize-rotate.md`) comes after this and will be cut from this branch instead.

All paths below are inside `greybox-canvas/`. Run commands from there, with `export PATH="/c/Program Files/nodejs:$PATH"` in Git Bash.

## Global Constraints

- A placement and the relative grid it makes are one undo step, through the store's `commit`, so relative grids are settled and the shape is checked by `shapeProblem` as every committed change is.
- Making a relative grid reuses what Build on top uses: `topGridName`, `topOf`, `newGridId`, the `on` link. It is not written a second time.
- Undoing a placement goes back to the grid the user was on before it; redoing it goes back to the grid it landed on.
- Locked to grid, or unlocked with Shift held at the press (2D: the press, or the Pen's first point; 3D: the press), a new shape goes on the grid being worked on, exactly as before this change. Locked with Shift held, it goes on the top under the pointer. One rule decides it everywhere: `lockedFor(lockToGrid, shift) = lockToGrid !== shift`.
- In 3D only tops above the open floor's height count. In 2D on a plain grid, the dimmed storey below never counts.
- The existing tests keep passing. If one fails because it places over another shape, it gets Shift (or `addShape` stays its route) and the plan's executor records a ruling naming it.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nothing is pushed.
- Before any browser check, copy `localStorage['greybox-canvas:layout']` to a file in the session scratchpad, and put it back after.

## Review Focus

- A shape lands on a top the user did not point at: the storey below in 2D, a top below the floor in 3D, a room's floor taken as its top. Pinned in Task 1.
- Undo leaves the grid being worked on somewhere the user never was, or leaves the relative grid behind. Pinned in Task 2.
- A new shape is left where it cannot be seen or selected (the active grid not following). Pinned in Task 2.
- Shift does not give exactly the old behavior. Pinned in Tasks 3 (by browser) and 4 (by test).
- A drag or Pen outline started on a top ends partly on another surface. Pinned in Task 4 (3D) and by browser in Task 3 (2D).

Not covered by unit tests, so check each in review: the 2D dashed outline and status text while hovering, with and without Shift; the Pen's surface held from its first point; the 3D outline lying on a top; Escape and tool changes clearing the aim.

---

### Task 1: Surfaces in the model

**Files:**
- Create: `src/model/surfaces.ts`, `src/model/surfaces.test.ts`

**Interfaces:**
- Consumes: `activeGrid`, `isRelative`, `baseGridOf`, `gridById`, `gridIdOf`, `gridOn`, `topOf`, `topGridName`, `docGrids`, `activeShapes`, `dimmedShapes` (`model/grids.ts`); `roomInner`, `pointInPolygon`, `isRoom` (`model/room.ts`); `toLocal`; `SolidKind` (`model/solids.ts`).
- Produces:
  - `type Surface = { kind: 'top'; shapeId: string } | { kind: 'floor'; gridId: string }`
  - `openFloor(doc: LayoutDocument): GridDef` — the active grid if plain; if relative, the grid its shape stands on (`baseGridOf`), or the active grid if that shape is gone.
  - `surfaceAt(doc: LayoutDocument, point: Vec2): Surface` — the 2D rule. Candidates: `activeShapes(doc)`, plus `dimmedShapes(doc)` when the active grid is relative. A candidate counts if the point is inside its outline; for a room, only if it is not inside the room's inner floor. The highest top wins; on a tie, the later shape in the layout. None: `{ kind: 'floor', gridId: openFloor(doc).id }`.
  - `surfaceHeight(doc: LayoutDocument, surface: Surface): number` — a top's `topOf`, a floor's grid height.
  - `surfaceText(doc: LayoutDocument, surface: Surface): string` — `Places on <name>`: for a top, the name of its relative grid if it has one, or the name Build on top would give it (`topGridName`); for a floor, the grid's name.
  - `interface RayHit { shapeId: string; kind: SolidKind; facingUp: boolean; distance: number; height: number }`
  - `surfaceAlongRay(hits: RayHit[], floor: { gridId: string; height: number }, floorDistance: number | null): { surface: Surface; distance: number } | null` — the 3D rule. Hits at or below `floor.height + 0.01` are passed over. Of the rest, take the nearest. If there is none, or `floorDistance` is nearer, the floor at `floorDistance` (null if that is null too). If it faces up and is a `block`, `wall` or `ceiling`, that shape's top at the hit's distance. Otherwise (a side, a bottom, a room's `floor`) the floor at `floorDistance`, or null.

- [ ] **Step 1: Write the failing tests** `src/model/surfaces.test.ts`

Helpers: a `block(id, position, size, height, extra?)` that returns a `Shape`; a `doc(shapes, extra?)` from `emptyDocument()`. A Level 1 plain grid `{ id: 'g_l1', name: 'Level 1', height: 300 }`.

```ts
test('open floor is the active grid when it is plain', () => {
  expect(openFloor(doc([])).id).toBe(GROUND_ID)
  expect(openFloor(doc([], { grids: [L1], activeGrid: 'g_l1' })).id).toBe('g_l1')
})

test('open floor on a relative grid is the grid its shape stands on', () => {
  const crate = block('c', [0, 0], 100, 100)
  const top = { id: 'g_t', name: 'Top of Crate', height: 100, on: 'c' }
  expect(openFloor(doc([crate], { grids: [top], activeGrid: 'g_t' })).id).toBe(GROUND_ID)
  const platform = block('p', [0, 0], 400, 100)
  const crate2 = block('c', [0, 0], 100, 100, { grid: 'g_p', elevation: 100 })
  const grids = [{ id: 'g_p', name: 'Top of Platform', height: 100, on: 'p' }, { id: 'g_c', name: 'Top of Crate', height: 200, on: 'c' }]
  expect(openFloor(doc([platform, crate2], { grids, activeGrid: 'g_c' })).id).toBe('g_p')
})

test('2D: inside a shape on the active grid is its top; outside is open floor', () => {
  const d = doc([block('c', [0, 0], 100, 100)])
  expect(surfaceAt(d, [10, 10])).toEqual({ kind: 'top', shapeId: 'c' })
  expect(surfaceAt(d, [200, 0])).toEqual({ kind: 'floor', gridId: GROUND_ID })
})

test('2D: the highest top wins where outlines overlap', () => {
  const d = doc([block('low', [0, 0], 200, 50), block('high', [0, 0], 100, 120)])
  expect(surfaceAt(d, [0, 0])).toEqual({ kind: 'top', shapeId: 'high' })
  expect(surfaceAt(d, [80, 0])).toEqual({ kind: 'top', shapeId: 'low' })
})

test("2D: inside a room's floor is open floor; on its walls is its top", () => {
  const room = block('r', [0, 0], 400, 300, { role: 'room', room: { wallThickness: 20 } })
  const d = doc([room])
  expect(surfaceAt(d, [0, 0])).toEqual({ kind: 'floor', gridId: GROUND_ID })
  expect(surfaceAt(d, [190, 0])).toEqual({ kind: 'top', shapeId: 'r' })
})

test('2D: on a plain grid the dimmed storey below never counts', () => {
  const wall = block('w', [0, 0], 100, 300)
  expect(surfaceAt(doc([wall], { grids: [L1], activeGrid: 'g_l1' }), [0, 0])).toEqual({ kind: 'floor', gridId: 'g_l1' })
})

test('2D: on a relative grid the shapes dimmed underneath count', () => {
  const crate = block('c', [0, 0], 100, 100)
  const wall = block('w', [300, 0], 100, 250)
  const top = { id: 'g_t', name: 'Top of Crate', height: 100, on: 'c' }
  const d = doc([crate, wall], { grids: [top], activeGrid: 'g_t' })
  expect(surfaceAt(d, [0, 0])).toEqual({ kind: 'top', shapeId: 'c' })
  expect(surfaceAt(d, [300, 0])).toEqual({ kind: 'top', shapeId: 'w' })
  expect(surfaceAt(d, [600, 0])).toEqual({ kind: 'floor', gridId: GROUND_ID })
})

test('surfaceHeight and surfaceText', () => {
  const crate = block('c', [0, 0], 100, 100, { name: 'Crate', elevation: 20 })
  const d = doc([crate])
  expect(surfaceHeight(d, { kind: 'top', shapeId: 'c' })).toBe(120)
  expect(surfaceText(d, { kind: 'top', shapeId: 'c' })).toBe('Places on Top of Crate')
  expect(surfaceText(d, { kind: 'floor', gridId: GROUND_ID })).toBe('Places on Ground')
})

const hit = (over: Partial<RayHit>): RayHit => ({ shapeId: 'c', kind: 'block', facingUp: true, distance: 500, height: 100, ...over })
const ground = { gridId: GROUND_ID, height: 0 }

test('3D: a top facing up, above the floor, nearer than the floor, is the surface', () => {
  expect(surfaceAlongRay([hit({})], ground, 600)).toEqual({ surface: { kind: 'top', shapeId: 'c' }, distance: 500 })
})

test('3D: a side face, or a room floor, means open floor', () => {
  expect(surfaceAlongRay([hit({ facingUp: false })], ground, 600)).toEqual({ surface: { kind: 'floor', gridId: GROUND_ID }, distance: 600 })
  expect(surfaceAlongRay([hit({ kind: 'floor', height: 20 })], ground, 600)?.surface.kind).toBe('floor')
})

test('3D: tops at or below the open floor are passed over', () => {
  const level1 = { gridId: 'g_l1', height: 300 }
  expect(surfaceAlongRay([hit({ height: 300, distance: 610 })], level1, 600)?.surface).toEqual({ kind: 'floor', gridId: 'g_l1' })
  expect(surfaceAlongRay([hit({ height: 20, distance: 900 })], level1, 600)?.surface).toEqual({ kind: 'floor', gridId: 'g_l1' })
})

test('3D: the top of room walls and a shown ceiling count', () => {
  expect(surfaceAlongRay([hit({ kind: 'wall' })], ground, 600)?.surface.kind).toBe('top')
  expect(surfaceAlongRay([hit({ kind: 'ceiling' })], ground, 600)?.surface.kind).toBe('top')
})

test('3D: nothing hit and no floor in reach is nowhere', () => {
  expect(surfaceAlongRay([], ground, null)).toBeNull()
  expect(surfaceAlongRay([hit({ facingUp: false })], ground, null)).toBeNull()
})
```

- [ ] **Step 2: Run to see them fail, implement, run to see them pass**

Run: `npx vitest run src/model/surfaces.test.ts`
Expected: FAIL (no such file), then PASS.

- [ ] **Step 3: Suite, lint, types; commit**

Run: `npm test && npm run lint && npx tsc -b`

```bash
git add src/model/surfaces.ts src/model/surfaces.test.ts
git commit -m "feat: surfaces a new shape can land on, in 2D and along a 3D ray"
```

---

### Task 2: Placing on a surface in the store

**Files:**
- Modify: `src/state/layoutStore.ts`, `src/state/layoutStore.test.ts`, `src/model/surfaces.ts` (`lockedFor`)
- Create: `src/state/placePrefs.ts` (the tests above import `loadLockToGrid` from it; vitest runs in node, so it must cope with no `localStorage`, as `view3dPrefs.ts` does)

**Interfaces:**
- Consumes: `Surface` (Task 1); `commit`, `withActiveGrid`, `newGridId`, `topGridName`, `topOf`, `gridOn`.
- Produces:
  - `placeOn(shape: Omit<Shape, 'id'>, surface: Surface): string | null` — the new shape's id, or null if refused. For a top: the shape's relative grid, made if it has none (as `buildOnTop` makes it). For a floor: that grid. The new shape goes on that grid with its elevation raised by the grid's height (as `addShape` does), the grid becomes active, all in one `commit`, then the selection is the new shape. Refused (the surface's shape is gone, a gesture is open, or `commit` refuses): null, and nothing changes.
  - Undo and redo of a placement restore the active grid of the layout they go back to, instead of carrying the current one. Done by remembering, in a module-level `WeakSet<LayoutDocument>`, the before and after layouts of each placement; `undo` and `redo` use that layout's own active grid (through `resolveActive`) when the layout is in the set.
  - `placeAim: { targetId: string | null; text: string } | null` (starts null), `setPlaceAim(aim: { targetId: string | null; text: string } | null): void` (sets nothing when equal).
  - `lockToGrid: boolean` and `setLockToGrid(on: boolean): void`. The starting value is read from, and every change written to, `localStorage['greybox-canvas:lock-to-grid']` by `src/state/placePrefs.ts` (`loadLockToGrid(): boolean`, `saveLockToGrid(on: boolean): void`; a missing or unreadable value, or no storage, means false), in the way `view3dPrefs.ts` does it.
  - `lockedFor(lockToGrid: boolean, shift: boolean): boolean` in `src/model/surfaces.ts`, true when the press goes on the grid being worked on.

- [ ] **Step 1: Write the failing tests** in `src/state/layoutStore.test.ts`

```ts
const crateAt = (position: Vec2) => makeShape({ position, footprint: square(100), height: 100, name: 'Crate' })

test('placeOn a top with no grid makes Top of it, puts the shape there and switches to it, one undo step', () => {
  const crate = s().addShape(crateAt([0, 0]))
  const steps = s().past.length
  const id = s().placeOn(makeShape({ position: [0, 0], footprint: square(50) }), { kind: 'top', shapeId: crate })!
  const grid = gridOn(s().doc, crate)!
  expect(grid.name).toBe('Top of Crate')
  const placed = s().doc.shapes.find((sh) => sh.id === id)!
  expect(placed.grid).toBe(grid.id)
  expect(placed.elevation).toBe(100)
  expect(activeGrid(s().doc).id).toBe(grid.id)
  expect(s().selection).toEqual([id])
  expect(s().past.length).toBe(steps + 1)
})

test('placeOn reuses the relative grid a shape already has', () => {
  const crate = s().addShape(crateAt([0, 0]))
  const grid = s().buildOnTop(crate)!
  s().setActiveGrid(GROUND_ID)
  s().placeOn(makeShape({ position: [0, 0], footprint: square(50) }), { kind: 'top', shapeId: crate })
  expect(docGrids(s().doc).filter((g) => g.on === crate)).toHaveLength(1)
  expect(activeGrid(s().doc).id).toBe(grid)
})

test('undoing a placement removes the shape and the grid it made, back on the grid the user was on', () => {
  const crate = s().addShape(crateAt([0, 0]))
  s().placeOn(makeShape({ position: [0, 0], footprint: square(50) }), { kind: 'top', shapeId: crate })
  s().undo()
  expect(s().doc.shapes).toHaveLength(1)
  expect(gridOn(s().doc, crate)).toBeUndefined()
  expect(activeGrid(s().doc).id).toBe(GROUND_ID)
  s().redo()
  expect(activeGrid(s().doc).id).toBe(gridOn(s().doc, crate)!.id)
})

test('undo goes back to the grid the user was on, not the one the shape below stands on', () => {
  const l1 = s().addGrid({ name: 'Level 1', height: 300 })!
  const l2 = s().addGrid({ name: 'Level 2', height: 600 })!
  s().setActiveGrid(l2)
  const platform = s().addShape(crateAt([0, 0]))
  s().setActiveGrid(l1)
  s().placeOn(makeShape({ position: [0, 0], footprint: square(50) }), { kind: 'top', shapeId: platform })
  s().undo()
  expect(activeGrid(s().doc).id).toBe(l1)
})

test('placeOn open floor lands on that grid and switches to it', () => {
  const crate = s().addShape(crateAt([0, 0]))
  s().buildOnTop(crate)
  const id = s().placeOn(makeShape({ position: [300, 0], footprint: square(50) }), { kind: 'floor', gridId: GROUND_ID })!
  expect(activeGrid(s().doc).id).toBe(GROUND_ID)
  expect(s().doc.shapes.find((sh) => sh.id === id)!.elevation).toBe(0)
  expect(s().selection).toEqual([id])
})

test('placeOn a shape that is gone is refused and changes nothing', () => {
  const before = s().doc
  expect(s().placeOn(makeShape({ position: [0, 0], footprint: square(50) }), { kind: 'top', shapeId: 'nope' })).toBeNull()
  expect(s().doc).toBe(before)
})

test('lockedFor: the button, and Shift doing the opposite for one press', () => {
  expect(lockedFor(false, false)).toBe(false)
  expect(lockedFor(false, true)).toBe(true)
  expect(lockedFor(true, false)).toBe(true)
  expect(lockedFor(true, true)).toBe(false)
})

test('Lock to grid starts off and is remembered', () => {
  expect(s().lockToGrid).toBe(false)
  s().setLockToGrid(true)
  expect(s().lockToGrid).toBe(true)
  expect(loadLockToGrid()).toBe(true)
  s().setLockToGrid(false)
})

test('placeAim is set only when it changes', () => {
  s().setPlaceAim({ targetId: 'a', text: 'Places on Top of A' })
  const first = s().placeAim
  s().setPlaceAim({ targetId: 'a', text: 'Places on Top of A' })
  expect(s().placeAim).toBe(first)
  s().setPlaceAim(null)
  expect(s().placeAim).toBeNull()
})
```

Use the helpers the file already has (`s`, a square footprint maker) and import `gridOn`, `docGrids`, `activeGrid`, `GROUND_ID` where missing.

- [ ] **Step 2: Run to see them fail, implement, run to see them pass**

Run: `npx vitest run src/state/layoutStore.test.ts`
Expected: FAIL (`placeOn` is not a function), then PASS.

- [ ] **Step 3: Suite, lint, types; commit**

Run: `npm test && npm run lint && npx tsc -b`

```bash
git add src/state src/model/surfaces.ts
git commit -m "feat: place a shape on a surface in one undo step, and Lock to grid"
```

---

### Task 3: The 2D tools

**Files:**
- Modify: `src/canvas/ShapeTool.tsx`, `src/canvas/PenTool.tsx`, `src/canvas/Canvas.tsx`, `src/ui/StatusBar.tsx`, `src/ui/Toolbar.tsx` (the Lock to grid button), `src/state/layoutStore.ts` (`penSurface`)
- Modify: `src/state/layoutStore.test.ts`

**Interfaces:**
- Consumes: `surfaceAt`, `surfaceText`, `Surface` (Task 1); `placeOn`, `placeAim`, `setPlaceAim` (Task 2).
- Produces: store `penSurface: Surface | null`, set with the Pen's first point and cleared whenever `penPoints` becomes empty (`setPenPoints([])`, `setTool`, the commit that switches grids, `loadDocument`).

**Behavior:**

- **Aim, before pressing** (Shape tool; Pen with no points yet): on each mouse move over the stage, and on Shift going down or up, the surface is `surfaceAt(doc, raw pointer)`, or `{ kind: 'floor', gridId: active }` when `lockedFor(lockToGrid, shift)`. `setPlaceAim({ targetId: shapeId for a top or null, text: surfaceText })`. Leaving the stage, changing tool, or unmounting: `setPlaceAim(null)`. While a Pen outline is being drawn, the aim is its `penSurface`.
- **Shape tool press**: the surface is decided at the press (Shift at the press decides). Release places with `placeOn(makeShape(...), surface)` instead of `addShape`.
- **Pen**: the first point decides `penSurface` (Shift at that click). Closing places with `placeOn(..., penSurface)`.
- **Canvas.tsx**: the shape whose id is `placeAim.targetId`, among the active or the dimmed shapes, is drawn with `support` (the dashed accent outline).
- **StatusBar.tsx**: shows `placeAim.text` after the grid's name when it is set.
- **Toolbar.tsx**: a **Lock to grid** toggle button after the Grids button, `aria-pressed` and the active style when on, title "New shapes go on the grid you are on (hold Shift to do the opposite for one press)". A click calls `setLockToGrid(!lockToGrid)` and gives up the keyboard (`blur()`), as the toolbar's other controls do. The toolbar still wraps at narrow widths.

- [ ] **Step 1: Write the failing test** in `src/state/layoutStore.test.ts`

```ts
test('the Pen forgets its surface when its points are cleared', () => {
  s().setPenSurface({ kind: 'floor', gridId: GROUND_ID })
  s().setPenPoints([[0, 0]])
  s().setPenPoints([])
  expect(s().penSurface).toBeNull()
  s().setPenSurface({ kind: 'floor', gridId: GROUND_ID })
  s().setTool('select')
  expect(s().penSurface).toBeNull()
})
```

- [ ] **Step 2: Run to see it fail, add `penSurface` and `setPenSurface`, run to see it pass**

Run: `npx vitest run src/state/layoutStore.test.ts`

- [ ] **Step 3: Build the 2D behavior above. Suite, lint, build**

Run: `npm test && npm run lint && npm run build`
Expected: all pass.

- [ ] **Step 4: Check in the browser** (copy the layout to disk first; put it back after). Record each as seen or not seen.

1. Shape tool, hover a block: dashed accent outline on it; status bar "Places on Top of <name>". Off it: no outline, "Places on Ground".
2. Click on the block: the new shape is on "Top of <name>", the grid switches, the block shows dimmed with the dashed outline, the new shape is selected. Ctrl+Z: both gone, back on Ground.
3. Hold Shift over the block: no outline, "Places on Ground"; a click places on Ground as before.
3a. Press Lock to grid: the button shows on; over the block, no outline, "Places on Ground"; a click places on Ground. With Shift held, the block is outlined again and a click places on its top. Reload: the button is still on. Turn it off again.
4. On the block's top grid, click beside the block: lands on Ground, grid switches to Ground. Click on the block again: lands on its top.
5. A room: inside its floor, "Places on Ground"; on its wall band, "Places on Top of <room>".
6. On Level 1 over a dimmed Ground wall: "Places on Level 1".
7. Pen: first point on a block, the rest off it, close: the polygon is on the block's top grid. Escape mid-outline clears the aim.
8. A drag starting on a block and ending off it: the whole shape on the block's top grid.

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat: the 2D Shape tool and Pen place on top of the shape pressed on"
```

---

### Task 4: The 3D view

**Files:**
- Modify: `src/view3d/picking.ts`, `src/view3d/picking.test.ts`
- Modify: `src/view3d/LevelView.ts` (`hitsAt`; meshes carry their solid's kind)
- Modify: `src/view3d/editing.ts`, `src/view3d/editing.test.ts`

**Interfaces:**
- Consumes: `RayHit`, `surfaceAlongRay`, `openFloor`, `surfaceHeight`, `surfaceText` (Task 1); `placeOn`, `setPlaceAim` (Task 2).
- Produces:
  - `pickHits(ray: Ray, meshes: THREE.Object3D[]): RayHit[]` — every hit on a drawn mesh carrying a `shapeId`, nearest first, with the mesh's `userData.kind`, `facingUp` when the hit face's world normal points more up than 45 degrees, the distance along the ray, and the hit's height.
  - `LevelView.hitsAt(ray: Ray): RayHit[]`; `EditingView` gains `'hitsAt'`.

**Behavior in `attachEditing`:**

- The place press, the hover hint and the drag work out the surface: when `lockedFor(lockToGrid, shift)`, the active grid's floor as before; otherwise `surfaceAlongRay(view.hitsAt(ray), { gridId: openFloor.id, height: openFloor.height }, distance to the open floor's plane along the ray or null)`. The point on the surface is where the ray meets the plane at `surfaceHeight`. Null: nowhere, as an above-the-horizon press is now.
- The draw remembers the surface and its height from the press; the drag is read on that plane; the release places with `placeOn(makeShape(...), surface)`.
- The hover hint lies at the surface's height, and `setPlaceAim({ targetId, text })` is set as the pointer moves, cleared when it leaves the canvas or the tool changes.

- [ ] **Step 1: Write the failing tests**

`src/view3d/picking.test.ts`:

```ts
test('pickHits reports every hit nearest first, with the solid kind and whether the face looks up', () => {
  const meshes = meshesFor(shape({ height: 100 }))
  for (const m of meshes) m.userData.kind = 'block'
  const down: Ray = { origin: [0, 500, 0], direction: [0, -1, 0] }
  const hits = pickHits(down, meshes)
  expect(hits[0]).toMatchObject({ shapeId: 's', kind: 'block', facingUp: true })
  expect(hits[0].height).toBeCloseTo(100)
  expect(hits[0].distance).toBeCloseTo(400)
  const side: Ray = { origin: [500, 50, 0], direction: [-1, 0, 0] }
  expect(pickHits(side, meshes)[0].facingUp).toBe(false)
})
```

`src/view3d/editing.test.ts` (the fake view gains `hitsAt` built like its `hitAt`, with `mesh.userData.kind = solid.kind`, through `pickHits`; `setup` gives a selected 100 × 100 × 100 block at [50, 50]):

```ts
test('placing over the top of a block puts the new shape on its top and switches to it', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x, y] = at(50, 50, 100)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x, clientY: y })
  const placed = added()[0]
  expect(placed.elevation).toBe(100)
  expect(placed.grid).toBe(gridOn(store().doc, rig.id)!.id)
  expect(activeGrid(store().doc).id).toBe(placed.grid)
})

test('with Shift held a press over a block places on the grid being worked on', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x, y] = at(50, 50, 100)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1, shiftKey: true })
  rig.el.fire('pointerup', { clientX: x, clientY: y, shiftKey: true })
  expect(added()[0].elevation).toBe(0)
  expect(gridOn(store().doc, rig.id)).toBeUndefined()
})

test("a press on a block's side places on the open floor", () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x, y] = at(50, 100, 50) // the middle of the face toward the camera
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x, clientY: y })
  expect(added()[0].elevation).toBe(0)
})

test('locked to grid, a press over a block places on the grid being worked on, and Shift places on its top', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  store().setLockToGrid(true)
  const [x, y] = at(50, 50, 100)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x, clientY: y })
  expect(added()[0].elevation).toBe(0)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1, shiftKey: true })
  rig.el.fire('pointerup', { clientX: x, clientY: y, shiftKey: true })
  expect(added()[1].elevation).toBe(100)
  store().setLockToGrid(false)
})

test('the hint lies on the top under the pointer and says where it places', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x, y] = at(50, 50, 100)
  rig.el.fire('pointermove', { clientX: x, clientY: y, buttons: 0 })
  expect(rig.log.marks.at(-1)?.height).toBe(100)
  expect(store().placeAim?.text).toMatch(/^Places on Top of/)
})

test('a draw started on a top stays on that top', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x0, y0] = at(50, 50, 100)
  const [x1, y1] = at(350, 250, 100)
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x1, clientY: y1 })
  expect(added()[0].elevation).toBe(100)
  expect(bounds(added()[0].footprint).width).toBe(300)
})
```

Here `at(x, y, height)` is the `placing` helper's point maker from the last step: the layout's x and y, then the height. `added()` is the new shapes after the first. If a point lands on a different face than its comment says because of where the fake camera stands, move the point, not the rule, and record a ruling.

- [ ] **Step 2: Run to see them fail, implement, run to see them pass**

Run: `npx vitest run src/view3d/picking.test.ts src/view3d/editing.test.ts`
Expected: the new tests fail, then all pass.

- [ ] **Step 3: Suite, lint, build**

Run: `npm test && npm run lint && npm run build`
Expected: all pass; three.js only in the `View3D-*.js` chunk.

- [ ] **Step 4: Check in the browser** (docked view; copy the layout to disk first). Record each as seen or not seen.

1. Shape tool over a block's top: the faint outline lies on the top; the status bar says "Places on Top of <name>"; a click places on it and the grid switches.
2. Over a block's side: the outline lies on the floor behind it; a click places on the floor.
3. Shift over the top: the outline on the grid being worked on.
4. On Level 1, pointing down into a Ground room: "Places on Level 1".
5. Inside a room with ceilings off: the room's floor is open floor.
6. The pop-out path against the stand-in window: a click on a top.

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat: the 3D Shape tool places on top of the shape under the pointer"
```

---

### Task 5: README and the final check

**Files:**
- Modify: `README.md`

- [ ] **Step 1:** In "Building on top of a shape", add how placing over a top builds on it in both views, what counts (2D and 3D), open floor, the dashed outline and status text, the Lock to grid button and Shift, undo. Add Lock to grid and Shift to the controls table. In "Placing shapes in 3D", replace "The shape always lands on the grid being worked on ... press T first" with the new rule. Remove the matching line from "Known gaps".

- [ ] **Step 2: The whole check**

Run: `npm test && npm run lint && npm run build`
Expected: all pass.

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: README for placing on top of shapes"
```
