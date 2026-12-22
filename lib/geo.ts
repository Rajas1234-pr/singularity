import type { LatLng } from '@/lib/types'

const R = 6371000

export function haversine(a: LatLng, b: LatLng): number {
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b[0] - a[0])
  const dLng = toRad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/** Approximate distance (m) from point p to segment ab using a local equirectangular projection. */
export function pointToSegment(p: LatLng, a: LatLng, b: LatLng): number {
  const k = Math.cos((p[0] * Math.PI) / 180)
  const toXY = (q: LatLng) => [q[1] * k * 111320, q[0] * 110540]
  const [px, py] = toXY(p)
  const [ax, ay] = toXY(a)
  const [bx, by] = toXY(b)
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2))
  const cx = ax + t * dx
  const cy = ay + t * dy
  return Math.hypot(px - cx, py - cy)
}

export function distanceToPolyline(p: LatLng, path: LatLng[]): number {
  let min = Infinity
  for (let i = 0; i < path.length - 1; i++) min = Math.min(min, pointToSegment(p, path[i], path[i + 1]))
  return min
}

/** Evenly sample a polyline down to at most n points (keeps endpoints). */
export function samplePath(path: LatLng[], n = 80): LatLng[] {
  if (path.length <= n) return path
  const step = (path.length - 1) / (n - 1)
  return Array.from({ length: n }, (_, i) => path[Math.round(i * step)])
}

/** Straight-line interpolation, used when no road geometry is available. */
export function interpolateLine(a: LatLng, b: LatLng, n = 24): LatLng[] {
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1)
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] as LatLng
  })
}

export function pathLength(path: LatLng[]): number {
  let d = 0
  for (let i = 0; i < path.length - 1; i++) d += haversine(path[i], path[i + 1])
  return d
}

/** Position at fraction t (0-1) along the path, by distance. */
export function pointAlong(path: LatLng[], t: number): LatLng {
  if (path.length === 0) return [0, 0]
  if (t <= 0 || path.length === 1) return path[0]
  if (t >= 1) return path[path.length - 1]
  const total = pathLength(path)
  let target = total * t
  for (let i = 0; i < path.length - 1; i++) {
    const seg = haversine(path[i], path[i + 1])
    if (target <= seg) {
      const f = seg === 0 ? 0 : target / seg
      return [path[i][0] + (path[i + 1][0] - path[i][0]) * f, path[i][1] + (path[i + 1][1] - path[i][1]) * f]
    }
    target -= seg
  }
  return path[path.length - 1]
}
