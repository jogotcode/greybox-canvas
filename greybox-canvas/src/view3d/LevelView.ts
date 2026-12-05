import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { levelBounds, solidsFor } from '../model/solids'
import type { Box3 } from '../model/solids'
import type { Shape } from '../model/types'
import { floorHeight, frameFor } from './framing'
import { geometryFor } from './geometry'
import { createGridMaterial } from './gridMaterial'
import { MeshCache } from './meshCache'

/** What the level view needs to know to draw: all of it comes from the editor's store. */
export interface LevelInput {
  shapes: Shape[]
  selection: string[]
  /** Whether the ceilings of rooms are drawn. */
  ceilings: boolean
  /** The height of the grid being worked on, shown as a faint plane. */
  activeHeight: number
}

/** What was built for one shape: its meshes, and which of them are ceilings. */
interface Built {
  shapeId: string
  group: THREE.Group
  ceilings: THREE.Mesh[]
}

const BACKGROUND = '#111a26'
const ACCENT = '#ffd166'
/** The ground grid's width in cm, and how many cells across: one line every 100 cm. */
const GROUND_SIZE = 40000
const GROUND_CELLS = 400
const FIELD_OF_VIEW = 50

/**
 * The 3D picture of a level. It owns the renderer, the camera and its controls, and one mesh
 * per solid part of each shape. It only ever reads what it is given; nothing here can change
 * the layout.
 *
 * It draws on demand, not continuously: once after anything changed. Everything that belongs
 * to a browser window is taken from the window the canvas is in, which is not always the
 * window this code was loaded in, because the view can be shown in a pop-out window.
 */
