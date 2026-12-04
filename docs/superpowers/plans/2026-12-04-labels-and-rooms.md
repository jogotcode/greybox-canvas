# Labels and Rooms Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add linked labels (shape labels and measurement labels) and the built-in Room label to Greybox Canvas.

**Architecture:** Write-through linking. Every shape always stores its real outline and height; assigning or editing a label rewrites its wearers in the same undo step. One invariant holds for the whole document, `shapeProblem(shape, labels) === null`, and the store refuses any change that would break it. Label and room rules are pure functions in `src/model/`; the canvas and panel only call the store.

**Tech Stack:** unchanged from feature one: Vite, React 19, TypeScript, Konva and react-konva, zustand, vitest, oxlint. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-04-labels-and-rooms-design.md`

**Branch:** `labels-and-rooms`, cut from `main`.

**Commands** (run from `greybox-canvas/`, with `export PATH="/c/Program Files/nodejs:$PATH"` in Git Bash):
`npx vitest run <file>` for one file, `npm test` for the suite, `npm run lint`, `npm run build`.

## Global Constraints

- All lengths are centimeters. Label measurements and wall thickness are at least 1 cm.
- Default wall thickness is 20 cm (`DEFAULT_WALL_THICKNESS`).
- A shape wears at most one user label. Room can sit on top of it.
- Label names are trimmed, non-empty, unique ignoring case, and never "room" in any case.
- A size or outline change made by a label keeps the shape's own top-left corner fixed in the world, exactly as `resizeFromCorner` does.
- Any change that would leave a shape disagreeing with its label, or a room not valid, is refused whole: nothing changes, no undo step is made, and a message is shown.
- Feature one's 121 tests keep passing, except the one assertion that the writer writes version 1.
- Unlabelled blocks behave exactly as before.
- `LayoutDocument.labels` is optional, so a document with no labels has no `labels` key. Read it through `docLabels(doc)`.

Refusal messages, exact:

| Case | Message |
|---|---|
| outline locked | `Outline comes from label ${name}. Remove the label to edit it.` |
| width, depth or height locked | `${Field} comes from label ${name}. Remove the label to change it.` with Field one of `Width`, `Depth`, `Height` |
| walls do not fit | `Walls are too thick for this shape.` |
| room too low | `A room must be taller than twice its wall thickness.` |
| name empty | `A label needs a name.` |
| name reserved | `Room is built in. Pick another name.` |
| name taken | `There is already a label called ${name}.` |
| measurement label with no values | `A label needs at least one measurement.` |
| measurement under 1 or not a number | `Label measurements must be at least 1 cm.` |
| label deleted | `Removed label ${name} from ${n} shapes.` (`1 shape` when n is 1) |

## Review Focus

- A pen-drawn room whose outline runs counter-clockwise: walls must still grow inward. Pinned in Task 1.
- A rotated shape given a label: its own top-left corner must not move in the world. Pinned in Task 2.
- A label edit that would break one room out of several: none of the wearers may change. Pinned in Task 3.
- Undo after a label edit: the label and every rewritten shape return together. Pinned in Task 3.
- A hand-edited file where a shape disagrees with its label: the label wins on import. Pinned in Task 4.

Not covered by unit tests, so check each in the browser and in review: a refused resize or typed value leaves no stale size on the canvas or in the panel; a block inside a selected room stays clickable; a selection box drawn on a room's floor does not pick the room.

---

### Task 1: Room geometry

**Files:**
- Modify: `src/model/types.ts`
- Create: `src/model/room.ts`
- Test: `src/model/room.test.ts`

**Interfaces:**
- Consumes: `bounds`, `Bounds`, `signedArea`, `polygonProblem`, `toWorld`, `toLocal` from `./geometry`.
- Produces, in `types.ts`:
  - `interface LabelDef { id: string; name: string; footprint?: Vec2[]; width?: number; depth?: number; height?: number; extra?: Record<string, unknown> }`
  - `interface RoomSettings { wallThickness: number }`
  - `Shape` gains `label?: string` (a label id) and `room?: RoomSettings`.
  - `Role` becomes `'block' | 'room' | (string & {})`.
  - `LayoutDocument` gains `labels?: LabelDef[]`.
  - `const DEFAULT_WALL_THICKNESS = 20`
  - `const docLabels = (doc: LayoutDocument): LabelDef[] => doc.labels ?? []`
- Produces, in `room.ts`:
  - `insetPolygon(points: Vec2[], distance: number): Vec2[] | null`
  - `type RoomProblem = 'walls' | 'height'`
  - `roomProblem(footprint: Vec2[], height: number, wallThickness: number): RoomProblem | null`
  - `isRoom(shape: Shape): boolean` (role is `'room'`)
  - `roomInner(shape: Shape): Vec2[] | null` (local inner outline, null for a non-room)
  - `pointInPolygon(point: Vec2, polygon: Vec2[]): boolean`
  - `drawOrder(shapes: Shape[]): Shape[]`
  - `roomAt(shapes: Shape[], world: Vec2): Shape | undefined`
  - `boxSelects(shape: Shape, box: Bounds): boolean`

- [ ] **Step 1: Write the failing tests** in `src/model/room.test.ts`

```ts
const sq: Vec2[] = [[-50, -50], [50, -50], [50, 50], [-50, 50]]
const ell: Vec2[] = [[0, 0], [200, 0], [200, 100], [100, 100], [100, 200], [0, 200]]
const rect = (w: number, h: number): Vec2[] => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
const shape = (over: Partial<Shape>): Shape => ({ id: 's', role: 'block', position: [0, 0], rotation: 0, footprint: sq, height: 300, elevation: 0, color: '#8fa3bf', ...over })
const room = (over: Partial<Shape>): Shape => shape({ role: 'room', room: { wallThickness: 20 }, ...over })
```

| Test name | Assertion |
|---|---|
| insets a square inward | `insetPolygon(sq, 20)` equals `[[-30,-30],[30,-30],[30,30],[-30,30]]` |
| insets a counter-clockwise outline inward, keeping point order | `insetPolygon([...sq].reverse(), 20)` equals `[[-30,30],[30,30],[30,-30],[-30,-30]]` |
| insets a concave outline | `insetPolygon(ell, 20)` equals `[[20,20],[180,20],[180,80],[80,80],[80,180],[20,180]]` |
| keeps a point that lies along an edge | `insetPolygon([[-50,-50],[0,-50],[50,-50],[50,50],[-50,50]], 20)` equals `[[-30,-30],[0,-30],[30,-30],[30,30],[-30,30]]` |
| refuses when the walls would meet | `insetPolygon(rect(100, 40), 20)` is null |
| refuses when the walls would cross | `insetPolygon(rect(100, 30), 20)` is null |
| refuses a repeated point | `insetPolygon([[-50,-50],[-50,-50],[50,-50],[50,50],[-50,50]], 20)` is null |
| roomProblem passes a fitting room | `roomProblem(sq, 300, 20)` is null |
| roomProblem reports walls | `roomProblem(rect(100, 30), 300, 20)` is `'walls'` |
| roomProblem needs height above twice the thickness | `roomProblem(sq, 40, 20)` is `'height'`; `roomProblem(sq, 41, 20)` is null |
| roomInner is null for a block | `roomInner(shape({}))` is null |
| roomInner gives a room's inside | `roomInner(room({}))` equals the inset square above |
| pointInPolygon | `([0,0], sq)` true; `([60,0], sq)` false |
| drawOrder puts rooms first, larger first, blocks after in file order | for `[blockA, roomSmall, blockB, roomBig]` (ids a, rs, b, rb; roomBig footprint `rect(400,400)`) the ids come back `['rb','rs','a','b']` |
| roomAt finds the smallest room under a point | with roomBig and roomSmall both at the origin, `roomAt(shapes, [0,0])?.id` is `'rs'` |
| roomAt ignores blocks and misses | `roomAt([shape({})], [0,0])` undefined; `roomAt([room({})], [500,0])` undefined |
| roomAt respects position and rotation | `roomAt([room({ position: [1000, 0], rotation: 45 })], [1000, 0])?.id` is `'s'` |
| boxSelects a block whose bounds the box touches | `boxSelects(shape({}), bounds([[40,40],[90,90]]))` true; with box `[[60,60],[90,90]]` false |
| boxSelects skips a room when the box is wholly on its floor | `boxSelects(room({}), bounds([[-10,-10],[10,10]]))` false |
| boxSelects picks a room when the box reaches its walls | `boxSelects(room({}), bounds([[-10,-10],[40,10]]))` true |

- [ ] **Step 2: Run** `npx vitest run src/model/room.test.ts`. Expected: FAIL, `./room` not found.

- [ ] **Step 3: Add the types and constants** to `src/model/types.ts` as listed under Produces.

- [ ] **Step 4: Implement `src/model/room.ts`.**

`insetPolygon`: for each vertex take the unit inward normals `n1`, `n2` of the edges before and after it. With `s = Math.sign(signedArea(points))`, an edge `d = b - a` has inward normal `s * (-d.y, d.x) / |d|`. The inset vertex is `p + distance * (n1 + n2) / (1 + n1·n2)`. Return null when any edge has zero length, when `1 + n1·n2 < 1e-9`, when `polygonProblem(result)` is not null, when the result's signed area has a different sign, or when any result edge has a dot product of `1e-9` or less with the edge it came from. Round each coordinate to 1e-6 and add 0 so there is no negative zero.

`drawOrder`: rooms sorted by `Math.abs(signedArea(footprint))` descending, ties in file order, then every other shape in file order. `roomAt`: the last room in `drawOrder` whose outline, in world space, contains the point. `boxSelects`: false unless the box overlaps the shape's world bounds; for a room also false when all four box corners, taken into the room's local space, are inside `roomInner`.

- [ ] **Step 5: Run** `npx vitest run src/model/room.test.ts`. Expected: PASS.

- [ ] **Step 6: Commit** `feat: room geometry (inward outline, draw order, hit rules)`.

---

### Task 2: Label rules

**Files:**
- Create: `src/model/labels.ts`
- Modify: `src/model/ids.ts`
- Test: `src/model/labels.test.ts`

**Interfaces:**
- Consumes: Task 1 types, `roomProblem`, `isRoom`; `bounds`, `resizeFootprint`, `recenter`, `polygonProblem` from `./geometry`; `resizeFromCorner` from `./transform`; `dimensionText` from `./format`.
- Produces, in `ids.ts`: `newLabelId(): string`, same alphabet and length as shape ids, prefix `l_`.
- Produces, in `labels.ts`:
  - `isShapeLabel(label: LabelDef): boolean`
  - `labelNameProblem(name: string, labels: LabelDef[], ignoreId?: string): string | null` (a message from the table, or null)
  - `labelProblem(label: LabelDef): string | null` (body rules only: measurements, at least one value, a shape label's outline and height)
  - `interface Locks { outline: boolean; width: boolean; depth: boolean; height: boolean }`
  - `locksFor(label: LabelDef | undefined): Locks`
  - `labelOf(shape: Shape, labels: LabelDef[]): LabelDef | undefined`
  - `applyLabel(shape: Shape, label: LabelDef): Shape`
  - `shapeProblem(shape: Shape, labels: LabelDef[]): string | null`
  - `syncShapes(doc: LayoutDocument): LayoutDocument`
  - `labelFromShape(shape: Shape, name: string, id: string): LabelDef`
  - `type LabelChanges = { name?: string; width?: number | null; depth?: number | null; height?: number | null }` (null clears a value)
  - `withLabelChanges(label: LabelDef, changes: LabelChanges): LabelDef`
  - `commonLabel(shapes: Shape[]): string | null` (the label id every shape wears, else null)
  - `allRooms(shapes: Shape[]): boolean` (false for an empty list)
  - `shapeCaption(shape: Shape, labels: LabelDef[]): string`

- [ ] **Step 1: Write the failing tests** in `src/model/labels.test.ts`

Fixtures: `wall = shape({ footprint: rect(400, 20), position: [200, 10] })`, `tall: LabelDef = { id: 'l_tall', name: 'tall wall', height: 500 }`, `wide = { id: 'l_wide', name: 'wide', width: 600 }`, `pillar = { id: 'l_pillar', name: 'pillar', footprint: rect(100, 100), height: 400 }`, with `shape` and `rect` as in Task 1.

| Test name | Assertion |
|---|---|
| name must not be empty | `labelNameProblem('   ', [])` is `'A label needs a name.'` |
| name must not be room | `labelNameProblem(' Room ', [])` is `'Room is built in. Pick another name.'` |
| name must be unique ignoring case | `labelNameProblem('Tall Wall', [tall])` is `'There is already a label called Tall Wall.'` |
| a label may keep its own name | `labelNameProblem('tall wall', [tall], 'l_tall')` is null |
| measurement label needs a value | `labelProblem({ id: 'x', name: 'x' })` is `'A label needs at least one measurement.'` |
| measurements are at least 1 cm | `labelProblem({ id: 'x', name: 'x', width: 0.5 })` and `{ height: NaN }` both give `'Label measurements must be at least 1 cm.'` |
| shape label needs a height and a sound outline | `labelProblem({ ...pillar, height: undefined })` not null; `labelProblem({ ...pillar, footprint: [[0,0],[100,100],[100,0],[0,100]] })` not null; `labelProblem(pillar)` null |
| locks | `locksFor(undefined)` all false; `locksFor(pillar)` all true; `locksFor(wide)` is `{ outline: false, width: true, depth: false, height: false }`; `locksFor(tall)` only `height` true |
| height label sets only height | `applyLabel(wall, tall)` has height 500, label `'l_tall'`, and the same footprint and position as `wall` |
| width label grows from the top-left corner | `applyLabel(wall, wide)` has footprint `rect(600, 20)` and position `[300, 10]` |
| a rotated shape keeps its own top-left corner | `applyLabel({ ...wall, position: [0, 0], rotation: 90 }, wide).position` equals `[0, 100]` |
| shape label replaces the outline | `applyLabel(shape({ footprint: rect(200, 200), position: [100, 100] }), pillar)` has footprint `rect(100, 100)`, height 400, position `[50, 50]` |
| the label's outline is copied, not shared | the result's `footprint` is not the same array as `pillar.footprint` |
| applying twice changes nothing more | `applyLabel(applyLabel(wall, wide), wide)` equals `applyLabel(wall, wide)`, also for a position of `[0.1234567, 0]` |
| a conforming shape has no problem | `shapeProblem(applyLabel(wall, tall), [tall])` null; `shapeProblem(wall, [])` null |
| a height that disagrees is named | `shapeProblem({ ...applyLabel(wall, tall), height: 300 }, [tall])` is `'Height comes from label tall wall. Remove the label to change it.'` |
| a width that disagrees is named | with `wide`, changing the footprint to `rect(500, 20)` gives `'Width comes from label wide. Remove the label to change it.'` |
| an outline that disagrees is named | with `pillar`, footprint `rect(100, 90)` gives `'Outline comes from label pillar. Remove the label to edit it.'` |
| a room with walls too thick | `shapeProblem(room({ footprint: rect(100, 30) }), [])` is `'Walls are too thick for this shape.'` |
| a room too low | `shapeProblem(room({ height: 40 }), [])` is `'A room must be taller than twice its wall thickness.'` |
| syncShapes brings wearers into line | a doc with `tall` and `{ ...wall, label: 'l_tall' }` comes back with height 500; an unlabelled shape in the same doc is the same object as before |
| labelFromShape | `labelFromShape(wall, 'slab', 'l_1')` equals `{ id: 'l_1', name: 'slab', footprint: rect(400, 20), height: 300 }` and its footprint is a copy |
| changing a shape label's width scales its outline | `bounds(withLabelChanges(pillar, { width: 200 }).footprint!).width` is 200, and the result has no `width` key |
| clearing a measurement removes it | `withLabelChanges({ ...tall, width: 50 }, { height: null })` equals `{ id: 'l_tall', name: 'tall wall', width: 50 }` |
| names are trimmed | `withLabelChanges(tall, { name: '  high  ' }).name` is `'high'` |
| commonLabel and allRooms | `commonLabel([a, b])` is the id when both wear it, null when one does not; `allRooms([room({})])` true, `allRooms([room({}), shape({})])` false, `allRooms([])` false |
| caption lists room then the label | `shapeCaption(room({ footprint: rect(400, 300), label: 'l_tall' }), [tall])` is `'400 x 300 · room · tall wall'`; a plain block gives `'100 x 100'` |

- [ ] **Step 2: Run** `npx vitest run src/model/labels.test.ts`. Expected: FAIL, `./labels` not found.

- [ ] **Step 3: Implement `src/model/labels.ts` and `newLabelId`.**

`applyLabel` sets `label: label.id`. A shape label copies the label's outline and shifts the position by `rotatePoint([(newW - oldW) / 2, (newH - oldH) / 2], rotation)`; a measurement label goes through `resizeFromCorner` with the missing of width and depth taken from the shape. When width and depth already match, the position is returned untouched, so applying is idempotent. `shapeProblem` checks the label first (outline by value, measurements within 1e-6), then the room. A shape whose `label` id is not in `labels` has no label problem here; the file reader rejects that case.

- [ ] **Step 4: Run** `npx vitest run src/model/labels.test.ts`. Expected: PASS.

- [ ] **Step 5: Commit** `feat: label rules (apply, locks, problems, sync)`.

---

### Task 3: Store

**Files:**
- Modify: `src/state/layoutStore.ts`
- Test: `src/state/layoutStore.test.ts` (append)

**Interfaces:**
- Consumes: everything Task 2 produces; `DEFAULT_WALL_THICKNESS`, `docLabels`, `newLabelId`.
- Produces, on `LayoutState`:
  - `labelMenuOpen: boolean`, `openLabelMenu(): void`, `closeLabelMenu(): void`
  - `updateShapes(patches, opts?): boolean` and `setFootprint(id, footprint, opts?): boolean`, both false when refused
  - `addLabel(label: Omit<LabelDef, 'id'>, assignTo?: string[]): string | null`
  - `updateLabel(id: string, changes: LabelChanges): boolean`
  - `redefineLabel(id: string, shapeId: string): boolean`
  - `deleteLabel(id: string): void`
  - `assignLabel(shapeIds: string[], labelId: string | null): boolean`
  - `setRoom(shapeIds: string[], on: boolean): boolean`

- [ ] **Step 1: Write the failing tests**, appended under a `// --- Labels and rooms ---` comment. Each starts from `newDocument()` and adds shapes with `addShape(makeShape({ position, footprint }))`.

