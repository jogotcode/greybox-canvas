# Greybox Canvas

A browser sketchpad for blocking out level layouts in Unreal Engine units. You place and draw
shapes top-down on a grid, and the layout exports as a JSON file whose numbers are plain
centimeters, ready for an Unreal plugin to turn into greybox geometry. The plugin is a later
feature; this is feature one, the canvas.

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
| Right-click empty canvas | Opens the shape menu at the pointer. |
| Alt (held) | Turns grid snapping off for the current drag or click. Free values still land on 0.1 cm. |
| Backspace or Ctrl+Z (Pen) | Removes the last point placed. |
| Space + drag, or middle-drag | Pan. |
| Mouse wheel | Zoom around the pointer. |
| Arrow keys | Nudge the selection one grid cell. |
| Ctrl+D | Duplicate the selection one cell down and right. |
| Ctrl+Z, Ctrl+Shift+Z | Undo, redo. |
| Delete or Backspace | Delete the selection. |
| Escape | Cancel the current action, or leave the current tool. |

The grid can be 10, 25, 50 or 100 cm, matching Unreal's snap steps. Positions snap to the grid
and rotation snaps to 15 degree steps. Changing the grid size never moves existing shapes.

The panel on the right edits the selected shape: name, width, depth, rotation, height,
elevation and color. Type a number and press Enter. Width and depth grow from the shape's own
top-left corner, so a wall on the grid stays on the grid.

## Saving

The layout autosaves to the browser on every change, so a refresh loses nothing. **Export**
downloads it as `greybox-layout.json`. **Import** loads a file, replacing the current layout.
**New** clears the canvas. The browser holds one layout at a time, so export before starting a
new one if you want to keep it.

## File format

```json
{
  "format": "greybox-layout",
  "version": 1,
  "units": "cm",
  "gridSize": 100,
  "shapes": [
    {
      "id": "s_01hx3k9q2mzt",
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

- Every shape is a polygon. `footprint` is in the shape's own local space, centred on its
  bounding-box centre. A vertex's place in the world is `rotate(footprint point, rotation) + position`.
- All lengths are centimeters, which are Unreal units. Nothing is scaled.
- Canvas +x is Unreal +X. Canvas +y, which points down the screen, is Unreal +Y. `height` and
  `elevation` run along Unreal +Z.
- `rotation` is in degrees, positive clockwise on screen, which is positive yaw in Unreal.
- `footprint` is written clockwise as seen on screen.
- `role` is always `"block"` for now: a solid volume. A later labeling feature will add other
  values, so readers should accept them.
- Fields the editor does not recognise are kept when a file is imported and exported again.
- On import, `units` must be `"cm"`. A footprint that is not centred on its origin is centred
  and `position` adjusted to match, so the shape does not move. Footprints that cross themselves
  or have no area are rejected with a message naming the shape.

## Code layout

- `src/model/` is plain TypeScript with no React: geometry, snapping, presets, placement and the
  file format. It is fully unit tested.
- `src/state/` holds the zustand store (the layout, selection, undo history) and browser autosave.
- `src/canvas/` holds the Konva stage and one component per tool.
- `src/ui/` holds the toolbar, shape menu, inspector, file menu and status bar.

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
- No doorways, rooms, 3D preview or Unreal plugin yet. Those are later features.
