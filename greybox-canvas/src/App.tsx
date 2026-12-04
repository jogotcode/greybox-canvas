import { Canvas } from './canvas/Canvas'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { useAutosave } from './state/useAutosave'
import { FileMenu } from './ui/FileMenu'
import { Inspector } from './ui/Inspector'
import { LabelMenu } from './ui/LabelMenu'
import { ShapeMenu } from './ui/ShapeMenu'
import { StatusBar } from './ui/StatusBar'
import { Toolbar } from './ui/Toolbar'

export default function App() {
  useAutosave()
  useKeyboardShortcuts()

  return (
    <div className="app">
      <Toolbar>
        <FileMenu />
      </Toolbar>
      <main className="workspace">
        <Canvas />
        <Inspector />
      </main>
      <StatusBar />
      <ShapeMenu />
      <LabelMenu />
    </div>
  )
}
