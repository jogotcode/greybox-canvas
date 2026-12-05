# 3D View, Place Preset Shapes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** With the Shape tool active, a click in the 3D view places the chosen preset on the grid being worked on and a drag draws it to size, with Space and drag turning the camera.

**Architecture:** The pointer's ray is met with the plane of the active grid (`hitLevelPlane`, already built) and the two points go to one placing function that the 2D Shape tool is moved onto as well, so the two views cannot differ. The 3D pointer handling in `editing.ts` gains a third kind of held press, a draw, which sends nothing to the store until the release and then calls the existing `addShape`. What is being drawn is shown as a flat tool mark that `LevelView` draws like the lift arrow. Whether Space is held moves from the 2D canvas's own state into the store, so both views and the pop-out window read one value.

**Tech Stack:** Vite, React 19, TypeScript (erasableSyntaxOnly), zustand, three.js, vitest (node), oxlint. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-05-3d-place-shapes-design.md`

**Branch:** `3d-place`, cut from `3d-edit` (which is not merged to `main`).

All paths below are inside `greybox-canvas/`. Run commands from there, with `export PATH="/c/Program Files/nodejs:$PATH"` in Git Bash.

## Global Constraints

- A shape is placed only through the store's existing `addShape`. The 3D view adds no second way to add a shape.
- The click-or-drag decision, the snapping and the sizes come from one function both views call. Do not write that logic twice.
- A press and release within 4 pixels (`isClick` in `rays.ts`) is always a click.
- Nothing is in the layout before the release: no gesture is opened for a draw, and the whole placement is one undo step.
- A draw whose release is lost, or during which another mouse button goes down, places nothing.
- The outlines are tool marks drawn by `LevelView`. They are never picked and are never extruded.
- The existing tests keep passing unchanged, except the one in `src/hooks/shortcuts.test.ts` that expects R to do nothing in the pop-out window, which drops `'r'` from its list.
- Commit messages end with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Nothing is pushed.

## Review Focus

- A press meant to place turns the camera, or a Space, right or middle drag places something. Pinned in Task 2 (the press decision) and Task 3.
- A shape placed in 3D differs from the same click or drag in 2D. Pinned in Task 1: both call `placementBetween`.
- A click with a pixel of hand movement, far from the floor, becomes a drawn shape. Pinned in Task 3.
- A draw whose release is lost, or that is interrupted by another button, blur or the view going away, still places a shape or leaves the camera off. Pinned in Task 3.
- A press where the ray does not meet the plane (above the horizon) places a shape somewhere, or orbits. Pinned in Task 3.

Not covered by unit tests, so check each in review: the look of the two outlines and that they cannot be taken for a shape; the size readout and that it stays readable at the right edge; the shape button and its list in the header, docked; Space not ticking the Ceilings box; the pointer's look; that the 2D canvas shows the shape on release; Space and R in the pop-out window.

---

### Task 1: One placing function for both views

**Files:**
- Modify: `src/model/placement.ts`
- Modify: `src/model/placement.test.ts`
- Modify: `src/canvas/ShapeTool.tsx`

**Interfaces:**
- Consumes: `isClickDrag`, `placementFromClick`, `placementFromDrag` (same file), `maybeSnapPoint` from `src/model/snap.ts`.
- Produces:
  - `placementBetween(rawStart: Vec2, rawEnd: Vec2, preset: Preset, gridSize: number, free: { start: boolean; end: boolean }): { placement: Placement; drawn: boolean }` — what a press at `rawStart` released at `rawEnd` places. `drawn` is false when the two are within one cell and the default-size shape is placed.
  - `placementOutline(placement: Placement): Vec2[]` — the placement's outline as points of the layout (footprint plus position).

- [ ] **Step 1: Write the failing tests** in `src/model/placement.test.ts`

```ts
const rectangle = presetById('rectangle')

test('placementBetween: ends within one cell place the default size on the cell under the start', () => {
  const result = placementBetween([130, 170], [140, 185], rectangle, 100, { start: false, end: false })
  expect(result.drawn).toBe(false)
  expect(result.placement).toEqual(placementFromClick([130, 170], rectangle, 100))
  expect(result.placement.position).toEqual([150, 150])
})

