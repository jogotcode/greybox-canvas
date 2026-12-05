# 3D View, Resize and Rotate Handles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** With the Select tool, grips on a selected shape's side faces and top face resize it, and a ring around the base turns the selection, live in both views, one undo step per drag.

**Architecture:** Three layers, as in the earlier 3D steps. Plain model functions turn "this face moved by so many cm", "the top moved by so many cm" and "the selection turned by so many degrees" into shape patches, reusing the 2D handles' `resolveResize` and `resolveRotation`. A plain view function lays out which grips exist and where, from the selection and labels. `editing.ts` gains three drag kinds (face, top, ring) that read the pointer with ray functions and send patches through `beginGesture`, transient `updateShapes`, `endGesture`. `LevelView` draws the grips and ring as tool marks, keeps them a fixed size on screen, pushes crowded grips apart, and says which handle is under the pointer.

**Tech Stack:** Vite, React 19, TypeScript (erasableSyntaxOnly), zustand, three.js, vitest (node), oxlint. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-05-3d-resize-rotate-design.md`

**Branch:** `3d-handles`, cut from `3d-place` (which is not merged to `main`).

All paths below are inside `greybox-canvas/`. Run commands from there, with `export PATH="/c/Program Files/nodejs:$PATH"` in Git Bash.

## Global Constraints

- Every change goes through `beginGesture`, `updateShapes(patches, { transient: true })` and `endGesture`. No other route changes the layout.
- Width and depth come from `resolveResize`; rotation from `resolveRotation` (`src/model/transform.ts`). New arithmetic goes in `src/model/` with unit tests. The 2D arithmetic is not written a second time.
- A press and release within 4 pixels (`isClick`) is a click and changes nothing; a gesture opens only once the pointer leaves that range, as for move and lift.
- With Space held every press is the camera's. Only the Select tool shows or uses handles.
- Grips and ring are tool marks: never picked as shapes, never extruded.
- The existing tests keep passing unchanged.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nothing is pushed.
- Before any browser check, copy `localStorage['greybox-canvas:layout']` to a file on disk (the session scratchpad), and put it back after.

## Review Focus

- A drag meant for the camera resizes or turns something. Pinned in Task 4 (press decision with `onHandle`, Space).
- A 3D resize or turn ends somewhere the 2D handles or the panel would not. Pinned in Task 1 against `resolveResize`, `resizeFromCorner` and hand-worked numbers, and checked against the real 2D handles in the browser in Task 5.
- A room squeezed past its walls, or a relative grid left behind by a height drag. Pinned in Task 4.
- A thin wall seen from above, where the grips crowd. Pinned in Task 3 (`spreadGrips`).
- A face dragged past the opposite one, or the ray running along the drag line. Pinned in Tasks 2 and 4.

Not covered by unit tests, so check each in review: the look of grips and ring and their highlight; the gap between the top grip and the lift arrow; that grips stay the same size on screen; the readouts; that the 2D canvas follows live; the pop-out window.

---

### Task 1: The model arithmetic

**Files:**
- Modify: `src/model/transform.ts`, `src/model/transform.test.ts`

**Interfaces:**
- Produces:
  - `type Face = 'middle-left' | 'middle-right' | 'top-center' | 'bottom-center'` — the 2D handle names, so `resolveResize` can be fed directly. Left and right change the width (the outline's local x); top and bottom change the depth (local y).
  - `faceResize(shape: Pick<Shape, 'position' | 'rotation' | 'footprint'>, face: Face, raw: number, gridSize: number, snapping: boolean): { footprint: Vec2[]; position: Vec2 }` — the face is pushed out by `raw` cm (negative pulls it in) along the shape's own axis; the opposite face stays exactly put. Builds the `ResizeInput` the 2D frame would give for that drag: the raw size is the old size plus `raw`, kept above 0.001 so the shape never flips; the scale is raw size over old size on that axis only; `nodePosition` is the position moved by half the raw change along the face's direction, turned by the shape's rotation. Returns `resolveResize`'s footprint and position.
  - `topResize(height: number, raw: number, gridSize: number, snapping: boolean): number` — the new height: snapping, a whole number of cells, at least one cell; free, to 0.1 cm, at least 1 cm.
  - `turnSelection(shapes: Pick<Shape, 'id' | 'position' | 'rotation' | 'footprint'>[], turn: number, snapping: boolean): { patches: Record<string, { position: Vec2; rotation: number }>; turned: number }` — one shape: rotation `resolveRotation(rotation + turn, snapping)`, position unchanged, `turned` is the new rotation. Several: the turn is first settled (snapping: to 15 degree steps by `snapValue`; free: to 0.1 degree), each shape's position is turned by that amount about the middle of the bounding box of all their world outlines and rounded to 0.001 cm, its rotation is `resolveRotation(rotation + settled, snapping)`, and `turned` is the settled turn wrapped to [0, 360).

- [ ] **Step 1: Write the failing tests** in `src/model/transform.test.ts`

```ts
const box = (w: number, d: number): Vec2[] => [
  [-w / 2, -d / 2],
  [w / 2, -d / 2],
  [w / 2, d / 2],
  [-w / 2, d / 2],
]
const wall = { position: [100, 50] as Vec2, rotation: 0, footprint: box(200, 100) }

