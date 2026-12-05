# 3D View, step three (place preset shapes): design

Feature four of Greybox Canvas. Step one built the 3D view (`2026-12-04-3d-view-design.md`).
Step two added selecting, moving and lifting in it (`2026-12-04-3d-select-move-design.md`), and
set out the road to full editing in 3D:

1. Select and move, including up and down. Built.
2. **Place preset shapes on the grid being worked on.** This document.
3. Resize and rotate with handles.
4. Pen and Edit Points.

## Intent

The app exists to greybox Unreal levels fast. The user asked for everything that can be done in
2D to be possible in 3D. After step two a shape can be picked up and moved where it is seen,
but a new one still has to be drawn on the top-down canvas. This step lets the user keep
blocking out a level without leaving the 3D view: pick a shape, draw it on the floor they are
looking at.

## What the user decided

- Asked what a left-drag should do in 3D while the Shape tool is active, given that a left-drag
  there turns the camera today: **"1: Space to orbit"**. A drag draws the shape, and holding
  Space gives the drag back to the camera, the rule the 2D canvas already has for panning.

Everything else in this document is the designer's call, made to match the 2D Shape tool.

## Goals

- With the Shape tool active, a click in the 3D view places the chosen preset at the default
  size, and a drag draws it to the size of the drag.
- The shape lands on the grid being worked on, exactly where the same click or drag on the 2D
  canvas would put it.
- The user can see where a shape will land before pressing, and how big it is while drawing.
- The preset can be chosen without leaving the 3D view, including in the pop-out window.
- The camera stays reachable while placing: Space and drag turns it.

## Non-goals

- Setting a new shape's height by dragging. It gets the default height, as in 2D. Step 3 of the
  road brings handles.
- Placing onto the top of whatever shape is under the pointer. A shape always lands on the grid
  being worked on. To build on top of something, Build on top (T) makes that the grid being
  worked on, as today.
- Showing the outline being drawn on the 2D canvas as well. The 2D canvas shows the shape when
  it is placed.
- The Pen, Edit Points, resizing and rotating in 3D. Later steps.
- Any change to the layout file.

## Anti-goals

- A shape placed in 3D must be exactly the shape the same click or drag would give in 2D: the
  same snapping, the same sizes, the same grid, one undo step.
- A press meant to place must never turn the camera, and a drag meant to turn the camera
  (Space held, or the right or middle button) must never place anything.
- A click must never turn into a tiny drawn shape because the hand moved a pixel.
- A press whose release is lost must place nothing and leave nothing stuck.
- The 3D view must still never show a shape the layout does not hold. The outline being drawn
  is a tool mark, like the lift arrow, and must not look like a shape.
- Nothing here may slow the view down when the Shape tool is not in use.

## Approaches

**What a left-drag does with the Shape tool** (put to the user):

1. *Drag draws, Space and drag turns the camera (chosen by the user).* The 2D rule.
2. *Click places, drag still turns the camera.* Looking around is unchanged, but every shape
   lands at the default size and has to be resized afterwards.
3. *Drag draws only when it starts on the visible plane of the active grid.* No extra key, but
   the plane fills most of the view, so which of the two happens is hard to predict.

**Where the pointer's point on the floor comes from** (designer's call):

1. *The level plane of the grid being worked on (chosen).* The pointer's ray is met with the
   plane at that grid's height, using the function step two already has, and the point goes to
   the 2D tool's own placing arithmetic. Shapes in front of the plane are ignored.
2. *The surface under the pointer.* A press on top of a crate would place on the crate. It reads
   well, but it means making or switching relative grids from a click, and a shape could land on
   a grid the user is not working on. It can be added later without undoing anything here.

## Behavior

### The Shape tool in the 3D view

The tool picked in the toolbar is shared by both views. Step two taught the 3D view the Select
tool. This step teaches it the Shape tool. With the Pen or Edit Points active the 3D view is
still only for looking, and a click on a shape still shows the message that points to Select.

### Before pressing

- While the Shape tool is active and the pointer is over the 3D view, a faint outline on the
  grid being worked on shows what a click there would place: the chosen preset at the default
  size, on the cell corner under the pointer.
- The point under the pointer is where its ray meets that grid's plane. Shapes standing in
  front do not block it.
- Where the ray does not meet the plane sensibly (above the horizon, or nearly level with the
  plane, the same limits a sideways move has), no outline is shown and a click places nothing.
  A drag that starts there does nothing either: with the Shape tool, only Space and drag turns
  the camera with the left button, so what a left-drag does never depends on where it starts.
