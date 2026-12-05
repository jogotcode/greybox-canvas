# 3D View, step two (select and move): design

Feature four of Greybox Canvas, second step. Step one (`2026-12-04-3d-view-design.md`) built the
3D view as something to look at. The user then asked whether everything possible in 2D is
possible in 3D, and on hearing it was not, chose full editing in 3D, built in steps. This
document covers the first of those steps.

## The agreed road to full editing in 3D

1. **Select and move, including up and down.** This document.
2. Place preset shapes on the grid being worked on.
3. Resize and rotate with handles.
4. Pen and Edit Points.

Each gets its own design. Nothing here should make a later one harder.

## Intent

The app exists to greybox Unreal levels fast. Step one let the user see the level as a level.
The user wants to work there too: "Select and move too", and then "Yes, full editing". Picking a
thing up where you see it, and lifting it to the height you can see it needs, is faster than
finding it on a top-down drawing and typing an elevation.

## Goals

- Click a shape in 3D to select it, whichever grid it is on.
- Drag a selected shape sideways in 3D, with the 2D editor's snapping and undo.
- Drag a handle to move the selection up and down.
- Keyboard shortcuts act on the selection from the 3D view, and from the pop-out window.
- Looking around must stay safe: orbiting never moves anything.

## Non-goals

- Placing, resizing, rotating, the Pen, Edit Points and box-selecting in 3D. Later steps.
- Moving a shape to another grid by dragging it in 3D. The Grid dropdown does that.
- Snapping to other shapes' faces or edges.
- Any change to the layout file.

## Anti-goals

- A drag meant to turn the camera must never move a shape.
- A move made in 3D must end in exactly the layout the same move made in 2D, or typed into the
  properties panel, would give: the same snapping, the same refusals, one undo step.
- The 3D view must still never show something the layout does not hold. A shape being dragged is
  shown where the layout has it at that moment.
- Nothing here may slow the view down when nothing is being dragged.

## Approaches

**How a shape is picked up and moved.**

1. *The app's own picking and dragging (chosen).* A ray from the pointer finds the shape. A drag
   is worked out on a plane, horizontal for a sideways move and upright for the handle, and
   every step goes to the store through the same actions the 2D tools use. The arithmetic is
   plain tested code.
2. *three.js's ready-made transform gizmo.* It gives three arrows at once and looks like other
   editors. But it moves three.js objects directly and has its own snapping, so it would have to
   be fought into going through the store, and it invites dragging along directions this app
   does not want, such as sideways with an arrow.
3. *Select in 3D, move only in 2D.* Much less work, and not what was asked for.

The user asked for outcomes and left the how. The choice is the designer's call.

## Behavior

### The tool decides what a click does, in both views

The tool picked in the toolbar is shared by the 2D canvas and the 3D view. This step teaches
the 3D view one tool, **Select**. With Select active, everything below applies. With any other
tool active, the 3D view stays what it was in step one, something to look at: a click on a
shape does nothing, and a message says "Switch to the Select tool (V) to pick things in 3D."

This is the same rule the 2D canvas follows, where only the Select tool selects and drags. It
also leaves room for the later steps, in which a click in 3D with the Shape tool will place a
shape and with the Pen will add a point. And it keeps a Pen outline in progress safe: clicking
around in 3D cannot throw it away.

### Selecting

- The shape under the pointer shows a faint outline, so it is clear what a click would pick.
- **A click on a shape selects it** and nothing else. If the shape is on another grid, that grid
  becomes the one being worked on first, and the 2D canvas follows, since only shapes on that
  grid can be selected.
- **Shift-click** adds a shape to the selection, or takes it out, when it is on the grid being
  worked on. Shift-click on a shape of another grid does what a plain click does.
- **A click on empty space** clears the selection.
- A click is a press and release within 4 pixels. Anything longer is a drag.
- "Under the pointer" means the nearest solid the pointer's ray meets, of those being drawn. With
  ceilings off a click goes through where a ceiling would be and reaches what is inside. Any
  part of a room, wall or floor, selects the room.
