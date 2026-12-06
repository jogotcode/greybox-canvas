# Greybox Canvas

A browser sketchpad for blocking out level layouts in Unreal Engine units. You place and draw
shapes top-down on a grid, and the layout exports as a JSON file whose numbers are plain
centimeters, ready for an Unreal plugin to turn into greybox geometry. The plugin is a later
feature. Built so far: the canvas, labels and rooms, and grid layers.

## Run

Requires Node.js.

```
npm install
npm run dev
```

Then open the address it prints. `npm test` runs the unit tests and `npm run build` makes a
static build in `dist/`.

## Controls

| Key or action | What it does |
|---|---|
| V | Select tool: click, shift-click or drag a box to select. Drag to move. Handles resize and rotate. |
| R | Shape tool: drag to place the current preset at that size, or click for 100 x 100 cm. |
| P | Pen tool: click to place points. Click the first point, press Enter, or double-click to close. |
| A | Edit Points tool: drag a point, click an edge to add a point, Delete removes the selected point. |
| L | Opens the Labels pop-out for the selected shapes. |
| G | Opens the Grids pop-out. |
| Z | Opens the Zones pop-out. |
| Page Up, Page Down | Switch to the grid above or below. |
| T | Build on top of the one selected shape. |
| 3 | Opens and closes the 3D view. |
| F | With the pointer over the 3D view, puts the whole level back in view. |
| Right-click empty canvas or a room's floor | Opens the shape menu at the pointer. |
| Space (held) | Gives a left-drag back to the view: it pans the 2D canvas and turns the 3D camera. |
| Shift (held, Shape tool or Pen) | Does the opposite of Lock to grid for this press: on the grid you are on, or on top of the shape under the pointer. |
| Alt (held) | Turns grid snapping off for the current drag or click. Free values still land on 0.1 cm. |
| Backspace or Ctrl+Z (Pen) | Removes the last point placed. |
| Space + drag, or middle-drag | Pan. |
| Mouse wheel | Zoom around the pointer. |
| Arrow keys | Nudge the selection one grid cell. |
| Ctrl+D | Duplicate the selection one cell down and right. |
| Ctrl+Z, Ctrl+Shift+Z | Undo, redo. |
| Delete or Backspace | Delete the selection. |
| Escape | Cancel the current action, or leave the current tool. |

The grid's cells can be 10, 25, 50 or 100 cm, matching Unreal's snap steps; the **Cell**
dropdown in the toolbar sets it. Positions snap to the cells and rotation snaps to 15 degree
steps. Changing the cell size never moves existing shapes.

The panel on the right edits the selected shape: name, width, depth, rotation, height,
elevation and color. Type a number and press Enter. Width and depth grow from the shape's own
top-left corner, so a wall on the grid stays on the grid.

## Labels

A label ties shapes to shared values. Change the label and every shape wearing it changes at
once, as one undo step. Select one or more shapes, then press L or the **Labels** button in the
panel to open the pop-out.

| Kind | Holds | What a shape wearing it gets |
|---|---|---|
| Measurement label | any of width, depth, height | those values; it keeps its own outline |
| Shape label | an outline and a height | that outline and height |
| Room (built in) | nothing to edit | walls, a floor and a ceiling |

- **New measurement label** asks for a name and up to three numbers and gives it to the
  selection. A "tall wall" with only a height leaves each wall its own length.
- **New label from this shape** makes a shape label from the one selected shape. Any shape given
  that label becomes that shape.
- Click a label in the list to give it to the selection, and again to take it off. A shape wears
  one label of your own at a time; Room can sit on top of it.
- The pencil opens a label's name and numbers for editing. The bin deletes it; shapes that wore
  it stay as they are.
- To change a shape label's outline: take the label off one shape, reshape it, then press the
  redefine button on that label. Every other shape with the label follows.
- Whatever a label sets is locked on the shape: the box in the panel is read-only and says which
  label it comes from. A label that sets the outline, width or depth also takes away the resize
  handles and the Edit Points tool for that shape. Moving and rotating always work.
