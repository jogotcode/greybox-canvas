# Labels and Rooms: design

Feature two of Greybox Canvas. Feature one is the canvas itself
(`2026-12-03-greybox-canvas-design.md`). This document covers labels and the built-in Room label.
Floor and ceiling editing and the cut-out tool are the two features after this one and are out of
scope here, except where this design has to leave room for them.

## Intent

The app exists to greybox Unreal levels fast, so layouts can be tested for fun early. Labels are
how one edit retunes a whole level: change "tall wall" once and every tall wall follows. Room is
how a drawn outline becomes a walkable hollow space without drawing each wall by hand.

## What the user asked for, in their words

- Select a shape, click Labels, a pop-out appears, pick a label, and the properties tied to that
  label are assigned to the object.
- "Room" is the only pre-made label. It turns every face of the shape into a wall, "creating a
  hollowed out space with walls and a floor and ceiling".
- A properties menu where measurements of the selected shape can be typed, and labels added and
  removed.
- Labels are linked: the shape stays tied to its label.
- A label made from a shape carries that shape: "any other shape that takes its label becomes that
  shape". A label that "only has measurements" only affects the measurements of the object.
- "Only the room label can be layered with others for now."
- A way to add more vertices and faces to shapes. This already exists: the Edit Points tool adds a
  point on a clicked edge and Delete removes one. On a room each new point adds a wall. No new
  work is planned for it.

## Goals

- Two kinds of user label, both linked:
  - **Shape label**: an outline plus a height. A shape given it becomes that outline and height.
  - **Measurement label**: any of width, depth and height, at least one. A shape given it takes
    those values and keeps its own outline.
- The built-in Room label, which hollows a shape into walls, a floor and a ceiling.
- A Labels pop-out, opened from the properties panel, to assign, remove, create, edit and delete
  labels.
- Labels and rooms saved in the layout file in a form the future Unreal plugin can read without
  knowing what a label is.

## Non-goals

- Editing floors and ceilings on their own, and the Floors and Ceilings buttons. Next feature.
- The cut-out tool and shapes with holes. The feature after that.
- Doorways, windows, per-wall settings.
- More than one user label on a shape. Room plus one user label is the limit.
- A label library shared across layouts. Labels live in the layout they were made in.
- Placing new shapes with a label already chosen.
- The Unreal plugin.

## Anti-goals

- A label edit must never leave a shape in a broken state, such as a room whose walls overlap.
  The edit is refused whole instead.
- A labelled shape must never drift from its label. Whatever the label sets cannot be changed on
  the shape while it wears the label.
- Nothing here may slow down the plain block workflow from feature one.

## Approaches

**How linking is stored.**

1. *Write-through (chosen).* Every shape always stores its real outline and height. Assigning a
   label, or editing one, rewrites the shapes that wear it in the same undo step. The store
   refuses edits to whatever the label sets. The file holds final numbers, so the canvas, export
   and the future Unreal plugin need no label logic.
2. *Resolve on read.* Shapes store their own values and a helper computes the effective shape
   from the label each time. Every reader of a shape would have to go through the helper, and the
   Unreal plugin would have to reimplement it.
3. *Stamp.* The label sets values once and is then only a name. The user rejected this: "linked
   is how it works".

**How a room is represented.**

1. *One shape with role `room` (chosen).* The shape keeps its single outline. Walls, floor and
   ceiling are drawn from it and built from it by the Unreal side. Moving, rotating and reshaping
   a room works exactly like a block.
2. *Explode into wall blocks.* Each wall becomes its own shape. Reshaping the room afterward means
   editing many shapes, which is the opposite of fast. Ruled out.

The user handed over the how. Both choices above are the designer's calls.

## Behavior

### Labels

A label has a name and one of two bodies.

| Kind | Holds | Effect on a shape that wears it |
|---|---|---|
| Shape label | outline, height | outline replaced by the label's, height set |
| Measurement label | any of width, depth, height (at least one) | each value present is set, outline kept and scaled to fit |

- Width and depth mean the shape's own width and depth before rotation, the same numbers the
  properties panel shows.
- A shape never loses its position, rotation, elevation, name or color to a label.
- When a label changes a shape's size or outline, the shape's own top-left corner stays where it
  is in the world. This is the same rule typed sizes already follow, so a wall on the grid stays
  on the grid.
