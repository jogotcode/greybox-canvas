import * as THREE from 'three'
import type { Solid } from '../model/solids'
import type { Vec2 } from '../model/types'

/**
 * Where a point of the layout is in three.js space. The layout's x stays x, height becomes
 * three.js's up axis, y, and the layout's y becomes z. One unit is one centimeter. Seen from
 * directly above with the layout's +y toward the viewer, the 3D picture matches the 2D canvas.
 */
export function toThree(x: number, y: number, z: number): [number, number, number] {
  return [x, z, y]
}

/**
 * An outline as flat points with y negated, wound the way asked for. three.js only corrects a
 * hole's winding when it also had to correct the outline's, so both are fixed here: the outline
 * one way round and a hole the other. A hole wound the same way as its outline would have its
 * sides facing into the wall.
 */
function flat(points: Vec2[], clockwise: boolean): THREE.Vector2[] {
  const out = points.map(([x, y]) => new THREE.Vector2(x, -y))
  return THREE.ShapeUtils.isClockWise(out) === clockwise ? out : out.reverse()
}

/**
 * The mesh geometry of one solid, already in its place in the world.
 *
 * The outline is drawn in a flat plane with its y negated, raised along that plane's z by the
 * solid's height, then turned a quarter turn about x so that z points up and the negated y
 * comes back as the layout's own y. Negating first and then turning is a pure rotation, so the
 * faces keep pointing outward; mapping the axes directly would mirror the solid inside out.
 */
export function geometryFor(solid: Solid): THREE.BufferGeometry {
  const outline = new THREE.Shape(flat(solid.outline, true))
  if (solid.hole) outline.holes.push(new THREE.Path(flat(solid.hole, false)))
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: solid.top - solid.bottom,
    bevelEnabled: false,
  })
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, solid.bottom, 0)
  return geometry
}
