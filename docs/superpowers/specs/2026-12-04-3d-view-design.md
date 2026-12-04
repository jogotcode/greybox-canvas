# 3D View, step one: design

Feature four of Greybox Canvas. Earlier features: the canvas, labels and rooms, and grid layers
(specs in this folder). The user asked for a 3D window that can also select and move things.
That is built in two steps. This document covers step one, the view itself. Step two, selecting
and moving in 3D, gets its own design; the calls already made for it are recorded at the end.

## Intent

The app exists to greybox Unreal levels fast. Everything so far is a top-down drawing, and
height is a number in a box. The user wants to see the level as a level: "a better idea of what
it will look like in unreal". A 3D view makes heights, stacks and rooms readable at a glance,
and on a second screen it can stay up while the user draws.

## What the user asked for, in their words

- "create a separate window that can be opened and docked or undocked for multi screens and it
  gives the user 3d view of the level in a 3d space".
- "with grid materials in the colors they selected so they get a better idea of what it will
  look like in unreal".
- Asked whether it is only for looking, or also for selecting and moving: "Select and move too".

## Goals

- A 3D view of the whole level that updates live as the user draws.
- It can be docked inside the app, or popped out into its own browser window that can be dragged
  to another screen.
- Every shape drawn with a grid material tinted in the color the user chose for it.
- A camera the user can orbit, pan and zoom.
- Shapes selected in the 2D editor are highlighted in 3D.

## Non-goals

- Selecting, moving or otherwise editing in 3D. Step two.
- Any surface other than the grid material: no textures, no lighting controls.
- Walking through the level in first person.
- Saving pictures of the view.
- Doorways, floor and ceiling editing, cut-outs. Later features.
- Any change to the layout file. The 3D view only reads the layout.

## Anti-goals

- The 3D view must never show something the layout does not hold, or leave out something it
  does. It draws from the same data that Export writes.
- Having the 3D view closed must cost nothing: the 2D editor must load and run exactly as fast
  as it does today.
- Opening, closing, docking, popping out or losing the 3D window must never lose work or change
  the layout.
- The 2D editor must stay fully usable while the 3D view is open, docked or not.

## Approaches

**What draws the 3D.**

1. *three.js, used directly (chosen).* The standard library for 3D in a browser. One new
   dependency, loaded only when the 3D view is first opened. The app turns the layout into a
   plain list of solid parts with tested code of its own, and a thin layer hands those parts to
   three.js.
2. *three.js through a React wrapper library.* Less glue code, but two or three more
   dependencies and a second way of writing components in a small app.
3. *Draw the 3D by hand on a 2D canvas.* No dependency, but hidden surfaces, lighting and a grid
   material would all have to be written and would look worse.

**How the pop-out window stays in step with the editor.**

1. *One app, two windows (chosen).* The pop-out is a second browser window that the main window
   draws into. There is still one layout, one selection and one undo history, so the two can
   never disagree.
2. *Two copies of the app passing messages.* Each window would hold its own copy of the layout
   and they would have to be kept in step, including undo. More to go wrong for no gain.

The user asked for outcomes and left the how. Both choices are the designer's calls.

## Behavior

### Opening, docking and popping out

- A **3D** button in the toolbar opens and closes the 3D view. The 3 key does the same.
- It opens **docked**: a panel inside the app, beside the 2D canvas, with a divider that can be
  dragged to share the space. When the window is too narrow for the two to sit side by side, the
  3D panel sits below the canvas instead.
- The panel has a small header with: **Pop out**, **Ceilings** (a toggle), **Frame all**, and
  **Close**.
- **Pop out** moves the view into its own browser window, which can be dragged to another
  screen, resized and maximised like any window. The docked panel goes away and the 2D canvas
  gets its space back.
- The pop-out window has the same header, with **Dock** in place of Pop out. Dock closes the
  window and brings the view back as the docked panel. Closing the window with its own close
  button closes the 3D view.
- If the browser refuses to open a new window, the view stays docked and a message says the
  browser blocked the pop-up.
- Closing or reloading the main window closes the pop-out.
- Whether the view was open, and the divider's position, are remembered in the browser, not in
  the layout file. A view that was popped out comes back docked after a reload, because a
  browser will not open a window by itself.

