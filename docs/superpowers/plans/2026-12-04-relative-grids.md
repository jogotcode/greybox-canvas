# Grid Layers, phase two (relative grids) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the user build on top of a shape: one action makes a grid at the shape's top, and that grid and everything on it follow the shape's height from then on.

**Architecture:** Write-through with one settling pass. A relative grid stores the id of its shape (`on`) and still stores a real height. A pure function, `settleTopGrids`, sets every relative grid to its shape's top and moves that grid's shapes by the same amount, repeating up the chain, and turns a relative grid whose shape is gone into an ordinary one. The store runs it on every committed change, so no tool or panel can skip it. Relative grids are side branches: the dimmed level, Page Up and Page Down, and the fallback when a grid vanishes all treat plain grids as the storeys.

**Tech Stack:** unchanged. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-04-relative-grids-design.md`

**Branch:** `grid-layers`, on top of phase one.

**Commands** (run from `greybox-canvas/`, with `export PATH="/c/Program Files/nodejs:$PATH"` in Git Bash):
`npx vitest run <file>`, `npm test`, `npm run lint`, `npm run build`.
After changing source files, `touch` them and reload the page before a browser check. The user works in the app while it is being built: before any browser check that changes the layout, keep `useLayoutStore.getState().doc` and load it back afterward. Check layouts at the pane's own width, about 740 px.

## Global Constraints

- A shape's top is `elevation + height`, rounded to 0.001 cm.
- A relative grid's height always equals the top of its shape. Never rounded to 0.1.
- A shape has at most one relative grid.
- Following is height only. Moving or rotating a shape never changes anything above it.
- Deleting a shape never deletes its relative grid or anything on that grid; the grid becomes ordinary and keeps its height.
- The rules "no two grids share a height", "no grid at 0" and "heights kept to 0.1 cm" apply only to a height the user types for a plain grid, checked against other plain grids. They are no longer checked on import.
- A typed grid height must lie between -1,000,000 and 1,000,000 cm.
- The id `ground` is reserved for the built-in grid.
- The existing 299 tests keep passing, except those that assert version 3 is written, and the two import tests that assert a repeated or zero height is rejected and a fine height is rounded.

Messages, exact:

| Case | Message |
|---|---|
| typing a relative grid's height | `${name} follows the top of its shape. Its height cannot be typed.` |
| moving a shape onto its own top, directly or through a chain | `A shape cannot stand on its own top.` |
| one relative grid lost its shape | `${name} is now an ordinary grid.` |
| several did | `${n} grids are now ordinary grids.` |
| height out of range | `A grid height must be between -1,000,000 and 1,000,000 cm.` |

## Review Focus

- A chain three deep (A on Ground, B on top of A, C on top of B): changing A's height or elevation must move both grids and both shapes, and one undo must put all of it back. Pinned in Tasks 1 and 2.
- A plain grid moved under a supporting shape: the shape moves with its grid, and its relative grid and what is on that follow. Pinned in Task 2.
- A refused change must leave relative grids untouched: a label edit refused because of a room must not have moved anything. Pinned in Task 2.
- Undoing Build on top while on the new grid: the active grid must become the grid the shape is on, not the nearest grid below by height. Pinned in Tasks 1 and 2.
- A loop, made with the Grid dropdown or written into a file: refused, and the settling pass must not hang on one. Pinned in Tasks 1, 2 and 3.

Not covered by unit tests, so check each in the browser and in review: while on a relative grid the shape underneath and its neighbours show dimmed and cannot be touched; the Build on top button and the T key; a relative grid's row and editor in the pop-out.

---

### Task 1: Rules for relative grids

**Files:**
- Modify: `src/model/types.ts`, `src/model/grids.ts`
- Test: `src/model/grids.test.ts` (append; change the tests named below)

**Interfaces:**
- Produces, in `types.ts`: `GridDef` gains `on?: string`, the id of the shape the grid is built on.
- Produces, in `grids.ts`:
  - `isRelative(grid: GridDef): boolean`
  - `topOf(shape: Pick<Shape, 'elevation' | 'height'>): number`
  - `gridOn(doc: LayoutDocument, shapeId: string): GridDef | undefined` (the relative grid built on a shape)
  - `plainGrids(doc: LayoutDocument): GridDef[]` (Ground and the grids with no `on`, highest first)
  - `baseGridOf(doc: LayoutDocument, grid: GridDef): GridDef | undefined` (for a relative grid, the grid its shape is on; undefined for a plain grid or a missing shape)
  - `stepTarget(doc: LayoutDocument, direction: 1 | -1): GridDef | undefined`
  - `topGridName(shape: Pick<Shape, 'name'>, grids: GridDef[]): string`
  - `wouldLoop(doc: LayoutDocument, shapeId: string, gridId: string): boolean`
  - `settleTopGrids(doc: LayoutDocument): { doc: LayoutDocument; detached: GridDef[] }`
- Changes: `dimmedShapes` uses the base grid when the active grid is relative, and otherwise the next *plain* grid below. `gridHeightProblem` compares only against plain grids and adds the range check. `resolveActive` becomes `resolveActive(doc: LayoutDocument, wanted: GridDef): string`. `withoutGrid` uses it. `gridAbove` and `gridBelow` are removed in favour of `stepTarget`.

- [ ] **Step 1: Write the failing tests.** Fixtures as in the file, plus `crate = shape({ id: 'crate', name: 'Crate', height: 100 })` on Ground and `top: GridDef = { id: 'g_t', name: 'Top of Crate', height: 100, on: 'crate' }`.

| Test name | Assertion |
|---|---|
| a shape's top is its elevation plus its height | `topOf({ elevation: 300, height: 120.5 })` is 420.5; `topOf({ elevation: 0.1, height: 0.2 })` is exactly 0.3 |
| finds the relative grid built on a shape | `gridOn(d, 'crate')` is `top`; for a shape with none, undefined |
| plain grids leave relative ones out | names are `['Roof', 'Level 1', 'Ground', 'Basement']` with `top` in the layout |
| the base of a relative grid is the grid its shape is on | crate on Level 1: `baseGridOf` is `l1`; crate on Ground: `GROUND`; shape missing: undefined; a plain grid: undefined |
| on a relative grid the dimmed shapes are those of its base grid | active `g_t`, crate and a neighbour on Ground, a block on `g_t`: `dimmedShapes` ids are crate and the neighbour |
| a plain grid never dims a relative grid | active Level 1 (300), `top` at 100 with a shape on it: `dimmedShapes` are Ground's shapes |
| Page keys step through plain grids only | from Ground, up is Level 1 even with `top` at 100 in between; from Level 1, down is Ground |
| from a relative grid, down goes to its base | active `g_t`: `stepTarget(d, -1)` is `GROUND` |
| from a relative grid, up goes to the plain grid at or above it | `top` at 100: up is Level 1; `top` at 300, level with Level 1: up is Level 1; `top` at 700: undefined |
| the top grid's name comes from the shape | `'Top of Crate'`; with no name `'Top of shape'`; when taken `'Top of Crate 2'`, then `'Top of Crate 3'` |
| typed heights are checked against plain grids only | `gridHeightProblem(100, [l1, top])` is null; `gridHeightProblem(300, [l1, top])` is the Level 1 message |
| typed heights have a range | `gridHeightProblem(2e6, [])` and `gridHeightProblem(-2e6, [])` give the range message; `1e6` gives null |
| settling does nothing, and copies nothing, without relative grids | `settleTopGrids(d).doc` is `d` itself and `detached` is empty |
| settling moves a relative grid and its shapes to the new top | crate grown to 150: grid 150; a shape on it at 100 becomes 150, one at 130 becomes 180 |
| settling follows a chain | A (h 100) on Ground, B (h 50) on top of A at 100, C on top of B at 150; A grown to 300: grid on A 300, B 300, grid on B 350, C 350 |
| settling works whatever order the grids are listed in | the same chain with the two grids listed in reverse gives the same result |
| settling turns a grid whose shape is gone into an ordinary one | crate removed: the grid keeps height 100 and its shapes, has no `on` key, and is in `detached` |
| settling a settled layout changes nothing | `settleTopGrids(x).doc` is `x` when `x` is already settled |
| settling does not hang on a loop | a hand-made loop (shape on its own top grid) returns within the test's time limit |
| moving a shape onto its own top would loop | `wouldLoop(d, 'crate', 'g_t')` true; onto Level 1 false |
| a loop through a chain is caught | A, B on top of A: `wouldLoop(d, 'A', gridOnB)` true; `wouldLoop(d, 'B', gridOnA)` false |
| a vanished relative grid falls to its base | `resolveActive(docWithoutTop, top)` is `'ground'`; with the crate on Level 1, `'g_1'` |
| a vanished grid never falls to a relative one | Level 1 gone, `top` at 100 present: `resolveActive(doc, l1)` is `'ground'` |
| a vanished relative grid whose shape is gone too falls to the plain grid below | `top` at 400 and its crate both gone, Level 1 at 300 present: `'g_1'` |
| removing a relative grid leaves its shape and falls to its base | `withoutGrid(doc, 'g_t')`: the crate is still there, shapes on the grid are gone, active is Ground |

Change in the existing tests: every `resolveActive(x, id, height)` call becomes `resolveActive(x, { id, name: '', height })`; the `gridAbove` and `gridBelow` assertions move to `stepTarget` with the grid made active.

- [ ] **Step 2: Run** `npx vitest run src/model/grids.test.ts`. Expected: FAIL on the new and changed tests.
- [ ] **Step 3: Implement.** `settleTopGrids` returns the document it was given when no grid has `on`. Otherwise it repeats a pass over the relative grids until a pass changes nothing, at most once more than there are relative grids, so a chain settles and a loop stops.
- [ ] **Step 4: Run** `npx vitest run src/model/grids.test.ts`, then `npx tsc -b`. Expected: tests PASS; the type check fails only in `layoutStore.ts` and `layoutFile.ts`, which Tasks 2 and 3 fix. Make the smallest edits there that compile (new `resolveActive` call shape, `stepTarget` in place of `gridAbove` and `gridBelow`) so the suite runs.
- [ ] **Step 5: Run** `npm test`. Expected: PASS.
- [ ] **Step 6: Commit** `feat: rules for relative grids (top of a shape, settling, loops)`.

---

### Task 2: Store

**Files:**
- Modify: `src/state/layoutStore.ts`
- Test: `src/state/layoutStore.test.ts` (append)

**Interfaces:**
- Consumes: Task 1.
- Produces, on `LayoutState`: `buildOnTop(shapeId: string): string | null` (the id of the shape's relative grid, made if need be and made active; null if the shape is not on the active grid).
- Changes:
  - Every committed change is settled: `commit`, non-transient `updateShapes`, and `deleteShapes`. A message is shown for grids that became ordinary.
  - `updateGrid` refuses a height for a relative grid.
  - `moveToGrid` refuses, whole, when any shape would loop.
  - `stepActiveGrid` uses `stepTarget`. Undo, redo and `deleteGrid` use the new `resolveActive`.
  - Grid actions update the layout and the selection in one `set`.
  - `deleteShapes`, `duplicateShapes`, `assignLabel`, `setRoom` and `moveToGrid` act only on the ids that name shapes on the active grid.

- [ ] **Step 1: Write the failing tests**, appended under `// --- Relative grids ---`. `crate()` is a 100 x 100 shape of height 100.

