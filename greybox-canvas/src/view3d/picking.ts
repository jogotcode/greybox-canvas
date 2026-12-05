import * as THREE from 'three'
import type { Ray } from './rays'

const raycaster = new THREE.Raycaster()

/**
 * The shape whose solid a ray meets first, by the id each mesh carries, or null. Meshes that
 * are not being drawn are passed over: with ceilings hidden, a click goes through where a
 * ceiling would be and reaches what is inside the room.
 */
export function pickShape(ray: Ray, meshes: THREE.Object3D[]): string | null {
  // The raycaster itself takes no notice of whether a mesh is visible.
  const drawn = meshes.filter((mesh) => mesh.visible)
  if (drawn.length === 0) return null
  raycaster.set(new THREE.Vector3(...ray.origin), new THREE.Vector3(...ray.direction))
  for (const hit of raycaster.intersectObjects(drawn, false)) {
    const id: unknown = hit.object.userData.shapeId
    if (typeof id === 'string') return id
  }
  return null
}