### What is drawn

- **Every shape on every grid**, at its real elevation and height. The 3D view does not hide or
  dim anything by grid; it is the picture of the whole level.
- **A block** is its outline raised from its elevation to its top.
- **A room** is its walls, standing on its outline and as thick as its wall thickness, from its
  elevation to its top; a floor slab as thick as the walls at the bottom; and a ceiling slab as
  thick as the walls at the top. This is the same reading of a room the layout file documents.
- **Ceilings** are off to begin with, so the inside of a room can be seen. The Ceilings toggle
  shows and hides the ceilings of all rooms.
- **The ground** is a large flat grid at height 0, with a line every 100 cm, so the level sits
  on something and its scale can be read. It is lines only, with nothing filled in, so a
  basement below it is never hidden.
- **The active grid** is shown as a faint plane at its height, so the user can see where the
  next shape will land.
- Up is up: height runs up the screen. Seen from directly above, the 3D view matches the 2D
  canvas, with nothing mirrored.

### The grid material

- Every face of every shape carries a grid of lines on a flat color.
- The color is the shape's own color, the one picked in the properties panel.
- The lines are a fixed real size, one every 100 cm with a fainter one every 50 cm, and they are
  laid out in the world, not on each shape, as Unreal's world-aligned grid materials are. So a
  line continues unbroken across two shapes that touch.
- On a shape that is square to the world, its size can be read by counting lines. On a shape
  turned at an angle the lines stay with the world, so they cross its faces at a slant and
  cannot be counted along it. That is accepted: it is what the same shape will look like in
  Unreal.
- Simple fixed lighting shades the faces so that walls, tops and edges can be told apart.

### The camera

- Drag with the left button to orbit around the point being looked at.
- Drag with the right or middle button to pan.
- The wheel zooms toward the pointer.
- The view opens looking at the whole level from above and to one side.
- **Frame all**, or the F key while the pointer is over the 3D view, puts the whole level back
  in view. With an empty layout it shows the ground around the origin.
- The camera cannot turn upside down, and it cannot go lower than the lowest thing in the level,
  or the ground if nothing is below it. A level with a basement can therefore be looked at from
  the side, below the ground grid.
- Frame all takes in shapes below the ground as well as above.

### Staying in step with the editor

- The 3D view shows a change as soon as the layout holds it. Moving a shape, and dragging one
  of its points, change the layout continuously, so the 3D view follows them while the mouse is
  still down.
- Resizing or rotating with the handles of the selection frame changes the layout once, when the
  handle is released, so the 3D view shows the result on release and not during the drag. Making
  those live would mean reworking how the 2D editor resizes, and showing a preview the layout
  does not hold would break this document's first anti-goal. Typed sizes and rotations show at
  once.
- Shapes selected in the 2D editor are drawn with a bright outline in 3D.
- Undo, redo, importing a file and starting a new layout all show at once.
- Keyboard shortcuts keep working in the main window as today. In the pop-out window only the
  3D view's own keys act.

## Constraints

- three.js is the only new dependency that ships to the browser. Its type definitions, the
  `@types/three` package, may be added for development only. three.js is loaded on first
  opening the 3D view, not at start.
- Turning the layout into solid parts is plain tested TypeScript in `src/model/`, with no
  three.js in it, so it can be checked without a graphics card.
- The view must stay smooth, redrawing without visible lag, on a layout of a few hundred shapes
  on an ordinary laptop.
- When a shape changes, only that shape is rebuilt.
- All lengths in centimeters. One three.js unit is one centimeter.
- The existing tests keep passing unchanged.

## Left to the builder

- The exact look: line weights, lighting, the ground's extent, the selection outline, the active
  grid's plane, within the app's dark style.
- How the main window draws into the pop-out window.
- How narrow is "too narrow" for side by side.
- The starting camera angle.
- File split and names.

## Step two, recorded so it is not lost

The user wants to select and move in 3D. Calls already put to the user, to be designed properly
in their own document:

- Clicking a shape in 3D selects it, and the 2D editor switches to that shape's grid.
- Dragging a selected shape moves it sideways, with the same snapping and undo as the 2D canvas.
- A vertical handle on the selected shape changes its elevation.
- Rotating and resizing stay in the 2D canvas and the properties panel.