test('faceResize: pushing the right face snaps the width and keeps the left face still', () => {
  const r = faceResize(wall, 'middle-right', 130, 100, true)
  expect(bounds(r.footprint).width).toBe(300)
  expect(bounds(r.footprint).height).toBe(100)
  expect(r.position).toEqual([150, 50]) // left face still at x = 0
})

test('faceResize: pulling the left face in keeps the right face still', () => {
  const r = faceResize(wall, 'middle-left', -90, 100, true)
  expect(bounds(r.footprint).width).toBe(100)
  expect(r.position).toEqual([150, 50]) // right face still at x = 200
})

test('faceResize: the bottom face changes the depth', () => {
  const r = faceResize(wall, 'bottom-center', 100, 100, true)
  expect(bounds(r.footprint).height).toBe(200)
  expect(r.position).toEqual([100, 100]) // the top face still at y = 0
})

test('faceResize: a face dragged past the opposite one stops at one cell', () => {
  const r = faceResize(wall, 'middle-right', -500, 100, true)
  expect(bounds(r.footprint).width).toBe(100)
  expect(r.position).toEqual([50, 50])
})

test('faceResize: free sizing keeps a tenth and at least 1 cm', () => {
  expect(bounds(faceResize(wall, 'middle-right', 12.34, 100, false).footprint).width).toBe(212.3)
  expect(bounds(faceResize(wall, 'middle-right', -250, 100, false).footprint).width).toBe(1)
})

test('faceResize: a turned shape is resized along its own axis', () => {
  const turned = { ...wall, rotation: 90 }
  const r = faceResize(turned, 'middle-right', 100, 100, true)
  expect(bounds(r.footprint).width).toBe(300)
  // Its own +x points along the world's +y; the face opposite stays at y = 50 - 100 = -50.
  expect(r.position).toEqual([100, 100])
})

test('faceResize gives what typing the same width gives for a face that grows away from the top-left', () => {
  const r = faceResize(wall, 'middle-right', 100, 100, true)
  expect(r).toEqual(resizeFromCorner(wall, 300, 100))
})

test('topResize snaps to whole cells, at least one', () => {
  expect(topResize(300, 40, 100, true)).toBe(300)
  expect(topResize(300, 60, 100, true)).toBe(400)
  expect(topResize(300, -900, 100, true)).toBe(100)
  expect(topResize(250, 0, 100, true)).toBe(300)
})

test('topResize free keeps a tenth and at least 1 cm', () => {
  expect(topResize(300, 12.34, 100, false)).toBe(312.3)
  expect(topResize(300, -400, 100, false)).toBe(1)
})

test('turnSelection: one shape turns in place to 15 degree steps', () => {
  const r = turnSelection([{ id: 'a', ...wall, rotation: 10 }], 22, true)
  expect(r.patches.a).toEqual({ position: [100, 50], rotation: 30 })
  expect(r.turned).toBe(30)
})

test('turnSelection: one shape, free, to a tenth of a degree, wrapped', () => {
  const r = turnSelection([{ id: 'a', ...wall, rotation: 350 }], 22.34, false)
  expect(r.patches.a.rotation).toBe(12.3)
})

