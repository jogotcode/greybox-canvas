# Grid Layers, phase one: design

Feature three of Greybox Canvas. Features one and two are the canvas
(`2026-12-03-greybox-canvas-design.md`) and labels and rooms
(`2026-12-04-labels-and-rooms-design.md`). The user described Grid Layers in three phases. This
document covers phase one only. Phases two and three are out of scope except where this design
must leave room for them.

## Intent

The app exists to greybox Unreal levels fast. Until now everything is drawn on one plane, and a
second storey means typing an elevation on every shape. Grid layers let the user build a level
storey by storey: pick a height, draw on it, switch to the next.

## What the user asked for, in their words

- "the user can create new grid planes to build on at different heights and there's a pop out
  menu for them to switch between grids".
- While working on one grid: "hide all above the active and dim one level below active and hide
  anything below that".
- Shapes are linked to their grid: when a grid's height changes, the shapes on it move with it.

The later phases, for context only:

- Phase two: select an object, pick its top face, and a relative grid is created at that face's
  height for objects placed on it.
- Phase three: each object's properties show x, y, z relative to where it was first placed, a
  button sets the current location as the new origin, and a value shows its world position.

## Goals

- Named grids at different heights, with Ground at 0 always present.
- One active grid at a time. New shapes land on it, at its height.
- The canvas shows the active grid's shapes, the next grid down dimmed, and nothing else.
- A Grids pop-out to switch, add, edit and delete grids.
- Changing a grid's height moves everything on it.
- Grids saved in the layout file without changing what a shape's numbers mean.

## Non-goals

- Relative grids made from an object's top face. Phase two.
- Per-object origins and relative x, y, z. Phase three.
- A 3D or side view.
- Showing more than one dimmed level, or per-grid show, hide and lock switches.
- A different grid cell size per grid. The cell size stays one setting for the layout.
- Copying shapes between grids. Shapes can be moved to another grid, not copied to one.
- Floor and ceiling editing and the cut-out tool, which move to after Grid Layers.

## Anti-goals

- A shape that is hidden or dimmed must never be changed by something done on the canvas: not
  by a click, a drag, a selection box, the Delete key, nudging or duplicating.
- Export must always contain every shape on every grid, whatever is on screen.
- Switching grids must feel instant. It is the most frequent action in this feature.
- Plain single-grid use must not change. In a layout with no extra grids, the canvas and every
  shape behave exactly as they do today. The new controls (the Grids button, the grid readout in
  the status bar and the Grid dropdown) are always shown, even with only Ground.

## Approaches

**How a shape is tied to its grid.**

1. *Stored link, real elevation written through (chosen).* A shape stores the id of its grid and
   still stores its real elevation above the ground. Changing a grid's height rewrites the
   elevation of every shape on it in the same undo step. The canvas, export and the future Unreal
   plugin need no grid logic to know where a shape is. This is the same idea labels use.
2. *Membership worked out from elevation.* A shape belongs to the nearest grid at or below its
   elevation, with nothing stored. Typing an elevation would silently move a shape to another
   grid, and "shapes follow their grid" has no clear meaning when two grids swap order.
3. *Elevation stored relative to the grid.* Shapes store only their offset above their grid.
   Every reader, including the Unreal plugin, would have to add the grid's height to find a
   shape.

The user chose linked over fixed. The storage choice above is the designer's call.

## Behavior

### Grids

- A grid has a name and a height in centimeters above the ground.
- **Ground** is built in: height 0, always present, cannot be renamed, moved or deleted. A
  layout with no other grids has only Ground.
- Heights may be negative, for basements. No two grids may share a height, and none may be at
  0, which is Ground's. Heights are kept to 0.1 cm.
- Grids are ordered by height. The ordering code breaks a tie by the grids' order in the layout,
  although phase one never lets a tie happen, so that phase two can relax the rule.
- Names are trimmed, cannot be empty, must be unique ignoring case, and cannot be "ground".
- Every shape is on exactly one grid. A shape made before this feature is on Ground.

### The active grid

- Exactly one grid is active. It starts as Ground.
- A shape placed with the Shape tool or the Pen goes on the active grid, with its elevation set
  to the grid's height.
- The active grid is saved with the layout and restored on reload, like the grid cell size. It is
  a view setting, not part of undo history.
- If the active grid stops existing, because it was deleted or an undo removed it, the active
  grid becomes the next grid below it, or Ground.

### What the canvas shows

"Below" and "above" mean by height.

| Shapes on | Shown as |
|---|---|
| the active grid | normal, fully editable |
| the next grid below the active one | dimmed |
| any other grid | not drawn |

- Dimmed shapes are for reference only. They cannot be clicked, dragged, box-selected or edited
  with Edit Points, and presses pass through them to the canvas.
- Dimmed shapes are drawn beneath every shape of the active grid. Dimmed rooms still look like
  rooms.
- Switching grids removes from the selection any shape that is not on the new active grid, and
  abandons a Pen outline in progress.
- The status bar shows the active grid's name and height.
- Labels are not affected by grids. Editing a label still changes every shape wearing it, on
  every grid, shown or not.

### Linked heights

- Changing a grid's height moves every shape on it up or down by the same amount, as one undo
  step. A shape that sat 50 cm above its grid still sits 50 cm above it.
- The Elevation box in the properties panel keeps its meaning: the shape's real height above the
  ground. Typing a value moves that one shape and leaves it on its grid, so a shape can sit above
  or below its own grid, like a shelf.
