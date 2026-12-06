import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { levelBounds, solidsFor } from '../model/solids'
import type { Box3 } from '../model/solids'
import type { Shape, Vec2 } from '../model/types'
import { floorHeight, frameFor } from './framing'
import { geometryFor } from './geometry'
import { createGridMaterial } from './gridMaterial'
import { MeshCache } from './meshCache'
import type { RayHit } from '../model/surfaces'
import { pickHit, pickHits } from './picking'
import type { Pick } from './picking'
import type { Ray } from './rays'

/** What the level view needs to know to draw: all of it comes from the editor's store. */
export interface LevelInput {
  shapes: Shape[]
  selection: string[]
  /** Whether the ceilings of rooms are drawn. */
  ceilings: boolean
  /** The height of the grid being worked on, shown as a faint plane. */
  activeHeight: number
  /**
   * Where the lift arrow stands: over this point of the layout, with its foot at this height.
   * Null when there is nothing to lift.
   */
  arrow: { at: Vec2; height: number } | null
}

/**
 * A mark a tool leaves on a level plane: an outline through points of the layout, at a height.
 * It is not a shape and is not in the layout. `drawing` is false for the hint of what a click
 * would place, and true for a shape that is being drawn.
 */
export interface ToolMark {
  points: Vec2[]
  height: number
  drawing: boolean
}

/**
 * The corners of a side face being built off, in order round it, each as x, height and the
 * layout's y. Drawn as an outline so the user can see which face a new shape will sit against.
 */
