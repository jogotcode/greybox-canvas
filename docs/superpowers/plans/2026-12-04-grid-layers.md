# Grid Layers (phase one) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add named grids at different heights to Greybox Canvas, with one active grid that new shapes land on, the next grid down dimmed, and everything else hidden.

**Architecture:** Stored link with write-through. A shape stores the id of its grid and still stores its real elevation; changing a grid's height rewrites the elevations of its shapes in the same undo step. The active grid lives in the document as a view setting, carried across undo like the grid cell size. The store only ever lets the selection hold shapes on the active grid, and the canvas looks for hits only among those shapes. Grid rules are pure functions in `src/model/grids.ts`.

**Tech Stack:** unchanged: Vite, React 19, TypeScript, Konva and react-konva, zustand, vitest, oxlint. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-04-grid-layers-design.md`

**Branch:** `grid-layers`, cut from `main`.

**Commands** (run from `greybox-canvas/`, with `export PATH="/c/Program Files/nodejs:$PATH"` in Git Bash):
`npx vitest run <file>` for one file, `npm test` for the suite, `npm run lint`, `npm run build`.
After changing source files, `touch` them and reload the page before a browser check; the dev server sometimes serves a stale copy.

## Global Constraints

- Ground is built in: id `ground`, name `Ground`, height 0. It is never stored in `doc.grids` and cannot be renamed, moved or deleted.
- `doc.grids`, `doc.activeGrid` and `shape.grid` are left out for Ground, so a layout with only Ground has none of the three keys.
- Grid heights are kept to 0.1 cm, may be negative, may not be 0, and may not repeat.
- Grid names are trimmed, non-empty, unique ignoring case, and never "ground" in any case.
- A shape's `elevation` stays its real height above the ground.
- The selection only ever holds shapes on the active grid.
- "Below" and "above" mean by height. Order ties are broken by position in `doc.grids`.
- The existing 228 tests keep passing, except the two assertions in `src/model/layoutFile.test.ts` that the writer writes version 2.
- In a layout with only Ground, the canvas and every shape behave exactly as before.

Messages, exact:

| Case | Message |
|---|---|
| name empty | `A grid needs a name.` |
| name reserved | `Ground is built in. Pick another name.` |
| name taken | `There is already a grid called ${name}.` |
| height not a number | `A grid height must be a number of cm.` |
| height 0 | `Ground is already at 0. Pick another height.` |
| height taken | `${otherName} is already at ${height} cm. Pick another height.` |
| grid deleted | `Deleted grid ${name} and ${n} shapes.` (`1 shape` when n is 1; `Deleted grid ${name}.` when n is 0) |

## Review Focus

- An undo that removes the active grid: the active grid must fall to the next one below, and the selection must hold nothing from another grid. Pinned in Task 2.
- A grid height change on a shape that sits above its grid: the offset must survive exactly, with no float noise. Pinned in Task 1.
- A label edit that reaches shapes on hidden grids: it must still be checked there, and a room it would break on a hidden grid must stop the whole edit. Pinned in Task 2.
- Deleting the active grid while its shapes are selected: the selection must be emptied. Pinned in Task 2.
- A version 2 file: every shape must load on Ground with its elevation untouched. Pinned in Task 3.

Not covered by unit tests, so check each in the browser and in review: a dimmed shape cannot be clicked, dragged or box-selected; a hidden or dimmed room under the pointer never takes a press; Page Up and Page Down switch grids; switching feels instant.

---

### Task 1: Grid rules

**Files:**
- Modify: `src/model/types.ts`, `src/model/ids.ts`
- Create: `src/model/grids.ts`
- Test: `src/model/grids.test.ts`

**Interfaces:**
- Produces, in `types.ts`:
  - `interface GridDef { id: string; name: string; height: number; extra?: Record<string, unknown> }`
  - `Shape` gains `grid?: string`. `LayoutDocument` gains `grids?: GridDef[]` and `activeGrid?: string`.
  - `const docGrids = (doc: LayoutDocument): GridDef[] => doc.grids ?? []`
- Produces, in `ids.ts`: `newGridId(): string`, prefix `g_`.
- Produces, in `grids.ts`:
  - `const GROUND_ID = 'ground'` and `const GROUND: GridDef = { id: 'ground', name: 'Ground', height: 0 }`
  - `roundHeight(value: number): number` (to 0.1, no negative zero)
  - `allGrids(doc: LayoutDocument): GridDef[]` (Ground and the user grids, highest first)
  - `gridById(doc: LayoutDocument, id: string): GridDef | undefined`
  - `gridIdOf(shape: Pick<Shape, 'grid'>): string`
  - `activeGrid(doc: LayoutDocument): GridDef` (Ground when `doc.activeGrid` is missing or names no grid)
  - `gridAbove(doc, id): GridDef | undefined`, `gridBelow(doc, id): GridDef | undefined`
  - `shapesOn(doc: LayoutDocument, gridId: string): Shape[]`
  - `activeShapes(doc: LayoutDocument): Shape[]`
  - `dimmedShapes(doc: LayoutDocument): Shape[]` (shapes on the grid below the active one; empty when there is none)
  - `gridNameProblem(name: string, grids: GridDef[], ignoreId?: string): string | null`
  - `gridHeightProblem(height: number, grids: GridDef[], ignoreId?: string): string | null`
  - `nextLevelName(grids: GridDef[]): string`
  - `defaultNewHeight(grids: GridDef[]): number`
  - `withActiveGrid(doc: LayoutDocument, id: string): LayoutDocument`
  - `resolveActive(doc: LayoutDocument, wantedId: string, wantedHeight: number): string`
  - `withGridHeight(doc: LayoutDocument, id: string, height: number): LayoutDocument`
  - `moveShapesToGrid(doc: LayoutDocument, shapeIds: string[], gridId: string): LayoutDocument`
  - `withoutGrid(doc: LayoutDocument, id: string): { doc: LayoutDocument; removed: number }`

- [ ] **Step 1: Write the failing tests** in `src/model/grids.test.ts`

Fixtures: `l1 = { id: 'g_1', name: 'Level 1', height: 300 }`, `roof = { id: 'g_2', name: 'Roof', height: 600 }`, `base = { id: 'g_b', name: 'Basement', height: -300 }`; `shape(over)` as in `labels.test.ts`; `doc(shapes, grids = [l1, roof, base], activeGrid?)`.

| Test name | Assertion |
|---|---|
| lists Ground and the grids highest first | `allGrids(doc([])).map(g => g.name)` equals `['Roof', 'Level 1', 'Ground', 'Basement']` |
| a layout with no grids has only Ground | `allGrids({ gridSize: 100, shapes: [] })` equals `[GROUND]` |
| ties keep the order in the layout | two grids both at 300, a then b: the order of their ids is `['a', 'b']` |
| finds grids by id, Ground included | `gridById(d, 'ground')` is `GROUND`; `gridById(d, 'g_2')` is `roof`; `gridById(d, 'nope')` undefined |
| a shape with no grid is on Ground | `gridIdOf(shape({}))` is `'ground'`; with `grid: 'g_1'` it is `'g_1'` |
| the active grid defaults to Ground | `activeGrid(doc([]))` is `GROUND`; with `activeGrid: 'g_1'` it is `l1`; with `activeGrid: 'gone'` it is `GROUND` |
| above and below go by height | `gridBelow(d, 'g_1')` is `GROUND`; `gridBelow(d, 'ground')` is `base`; `gridBelow(d, 'g_b')` undefined; `gridAbove(d, 'g_1')` is `roof`; `gridAbove(d, 'g_2')` undefined |
| the active grid's shapes and the dimmed ones | with a on Ground, b on Level 1, c on Roof, e on Basement and Roof active: `activeShapes` ids `['c']`, `dimmedShapes` ids `['b']` |
| nothing is dimmed under the lowest grid | Basement active: `dimmedShapes` is empty |
| name rules | `'  '` gives `'A grid needs a name.'`; `' GROUND '` gives `'Ground is built in. Pick another name.'`; `'level 1'` gives `'There is already a grid called level 1.'`; `'Level 1'` with `ignoreId: 'g_1'` gives null |
| height rules | `NaN` gives `'A grid height must be a number of cm.'`; `0` gives `'Ground is already at 0. Pick another height.'`; `600` gives `'Roof is already at 600 cm. Pick another height.'`; `600` with `ignoreId: 'g_2'` gives null; `450` gives null; `300.04` (rounds to 300) gives the Level 1 message |
| heights round to a tenth | `roundHeight(300.04)` is 300; `roundHeight(-0.04)` is 0 and is not negative zero |
| the next level name is the lowest free one | with no grids `'Level 1'`; with Level 1 and Level 3 `'Level 2'`; `'LEVEL 2'` counts as taken |
| a new grid defaults to 300 above the highest | no grids: 300; with the fixtures: 900; with only Basement: 300 |
| withActiveGrid leaves the key out for Ground | `'activeGrid' in withActiveGrid(doc([], undefined, 'g_1'), 'ground')` is false; `withActiveGrid(d, 'g_1').activeGrid` is `'g_1'` |
| resolveActive keeps a grid that still exists | `resolveActive(d, 'g_1', 300)` is `'g_1'` |
| resolveActive falls to the next grid below | in a doc with only Roof and Basement, `resolveActive(d, 'g_1', 300)` is `'ground'`; `resolveActive(d, 'gone', 700)` is `'g_2'`; `resolveActive(d, 'gone', -100)` is `'g_b'`; `resolveActive(d, 'gone', -900)` is `'ground'` |
| changing a grid's height moves its shapes and no others | Level 1 to 400: a shape on it at elevation 300 becomes 400, one at 350 becomes 450, a shape on Ground is the same object as before |
| the offset survives without float noise | a shape on Level 1 at elevation 300.1, grid moved to 300.3: elevation is exactly 300.3 |
| moving a shape to another grid keeps its height above its grid | a shape on Level 1 at 350 moved to Roof: `grid` `'g_2'`, elevation 650; moved to Ground: no `grid` key, elevation 50 |
| moving ignores ids that are not in the layout | `moveShapesToGrid(d, ['nope'], 'g_2')` equals `d` |
| withoutGrid removes the grid and its shapes | removing Level 1 with two shapes on it: `removed` 2, those shapes gone, the others kept, `grids` has two entries |
| removing the last grid leaves no grids key | `'grids' in withoutGrid(doc([], [l1]), 'g_1').doc` is false |
| removing the active grid falls to the one below | Level 1 active, removed: `activeGrid(result.doc)` is `GROUND` and the doc has no `activeGrid` key; Roof active, removed: active is `l1` |

- [ ] **Step 2: Run** `npx vitest run src/model/grids.test.ts`. Expected: FAIL, `./grids` not found.
- [ ] **Step 3: Add the types, `docGrids` and `newGridId`.**
- [ ] **Step 4: Implement `src/model/grids.ts`.** Elevation sums are rounded to 0.001 and have 0 added, so there is no float noise or negative zero. `resolveActive` returns `wantedId` when that grid exists, otherwise the id of the highest grid, Ground included, whose height is below `wantedHeight`, otherwise `'ground'`.
- [ ] **Step 5: Run** `npx vitest run src/model/grids.test.ts`. Expected: PASS.
- [ ] **Step 6: Commit** `feat: grid rules (order, visibility, linked heights)`.

---

### Task 2: Store

**Files:**
- Modify: `src/state/layoutStore.ts`
- Test: `src/state/layoutStore.test.ts` (append)

**Interfaces:**
- Consumes: everything Task 1 produces.
- Produces, on `LayoutState`:
  - `gridMenuOpen: boolean`, `openGridMenu(): void`, `closeGridMenu(): void`
  - `setActiveGrid(id: string): void`
  - `stepActiveGrid(direction: 1 | -1): void`
  - `addGrid(grid: { name: string; height: number }): string | null`
  - `updateGrid(id: string, changes: { name?: string; height?: number }): boolean`
  - `deleteGrid(id: string): void`
  - `moveToGrid(shapeIds: string[], gridId: string): boolean`
- Changes: `addShape` puts the shape on the active grid, setting `grid` and adding the grid's height to the elevation it was given. `select` drops ids that are not on the active grid. `undo` and `redo` carry the active grid across like `gridSize`, resolved with `resolveActive`, and drop from the selection anything not on it.

- [ ] **Step 1: Write the failing tests**, appended under `// --- Grid layers ---`.