| Test name | Assertion |
|---|---|
| addLabel makes a label and gives it to the shapes named | after `addLabel({ name: 'tall wall', height: 500 }, [id])`: returns an id starting `l_`, `doc.labels` has one entry, the shape has height 500 and that `label` |
| addLabel is one undo step | one `undo()` leaves `docLabels(doc)` empty and the shape at height 300 with no `label` |
| addLabel refuses a taken name | a second `addLabel({ name: 'Tall Wall', height: 1 })` returns null, `doc` is the same object, `past.length` unchanged, `message` is the taken-name text |
| addLabel refuses a bad body | `addLabel({ name: 'x' })` returns null |
| updateLabel rewrites every wearer | two wearers, `updateLabel(id, { height: 600 })` true, both at 600 |
| undo after a label edit restores the label and the shapes together | after the edit above, `undo()` gives label height 500 and both shapes 500 |
| a label edit that would break one room changes nothing | two wearers of `{ height: 300 }`, one a room; `updateLabel(id, { height: 40 })` false, `doc` the same object, `message` is the room-too-low text |
| updateLabel renames | `updateLabel(id, { name: 'high' })` true; a taken name returns false |
| a locked value cannot be changed on the shape | `updateShapes({ [id]: { height: 300 } })` false on a `tall wall` wearer, shape unchanged, `message` names `tall wall` |
| a locked shape can still move | `updateShapes({ [id]: { position: [5, 5] } })` true |
| setFootprint is refused on a shape label wearer | returns false, shape unchanged |
| a refused change makes no undo step | `past.length` is the same before and after each refusal above |
| setRoom hollows a shape | `setRoom([id], true)` true; role `'room'`, `room` equals `{ wallThickness: 20 }` |
| setRoom off makes a block again | role `'block'`, `room` undefined |
| setRoom is all or nothing | with a 100 x 100 and a 100 x 30 shape, `setRoom([a, b], true)` false and both stay blocks |
| wall thickness goes through the same check | on a 100 x 100 room `updateShapes({ [id]: { room: { wallThickness: 60 } } })` false; with 30, true |
| a room cannot be resized below its walls | `updateShapes({ [id]: { footprint: rect(100, 30) } })` false on a room |
| assignLabel swaps and removes | assigning `b` to a wearer of `a` leaves `label` b; `assignLabel([id], null)` leaves no `label` and the shape's size as it was |
| assignLabel is all or nothing | a label of height 30 assigned to a block and a room: false, neither changes |
| deleteLabel frees its wearers | label gone, wearers keep their values and have no `label`, `message` is `'Removed label tall wall from 2 shapes.'`, one `undo()` restores all of it |
| redefineLabel takes a shape's outline | a `pillar` label with one wearer; `redefineLabel(pillarId, otherId)` true; the label's footprint equals the other shape's, the other shape wears it, and the first wearer now has that footprint |
| duplicate keeps label and room | the copy has the same `label` and an equal `room` |
| label menu flag | `openLabelMenu()` sets true; `closeLabelMenu()`, `loadDocument(...)` and `select([])` set false |
| unlabelled blocks are unaffected | `updateShapes({ [id]: { height: 10 } })` true and applied |