export type FaceMark = [number, number, number][]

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
/** How tall the lift arrow is on screen, in pixels, at any distance. */
const ARROW_PIXELS = 84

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
  private readonly hoverMaterial = new THREE.LineBasicMaterial({
    color: '#eef3fa',
    transparent: true,
    opacity: 0.55,
  })
  private readonly hoverOutline = new THREE.Group()
  private readonly arrow = new THREE.Group()
  /** A tool's mark: one flat closed line, drawn over everything. Never a solid. */
  private readonly mark: THREE.LineLoop
  private readonly markHint = new THREE.LineBasicMaterial({
    color: '#eef3fa',
    transparent: true,
    opacity: 0.6,
    depthTest: false,
  })
  private readonly markDrawing = new THREE.LineBasicMaterial({
    color: ACCENT,
    transparent: true,
    depthTest: false,
  })
  private markKey = ''
  /** The outline of the side face a new shape is being built off. Never a solid. */
  private readonly faceMark: THREE.LineLoop
  /** A see-through fill over that face, so it stands out from the shape's own edges. */
  private readonly faceFill: THREE.Mesh
  private readonly faceFillMaterial = new THREE.MeshBasicMaterial({
    color: ACCENT,
    transparent: true,
    opacity: 0.5,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  private faceKey = ''
  private readonly arrowProxy: THREE.Mesh
  private readonly raycaster = new THREE.Raycaster()
  private selected = new Set<string>()
  private hovered: string | null = null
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

    // The lift arrow: a shaft and a head, one unit tall, standing on its own origin. It is
    // drawn over everything, so it is never hidden behind the shapes it lifts, and scaled at
    // every draw so it is the same size on screen at any distance. A wider cylinder nobody
    // sees takes the pointer's ray, so the arrow is easy to grab.
    const arrowMaterial = new THREE.MeshBasicMaterial({
      color: ACCENT,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    })
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.7, 12), arrowMaterial)
    shaft.position.y = 0.35
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.3, 16), arrowMaterial)
    head.position.y = 0.85
    this.arrowProxy = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.17, 1.1, 8),
      new THREE.MeshBasicMaterial({ visible: false }),
    )
    this.arrowProxy.position.y = 0.5
    shaft.renderOrder = 10
    head.renderOrder = 10
    this.arrow.add(shaft, head, this.arrowProxy)
    this.arrow.visible = false
    // The tool mark shows where a shape will land, so it is drawn over the shapes in front
    // of it, under the arrow. It is not among the meshes a ray can pick.
    this.mark = new THREE.LineLoop(new THREE.BufferGeometry(), this.markHint)
    this.mark.visible = false
    this.mark.renderOrder = 9
    this.mark.frustumCulled = false
    // The face being built off: in the accent colour, over everything, beside the floor mark.
    this.faceMark = new THREE.LineLoop(new THREE.BufferGeometry(), this.markDrawing)
    this.faceMark.visible = false
    this.faceMark.renderOrder = 9
    this.faceMark.frustumCulled = false
    this.faceFill = new THREE.Mesh(new THREE.BufferGeometry(), this.faceFillMaterial)
    this.faceFill.visible = false
    this.faceFill.renderOrder = 8
    this.faceFill.frustumCulled = false
    this.scene.add(this.hoverOutline, this.mark, this.faceFill, this.faceMark, this.arrow)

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
    this.selected = new Set(input.selection)
    this.outlineSelection(this.selected)
    this.outlineHover()
    this.arrow.visible = input.arrow !== null
    if (input.arrow) {
      this.arrow.position.set(input.arrow.at[0], input.arrow.height, input.arrow.at[1])
      this.sizeArrow()
    }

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

  /** The ray the pointer makes at a place in the window, from the camera through that place. */
  rayAt(clientX: number, clientY: number): Ray {
    const box = this.renderer.domElement.getBoundingClientRect()
    const x = ((clientX - box.left) / Math.max(box.width, 1)) * 2 - 1
    const y = 1 - ((clientY - box.top) / Math.max(box.height, 1)) * 2
    this.camera.updateMatrixWorld()
    this.raycaster.setFromCamera(new THREE.Vector2(x, y), this.camera)
    const { origin, direction } = this.raycaster.ray
    return {
      origin: [origin.x, origin.y, origin.z],
      direction: [direction.x, direction.y, direction.z],
    }
  }

  /** The shape a ray meets first among those drawn, and where it lands on it; or null. */
  hitAt(ray: Ray): Pick | null {
    return pickHit(
      ray,
      this.current.flatMap((built) => built.group.children),
    )
  }

  /** Every place a ray meets a drawn solid, nearest first. */
  hitsAt(ray: Ray): RayHit[] {
    return pickHits(
      ray,
      this.current.flatMap((built) => built.group.children),
    )
  }

  /** Whether a ray lands on the lift arrow. */
  arrowAt(ray: Ray): boolean {
    if (!this.arrow.visible) return false
    this.sizeArrow()
    this.arrow.updateMatrixWorld(true)
    this.raycaster.set(new THREE.Vector3(...ray.origin), new THREE.Vector3(...ray.direction))
    return this.raycaster.intersectObject(this.arrowProxy, false).length > 0
  }

  /** Shows which shape a click would pick: a pale outline. Null, or a selected shape, shows none. */
  setHover(shapeId: string | null): void {
    if (this.disposed || shapeId === this.hovered) return
    this.hovered = shapeId
    this.outlineHover()
    this.requestRender()
  }

  /** Shows a tool's mark on its plane, or with null takes it away. */
  setOutline(mark: ToolMark | null): void {
    if (this.disposed) return
    const key = mark ? JSON.stringify(mark) : ''
    if (key === this.markKey) return
    this.markKey = key
    this.mark.visible = mark !== null
    if (mark) {
      this.mark.geometry.dispose()
      this.mark.geometry = new THREE.BufferGeometry().setFromPoints(
        mark.points.map(([x, y]) => new THREE.Vector3(x, mark.height, y)),
      )
      this.mark.material = mark.drawing ? this.markDrawing : this.markHint
    }
    this.requestRender()
  }

  /** Outlines the side face a new shape is being built off, or with null takes it away. */
  setFaceOutline(face: FaceMark | null): void {
    if (this.disposed) return
    const key = face ? JSON.stringify(face) : ''
    if (key === this.faceKey) return
    this.faceKey = key
    this.faceMark.visible = face !== null
    this.faceFill.visible = face !== null
    if (face) {
      const corners = face.map(([x, height, y]) => new THREE.Vector3(x, height, y))
      this.faceMark.geometry.dispose()
    this.faceFill.geometry.dispose()
    this.faceFillMaterial.dispose()
      this.faceMark.geometry = new THREE.BufferGeometry().setFromPoints(corners)
      this.faceFill.geometry.dispose()
      // Two triangles across the four corners.
      this.faceFill.geometry = new THREE.BufferGeometry().setFromPoints([
        corners[0], corners[1], corners[2], corners[0], corners[2], corners[3],
      ])
    }
    this.requestRender()
  }

  /** Lets the camera respond to the mouse, or not, for the length of a drag that moves a shape. */
  setCameraEnabled(enabled: boolean): void {
    this.controls.enabled = enabled
  }

  /** Where a point of the level is on the canvas, in pixels from its top-left corner. */
  screenPoint(x: number, y: number, height: number): Vec2 {
    const box = this.renderer.domElement.getBoundingClientRect()
    this.camera.updateMatrixWorld()
    const at = new THREE.Vector3(x, height, y).project(this.camera)
    return [((at.x + 1) / 2) * box.width, ((1 - at.y) / 2) * box.height]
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
    this.clearGroup(this.hoverOutline)
    for (const child of this.arrow.children) {
      const mesh = child as THREE.Mesh
      mesh.geometry.dispose()
    }
    ;(this.arrowProxy.material as THREE.Material).dispose()
    ;((this.arrow.children[0] as THREE.Mesh).material as THREE.Material).dispose()
    this.hoverMaterial.dispose()
    this.mark.geometry.dispose()
    this.markHint.dispose()
    this.markDrawing.dispose()
    this.faceMark.geometry.dispose()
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
      // Picking reads this to say which shape a ray landed on.
      mesh.userData.shapeId = shape.id
      // And this, whether it was a top, a wall, a floor or a ceiling.
      mesh.userData.kind = solid.kind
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

  private clearGroup(group: THREE.Group): void {
    for (const child of group.children) (child as THREE.LineSegments).geometry.dispose()
    group.clear()
  }

  /** A pale outline on the shape under the pointer, unless it is already selected. */
  private outlineHover(): void {
    this.clearGroup(this.hoverOutline)
    const id = this.hovered
    if (id === null || this.selected.has(id)) return
    const built = this.current.find((b) => b.shapeId === id)
    if (!built) return
    for (const child of built.group.children) {
      const mesh = child as THREE.Mesh
      if (!mesh.visible) continue
      this.hoverOutline.add(
        new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 30), this.hoverMaterial),
      )
    }
  }

  /** Scales the arrow so that it is the same height on screen however far away it is. */
  private sizeArrow(): void {
    if (!this.arrow.visible) return
    const distance = this.camera.position.distanceTo(this.arrow.position)
    const viewHeight = Math.max(this.renderer.domElement.clientHeight, 1)
    const worldPerPixel =
      (2 * distance * Math.tan((FIELD_OF_VIEW * Math.PI) / 360)) / viewHeight
    this.arrow.scale.setScalar(Math.max(worldPerPixel * ARROW_PIXELS, 1e-3))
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
    this.sizeArrow()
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
    this.sizeArrow()
    this.renderer.render(this.scene, this.camera)
  }
}