test('turnSelection: several shapes turn about the middle of their box by a settled turn', () => {
  const a = { id: 'a', position: [0, 0] as Vec2, rotation: 0, footprint: box(100, 100) }
  const b = { id: 'b', position: [400, 0] as Vec2, rotation: 0, footprint: box(100, 100) }
  const r = turnSelection([a, b], 88, true)
  expect(r.turned).toBe(90)
  // The box runs from -50 to 450 across, so its middle is [200, 0].
  expect(r.patches.a).toEqual({ position: [200, -200], rotation: 90 })
  expect(r.patches.b).toEqual({ position: [200, 200], rotation: 90 })
})

test('turnSelection: several shapes, a negative turn is reported from 0 to 360', () => {
  const a = { id: 'a', position: [0, 0] as Vec2, rotation: 0, footprint: box(100, 100) }
  const b = { id: 'b', position: [400, 0] as Vec2, rotation: 0, footprint: box(100, 100) }
  expect(turnSelection([a, b], -30, true).turned).toBe(330)
})
```

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/model/transform.test.ts`
Expected: FAIL, the three functions are not exported.

- [ ] **Step 3: Implement the three functions and `Face` in `src/model/transform.ts`**

If a hand-worked number in a test is wrong because of how `rotatePoint` or `resizeFootprint` turns or scales, fix the number only after checking it against the 2D handle in the browser in Task 5, and record a ruling.

- [ ] **Step 4: Run to see them pass, then the suite, lint and types**

Run: `npx vitest run src/model/transform.test.ts && npm test && npm run lint && npx tsc -b`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/model/transform.ts src/model/transform.test.ts
git commit -m "feat: face, top and turn arithmetic for 3D handles"
```

---

### Task 2: Reading the pointer along a line and round a centre

**Files:**
- Modify: `src/view3d/rays.ts`, `src/view3d/rays.test.ts`

**Interfaces:**
- Produces:
  - `distanceAlong(ray: Ray, from: Vec2, height: number, direction: Vec2): number | null` — how far along a level line (through `from` at `height`, heading the unit `direction` of the layout) the point nearest to the ray is. Null when the ray runs within 3 degrees of the line's direction (the same `MIN_ANGLE` as the other readers) or the nearest point is behind the camera.
  - `angleAround(point: Vec2, centre: Vec2): number` — degrees, measured the way `rotatePoint` turns: from the layout's +x toward its +y.
  - `pressAction` gains an input `onHandle: boolean` and a result `'handle'`. With Space it is `'camera'` as now; with the Select tool a press on a handle is `'handle'`, checked before the arrow.

- [ ] **Step 1: Write the failing tests** in `src/view3d/rays.test.ts` (the `press` helper gains `onHandle: false` in its defaults)

```ts
test('distanceAlong reads a ray from above as the point on the line under it', () => {
  const ray: Ray = { origin: [250, 1000, 30], direction: [0, -1, 0] }
  expect(distanceAlong(ray, [100, 30], 50, [1, 0])).toBeCloseTo(150)
  expect(distanceAlong(ray, [100, 30], 50, [-1, 0])).toBeCloseTo(-150)
})

test('distanceAlong reads a slanted ray at its nearest point to the line', () => {
  const ray: Ray = { origin: [300, 500, 1000], direction: unit(0, -0.5, -1) }
  expect(distanceAlong(ray, [0, 0], 0, [1, 0])).toBeCloseTo(300)
})

test('distanceAlong cannot tell along a ray that runs with the line', () => {
  const ray: Ray = { origin: [0, 50, 0], direction: [1, 0, 0] }
  expect(distanceAlong(ray, [100, 0], 50, [1, 0])).toBeNull()
})

test('angleAround turns the way rotatePoint does', () => {
  expect(angleAround([10, 0], [0, 0])).toBeCloseTo(0)
  expect(angleAround([0, 10], [0, 0])).toBeCloseTo(90)
  const [x, y] = rotatePoint([10, 0], 30)
  expect(angleAround([x, y], [0, 0])).toBeCloseTo(30)
})