| Test name | Assertion |
|---|---|
| addGrid makes a grid and switches to it | `addGrid({ name: 'Level 1', height: 300 })` returns an id starting `g_`; `doc.grids` has it; `doc.activeGrid` is that id |
| addGrid is one undo step and the active grid falls back | after `undo()`: no `grids` key, no `activeGrid` key |
| addGrid refuses a taken name or height | `addGrid({ name: 'level 1', height: 500 })` and `addGrid({ name: 'x', height: 300 })` return null, `doc` is the same object, `message` is the matching text from the table |
| addGrid rounds the height | `addGrid({ name: 'a', height: 250.04 })` stores 250 |
| a new shape lands on the active grid at its height | with Level 1 active, `addShape(sq())` gives `grid` equal to the grid id and elevation 300; on Ground the shape has no `grid` key and elevation 0 |
| setActiveGrid switches and clears what cannot stay selected | a shape on Ground selected; `setActiveGrid(level1)`: selection empty, `penPoints` empty, `selectedVertex` null, `past.length` unchanged |
| setActiveGrid is ignored for an unknown grid and during a gesture | `doc` is the same object in both cases |
| select keeps only shapes on the active grid | with Level 1 active, `select([groundShape, level1Shape])` leaves `[level1Shape]` |
| stepActiveGrid moves by height and stops at the ends | Ground, Level 1 (300), Roof (600): from Ground, `stepActiveGrid(1)` twice reaches Roof, a third changes nothing; `stepActiveGrid(-1)` from Ground changes nothing |
| updateGrid moves the grid's shapes with it | a shape on Level 1 raised to 350 by `updateShapes`; `updateGrid(id, { height: 400 })` true; elevation 450; one `undo()` gives height 300 and elevation 350 |
| updateGrid renames, and refuses a taken name or height | true for a new name; false, with the message, for Ground's height 0 and for another grid's name |
| updateGrid cannot touch Ground | `updateGrid('ground', { height: 50 })` false, `doc` the same object |
| deleteGrid removes the grid and its shapes in one step | Level 1 with two shapes: both gone, `message` is `'Deleted grid Level 1 and 2 shapes.'`, one `undo()` restores the grid and both shapes |
| deleting the active grid empties the selection | Level 1 active with a shape selected; after `deleteGrid`: selection empty, active grid is Ground |
| deleteGrid cannot remove Ground | `doc` is the same object |
| moveToGrid keeps height above the grid and drops the shape from the selection | a selected Ground shape at elevation 50 moved to Level 1: `grid` set, elevation 350, selection empty, one undo step |
| moveToGrid is refused for an unknown grid | false, `doc` the same object |
| duplicate stays on the same grid | the copy of a Level 1 shape has the same `grid` and is selected |
| an undo that removes the active grid falls to the next one below | add Level 1, add Roof (active), `undo()`: active is Level 1; `undo()` again: active is Ground |
| an undo never leaves a shape from another grid selected | on Ground select a shape, `moveToGrid` it to Level 1, `setActiveGrid(level1)`, select it, `undo()`: the shape is back on Ground and the selection is empty |
| the active grid is not part of history | add Level 1 (active), `setActiveGrid('ground')`, `addShape`, `undo()`: active is still Ground |
| a label edit still checks shapes on hidden grids | a room on Level 1 wearing `{ height: 300 }`, Ground active: `updateLabel(id, { height: 30 })` false and nothing changes |
| grid menu flag | `openGridMenu()` true and closes the label menu; `openLabelMenu()` closes the grid menu; `closeGridMenu()` and `loadDocument(...)` set it false |