- A shape wears at most one user label. Assigning another swaps it.
- Label names are trimmed, cannot be empty, must be unique ignoring case, and cannot be "room".
- Measurements on a label are at least 1 cm.

**Linked.** Editing a label updates every shape wearing it at once, as one undo step.

**Locked.** While a shape wears a label, what the label sets cannot be changed on the shape:

| The label sets | Locked on the shape |
|---|---|
| an outline (shape label) | outline, width, depth, height. No resize handles. Edit Points refuses the shape. |
| width or depth | that value. No resize handles. Edit Points refuses the shape. The other of width and depth can still be typed. |
| height only | height only. Resize handles and Edit Points work as normal. |

Move, rotate, nudge, duplicate and delete always work. A refused action shows a short message
naming the label, for example "Outline comes from label pillar. Remove the label to edit it."
Locked fields in the panel are read-only and say which label they come from. With several shapes
selected, resize handles are already absent, so nothing changes there.

**Removing a label** from a shape leaves the shape exactly as it is and frees it.

**Deleting a label** removes it from every shape wearing it, leaving those shapes as they are. It
is one undo step and shows a message with the count.

**Duplicating** a shape copies its label and its room setting.

### Room

Room is built in. It cannot be edited, renamed or deleted, and it can sit on a shape together
with one user label.

- A room is the same box as the block it came from, hollowed out. Its outline is the outside of
  the walls. Walls grow inward by the wall thickness.
- Wall thickness defaults to 20 cm and is a typed field in the properties panel, shown only for
  rooms. Minimum 1 cm.
- The floor and ceiling are slabs inside the same box: the floor sits on the shape's elevation
  and the ceiling ends at elevation plus height. Both are as thick as the walls and cover the
  whole outline. The next feature gives them their own outlines and settings.
- The inside outline is the outline moved inward by the wall thickness with sharp corners. It
  must have the same number of points as the outline, must not cross itself, and each of its
  edges must point the same way as the edge it came from. Height must be more than twice the wall
  thickness. If any of that fails, the room is not valid.
- **Any change that would leave a room not valid is refused whole, with a message.** This covers
  turning Room on, typing a wall thickness, resizing, Edit Points, typing a size, assigning a
  label, and editing or redefining a label. If a label edit would break one room out of ten, none
  of the ten change.
- On the canvas a room is drawn as its walls in the shape's color with the inside shown as a
  clearly lighter floor area, so rooms and blocks are told apart at a glance. The ceiling is not
  drawn.
- **Rooms are containers, so they must not get in the way of what is inside them.** These are the
  designer's calls:
  - Rooms are drawn beneath blocks, and a larger room beneath a smaller one, whatever their order
    in the file. The file order is not changed. A block inside a room is always visible and
    clickable.
  - A click anywhere inside a room's outline selects the room.
  - A drag that starts on a room's walls moves the room.
  - A drag that starts on the floor of a room that is *not* selected draws a selection box, the
    same as a drag on empty canvas. This is what lets the contents of a room be box-selected and
    stops a stray drag from moving a whole building.
  - A selection box picks a room only when it reaches the room's walls. A box drawn wholly on a
    room's floor picks only what is inside it.
  - A drag that starts on the floor of a room that *is* selected moves the room.
  - A right-click on a room's floor opens the shape menu, the same as on empty canvas.
- Turning Room off makes the shape a solid block again and forgets its wall thickness.
- A measurement label on a room sets the room's outer size. It never sets wall thickness.

### Labels pop-out

The properties panel shows a Labels section whenever one or more shapes are selected:

- A chip for each label on the selection, Room first, each with a remove button. With several
  shapes selected a chip shows only for a label every selected shape wears.
- A **Labels** button that opens the pop-out beside the panel. The L key opens it too when
  something is selected. Escape or a click outside closes it. Escape with the pop-out open only
  closes the pop-out; it does not clear the selection.

The pop-out lists:

1. **Room**, marked when every selected shape is a room. Clicking it turns Room on for all
   selected shapes, or off when all already are rooms.
2. **Each user label**, marked when every selected shape wears it. Clicking assigns it to all
   selected shapes. Clicking a marked label removes it from them. Each row also has:
   - **Edit**: the row opens to show the name and the label's numbers. A shape label shows width,
     depth and height, all required; changing width or depth scales its outline. A measurement
     label shows the same three fields and any may be blank, but not all three. Enter or leaving
     a field applies it, Escape reverts it, as in the properties panel.
   - **Delete**.
   - **Redefine from this shape**, on shape labels only, when exactly one shape is selected. The
     label takes that shape's outline and height, the shape is given the label, and every other
     wearer updates. This is how a shape label's outline is changed: remove the label from one
     shape, reshape it, then redefine.