test('placementBetween: a drag fits the preset between the snapped ends', () => {
  const result = placementBetween([130, 170], [420, 330], rectangle, 100, { start: false, end: false })
  expect(result.drawn).toBe(true)
  expect(result.placement.position).toEqual([250, 250])
  expect(result.placement.footprint).toEqual(rectangle.generate(300, 100))
})

test('placementBetween: a free end is kept to a tenth and the smallest side is 1', () => {
  const result = placementBetween([130, 170], [420.26, 330], rectangle, 100, { start: false, end: true })
  expect(result.placement).toEqual(placementFromDrag([100, 200], [420.3, 330], rectangle, 1))
})

test('placementBetween: a free start is not snapped', () => {
  const result = placementBetween([130.04, 170], [420, 330], rectangle, 100, { start: true, end: false })
  expect(result.placement).toEqual(placementFromDrag([130, 170], [400, 300], rectangle, 100))
})

test('placementOutline is the footprint moved to the position', () => {
  expect(placementOutline({ position: [250, 150], footprint: rectangle.generate(100, 100) })).toEqual([
    [200, 100],
    [300, 100],
    [300, 200],
    [200, 200],
  ])
})
```

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/model/placement.test.ts`
Expected: FAIL, `placementBetween` is not exported.

- [ ] **Step 3: Implement both functions in `src/model/placement.ts`**

`placementBetween` is the body of `placement()` in `ShapeTool.tsx` today: `isClickDrag(rawStart, rawEnd, gridSize)` gives `placementFromClick(rawStart, ...)`; otherwise `placementFromDrag(maybeSnapPoint(rawStart, gridSize, !free.start), maybeSnapPoint(rawEnd, gridSize, !free.end), preset, free.end ? 1 : gridSize)`.

- [ ] **Step 4: Run to see them pass**

Run: `npx vitest run src/model/placement.test.ts`
Expected: PASS.

- [ ] **Step 5: Move `src/canvas/ShapeTool.tsx` onto `placementBetween`**

Its `placement()` becomes one call with `{ start: altAtPress, end: alt }`; the preview is shown only when `drawn` is true, as now. No behavior changes.

- [ ] **Step 6: Run the suite, lint and types**

Run: `npm test && npm run lint && npx tsc -b`
Expected: all pass, no output from lint or tsc.

- [ ] **Step 7: Commit**

```bash
git add src/model/placement.ts src/model/placement.test.ts src/canvas/ShapeTool.tsx
git commit -m "refactor: one placing arithmetic for 2D and 3D"
```

---

### Task 2: Space in the store, the press decision, R in the pop-out

**Files:**
- Modify: `src/state/layoutStore.ts`, `src/state/layoutStore.test.ts`
- Modify: `src/hooks/shortcuts.ts`, `src/hooks/shortcuts.test.ts`
- Modify: `src/view3d/rays.ts`, `src/view3d/rays.test.ts`
- Modify: `src/view3d/editing.ts` (pass the new input only)
- Modify: `src/canvas/Canvas.tsx`

**Interfaces:**
- Produces:
  - Store: `spaceHeld: boolean` (starts false), `setSpaceHeld(held: boolean): void` (sets nothing when the value is unchanged).
  - `handleSpaceKey(e: { type: string; code: string; target: unknown; preventDefault(): void }): void` in `shortcuts.ts`. On a `keydown` of `Space` outside a text box, dropdown or other `INPUT`: `preventDefault()` and `setSpaceHeld(true)`. On a `keyup` of `Space`: `setSpaceHeld(false)`. Anything else: nothing. This is `Canvas.tsx`'s rule today, moved.
  - `PressAction` becomes `'lift' | 'move' | 'place' | 'camera'`, and `pressAction` takes one more input, `space: boolean`.

- [ ] **Step 1: Write the failing tests**

`src/view3d/rays.test.ts` (the `press` helper gains `space: false` in its defaults):

```ts
test('with Space held every press belongs to the camera', () => {
  expect(press({ space: true, onArrow: true, selection: ['a'] })).toBe('camera')
  expect(press({ space: true, shapeId: 'a', selection: ['a'] })).toBe('camera')
  expect(press({ space: true, tool: 'shape' })).toBe('camera')
})

test('with the Shape tool a press places, whatever is under the pointer', () => {
  expect(press({ tool: 'shape' })).toBe('place')
  expect(press({ tool: 'shape', shapeId: 'a', selection: ['a'] })).toBe('place')
})

test('the Pen and Edit Points still leave every press to the camera', () => {
  expect(press({ tool: 'pen', shapeId: 'a', selection: ['a'] })).toBe('camera')
  expect(press({ tool: 'editPoints' })).toBe('camera')
})
```

