# 3D View, step two (select and move) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the 3D view, click a shape to select it, drag a selected shape sideways, and drag an upright arrow to raise or lower the selection, with the 2D editor's snapping, rules and undo.

**Architecture:** The 3D view gains no way of its own to change the layout. Pointer events on the 3D canvas are turned, by plain tested functions, into a decision (orbit, move or lift), a point on a plane, and a snapped amount; that amount goes to the store through the same gesture actions the 2D Select tool uses. The sideways arithmetic is lifted out of `SelectTool.tsx` into one shared function, so the two views cannot drift apart. The store learns to keep relative grids in line during a drag that changes a height.

**Tech Stack:** unchanged. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-04-3d-select-move-design.md`

**Branch:** `3d-edit`, cut from `3d-view`.

**Commands** (run from `greybox-canvas/`, with `export PATH="/c/Program Files/nodejs:$PATH"` in Git Bash):
`npx vitest run <file>`, `npm test`, `npm run lint`, `npm run build`.
After changing source files, `touch` them and reload the page before a browser check. The user works in the app while it is being built: before any browser check that changes the layout, keep the store's `doc` and load it back afterward. Scripts that wait on a `ResizeObserver` or an animation frame can hang in the pane; take a screenshot to force a frame.

## Global Constraints

- Every change to the layout goes through `select`, `setActiveGrid`, `beginGesture`, `updateShapes` and `endGesture`. Nothing under `src/view3d/` writes to the document any other way.
- three.js coordinates are `(x, height, y)` of the layout. A ray is `{ origin: [x, h, y]; direction: [x, h, y] }` in those coordinates, direction of unit length.
- A click is a press and release within 4 pixels.
- Only the Select tool selects or moves in 3D. With any other tool active the 3D view is look-only.
- A drag that starts on anything but a selected shape or the arrow belongs to the camera.
- Sideways snapping is the 2D editor's: the grabbed shape's bounding-box minimum lands on the cell lines; free movement lands on 0.1 cm.
- Lifting snaps the lowest bottom in the selection to a whole number of cells above its grid; free movement lands on 0.1 cm.
- Nothing under `src/view3d/` may be imported statically from outside it, except by its own tests.
- The existing 419 tests keep passing unchanged.

Messages, exact:

| Case | Message |
|---|---|
| a click on a shape in 3D with another tool active | `Switch to the Select tool (V) to pick things in 3D.` |
| the lift readout | `${height} cm above ${gridName}` (`below` when negative, with the number shown positive; `level with ${gridName}` at 0) |

## Review Focus

- A drag meant for the camera moves a shape. Pinned in Task 2 by the press decision, and checked in the browser in Task 4.
- A 3D move ends somewhere a 2D move could not. Pinned in Task 1: both views call the same function.
- Lifting a shape leaves its relative grid behind for the length of the drag, or a cancelled lift leaves the stack moved. Pinned in Task 3.
- A pointer ray nearly level with the ground flings a shape to the horizon. Pinned in Task 2.
- Clicking a shape on another grid, Shift-click across grids, a click with another tool active, a press while a menu is open. Pinned in Task 3.

Not covered by unit tests, so check each in the browser and in review: the hover outline; the arrow's look, its constant size and that it is never hidden; the readout; that orbit, pan and zoom still work as in step one; that the 2D canvas follows a 3D drag live; the pop-out window's keys.

---

### Task 1: One arithmetic for moving, shared by both views

**Files:**
- Create: `src/model/move.ts`
- Modify: `src/canvas/SelectTool.tsx`
- Test: `src/model/move.test.ts`

**Interfaces:**
- Consumes: `snapPoint`, `snapValue`, `roundFree` from `./snap`.
- Produces:
  - `moveDelta(startMin: Vec2, raw: Vec2, gridSize: number, free: boolean): Vec2` (how far a drag really moves things: `raw` is how far the pointer went; snapped so that `startMin + result` is on the cell lines, or with `free` rounded to 0.1)
  - `movedPosition(from: Vec2, delta: Vec2, free: boolean): Vec2` (a shape's new position; with `free` rounded to 0.1)
  - `liftDelta(input: { lowestBottom: number; gridHeight: number; raw: number; gridSize: number; free: boolean }): number` (how far a lift really raises things)
  - `liftReadout(lowestBottom: number, gridHeight: number, gridName: string): string`

- [ ] **Step 1: Write the failing tests.**

| Test name | Assertion |
|---|---|
| a snapped move puts the grabbed corner on the cell lines | `moveDelta([30, 70], [40, 0], 100, false)` equals `[70, 30]` |
| a small snapped move does nothing | `moveDelta([0, 0], [40, -40], 100, false)` equals `[0, 0]` with no negative zero |
| a free move rounds to a tenth | `moveDelta([30, 70], [12.34, -5.67], 100, true)` equals `[12.3, -5.7]` |
| a position follows the delta | `movedPosition([100, 100], [70, 30], false)` equals `[170, 130]` |
| a free position is rounded to a tenth | `movedPosition([100.04, 100], [12.3, 0], true)` equals `[112.3, 100]` |
| a lift snaps the lowest bottom to whole cells above its grid | `liftDelta({ lowestBottom: 300, gridHeight: 300, raw: 130, gridSize: 100, free: false })` is 100 |
| a lift from an odd height lands on a cell line | lowest bottom 340, grid 300, raw 30, cells 100: result 60 (to 400) |
| a lift may go below the grid | lowest bottom 300, grid 300, raw -260: result -300 |
| a free lift rounds to a tenth | raw 12.34, free: result 12.3 |
| a lift of nothing is nothing | raw 0, snapped, from a height already on a line: 0 and not negative zero |
| the readout says how far above, below or level | `liftReadout(450, 300, 'Level 1')` is `'150 cm above Level 1'`; `(250, 300, 'Level 1')` is `'50 cm below Level 1'`; `(300, 300, 'Level 1')` is `'level with Level 1'`; `(12.5, 0, 'Ground')` is `'12.5 cm above Ground'` |

- [ ] **Step 2: Run** `npx vitest run src/model/move.test.ts`. Expected: FAIL, `./move` not found.
- [ ] **Step 3: Implement `src/model/move.ts`.**
- [ ] **Step 4: Use it in `SelectTool.tsx`.** In `onDragMove`, replace the inline delta and position arithmetic with `moveDelta(drag.startMin, raw, grid, e.evt.altKey)` and `movedPosition(from, delta, e.evt.altKey)`. No behaviour changes.
- [ ] **Step 5: Run** `npm test && npm run lint`. Expected: PASS.
- [ ] **Step 6: Browser check.** In the 2D canvas drag a shape with snapping, then with Alt, and confirm it lands as before (a snapped drag puts its top-left on a cell line; an Alt drag lands on a tenth).
- [ ] **Step 7: Commit** `refactor: one move arithmetic for 2D and 3D`.

---

### Task 2: Rays, the press decision and picking

**Files:**
- Create: `src/view3d/rays.ts`, `src/view3d/picking.ts`
- Test: `src/view3d/rays.test.ts`, `src/view3d/picking.test.ts`

**Interfaces:**
- Produces, in `rays.ts` (no three.js):
  - `interface Ray { origin: [number, number, number]; direction: [number, number, number] }`
  - `hitLevelPlane(ray: Ray, height: number): Vec2 | null` (where the ray meets the level plane at that height, as layout `[x, y]`; null when the ray points away from the plane, or meets it at less than 3 degrees, or further than 100000 cm away)
  - `heightOnAxis(ray: Ray, axis: Vec2): number | null` (the height of the point on the upright line through layout `axis` nearest to the ray; null when the ray is within 3 degrees of upright)
  - `type PressAction = 'lift' | 'move' | 'camera'`
  - `pressAction(input: { tool: Tool; onArrow: boolean; shapeId: string | null; selection: string[] }): PressAction`
  - `isClick(down: Vec2, up: Vec2): boolean` (within 4 pixels)
- Produces, in `picking.ts`:
  - `pickShape(ray: Ray, meshes: THREE.Object3D[]): string | null` (the `userData.shapeId` of the nearest visible mesh the ray meets)

- [ ] **Step 1: Write the failing tests.**

| Test name | Assertion |
|---|---|
| a ray straight down hits the plane below it | origin `[10, 500, 20]`, direction `[0, -1, 0]`, height 0: `[10, 20]`; height 300: `[10, 20]` |
| a slanted ray hits where it should | origin `[0, 100, 0]`, direction normalised `[1, -1, 0]`, height 0: `[100, 0]` |
| a ray pointing away from the plane hits nothing | origin above, direction upward: null |
| a ray from below hits a plane above it | origin `[0, -100, 0]`, direction `[0, 1, 0]`, height 0: `[0, 0]` |
| a nearly level ray hits nothing | direction 2 degrees below level: null; 5 degrees: a point |
| a hit too far away is nothing | origin `[0, 20000, 0]`, direction 5 degrees below level (the plane at 0 is about 229000 cm away along it): null |
| the height on an upright line nearest a level ray | origin `[-500, 250, 0]`, direction `[1, 0, 0]`, axis `[0, 0]`: 250 |
| a slanted ray gives the height where it passes the line | origin `[-100, 0, 0]`, direction normalised `[1, 1, 0]`, axis `[0, 0]`: 100 |
| a ray that misses the line gives the nearest height | origin `[-100, 50, 30]`, direction `[1, 0, 0]`, axis `[0, 0]`: 50 |
| looking straight down the line gives nothing | direction `[0, -1, 0]`: null |
| a press on the arrow lifts | tool select, `onArrow` true: `'lift'`, whatever is under it |
| a press on a selected shape moves | shape `'a'`, selection `['a', 'b']`: `'move'` |
| a press on an unselected shape belongs to the camera | shape `'c'`, selection `['a']`: `'camera'` |
| a press on empty space belongs to the camera | shape null: `'camera'` |
| with another tool every press belongs to the camera | tool `'pen'`, on the arrow or on a selected shape: `'camera'` |
| a click is within four pixels | `isClick([10, 10], [13, 12])` true; `isClick([10, 10], [15, 10])` false |
| picking finds the nearest shape | two block meshes built with `geometryFor`, one behind the other along the ray: the nearer one's id |
| picking misses | a ray past both: null |
| picking skips what is not drawn | the nearer mesh has `visible = false`: the further one's id |
| picking a room through its hidden ceiling reaches what is inside | a room's wall, floor and hidden ceiling meshes and a block inside, ray straight down through the middle: the block's id |

- [ ] **Step 2: Run** `npx vitest run src/view3d`. Expected: FAIL on the new files.
- [ ] **Step 3: Implement.** `pickShape` uses `THREE.Raycaster` over the meshes it is given, after dropping the invisible ones, since the raycaster does not look at visibility.
- [ ] **Step 4: Run** `npm test && npm run lint`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: rays, the press decision and picking for the 3D view`.

