# Placing on top of shapes: design

A change to placing and drawing, in both views. It builds on relative grids
(`2026-12-04-relative-grids-design.md`, with its amendment
`2026-12-04-relative-grids-in-properties-design.md`) and on placing shapes in 3D
(`2026-12-05-3d-place-shapes-design.md`). It comes before the 3D resize and rotate handles,
whose plan (`docs/superpowers/plans/2026-12-05-3d-resize-rotate.md`) is written and waits.

## Intent

The app exists to greybox Unreal levels fast, and greyboxing is mostly stacking. Today, to put a
crate on a platform the user selects the platform, presses T to build on top of it, and then
places the crate. The user asked for that to happen by itself: "if you draw or place on top of
an object ... the grid is automatically updated to have that item on it and it doesn't force
your placement to the active grid".

## What the user decided

- Placing a shape over the top of another shape puts it on that top, on the shape's relative
  grid, made then if the shape has none. Placement is not forced onto the grid being worked on.
- Asked whether this should work in the 3D view only or in the 2D canvas too: **"both views"**.
- Added after this design was approved: **"also add a btn to press to toggle if new objects are
  locked to active grid"**. See "Lock to grid" below.

Everything else in this document is the designer's call.

## Goals

- In 3D, placing or drawing a shape with the pointer over a shape's top face puts the new shape
  on that top.
- In 2D, placing or drawing a shape, or starting a Pen outline, inside a shape's outline puts
  the new shape on that shape's top.
- The shape below gets its relative grid if it has none, named and linked as Build on top makes
  it, so the new shape follows it up and down as anything built on top does.
- Before pressing, the user can see where the new shape will land.
- A key places on the grid being worked on instead, for the times the user means the floor
  beside or under a shape.

## Non-goals

- Moving an existing shape onto another's top by dragging it. The Grid dropdown and Build on top
  do that.
- Placing on side faces or sloped faces. Relative grids are on tops only.
- Placing on a room's floor at its own height. Inside a room counts as open floor (see below).
- Limiting a shape on a top to the outline of that top. It may overhang, as any shape on a
  relative grid may.
- The Pen in 3D. Step 4 of the 3D road.
- Any change to the layout file. Relative grids are already in it.

## Anti-goals

- A shape must never land on a top the user did not point at.
- The relative grids design's rules still hold: a relative grid never disagrees with its shape's
  top, a shape has at most one, and a shape cannot stand on its own top.
- Placing must stay one undo step, including the relative grid it makes. Undoing it removes both
  and goes back to the grid the user was on.
- A new shape must never be left where it cannot be seen or selected.
- In 2D, the storey below, shown dimmed, must never be built on by accident.

## Approaches