3. **New label from this shape**, when exactly one shape is selected. Asks for a name, makes a
   shape label from the shape's outline and height, and assigns it to that shape.
4. **New measurement label**. Asks for a name and up to three numbers, and assigns it to the
   selection.

Assigning to several shapes is all or nothing: if any one of them would be refused, none change
and the message says why.

Every action here that changes the layout is one undo step. Undo and redo restore labels along
with shapes.

### Properties panel

The existing panel keeps its fields. It gains the Labels section above, a wall thickness field
for rooms, and read-only display of locked fields. With several shapes selected it shows the
count, as today, plus the Labels section.

The on-canvas size text under a selected shape adds its label names, for example
`400 x 20 · room · tall wall`.

## File format

The version becomes 2. The reader accepts 1 and 2 and the writer writes 2. A version 1 file is a
valid version 2 file with no labels and no rooms. Files with a higher version are still read and
keep their number, as today.

```json
{
  "format": "greybox-layout",
  "version": 2,
  "units": "cm",
  "gridSize": 100,
  "labels": [
    { "id": "l_8k2m", "name": "tall wall", "height": 500 },
    { "id": "l_p0q7", "name": "pillar", "footprint": [[-50, -50], [50, -50], [50, 50], [-50, 50]], "height": 400 }
  ],
  "shapes": [
    {
      "id": "s_01hx3k9q2mzt",
      "role": "room",
      "room": { "wallThickness": 20 },
      "label": "l_8k2m",
      "position": [400, 300],
      "rotation": 0,
      "footprint": [[-400, -300], [400, -300], [400, 300], [-400, 300]],
      "height": 500,
      "elevation": 0,
      "color": "#8fa3bf"
    }
  ]
}
```

- `labels` is optional and defaults to empty. A label with `footprint` is a shape label and must
  also have `height`; its `width` and `depth` are not written. A label without `footprint` is a
  measurement label with any of `width`, `depth`, `height`.
- A shape's `label` is the id of a label in `labels`. It is omitted when the shape has none.
- `role` is `"block"` or `"room"`. A room has `room.wallThickness`. Other roles are still kept
  and drawn as blocks, as before.
- Shapes always hold their real, final `footprint` and `height`. A reader that ignores `labels`
  and `label` still gets the correct level. To build a room, a reader needs only `footprint`,
  `height`, `elevation` and `room.wallThickness`.
- Unknown fields on labels are preserved, as they already are on shapes and the document.

**Import checks**, each rejected with a message naming the item, in the style of the existing
ones: a label with a missing or empty name, a duplicate label id or name, a non-positive or
non-number measurement, a shape label whose outline crosses itself or has no area, a measurement
label with no values, a shape whose `label` names no label in the file, a room with a
non-positive wall thickness.

**Import repairs**, done silently:
- A room with no `room` object gets the default wall thickness.
- A shape label's outline is centred, as shape outlines already are.
- Every labelled shape is brought into line with its label, so a hand-edited file cannot load
  with a shape that disagrees with its label. The label wins.
- After that, a room that is not valid is rejected with a message naming the shape.

The browser autosave uses the same format, so an autosave from feature one loads unchanged.

## Constraints

- Same stack and structure as feature one. Geometry and label rules go in `src/model/` as plain
  tested TypeScript; the store enforces locks and room validity so no tool can bypass them.
- All lengths in centimeters. No new dependencies.
- Feature one's 121 tests keep passing, except the one assertion that the writer writes
  version 1, which becomes version 2. Behavior of unlabelled blocks does not change.

## Left to the builder

- The look of the pop-out, chips and locked fields, within the existing dark panel style.
- Exactly how light the room's inside is drawn.
- Message wording, beyond naming the label or shape involved.
- How the inward outline is computed, so long as it meets the validity rules above.
- Store action names and file split.

## Later features this leaves room for

- Floors and ceilings get their own outlines inside `room`, defaulting to the shape's outline.
- The cut-out tool adds holes to outlines. Nothing here assumes an outline can never have one,
  but nothing here implements holes either.