| Test name | Assertion |
|---|---|
| buildOnTop makes a grid at the shape's top and switches to it | for a shape named Crate: grid `{ name: 'Top of Crate', height: 100, on: id }`, active, selection empty, one undo step; for a shape with no name the grid is `'Top of shape'` |
| buildOnTop a second time only switches | back on Ground, `buildOnTop(id)` returns the same grid id, makes no grid and no undo step |
| buildOnTop is refused for a shape that is not on the active grid | returns null, `doc` the same object |
| a shape placed on a relative grid sits on the top | elevation 100, `grid` the relative grid's id |
| growing the shape lifts its grid and what is on it | on Ground, `updateShapes({ [crate]: { height: 250 } })`: grid 250, the shape on it at 250; one `undo()` puts both back |
| raising the shape lifts them too | `updateShapes({ [crate]: { elevation: 40 } })`: grid 140, shape on it 140 |
| a chain follows | crate, B on top of the crate, C on top of B; crate grown by 200: B and C each 200 higher, both grids 200 higher; one undo restores all four |
| a label that changes the height carries the grid | crate wearing `{ height: 100 }`; `updateLabel(id, { height: 180 })`: grid 180 |
| a plain grid moved under the shape carries its top grid | crate on Level 1 (300) with a top grid at 400 and a shape on it; `updateGrid(level1, { height: 500 })`: crate 500, top grid 600, shape 600 |
| moving the shape sideways changes nothing above it | `updateShapes({ [crate]: { position: [900, 900], rotation: 45 } })`: the shape on top keeps its position, rotation and elevation |
| a refused change moves nothing | the crate is a room wearing `{ height: 300 }` with a top grid at 300 and a shape on it; `updateLabel(id, { height: 30 })` is false and `doc` is the same object, so the grid and the shape on it have not moved |
| a relative grid's height cannot be typed | `updateGrid(top, { height: 500 })` false with the message; `updateGrid(top, { name: 'Deck' })` true |
| deleting the shape leaves its grid and what is on it | Ground active, `deleteShapes([crate])`: the grid is still there with no `on`, height 100, its shape still there; `message` is `'Top of Crate is now an ordinary grid.'`; one undo restores the link |
| deleting the plain grid under the shape does the same | crate on Level 1 with a top grid; `deleteGrid(level1)`: crate gone, top grid ordinary with its shapes |
| deleting a relative grid leaves the shape and lands on its base | on the top grid, `deleteGrid(top)`: crate still there, active is Ground |
| undoing Build on top lands on the shape's grid | crate on Level 1, an unrelated relative grid at 250 present; `buildOnTop(crate)` then `undo()`: active is Level 1 |
| a shape cannot be moved onto its own top | `moveToGrid([crate], top)` false with the message, `doc` the same object |
| a loop through a chain is refused | crate, B on its top, a grid on top of B: `moveToGrid([crate], gridOnB)` false |
| Page Down from a relative grid goes to its base, Page Up to the plain grid above | `stepActiveGrid(-1)` gives Ground; from the top grid at 100 with Level 1 at 300, `stepActiveGrid(1)` gives Level 1 |
| Page keys from a plain grid skip relative grids | Ground, top grid at 100, Level 1 at 300: from Ground `stepActiveGrid(1)` gives Level 1 |
| duplicating the shape does not copy its grid | the copy has no relative grid; `docGrids` length unchanged |
| actions on shape ids ignore shapes that are not on the active grid | with Level 1 active, `deleteShapes([groundShape])`, `duplicateShapes([groundShape])`, `setRoom([groundShape], true)` and `assignLabel([groundShape], label)` leave `doc` the same object |
| a grid change updates the layout and the selection together | a subscriber that records `selection` ids not on the active grid sees none during `setActiveGrid`, `addGrid`, `deleteGrid`, `moveToGrid` and `buildOnTop` |

