# Building off side faces: short design

A small change on top of placing on tops (`2026-12-05-place-on-tops-design.md`). There, a side
face under the pointer in 3D counts as open floor and nothing more.

## What the user asked for

- "add so you can build off side faces; you drag along the grid as normal but the final mesh is
  rotated relative to the mesh". Asked whether that means turned to match while standing on the
  floor, or sticking out of the side like a shelf: **"mesh's face you built off of"**, read as
  the first, with the turn taken from the face pointed at rather than from the shape as a whole.

## Intent

Greyboxing angled rooms and walls is slow when every new piece has to be turned by hand to line
up. Building off the side of a shape should give a piece already square to that side.

## Behavior

- **3D, Shape tool.** When the first thing the pointer's ray meets is a **side face** of a shape
  above the open floor (a block's side, a room wall's inner or outer side), the press builds off
  that face.
- The new shape is placed and drawn **on the open floor exactly as now**: same point, same
  snapping to cells, same click or drag, same sizes.
- When it is placed, it is **turned about its own centre** so that its sides are square to the
  face built off. It turns by the least amount that does that (designer's call): against a face
  at 30 degrees it turns 30 degrees; against a face at 120 degrees it also turns 30; against a
  face square to the grid it does not turn at all. So a box drawn long across the screen stays
  long across the screen, only squared up to the face.
- The angle comes from the face pointed at, not from the shape's own rotation, so the sides of a
  hexagon or a triangle each give their own angle.
- **Before pressing**, the faint outline on the floor already shows the shape turned, and the
  status bar says so, for example "Places on Ground, turned 30° to match Wall". While dragging,
  the outline shows the turned shape too.
- A face square to the grid gives no turn, and the text says nothing about turning.
- **Lock to grid**, or Shift as it works today, turns this off with everything else: no top, no
  turn.
- One undo step, as placing is now.

## Non-goals

- Shapes sticking out of a side face, tilted or lying on their side. Shapes only turn about the
  vertical; the layout file and the Unreal side read nothing else.
- Pushing the new shape flush against the face. It is drawn where the pointer draws it, then
  turned in place.
- The 2D canvas. Seen from above, a side is a line and cannot be pointed at apart from the top
  or the floor beside it (designer's call; say if 2D should do it too).
- Turning shapes made with the Pen. The Pen is not in 3D yet.

## Anti-goals

- A shape must never be turned when the user pointed at a top or at open floor.
- The drawn size must never change because of the turn: width and depth are what was drawn.

## Approach

The 3D ray hits already carry whether a face looks up. They will also carry the face's level
direction. The plain surface function returns, for a side face, the open floor plus a turn. The
turn is worked out by a plain tested function from the face's direction. The placement is
`placeOn` with the rotation set on the new shape. Left to the builder: names and file split.
