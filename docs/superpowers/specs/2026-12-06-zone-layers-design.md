# Zone layers: design

A new feature for Greybox Canvas, alongside grids (`2026-12-04-grid-layers-design.md`). Grids are
heights; zones are areas.

## Intent

The app exists to greybox Unreal levels fast. A level is made of areas, and a developer working on
one area does not want the rest in the way. The user, in their words: zone layers are "so devs can
isolate sets of objects for different areas in their project and hide the areas they don't need".
When the layout goes to Unreal, the same split should carry over.

## What the user decided

- "objects will have a drop down in their properties showing their zone layer; by default it's
  World, and the player can create a new zone and set it as active so all new objects are a part
  of that zone, and if need be they can go into object properties and hand-switch the zone."
- Asked what zones should become in Unreal, Data Layers or only organizing in this editor:
  **"Unreal Data Layers"**. Each zone is meant to become a World Partition data layer, so the same
  areas can be loaded and unloaded in Unreal as are hidden here.

Everything else below is the designer's call.

## Goals

- Every shape belongs to exactly one zone. There is always a zone called **World**.
- The user can create, rename and delete zones, and pick one as the active zone. Every new shape
  goes into the active zone.
- A shape's zone is shown and changed in the properties panel.
- Any zone can be hidden, and hidden zones are gone from both views until shown again.
- The zones, and which shape is in which, are saved in the layout file, named so the Unreal side
  can make one data layer per zone.

## Non-goals

- The Unreal plugin itself. This feature stores what it needs; making the data layers is the
  plugin's job, later.
- Zones inside zones, or a shape in two zones.
- Locking a zone (visible but not editable). Hiding is what was asked for.
- Per-zone colours or styles.
- Zones for grids or labels. Grids and labels stay shared by all zones.

## Anti-goals

- Hiding a zone must never delete or change anything in it.
- Nothing in a hidden zone may be changed by accident: it cannot be selected, moved, deleted or
  built on while hidden.
- A new shape must never land in a hidden zone where the user cannot see it.
- Old layout files must still open, with everything in World.

## Approaches