`src/hooks/shortcuts.test.ts`:

```ts
const space = (type: string, target: unknown = null, code = 'Space') => {
  let stopped = 0
  handleSpaceKey({ type, code, target, preventDefault: () => (stopped += 1) })
  return stopped
}

test('Space is held from its keydown to its keyup', () => {
  expect(space('keydown')).toBe(1)
  expect(s().spaceHeld).toBe(true)
  space('keyup')
  expect(s().spaceHeld).toBe(false)
})

test('Space typed into a text box is not held and is left alone', () => {
  expect(space('keydown', { tagName: 'INPUT' })).toBe(0)
  expect(s().spaceHeld).toBe(false)
})

test('other keys do not touch Space', () => {
  space('keydown', null, 'KeyA')
  expect(s().spaceHeld).toBe(false)
})

test('R picks the Shape tool in the pop-out window', () => {
  s().setView3d('popped')
  popOut('r')
  expect(s().tool).toBe('shape')
  s().setView3d('closed')
})
```

In the existing test "the pop-out window ignores keys that belong to the main window", the list becomes `['l', 'g', '3', 'p', 'a']`. Add `s().setSpaceHeld(false)` to that file's `beforeEach`.

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/view3d/rays.test.ts src/hooks/shortcuts.test.ts`
Expected: FAIL: `'place'` is not returned, `handleSpaceKey` is not exported, `spaceHeld` is undefined, R leaves the tool at `select`.

- [ ] **Step 3: Implement**

- Store: the field and the action.
- `rays.ts`: `pressAction` returns `'camera'` first when `space`; then `'place'` when the tool is `'shape'`; the Select rules are unchanged.
- `shortcuts.ts`: `handleSpaceKey`; take `'r'` out of `NOT_IN_POP_OUT` and correct the comment above `handlePopOutShortcut`.
- `editing.ts`: pass `space: state.spaceHeld` to `pressAction`. A press with action `'place'` is not handled yet: return for it where the code returns for `'camera'`, so it cannot fall into the lift branch (Task 3 replaces this).
- `Canvas.tsx`: drop its `spaceHeld` state and read the store's; its window `keydown` and `keyup` listeners call `handleSpaceKey`, and `blur` calls `setSpaceHeld(false)`.

- [ ] **Step 4: Run the suite, lint and types**

Run: `npm test && npm run lint && npx tsc -b`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/state src/hooks src/view3d src/canvas/Canvas.tsx
git commit -m "feat: Space in the store, the place press, R in the pop-out window"
```

---

### Task 3: Drawing a shape in the 3D pointer handling

**Files:**
- Modify: `src/view3d/LevelView.ts` (the `ToolMark` type and an empty `setOutline` only; Task 4 draws it)
- Modify: `src/view3d/editing.ts`
- Modify: `src/view3d/editing.test.ts`

**Interfaces:**
- Consumes: `placementBetween`, `placementOutline` (Task 1); `pressAction` with `'place'`, the store's `spaceHeld` (Task 2); `hitLevelPlane`, `isClick` (`rays.ts`); `activeGrid` (`model/grids.ts`); `presetById`; `dimensionText` (`model/format.ts`); `makeShape`, `addShape`.
- Produces:
  - In `LevelView.ts`: `export interface ToolMark { points: Vec2[]; height: number; drawing: boolean }` and `setOutline(mark: ToolMark | null): void`. `points` are points of the layout, `height` is the plane they lie on, `drawing` is false for the hint of what a click would place and true for a shape being drawn.
  - `EditingView` gains `'setOutline'`.

**Behavior to build in `attachEditing`:**

