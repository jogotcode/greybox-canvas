import * as THREE from 'three'

const vertexShader = /* glsl */ `
varying vec3 vWorldPosition;
varying vec3 vWorldNormal;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPosition = world.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

// The grid is laid out in the world, not on each shape: a face is drawn with the two world
// axes it lies along most nearly, chosen from the direction the face points. Lines therefore
// run straight on across shapes that touch, as Unreal's world-aligned grid materials do.
const fragmentShader = /* glsl */ `
uniform vec3 uColor;
varying vec3 vWorldPosition;
varying vec3 vWorldNormal;

// 1.0 on a line, 0.0 between lines. Lines stay about "width" pixels wide at any distance and
// fade out once the cells are too small on screen to be told apart.
float gridLines(vec2 coord, float spacing, float width) {
  vec2 cell = coord / spacing;
  vec2 change = fwidth(cell);
  vec2 toLine = abs(fract(cell - 0.5) - 0.5) / max(change, vec2(1e-6));
  float line = 1.0 - clamp(min(toLine.x, toLine.y) - (width - 1.0), 0.0, 1.0);
  float crowded = clamp(max(change.x, change.y) * 2.5, 0.0, 1.0);
  return line * (1.0 - crowded);
}

void main() {
  vec3 normal = normalize(vWorldNormal);
  vec3 facing = abs(normal);
  vec2 coord;
  // The small allowance settles the tie on a face turned exactly 45 degrees, where the two
  // sideways parts of its direction are equal and rounding could otherwise pick differently
  // from one pixel to the next.
  if (facing.y >= facing.x && facing.y >= facing.z) coord = vWorldPosition.xz;
  else if (facing.x >= facing.z - 0.001) coord = vWorldPosition.zy;
  else coord = vWorldPosition.xy;

  float major = gridLines(coord, 100.0, 1.4);
  float minor = gridLines(coord, 50.0, 1.0);

  // One fixed light from above and to one side, plus an even fill, so tops, walls and edges
  // read apart without any light being set up by the user.
  // Faces turned away from the light keep getting darker the further they turn, so two walls
  // meeting at a corner differ on the shadow side as well as the lit one.
  vec3 light = normalize(vec3(0.45, 0.8, 0.35));
  float shade = 0.45 + 0.55 * (0.5 + 0.5 * dot(normal, light));
  vec3 face = uColor * shade;
  vec3 ink = mix(face, vec3(0.05, 0.08, 0.12), 0.6);
  gl_FragColor = vec4(mix(face, ink, max(major, minor * 0.45)), 1.0);
}
`

/** The red, green and blue of a "#rrggbb" color as numbers from 0 to 1. Unreadable gives grey. */
export function hexToRgb(hex: string): [number, number, number] {
  const match = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim())
  if (!match) return [0.6, 0.6, 0.6]
  return [parseInt(match[1], 16) / 255, parseInt(match[2], 16) / 255, parseInt(match[3], 16) / 255]
}

/**
 * The greybox grid material: a flat color with a world-aligned grid of lines, one every 100 cm
 * and a fainter one every 50 cm. The color is used exactly as picked, with no conversion, so a
 * shape looks the same color here as in the 2D editor.
 */
export function createGridMaterial(color: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Vector3(...hexToRgb(color)) } },
    vertexShader,
    fragmentShader,
    // Faces sit a hair behind lines drawn in the same plane, the ground grid and the outline of
    // a selected shape, so those lines show cleanly instead of flickering through the face.
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  })
}