- Moving a shape to another grid keeps its height above its grid: a shape 50 cm above the old
  grid ends up 50 cm above the new one.
- Duplicating a shape puts the copy on the same grid.

### Grids pop-out

A **Grids** button in the toolbar shows the active grid's name and height and opens the pop-out.
The G key opens it too. Escape or a click outside closes it.

The pop-out lists every grid, highest first, with Ground in its place by height. Each row shows
the name, the height, and how many shapes are on it. The active grid is marked.

- **Click a row** to make that grid active. The pop-out closes.
- **Edit**, on every row but Ground: the row opens to show the name and height. Enter or leaving
  a box applies it, Escape reverts it, as elsewhere. The pop-out stays open.
- **Delete**, on every row but Ground: removes the grid and every shape on it, as one undo step,
  with a message saying how many shapes went. The pop-out stays open.
- **New grid**: a name box and a height box, already filled in so one press of Enter makes a
  grid. The name defaults to "Level N", using the lowest N not taken. The height defaults to 300
  cm above the highest grid. The new grid becomes active and the pop-out closes.

A refused action, such as a height another grid already has, changes nothing and shows a message
saying why.

**Page Up** and **Page Down** make the next grid above or below active, without opening the
pop-out. At the top or bottom they do nothing.

While the Grids pop-out is open, shortcuts behave as they do while the Labels pop-out is open:
only undo, redo and Escape work.

### Properties panel

- A **Grid** dropdown, shown for one selected shape or several, lists every grid. Choosing one
  moves the selected shapes to it, as one undo step. They then vanish from the canvas or dim,
  according to the table above, and leave the selection.
- With several shapes selected the dropdown shows their grid. They are always on the same grid,
  because only the active grid's shapes can be selected.

### Undo

Making, editing and deleting a grid, and moving shapes between grids, are each one undo step.
Undo and redo restore grids along with shapes. An undo may change shapes on a grid that is not
shown; nothing special happens on screen in that case.

## File format

The version becomes 3. The reader accepts 1, 2 and 3 and the writer writes 3. A version 2 file
is a valid version 3 file with only Ground.

```json
{
  "format": "greybox-layout",
  "version": 3,
  "units": "cm",
  "gridSize": 100,
  "grids": [
    { "id": "g_4k2m9x0p7qzt", "name": "Level 1", "height": 300 },
    { "id": "g_b7c1d5f3h8jw", "name": "Roof", "height": 600 }
  ],
  "activeGrid": "g_4k2m9x0p7qzt",
  "shapes": [
    {
      "id": "s_01hx3k9q2mzt",
      "role": "block",
      "grid": "g_4k2m9x0p7qzt",
      "position": [400, 10],
      "rotation": 0,
      "footprint": [[-400, -10], [400, -10], [400, 10], [-400, 10]],
      "height": 300,
      "elevation": 300,
      "color": "#8fa3bf"
    }
  ]
}
```

- `grids` lists the grids other than Ground and is left out when there are none.
- A shape's `grid` is the id of its grid. It is left out for a shape on Ground.
- `activeGrid` is the id of the active grid. It is left out when Ground is active.
- `elevation` keeps its meaning: the real height of the shape's bottom above the ground. A
  reader that ignores `grids`, `grid` and `activeGrid` still builds the correct level.
- Unknown fields on a grid are preserved, as they are on shapes, labels and the document.

**Import checks**, each rejected with a message naming the item: a grid with a missing or empty
name, a name of "ground", a repeated grid id or name, a height that is not a number, a height
of 0, a height another grid has, a shape whose `grid` names no grid in the file.

**Import repairs**, done silently: an `activeGrid` that names no grid becomes Ground. A grid
height finer than 0.1 cm is rounded to 0.1 cm before the checks above are made.

Elevations are not changed on import. A shape may sit at any height relative to its grid.

## Constraints

- Same stack and structure as before. Grid rules go in `src/model/` as plain tested TypeScript.
  The store owns the active grid and the rewriting of elevations.
- The store is the place that keeps hidden and dimmed shapes safe: selection may only ever hold
  shapes on the active grid, so every action that works on the selection is safe by construction.
- That alone is not enough on the canvas. Every canvas path that looks through all shapes for a
  hit must look only at the active grid's shapes: the room-under-the-pointer lookups in the Select
  and Edit Points tools, the selection box, and the room-floor check for the right-click menu.
  A hidden or dimmed room under the pointer must never take a press.
- All lengths in centimeters. No new dependencies.
- The existing 228 tests keep passing, except the assertions that the writer writes version 2.

## Left to the builder

- The look of the Grids button, the pop-out and the dimmed level, within the existing dark style.
  Dimmed shapes must be clearly fainter than active ones and clearly still visible.
- Message wording.
- Whether the pop-out shares code with the Labels pop-out.
- Store action names and file split.

## Later phases this leaves room for

- Phase two adds grids whose height comes from a shape's top face. A grid can gain an optional
  link to a shape. Such a grid will often share a height with an ordinary one (a 300 cm wall on
  Ground tops out exactly where "Level 1" sits), so phase two will have to relax the
  one-grid-per-height rule and say how such grids fit the "next grid below" rule. The stable
  ordering above is there for that.
- Phase three adds a per-shape origin. Nothing here uses or blocks it.
