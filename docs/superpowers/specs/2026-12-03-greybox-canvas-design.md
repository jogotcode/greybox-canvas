# Greybox Canvas — Feature One Design

Date: 2026-12-03
Status: draft, awaiting approval

## Intent

A web application for sketching level layouts that an Unreal Engine project
will later read and turn into a playable greybox level. The whole point is
speed: drawing a layout on the web must be faster and more fun than dragging
cubes around in the Unreal editor, so a layout idea can be tested in minutes.

Features are built one at a time. This document covers feature one only:
the drawing canvas with primitive shapes. Later features (a labeling system
that says whether a shape is a solid block or a room, doorways, the Unreal
plugin, a 3D preview, a local library of layouts, and whatever else comes
up) are out of scope here, but the layout file format is shaped now so they
slot in without breaking saved layouts.

## What a shape is

Every shape on the canvas is a flat polygon in the top-down plane, drawn in
centimeters, with a height. For feature one every shape is treated as a
**solid block**: a volume the player cannot walk through. A later labeling
feature will let a shape be marked as a room instead. The file format
carries a `role` field now, always `"block"` in feature one, so that
feature does not need a format change.

Each shape has:

- a footprint: a closed polygon, in centimeters, in the shape's own local
  space (see Transform below)
- a position: where the shape's local origin sits on the canvas, in cm
- a rotation: degrees, clockwise as seen on screen, default 0
- a height, default 300 cm
- a base elevation (how far above the ground its bottom sits), default 0 cm
- a role, `"block"` for now
- an optional name
- a display color (cosmetic, chosen from a small palette)

Height and base elevation exist from day one even though feature one is a
flat editor, because raised platforms are the first thing a greybox needs
after walls.

### Transform

A shape's footprint is stored in local coordinates, centred on its own
origin. Its place in the world is position plus rotation. This keeps
rectangle detection and resize handles working on rotated shapes, lets the
inspector show a plain angle, and gives the future Unreal plugin a
transform it can apply directly. World coordinates of a vertex are
`rotate(local, rotation) + position`.

## Goals

- Place preset primitive shapes on a grid, from a pop-up menu, fast.
- Draw custom shapes with a pen tool.
- Adjust any shape's individual vertices with a dedicated tool.
- Rotate shapes.
- Everything is in Unreal's units: 1 unit = 1 cm. What you draw is the size
  it will be in the level, and the editor never hides that from you.
- Move, resize, duplicate and delete shapes with as few clicks as possible.
- Layouts survive a browser refresh and can be exported as a file.

## Non-goals (for feature one)

- The Unreal plugin and any live link to the editor.
- The labeling system (block vs room) beyond reserving the field.
- Doorways, windows, stairs or any cut-outs.
- A 3D view.
- Multiple floors or layers.
- A library of several saved layouts. One layout lives in the browser at a
  time; export keeps a copy. The library is a natural feature two.
- Accounts, cloud storage, sharing or multi-user editing.
- Textures, materials, lighting, or anything to do with how it looks in game.

## Anti-goals

These would make it a failure even if it technically worked:

- Sluggishness. If placing or moving a shape has visible lag, or the page
  takes more than a moment to load, the tool has lost to the Unreal editor.
- Measurement drift. A shape that reads 400 x 300 on the web must be exactly
  400 x 300 cm in Unreal. No implicit scaling, no rounding surprises.
- A heavy, precise CAD feel. This is a sketchpad for blockouts, not an
  architecture package.

## Constraints

- Runs in a desktop browser. No install. For now it runs from a local dev
  server on the author's machine and also produces a static production
  build; where that build is hosted is a later decision.
- Units are centimeters throughout: in the data model, the file format, the
  UI labels, and the grid.
- Grid cell sizes match Unreal's standard snap steps: 10, 25, 50, 100 cm,
  default 100.
- Coordinate convention, fixed now so the plugin can rely on it later:
  canvas +x is Unreal +X, canvas +y (down on screen) is Unreal +Y, elevation
  and height are along Unreal +Z. Rotation is in degrees, positive
  clockwise on screen, which is positive yaw about +Z in Unreal's
  left-handed frame. Origin is the grid origin. Stored numbers are plain
  centimeters and degrees with nothing else baked in.

## Approaches considered

1. **Plain canvas, no libraries.** One page of TypeScript drawing on a 2D
   canvas. Smallest possible. Rejected because selection handles, hit
   testing, drag, resize and rotate would all be hand-written, and that is
   exactly the part that decides whether a drawing tool feels good.

2. **2D canvas library on a small app shell.** Vite + React + TypeScript,
   with Konva for the canvas. Konva provides drag, transform handles
   (including rotation), hit testing and layering; snapping hooks in
   cleanly. **Chosen.** It gets the drag, resize and rotate feel right with
   the least custom code, loads instantly, and does not block a later 3D
   view.

3. **3D engine viewed top-down.** Three.js with an orthographic camera.
   Rejected: a 3D engine is a poor 2D drawing tool (selection, snapping and
   polygon editing all get harder), and the Unreal editor already is the 3D
   preview.

The user handed the "how" to the designer; option 2 is the designer's call.

## Decided design

### Canvas

- An infinite, pannable, zoomable top-down plane with a dotted or lined
  grid. Pan with middle-drag or space+drag; zoom with the wheel around the
  cursor.
- Grid size selector in the toolbar: 10 / 25 / 50 / 100 cm. Major lines
  every 10 cells so distances read at a glance.