- [ ] **Step 2: Run** `npx vitest run src/state/layoutStore.test.ts`. Expected: FAIL on the new tests only; the existing ones still pass.

- [ ] **Step 3: Implement.**

Add one internal helper, `commit(next: LayoutDocument, touched: string[]): boolean`. It returns true without recording when `next` equals the current document by value. It calls `shapeProblem` on each touched shape in `next`; on the first problem it calls `showMessage` and returns false. Otherwise it records one undo step and sets the document. Every new action builds `next` and calls it. `updateShapes` and `setFootprint` run the same check on the shapes they touch before applying, transient calls included, and return false without touching history when refused. `select` with an empty list closes the label menu.

- [ ] **Step 4: Run** `npx vitest run src/state/layoutStore.test.ts`. Expected: PASS.

- [ ] **Step 5: Run** `npm test`. Expected: PASS, all files.

- [ ] **Step 6: Commit** `feat: store actions for labels and rooms, refused changes`.

---

### Task 4: File format version 2

**Files:**
- Modify: `src/model/layoutFile.ts`
- Test: `src/model/layoutFile.test.ts` (append; change the one `version: 1` assertion on line 44 to `version: 2`)

**Interfaces:**
- Consumes: `syncShapes`, `shapeProblem`, `labelProblem`, `labelNameProblem` from Task 2; `DEFAULT_WALL_THICKNESS`, `docLabels`.
- Produces: `FILE_VERSION = 2`. `serializeLayout` and `parseLayout` keep their signatures.

