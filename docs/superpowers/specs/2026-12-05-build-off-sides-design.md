# Building off side faces: short design

A small change on top of placing on tops (`2026-12-05-place-on-tops-design.md`). There, a side
face under the pointer in 3D counts as open floor and nothing more.

## What the user asked for

- "add so you can build off side faces; you drag along the grid as normal but the final mesh is
  rotated relative to the mesh". Asked whether that means turned to match while standing on the
  floor, or sticking out of the side like a shelf: **"mesh's face you built off of"**, read as
  the first, with the turn taken from the face pointed at rather than from the shape as a whole.
- Then: **"if you draw on an angled surface the start should be flush against that surface and
  be as long as and as deep as what you dragged"**.

## Intent

Greyboxing angled rooms and walls is slow when every new piece has to be turned by hand and
nudged up against the wall. Building off the side of a shape should give a piece that is already
square to that side, against it, and the size that was dragged.

## Behavior

### When it applies

- **3D, Shape tool.** When the first thing the pointer's ray meets is a **side face** of a shape
  above the open floor (a block's side, a room wall's outer side or inner side), the press
  builds off that face.
- **Lock to grid**, or Shift as it works today, turns this off with everything else: no top, no
  side, no turn.
- The new shape stands on the open floor, at the open floor's height, as a press over open floor
  does now.

### Drawing off a face

The drag is measured against the face, not against the grid:

- **The start is flush against the face.** The shape's back edge lies on the face, starting at
  the point along the face that was pressed.
- **Length** is how far the drag goes **along** the face, either way along it.
- **Depth** is how far the drag goes **away from** the face. Dragging into the shape instead of
  away from it gives the smallest depth.
- **Snapping** follows the cell size, measured along and away from the face: the length and the
  depth are whole cells, at least one; the start moves along the face in whole cells from the
  face's end corner, so pieces built along one wall line up with each other. Holding Alt sizes
  freely to 0.1 cm and places the start where it was pressed (designer's call).
- **A click** places the preset at the default 100 × 100 cm, flush against the face from the
  pressed point.
- The preset's outline is fitted to that length and depth with its **bottom edge, as drawn in
  the shape list, against the face**, so a triangle's point faces away from the wall.
- The face's angle comes from the face pointed at, not from the shape's own rotation, so each
  side of a hexagon gives its own angle.

### The rotation it is given

- The finished shape is exactly the drawn one. Its rotation is the face's angle brought to the
  smallest turn, between −45 and 45 degrees, with its width and depth swapped where that turn
  calls for it (designer's call). So against a face square to the grid the rotation is 0, and
  against a wall at 120 degrees it is 30. The shape in the level is the same either way; this
  only keeps the numbers in the properties panel small.

### Seeing it first

- Before pressing, the faint outline on the floor shows a default-size shape flush against the
  face at the pressed point, already turned.
- While dragging, the outline and the size readout show the shape being drawn: its length along
  the face by its depth away from it, for example "300 x 200".
- The status bar says where it goes, for example "Places on Ground, against Wall".
- One undo step, as placing is now.

## Non-goals

- Shapes sticking out of a side face, tilted or lying on their side. Shapes only turn about the
  vertical; the layout file and the Unreal side read nothing else.
- The 2D canvas. Seen from above, a side is a line and cannot be pointed at apart from the top
  or the floor beside it (designer's call; say if 2D should do it too).
- Curved faces. A circle is drawn as sixteen flat sides, and each counts as its own face.
- The Pen. It is not in 3D yet.

## Anti-goals

- A shape must never be turned or pushed against a face when the user pointed at a top or at
  open floor.
- The shape placed must be exactly the outline shown while dragging.
- The back edge must lie on the face: no gap and no overlap, whatever the face's angle.

## Approach

The 3D ray hits already say whether a face looks up. They will also give the face's level
outward direction. A plain tested function finds the edge of the shape's outline (or of a room's
inner floor, for an inner wall) that the face stands on, from the hit point and that direction.
Another plain tested function turns the press point, the current point, the edge, the preset, the
cell size and Alt into the new shape's position, rotation and outline, as `placementBetween`
does for a normal draw. The placement goes through `placeOn` onto the open floor, with that
rotation, so it is one undo step. Left to the builder: names and file split.

## Amended, 2026-12-06

The user, trying it: "if I try to create an object on a side face I want that new object to be on
the same grid as the face I'm working off of ... the new object should be on the same plane as the
face's object". So the new shape no longer stands on the open floor: it goes on the grid of the
shape built off, level with that shape's bottom (its elevation above that grid kept), and the
grid being worked on switches to that grid, as placing on a top does. A side face is used even
where the open floor is out of reach. They also could not see the face marker, a one-pixel line
on the shape's own edges; the face now also gets a see-through accent fill.