- [ ] **Step 2: Run** `npx vitest run src/state/layoutStore.test.ts`. Expected: FAIL on the new tests only.
- [ ] **Step 3: Implement.** Grid actions build the next document with the Task 1 functions and go through the existing `commit`. `setActiveGrid` sets the document directly with `withActiveGrid`, without recording. Changing the active grid, by any route, filters the selection to that grid and clears `selectedVertex` and `penPoints`. Opening either pop-out closes the other.
- [ ] **Step 4: Run** `npm test`. Expected: PASS, all files.
- [ ] **Step 5: Commit** `feat: store actions for grids and the active grid`.

---

### Task 3: File format version 3

**Files:**
- Modify: `src/model/layoutFile.ts`
- Test: `src/model/layoutFile.test.ts` (append; change the `version: 2` assertions at lines 44 and 250 to `version: 3`)

**Interfaces:**
- Consumes: `gridNameProblem`, `gridHeightProblem`, `roundHeight`, `docGrids` from Task 1.
- Produces: `FILE_VERSION = 3`. Signatures unchanged.

Written key order: `format, version, units, gridSize, grids, activeGrid, labels, shapes`. A grid is written as `id, name, height` then its unknown fields. A shape's `grid` is written after `label`.

- [ ] **Step 1: Write the failing tests.** `header3` is the header at version 3; `g1 = { id: 'g_1', name: 'Level 1', height: 300 }`.

