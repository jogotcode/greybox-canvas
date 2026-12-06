# Building Off Side Faces Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In 3D, with the Shape tool, a press on a shape's side face draws the new shape flush against that face, as long along it and as deep away from it as dragged, turned to match it.

**Architecture:** Two plain functions in a new `src/model/sides.ts`: one finds the edge of the outline a side face stands on, from the hit point and the face's level outward direction; the other turns the press, the current point, that edge, the preset, the cell size and Alt into the new shape's position, rotation and outline (the side-face counterpart of `placementBetween`). The 3D ray hits gain the hit point and the face's level direction; `surfaceAlongRay` reports a side face as open floor plus the side; `editing.ts` uses the side for the hint, the drag and the release, which places through `placeOn` onto the open floor with the rotation set.

**Tech Stack:** TypeScript, three.js, vitest (node), oxlint. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-05-build-off-sides-design.md`

**Branch:** `build-off-sides`, cut from `place-on-tops` (not merged to `main`).

All paths below are inside `greybox-canvas/`. Run commands from there, with `export PATH="/c/Program Files/nodejs:$PATH"` in Git Bash.

## Global Constraints

- The shape placed is exactly the outline shown while dragging.
- The back edge lies on the face: no gap and no overlap, at any angle (to 1e-6 cm).
- Length and depth snap to whole cells, at least one; the start moves along the face in whole cells from the face's end corner; Alt sizes freely to 0.1 cm (at least 1 cm) and starts where pressed.
- The rotation stored is the face's angle brought to the smallest turn, in (−45, 45]; the outline is turned by the matching multiple of 90 degrees so the shape in the level is unchanged.
- Lock to grid, or Shift while unlocked, turns this off (`lockedFor`).
- Placing goes through `placeOn`, one undo step.
- The existing tests keep passing unchanged.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nothing is pushed.
- Browser checks run in a separate background pane tab with `Storage.prototype.setItem` stubbed to drop `greybox-canvas` keys before any change; the user's layout is copied to the session scratchpad first.

## Review Focus

- A gap or overlap between the new shape and an angled face. Pinned in Task 1.
- The drawn length and depth swapped or changed by the smallest-turn rotation. Pinned in Task 1.
- A room's inner wall face, whose outward direction points into the room. Pinned in Task 1.
- A top or open floor turning a shape. Pinned in Task 2.
- The outline shown while dragging differing from what is placed. Pinned in Task 2 (both come from `placementOffFace`).

---

### Task 1: The model

**Files:**
- Create: `src/model/sides.ts`, `src/model/sides.test.ts`

**Interfaces:**
- Produces:
  - `interface FaceEdge { origin: Vec2; along: Vec2; out: Vec2; length: number }` — `out` is the face's unit outward direction in the layout; `along` is the unit direction with `rotatePoint([1, 0], r) = along` and `rotatePoint([0, 1], r) = −out` for the face angle `r = atan2(out.x, −out.y)` in degrees; `origin` is the end of the edge with the smaller projection on `along`, and `length` the edge's length.
  - `faceEdge(shape: Shape, point: Vec2, normal: Vec2): FaceEdge | null` — among the edges of the shape's world outline, and of its room's inner floor outline for a room, the one whose line is parallel to `normal`'s perpendicular (within 2 degrees) and nearest to `point`; `out` is `normal` made unit. Null if none is parallel.
  - `faceAngle(edge: FaceEdge): number` — `r` above, in degrees.
  - `placementOffFace(edge: FaceEdge, press: Vec2, current: Vec2, preset: Preset, gridSize: number, free: { start: boolean; end: boolean }, started: boolean): { position: Vec2; rotation: number; footprint: Vec2[]; length: number; depth: number }`.
    - `s0 = (press − origin)·along`, snapped to the cell (or to 0.1 when `free.start`).
    - With `started` false, or the drag within one cell both along and away (as `isClickDrag`): length and depth are `DEFAULT_SIZE`, running the `along` way from `s0`.
    - Otherwise `a = (current − press)·along`, `d = (current − press)·out`; length from `|a|`, depth from `d` (at least the minimum when `d` is not positive), each snapped as in `placementFromDrag` (cell and at least one cell; free: 0.1 and at least 1); the length runs from `s0` the way `a` points.
    - In the face's own frame the shape spans that length along, and `[−depth, 0]` across, its outline `preset.generate(length, depth)`, so the preset's bottom edge lies on the face.
    - `k = Math.round(r / 90)`; `rotation = r − 90k` (kept to 1e-6 degrees, never −0); `footprint` is the generated outline turned by `90k` (each point through `rotatePoint`, rounded to 0.001); `position = origin + rotatePoint(centre, r)` rounded to 0.001, where `centre` is the middle of the span in the face frame.

- [ ] **Step 1: Write the failing tests** `src/model/sides.test.ts`

```ts
const block = (over: Partial<Shape> = {}): Shape => ({
  id: 'b', role: 'block', position: [0, 0], rotation: 0, height: 100, elevation: 0, color: '#8fa3bf',
  footprint: [[-100, -100], [100, -100], [100, 100], [-100, 100]], ...over,
})
const rect = presetById('rectangle')
const fixed = { start: false, end: false }