- [ ] **Step 2: Run** `npx vitest run src/state/layoutStore.test.ts`. Expected: FAIL on the new tests only.
- [ ] **Step 3: Implement.** One helper settles a candidate layout and returns it with the message to show; `commit` takes an optional patch of other state so the layout and the selection change in one `set`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: build on top, and relative grids that follow their shape`.

---

### Task 3: File format version 4

**Files:**
- Modify: `src/model/layoutFile.ts`
- Test: `src/model/layoutFile.test.ts` (append; change the tests named below)

**Interfaces:**
- Consumes: `settleTopGrids`, `wouldLoop`, `topOf` from Task 1.
- Produces: `FILE_VERSION = 4`. A grid is written as `id, name, height, on?` then its unknown fields.

- [ ] **Step 1: Write the failing tests.** `header4` is the header at version 4; `crateShape = { ...boxShape, id: 's_crate', height: 100 }`; `topGrid = { id: 'g_t', name: 'Top of Crate', height: 100, on: 's_crate' }`.

| Test name | Assertion |
|---|---|
| serialize writes version 4 and a relative grid's link | `version` 4; `grids[0]` equals `topGrid`, key order `id, name, height, on` |
| round trip keeps the link | `parseLayout(serializeLayout(doc))` gives `grids[0].on` `'s_crate'` |
| a version 3 file still loads | ok; no grid has an `on` key |
| a relative grid's height is set to its shape's top | file says 250, shape top is 100: loads as 100 |
| that repair does not move shapes | a shape on that grid with elevation 250 keeps 250 |
| a grid height is read as written | 300.04 loads as 300.04 (replaces "a grid height finer than a tenth is rounded") |
| repeated and zero heights are accepted | two grids at 300 load; a grid at 0 loads (replaces the rejection assertions; a non-number height is still rejected) |
| rejects an `on` that names no shape | error contains `grids[0].on` |
| rejects two grids on the same shape | error contains `grids[1].on` |
| rejects a loop | the crate is on its own top grid: error contains `grids[0]` |
| rejects a grid whose id is ground | error contains `grids[0].id` |
| reads a shape that says grid "ground" as on Ground | ok; the shape has no `grid` key |
| rejects a height out of range | 2e6: error contains `grids[0].height` |

- [ ] **Step 2: Run** `npx vitest run src/model/layoutFile.test.ts`. Expected: FAIL on the new and changed tests.
- [ ] **Step 3: Implement.** Parse grids and shapes, check `on` and loops, then set each relative grid's height to its shape's top without moving shapes.
- [ ] **Step 4: Run** `npx vitest run src/model/layoutFile.test.ts src/state/persistence.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: layout file version 4 with relative grids`.

---

### Task 4: Build on top button, T key and the pop-out

**Files:**
- Modify: `src/ui/Inspector.tsx`, `src/ui/GridMenu.tsx`, `src/hooks/shortcuts.ts`, `src/styles.css`
- Test: `src/hooks/shortcuts.test.ts` (append)

**Interfaces:**
- Consumes: `buildOnTop` (Task 2); `gridOn`, `isRelative` (Task 1).

- [ ] **Step 1: Write the failing shortcut tests.**

| Test name | Assertion |
|---|---|
| T builds on top of the one selected shape | one shape selected, key `t`: a relative grid on it exists and is active |
| T does nothing with none or several selected | no grid is made |
| T does nothing while a pop-out is open | no grid is made |

- [ ] **Step 2: Run** `npx vitest run src/hooks/shortcuts.test.ts`. Expected: FAIL on the new tests.
- [ ] **Step 3: Implement the shortcut**, then run the file again. Expected: PASS.
- [ ] **Step 4: `Inspector`.** With exactly one shape selected, a **Build on top** button under the Grid dropdown, showing `T`. When the shape already has a relative grid the button reads **Go to its top grid**. Add T to the controls list.
- [ ] **Step 5: `GridMenu`.** A relative grid's row shows what it is on, for example `100 cm · on Crate · 2 shapes`, using the shape's name or "a shape". Its editor shows the name box only, with the line `Follows the top of ${name}. Its height cannot be typed.`
- [ ] **Step 6: Browser check through the real UI**, at the pane's own width, on a copy of the layout that is put back afterward. Select a shape, press Build on top: the toolbar shows "Top of ..." at the right height, the shape and its neighbours dim, and they cannot be clicked or dragged. Place a shape with the Shape tool: it lands at the top. Page Down returns to the base grid. Type a new height for the supporting shape: the Elevation box of the shape on top follows. Press T on a shape on the top grid to stack again, then change the bottom shape and see the whole stack move. Move the bottom shape sideways and see nothing above it move. Delete the supporting shape and see the message and the grid kept. Try to move a shape onto its own top with the Grid dropdown. Check the pop-out's row and editor for a relative grid. Reload and confirm the links survive.
- [ ] **Step 7: Run** `npm test && npm run lint && npm run build`. Expected: all pass.
- [ ] **Step 8: Commit** `feat: Build on top button, T key, relative grids in the pop-out`.

---

### Task 5: README and final check

**Files:**
- Modify: `greybox-canvas/README.md`

- [ ] **Step 1: Update the README**: Build on top in the Grids section (what it does, height only, chains, what is dimmed, deleting the support, no loops, Page keys); T in Controls; the version 4 file format with `on`; the relaxed height rules; Known gaps.
- [ ] **Step 2: Export check in the browser.** With a copy of the layout holding a two-deep stack, press Export with the download captured, load the text into a new layout and confirm it re-serializes to the same text. Put the user's layout back.
- [ ] **Step 3: Run** `npm test && npm run lint && npm run build`. Expected: all pass.
- [ ] **Step 4: Commit** `docs: README for relative grids`.