| Test name | Assertion |
|---|---|
| serialize writes version 3 with grids, the active grid and shape links | the JSON has `version` 3, `grids` equal to `[g1]`, `activeGrid` `'g_1'`, `shapes[0].grid` `'g_1'` |
| a layout with only Ground writes none of the grid keys | `grids`, `activeGrid` absent from the JSON and `grid` absent from the shape |
| round trip keeps grids, the active grid and shape links | equal after `parseLayout(serializeLayout(doc))` |
| a version 2 file loads with every shape on Ground | ok; no `grids`, no `activeGrid`; the shape has no `grid` key and its elevation is what the file said |
| a grid's unknown fields survive | a grid with `tint: 'red'` writes `tint` back out |
| an unknown active grid becomes Ground | `activeGrid: 'gone'` loads with no `activeGrid` key |
| a grid height finer than a tenth is rounded | 300.04 loads as 300 |
| elevations are not changed on import | a shape on `g_1` with elevation 12 loads with elevation 12 |
| rejects a repeated grid id | error contains `grids[1]` |
| rejects a repeated grid name ignoring case | error contains `grids[1]` |
| rejects an empty name and a name of ground | both errors contain `grids[0]` |
| rejects a height that is not a number, is 0, or repeats | `'high'` and `0` give errors containing `grids[0]`; a second grid at 300 gives one containing `grids[1]` |
| rejects grids that is not a list | error contains `grids` |
| rejects a shape whose grid is not in the file | error contains `shapes[0].grid` |