**How the shape below is chosen in 2D** (designer's call; the user asked for 2D):

1. *What can be seen, except the storey below a plain grid (chosen).* On a plain grid, the
   shapes on it count, and the dimmed storey below never does. On a relative grid, the shapes on
   it count, and so do the shapes shown dimmed underneath: the shape it is built on and its
   neighbours on the same grid. So a user on a crate's top can build on the crate again, or on
   the wall beside it, by pointing at them.
2. *Every shape drawn, dimmed or not, on any grid.* Drawing a new storey over the walls of the
   one below would stick every shape to those walls.
3. *Only the shapes drawn normally.* Once on a crate's top, the crate itself could not be built
   on again without going back down.

**What open floor means** (designer's call):

1. *The level shown underneath (chosen).* When the grid being worked on is a relative one, a
   press over nothing lands on the grid its shape stands on, the one the 2D canvas shows dimmed
   underneath: for a crate on Ground, Ground. For a crate on a platform, the platform's top, one
   step down, so a press beside the crate lands on the platform and not inside it. On a plain
   grid, open floor is that grid, as today.
2. *The plain grid at the bottom of the stack.* For a crate on a platform, a press beside the
   crate would put the new shape on Ground, inside the platform, out of sight.
3. *The grid being worked on, whatever it is.* After one shape on a crate, the next shape drawn
   beside the crate would float at the crate's height.

**Which key places on the grid being worked on instead** (designer's call): **Shift**, held at
the press. It is free with the Shape tool and the Pen, it is not Alt (snapping) or Space (the
camera), and it means "not the usual" in most editors.

## Behavior

### What "the surface" is

A press with the Shape tool, or the Pen's first point, lands on a surface: either the top of a
shape, or open floor.

**In 3D**, the surface is decided by the pointer's ray, as step two's picking decides what a
click picks:

- Only tops **above the open floor** count (designer's call). Everything at or below the open
  floor's height is under the floor being worked on: a user on Level 1 pointing down between
  the walls of a Ground room is laying Level 1's floor, not building on the room below, and a
  Ground room exactly as tall as Level 1 does not catch shapes meant for Level 1. This is the 3D
  form of the 2D rule that the storey below never counts.
- Along the pointer's ray, whichever comes first wins: the **top face** of a block, the top of a
  room's walls, or a room's ceiling when ceilings are shown, all above the open floor; or the
  open floor's plane.
- If the ray first meets a **side face** or a **room's floor** above the open floor, the surface
  is open floor, at the point where the ray meets its plane.

**In 2D**, the surface is decided by where the press is:

- The candidates are the shapes on the grid being worked on, and, when that grid is a relative
  grid, the shapes shown dimmed underneath it (the shape it is built on and the others on the
  same grid).
- A press inside a candidate's outline lands on its top. **Rooms:** inside a room's inner floor
  is open floor; on its walls is the room's top.
- Where several candidates contain the point, the one whose top is highest wins.
- Anywhere else is open floor.

**Open floor**, in both views, is the grid being worked on if it is a plain grid, or the grid
its shape stands on if it is a relative grid: the level the 2D canvas shows dimmed underneath.
For stacks more than one deep this steps down one level at a time. Beyond the edge of a
platform, open floor on a crate's top is still the platform's top, so a shape placed there hangs
in the air at that height; the 3D outline before pressing shows it there, and Page Down or
pointing at the ground in 3D from the platform's own grid goes on down.

**With Shift held at the press**, the surface is always the grid being worked on, as before this
change. Nothing is looked up.

### Placing on a top

- The new shape goes on the shape's relative grid. If the shape has none, one is made, named and
  linked exactly as Build on top makes it.
- The new shape is placed at that grid's height, as if that grid had been active.
- **The grid being worked on becomes that grid**, so the new shape is selected and shows in the
  2D canvas, with the shape below it dimmed underneath, as with Build on top.
- Placing, and the relative grid it makes, are **one undo step**. Undo takes both away, and the
  grid being worked on goes back to what it was before.
- **A drag** draws the new shape on the surface pressed on, the whole of it at that height, even
  where it reaches past the edge of the top. In 3D the drag is read on that surface's plane.
- **The Pen** in 2D: the outline's first point decides its surface. Every later point is on the
  same plane. The surface is shown from the first point until the outline closes.

### Placing on open floor

- On a plain grid, as today.
- On a relative grid, the new shape lands on the grid its shape stands on, and the grid being
  worked on becomes that grid, so the new shape is selected and shows.

### Before pressing

- **In 3D**, the Shape tool's faint outline lies on the surface under the pointer, on the top of
  the shape it would go on, or on the open floor.
- **In 2D**, with the Shape tool or the Pen before its first point, the shape a press would build
  on is outlined with the dashed outline the 2D canvas already uses for the shape being built on.
  Over open floor nothing is outlined.
- With Shift held, neither view shows a top: only the grid being worked on.
- The status bar says where a press would land, for example "Places on Top of Crate" or "Places
  on Ground".

### Lock to grid

- A **Lock to grid** button in the toolbar turns placing on tops off and on. Locked, every new
  shape goes on the grid being worked on, exactly as before this change: no tops are looked up,
  no outline or text shows a top, and nothing switches grid.
- It starts unlocked. Whether it is locked is remembered in the browser, like the 3D view's
  settings, not in the layout file.
- Shift held at the press does the opposite of the button for that one press: unlocked, Shift
  places on the grid being worked on; locked, Shift places on the top under the pointer.
- The button shows whether it is on, as the 3D button does. The status bar's text follows it.
- The pop-out window has no toolbar; Shift works there as everywhere (designer's call).

### What does not change

- Build on top (T), the Grid dropdown and Page Up and Page Down work as they do.
- A placed shape is still a plain block with the preset's outline, 300 cm tall.
- Labels, rooms and grids keep their rules. A shape that cannot be placed, for any reason the
  store already refuses, is not placed, and nothing else changes either.

## Constraints

- The surface is worked out by plain tested functions with no drawing in them: one for 2D from a
  point and the layout, and one for 3D from the shape and face the ray met.
- Placing on a top is one new store action that makes the relative grid if needed, adds the
  shape on it and makes it the grid being worked on, all in one undo step, through the store's
  usual single commit. It reuses what Build on top does to make the grid (the name, the link,
  the height) rather than writing it again.
- Placing on the open floor of a stack is the same action with a plain grid.
- The 3D pointer handling stays in `src/view3d/editing.ts`, tested with the fake canvas in
  `editing.test.ts`. The 2D tools stay in `src/canvas/`.
- The existing tests keep passing unchanged, except where they assert that a shape placed over
  another lands on the grid being worked on. Each such test gets Shift added, or is changed to
  the new rule, and the plan names each one.

## Left to the builder

- The exact wording of the status bar's text.
- How the 3D view knows a hit face is a top (its facing, or the solid's kind).
- File split and names.
- Message wording when a placement is refused.

## Later steps this leaves room for

- Dragging a shape onto another's top in 3D, by the same surface rule.
- The Pen in 3D (step 4 of the 3D road) uses the 3D surface rule as it stands.
