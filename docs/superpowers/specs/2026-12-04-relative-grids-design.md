# Grid Layers, phase two (relative grids): design

Feature three of Greybox Canvas, second of three phases. Phase one
(`2026-12-04-grid-layers-design.md`) added grids at typed heights, an active grid, and the rule
for what the canvas shows. This document covers relative grids only. Phase three, per-object
origins and relative positions, is out of scope.

## Intent

Greyboxing is mostly stacking: a crate on a floor, a ledge on a wall, a platform on a pillar.
With phase one the user has to work out the height of a top face and type it into a new grid. A
relative grid removes the arithmetic: pick an object, build on top of it, and the height is
already right and stays right when the object changes.

## What the user asked for, in their words

- "relative grid layers: you select an object and if it has a top face you can select it and a
  relative grid is created for objects that will be placed on that top face's height".
- Asked whether things built on top should also move and turn with the object, or follow only
  its height: "Height only".

## Goals

- One action that makes a grid at the top of the selected shape and switches to it.
- That grid's height always equals the top of its shape. When the shape gets taller, shorter,
  higher or lower, the grid and everything on it follow.
- While on such a grid, the shape being built on, and its surroundings, show dimmed underneath.
- The link saved in the layout file, with shapes still holding their real elevation.

## Non-goals

- Following the shape sideways. Moving or rotating a shape never moves what is built on it.
- Limiting the relative grid to the outline of the top face. It is a whole plane at that height.
- Grids on side faces or sloped faces.
- Per-object origins and relative x, y, z. Phase three.
- A 3D or side view.

## Anti-goals

- A relative grid must never disagree with its shape's top, not even for one undo step.
- Shapes on a relative grid must never be deleted because of something done to the shape they
  were built on. Deleting the support leaves them where they are.
- Nothing here may change how plain grids from phase one behave, except the two rules this
  document says it relaxes.

## Approaches

**How the height stays right.**

1. *Write-through with one settling pass (chosen).* A relative grid stores the id of its shape
   and still stores a real height. Every change the store commits is followed by one pass that
   sets each relative grid to its shape's top and moves that grid's shapes by the same amount,
   repeating down the chain. Readers, the canvas and the Unreal plugin still need no grid logic.
   This is the same idea labels and phase one use.
2. *Work the height out on read.* Nothing is stored; every reader computes a relative grid's
   height from its shape, and every shape's elevation from its grid. The Unreal plugin would have
   to walk the chain too.
3. *A one-time copy.* "Build on top" only fills in the height of a new plain grid. Simple, but the
   grid goes stale the moment the shape changes, which is exactly the arithmetic this phase is
   meant to remove.

The user chose height-only following. The storage choice is the designer's call.

## Behavior

### The top of a shape

A shape's top is its elevation plus its height. That holds for blocks and for rooms, where it is
the top of the ceiling. Every shape has a top, so every shape can be built on.

### Building on top

- With exactly one shape selected, the properties panel shows a **Build on top** button. The T
  key does the same.
- It makes a relative grid at the shape's top, as one undo step, and makes that grid active. The
  shape leaves the selection, as anything does that is not on the active grid.
- A shape has at most one relative grid. If it already has one, Build on top makes nothing and
  just switches to it.
- The new grid is named "Top of" followed by the shape's name, or "Top of shape" when it has
  none, with a number added if that name is taken ("Top of Rectangle 2").

### Following the shape

- A relative grid's height always equals the top of its shape.
- When the shape's elevation or height changes, by any route (typing in the panel, a label, its
  own grid moving, being moved to another grid), the relative grid moves to the new top and
  every shape on it moves by the same amount, in the same undo step.
- This chains. If a shape on a relative grid has a relative grid of its own, that one follows
  too, and so on up.
- Moving or rotating the shape sideways changes nothing above it.
- A refused change stays refused whole: if following would break something that must hold, such
  as a room made too low by a label, nothing changes at all.

### What cannot be done to a relative grid

- Its height cannot be typed. In the Grids pop-out its editor shows the name box only, with a
  line saying it follows the top of its shape.
- It can be renamed and deleted like any grid. Deleting it deletes the shapes on it, as in phase
  one, and leaves the shape it was built on untouched.

### When the shape goes away

- Deleting the shape a relative grid was built on does not delete the grid or anything on it.
  The grid stops following and becomes an ordinary grid at the height it had, keeping its name
  and its shapes. A message says so, for example "Top of Crate is now an ordinary grid."
- Deleting the plain grid that such a shape is on deletes the shape, as in phase one, and its
  relative grid becomes ordinary in the same way.