- [ ] **Step 2: Run** `npx vitest run src/model/layoutFile.test.ts`. Expected: FAIL on the new tests and the two changed assertions.
- [ ] **Step 3: Implement.** Parse grids before shapes. Round each height, then run the name and height checks against the grids already read.
- [ ] **Step 4: Run** `npx vitest run src/model/layoutFile.test.ts src/state/persistence.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: layout file version 3 with grids`.

---

### Task 4: Canvas

**Files:**
- Modify: `src/canvas/Canvas.tsx`, `src/canvas/ShapeNode.tsx`, `src/canvas/SelectTool.tsx`, `src/canvas/EditPointsTool.tsx`

**Interfaces:**
- Consumes: `activeShapes`, `dimmedShapes` (Task 1).

- [ ] **Step 1: Draw only what should be seen.** `Canvas` draws `drawOrder(dimmedShapes(doc))` first, then `drawOrder(activeShapes(doc))`. `ShapeNode` takes a `dimmed` prop: a dimmed node has `listening={false}`, is not draggable, has the name `dimmed` instead of `shape`, and is drawn at 0.3 of the normal opacity with a thinner outline.
- [ ] **Step 2: Hit paths look only at the active grid.** Replace every lookup through all shapes for a hit with `activeShapes(doc)`: both `roomAt` calls and the `boxSelects` filter in `SelectTool`, the `roomAt` call in `EditPointsTool`, and the room-floor check for the right-click menu in `Canvas`.
- [ ] **Step 3: Browser check**, setting up with store calls: three grids with shapes on each, a room on Ground directly under a block on Level 1. On Level 1: its shapes are normal, Ground's are dimmed, Roof's are not drawn. A click and a drag on a dimmed shape do nothing to it and start a selection box. A box drawn over dimmed shapes selects none of them. A click over the hidden-below or dimmed room's floor does not select it. A shape placed with the Shape tool and one with the Pen land on Level 1 at 300. Delete, nudge and duplicate with a Level 1 shape selected leave the other grids untouched.
- [ ] **Step 4: Run** `npm test && npm run lint && npm run build`. Expected: all pass.
- [ ] **Step 5: Commit** `feat: show the active grid, dim the one below, hide the rest`.