test('faceEdge finds the east side of a square block', () => {
  const e = faceEdge(block(), [100, 30], [1, 0])!
  expect(e.out).toEqual([1, 0])
  expect(e.along[0]).toBeCloseTo(0)
  expect(e.along[1]).toBeCloseTo(1)
  expect(e.origin).toEqual([100, -100])
  expect(e.length).toBeCloseTo(200)
  expect(faceAngle(e)).toBeCloseTo(90)
})

test('faceEdge finds the inner side of a room wall, facing into the room', () => {
  const room = block({ role: 'room', room: { wallThickness: 20 }, footprint: [[-200, -200], [200, -200], [200, 200], [-200, 200]] })
  const e = faceEdge(room, [180, 0], [-1, 0])!
  expect(e.out).toEqual([-1, 0])
  expect(e.origin[0]).toBeCloseTo(180)
})

test('drawing off the east side: flush, as long and as deep as dragged, no turn', () => {
  const e = faceEdge(block(), [100, 30], [1, 0])!
  const p = placementOffFace(e, [100, 30], [420, 260], rect, 100, fixed, true)
  expect(p.rotation).toBe(0)
  expect(p.length).toBe(200)
  expect(p.depth).toBe(300)
  expect(bounds(toWorld(p))).toMatchObject({ min: [100, 0], max: [400, 200] })
})

test('a click off a side places the default size flush from the pressed point', () => {
  const e = faceEdge(block(), [100, 30], [1, 0])!
  const p = placementOffFace(e, [100, 30], [100, 30], rect, 100, fixed, false)
  expect(bounds(toWorld(p))).toMatchObject({ min: [100, 0], max: [200, 100] })
})

test('dragging into the shape gives the smallest depth', () => {
  const e = faceEdge(block(), [100, 30], [1, 0])!
  const p = placementOffFace(e, [100, 30], [-200, 260], rect, 100, fixed, true)
  expect(p.depth).toBe(100)
  expect(bounds(toWorld(p)).min[0]).toBe(100)
})

test('off a face at 30 degrees: turned 30, back edge on the face, sizes as dragged', () => {
  const shape = block({ rotation: 30 })
  const out = rotatePoint([1, 0], 30)
  const at = [shape.position[0] + rotatePoint([100, 30], 30)[0], shape.position[1] + rotatePoint([100, 30], 30)[1]] as Vec2
  const e = faceEdge(shape, at, out)!
  // 230 along the face and 320 away from it.
  const current: Vec2 = [at[0] + e.along[0] * 230 + out[0] * 320, at[1] + e.along[1] * 230 + out[1] * 320]
  const p = placementOffFace(e, at, current, rect, 100, fixed, true)
  expect(p.rotation).toBeCloseTo(30)
  const world = toWorld(p)
  const away = world.map(([x, y]) => (x - e.origin[0]) * out[0] + (y - e.origin[1]) * out[1])
  expect(Math.min(...away)).toBeCloseTo(0, 6)
  expect(Math.max(...away)).toBeCloseTo(300, 6)
  const size = bounds(p.footprint)
  expect([size.width, size.height].sort()).toEqual([200, 300])
})

