import * as THREE from 'three'
import type { SolidKind } from '../model/solids'
import type { RayHit } from '../model/surfaces'
import type { Vec2 } from '../model/types'
import type { Ray } from './rays'

const raycaster = new THREE.Raycaster()

/** What a ray landed on: the shape, and the spot on it, in the 3D view's coordinates. */
export interface Pick {
  shapeId: string
  point: [number, number, number]
}

/**
 * The shape whose solid a ray meets first, by the id each mesh carries, and where on it the
 * ray landed; or null. Meshes that are not being drawn are passed over: with ceilings hidden, a
 * click goes through where a ceiling would be and reaches what is inside the room.
 */
export function pickHit(ray: Ray, meshes: THREE.Object3D[]): Pick | null {
  // The raycaster itself takes no notice of whether a mesh is visible.
  const drawn = meshes.filter((mesh) => mesh.visible)
  if (drawn.length === 0) return null
  raycaster.set(new THREE.Vector3(...ray.origin), new THREE.Vector3(...ray.direction))
  for (const hit of raycaster.intersectObjects(drawn, false)) {
    const id: unknown = hit.object.userData.shapeId
    if (typeof id === 'string') {
      return { shapeId: id, point: [hit.point.x, hit.point.y, hit.point.z] }
    }
  }
  return null
}

/** The shape a ray meets first, or null. */
export function pickShape(ray: Ray, meshes: THREE.Object3D[]): string | null {
  return pickHit(ray, meshes)?.shapeId ?? null
}

/** A face looks up when its normal is nearer straight up than 45 degrees. */
const UP = Math.SQRT1_2

/**
 * Every place a ray meets a drawn solid, nearest first: which shape, which kind of solid, whether
 * the face met looks up, how far along the ray and at what height. The 3D Shape tool reads it to
 * tell a top it could build on from a side or a room's floor.
 */
export function pickHits(ray: Ray, meshes: THREE.Object3D[]): RayHit[] {
  const drawn = meshes.filter((mesh) => mesh.visible)
  if (drawn.length === 0) return []
  raycaster.set(new THREE.Vector3(...ray.origin), new THREE.Vector3(...ray.direction))
  const normal = new THREE.Vector3()
  const hits: RayHit[] = []
  for (const hit of raycaster.intersectObjects(drawn, false)) {
    const id: unknown = hit.object.userData.shapeId
    if (typeof id !== 'string' || !hit.face) continue
    normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld)
    hits.push({
      shapeId: id,
      kind: (hit.object.userData.kind as SolidKind | undefined) ?? 'block',
      facingUp: normal.y > UP,
      distance: hit.distance,
      height: hit.point.y,
      // The layout's x and y are three's x and z.
      point: [hit.point.x, hit.point.z],
      ...(Math.hypot(normal.x, normal.z) > 1e-6
        ? { normal: [normal.x / Math.hypot(normal.x, normal.z), normal.z / Math.hypot(normal.x, normal.z)] as Vec2 }
        : {}),
    })
  }
  return hits
}
