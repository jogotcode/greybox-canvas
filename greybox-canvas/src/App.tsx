import { Canvas } from './canvas/Canvas'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { useAutosave } from './state/useAutosave'
import { ShapeMenu } from './ui/ShapeMenu'
import { StatusBar } from './ui/StatusBar'
import { Toolbar } from './ui/Toolbar'

export default function App() {
  useAutosave()
  useKeyboardShortcuts()

  return (
    <div className="app">
      <Toolbar />
      <main className="workspace">
        <Canvas />
      </main>
      <StatusBar />
      <ShapeMenu />
    </div>
  )
}
