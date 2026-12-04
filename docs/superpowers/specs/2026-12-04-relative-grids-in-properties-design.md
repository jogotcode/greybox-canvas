# Relative grids in the object's properties: design

A small change to Grid Layers phase two (`2026-12-04-relative-grids-design.md`). It moves where
relative grids are shown and managed. Nothing about how they behave changes.

## Intent

The user, after using phase two: "keep relative grids in the property editor of the objects and
separate from normal world grids". A relative grid belongs to one object, so it should be found
and managed on that object, and the list of world grids should hold only the storeys.

## Goals

- The Grids pop-out lists world grids only: Ground and the grids the user typed.
- A shape's properties show its relative grid and everything that can be done to it.
- The two kinds stay visibly apart wherever both can be chosen.

## Non-goals

- Any change to how a relative grid follows its shape, to the T, Page Up and Page Down keys, or
  to the file format.
- A list of every relative grid in the layout.

## Approaches

1. *Manage a relative grid on its shape, list only world grids in the pop-out (chosen).* This is
   what the user asked for.
2. *Keep one list with two headings.* Less change, but relative grids would still sit in the
   list of storeys, which is what the user wants gone.

## Behavior

**Grids pop-out.** It lists Ground and the typed grids, as before, and no relative grid. When
the active grid is a relative one, no row is marked, and a line at the top says which relative
grid is active and that it is managed from its shape's properties.

**Properties of one selected shape.** A "Relative grid" section, below the Grid dropdown.

- When the shape has no relative grid: the Build on top button, as today.
- When it has one:
  - its name in a box that can be edited, applied on Enter or on leaving the box, reverted on
    Escape, as elsewhere;
  - its height, read-only, with a note that it follows the top of this shape;
  - how many shapes are on it;
  - a **Go to** button, which switches to it. T does the same, as today;
  - a **Delete** button, which removes the grid and the shapes on it, as one undo step, with the
    usual message. The shape itself is untouched.

**Properties with nothing selected, while a relative grid is active.** Above the controls list,
a block says "Building on" and the shape's name, with the grid's name and height, and a **Back**
button that switches to the grid that shape is on, which is what Page Down does.

**Grid dropdown, for moving the selected shapes.** World grids come first. Relative grids come
after, in their own group headed "On top of a shape". A relative grid that would be refused,
because one of the selected shapes would end up standing on its own top, is left out.

**Toolbar and status bar.** Unchanged: both show the active grid, relative or not.

## Left to the builder

The look of the new section and block, and message wording.