- Hover, no button down. With the Shape tool and Space not held: `setHover(null)`, and `setOutline` with the default-size placement at the point where the ray meets the active grid's plane (`placementBetween(p, p, ...)`, `drawing: false`), or `null` where it does not meet it. With any other tool, or Space held: `setOutline(null)`; the Select tool's hover is as before. `pointerleave` also clears the outline.
- A left press whose action is `'place'`: the start is `hitLevelPlane(ray, activeGrid(doc).height)`, which may be null. Either way the pointer is captured and the camera switched off, so the camera never turns. The press remembers the plane height, the start, the last good point (the start), whether Alt was down at the press, and the preset.
- Moves while held: other pointers are ignored. If the left button is no longer down, or any other button is down (`(e.buttons & ~1) !== 0`), the draw is abandoned. Inside the click range nothing changes. Past it, with a start: the last good point follows the ray where it meets the plane and stays where it was where it does not; `setOutline` shows `placementBetween(start, last, ...)` with `drawing: true`; the readout is `dimensionText` of that footprint at `screenPoint(last[0], last[1], planeHeight)`. No gesture is opened and nothing is sent to the store.
- Release of the left button by the same pointer: with a start, `addShape(makeShape({ ...placement, name: preset.label }))`, where the placement is `placementBetween(start, start, ...)` if the press never left the click range and `placementBetween(start, last, ...)` otherwise. Then the outline and readout go and the camera comes back.
- Abandoned (lost capture, cancel, blur, the button seen up, another button, unmount): nothing is placed; the outline and readout go and the camera comes back.
- A click with Space held picks nothing and places nothing, with any tool.

- [ ] **Step 1: Write the failing tests** in `src/view3d/editing.test.ts`

The fake view gains `setOutline(mark) { log.marks.push(mark) }` with `marks: (ToolMark | null)[]` in its log. `setup` gains an optional third argument for the camera, `{ at, lookAt }`, defaulting to what it uses today; it takes off the previous attachment before making a new one, so a test may call it twice; and `beforeEach` adds `store().setSpaceHeld(false)`. A helper, where `rig` is what `setup` returns:

```ts
/** Switches to the Shape tool with nothing selected; returns where a point of the ground is on the canvas. */
const placing = (rig: ReturnType<typeof setup>) => {
  store().setTool('shape')
  store().select([])
  return (x: number, y: number, height = 0) => rig.screen(x, height, y)
}
const added = () => store().doc.shapes.slice(1)
const square100 = presetById('rectangle').generate(100, 100)
```

`setup([50, 50])` leaves one block at [50, 50]; every test below places away from it or through it.

