import type { Shape, Vec2 } from './types'

/** Exact sine and cosine for right angles so axis-aligned shapes never pick up float noise. */
function sinCos(degrees: number): [number, number] {
  const d = ((degrees % 360) + 360) % 360
  if (d === 0) return [0, 1]
  if (d === 90) return [1, 0]
  if (d === 180) return [0, -1]
  if (d === 270) return [-1, 0]
  const r = (d * Math.PI) / 180
  return [Math.sin(r), Math.cos(r)]
}

/** Rotates about the origin. Positive degrees are clockwise on screen (y points down). */
export function rotatePoint(p: Vec2, degrees: number): Vec2 {
  const [s, c] = sinCos(degrees)
  if (s === 0 && c === 1) return [p[0], p[1]]
  // Adding 0 turns a negative zero into a plain zero.
  return [p[0] * c - p[1] * s + 0, p[0] * s + p[1] * c + 0]
}

export function toWorld(shape: Pick<Shape, 'position' | 'rotation' | 'footprint'>): Vec2[] {
  return shape.footprint.map((p) => {
    const [x, y] = rotatePoint(p, shape.rotation)
    return [x + shape.position[0], y + shape.position[1]]
  })
}

export interface Bounds {
  min: Vec2
  max: Vec2
  width: number
  height: number
  center: Vec2
}

export function bounds(points: Vec2[]): Bounds {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of points) {
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  return {
    min: [minX, minY],
    max: [maxX, maxY],
    width: maxX - minX,
    height: maxY - minY,
    center: [(minX + maxX) / 2, (minY + maxY) / 2],
  }
}

/** Moves points so their bounding-box centre sits on the origin. */
export function recenter(points: Vec2[]): { footprint: Vec2[]; center: Vec2 } {
  const { center } = bounds(points)
  return {
    center,
    footprint: points.map(([x, y]) => [x - center[0], y - center[1]]),
  }
}

/** Shoelace area. Positive means clockwise on screen, because y points down. */
export function signedArea(points: Vec2[]): number {
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i]
    const [x2, y2] = points[(i + 1) % points.length]
    sum += x1 * y2 - x2 * y1
  }
  return sum / 2
}

export function normalizeClockwise(points: Vec2[]): Vec2[] {
  return signedArea(points) < 0 ? [...points].reverse() : points
}

function orientation(a: Vec2, b: Vec2, c: Vec2): number {
  return Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
}

function onSegment(a: Vec2, b: Vec2, p: Vec2): boolean {
  return (
    Math.min(a[0], b[0]) <= p[0] &&
    p[0] <= Math.max(a[0], b[0]) &&
    Math.min(a[1], b[1]) <= p[1] &&
    p[1] <= Math.max(a[1], b[1])
  )
}

function segmentsIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const o1 = orientation(a, b, c)
  const o2 = orientation(a, b, d)
  const o3 = orientation(c, d, a)
  const o4 = orientation(c, d, b)
  if (o1 !== o2 && o3 !== o4) return true
  if (o1 === 0 && onSegment(a, b, c)) return true
  if (o2 === 0 && onSegment(a, b, d)) return true
  if (o3 === 0 && onSegment(c, d, a)) return true
  if (o4 === 0 && onSegment(c, d, b)) return true
  return false
}

/** True when any two non-adjacent edges of the closed polygon touch or cross. */
export function isSelfIntersecting(points: Vec2[]): boolean {
  const n = points.length
  if (n < 4) return false
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const adjacent = j === i + 1 || (i === 0 && j === n - 1)
      if (adjacent) continue
      if (segmentsIntersect(points[i], points[(i + 1) % n], points[j], points[(j + 1) % n])) {
        return true
      }
    }
  }
  return false
}

export type PolygonProblem = 'tooFew' | 'noArea' | 'crossing'

/** Says why a closed polygon cannot be a shape's footprint, or null when it is fine. */
export function polygonProblem(points: Vec2[]): PolygonProblem | null {
  if (points.length < 3) return 'tooFew'
  if (isSelfIntersecting(points)) return 'crossing'
  if (Math.abs(signedArea(points)) < 1e-9) return 'noArea'
  return null
}

/** True for a four-point polygon whose edges alternate horizontal and vertical. */
export function isAxisAlignedRect(points: Vec2[]): boolean {
  if (points.length !== 4) return false
  const xs = new Set(points.map((p) => p[0]))
  const ys = new Set(points.map((p) => p[1]))
  if (xs.size !== 2 || ys.size !== 2) return false
  for (let i = 0; i < 4; i++) {
    const a = points[i]
    const b = points[(i + 1) % 4]
    const horizontal = a[1] === b[1] && a[0] !== b[0]
    const vertical = a[0] === b[0] && a[1] !== b[1]
    if (!horizontal && !vertical) return false
  }
  return true
}

/**
 * Scales a local footprint about the origin. Negative factors are treated as positive so the
 * footprint is never mirrored, and neither side may shrink below minSize centimeters.
 */
export function bakeScale(points: Vec2[], sx: number, sy: number, minSize = 1): Vec2[] {
  const b = bounds(points)
  const fx = b.width > 0 ? Math.max(Math.abs(sx), minSize / b.width) : Math.abs(sx)
  const fy = b.height > 0 ? Math.max(Math.abs(sy), minSize / b.height) : Math.abs(sy)
  return points.map(([x, y]) => [x * fx, y * fy])
}

/** Shortest distance from p to the segment from a to b. */
export function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const lengthSquared = dx * dx + dy * dy
  let t = lengthSquared === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
}

/** Index i of the edge from points[i] to points[i + 1] that lies closest to p. */
export function nearestEdgeIndex(points: Vec2[], p: Vec2): number {
  let best = 0
  let bestDistance = Infinity
  for (let i = 0; i < points.length; i++) {
    const d = distanceToSegment(p, points[i], points[(i + 1) % points.length])
    if (d < bestDistance) {
      bestDistance = d
      best = i
    }
  }
  return best
}

/**
 * Stretches a footprint about its bounding-box centre so the box becomes exactly width x height.
 * Vertices on the edge of the box land exactly on the new edge, with no floating-point drift.
 * An axis with no extent is left alone.
 */
export function resizeFootprint(points: Vec2[], width: number, height: number): Vec2[] {
  const b = bounds(points)
  const axis = (v: number, min: number, max: number, center: number, size: number) => {
    const extent = max - min
    if (extent === 0) return v
    if (v === min) return center - size / 2
    if (v === max) return center + size / 2
    return center + (v - center) * (size / extent)
  }
  return points.map(([x, y]) => [
    axis(x, b.min[0], b.max[0], b.center[0], width),
    axis(y, b.min[1], b.max[1], b.center[1], height),
  ])
}

/** Converts a world point into a shape's local space. The inverse of toWorld for one point. */
export function toLocal(shape: Pick<Shape, 'position' | 'rotation'>, world: Vec2): Vec2 {
  return rotatePoint(
    [world[0] - shape.position[0], world[1] - shape.position[1]],
    -shape.rotation,
  )
}
