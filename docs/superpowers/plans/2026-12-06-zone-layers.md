# Zone Layers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every shape belongs to one zone (World by default); zones can be created, renamed, deleted, made active and hidden; new shapes go into the active zone; the properties panel moves shapes between zones; zones are saved in a version 5 layout file for the Unreal side to turn into Data Layers.

**Architecture:** Zone rules are plain functions in a new `src/model/zones.ts`, as grid rules are in `grids.ts`. One function, `visibleShapes`, is the only way any view or tool learns which shapes it may show; `activeShapes` and `dimmedShapes` in `grids.ts` go through it, so the 2D canvas, box select and the 2D surfaces follow at once, and the 3D view is given visible shapes only. The store adds zone actions through its single `commit`; the active zone and the hidden list are view settings carried across undo like the active grid. The file format writes `zones`, `activeZone`, `hiddenZones` and each shape's `zone`.

**Tech Stack:** Vite, React 19, TypeScript, zustand, Konva, three.js, vitest, oxlint. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-06-zone-layers-design.md`

**Branch:** `zones`, cut from `side-face-grid` (which holds the latest work and is not yet pushed).

All paths below are inside `greybox-canvas/`. Run commands from there, with `export PATH="/c/Program Files/nodejs:$PATH"` in Git Bash.

## Global Constraints

- World's id is `world`. It is never stored in `zones`, cannot be renamed or deleted, and can be hidden.
- Zone names: unique among zones ignoring case, not empty, at most 60 characters, never "World".
- The active zone cannot be hidden. If the active zone stops existing, World becomes active and is shown.
- The active zone and the hidden list are view settings: not undo steps, carried across undo and redo as the active grid is.
- Creating, renaming and deleting a zone, and moving shapes between zones, are one undo step each.
- Deleting a zone moves its shapes to World; it never deletes a shape.
- Every view and tool learns which shapes it may show from `visibleShapes`. The selection only ever holds shapes on the active grid in a visible zone.
- File version 5. The reader keeps accepting any version from 1 up. A version 4 file opens with every shape in World.
- The existing tests keep passing, except those asserting version 4 is written; those change to 5.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nothing is pushed.
- Browser checks run in a separate pane tab with `Storage.prototype.setItem` stubbed to drop `greybox-canvas` keys before any change.

## Review Focus

- A hidden shape reachable by any route: a click, box select, arrow keys, Delete, Ctrl+D, labels, placing on its top or off its side, the Grid dropdown, Frame all. Pinned in Tasks 1, 3 and 4.
- A new shape landing in a hidden zone. Pinned in Task 3 (the active zone cannot be hidden).
- Undo of a zone step leaving the active zone pointing at nothing, or flipping visibility. Pinned in Task 3.
- An old file failing to open, or a version 5 file losing zones on a round trip. Pinned in Task 2.
- Deleting a grid with hidden shapes on it without saying so. Pinned in Task 3.

---

### Task 1: Zones in the model

**Files:**
- Modify: `src/model/types.ts`
- Create: `src/model/zones.ts`, `src/model/zones.test.ts`
- Modify: `src/model/grids.ts` (`activeShapes`, `dimmedShapes` filter through `visibleShapes`), `src/model/grids.test.ts` (one test for that)

**Interfaces:**
- `types.ts`: `interface ZoneDef { id: string; name: string; extra?: Record<string, unknown> }`; `Shape.zone?: string` (left out for World); `LayoutDocument.zones?: ZoneDef[]`, `activeZone?: string`, `hiddenZones?: string[]`; `docZones(doc): ZoneDef[]`.
- `zones.ts`:
  - `WORLD_ID = 'world'`, `WORLD: ZoneDef = { id: WORLD_ID, name: 'World' }`
  - `allZones(doc): ZoneDef[]` — World first, then the stored zones in order.
  - `zoneIdOf(shape): string`; `zoneById(doc, id): ZoneDef | undefined`
  - `activeZone(doc): ZoneDef` — World when none is named or it no longer exists.
  - `isHidden(doc, zoneId): boolean`
  - `visibleShapes(doc): Shape[]` — the shapes whose zone is not hidden. Returns `doc.shapes` itself when nothing is hidden.
  - `zoneNameProblem(name, zones, ignoreId?): string | null` — "Give the zone a name.", "A zone needs a name of 60 characters or fewer.", "World is the built-in zone.", "There is already a zone called <name>."
  - `withZone(doc, zone: ZoneDef): LayoutDocument` (adds); `withZoneName(doc, id, name)`; `withoutZone(doc, id): { doc; moved: number }` (moves its shapes to World, drops it from `hiddenZones`, and if it was active, makes World active and shown).
  - `moveShapesToZone(doc, shapeIds, zoneId): LayoutDocument` (World leaves `zone` out).
  - `withActiveZone(doc, id): LayoutDocument` — sets it (left out for World) and shows it.
  - `withZoneHidden(doc, id, hidden): LayoutDocument` — refuses (returns the doc unchanged) to hide the active zone; `hiddenZones` left out when empty.
  - `resolveZoneView(target, from): LayoutDocument` — the target with `from`'s active zone and hidden list, dropping ids that no longer exist; if the active zone is gone, World, shown. Used by undo and redo.

- [ ] **Step 1: Write the failing tests** `src/model/zones.test.ts` — one test per bullet of the interface above, with these exact cases among them:
  - `allZones` of an empty layout is `[WORLD]`.
  - `visibleShapes` hides World's shapes when `hiddenZones` is `['world']`, and returns the same array object when nothing is hidden.
  - `zoneNameProblem('world', [])` is "World is the built-in zone."; `zoneNameProblem(' hallway ', [{ id: 'z1', name: 'Hallway' }])` is "There is already a zone called Hallway."; renaming a zone to its own name (with `ignoreId`) is fine.
  - `withoutZone` on a zone with two shapes returns `moved: 2`, both shapes without `zone`, the zone gone from `zones`, `hiddenZones` and (if active) `activeZone`.
  - `withZoneHidden` on the active zone changes nothing; on another zone adds it; un-hiding the last hidden zone leaves `hiddenZones` out.
  - `withActiveZone` on a hidden zone shows it.
  - `resolveZoneView` carries the active zone and hidden list from `from`; with `from`'s active zone missing from `target`, World is active and not hidden.

  In `grids.test.ts`: `activeShapes` and `dimmedShapes` leave out shapes in a hidden zone.

- [ ] **Step 2: Run to see them fail, implement, run to see them pass**

Run: `npx vitest run src/model/zones.test.ts src/model/grids.test.ts`

- [ ] **Step 3: Suite, lint, types; commit**

Run: `npm test && npm run lint && npx tsc -b`

```bash
git add src/model
git commit -m "feat: zones in the model, and only visible shapes are offered"
```

---

### Task 2: The file format, version 5

**Files:**
- Modify: `src/model/layoutFile.ts`, `src/model/layoutFile.test.ts`

- Writer: `version: 5`; `zones` (left out when empty), `activeZone` (left out for World), `hiddenZones` (left out when empty), each shape's `zone` (left out for World); unknown fields of a zone kept in `extra`.
- Reader: `zones` must be a list; each zone needs a non-empty string `id`, unique, not `world`, and a name passing `zoneNameProblem`; a shape's `zone` must name a stored zone; `activeZone`, if present, must name a stored zone; ids in `hiddenZones` that name no zone (other than `world`) are dropped; an active zone listed as hidden is shown. Versions from 1 up keep being accepted.

- [ ] **Step 1: Write the failing tests** — a round trip of a layout with two zones, one shape in each and one in World, `activeZone` and `hiddenZones: ['world']`; a version 4 file opens with no zones and every shape in World; version 5 is written; each import check above rejects with a message naming the item (`zones[1].name`, `shapes[0].zone`, `activeZone`); the two repairs. Change the existing tests that expect version 4 to expect 5.

- [ ] **Step 2: Run to see them fail, implement, run to see them pass**

Run: `npx vitest run src/model/layoutFile.test.ts`

- [ ] **Step 3: Suite, lint, types; commit**

```bash
git add src/model
git commit -m "feat: zones in the layout file, version 5"
```

---

### Task 3: The store

**Files:**
- Modify: `src/state/layoutStore.ts`, `src/state/layoutStore.test.ts`

**Interfaces:**
- `zoneMenuOpen: boolean`, `openZoneMenu()`, `closeZoneMenu()` (opening one pop-out closes the others, as the Grids and Labels ones do).
- `addZone(name: string): string | null` — refuses with the name problem as a message; adds, makes active; one undo step.
- `renameZone(id, name): boolean`; `deleteZone(id): void` (message "Deleted zone <name>; <n> shapes moved to World." or without the shapes part when none).
- `setActiveZone(id)`, `setZoneHidden(id, hidden)` — view settings, no undo step; hiding drops that zone's shapes from the selection; hiding the active zone does nothing and shows "Make another zone active before hiding this one."
- `moveToZone(shapeIds, zoneId): boolean` — one undo step; when the zone is hidden, the message "<n> shapes moved to <name>, which is hidden."
- New shapes go into the active zone: `addShape` and `placeOn` set `zone` from `activeZone` (left out for World); `duplicateShapes` keeps the source's zone.
- The selection rule (`onActive`) also requires a visible zone.
- `undo` and `redo` pass the result through `resolveZoneView(target, current)` as well as the grid carrying.
- `deleteGrid`'s message counts the hidden shapes it deleted: "Deleted grid Level 2 and 7 shapes (4 in hidden zones)."
- A label change refused because of a shape in a hidden zone: the message ends " (in <zone>, hidden)".

- [ ] **Step 1: Write the failing tests**, one per bullet, including: a shape made with `addShape` while a zone is active is in it; `placeOn` likewise; Ctrl+D of a World shape while a zone is active stays in World; `select` drops a hidden shape; hiding a zone drops its selected shapes; hiding the active zone is refused; creating a zone then undoing leaves World active and the zone gone, and redo brings the zone back with World still active; hiding a zone then undoing an earlier step keeps it hidden; `deleteZone` moves shapes to World in one undo step; `deleteGrid` with two shapes, one hidden, says "(1 in hidden zones)".

- [ ] **Step 2: Run to see them fail, implement, run to see them pass**

Run: `npx vitest run src/state/layoutStore.test.ts`

- [ ] **Step 3: Suite, lint, types; commit**

```bash
git add src/state src/model
git commit -m "feat: zones in the store: create, rename, delete, active, hide, move"
```

---

### Task 4: The views and the pop-out

**Files:**
- Create: `src/ui/ZoneMenu.tsx`
- Modify: `src/ui/Toolbar.tsx`, `src/ui/Inspector.tsx`, `src/ui/StatusBar.tsx`, `src/view3d/View3D.tsx`, `src/hooks/shortcuts.ts` (+ test), `src/styles.css`

- **Toolbar**: a **Zones** button after the Grids button, showing "Zone: <active name> ▾", opening the Zones pop-out (title "Zones (Z): areas of the level, each a Data Layer in Unreal").
- **ZoneMenu**: modelled on `GridMenu.tsx` (backdrop, Escape, kept on screen): World first then the zones; each row a show/hide eye button (disabled with a tooltip on the active zone), the name (click to make active; the active one marked), rename (as grids are renamed) and delete (not on World); a field and button to add a zone. Messages from the store.
- **Inspector**: a **Zone** dropdown under Grid for any selection, "Mixed" when the selected shapes differ, choosing calls `moveToZone`.
- **StatusBar**: "Zone: <name>" after the grid.
- **View3D**: `shapes` passed to `LevelView.update` and `arrowFor` are `visibleShapes(doc)` (so 3D drawing, picking, surfaces and Frame all see only visible shapes). The status bar's shape count is the visible count.
- **Shortcuts**: plain Z opens the Zones pop-out in the main window; the pop-out window ignores it, as it ignores G. Test: Z opens it; Ctrl+Z still undoes; the pop-out window ignores Z.

- [ ] **Step 1: Write the failing shortcut tests, see them fail, implement the shortcut, see them pass**

Run: `npx vitest run src/hooks/shortcuts.test.ts`

- [ ] **Step 2: Build the UI above. Suite, lint, build**

Run: `npm test && npm run lint && npm run build`

- [ ] **Step 3: Browser check** (separate tab, storage stubbed). Record each as seen or not seen:
  1. Z opens the pop-out; add "Hallway": it becomes active, the toolbar says "Zone: Hallway".
  2. A shape drawn now shows Zone: Hallway in the panel.
  3. Hide World: World's shapes vanish in 2D and 3D, box select over where they were selects nothing, Frame all frames the Hallway shapes.
  4. The active zone's eye is disabled.
  5. Move a shape to World with the panel's dropdown while World is hidden: it vanishes and a message says so.
  6. Delete Hallway: its shapes go to World; Ctrl+Z brings the zone back.
  7. Export and re-import: zones, the active zone and hidden zones survive.

- [ ] **Step 4: Commit**

```bash
git add src
git commit -m "feat: the Zones pop-out, the zone dropdown, and hidden zones in both views"
```

---

### Task 5: README and the final check

- [ ] **Step 1:** A "Zones" section after "Grids": what a zone is, World, the pop-out and Z, the active zone, hiding (World too, not the active one), the dropdown, deleting, and that each zone is meant to become an Unreal Data Layer. The file format section: version 5, `zones`, `activeZone`, `hiddenZones`, `zone` on shapes, and the Data Layer note. Controls table: Z.

- [ ] **Step 2:** Run `npm test && npm run lint && npm run build`; all pass.

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: README for zones and file format 5"
```