**Where zones are managed** (designer's call):

1. *A Zones button and pop-out in the toolbar, like Grids (chosen).* The list of zones, each with a
   show/hide eye, the active one marked, a field to add one, rename and delete. The same habit as
   grids, one click from anywhere.
2. *A side panel always open.* More room, but the app's right side is the properties panel and the
   2D canvas is already sharing space with the 3D view.

**Whether hiding is saved** (designer's call):

1. *Saved in the layout, outside undo (chosen).* Like the active grid: it is how the user left the
   view, kept in the file and across a reload, but undo does not flip a zone back on or off.
2. *Kept only for the session.* Every reload would show everything again, which defeats isolating
   an area across a day's work.

## Behavior

### Zones

- **World** is built in, like Ground for grids. It cannot be renamed or deleted. Every shape not
  put elsewhere is in it.
- A zone has a name, unique among zones (ignoring case), not empty, at most 60 characters.
- **Creating** a zone adds it to the list and makes it the active zone, so the next shapes go into
  it. It is one undo step.
- **Renaming** a zone is one undo step.
- **Deleting** a zone moves its shapes into World, never deletes them, as one undo step. If it was
  the active zone, World becomes active. A message says how many shapes moved.

### The active zone

- Exactly one zone is active. Every new shape goes into it, however it is made: the Shape tool in
  either view, the Pen, Ctrl+D (a duplicate stays in the zone of what it copied, designer's call:
  copying a shape keeps everything about it), placing on a top, building off a side.
- **The active zone cannot be hidden.** Its eye is disabled, with a tooltip saying so. To hide it,
  make another zone active first.
- Picking a zone as active in the pop-out makes it visible if it was hidden.
- The active zone is a view setting, like the active grid: it is not an undo step, it is carried
  across undo and redo, and if its zone stops existing (deleted, or its creation undone) World
  becomes active, and is shown if it was hidden (designer's call).
- The toolbar's Zones button shows the active zone's name, as the Grids button shows the active
  grid's. The status bar shows it too: "Zone: Hallway".

### Hiding

- Each zone has a show/hide eye, **World included**, so an area can be isolated by hiding
  everything else (designer's call). A hidden zone's shapes are not drawn in the 2D canvas or the 3D
  view, cannot be clicked, box-selected, moved by the arrow keys, deleted, labelled or built on, and
  their tops and sides are not surfaces in either view.
- Hiding a zone takes its shapes out of the selection.
- Hiding and showing are not undo steps. They are saved with the layout.
- A relative grid built on a shape in a hidden zone still exists and still follows its shape; the
  shapes on it are in whatever zones they are in.
- The Grids pop-out, the status bar's shape count and Frame all count only visible shapes
  (designer's call: Frame all should frame what can be seen).

### Changes that reach hidden shapes anyway

Two existing actions work on shapes the user may not be able to see. They keep working, and say so
(designer's call):

- **Deleting a grid** still deletes every shape on it, hidden ones too, as the Grids pop-out's
  bin says. Its message counts them all and names how many were hidden, for example "Deleted
  Level 2 and 7 shapes (4 in hidden zones)". Undo brings them all back.
- **Editing a label** still rewrites every shape wearing it, hidden ones too. If the change is
  refused because of a shape in a hidden zone, the message says which zone, for example "... a
  room in Boss arena (hidden) would be too thin".

### In the properties panel

- A **Zone** dropdown shows the selected shapes' zone. With several selected in different zones it
  shows "Mixed".
- Choosing a zone moves every selected shape into it, as one undo step. Zones are listed by name,
  World first. A hidden zone can be chosen; the shapes moved into it then disappear and leave the
  selection, and a message says so.

### What does not change

- Grids, labels, rooms, relative grids and the 3D view keep all their rules. A zone is only which
  set a shape belongs to.

## File format

The version becomes 5; the writer writes 5. The reader keeps accepting any version from 1 up, as
it does today, and a newer version number is kept when such a file is saved again. A version 4 file is a
version 5 file with every shape in World.

```json
"zones": [
  { "id": "z_4k2m9x0p7qzt", "name": "Hallway" },
  { "id": "z_t0p5c2a8e1rw", "name": "Boss arena" }
],
"activeZone": "z_4k2m9x0p7qzt",
"hiddenZones": ["world", "z_t0p5c2a8e1rw"],
"shapes": [ { "id": "s_01hx3k9q2mzt", "zone": "z_4k2m9x0p7qzt", "...": "..." } ]
```

- World is never stored in `zones`; its id is `world`. A shape in World leaves `zone` out.
  `activeZone` is left out when World is active. `hiddenZones` lists the ids of hidden zones,
  `world` among them when World is hidden, and is left out when none are hidden. It is how the
  user left the view, like `activeGrid`; the Unreal side may ignore it.
- For the Unreal side: each stored zone is meant to become one World Partition data layer with the
  zone's `name`; World is the level's default (no data layer). The README's file format section
  says so.
- **Import checks**, each rejected with a message naming the item: a zone id that is not a
  non-empty string or is repeated, a zone named "World" or with an empty or repeated name, a shape
  whose `zone` names no zone, an `activeZone` that names no zone.
- **Import repairs**, silent: an `activeZone` that is hidden is shown; an id in `hiddenZones` that
  names no zone is dropped.

## Constraints

- Same stack and structure. Zone rules (names, which shapes are visible, moving shapes between
  zones, deleting a zone) are plain tested functions in `src/model/`. The store applies them
  through its single commit, so undo and the selection rule hold.
- The store's rule that the selection only holds shapes on the active grid becomes: on the active
  grid and in a visible zone.
- Everything that offers shapes to the user goes through one "visible shapes" function, so no view
  or tool can forget a hidden zone.
- No new dependencies. The existing tests keep passing, except those that assert version 4 is
  written.

## Left to the builder

- The look of the Zones pop-out and the eye icon, within the app's style.
- Message wording.
- A keyboard shortcut for the Zones pop-out, if a free key fits (Z is used with Ctrl for undo; a
  plain Z is free).
- File split and names.
