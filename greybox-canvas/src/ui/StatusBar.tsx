import { useLayoutStore } from '../state/layoutStore'

export function StatusBar() {
  const cursor = useLayoutStore((s) => s.cursorWorld)
  const gridSize = useLayoutStore((s) => s.doc.gridSize)
  const message = useLayoutStore((s) => s.message)
  const count = useLayoutStore((s) => s.doc.shapes.length)

  return (
    <footer className="status-bar">
      <span className="status-cursor">
        {cursor ? `X ${Math.round(cursor[0])} cm   Y ${Math.round(cursor[1])} cm` : 'X —   Y —'}
      </span>
      <span>Grid {gridSize} cm</span>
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
