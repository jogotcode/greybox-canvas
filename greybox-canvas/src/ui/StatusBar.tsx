import { formatCm } from '../model/format'
import { activeGrid } from '../model/grids'
import { activeZone, visibleShapes } from '../model/zones'
import { useLayoutStore } from '../state/layoutStore'

export function StatusBar() {
  const cursor = useLayoutStore((s) => s.cursorWorld)
  const gridSize = useLayoutStore((s) => s.doc.gridSize)
  const message = useLayoutStore((s) => s.message)
  // Only shapes that can be seen are counted; hidden zones are out of the way.
  const count = useLayoutStore((s) => visibleShapes(s.doc).length)
  const zone = useLayoutStore((s) => activeZone(s.doc).name)
  const grid = useLayoutStore((s) => activeGrid(s.doc))
  // Only the tools that place say where they would place; an aim left over from a tool just
  // put down is not shown.
  const aim = useLayoutStore((s) => (s.tool === 'shape' || s.tool === 'pen' ? s.placeAim : null))

  return (
    <footer className="status-bar">
      <span className="status-cursor">
        {cursor ? `X ${Math.round(cursor[0])} cm   Y ${Math.round(cursor[1])} cm` : 'X —   Y —'}
      </span>
      <span>Cell {gridSize} cm</span>
      <span>
        On {grid.name} · {formatCm(grid.height)} cm
      </span>
      <span>Zone: {zone}</span>
      {aim && <span className="status-aim">{aim.text}</span>}
      <span>
        {count} {count === 1 ? 'shape' : 'shapes'}
      </span>
      {message && (
        <span className="status-message" role="status">
          {message}
        </span>
      )}
    </footer>
  )
}