- A small readout shows cursor position in cm and the current grid size.
- Snapping is on by default for placing, moving, resizing, rotating, pen
  points and vertex edits. Holding Alt during an action disables snapping
  for that action. Positions snap to the grid; rotation snaps to 15 degree
  steps.

### Tools

Four tools, switchable from the toolbar and by keyboard. The toolbar order
is Select, Shape, Pen, Edit Points, so Edit Points sits beside Pen.

**Select (V).** Click to select a shape, shift-click to add, drag on empty
canvas for a marquee. Drag a shape to move it. A selected shape shows a
transform frame: corner and edge handles resize it, a rotate handle above
it rotates it. Resizing scales the local footprint along the shape's own
axes, so a rotated rectangle still resizes along its own edges. Delete /
Backspace removes, Ctrl+D duplicates offset by one grid cell, Ctrl+Z /
Ctrl+Shift+Z undo and redo. Arrow keys nudge by one grid cell.

**Shape (R).** Opens the shape pop-up (also opened by right-clicking empty
canvas). Picking a preset then click-dragging on the canvas places it,
sized by the drag and snapped to the grid. A single click without dragging
places the preset at a default size of 100 x 100 cm. Presets:

- Rectangle
- Square (locked aspect)
- Triangle (equilateral)
- Right triangle
- Pentagon
- Hexagon
- Octagon
- Circle (stored as a 16-sided polygon so the file stays polygon-only)

Every preset is a polygon generator, so more are cheap to add. Regular
polygons are sized to fit the dragged bounding box.

**Pen (P).** Click to place vertices; the next segment previews from the
last vertex to the cursor. Click the first vertex, press Enter, or
double-click to close the polygon. Escape cancels. Points snap to the grid
unless Alt is held. Self-intersecting polygons are rejected with a brief
message. Designer's call: click-to-place vertices rather than a dragged
freehand stroke, because a stroke produces hundreds of points that need
simplification and never land on the grid. If clicking feels slow, a
dragged stroke simplified to grid points is a follow-on.

**Edit Points (A).** Click a shape to show its vertices as draggable
points. Drag a vertex to move it (snapped unless Alt). Click on an edge to
insert a vertex there. Select a vertex and press Delete to remove it,
refused if that would leave fewer than three. Works on every shape,
preset or pen-drawn; a preset that has been vertex-edited is just a
polygon from then on. Vertex edits that would make the polygon
self-intersecting are refused.

Rectangle detection: a shape whose local footprint is an axis-aligned
four-point rectangle gets width and depth fields in the inspector and
aspect-aware resize handles. Any other shape resizes as a whole.

### Shape properties

Selecting a shape shows a small inspector panel with name, rotation,
height, base elevation, and color. Width and depth appear for rectangles
and are editable (typing a number resizes the shape). All lengths are
labelled cm and rotation in degrees.

While drawing, resizing or rotating, the shape's dimensions (and angle
while rotating) are drawn next to it.

### Visual language

Shapes are flat filled polygons with a solid outline. Selected shapes get
a highlighted outline, a transform frame and handles. Nothing is drawn in
3D. Exact colors, fonts and spacing are left to the builder, within the
"fast sketchpad" feel.

### Persistence and file format

- The current layout autosaves to the browser's local storage on every
  change, so a refresh loses nothing.
- Export downloads a JSON file; Import loads one, replacing the current
  layout after confirmation.
- New layout clears the canvas after confirmation.

File format, version 1:

```json
{
  "format": "greybox-layout",
  "version": 1,
  "units": "cm",
  "gridSize": 100,
  "shapes": [
    {
      "id": "s_01HX...",
      "name": "north wall",
      "role": "block",
      "position": [400, 10],
      "rotation": 0,
      "footprint": [[-400, -10], [400, -10], [400, 10], [-400, 10]],
      "height": 300,
      "elevation": 0,
      "color": "#8fa3bf"
    }
  ]
}
```

Rules:

- Every shape is stored as a polygon, even presets. Rectangles are
  four-point polygons.
- Footprint coordinates are local to the shape, centred on its origin.
  `position` and `rotation` place it in the world.
- Coordinates are centimeters as numbers; they are snapped when placed but
  not required to be on any grid when loaded.
- Footprint winding is normalised to clockwise (as seen on screen, y down)
  on save.
- `role` is `"block"` in every file feature one writes. Readers must accept
  other values later.
- Unknown fields are preserved on import so a newer file loaded into an
  older editor is not silently stripped.

### Technology

- Vite, React 18+, TypeScript.
- Konva via react-konva for the canvas.
- A small state store (zustand or equivalent) holding the layout document
  plus undo/redo history.
- No backend. No other runtime dependencies without a reason.

## Designer's calls made during review

- Rotation is stored as a transform (position + rotation + local footprint)
  rather than baked into world coordinates, so rotated rectangles keep
  their resize handles and width/depth fields.
- One layout at a time in the browser; a library of saved layouts is a
  later feature.
- Runs from a local dev server for now, with a static build; hosting is
  deferred.
- `role` is reserved in the format now so the later labeling feature does
  not bump the version.

## Left to the builder

- Visual styling, icons and exact layout of toolbar, pop-up and inspector.
- Undo history depth and how history is batched during a drag.
- How the shape pop-up is positioned and dismissed.
- Zoom limits and how grid density thins out when zoomed far out.
- Where a shape's local origin sits (centroid vs bounding-box centre) as
  long as it is consistent and documented in code.
- Test approach: unit tests for geometry (snapping, polygon validity,
  rectangle detection, transform math, file round-trip) at minimum; UI
  tests at the builder's discretion.
- Project scaffolding, folder layout, and tooling (linter, formatter).