- The relative grid plane and the ground are never picked.

### Moving sideways

- **Pressing on a selected shape and dragging moves the whole selection**, across the floor it
  stands on. Heights do not change.
- **Pressing on anything else and dragging turns the camera**, as in step one: a shape that is
  not selected, or empty space. To move something, click it first, then drag it. This is what
  keeps looking around safe.
- The grabbed point stays under the pointer: the move is worked out on the level plane through
  the point where the shape was grabbed.
- **Snapping is the 2D editor's:** the grabbed shape's bounding-box corner lands on the lines of
  the cell size. Holding Alt moves freely, to 0.1 cm.
- The whole drag is **one undo step**. A drag that ends where it began leaves no undo step.
- The 2D canvas shows the move as it happens.
- If the pointer's ray runs nearly level with the ground, where a small hand movement would
  throw the shape a long way, the shape stops following until the pointer comes back to where
  the plane can be hit sensibly. It is never flung to the horizon.

### Moving up and down

- While something is selected, **an upright arrow** stands above the middle of the selection.
- **Dragging the arrow** raises or lowers every selected shape by the same amount.
- With several shapes selected, the one that counts is the lowest: the shape whose bottom is
  lowest in the selection. The arrow snaps so that this shape's height above its grid is a whole
  number of cells of the cell size, and the others move by the same amount. Holding Alt moves
  freely, to 0.1 cm.
- While it is dragged, a small readout by the arrow says how high that lowest bottom now is
  above its grid, for example "150 cm above Level 1".
- Shapes may go below their grid and below the ground.
- **Anything built on top follows.** If a moved shape has a relative grid, that grid and what is
  on it rise and fall with it, live, as they do when an elevation is typed.
- The whole drag is one undo step.
- The arrow is always the same size on screen and is never hidden behind the shapes.

### Keyboard

- The existing shortcuts act on the selection wherever the pointer is: Delete, the arrow keys,
  Ctrl+D, Ctrl+Z and Ctrl+Shift+Z, T, L, G, Page Up and Page Down. They need no change, because
  the selection is shared between the views.
- **In the pop-out window these shortcuts work:** Delete and Backspace, the arrow keys, Ctrl+D,
  Ctrl+Z and Ctrl+Shift+Z, T, Page Up and Page Down, V, Escape, and F. Step one gave that window
  only F.
- **Not in the pop-out window:** L and G, which open a menu in the main window where the user
  may not be looking; 3, which would close the window being worked in; and R, P and A, which
  pick tools the 3D view cannot use yet.
- While the Labels or Grids menu is open in the main window, a press in the pop-out window
  closes that menu and does nothing else, as a press outside the menu does in the main window.
  The docked view needs nothing for this: the menu's backdrop already covers it.
- As in 2D, shortcuts are ignored while a drag is in progress in the 3D view.

### What does not change

- Right-drag and middle-drag pan, the wheel zooms, Frame all and F work as in step one.
- Labels, rooms and grids keep their rules. A sideways or upward move is never something a label
  locks, so no move is refused for that reason.
- The 2D editor is untouched.

## Constraints

- Every change goes through the store's existing actions: `select`, `setActiveGrid`,
  `beginGesture`, `updateShapes` and `endGesture`. The 3D view adds no second way to change the
  layout.
- Finding the shape under a ray, the point on a plane under the pointer, and the snapped move
  are plain tested functions with no drawing in them.
- **Relative grids must follow a change made during a drag.** Today the store brings relative
  grids into line only on a finished change, on the grounds that no drag changes a height. The
  arrow breaks that assumption. The store must settle them during such a drag and at its end, so
  the anti-goal of the relative grids design, that a relative grid never disagrees with its
  shape's top, still holds.
- The existing tests keep passing unchanged.

## Left to the builder

- The look of the hover outline, the arrow and the readout.
- How "nearly level" is decided for the sideways move.
- How the pop-out window's keys reach the shortcut code.
- File split and names.
