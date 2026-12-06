import { formatCm } from '../model/format'
import { activeGrid } from '../model/grids'
import { presetById } from '../model/presets'
import { GRID_SIZES } from '../model/snap'
import type { Tool } from '../model/types'
import { useLayoutStore } from '../state/layoutStore'
import { GridMenu } from './GridMenu'
import { ZoneMenu } from './ZoneMenu'
import { activeZone } from '../model/zones'

interface ToolButton {
  tool: Tool
  label: string
  key: string
}

const TOOLS: ToolButton[] = [
  { tool: 'select', label: 'Select', key: 'V' },
  { tool: 'shape', label: 'Shape', key: 'R' },
  { tool: 'pen', label: 'Pen', key: 'P' },
  { tool: 'editPoints', label: 'Edit Points', key: 'A' },
]

/** The top bar: the four tools in order, the cell size, and the grid being worked on. */
export function Toolbar({ children }: { children?: React.ReactNode }) {
  const tool = useLayoutStore((s) => s.tool)
  const activePreset = useLayoutStore((s) => s.activePreset)
  const gridSize = useLayoutStore((s) => s.doc.gridSize)
  const grid = useLayoutStore((s) => activeGrid(s.doc))
  const gridMenuOpen = useLayoutStore((s) => s.gridMenuOpen)
  const zone = useLayoutStore((s) => activeZone(s.doc))
  const zoneMenuOpen = useLayoutStore((s) => s.zoneMenuOpen)
  const view3d = useLayoutStore((s) => s.view3d)
  const lockToGrid = useLayoutStore((s) => s.lockToGrid)
  const setTool = useLayoutStore((s) => s.setTool)
  const setGridSize = useLayoutStore((s) => s.setGridSize)
  const openShapeMenu = useLayoutStore((s) => s.openShapeMenu)

  const onToolClick = (button: ToolButton, e: React.MouseEvent<HTMLButtonElement>) => {
    if (button.tool === 'shape') {
      const box = e.currentTarget.getBoundingClientRect()
      openShapeMenu([box.left, box.bottom + 4])
      return
    }
    setTool(button.tool)
  }

  // A layout saved with an unusual grid size still shows up in the list.
  const sizes = GRID_SIZES.includes(gridSize as (typeof GRID_SIZES)[number])
    ? [...GRID_SIZES]
    : [...GRID_SIZES, gridSize].sort((a, b) => a - b)

  return (
    <header className="toolbar">
      <span className="brand">Greybox Canvas</span>
      <div className="tool-group" role="toolbar" aria-label="Tools">
        {TOOLS.map((button) => (
          <button
            key={button.tool}
            type="button"
            className={tool === button.tool ? 'tool active' : 'tool'}
            aria-pressed={tool === button.tool}
            title={`${button.label} (${button.key})`}
            onClick={(e) => onToolClick(button, e)}
          >
            {button.tool === 'shape' ? `${presetById(activePreset).label} ▾` : button.label}
            <kbd>{button.key}</kbd>
          </button>
        ))}
      </div>
      <label className="grid-select" title="Size of one grid cell, for snapping">
        Cell
        <select
          value={gridSize}
          onChange={(e) => {
            setGridSize(Number(e.target.value))
            // Hand the keyboard back to the canvas so arrow keys nudge shapes again.
            e.target.blur()
          }}
        >
          {sizes.map((size) => (
            <option key={size} value={size}>
              {size} cm
            </option>
          ))}
        </select>
      </label>
      <div className="grid-button-wrap">
        <button
          type="button"
          className={gridMenuOpen ? 'tool active' : 'tool'}
          aria-haspopup="dialog"
          aria-expanded={gridMenuOpen}
          title="Grids (G). Page Up and Page Down switch to the grid above or below."
          onClick={() => {
            const store = useLayoutStore.getState()
            if (gridMenuOpen) store.closeGridMenu()
            else store.openGridMenu()
          }}
        >
          {grid.name} · {formatCm(grid.height)} cm ▾<kbd>G</kbd>
        </button>
        <GridMenu />
      </div>
      <div className="grid-button-wrap">
        <button
          type="button"
          className={zoneMenuOpen ? 'tool active' : 'tool'}
          aria-haspopup="dialog"
          aria-expanded={zoneMenuOpen}
          title="Zones (Z): areas of the level, each a Data Layer in Unreal. New shapes go into the active zone."
          onClick={() => {
            const store = useLayoutStore.getState()
            if (zoneMenuOpen) store.closeZoneMenu()
            else store.openZoneMenu()
          }}
        >
          Zone: {zone.name} ▾<kbd>Z</kbd>
        </button>
        <ZoneMenu />
      </div>
      <button
        type="button"
        className={lockToGrid ? 'tool active' : 'tool'}
        aria-pressed={lockToGrid}
        title="Lock to grid: new shapes go on the grid you are on, not on top of the shape under the pointer. Hold Shift to do the opposite for one press."
        onClick={(e) => {
          useLayoutStore.getState().setLockToGrid(!lockToGrid)
          e.currentTarget.blur()
        }}
      >
        Lock to grid
      </button>
      <button
        type="button"
        className={view3d === 'closed' ? 'tool' : 'tool active'}
        aria-pressed={view3d !== 'closed'}
        title="3D view (3): see the level in 3D, docked here or in its own window"
        onClick={(e) => {
          useLayoutStore.getState().toggleView3d()
          e.currentTarget.blur()
        }}
      >
        3D<kbd>3</kbd>
      </button>
      <div className="toolbar-end">{children}</div>
    </header>
  )
}