```ts
test('with the Shape tool a click places the preset at the default size on the cell under the pointer', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const steps = store().past.length
  const [x, y] = at(230, 170)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x, clientY: y })
  expect(added()).toHaveLength(1)
  const [placed] = added()
  expect(placed.position).toEqual([250, 150])
  expect(placed.footprint).toEqual(square100)
  expect(placed.height).toBe(300)
  expect(placed.name).toBe('Rectangle')
  expect(store().selection).toEqual([placed.id])
  expect(store().past.length).toBe(steps + 1)
  expect(store().tool).toBe('shape')
  expect(rig.log.camera).toEqual([false, true])
})

test('a click with a few pixels of hand movement, far from the floor, still places the default size', () => {
  // From this far away three pixels cover more than one 10 cm cell.
  const rig = setup([50, 50], {}, { at: [50, 9000, 8050], lookAt: [50, 50, 50] })
  const at = placing(rig)
  store().setGridSize(10)
  const [x, y] = at(233, 174)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x + 3, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x + 3, clientY: y })
  expect(added()[0].footprint).toEqual(square100)
  expect(added()[0].position).toEqual([280, 220])
})

test('a drag draws the preset between the snapped ends, in one undo step', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const steps = store().past.length
  const [x0, y0] = at(210, 90)
  const [x1, y1] = at(490, 310)
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x1, clientY: y1 })
  const [placed] = added()
  expect(placed.position).toEqual([350, 200])
  expect(placed.footprint).toEqual(presetById('rectangle').generate(300, 200))
  expect(store().past.length).toBe(steps + 1)
})

test('nothing is in the layout until the release, and the mark shows what is being drawn', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const steps = store().past.length
  const [x0, y0] = at(210, 90)
  const [x1, y1] = at(490, 310)
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1 })
  expect(added()).toHaveLength(0)
  expect(store().past.length).toBe(steps)
  expect(store().gestureActive).toBe(false)
  expect(rig.log.marks.at(-1)).toEqual({
    points: [[200, 100], [500, 100], [500, 300], [200, 300]],
    height: 0,
    drawing: true,
  })
  expect(rig.readouts.at(-1)?.text).toBe('300 x 200')
  rig.el.fire('pointerup', { clientX: x1, clientY: y1 })
  expect(rig.log.marks.at(-1)).toBeNull()
  expect(rig.readouts.at(-1)).toBeNull()
})

test('Alt draws freely', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x0, y0] = at(210, 90)
  const [x1, y1] = at(487, 312)
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1, altKey: true })
  rig.el.fire('pointerup', { clientX: x1, clientY: y1, altKey: true })
  const [placed] = added()
  // The start was snapped to [200, 100]; the free end is where the pointer was, to a tenth.
  expect(placed.position[0]).toBeCloseTo(343.5, 0)
  expect(placed.position[1]).toBeCloseTo(206, 0)
})

test('a drag that covers less than a cell places the default size', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x0, y0] = at(210, 110)
  const [x1, y1] = at(270, 160)
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x1, clientY: y1 })
  expect(added()[0].position).toEqual([250, 150])
  expect(added()[0].footprint).toEqual(square100)
})

test('before a press, a mark shows what a click would place', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x, y] = at(230, 170)
  rig.el.fire('pointermove', { clientX: x, clientY: y, buttons: 0 })
  expect(rig.log.marks.at(-1)).toEqual({
    points: [[200, 100], [300, 100], [300, 200], [200, 200]],
    height: 0,
    drawing: false,
  })
})

test('the mark goes when the tool is not the Shape tool, and when Space is held', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x, y] = at(230, 170)
  store().setSpaceHeld(true)
  rig.el.fire('pointermove', { clientX: x, clientY: y, buttons: 0 })
  expect(rig.log.marks.at(-1)).toBeNull()
  store().setSpaceHeld(false)
  store().setTool('pen')
  rig.el.fire('pointermove', { clientX: x, clientY: y, buttons: 0 })
  expect(rig.log.marks.at(-1)).toBeNull()
})

test('the shape lands on the grid being worked on, even over another shape', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const gridId = store().addGrid({ name: 'Level 1', height: 300 })!
  store().setActiveGrid(gridId)
  const [x, y] = at(30, 40, 300) // straight above the block, on the plane 300 up
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x, clientY: y })
  const placed = store().doc.shapes.at(-1)!
  expect(placed.position).toEqual([50, 50])
  expect(placed.elevation).toBe(300)
  expect(placed.grid).toBe(gridId)
})

test('with Space held a drag belongs to the camera and nothing is placed, even by a click', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  store().setSpaceHeld(true)
  const [x, y] = at(230, 170)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x + 80, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x + 80, clientY: y })
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x, clientY: y })
  expect(added()).toHaveLength(0)
  expect(rig.log.camera).toEqual([])
})

test('with Select, Space and drag over a selected shape turns the camera and not the shape', () => {
  const { id, el, x, y, log } = setup([50, 50])
  store().setSpaceHeld(true)
  el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  el.fire('pointermove', { clientX: x + 80, clientY: y, buttons: 1 })
  el.fire('pointerup', { clientX: x + 80, clientY: y })
  expect(shapeOf(id).position).toEqual([50, 50])
  expect(log.camera).toEqual([])
  expect(store().selection).toEqual([id])
})

test('a press where the pointer is above the horizon places nothing and does not turn the camera', () => {
  const rig = setup([50, 50], {}, { at: [50, 100, 800], lookAt: [50, 100, 50] })
  placing(rig)
  rig.el.fire('pointerdown', { clientX: 500, clientY: 100, buttons: 1 })
  rig.el.fire('pointermove', { clientX: 560, clientY: 120, buttons: 1 })
  rig.el.fire('pointerup', { clientX: 560, clientY: 120 })
  expect(added()).toHaveLength(0)
  expect(rig.log.camera).toEqual([false, true])
})

test('a draw that wanders above the horizon keeps its last size', () => {
  const rig = setup([50, 50], {}, { at: [250, 400, 1200], lookAt: [250, 0, 200] })
  const at = placing(rig)
  const [x0, y0] = at(210, 290)
  const [x1, y1] = at(490, 110)
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: 2, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x1, clientY: 2 })
  expect(added()[0].footprint).toEqual(presetById('rectangle').generate(300, 200))
})

test('a draw whose button is seen to be up places nothing', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x0, y0] = at(210, 90)
  const [x1, y1] = at(490, 310)
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 0 })
  rig.el.fire('pointerup', { clientX: x1, clientY: y1 })
  expect(added()).toHaveLength(0)
  expect(rig.log.marks.at(-1)).toBeNull()
  expect(rig.log.camera).toEqual([false, true])
})

test('pressing another button during a draw abandons it', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x0, y0] = at(210, 90)
  const [x1, y1] = at(490, 310)
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 3 })
  rig.el.fire('pointerup', { clientX: x1, clientY: y1 })
  expect(added()).toHaveLength(0)
  expect(rig.log.camera).toEqual([false, true])
})

test('the window losing focus, or the view going away, mid-draw places nothing', () => {
  for (const interrupt of ['blur', 'unmount']) {
    const rig = setup([50, 50])
    const at = placing(rig)
    const [x0, y0] = at(210, 90)
    const [x1, y1] = at(490, 310)
    rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
    rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1 })
    if (interrupt === 'blur') rig.el.window.fire('blur')
    else {
      detach?.()
      detach = null
    }
    expect(added()).toHaveLength(0)
    expect(rig.log.camera).toEqual([false, true])
    expect(rig.el.captured.size).toBe(0)
  }
})

test('with the Pen a click in 3D places nothing', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  store().setTool('pen')
  const [x, y] = at(230, 170)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x, clientY: y })
  expect(added()).toHaveLength(0)
})
```