- Duplicating a shape does not copy its relative grid. The copy can be built on separately.

### Loops

A shape cannot stand on its own top. Moving a shape, with the Grid dropdown, onto its own
relative grid, or onto any grid that is built up from it through a chain, is refused with a
message.

### What the canvas shows

Phase one's table still holds for plain grids. For a relative grid:

| Shapes on | Shown as |
|---|---|
| the active relative grid | normal, fully editable |
| the grid that its shape is on | dimmed |
| any other grid | not drawn |

So while building on a crate that sits on Ground, the crate and the rest of Ground show dimmed.

Relative grids are side branches, not storeys:

- When a plain grid is active, "the next grid below" means the next *plain* grid below, or
  Ground. Relative grids are never the dimmed level of a plain grid.
- **Page Up** and **Page Down** step through plain grids and Ground only. From a relative grid,
  Page Down goes to the grid its shape is on, and Page Up goes to the lowest plain grid at or
  above its height. So from "Top of Wall" at 300, Page Up lands on a Level 1 that is also at 300,
  not on the storey above it.
- Relative grids are reached with Build on top, or by clicking them in the Grids pop-out.

### When the active grid stops existing

Phase one sends the user to "the next grid below". With relative grids that needs saying more
carefully, because the nearest grid below by height may be the top of some unrelated crate.

- If the grid that vanished was a relative grid, by being deleted or by Build on top being
  undone, the active grid becomes the grid its shape is on, if that shape still exists.
- Otherwise, and whenever a plain grid vanishes, the active grid becomes the next *plain* grid
  below where it was, or Ground. A relative grid is never chosen this way.

### Grids pop-out

Relative grids are listed with the others, in order of height. A relative grid's row shows what
it is on as well, for example "on Crate". The toolbar button and the
status bar show its name and height like any grid.

### Three phase-one rules that are relaxed

1. *No two grids share a height.* This now applies only to a height the user types for a plain
   grid, which is still refused if another plain grid has it. A relative grid may share a height
   with any grid, and so may a grid that became ordinary when its shape was deleted.
2. *No grid at 0.* Likewise this applies only to a typed height. A relative grid, or one that
   became ordinary, may be at 0.
3. *Heights are kept to 0.1 cm.* This too now applies only to a typed height. A relative grid
   takes the exact top of its shape, which may be any number, because it must never disagree
   with that top. A grid that became ordinary keeps the height it had.

Grids at the same height keep their order in the layout, as phase one already arranged.

## File format

The version becomes 4. The reader accepts 1 to 4 and the writer writes 4. A version 3 file is a
valid version 4 file with no relative grids.

```json
"grids": [
  { "id": "g_4k2m9x0p7qzt", "name": "Level 1", "height": 300 },
  { "id": "g_t0p5c2a8e1rw", "name": "Top of Crate", "height": 100, "on": "s_01hx3k9q2mzt" }
]
```

- A grid's `on` is the id of the shape it is built on. It is left out for a plain grid.
- `height` is still written for a relative grid and is still the real height. Shapes still hold
  their real `elevation`. A reader that ignores `on` still builds the correct level.

**Import checks**, each rejected with a message naming the item: an `on` that names no shape in
the file, two grids with the same `on`, and a loop (a shape on a grid that is built up from
itself).

**Import checks removed**: a repeated grid height and a height of 0 no longer reject a file,
because both can now arise honestly. For the same reason import no longer rounds grid heights
to 0.1 cm; a height is read as written.

**Import repairs**, done silently: a relative grid whose `height` is not its shape's top is set
to the top. Shapes are not moved by this; their elevations are taken as true.

## Constraints

- Same stack and structure. The settling pass is a pure function in `src/model/`, run by the
  store on every committed change, so no tool or panel can skip it.
- The pass must cost nothing noticeable for a layout with no relative grids.
- All lengths in centimeters. No new dependencies.
- The existing tests keep passing, except those that assert version 3 is written and those that
  assert a repeated or zero grid height is rejected, or a fine height rounded, on import.

## Left to the builder

- The look of the Build on top button and of a relative grid's row in the pop-out.
- Message wording.
- How the settling pass orders its work, so long as chains settle fully and a loop cannot hang.
- Store action names and file split.

## Later phase this leaves room for

- Phase three adds a per-shape origin and relative x, y, z. Nothing here uses or blocks it.

## Amended

Where relative grids are listed and managed was changed afterward by
`2026-12-04-relative-grids-in-properties-design.md`: they are no longer in the Grids pop-out and
are managed from the properties of their shape. The rules for how they behave are unchanged.