test('a press on a handle is the handle, before the arrow, and never with Space', () => {
  expect(press({ onHandle: true, onArrow: true, selection: ['a'] })).toBe('handle')
  expect(press({ onHandle: true, space: true })).toBe('camera')
  expect(press({ onHandle: true, tool: 'shape' })).toBe('place')
})
```

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/view3d/rays.test.ts`
Expected: FAIL, `distanceAlong` and `angleAround` are not exported, `'handle'` never returned.

- [ ] **Step 3: Implement**

`distanceAlong` is the closest-point-between-two-lines formula `heightOnAxis` already uses, with a level direction instead of up. Order in `pressAction`: Space → camera; Shape tool → place; not Select → camera; `onHandle` → handle; `onArrow` → lift; the rest as now. `editing.ts` passes `onHandle: false` for now.

- [ ] **Step 4: Run the suite, lint and types**

Run: `npm test && npm run lint && npx tsc -b`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/view3d/rays.ts src/view3d/rays.test.ts src/view3d/editing.ts
git commit -m "feat: read the pointer along a line and round a centre"
```

---

### Task 3: Which handles exist, and where

**Files:**
- Create: `src/view3d/handles.ts`, `src/view3d/handles.test.ts`

**Interfaces:**
- Consumes: `Face` (Task 1); `locksFor`, `labelOf` (`model/labels.ts`); `bounds`, `toWorld`, `rotatePoint`.
- Produces:
  - `interface FaceGrip { face: Face; at: [number, number, number]; out: Vec2 }` — the middle of that side of the shape's own box, half way up, in the 3D view's coordinates (x, height, y); `out` is the unit direction of the layout the face points.
  - `interface Handles { faces: FaceGrip[]; top: [number, number, number] | null; ring: { centre: Vec2; height: number; radius: number } }`
  - `handlesFor(shapes: Shape[], selection: string[], selecting: boolean, labels: LabelDef[]): Handles | null` — null with nothing selected or another tool. One shape: four faces less those its label fixes (width fixes left and right, depth fixes top and bottom, an outline label fixes all), and the top unless the label fixes the height. Several: no faces, no top. The ring: centre the middle of the selection's world box, height its lowest bottom, radius half the box's diagonal plus 40 cm.
  - `spreadGrips(top: Vec2 | null, grips: { at: Vec2; out: Vec2 }[], apart: number): Vec2[]` — screen positions in pixels. Each grip whose screen position is less than `apart` pixels from the top grip or from another grip is moved out along its own screen direction `out` (a unit vector in pixels), in steps of `apart / 4`, until it is clear of all, at most 40 steps. Grips that are already clear are returned unchanged.

- [ ] **Step 1: Write the failing tests** `src/view3d/handles.test.ts`

```ts
const rect = (w: number, d: number): Vec2[] => [
  [-w / 2, -d / 2],
  [w / 2, -d / 2],
  [w / 2, d / 2],
  [-w / 2, d / 2],
]
const block = (over: Partial<Shape> = {}): Shape => ({
  id: 'a', role: 'block', position: [100, 50], rotation: 0, footprint: rect(200, 100),
  height: 300, elevation: 0, color: '#8fa3bf', ...over,
})

test('no handles with nothing selected or another tool', () => {
  expect(handlesFor([block()], [], true, [])).toBeNull()
  expect(handlesFor([block()], ['a'], false, [])).toBeNull()
})

test('one shape: four face grips half way up, the top grip, and a ring at its bottom', () => {
  const h = handlesFor([block({ elevation: 100 })], ['a'], true, [])!
  expect(h.faces.map((f) => f.face).sort()).toEqual(['bottom-center', 'middle-left', 'middle-right', 'top-center'])
  const right = h.faces.find((f) => f.face === 'middle-right')!
  expect(right.at).toEqual([200, 250, 50])
  expect(right.out).toEqual([1, 0])
  expect(h.top).toEqual([100, 400, 50])
  expect(h.ring.centre).toEqual([100, 50])
  expect(h.ring.height).toBe(100)
  expect(h.ring.radius).toBeCloseTo(Math.hypot(200, 100) / 2 + 40)
})