- A change made by a label keeps the shape's own top-left corner where it is.

## Rooms

Room hollows a shape out. The outline you drew is the outside of the walls, and the walls grow
inward by the **Wall** thickness in the panel, 20 cm unless you change it. The floor and ceiling
sit inside the shape's height and are as thick as the walls.

Rooms hold other shapes, so they stay out of the way:

- Rooms draw underneath blocks, and a larger room underneath a smaller one.
- Click anywhere in a room to select it. Drag a wall to move it.
- Dragging on the floor of a room that is not selected draws a selection box. A box drawn wholly
  on the floor picks what stands in the room, not the room.
- Once a room is selected, dragging its floor moves it.

Any change that would leave a room with walls that do not fit, or no taller than twice its wall
thickness, is refused with a message. That includes a label edit: if it would break one room,
nothing changes.

## Grids

A grid is a level to build on, at a height above the ground. **Ground**, at 0, is always there.
The Grids button in the toolbar shows the grid you are on and opens the pop-out; G opens it too.

- **New grid** opens already filled in, with the next free "Level N" name and a height 300 cm
  above the highest grid, so Enter alone makes a grid and switches to it. Heights may be
  negative, for basements. A typed height cannot be one another typed grid already has, and
  must be within a million centimeters of the ground.
- Click a grid in the list to switch to it. Page Up and Page Down switch without the pop-out.
- Whatever you place lands on the grid you are on, at its height.
- You see the shapes of the grid you are on. The next grid down shows dimmed, for reference:
  its shapes cannot be clicked, dragged or box-selected. Every other grid is hidden.
- Shapes are tied to their grid. Change a grid's height with the pencil and everything on it
  moves by the same amount, as one undo step.
- The **Elevation** box is still a shape's real height above the ground. Typing it raises that
  one shape above its grid, like a shelf, without moving it to another grid.
- The **Grid** dropdown in the panel moves the selected shapes to another grid. They keep their
  height above their grid.
- The bin deletes a grid and every shape on it. One undo brings them all back.
- Labels ignore grids: editing a label changes every shape wearing it, on every grid.
- Export always contains every shape on every grid, whatever is on screen.

### Building on top of a shape

Select one shape and press **Build on top** in the panel, or T. That makes a grid at the top of
the shape, named after it ("Top of Crate"), and switches to it, so the next shapes land on top.

- The grid follows the shape's height and nothing else. Make the shape taller, shorter, higher
  or lower, by any means, and the grid and everything on it move with it. Slide or turn the
  shape and nothing above it moves.
- It stacks. Build on top of something that is itself on top of something, and changing the
  bottom shape moves the whole stack, as one undo step.
- While you are on such a grid, the shape underneath and the rest of its grid show dimmed.
- A shape has one top grid, and it belongs to that shape. It is shown in the shape's properties,
  under **Relative grid**, with its name, height and how many shapes are on it, and it is
  renamed, visited and deleted from there. The Grids pop-out lists world grids only: Ground and
  the ones you typed.
- While you are on a top grid with nothing selected, the panel shows what you are building on
  and a Back button to the grid that shape is on.
- Its height cannot be typed; it always comes from the shape.
- In the Grid dropdown, for moving shapes, top grids are listed apart from world grids, under
  "On top of a shape". A shape is never offered its own top.
- Deleting the shape underneath deletes nothing built on it. The grid stops following and stays
  where it was as an ordinary grid, and a message says so.
- A shape cannot be moved onto its own top, or onto anything built up from it.
- Page Up and Page Down still step through the grids you typed. From a top grid, Page Down
  goes to the grid its shape is on, and Page Up to the typed grid at or above it.

### Placing on top without pressing T

With the Shape tool or the Pen, place a shape over another shape's top and it lands on that
top, in either view. The shape underneath gets its top grid if it has none, the new shape goes
on it, and you are switched onto it, so the new shape is selected and shows.

