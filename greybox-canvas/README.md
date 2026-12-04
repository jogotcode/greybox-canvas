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
| Page Up, Page Down | Switch to the grid above or below. |
| T | Build on top of the one selected shape. |
| Right-click empty canvas or a room's floor | Opens the shape menu at the pointer. |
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

## Saving

The layout autosaves to the browser on every change, so a refresh loses nothing. **Export**
downloads it as `greybox-layout.json`. **Import** loads a file, replacing the current layout.
**New** clears the canvas. The browser holds one layout at a time, so export before starting a
new one if you want to keep it.

## File format

```json
{
  "format": "greybox-layout",
  "version": 4,
  "units": "cm",
  "gridSize": 100,
  "grids": [
    { "id": "g_4k2m9x0p7qzt", "name": "Level 1", "height": 300 },
    { "id": "g_t0p5c2a8e1rw", "name": "Top of north wall", "height": 500, "on": "s_01hx3k9q2mzt" }
  ],
  "activeGrid": "g_4k2m9x0p7qzt",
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
- Version 1, 2 and 3 files still load. Files from before grids have every shape on Ground.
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
- No doorways, 3D preview or Unreal plugin yet. Those are later features.