test('a turned shape has its grips on its own sides', () => {
  const h = handlesFor([block({ rotation: 90 })], ['a'], true, [])!
  const right = h.faces.find((f) => f.face === 'middle-right')!
  expect(right.at[0]).toBeCloseTo(100)
  expect(right.at[2]).toBeCloseTo(150)
  expect(right.out[0]).toBeCloseTo(0)
  expect(right.out[1]).toBeCloseTo(1)
})

test('a label takes away the grips for what it fixes', () => {
  const tall: LabelDef = { id: 'l', name: 'Tall', height: 500 }
  const wide: LabelDef = { id: 'w', name: 'Wide', width: 400 }
  expect(handlesFor([block({ label: 'l', height: 500 })], ['a'], true, [tall])!.top).toBeNull()
  const faces = handlesFor([block({ label: 'w', footprint: rect(400, 100) })], ['a'], true, [wide])!.faces
  expect(faces.map((f) => f.face).sort()).toEqual(['bottom-center', 'top-center'])
})

test('several shapes: only the ring, round all of them', () => {
  const h = handlesFor([block(), block({ id: 'b', position: [600, 50], elevation: 50 })], ['a', 'b'], true, [])!
  expect(h.faces).toEqual([])
  expect(h.top).toBeNull()
  expect(h.ring.centre).toEqual([350, 50])
  expect(h.ring.height).toBe(0)
})

test('spreadGrips leaves grips that are clear where they are', () => {
  const grips = [{ at: [0, 100] as Vec2, out: [1, 0] as Vec2 }, { at: [0, -100] as Vec2, out: [-1, 0] as Vec2 }]
  expect(spreadGrips([0, 0], grips, 20)).toEqual([[0, 100], [0, -100]])
})

