import { PRESETS } from '../model/presets'
import type { Preset } from '../model/presets'
import { useLayoutStore } from '../state/layoutStore'

const ICON = 20

export function PresetIcon({ preset }: { preset: Preset }) {
  const points = preset
    .generate(ICON - 4, ICON - 4)
    .map(([x, y]) => `${x + ICON / 2},${y + ICON / 2}`)
    .join(' ')
  return (
    <svg width={ICON} height={ICON} aria-hidden="true">
      <polygon points={points} />
    </svg>
  )
}

/** The pop-up list of preset shapes. Opens from the toolbar or a right-click on empty canvas. */
export function ShapeMenu() {
  const at = useLayoutStore((s) => s.shapeMenuAt)
  const activePreset = useLayoutStore((s) => s.activePreset)
  const closeShapeMenu = useLayoutStore((s) => s.closeShapeMenu)
  if (!at) return null

  const pick = (preset: Preset) => {
    const store = useLayoutStore.getState()
    store.setActivePreset(preset.id)
    store.setTool('shape')
    store.closeShapeMenu()
  }

  // Keep the menu on screen when it opens near the right or bottom edge.
  const left = Math.min(at[0], window.innerWidth - 190)
  const top = Math.min(at[1], window.innerHeight - PRESETS.length * 30 - 20)

  return (
    <>
      <div
        className="menu-backdrop"
        onMouseDown={closeShapeMenu}
        onContextMenu={(e) => {
          e.preventDefault()
          closeShapeMenu()
        }}
      />
      <ul className="shape-menu" role="menu" aria-label="Shapes" style={{ left, top }}>
        {PRESETS.map((preset) => (
          <li key={preset.id} role="none">
            <button
              type="button"
              role="menuitem"
              className={preset.id === activePreset ? 'active' : undefined}
              onClick={() => pick(preset)}
            >
              <PresetIcon preset={preset} />
              {preset.label}
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
