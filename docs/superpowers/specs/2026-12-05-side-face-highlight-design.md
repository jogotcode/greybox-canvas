# Side face highlight: short design

A small change on top of building off side faces (`2026-12-05-build-off-sides-design.md`).

## What the user asked for

"when gonna create a shape off a side face create a second indicator to show the face is what's
being used for the shape".

## Intent

When building off a side, the outline on the floor shows the new shape, but not which face it is
being built against. On a thin wall, or a room with an inside and an outside face 20 cm apart,
the user should see at a glance which face the piece will sit against before pressing.

## Behavior

- In the 3D view, with the Shape tool, while the pointer is over a side face that a press would
  build off, that **face is outlined**: a rectangle around the whole face, from the end of the
  edge to the other end, and from the shape's bottom to its top.
- It is drawn in the accent color, over the shapes in front, as the lift arrow and the floor
  outline are, so it is never hidden. It is a line only, not a filled face (designer's call: a
  fill would hide the grid material of the face).
- It stays while the drag is held, on the face the press built off, and goes on release.
- It goes when the pointer is not over a side face, with Shift or Lock to grid, when the tool
  changes, and when the pointer leaves the view.
- The floor outline of the new shape is unchanged; the two show together.

## Non-goals

- Highlighting a top that a shape is placed on. Not asked for.
- The 2D canvas, where sides cannot be pointed at.

## Approach

`LevelView` gets a second tool mark, drawn like the first (a closed line, no depth test, never
picked), given as four points in 3D. `editing.ts` works out the face's four corners from the
`FaceEdge` and the shape's elevation and height, and sets or clears it wherever it sets or clears
the floor outline. Tested with the fake view in `editing.test.ts`: shown over a side, the right
corners, kept during the drag, cleared on release, with Shift, and over a top.
