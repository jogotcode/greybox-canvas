import * as THREE from 'three'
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