test('a triangle off a side has its point away from the face', () => {
  const e = faceEdge(block(), [100, 30], [1, 0])!
  const p = placementOffFace(e, [100, 30], [420, 260], presetById('triangle'), 100, fixed, true)
  const world = toWorld(p)
  const xs = world.map(([x]) => x)
  // Two corners on the face, the point 300 out.
  expect(xs.filter((x) => Math.abs(x - 100) < 1e-6)).toHaveLength(2)
  expect(Math.max(...xs)).toBeCloseTo(400)
})

test('Alt sizes freely and starts where pressed', () => {
  const e = faceEdge(block(), [100, 33], [1, 0])!
  const p = placementOffFace(e, [100, 33], [237.4, 210], rect, 100, { start: true, end: true }, true)
  expect(p.depth).toBe(137.4)
  expect(p.length).toBe(177)
  expect(bounds(toWorld(p)).min[1]).toBeCloseTo(33)
})
```

Imports: `bounds`, `toWorld`, `rotatePoint` (`./geometry`), `presetById` (`./presets`), `Shape`, `Vec2` (`./types`), and the three functions from `./sides`.

- [ ] **Step 2: Run to see them fail, implement, run to see them pass**

Run: `npx vitest run src/model/sides.test.ts`
Expected: FAIL (no such file), then PASS. If a hand-worked number is wrong, check the arithmetic against the rule above before changing it, and record a ruling.

- [ ] **Step 3: Suite, lint, types; commit**

Run: `npm test && npm run lint && npx tsc -b`

```bash
git add src/model/sides.ts src/model/sides.test.ts
git commit -m "feat: draw a shape flush against a side face"
```

---

### Task 2: The 3D view

**Files:**
- Modify: `src/model/surfaces.ts`, `src/model/surfaces.test.ts`
- Modify: `src/view3d/picking.ts`, `src/view3d/picking.test.ts`
- Modify: `src/view3d/editing.ts`, `src/view3d/editing.test.ts`

**Interfaces:**
- `RayHit` gains optional `point?: Vec2` (where the ray met the face, in the layout) and `normal?: Vec2` (the face's normal on the level, unit, in the layout; absent when the face is near flat). `pickHits` fills both (three's x and z are the layout's x and y).
- `surfaceAlongRay`'s result gains `side?: { shapeId: string; point: Vec2; normal: Vec2 }`, set when the nearest counted hit is a side face (not facing up, kind `block` or `wall`, with `point` and `normal`) and the floor's plane is reached.
- In `editing.ts`: the place drag remembers `side: { edge: FaceEdge; press: Vec2; shapeName: string } | null`. With a side, the hint, the drag's outline and readout (`${length} x ${depth}`) and the release all use `placementOffFace`; the release places `makeShape({ position, footprint, rotation, name })` with `placeOn` on the open floor. The aim text is `Places on <floor>, against <shape name or "shape">`.

- [ ] **Step 1: Write the failing tests**

`src/model/surfaces.test.ts`:

```ts
test('3D: a side face above the floor is open floor, and says which side', () => {
  const side = hit({ facingUp: false, point: [100, 30], normal: [1, 0] })
  expect(surfaceAlongRay([side], ground, 600)).toEqual({
    surface: { kind: 'floor', gridId: GROUND_ID },
    distance: 600,
    side: { shapeId: 'c', point: [100, 30], normal: [1, 0] },
  })
})