---

### Task 3: Store and shortcuts

**Files:**
- Modify: `src/state/layoutStore.ts`, `src/hooks/shortcuts.ts`
- Test: `src/state/layoutStore.test.ts`, `src/hooks/shortcuts.test.ts` (append)

**Interfaces:**
- Produces, on `LayoutState`: `pick3d(shapeId: string | null, additive: boolean): void` (what a click in the 3D view does)
- Produces, in `shortcuts.ts`: `handlePopOutShortcut(e: ShortcutEvent, ctx: ShortcutContext): void` (the keys of the pop-out window)
- Changes: a transient `updateShapes` that changes a height or an elevation settles relative grids, as a finished change does.

- [ ] **Step 1: Write the failing tests.**

| Test name | Assertion |
|---|---|
| lifting a shape during a drag carries its relative grid | the `stack()` fixture; `beginGesture()`; `updateShapes({ [support]: { elevation: 200 } }, { transient: true })`: grid 300, shape on top 300, while `gestureActive` is still true |
| ending the lift keeps it as one undo step | `endGesture()`; `past.length` up by one from before the gesture; one `undo()` puts grid and shapes back |
| cancelling the lift puts the whole stack back | `cancelGesture()`: support elevation 0, grid 100, shape on top 100 |
| a lift that returns to where it began leaves no undo step | transient to 200, transient back to 0, `endGesture()`: `past.length` unchanged and the grid at 100 |
| a sideways drag does not disturb relative grids | transient position change: `doc.grids` is the same array object as before |
| pick3d selects a shape on the active grid | selection `[id]` |
| pick3d on a shape of another grid switches grid first | a Ground shape while Level 1 is active: active is Ground, selection `[id]` |
| pick3d with Shift adds and removes on the active grid | two shapes; pick a, pick b additive: `[a, b]`; pick a additive: `[b]` |
| pick3d with Shift on a shape of another grid replaces the selection | selection is that shape alone, on its grid |
| pick3d on empty space clears; with Shift it keeps | null: `[]`; null additive with a selection: unchanged |
| pick3d does nothing but say so with another tool active | tool `'pen'` with pen points placed: selection and active grid unchanged, `penPoints` kept, `message` is the Select-tool text; on empty space no message |
| pick3d with a menu open closes the menu and nothing else | Grids pop-out open: closed, selection unchanged; the same for Labels |
| the pop-out window's keys act on the selection | `handlePopOutShortcut` with Delete deletes the selection; ArrowRight nudges; Ctrl+Z undoes; `t` builds on top; `v` selects the Select tool; Escape clears the selection |
| F frames the level from the pop-out window | `frameToken` up by one with `pointerIn3d` false |
| the pop-out window ignores keys that belong to the main window | `l`, `g`, `3`, `r`, `p`, `a`: nothing changes |