If the values in "Alt draws freely" or the two tests with their own camera do not match because of where the fake camera stands, adjust the camera or the points in the test, not the rule being tested, and record it as a ruling.

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/view3d/editing.test.ts`
Expected: the 14 earlier tests pass; every new test that expects a placed shape or a mark fails (nothing is placed, `marks` is empty).

- [ ] **Step 3: Add `ToolMark` and an empty `setOutline` to `LevelView.ts`, then build the behavior in `editing.ts`**

A draw is a third kind in the `drag` union (`kind: 'place'`). `release()` must not call `endGesture` for it; give `release` a flag for "place it" that only the left-button release sets.

- [ ] **Step 4: Run to see them pass**

Run: `npx vitest run src/view3d/editing.test.ts`
Expected: PASS, all of them.

- [ ] **Step 5: Run the suite, lint and types**

Run: `npm test && npm run lint && npx tsc -b`
Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add src/view3d
git commit -m "feat: place and draw preset shapes from the 3D view's pointer"
```

---

### Task 4: The mark, the shape button, Space in the pop-out, the readout at the edge

**Files:**
- Modify: `src/view3d/LevelView.ts`
- Modify: `src/view3d/View3D.tsx`
- Create: `src/view3d/readout.ts`, `src/view3d/readout.test.ts`
- Modify: `src/ui/ShapeMenu.tsx` (export `PresetIcon`)
- Modify: `src/ui/View3DWindow.tsx`
- Modify: `src/styles.css`

**Interfaces:**
- Consumes: `ToolMark`, `setOutline` (Task 3); `handleSpaceKey`, `spaceHeld`, `setSpaceHeld` (Task 2); `PRESETS`, `presetById`; `useOnCancel`.
- Produces: `readoutFlips(x: number, hostWidth: number): boolean` in `readout.ts`: true when a readout at `x` pixels from the left would not fit in the 190 pixels to its right.

- [ ] **Step 1: Write the failing test** `src/view3d/readout.test.ts`

```ts
test('a readout near the right edge goes to the left of its point', () => {
  expect(readoutFlips(100, 400)).toBe(false)
  expect(readoutFlips(210, 400)).toBe(false)
  expect(readoutFlips(211, 400)).toBe(true)
  expect(readoutFlips(390, 400)).toBe(true)
})
```

- [ ] **Step 2: Run to see it fail, implement `readoutFlips`, run to see it pass**

Run: `npx vitest run src/view3d/readout.test.ts`
Expected: FAIL (no such file), then PASS.

- [ ] **Step 3: Draw the mark in `LevelView.setOutline`**

