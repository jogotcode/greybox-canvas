# 3D View, step four (resize and rotate handles): design

Feature four of Greybox Canvas. Step one built the 3D view (`2026-12-04-3d-view-design.md`).
Step two added selecting, moving and lifting (`2026-12-04-3d-select-move-design.md`). Step
three added placing preset shapes (`2026-12-05-3d-place-shapes-design.md`). The road to full
editing in 3D:

1. Select and move, including up and down. Built.
2. Place preset shapes on the grid being worked on. Built.
3. **Resize and rotate with handles.** This document.
4. Pen and Edit Points.

## Intent

The app exists to greybox Unreal levels fast. The user asked for everything that can be done in
2D to be possible in 3D. After step three a shape can be placed, picked up, moved and lifted in
3D, but changing its size or turning it still means going to the top-down canvas or typing
numbers. This step lets the user shape a block where they see it: push a wall out, pull a
platform taller, turn a ramp. Height is the one size the 2D canvas cannot drag at all, and in 3D
it can be seen, so it gets a handle too.

## What the user decided

- Asked how the handles should look and work, between grips on the shape's faces, the 2D frame
  laid on the floor, and an Unreal-style gizmo with mode keys: **"1: Face handles"**. A grip
  in the middle of each side face pushes that face in or out, a grip on the top face sets the
  height, and a ring around the base turns the shape.

Everything else in this document is the designer's call, made to match the 2D canvas and the
earlier 3D steps.

## Goals

- With one shape selected, drag a side face's grip to change the shape's width or depth, with
  the 2D editor's snapping.
- Drag the top face's grip to change the shape's height.
- Drag the ring around the base to turn the selection, with the 2D editor's 15 degree steps.
- See the result live in both views while dragging, and undo it in one step.

## Non-goals

- Corner grips that change width and depth at once. One face at a time.
- Resizing several shapes at once. The 2D canvas cannot either. Turning several at once is in.
- A grip on the bottom face. Moving the bottom is what the lift arrow does.
- Making the 2D canvas's own resize and rotate handles live. They still change the layout on
  release, as step one recorded.
- Snapping a face to another shape's face.
- The Pen and Edit Points in 3D. Step 4 of the road.
- Any change to the layout file.

## Anti-goals

- A drag meant to turn the camera must never resize or rotate anything.
- A resize or turn made in 3D must end in exactly the layout the same resize or turn would give
  with the 2D handles, or typed into the properties panel: the same sizes, the same snapping, the
  same refusals, one undo step.
- The 3D view must still never show something the layout does not hold. A shape being resized
  is shown as the layout has it at that moment.
- A room must never end thinner than its walls allow, nor lower than its floor and ceiling.
- A relative grid must never disagree with its shape's top, not even mid-drag.
- A click on a grip must never change the shape because the hand moved a pixel.
- Nothing here may slow the view down when nothing is selected.

## Approaches

**What the handles are** (put to the user):

1. *Grips on the shape's faces, a ring to turn (chosen by the user).* Each grip sits on the face
   it moves. Height works like width and depth.
2. *The 2D frame laid on the floor, with a grip on top for height.* Nothing new to learn, but the
   handles are small and hard to hit from a low angle.
3. *One Unreal-style gizmo with keys to switch between move, rotate and scale.* Familiar from
   Unreal, but needs mode keys, and R is already the Shape tool.

