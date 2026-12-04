# Relative grids in the object's properties Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show and manage a relative grid on its shape's properties, and list only world grids in the Grids pop-out.

**Architecture:** A view change only. One new pure function decides which grids the Grid dropdown offers and in which group. The panel and the pop-out call store actions that already exist: `buildOnTop`, `setActiveGrid`, `updateGrid`, `deleteGrid`, `moveToGrid`.

**Tech Stack:** unchanged. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-04-relative-grids-in-properties-design.md`

**Branch:** `relative-grids-in-properties`, cut from `main`.

**Commands** (run from `greybox-canvas/`, with `export PATH="/c/Program Files/nodejs:$PATH"` in Git Bash):
`npx vitest run <file>`, `npm test`, `npm run lint`, `npm run build`.
After changing source files, `touch` them and reload the page before a browser check. The user works in the app while it is being built: before any browser check that changes the layout, keep the store's `doc` and load it back afterward. Check at the pane's own width.

## Global Constraints

- No change to store actions, to how relative grids follow their shapes, to shortcuts, or to the file format.
- The existing 369 tests keep passing unchanged.
- The Grids pop-out never lists a grid that has `on`.

## Review Focus

- A relative grid that is active must still be reachable and manageable: its shape is dimmed and cannot be selected while on it, so the Back button and the pop-out's line are the way out. Check that no state leaves the user unable to rename, delete or leave a relative grid.
- The Grid dropdown with several shapes selected: a relative grid is left out if any one of them would loop. Pinned in Task 1.
- A relative grid whose shape has no name. Pinned in Task 1 for the dropdown's text; check the panel by eye.

---

### Task 1: Which grids the Grid dropdown offers

**Files:**
- Modify: `src/model/grids.ts`
- Test: `src/model/grids.test.ts` (append)

**Interfaces:**
- Produces:
  - `gridChoices(doc: LayoutDocument, shapeIds: string[]): { world: GridDef[]; relative: GridDef[] }`: `world` is `plainGrids(doc)`; `relative` is the relative grids, highest first, leaving out any that `wouldLoop` for one of the shapes.
  - `supportName(doc: LayoutDocument, grid: GridDef): string | undefined`: for a relative grid, its shape's trimmed name or `'a shape'`; undefined for a plain grid. Moved here from `GridMenu.tsx`.

- [ ] **Step 1: Write the failing tests**, using the file's fixtures (`crate`, `top`, `WITH_TOP`, `chain`, `onA`, `onB`).

| Test name | Assertion |
|---|---|
| the dropdown offers world grids and relative grids apart | `gridChoices(doc([crate, shape({ id: 'x' })], WITH_TOP), ['x'])`: `world` names `['Roof', 'Level 1', 'Ground', 'Basement']`, `relative` ids `['g_t']` |
| a shape is not offered its own top | for `['crate']`, `relative` is empty |
| a shape is not offered a grid built up from it | in `chain([onA, onB])`, for `['A']` `relative` is empty; for `['C']` it is `['g_bb', 'g_a']` |
| one looping shape in the selection hides the grid for all | for `['crate', 'x']`, `relative` is empty |
| relative grids come highest first | two relative grids at 100 and 400: ids in the order 400, 100 |
| names the shape a relative grid is on | `supportName(doc([crate], WITH_TOP), top)` is `'Crate'`; with an unnamed shape `'a shape'`; for `l1` undefined |

- [ ] **Step 2: Run** `npx vitest run src/model/grids.test.ts`. Expected: FAIL on the new tests.
- [ ] **Step 3: Implement both functions.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: grid choices kept apart for world and relative grids`.

---

### Task 2: Panel, pop-out and README

**Files:**
- Modify: `src/ui/Inspector.tsx`, `src/ui/GridMenu.tsx`, `src/styles.css`, `greybox-canvas/README.md`

**Interfaces:**
- Consumes: `gridChoices`, `supportName` (Task 1); `gridOn`, `isRelative`, `baseGridOf`, `plainGrids`, `shapesOn`, `activeGrid` and the existing store actions.

- [ ] **Step 1: `GridMenu`.** List `plainGrids(doc)`. Remove the relative-grid row text and editor branch added in phase two. When the active grid is relative, show one line above the list: `On ${name}, a relative grid. It is managed from the properties of ${supportName}.`
- [ ] **Step 2: `Inspector`, one shape selected.** Replace the Build on top button with a "Relative grid" section. With no grid: the Build on top button. With one: an editable name box (reusing `EditField`, committing `updateGrid(id, { name })`), a read-only height with the note `Follows the top of this shape.`, the shape count, and **Go to** and **Delete** buttons calling `setActiveGrid` and `deleteGrid`.
- [ ] **Step 3: `Inspector`, nothing selected, relative grid active.** Above the controls list, a block: `Building on ${supportName}`, the grid's name and height, and a **Back** button calling `setActiveGrid` with the base grid's id.
- [ ] **Step 4: Grid dropdown.** Options from `gridChoices`: world grids, then an `optgroup` labelled `On top of a shape` when `relative` is not empty.
- [ ] **Step 5: README.** In "Building on top of a shape", say where a relative grid is managed and that the Grids pop-out lists world grids only.
- [ ] **Step 6: Browser check through the real UI**, at the pane's own width, on a scratch layout that is replaced by the user's afterward. Build on top of a crate; open the Grids pop-out and see no "Top of Crate" row and the line saying where it is managed; press Back in the panel; select the crate and see the Relative grid section with name, height and count; rename it there; Go to; Back; open the Grid dropdown for another shape and see the group; confirm the crate's own dropdown does not offer its own top; Delete the relative grid from the crate's properties and undo.
- [ ] **Step 7: Run** `npm test && npm run lint && npm run build`. Expected: all pass.
- [ ] **Step 8: Commit** `feat: manage a relative grid from its shape's properties`.