---

### Task 5: Grids pop-out, toolbar, panel and shortcuts

**Files:**
- Create: `src/ui/GridMenu.tsx`, `src/ui/EditField.tsx`
- Modify: `src/ui/LabelMenu.tsx`, `src/ui/Toolbar.tsx`, `src/ui/StatusBar.tsx`, `src/ui/Inspector.tsx`, `src/App.tsx`, `src/hooks/shortcuts.ts`, `src/styles.css`
- Test: `src/hooks/shortcuts.test.ts` (append)

**Interfaces:**
- Consumes: Task 2 actions; `allGrids`, `activeGrid`, `shapesOn`, `gridIdOf`, `nextLevelName`, `defaultNewHeight` (Task 1).
- Produces: `<GridMenu />` mounted in `App`; `EditField` moved out of `LabelMenu.tsx` into its own file, unchanged, and used by both pop-outs.

- [ ] **Step 1: Write the failing shortcut tests.**

| Test name | Assertion |
|---|---|
| G opens the Grids pop-out | key `g` sets `gridMenuOpen` true |
| Page Up and Page Down step between grids | with Level 1 at 300: `PageUp` makes it active, `PageDown` makes Ground active, and each calls `preventDefault` |
| Escape closes the Grids pop-out and keeps the selection | as the Labels pop-out test |
| with the Grids pop-out open, other keys do nothing | Backspace, Delete, arrows, `p`, Ctrl+D, PageUp change nothing; Ctrl+Z still undoes |

- [ ] **Step 2: Run** `npx vitest run src/hooks/shortcuts.test.ts`. Expected: FAIL on the new tests.
- [ ] **Step 3: Implement the shortcuts**, then run the file again. Expected: PASS.
- [ ] **Step 4: Toolbar and status bar.** A **Grids** button after the tools shows the active grid's name and height and opens the pop-out. To keep "grid" meaning one thing, the cell-size dropdown's label changes from `Grid` to `Cell`, and the status bar reads `Cell 100 cm` followed by `On Level 1 · 300 cm`.
- [ ] **Step 5: `GridMenu`.** A fixed panel under the Grids button over the existing `menu-backdrop`. Rows highest first, each with a mark for the active grid, the name, the height and the shape count. Clicking a row switches and closes. Edit (name and height, through `EditField`) and Delete on every row but Ground. A New grid form prefilled with `nextLevelName` and `defaultNewHeight`; Enter makes the grid, which becomes active, and closes the pop-out.
- [ ] **Step 6: `Inspector`.** A **Grid** dropdown for one selected shape or several, listing `allGrids`, showing the selection's grid, calling `moveToGrid` on change and then blurring. Add G and Page Up / Page Down to the controls list.
- [ ] **Step 7: Browser check through the real UI.** Make Level 1 with one Enter. Place shapes on it. Page Down and Page Up. Make a Roof. Edit Level 1's height to 400 and see its shapes' Elevation boxes read 400. Type an elevation on one shape, change the grid height again, and see the offset kept. Move a shape to another grid from the dropdown. Delete a grid with shapes and undo. Try a taken height and a taken name. Check the dimmed level, the status bar, G and Escape. Reload and confirm the grids and the active grid are still there.
- [ ] **Step 8: Run** `npm test && npm run lint && npm run build`. Expected: all pass.
- [ ] **Step 9: Commit** `feat: Grids pop-out, grid button, grid dropdown and shortcuts`.

---

### Task 6: README and final check

**Files:**
- Modify: `greybox-canvas/README.md`

- [ ] **Step 1: Update the README**: a Grids section (what a grid is, what is shown, linked heights, the pop-out, moving shapes between grids); G, Page Up and Page Down in Controls; the cell-size wording; the version 3 file format with `grids`, `activeGrid` and `grid`, and the note that `elevation` is still the real height; Known gaps (one dimmed level only, no relative grids or origins yet).
- [ ] **Step 2: Export check in the browser.** Export a layout with three grids, capture the blob text, load it into a new layout and confirm it re-serializes to the same text.
- [ ] **Step 3: Run** `npm test && npm run lint && npm run build`. Expected: all pass.
- [ ] **Step 4: Commit** `docs: README for grid layers`.