Written key order: `format, version, units, gridSize, labels, shapes`. `labels` is written only when there is at least one. A label is written as `id, name, footprint?, width?, depth?, height?` then its unknown fields; a shape label never writes `width` or `depth`. A shape gains `room` when its role is `room`, and `label` when it has one, both written after `role`.

- [ ] **Step 1: Write the failing tests.** `header` becomes version 2 for the new tests. `tallLabel = { id: 'l_t', name: 'tall wall', height: 500 }`; `box = { ...validShape, footprint: [[-50,-50],[50,-50],[50,50],[-50,50]] }`.

| Test name | Assertion |
|---|---|
| serialize writes version 2 with labels, label links and room settings | a doc with one label and a room wearing it parses back from JSON with `version` 2, `labels[0]` equal to the label, `shapes[0].label` and `shapes[0].room` set |
| a document with no labels writes no labels key | `'labels' in JSON.parse(serializeLayout({ gridSize: 50, shapes: [] }))` is false |
| round trip keeps labels and rooms | `parseLayout(serializeLayout(doc))` gives an equal `labels` list, and the shape's `label`, `role` and `room` |
| a version 1 file still loads | `parseLayout` of a version 1 file with `box` is ok and its doc has no `labels` key |
| a label's unknown fields survive | a label with `tint: 'red'` writes `tint` back out |
| a shape label's outline is centred on import | footprint `[[0,0],[100,0],[100,100],[0,100]]` comes back as the centred square |
| a shape that disagrees with its label is brought into line | `box` with `label: 'l_t'` and height 300 loads with height 500 |
| a room with no room object gets the default thickness | `{ ...box, role: 'room' }` loads with `room` equal to `{ wallThickness: 20 }` |
| rejects a duplicate label id | error contains `labels[1]` |
| rejects a duplicate label name ignoring case | error contains `labels[1]` |
| rejects an empty label name | not ok |
| rejects a measurement label with no values | not ok |
| rejects a measurement under 1 or not a number | `width: 0` and `height: 'tall'` both not ok |
| rejects a shape label whose outline crosses itself | error contains `labels[0].footprint` |
| rejects a shape whose label is not in the file | error contains `shapes[0].label` |
| rejects a wall thickness that is not positive | error contains `shapes[0].room` |
| rejects a room whose walls do not fit, naming the shape | a 100 x 30 room: error contains `shapes[0]` |