test('spreadGrips pushes the grips of a thin wall seen from above clear of the top grip', () => {
  const grips = [
    { at: [0, 3] as Vec2, out: [0, 1] as Vec2 },
    { at: [0, -3] as Vec2, out: [0, -1] as Vec2 },
    { at: [200, 0] as Vec2, out: [1, 0] as Vec2 },
  ]
  const spread = spreadGrips([0, 0], grips, 20)
  for (const p of spread.slice(0, 2)) expect(Math.hypot(p[0], p[1])).toBeGreaterThanOrEqual(20)
  expect(Math.abs(spread[0][1] - spread[1][1])).toBeGreaterThanOrEqual(20)
  expect(spread[0][0]).toBe(0) // pushed only along its own direction
  expect(spread[2]).toEqual([200, 0])
})
```

- [ ] **Step 2: Run to see them fail, implement, run to see them pass**

Run: `npx vitest run src/view3d/handles.test.ts`
Expected: FAIL (no such file), then PASS.

- [ ] **Step 3: Run the suite, lint and types, then commit**

Run: `npm test && npm run lint && npx tsc -b`

```bash
git add src/view3d/handles.ts src/view3d/handles.test.ts
git commit -m "feat: which 3D handles a selection has, and where"
```

---

### Task 4: Dragging the handles

**Files:**
- Modify: `src/view3d/LevelView.ts` (the interface only: `Handle` type, `handleAt`, `setHandleHover`; drawn in Task 5)
- Modify: `src/view3d/editing.ts`, `src/view3d/editing.test.ts`

**Interfaces:**
- Consumes: Tasks 1 to 3; `formatCm`, `dimensionText`.
- Produces:
  - In `LevelView.ts`: `type Handle = { kind: 'face'; face: Face } | { kind: 'top' } | { kind: 'ring' }`; `handleAt(clientX: number, clientY: number): Handle | null`; `setHandleHover(handle: Handle | null): void`. Until Task 5, `handleAt` returns null and `setHandleHover` does nothing.
  - `EditingView` gains `'handleAt' | 'setHandleHover'`.

**Behavior to build in `attachEditing`:**

- Press: with the Select tool and Space up, `level.handleAt(...)` is asked first and its answer is passed to `pressAction` as `onHandle`. A `'handle'` press captures the pointer and turns the camera off, like move and lift; nothing is sent until the pointer leaves the click range, and then `beginGesture`.
- Face drag: remembers the shape as it was, the face, the grip's line (`from` is the grip's layout point, `height` its height, `direction` its `out`), and the start reading `distanceAlong(...)` at the press (if null, the drag reads nothing until a move gives a reading, which then becomes the start). Each move: `raw = reading − start`; patch `faceResize(shape, face, raw, gridSize, !alt)`; readout `dimensionText(footprint)` at the grip's screen point.
- Top drag: reads `heightOnAxis(ray, shape's centre)` like the lift; patch `{ height: topResize(height, raw, gridSize, !alt) }`; readout `Height ${formatCm(h)} cm`.
- Ring drag: reads `hitLevelPlane(ray, ring.height)` and `angleAround` it about the ring's centre; the start angle is the press's reading (or the first good one); `turn` is the change, unwrapped so that going round past ±180 keeps counting; patches from `turnSelection(selected shapes as at the press, turn, !alt)`; readout `${formatCm(turned)}°`.
- Where a reading is null, the handle stays where it last was.
- When `updateShapes` refuses, the shape stays at the last size taken. The first refusal in a drag shows `lastRefusal` with `showMessage`; later ones in the same drag do not.
- Hover with no button down, Select tool, Space up: `handleAt` first; over a handle, `setHandleHover(handle)` and `setHover(null)`; otherwise `setHandleHover(null)` and the shape hover as now.
- Every way a drag ends is the existing `release()`: `endGesture` if begun, camera back, readout gone, capture freed.

- [ ] **Step 1: Write the failing tests** in `src/view3d/editing.test.ts`

The fake view gains `handleAt` and `setHandleHover`. `handleAt` returns `log.handle` (a `Handle | null` the test sets), and `setHandleHover` pushes to `log.handleHovers`. `setup` already gives a selected 100 cm block (footprint 100 × 100, height 100); tests that need another shape pass it in `extra`. A helper:

```ts
/** A drag from a point of the layout at a height to another, as the pointer would make it. */
const dragOn = (rig: ReturnType<typeof setup>, from: [number, number, number], to: [number, number, number], init: { altKey?: boolean } = {}) => {
  const [x0, y0] = rig.screen(from[0], from[1], from[2])
  const [x1, y1] = rig.screen(to[0], to[1], to[2])
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1, ...init })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1, ...init })
  return () => rig.el.fire('pointerup', { clientX: x1, clientY: y1, ...init })
}
```

`rig.screen(x, height, y)` takes the layout's x, then height, then the layout's y. The test file gains imports of `bounds` and `toWorld` (`model/geometry`) and `Handle` (`./LevelView`). The block from `setup([50, 50])` runs from 0 to 100 in x and y.

```ts
test('dragging the right face grip pushes the face out, snapped, the left face still, one undo step', () => {
  const rig = setup([50, 50])
  rig.log.handle = { kind: 'face', face: 'middle-right' }
  const steps = store().past.length
  const up = dragOn(rig, [100, 50, 50], [235, 50, 50])
  expect(store().gestureActive).toBe(true)
  up()
  const sh = shapeOf(rig.id)
  expect(bounds(toWorld(sh))).toMatchObject({ min: [0, 0], max: [200, 100] })
  expect(store().past.length).toBe(steps + 1)
  expect(rig.log.camera).toEqual([false, true])
})

test('Alt sizes a face freely', () => {
  const rig = setup([50, 50])
  rig.log.handle = { kind: 'face', face: 'middle-right' }
  dragOn(rig, [100, 50, 50], [137, 50, 50], { altKey: true })()
  const w = bounds(shapeOf(rig.id).footprint).width
  expect(w).toBeGreaterThan(130)
  expect(w).toBeLessThan(145)
})

test('a click on a grip changes nothing', () => {
  const rig = setup([50, 50])
  rig.log.handle = { kind: 'face', face: 'middle-right' }
  const steps = store().past.length
  const [x, y] = rig.screen(100, 50, 50)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x + 2, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x + 2, clientY: y })
  expect(bounds(shapeOf(rig.id).footprint).width).toBe(100)
  expect(store().past.length).toBe(steps)
})

test('dragging the top grip sets the height in whole cells, the bottom still', () => {
  const rig = setup([50, 50], { elevation: 20 })
  rig.log.handle = { kind: 'top' }
  dragOn(rig, [50, 120, 50], [50, 330, 50])()
  const sh = shapeOf(rig.id)
  expect(sh.height).toBe(300)
  expect(sh.elevation).toBe(20)
})

test('a height drag brings what is built on top along while dragging', () => {
  const rig = setup([50, 50])
  store().buildOnTop()
  const top = store().doc.grids!.find((g) => g.on === rig.id)!
  store().setActiveGrid('ground')
  store().select([rig.id])
  rig.log.handle = { kind: 'top' }
  dragOn(rig, [50, 100, 50], [50, 310, 50])
  expect(store().doc.grids!.find((g) => g.id === top.id)!.height).toBe(300)
})

test('a room cannot be made lower than its floor and ceiling; the message shows once', () => {
  const rig = setup([50, 50], { footprint: [[-200, -200], [200, -200], [200, 200], [-200, 200]], height: 300 })
  store().setRoom([rig.id], true)
  store().select([rig.id])
  // One 10 cm cell is less than the floor and ceiling together, so a low enough drag is refused.
  store().setGridSize(10)
  rig.log.handle = { kind: 'top' }
  const messages: string[] = []
  const show = store().showMessage
  useLayoutStore.setState({ showMessage: (t: string) => messages.push(t) })
  dragOn(rig, [50, 300, 50], [50, -400, 50])
  const [x, y] = rig.screen(50, -500, 50)
  rig.el.fire('pointermove', { clientX: x, clientY: y, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x, clientY: y })
  expect(shapeOf(rig.id).height).toBeGreaterThan(0)
  expect(messages).toHaveLength(1)
  useLayoutStore.setState({ showMessage: show })
})

test('dragging the ring turns one shape in place, in 15 degree steps', () => {
  const rig = setup([50, 50])
  rig.log.handle = { kind: 'ring' }
  // From the ring's +x side to its +y side: a quarter turn the way rotatePoint turns.
  const r = Math.hypot(100, 100) / 2 + 40
  dragOn(rig, [50 + r, 0, 50], [50 + 3, 0, 50 + r])()
  const sh = shapeOf(rig.id)
  expect(sh.rotation).toBe(90)
  expect(sh.position).toEqual([50, 50])
})

test('dragging the ring turns several shapes about their middle', () => {
  const rig = setup([50, 50])
  const b = store().addShape(makeShape({ position: [450, 50], footprint: SQUARE, height: 100 }))
  store().select([rig.id, b])
  rig.log.handle = { kind: 'ring' }
  const r = Math.hypot(500, 100) / 2 + 40
  dragOn(rig, [250 + r, 0, 50], [250 + 3, 0, 50 + r])()
  expect(shapeOf(rig.id).position).toEqual([250, -150])
  expect(shapeOf(b).position).toEqual([250, 250])
})

test('with Space held a press on a grip turns the camera and changes nothing', () => {
  const rig = setup([50, 50])
  rig.log.handle = { kind: 'face', face: 'middle-right' }
  store().setSpaceHeld(true)
  dragOn(rig, [100, 50, 50], [235, 50, 50])()
  expect(bounds(shapeOf(rig.id).footprint).width).toBe(100)
  expect(rig.log.camera).toEqual([])
})

test('a grip drag whose button is seen to be up ends at the last size, in one undo step', () => {
  const rig = setup([50, 50])
  rig.log.handle = { kind: 'face', face: 'middle-right' }
  const steps = store().past.length
  dragOn(rig, [100, 50, 50], [235, 50, 50])
  rig.el.fire('pointermove', { clientX: 10, clientY: 10, buttons: 0 })
  expect(store().gestureActive).toBe(false)
  expect(bounds(shapeOf(rig.id).footprint).width).toBe(200)
  expect(store().past.length).toBe(steps + 1)
})

test('hovering a grip lights it and not the shape', () => {
  const rig = setup([50, 50])
  rig.log.handle = { kind: 'top' }
  const [x, y] = rig.screen(50, 100, 50)
  rig.el.fire('pointermove', { clientX: x, clientY: y, buttons: 0 })
  expect(rig.log.handleHovers.at(-1)).toEqual({ kind: 'top' })
})
```

If a pointer path in these tests lands somewhere unexpected because of where the fake camera stands, adjust the camera or the points, not the rule, and record a ruling.

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/view3d/editing.test.ts`
Expected: the earlier tests pass; the new ones fail.

- [ ] **Step 3: Add the `LevelView` interface stubs, then build the behavior in `editing.ts`**

- [ ] **Step 4: Run to see them pass, then the suite, lint and types**

Run: `npx vitest run src/view3d/editing.test.ts && npm test && npm run lint && npx tsc -b`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/view3d
git commit -m "feat: drag face, top and ring handles in the 3D view"
```

---

### Task 5: Drawing the handles, and the browser check

**Files:**
- Modify: `src/view3d/LevelView.ts`, `src/view3d/View3D.tsx`

**Interfaces:**
- Consumes: `Handles`, `handlesFor`, `spreadGrips` (Task 3); `Handle` (Task 4).
- Produces: `LevelInput` gains `handles: Handles | null`.

- [ ] **Step 1: `View3D.tsx`** passes `handles: handlesFor(shapes, selection, selecting, labels)` to `update`, with the store's labels as a dependency.

- [ ] **Step 2: `LevelView.ts`**

- Grips: small squares, 14 pixels across, facing the camera, drawn over everything (`depthTest: false`, `renderOrder` above the mark's 9 and below the arrow's 10), pale with the accent edge; the hovered one filled with the accent. Each side grip has a thin line from its face's middle to where it is drawn.
- At every draw: project each grip and the top grip to screen; `spreadGrips(top, sides, 22)`; place each side grip back in the world at its own height along its `out` by the pushed amount (pixels times the world size of a pixel at that depth, as `sizeArrow` works it out); scale every grip to its pixel size.
- The lift arrow's foot is raised 18 pixels above the top grip when there is a top grip.
- The ring: a flat ring at its height, 6 pixels wide on screen, faint accent; brighter when hovered.
- `handleAt(clientX, clientY)`: the grips first (the pointer within 10 pixels of a grip's drawn centre, nearest first), then the ring (the pointer's ray meets the ring's plane within 8 pixels' worth of the ring's radius). The arrow is asked after this by `editing.ts`.
- `setHandleHover` and `dispose` as for the mark.

- [ ] **Step 3: Run the suite, lint and build**

Run: `npm test && npm run lint && npm run build`
Expected: all pass; three.js only in the `View3D-*.js` chunk; the `index-*.js` chunk near 634 kB.

- [ ] **Step 4: Check in the browser** (dev server `greybox-canvas`, docked view; copy the layout to disk first and put it back after)

Record each in the ledger as seen or not seen:

1. Select a 300 × 200 block in 3D: four side grips on its walls half way up, a top grip, the arrow above it with a gap, a ring round the base. Grips stay the same size when zooming.
2. Drag the right wall's grip: the wall moves out in whole cells, the left wall stays, the 2D canvas follows live, a readout shows the size; Ctrl+Z undoes the whole drag.
3. The same drag with the 2D canvas's right handle on an identical copy gives the identical shape (compare in the properties panel). Same for a 30 degree turn of one shape, and of two shapes together, against the 2D rotate handle.
4. Drag the top grip: the height changes in whole cells; with Build on top, the shapes on top rise and fall live.
5. A 10 cm thin wall seen from above: the grips are pushed off the faces and can each be grabbed.
6. A room: dragging its top grip down stops it at the lowest it can be, and a message shows once.
7. Hover a grip: it lights and the shape's hover outline does not show. Space and drag over a grip turns the camera.
8. A label that fixes the height hides the top grip.
9. The pop-out path against the stand-in window (the pane blocks real ones): drag a grip and the ring.

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat: draw the 3D resize grips and turn ring"
```

---

### Task 6: README and the final check

**Files:**
- Modify: `README.md`

- [ ] **Step 1:** A section "Resizing and turning in 3D" under the 3D view: the side grips, the top grip, the ring, snapping and Alt, one shape for resizing and several for turning, labels taking grips away, rooms and things built on top. Update "Known gaps": in 3D, the Pen and Edit Points are left; there are no corner grips; several shapes cannot be resized together. Fix the README's two Space lines in the controls table into one (a deferred minor from the last step, and in the same table).

- [ ] **Step 2: The whole check**

Run: `npm test && npm run lint && npm run build`
Expected: all pass.

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: README for resizing and turning in 3D"
```