One closed line through the mark's points at its height, added to the scene once and given new points each call; hidden for `null`. Drawn over everything (`depthTest: false`, a `renderOrder` below the arrow's), so shapes in front do not hide where the shape will land. The hint is pale and faint; a shape being drawn is the accent color. It is a flat line only, never a solid. It is not among the meshes `hitAt` looks at. `dispose` frees it. Ask for a redraw.

- [ ] **Step 4: `View3D.tsx`**

- The readout gets the class `flip` when `readoutFlips(readout.at[0], host width)`; in CSS, `.view3d-readout.flip { transform: translate(calc(-100% - 14px), -50%); }`.
- A shape button in the header, after Frame all: its text is the chosen preset's label and `▾`, `aria-pressed` when the tool is `'shape'`, title "Place shapes in 3D (R)". It opens a list of `PRESETS` (icon and label, the chosen one marked) kept in this component's own state, with a backdrop that closes it; both are rendered inside the view so they appear in whichever window the view is in. Picking one calls `setActivePreset`, `setTool('shape')`, closes the list. `useOnCancel` closes it. The button gives up the keyboard after a click (`blur()`), as the other header controls do.
- When the tool stops being `'shape'`, or Space goes down, clear the mark: `viewRef.current?.setOutline(null)`.
- The host element gets a class for the pointer's look: a crosshair with the Shape tool, `grab` while Space is held.
- Help text with the Shape tool: `Click to place · drag to draw · Alt for any size · Space+drag to orbit · right-drag to pan`.

- [ ] **Step 5: `View3DWindow.tsx`**

The pop-out window's `keydown` and `keyup` also go to `handleSpaceKey`. Its `blur` sets `setSpaceHeld(false)` and its own `pointerDown` to false. The clean-up removes the listeners and sets `setSpaceHeld(false)`.

- [ ] **Step 6: Run the suite, lint, types and build**

Run: `npm test && npm run lint && npm run build`
Expected: all pass; in the build output three.js is still only in the `View3D-*.js` chunk (the `index-*.js` chunk stays near 633 kB).

- [ ] **Step 7: Check in the browser** (dev server `greybox-canvas`, docked view; snapshot the layout first and put it back after)

Record each in the ledger as seen or not seen:

1. Press R. Moving over the 3D view shows a faint square on the ground under the pointer that jumps cell to cell; it shows through a shape standing in front; it cannot be taken for a shape.
2. A click places a 100 by 100, 300 tall block there; the 2D canvas shows it; the properties panel shows it selected; Ctrl+Z removes it.
3. A drag shows the accent outline and a size readout; on release the block has that size. With the far corner near the right edge of the view the readout sits to the left and is not cut off. The lift readout (V, drag the arrow near the right edge) is not cut off either.
4. Space and left-drag turns the camera and places nothing; the pointer shows a grab hand. Right-drag pans and the wheel zooms and neither places.
5. Tick Ceilings with the mouse, then hold Space over the view and drag: the box stays ticked.
6. The header's shape button opens the list; picking Circle switches the tool to Shape with Circle, and a click places a circle. Escape closes the list.
7. Escape goes back to Select; the mark is gone; the placed shape can be picked up and lifted.
8. With a grid at 300 active, the mark and the placed shape are on that plane.
9. The pop-out path against the stand-in window (the pane blocks real ones): R picks the Shape tool; a click places; Space and drag turns the camera; the shape button's list opens inside that window.

- [ ] **Step 8: Commit**

```bash
git add src
git commit -m "feat: draw preset shapes in the 3D view, with a shape button and Space to orbit"
```

---

### Task 5: README and the final check

**Files:**
- Modify: `README.md`

- [ ] **Step 1: README**

Under the 3D view: a section "Placing shapes in 3D" covering R and the header's shape button, click and drag, Alt, where the shape lands (the grid being worked on, through whatever is in front), Space and drag for the camera, and that the pop-out window takes R and Space. Update "Known gaps": the 3D view still has no resize or rotate handles, Pen or Edit Points; a shape cannot be placed on top of another by clicking it (use Build on top first).

- [ ] **Step 2: The whole check**

Run: `npm test && npm run lint && npm run build`
Expected: all pass.

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: README for placing shapes in 3D"
```