- [ ] **Step 2: Run** `npx vitest run src/model/layoutFile.test.ts`. Expected: FAIL on the new tests and on the changed version assertion.

- [ ] **Step 3: Implement.** Parse labels first, then shapes, then check every `label` reference, then `syncShapes`, then `shapeProblem` on every room. A `room` object on a shape whose role is not `room` is dropped. Add `labels` to `DOCUMENT_KEYS`, `room` and `label` to `SHAPE_KEYS`, and a `LABEL_KEYS` set for label unknown fields.

- [ ] **Step 4: Run** `npx vitest run src/model/layoutFile.test.ts src/state/persistence.test.ts`. Expected: PASS.

- [ ] **Step 5: Commit** `feat: layout file version 2 with labels and rooms`.

---

### Task 5: Canvas

**Files:**
- Modify: `src/canvas/ShapeNode.tsx`, `src/canvas/Canvas.tsx`, `src/canvas/SelectTool.tsx`, `src/canvas/EditPointsTool.tsx`, `src/canvas/DimensionLabel.tsx`

**Interfaces:**
- Consumes: `drawOrder`, `roomAt`, `roomInner`, `boxSelects`, `isRoom`, `pointInPolygon` (Task 1); `locksFor`, `labelOf`, `shapeCaption` (Task 2); the boolean results of `updateShapes` and `setFootprint` (Task 3).
- Produces: nothing later tasks call.

