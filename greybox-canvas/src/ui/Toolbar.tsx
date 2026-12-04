import { presetById } from '../model/presets'
import { GRID_SIZES } from '../model/snap'
import type { Tool } from '../model/types'
import { useLayoutStore } from '../state/layoutStore'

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

/** The top bar: the four tools in order, and the grid size. */
export function Toolbar({ children }: { children?: React.ReactNode }) {
  const tool = useLayoutStore((s) => s.tool)
  const activePreset = useLayoutStore((s) => s.activePreset)
  const gridSize = useLayoutStore((s) => s.doc.gridSize)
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
      <label className="grid-select">
        Grid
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
      <div className="toolbar-end">{children}</div>
    </header>
  )
}