test('3D: a room floor is never a side', () => {
  expect(surfaceAlongRay([hit({ kind: 'floor', facingUp: false, height: 20, point: [0, 0], normal: [1, 0] })], ground, 600)?.side).toBeUndefined()
})
```

`src/view3d/picking.test.ts` (in the existing `pickHits` test, or a new one):

```ts
test('pickHits gives the point met and the face normal on the level', () => {
  const meshes = meshesFor(shape({ height: 100 }))
  for (const m of meshes) m.userData.kind = 'block'
  const side: Ray = { origin: [500, 50, 20], direction: [-1, 0, 0] }
  const h = pickHits(side, meshes)[0]
  expect(h.point![0]).toBeCloseTo(50)
  expect(h.point![1]).toBeCloseTo(20)
  expect(h.normal![0]).toBeCloseTo(1)
  expect(h.normal![1]).toBeCloseTo(0)
})
```

(`shape({})` there is a 100 × 100 block at the origin.)

`src/view3d/editing.test.ts` (`setup([50, 50])` gives a 100 × 100 × 100 block over x 0–100, y 0–100; its face toward the camera is at y = 100, facing +y):

```ts
test('drawing off a side face: flush against it, as long and as deep as dragged', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x0, y0] = at(30, 100, 50) // on the face toward the camera
  const [x1, y1] = at(-180, 330, 0) // 210 along the face, 230 away from it, on the floor
  rig.el.fire('pointerdown', { clientX: x0, clientY: y0, buttons: 1 })
  rig.el.fire('pointermove', { clientX: x1, clientY: y1, buttons: 1 })
  rig.el.fire('pointerup', { clientX: x1, clientY: y1 })
  const placed = added()[0]
  expect(placed.elevation).toBe(0)
  expect(placed.rotation).toBe(0)
  expect(bounds(toWorld(placed))).toMatchObject({ min: [-200, 100], max: [0, 300] })
})

test('the hint off a side face lies flush against it and says so', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x, y] = at(30, 100, 50)
  rig.el.fire('pointermove', { clientX: x, clientY: y, buttons: 0 })
  const mark = rig.log.marks.at(-1)!
  expect(bounds(mark.points)).toMatchObject({ min: [-100, 100], max: [0, 200] })
  expect(store().placeAim?.text).toMatch(/against/)
})

test('with Shift held a side face turns nothing and is plain floor', () => {
  const rig = setup([50, 50])
  const at = placing(rig)
  const [x, y] = at(30, 100, 50)
  rig.el.fire('pointerdown', { clientX: x, clientY: y, buttons: 1, shiftKey: true })
  rig.el.fire('pointerup', { clientX: x, clientY: y, shiftKey: true })
  expect(store().placeAim).toBeNull()
  expect(added()[0].rotation).toBe(0)
  expect(bounds(toWorld(added()[0])).min[1]).not.toBe(100)
})
```

If a pointer path lands on a different face than its comment says because of where the fake camera stands, move the point, not the rule, and record a ruling. The last test's floor point is where the ray through the face's middle meets the ground, behind the block, so its shape is not flush with the face.

- [ ] **Step 2: Run to see them fail, implement, run to see them pass**

Run: `npx vitest run src/model/surfaces.test.ts src/view3d/picking.test.ts src/view3d/editing.test.ts`

- [ ] **Step 3: Suite, lint, build**

Run: `npm test && npm run lint && npm run build`
Expected: all pass; three.js only in the `View3D-*.js` chunk.

- [ ] **Step 4: Check in the browser** (separate tab, storage stubbed; see Global Constraints). Record each as seen or not seen.

1. A block turned 30 degrees: hovering its side shows a faint outline flush against that side, turned to it; the status bar says "Places on Ground, against <name>".
2. A drag away from and along the side: the outline and the readout follow; on release the shape is that outline, flush, rotation 30 in the panel.
3. A room's inner wall with ceilings off: the shape is drawn into the room from the wall.
4. Shift over a side: the outline is on the floor under the pointer, not turned.
5. Ctrl+Z takes the shape away in one step.

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat: build off side faces in the 3D view"
```

---

### Task 3: README and the final check

- [ ] **Step 1:** In "Placing on top without pressing T", add how a side face is built off in 3D: flush, length along, depth away, snapping and Alt, the turn, Shift and Lock. Fix the Lock to grid wording to "as before: on the grid you are on" (a deferred minor from the last review, same paragraph).

- [ ] **Step 2:** Run `npm test && npm run lint && npm run build`; all pass.

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: README for building off side faces"
```