- **In 2D**, a press inside a shape's outline counts, the highest top winning where outlines
  overlap. Inside a room's floor is open floor; on its walls is the room's top. The storey shown
  dimmed below a typed grid never counts. On a top grid, the shapes shown dimmed underneath do,
  so you can build on the crate again, or on the wall beside it.
- **In 3D**, the first top the pointer's ray meets counts, if it is above the floor you are on.
  A side face, or a room's floor, means open floor.
- **Open floor** is the grid you are on, or, on a top grid, the grid its shape stands on.
- The Pen's first point decides where the whole outline goes, and so does where a drag starts.
- Before you press, the 2D canvas outlines the shape you would build on with a dashed line, the
  3D outline lies on its top, and the status bar says where it goes ("Places on Top of Crate").
- Placing and the grid it made are one undo step, and undo puts you back on the grid you were on.
- **Lock to grid**, in the toolbar, turns this off: every new shape goes on the grid you are on,
  as before. The browser remembers it. **Shift** held at the press does the opposite of the
  button, for that press.

### Building off a side in 3D

With the Shape tool in the 3D view, press on the side of a shape (a block's side, or a room
wall's outside or inside) and the new shape is drawn against that side:

- Its back edge sits flush on the side, starting where you pressed. There is no gap or overlap,
  whatever angle the side is at.
- Drag **along** the side for its length, either way, and **away** from it for its depth.
  Dragging into the shape gives the smallest depth. A click gives 100 x 100 cm.
- Length and depth snap to whole cells, and the start moves along the side in whole cells from
  its corner, so pieces built along one wall line up. Alt sizes freely and starts where you
  pressed.
- The new shape is turned to match the side, and goes on the same grid as the shape built off,
  level with that shape's bottom, so pieces built off a raised ledge or a shape on a top stay up
  with it. The side you are building off is shaded yellow while you aim and drag. A preset's bottom
  edge, as drawn in the shape list, goes against the side, so a triangle points away from it.
- The outline before you press, and while you drag, is the shape you will get, and the status
  bar says "Places on Ground, against Wall".
- Lock to grid, or Shift, turns this off: the shape is drawn on the grid as usual, not turned.
- Its rotation in the panel is kept between -45 and 45 degrees; against a wall at 120 degrees it
  reads 30. The shape in the level is the same either way.

## Zones

A zone is a set of shapes for one area of the level: a hallway, a boss arena. Zones are for
working on one area at a time, and each is meant to become a World Partition **Data Layer** in
Unreal, so the same areas can be loaded and unloaded there.

- Every shape is in one zone. **World** is built in and holds everything you have not put
  elsewhere; in Unreal it is the level itself.
- Press **Z**, or the **Zone** button in the toolbar, to open the Zones pop-out. Make a zone
  there; it becomes the **active zone**, and every new shape goes into it, however it is made. A
  duplicate stays in the zone of the shape it copied.
- Click a zone's name to make it active. The toolbar and the status bar show the active zone.
- The eye beside a zone **hides** it: its shapes vanish from the 2D canvas and the 3D view and
  cannot be clicked, selected, moved, deleted or built on until it is shown again. World can be
  hidden too, so one area can be worked on alone. The active zone cannot be hidden; make another
  zone active first. Hiding is not an undo step, and it is saved with the layout.
- A shape's **Zone** dropdown, in the properties panel, moves it to another zone. With several
  shapes selected it moves them all.
- Rename and delete zones from the pop-out. Deleting a zone moves its shapes to World; it never
  deletes a shape.
- Two things still reach hidden shapes: deleting a grid deletes every shape on it, hidden ones
  too, and says how many were hidden; editing a label changes every shape wearing it.

## 3D view

The **3D** button in the toolbar, or the 3 key, shows the level in 3D. With the Select tool you
can also pick shapes in it and move them.

- It opens **docked**, beside the 2D canvas, with a divider you can drag. In a narrow window it
  sits below the canvas instead.
- **Pop out** moves it into its own browser window, which you can drag to a second screen.
  **Dock** in that window brings it back, and closing the window closes the view. Your browser
  must allow pop-ups for the page. After a reload a popped-out view comes back docked.
- It shows **every shape on every grid** at its real height, whichever grid you are on. The grid
  you are on shows as a faint plane.
- A **room** is drawn as real walls and a floor. **Ceilings** are off to begin with so you can
  see inside; the Ceilings box turns them on.
- Every face carries a **grid material** in the shape's own color: a line every 100 cm and a
  fainter one every 50 cm. The lines are laid out in the world, as Unreal's world-aligned grid
  materials are, so they run straight on across shapes that touch. On a shape turned at an
  angle they cross its faces at a slant.
- **Camera:** drag to orbit, right-drag or middle-drag to pan, wheel to zoom toward the pointer.
  **Frame all**, or F with the pointer over the view, puts the whole level back in view. The
  ground is drawn as lines only and the camera can go below it, so a basement is never hidden.
- It follows the layout live. Moving a shape, or dragging one of its points, shows while the
  mouse is still down. A resize or rotate with the handles shows when the handle is released.
  Shapes selected in the 2D editor are outlined.
- Whether it was open, the divider's position and the Ceilings box are remembered in the
  browser, not in the layout file.

### Selecting and moving in 3D

The tool in the toolbar is shared by both views. **Select** and the **Shape tool** work in 3D.
With the Pen or Edit Points the 3D view is for looking, and a click on a shape says so.

- **Click** a shape to select it. If it is on another grid, the editor switches to that grid.
  **Shift-click** adds a shape or takes it out. A click on empty space clears the selection.
- **To move a shape, click it first, then drag it.** Dragging anything that is not selected, or
  empty space, turns the camera. That is what stops you moving things by accident while looking
  around.
- A sideways move snaps exactly as it does in 2D, and Alt moves freely. It is one undo step.
- An **upright arrow** stands over the selection. Drag it to raise or lower everything selected.
  The lowest shape lands a whole number of cells above its grid, Alt moves freely, and a label
  by the arrow says how high it is. Anything built on top follows.
- Delete, the arrow keys, Ctrl+D and undo act on the selection whichever view the pointer is in.
- In the pop-out window those keys work too, with V, R, T, Escape, Space, Page Up, Page Down and
  F. L, G and 3 do nothing there, nor do P and A.

### Placing shapes in 3D

Press **R**, or pick a shape from the **shape button** in the 3D view's header, which lists the
same presets as the toolbar.

- A faint outline on the ground follows the pointer and shows what a click would place.
- **Click** to place the preset at 100 x 100 cm on the cell under the pointer. **Drag** to draw
  it to size; an outline and a size readout show what you will get. Both ends snap to the cell
  size, and Alt draws at any size. It is the same arithmetic as the 2D Shape tool, so the same
  click or drag gives the same shape in either view.
- The shape lands on the top of the shape under the pointer, or on open floor, as described in
  "Placing on top without pressing T". With Lock to grid on, or Shift held, it lands on **the
  grid being worked on**, where the pointer meets that grid's plane, even if another shape is
  standing in front. It is 300 cm tall, and it is selected once placed.
- Nothing is added until you let go, and the whole placement is one undo step. Pressing another
  mouse button while drawing backs out of it.
- While the Shape tool is active a left-drag draws, so **hold Space and drag to turn the
  camera**. Right-drag still pans and the wheel still zooms. Space and drag turns the camera
  with the Select tool too, even over a selected shape.
- Escape goes back to Select.

The 3D view uses [three.js](https://threejs.org/). It is loaded the first time the view is
opened, so the 2D editor starts as fast as it did without it.

## Saving

The layout autosaves to the browser on every change, so a refresh loses nothing. **Export**
downloads it as `greybox-layout.json`. **Import** loads a file, replacing the current layout.
**New** clears the canvas. The browser holds one layout at a time, so export before starting a
new one if you want to keep it.

## File format

```json
{
  "format": "greybox-layout",
  "version": 5,
  "units": "cm",
  "gridSize": 100,
  "grids": [
    { "id": "g_4k2m9x0p7qzt", "name": "Level 1", "height": 300 },
    { "id": "g_t0p5c2a8e1rw", "name": "Top of north wall", "height": 500, "on": "s_01hx3k9q2mzt" }
  ],
  "activeGrid": "g_4k2m9x0p7qzt",
  "zones": [
    { "id": "z_4k2m9x0p7qzt", "name": "Hallway" }
  ],
  "activeZone": "z_4k2m9x0p7qzt",
  "hiddenZones": ["world"],
  "labels": [
    { "id": "l_8k2m4x0p9qzt", "name": "tall wall", "height": 500 },
    { "id": "l_p0q7r3s1u5vw", "name": "pillar", "footprint": [[-50, -50], [50, -50], [50, 50], [-50, 50]], "height": 400 }
  ],
  "shapes": [
    {
      "id": "s_01hx3k9q2mzt",
      "name": "north wall",
      "role": "block",
      "label": "l_8k2m4x0p9qzt",
      "position": [400, 10],
      "rotation": 0,
      "footprint": [[-400, -10], [400, -10], [400, 10], [-400, 10]],
      "height": 500,
      "elevation": 0,
      "color": "#8fa3bf"
    },
    {
      "id": "s_7c2d9f4k1m8n",
      "role": "room",
      "room": { "wallThickness": 20 },
      "position": [400, 320],
      "rotation": 0,
      "footprint": [[-400, -300], [400, -300], [400, 300], [-400, 300]],
      "height": 300,
      "elevation": 0,
      "color": "#c9a26b"
    }
  ]
}
```

- Every shape is a polygon. `footprint` is in the shape's own local space, centred on its
  bounding-box centre. A vertex's place in the world is `rotate(footprint point, rotation) + position`.
- All lengths are centimeters, which are Unreal units. Nothing is scaled.
- Canvas +x is Unreal +X. Canvas +y, which points down the screen, is Unreal +Y. `height` and
  `elevation` run along Unreal +Z.
- `rotation` is in degrees, positive clockwise on screen, which is positive yaw in Unreal.
- `footprint` is written clockwise as seen on screen.
- `role` is `"block"`, a solid volume, or `"room"`. Later features may add other values, so
  readers should accept them and treat them as blocks.
- A room has `room.wallThickness`. To build one, a reader needs only `footprint`, `height`,
  `elevation` and that number: walls stand on the outline and grow inward by the thickness; the
  floor is a slab of the same thickness sitting on `elevation`; the ceiling is a slab of the same
  thickness ending at `elevation + height`. Both slabs cover the whole outline.
- `labels` is left out when there are none. A label with a `footprint` is a shape label and also
  has a `height`. A label without one is a measurement label with any of `width`, `depth` and
  `height`. A shape's `label` is the id of the label it wears.
- Shapes always hold their real, final `footprint` and `height`. A reader that ignores `labels`
  and `label` still builds the correct level.
- `grids` lists the grids other than Ground, each with a `height` above the ground, and is left
  out when there are none. A shape's `grid` is the id of the grid it is on, left out for a shape
  on Ground. `activeGrid` is the grid the editor was last on, left out for Ground.
- `elevation` is always the real height of the shape's bottom above the ground, whatever grid
  the shape is on. A reader that ignores `grids`, `grid` and `activeGrid` still builds the
  correct level.
- A grid with `on` is built on top of the shape with that id. Its `height` is still written and
  is the top of that shape, its elevation plus its height. A reader needs `on` for nothing.
- Two grids may share a height, and a grid may be at 0: a grid on top of a 300 cm wall sits
  exactly where a "Level 1" at 300 does.
- On import, a grid's `on` must name a shape in the file, a shape may have only one grid on it,
  and no shape may stand on its own top. A top grid whose `height` is not its shape's top is
  set to it; shapes are not moved.
- `zones` lists the zones other than World, each with an `id` and a `name`, and is left out
  when there are none. A shape's `zone` is the id of its zone, left out for a shape in World.
  `activeZone` is the zone new shapes went into, left out for World. `hiddenZones` lists the
  ids of hidden zones, `"world"` among them when World is hidden, and is left out when none
  are; it is how the editor was left and a reader may ignore it.
- **For Unreal:** each zone is meant to become one World Partition data layer named after the
  zone, holding the shapes whose `zone` is its id. Shapes in World go in the level with no data
  layer. A reader that ignores zones still builds the whole level.
- On import, zone ids must be unique and not `"world"`, names unique and not "World", and a
  shape's `zone` and `activeZone` must name a zone in the file. Hidden ids that name no zone
  are dropped, and the active zone is never hidden.
- Version 1 to 4 files still load. Files from before grids have every shape on Ground, and files
  from before zones have every shape in World.
- Fields the editor does not recognise are kept when a file is imported and exported again.
- On import, a shape that disagrees with the label it wears is brought into line with the label.
  A label with no name, a repeated name or id, a measurement under 1 cm, a shape whose `label` is
  not in the file, and a room whose walls do not fit are each rejected with a message.
- On import, `units` must be `"cm"`. A footprint that is not centred on its origin is centred
  and `position` adjusted to match, so the shape does not move. Footprints that cross themselves
  or have no area are rejected with a message naming the shape.

## Code layout

- `src/model/` is plain TypeScript with no React: geometry, snapping, presets, placement, label
  rules, room geometry and the file format. It is fully unit tested.
- `src/state/` holds the zustand store (the layout, selection, undo history) and browser autosave.
- `src/canvas/` holds the Konva stage and one component per tool.
- `src/ui/` holds the toolbar, shape menu, inspector, Labels pop-out, file menu and status bar.
- `src/view3d/` holds everything that uses three.js: the geometry of a solid part, the grid
  material, the level view, and the pointer handling for editing in it (`editing.ts`). Nothing outside it imports it except through a lazy import.
  `src/model/solids.ts` turns a layout into the solid parts it draws, with no three.js in it.

One rule holds for every shape in a layout: it agrees with the label it wears, and if it is a
room its walls fit (`shapeProblem` in `src/model/labels.ts`). The store refuses any change that
would break it, so no tool can.

## Known gaps

- Several shapes selected together can be moved and rotated, but not resized as a group.
- Holding Alt while dragging a resize handle also resizes about the shape's centre. That comes
  from the canvas library. For an exact one-sided size, type it in the panel instead.
- Keyboard shortcuts are ignored while a mouse button is held, so a drag cannot be cancelled
  with Escape. Release, then press Ctrl+Z.
- R selects the Shape tool with the last preset used. The preset menu opens from the toolbar
  button or a right-click on empty canvas.
- The Pen places points by clicking. There is no dragged freehand stroke.
- There is one layout per browser. A library of saved layouts is not built yet.
- Labels belong to the layout they were made in. They do not carry over to a new layout.
- Only one grid below the one you are on is shown. There is no side or 3D view.
- A top grid is a whole plane at that height, not just the outline of the shape, and it does
  not follow the shape sideways.
- Shapes have no origin of their own to measure from yet. That is the next phase of grid layers.
- A room's floor and ceiling cannot be edited on their own yet, and shapes cannot have holes cut
  in them. Those come after grid layers.
- New shapes are always plain blocks. A label is given after placing.
- In the 3D view shapes can be placed, selected, moved and lifted, but not yet resized, rotated,
  drawn with the Pen or reshaped with Edit Points. Those are its next steps.
- A shape placed in 3D gets the default height. Its height cannot be dragged out yet.
- A shape cannot be dragged from one grid to another in 3D. The Grid dropdown does that.
- The 3D view shows a resize or a rotate made with the handles only when the handle is released.
- No doorways or Unreal plugin yet. Those are later features.