No unit tests exist for canvas components in this project. Each step ends with a browser check against the dev server (`.claude/launch.json`, port 5173).

- [ ] **Step 1: Draw rooms.** In `ShapeNode`, a room is still one `Line` with the same `id` and `name="shape"`, so selection, dragging and the transform frame keep working. It gets a `sceneFunc` that fills the walls (outer outline with the inner outline wound the opposite way as a hole), fills the inside with the shape's color at 0.18 opacity, and strokes both outlines; and a `hitFunc` that covers only the walls when the room is not selected and the whole outline when it is. Blocks are drawn exactly as before.
- [ ] **Step 2: Order.** `Canvas` maps over `drawOrder(shapes)`.
- [ ] **Step 3: Floor presses.** A press on the floor of an unselected room now reaches the stage. In `SelectTool`, a stage press that ends as a click selects `roomAt(shapes, point)` when there is one, adding to the selection with Shift, and clears the selection otherwise. The selection box uses `boxSelects`. In `EditPointsTool`, a stage press selects `roomAt` likewise. In `Canvas`, the context menu also opens when the target is a room and the pointer is inside its `roomInner`.
- [ ] **Step 4: Locks.** In `SelectTool`, `resizeEnabled` is also false when `locksFor` the single selected shape has `outline`, `width` or `depth`. After `updateShapes` in `onTransformEnd`, every transformed node is set back from the store's shape (scale 1, rotation, position), so a refused resize leaves nothing stale. In `EditPointsTool`, a shape with any of those three locks shows no point handles, and a press on it shows the lock message from `shapeProblem`'s table using the label's name; a refused `setFootprint` shows the store's message in place of `A point cannot go there` when the store set one.
- [ ] **Step 5: Caption.** `DimensionLabel` takes an optional `caption` and `SelectTool` passes `shapeCaption(single, labels)`.
- [ ] **Step 6: Browser check.** Using store calls from the console to set up, since the pop-out does not exist yet: a room draws as walls with a lighter inside; a block placed inside it is clickable whether or not the room is selected; dragging a wall moves the room; dragging on the floor of an unselected room draws a selection box that picks the block and not the room; clicking the floor selects the room; dragging the floor of the selected room moves it; right-click on the floor opens the shape menu; a `wide` wearer has no resize handles; dragging a room's handle below its wall limit snaps back with the message.
- [ ] **Step 7: Run** `npm test && npm run lint && npm run build`. Expected: all pass.
- [ ] **Step 8: Commit** `feat: draw rooms, floor selection rules, label locks on canvas`.

