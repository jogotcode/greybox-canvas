import { Canvas } from './canvas/Canvas'
import { useAutosave } from './state/useAutosave'
import { StatusBar } from './ui/StatusBar'

export default function App() {
  useAutosave()

  return (
    <div className="app">
      <header className="toolbar">
        <span className="brand">Greybox Canvas</span>
      </header>
      <main className="workspace">
        <Canvas />
      </main>
      <StatusBar />
    </div>
  )
}