**When the layout changes** (designer's call):

1. *Live, through a gesture (chosen).* The drag changes the layout as it goes, through the same
   gesture actions step two's move and lift use, and the whole drag is one undo step. Both views
   follow the drag, and the 3D view keeps showing only what the layout holds.
2. *On release, like the 2D handles.* The view would have to show a preview the layout does not
   hold, which step one's first anti-goal forbids, or show nothing until the release, which is
   no help in 3D, where seeing the size is the point.

## Behavior

### When the grips are there

- Only with the **Select** tool, as with the lift arrow. Space and drag turns the camera, as
  everywhere.
- **The ring** is there whenever something is selected.
- **The side and top grips** are there only when exactly one shape is selected.
- A label takes away the grips for what it fixes, as it does in the properties panel: a label
  that fixes the width takes away the two grips on the faces across the width, one that fixes
  the depth the other two, one that fixes the height the top grip. A label that carries an
  outline fixes all three. The ring stays: no label fixes the rotation.

### Where the grips are

- The side grips belong to the shape's own box: its outline's bounding box in its own axes,
  turned with the shape. There is one grip in the middle of each of the box's four sides, half
  way up the shape. For a rectangle that is the middle of each wall. For any other outline it is
  the middle of the side of the box around it, and dragging it stretches the whole outline along
  that axis, as typing a width or depth does.
- The top grip is in the middle of the top face.
- The lift arrow from step two stays, standing above the top grip with a gap between them, so
  both can be grabbed.
- The ring lies flat around the selection, at the height of its lowest bottom, a little wider
  than the selection.
- Grips and ring are the same size on screen at any distance and are drawn over the shapes.
- **Grips do not crowd each other** (designer's call). On a thin shape, such as a wall 20 cm
  deep seen from above, the grips of its long faces would land on top of the top grip. So each
  side grip is pushed out from its face, along the direction the face points, just far enough
  on screen to clear the others, with a short line joining it to the middle of its face. It
  still moves that face, along the shape's own axis. On a shape big enough on screen nothing is
  pushed and every grip sits on its face.
- Looking almost straight down, the lift arrow is seen end-on and over the top grip. Height
  cannot be read from that angle by either of them (the same limit the arrow has today), so
  there a press goes to the top grip, which then does nothing until the camera is tilted.
- A grip or the ring under the pointer brightens, so it is clear what a press would grab. While
  one is under the pointer the shape's hover outline is not shown.
- A press goes to a grip first, then the ring, then the lift arrow, then the shapes.

### Dragging a side grip

- The face under the grip follows the pointer along the shape's own axis, in and out. The face
  opposite stays exactly where it is.
- The pointer is read as the point on that axis line nearest to its ray, as the lift arrow does
  for height. Where the ray runs nearly along the line and that point cannot be told, the face
  stays where it last was.
- **The size snaps as in 2D:** to whole cells of the cell size, at least one cell. Holding Alt
  sizes freely to 0.1 cm, at least 1 cm. The arithmetic is the 2D handles' own
  (`resolveResize`).
- A readout by the grip gives the size, for example "300 x 200".
- Dragging a face past the opposite one does not flip the shape; it stops at the smallest size.

### Dragging the top grip

- The top follows the pointer up and down; the bottom stays where it is.
- The pointer is read as the lift arrow's is.
- **The height snaps** to whole cells of the cell size, at least one cell. Holding Alt sizes
  freely to 0.1 cm, at least 1 cm.
- A readout gives the height, for example "Height 400 cm".
- **Anything built on top follows**, live, as it does when a height is typed.

### Dragging the ring

- The selection turns about its middle as the pointer goes round. The pointer is read where its
  ray meets the ring's plane; where it cannot meet it sensibly, the turn stays where it last was.
- **With one shape**, it turns about its own centre and its rotation snaps to 15 degree steps,
  as with the 2D rotate handle. Holding Alt turns freely to 0.1 degree.
- **With several shapes**, each ends as the 2D rotate handle would leave it for the same turn of
  the same selection. The plan works this out from the 2D tool and pins it with a test.
- A readout gives the angle, for example "45°": with one shape, its rotation; with several,
  how far the selection has been turned so far, from 0 to 360 (designer's call; the 2D canvas
  shows no readout for several).
- Turning never moves anything built on top. Relative grids follow height only.

### For every drag

- A press and release within 4 pixels is a click: it changes nothing.
- The whole drag is one undo step. A drag that ends where it began leaves no undo step.
- The 2D canvas shows the change as it happens.
- **A change the layout would refuse is not made.** A room cannot be made thinner than its walls
  allow, or lower than its floor and ceiling. The shape stops at the last size the layout took,
  and the refusal's message is shown once, as when the same size is typed.
- A drag whose release is lost, or whose window loses the keyboard, or whose view is closed,
  docked or popped out, ends as a release does at the last size taken, as step two's moves do.
- As elsewhere, keyboard shortcuts are ignored while the button is down.

### The pop-out window

Everything above works in the pop-out window as in the docked view.

## Constraints

- Every change goes through the store's existing actions: `beginGesture`, `updateShapes` with
  `transient`, and `endGesture`. The 3D view adds no second way to change the layout.
- Sizes come from the 2D handles' own functions (`resolveResize`, `resolveRotation` in
  `src/model/transform.ts`). If the several-shape turn or the height snap need a new function,
  it goes in `src/model/` and is unit tested. Do not write the 2D arithmetic a second time.
- The pointer handling goes in `src/view3d/editing.ts` beside move, lift and place, and is tested
  with the fake canvas in `editing.test.ts`: each grip, the ring, Alt, the click range, a refused
  size, a label taking grips away, a lost release, unmount.
- Grips and ring are tool marks drawn by `LevelView`, as the arrow is. They are never picked as
  shapes and never extruded.
- The existing tests keep passing unchanged.

## Left to the builder

- The look of the grips, the ring, their highlight and the readouts, within the app's style, so
  long as they cannot be mistaken for shapes and stay readable near the view's edges.
- The size of the gap between the top grip and the lift arrow.
- The exact sizes on screen.
- The pointer's look over a grip.
- File split and names.

## Later steps this leaves room for

- Step 4, the Pen and Edit Points, can show its points with the same kind of grip.
- Corner grips, and resizing several shapes at once, can be added later without undoing
  anything here.