---

### Task 6: Panel and Labels pop-out

**Files:**
- Create: `src/ui/LabelMenu.tsx`, `src/ui/LabelSection.tsx`
- Modify: `src/ui/Inspector.tsx`, `src/App.tsx`, `src/hooks/shortcuts.ts`, `src/styles.css`
- Test: `src/hooks/shortcuts.test.ts` (append)

**Interfaces:**
- Consumes: Task 3 actions; `commonLabel`, `allRooms`, `locksFor`, `labelOf`, `isShapeLabel`, `labelFromShape` (Task 2); `fieldCommit`, `parseNumber` from `./numberField`.
- Produces: `<LabelMenu />` mounted in `App` beside `<ShapeMenu />`; `<LabelSection shapes={Shape[]} />` used by `Inspector`.

- [ ] **Step 1: Write the failing shortcut tests.**

| Test name | Assertion |
|---|---|
| L opens the Labels pop-out when something is selected | after selecting a shape, key `l` sets `labelMenuOpen` true |
| L does nothing with no selection | `labelMenuOpen` stays false |
| Escape closes the pop-out and keeps the selection | with the menu open, `Escape` sets it false, `selection` unchanged, `cancelToken` unchanged |

- [ ] **Step 2: Run** `npx vitest run src/hooks/shortcuts.test.ts`. Expected: FAIL on the three new tests.
- [ ] **Step 3: Implement the shortcuts**, then run the file again. Expected: PASS.
- [ ] **Step 4: `LabelSection`.** A chip for Room when `allRooms`, a chip for the label when `commonLabel`, each with a remove button calling `setRoom(ids, false)` or `assignLabel(ids, null)`, and a **Labels** button calling `openLabelMenu`.
- [ ] **Step 5: `Inspector`.** Show `LabelSection` for one shape and for several. For one shape: a field whose value is locked renders read-only with `from ${label.name}` beside it; a room gets a **Wall** number field, minimum 1, committing `{ room: { wallThickness } }`. `NumberField.onCommit` now returns the store's boolean and the field goes back to the old text on false.
- [ ] **Step 6: `LabelMenu`.** A fixed panel to the left of the inspector over the existing `menu-backdrop`. Rows in order: Room; each label with its mark, Edit, Delete, and on shape labels with one shape selected, Redefine from this shape; New label from this shape (one shape selected); New measurement label. Edit opens the row in place with a name field and width, depth and height fields that apply on Enter or blur and revert on Escape; blank clears a measurement on a measurement label. New-label forms have a name field, and Enter creates. All actions go through the store, which shows any refusal.
- [ ] **Step 7: Browser check.** Make `tall wall` as a measurement label on one wall, assign it to three more with a multi-selection, edit it to 500 and see all four change, undo and redo. Make `pillar` from a hexagon, give it to a square and see it become the hexagon, then redefine it from an octagon. Turn Room on for a rectangle, type a wall thickness, try one that is too thick. Give a room `tall wall`. Delete a label. Check locked fields, chips, L and Escape, and that a refused typed value leaves the field showing the real value. Reload the page and confirm everything is still there.
- [ ] **Step 8: Run** `npm test && npm run lint && npm run build`. Expected: all pass.
- [ ] **Step 9: Commit** `feat: Labels pop-out, label chips, wall thickness and locked fields`.

---

### Task 7: README and final check

**Files:**
- Modify: `greybox-canvas/README.md`

- [ ] **Step 1: Update the README**: the L key and the room mouse rules in Controls; a Labels and rooms section; the version 2 file format with the `labels`, `label` and `room` fields and how a reader builds a room from `footprint`, `height`, `elevation` and `room.wallThickness`; Known gaps (no floor or ceiling editing, no cut-outs, labels live in one layout).
- [ ] **Step 2: Export check in the browser.** Export a layout with a room and both kinds of label, capture the blob text, import it into a new layout and confirm it matches.
- [ ] **Step 3: Run** `npm test && npm run lint && npm run build`. Expected: all pass.
- [ ] **Step 4: Commit** `docs: README for labels and rooms`.