- The step-two hover outline around shapes is not shown with the Shape tool, since a click does
  not pick.

### Clicking

- A click places the chosen preset at the default size (100 by 100 cm), with its corner on the
  cell corner under the pointer, as in 2D.
- A press and release within 4 pixels is always a click, however far away the floor is.

### Dragging

- Pressing and dragging draws the preset to fit the box between the point pressed and the point
  under the pointer. Both ends snap to the cell size, each side is at least one cell, and
  presets with a locked shape (the square) keep it. Holding Alt draws freely. This is the 2D
  tool's arithmetic, unchanged.
- A drag that has left the 4 pixel click range but has covered less than one cell in both
  directions still places the default-size shape, as in 2D.
- While dragging, the outline of the shape being drawn lies on the grid, and a readout beside
  it gives its size, for example "300 x 200".
- If the pointer goes where the plane cannot be met sensibly, the outline stays as it last was.
  Releasing there places what the outline shows.
- Releasing places the shape. Nothing is in the layout before the release, so the whole
  placement is one undo step.
- The camera does not move during the drag.

### What is placed

- The same thing the 2D tool places: a block with the preset's outline, the default height
  (300 cm) and color, named after the preset, standing on the grid being worked on.
- It becomes the selection. The tool stays active, so several can be placed in a row.
- The lift arrow is not shown while the Shape tool is active, as today. Pressing V gives the
  arrow for the shape just placed.

### The camera while placing

- **Holding Space, a left-drag turns the camera.** This holds for every tool, so with Select,
  Space and drag over a selected shape turns the camera too, not the shape.
- Right-drag and middle-drag pan and the wheel zooms, as always. They never place.
- Space is read in whichever window the 3D view is in, docked or popped out. It must not
  press a focused button or tick the Ceilings box while it is being held for the camera over
  the view.

### Choosing the preset

- The 3D view's header gets a **shape button** showing the chosen preset. It opens the same
  list of presets the toolbar has. Picking one chooses it and switches to the Shape tool, as
  the toolbar's list does. It works docked and in the pop-out window.
- The R key picks the Shape tool, and now does so in the pop-out window as well. P and A still
  do nothing there.
- Escape goes back to the Select tool, as in 2D.

### When a draw is interrupted

- If the release is lost (the left button is seen to be up, the window loses focus, the
  pointer is cancelled), or the view is closed, docked or popped out mid-draw, nothing is
  placed, the outline goes, and the camera works again.
- Pressing another mouse button during a draw abandons it the same way.
- As elsewhere, keyboard shortcuts are ignored while the button is down.

### While a menu is open

A press in the pop-out window while the Labels or Grids menu is open in the main window closes
the menu and does nothing else, as in step two.

## Constraints

- A shape is placed through the store's existing `addShape`, which already puts it on the grid
  being worked on and selects it. The 3D view adds no second way to add a shape.
- The click-or-drag decision past the pixel range, the snapping and the sizes come from the
  functions the 2D Shape tool uses (`isClickDrag`, `placementFromClick`, `placementFromDrag`,
  `maybeSnapPoint`). If that logic has to be gathered into one function so both views call it,
  do that; do not write it twice.
- The pointer handling goes in `src/view3d/editing.ts` beside select and move, and is tested
  the same way, with the fake canvas in `editing.test.ts`: click, drag, Alt, Space, the click
  range, a lost release, another button, unmount.
- The outlines are drawn by the 3D view as tool marks, as the arrow is. They are not shapes and
  are never picked.
- The existing tests keep passing unchanged, except the one shortcut test that expects R to do
  nothing in the pop-out window, which drops R from its list of keys.

## Left to the builder

- The look of the two outlines and the readout, within the app's style, so long as they cannot
  be mistaken for a placed shape. The readout must stay readable near the edges of the view
  (the lift readout is cut off at the right edge today; fix that with the same code if it is
  the same code).
- How Space is tracked and shared between the 2D canvas, the docked view and the pop-out.
- The pointer's look over the view with the Shape tool.
- Where the shape button sits in the header, and how the list is shown in the pop-out window.
- File split and names.

## Later steps this leaves room for

- Step 3, resize and rotate handles, can add a height handle to a shape just placed.
- Placing on the surface under the pointer can be added as a choice later.
