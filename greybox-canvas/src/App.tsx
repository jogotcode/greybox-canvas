import { useEffect, useRef, useState } from 'react'
import { Canvas } from './canvas/Canvas'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { useAutosave } from './state/useAutosave'
import { usePlacePrefs } from './state/usePlacePrefs'
import { useView3dPrefs } from './state/useView3dPrefs'
import { FileMenu } from './ui/FileMenu'
import { Inspector } from './ui/Inspector'
import { LabelMenu } from './ui/LabelMenu'
import { ShapeMenu } from './ui/ShapeMenu'
import { StatusBar } from './ui/StatusBar'
import { Toolbar } from './ui/Toolbar'
import { View3DDock } from './ui/View3DDock'
import { View3DWindow } from './ui/View3DWindow'

/** Below this width the 2D canvas and the docked 3D view sit one above the other. */
const SIDE_BY_SIDE_MIN = 700

export default function App() {
  useAutosave()
  useKeyboardShortcuts()
  useView3dPrefs()
  usePlacePrefs()

  // The 2D canvas and the docked 3D view share this area: side by side when it is wide enough,
  // one above the other when it is not.
  const areaRef = useRef<HTMLDivElement>(null)
  const [stacked, setStacked] = useState(false)
  useEffect(() => {
    const area = areaRef.current
    if (!area) return
    const observer = new ResizeObserver(() => setStacked(area.clientWidth < SIDE_BY_SIDE_MIN))
    observer.observe(area)
    return () => observer.disconnect()
  }, [])

  return (
    <div className="app">
      <Toolbar>
        <FileMenu />
      </Toolbar>
      <main className="workspace">
        <div className={stacked ? 'stage-area stacked' : 'stage-area'} ref={areaRef}>
          <Canvas />
          <View3DDock stacked={stacked} area={() => areaRef.current} />
        </div>
        <Inspector />
      </main>
      <StatusBar />
      <ShapeMenu />
      <LabelMenu />
      <View3DWindow />
    </div>
  )
}