- [ ] **Step 2: Run** the two test files. Expected: FAIL on the new tests.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run lint`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: 3D picking in the store, relative grids follow a lift, pop-out keys`.

---

### Task 4: Selecting, moving and lifting in the 3D view

**Files:**
- Create: `src/view3d/useEditing.ts`
- Modify: `src/view3d/LevelView.ts`, `src/view3d/View3D.tsx`, `src/ui/View3DWindow.tsx`, `src/styles.css`

**Interfaces:**
- Consumes: Tasks 1 to 3; `levelBounds` for the selection's box; `activeGrid`, `gridById`, `gridIdOf`.
- Produces, on `LevelView`:
  - `rayAt(clientX: number, clientY: number): Ray`
  - `shapeAt(ray: Ray): string | null`
  - `arrowAt(ray: Ray): boolean`
  - `setHover(shapeId: string | null): void`
  - `setCameraEnabled(enabled: boolean): void`
  - `screenPoint(x: number, y: number, height: number): Vec2` (canvas pixels of a layout point, for placing the readout)
  - `update` also takes the arrow's place: `arrow: { at: Vec2; height: number } | null`
- Produces: `useEditing(view: () => LevelView | null, canvas: () => HTMLCanvasElement | null): { readout: { text: string; at: Vec2 } | null }`