export class LevelView {
  private readonly win: Window
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 10, 400000)
  private readonly controls: OrbitControls
  private readonly solids = new THREE.Group()
  private readonly outlines = new THREE.Group()
  private readonly activePlane: THREE.Mesh
  private readonly materials = new Map<string, THREE.ShaderMaterial>()
  private readonly outlineMaterial = new THREE.LineBasicMaterial({ color: ACCENT })
  private readonly cache: MeshCache<Built>
  private current: Built[] = []
  private bounds: Box3 | null = null
  private floor = 0
  private framed = false
  private sized = false
  private pendingFrame = 0
  private pendingTimer = 0
  private disposed = false

  constructor(canvas: HTMLCanvasElement) {
    this.win = canvas.ownerDocument.defaultView ?? window
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
    this.renderer.setClearColor(BACKGROUND)
    this.scene.add(this.solids, this.outlines)

    const ground = new THREE.GridHelper(GROUND_SIZE, GROUND_CELLS, '#4a6485', '#22344c')
    this.scene.add(ground)

    this.activePlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: ACCENT,
        transparent: true,
        opacity: 0.06,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    )
    this.scene.add(this.activePlane)

    this.cache = new MeshCache<Built>(
      (shape) => this.build(shape),
      (built) => this.discard(built),
    )

    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.PAN,
    }
    this.controls.zoomToCursor = true
    this.controls.screenSpacePanning = true
    // Just short of level, so the camera is never below what it looks at and never upside down.
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02
    this.controls.minDistance = 50
    this.controls.maxDistance = 200000
    this.controls.addEventListener('change', this.onControlsChange)
    canvas.addEventListener('contextmenu', this.onContextMenu)

    const start = frameFor(null, FIELD_OF_VIEW, 1)
    this.camera.position.set(...start.position)
    this.controls.target.set(...start.target)
    this.controls.update()
  }

  /** Brings the picture into line with the layout. Only shapes that changed are rebuilt. */
  update(input: LevelInput): void {
    if (this.disposed) return
    const { added, kept } = this.cache.sync(input.shapes)
    for (const built of added) this.solids.add(built.group)
    this.current = [...kept, ...added]
    for (const built of this.current) {
      for (const ceiling of built.ceilings) ceiling.visible = input.ceilings
    }

    this.bounds = levelBounds(input.shapes)
    this.floor = floorHeight(this.bounds)
    this.placeActivePlane(input.activeHeight)
    this.outlineSelection(new Set(input.selection))

    // The first time there is something to look at, and a size to look at it in, frame it.
    if (!this.framed && this.sized && this.bounds) this.frameAll()
    this.requestRender()
  }

  /** Call when the space the canvas is shown in changes size. */
  resize(width: number, height: number): void {
    if (this.disposed || width <= 0 || height <= 0) return
    const ratio = Math.min(this.win.devicePixelRatio || 1, 2)
    if (ratio !== this.renderer.getPixelRatio()) this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    const first = !this.sized
    this.sized = true
    if (first && !this.framed) this.frameAll()
    // Changing the size wipes the picture. Draw again at once, before the browser paints, or
    // the view would flash blank all the while a divider or a window is being dragged.
    this.render()
  }

  /** Puts the whole level back in view, from above and to one side. */
  frameAll(): void {
    if (this.disposed) return
    const frame = frameFor(this.bounds, FIELD_OF_VIEW, this.camera.aspect)
    this.camera.position.set(...frame.position)
    this.controls.target.set(...frame.target)
    this.controls.update()
    this.framed = this.bounds !== null
    this.requestRender()
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.win.cancelAnimationFrame(this.pendingFrame)
    this.win.clearTimeout(this.pendingTimer)
    this.controls.removeEventListener('change', this.onControlsChange)
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu)
    this.controls.dispose()
    this.clearOutlines()
    this.cache.clear()
    for (const material of this.materials.values()) material.dispose()
    this.outlineMaterial.dispose()
    this.activePlane.geometry.dispose()
    ;(this.activePlane.material as THREE.Material).dispose()
    this.renderer.dispose()
  }

  private build(shape: Shape): Built {
    const group = new THREE.Group()
    const ceilings: THREE.Mesh[] = []
    for (const solid of solidsFor(shape)) {
      const mesh = new THREE.Mesh(geometryFor(solid), this.materialFor(solid.color))
      if (solid.kind === 'ceiling') ceilings.push(mesh)
      group.add(mesh)
    }
    return { shapeId: shape.id, group, ceilings }
  }

  private discard(built: Built): void {
    this.solids.remove(built.group)
    for (const child of built.group.children) (child as THREE.Mesh).geometry.dispose()
  }

  /** One material per color, shared by every shape of that color. */
  private materialFor(color: string): THREE.ShaderMaterial {
    let material = this.materials.get(color)
    if (!material) {
      material = createGridMaterial(color)
      this.materials.set(color, material)
    }
    return material
  }

  /** A faint plane at the height of the grid being worked on, a little wider than the level. */
  private placeActivePlane(height: number): void {
    const margin = 300
    const b = this.bounds
    const width = b ? Math.max(1000, b.max[0] - b.min[0] + margin * 2) : 2000
    const depth = b ? Math.max(1000, b.max[1] - b.min[1] + margin * 2) : 2000
    this.activePlane.scale.set(width, 1, depth)
    this.activePlane.position.set(
      b ? (b.min[0] + b.max[0]) / 2 : 0,
      height + 0.5,
      b ? (b.min[1] + b.max[1]) / 2 : 0,
    )
  }

  private clearOutlines(): void {
    for (const child of this.outlines.children) (child as THREE.LineSegments).geometry.dispose()
    this.outlines.clear()
  }

  /** Bright edges around every solid of the shapes selected in the editor. */
  private outlineSelection(selected: Set<string>): void {
    this.clearOutlines()
    if (selected.size === 0) return
    for (const built of this.current) {
      if (!selected.has(built.shapeId)) continue
      for (const child of built.group.children) {
        const mesh = child as THREE.Mesh
        if (!mesh.visible) continue
        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(mesh.geometry, 30),
          this.outlineMaterial,
        )
        edges.renderOrder = 1
        this.outlines.add(edges)
      }
    }
  }

  private readonly onContextMenu = (event: Event) => event.preventDefault()

  private readonly onControlsChange = () => {
    // The point being looked at may go down to the lowest thing in the level and no further.
    // The camera is never below that point, so it cannot go under the level either.
    const under = this.floor - this.controls.target.y
    if (under > 0) {
      this.controls.target.y += under
      this.camera.position.y += under
    }
    this.requestRender()
  }

  /**
   * Draws once, soon. A browser gives no animation frames to a window that is hidden or in the
   * background, so a short timer stands behind the frame request and whichever comes first draws.
   */
  private requestRender(): void {
    if (this.disposed || this.pendingFrame || this.pendingTimer) return
    this.pendingFrame = this.win.requestAnimationFrame(this.render)
    this.pendingTimer = this.win.setTimeout(this.render, 120)
  }

  private readonly render = () => {
    this.win.cancelAnimationFrame(this.pendingFrame)
    this.win.clearTimeout(this.pendingTimer)
    this.pendingFrame = 0
    this.pendingTimer = 0
    if (this.disposed) return
    this.renderer.render(this.scene, this.camera)
  }
}