- [ ] **Step 1: `LevelView`.** A hover outline, thinner and paler than the selection's. The arrow: a shaft and a head in the accent color, drawn over everything with depth testing off, scaled each draw so it stays the same size on screen, standing above the top of the selection's box at its middle; a wider unseen cylinder around it takes the ray for `arrowAt`.
- [ ] **Step 2: `useEditing`.** Pointer listeners on the canvas, added in the capture phase so they run before the camera's. On a left press: work out `pressAction`. For `'lift'` or `'move'`, switch the camera off for the length of the drag, capture the pointer, and `beginGesture()`. On each move: for `'move'`, `hitLevelPlane` at the height of the grabbed point, then `moveDelta` and `movedPosition`; for `'lift'`, `heightOnAxis` on the arrow's line, then `liftDelta`; send the patches with `updateShapes(..., { transient: true })`. A null from either ray function leaves the shapes where they are. On release: `endGesture()`, camera back on. A press and release that `isClick`, with action `'camera'`, calls `pick3d`. Without a button held, a move sets the hover. A lost pointer capture ends the gesture as a release does.
- [ ] **Step 3: `View3D`.** Call `useEditing`, pass the arrow's place into `update` (the middle and top of `levelBounds` of the selected shapes, or null with nothing selected or another tool active), and show the readout as a small label positioned over the canvas.
- [ ] **Step 4: `View3DWindow`.** Send the pop-out window's key presses to `handlePopOutShortcut`, tracking whether a mouse button is held in that window as `useKeyboardShortcuts` does for the main one.
- [ ] **Step 5: Browser check**, on a scratch layout that is replaced by the user's afterward, with real mouse and key events: hovering outlines a shape; a click selects it and the 2D canvas and properties panel agree; a click on a shape of another grid switches grid; Shift-click adds and removes; a click on empty space clears; dragging an unselected shape and dragging empty space turn the camera and change nothing in the layout; dragging a selected shape moves it, snapped, with the 2D canvas following, as one undo step; Alt moves freely; with two selected both move; the arrow raises and lowers the selection with the readout showing, a stack built on it follows live, and undo restores it in one step; right-drag pans and the wheel zooms as before; with the Pen tool active a click on a shape shows the message and selects nothing; Delete, arrows and Ctrl+Z act with the pointer over the 3D view. Then the pop-out path against a stand-in window: the same click, drag and lift, and its keys.
- [ ] **Step 6: Run** `npm test && npm run lint && npm run build`. Expected: all pass, three.js still only in the lazy chunk.
- [ ] **Step 7: Commit** `feat: select, move and lift shapes in the 3D view`.

---

### Task 5: README and final check

**Files:**
- Modify: `greybox-canvas/README.md`

- [ ] **Step 1: Update the README**: in the 3D view section, selecting, moving sideways, the arrow, that only the Select tool edits in 3D, and the pop-out window's keys; Known gaps (no placing, resizing, rotating, Pen or Edit Points in 3D yet).
- [ ] **Step 2: Run** `npm test && npm run lint && npm run build`. Expected: all pass.
- [ ] **Step 3: Commit** `docs: README for selecting and moving in 3D`.
