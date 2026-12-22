import { distanceToPolyline, haversine, interpolateLine, samplePath } from '@/lib/geo'
import type { CityConfig, LatLng, RouteResult } from '@/lib/types'

/**
 * Road geometry and free-flow durations come from the public OSRM demo server (REAL roads, OSM data).
 * Congestion and flood penalties are SIMULATED from the city config.
 */
const OSRM = 'https://router.project-osrm.org'
/** Ambulances with sirens move faster than general traffic (SIMULATED). */
const AMBULANCE_FACTOR = 0.82
const CORRIDOR_RADIUS_M = 350

export interface TrafficContext {
  city: CityConfig
  hour: number
  activeFloodIds: string[]
}

export function isPeak(city: CityConfig, hour: number) {
  return city.peakWindows.find((w) => hour >= w.startHour && hour < w.endHour) ?? null
}

async function fetchJson(url: string, timeoutMs = 7000) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok) throw new Error(`OSRM ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

const coord = (p: LatLng) => `${p[1].toFixed(5)},${p[0].toFixed(5)}`

/** Apply simulated congestion + flood penalties to a road geometry. */
export function applyTraffic(geometry: LatLng[], baseSeconds: number, ctx: TrafficContext) {
  const pts = samplePath(geometry, 60)
  const peak = isPeak(ctx.city, ctx.hour)
  const baseMult = ctx.city.hourlyBaseMultiplier[ctx.hour] ?? 1

  let weighted = 0
  let onCorridor = 0
  const corridorsHit: string[] = []
  for (const c of ctx.city.corridors) {
    const near = pts.filter((p) => distanceToPolyline(p, c.path) <= CORRIDOR_RADIUS_M).length / pts.length
    if (near >= 0.08) {
      corridorsHit.push(c.name)
      const share = Math.min(near, 1 - onCorridor)
      onCorridor += share
      weighted += share * (peak ? c.peakMultiplier : c.offPeakMultiplier) * (peak ? 1 : baseMult)
    }
  }
  const factor = weighted + (1 - onCorridor) * baseMult

  const floodCrossed: string[] = []
  let floodPenaltySeconds = 0
  for (const z of ctx.city.floodZones) {
    if (!ctx.activeFloodIds.includes(z.id)) continue
    if (pts.some((p) => haversine(p, z.center) <= z.radiusMeters)) {
      floodCrossed.push(z.name)
      floodPenaltySeconds += z.penaltySeconds
    }
  }

  const etaSeconds = baseSeconds * AMBULANCE_FACTOR * factor + floodPenaltySeconds
  return { etaSeconds, congestionFactor: factor, corridorsHit, floodCrossed, floodPenaltySeconds }
}

/** Offline / fallback estimate from straight-line distance. */
export function estimateRoute(from: LatLng, to: LatLng, ctx: TrafficContext, source: RouteResult['source'] = 'estimate'): RouteResult {
  const distance = haversine(from, to) * 1.35
  const baseSeconds = distance / (32 / 3.6)
  const geometry = interpolateLine(from, to)
  const t = applyTraffic(geometry, baseSeconds, ctx)
  return { geometry, baseSeconds, distanceMeters: distance, floodAvoided: [], source, ...t }
}

/** ETA to many destinations at once via the OSRM table service. */
export async function etasTo(from: LatLng, destinations: { id: string; location: LatLng }[], ctx: TrafficContext, offline: boolean) {
  const out: Record<string, number> = {}
  let durations: (number | null)[] | null = null
  let source: 'osrm' | 'estimate' = 'estimate'
  if (!offline) {
    try {
      const coords = [from, ...destinations.map((d) => d.location)].map(coord).join(';')
      const data = await fetchJson(`${OSRM}/table/v1/driving/${coords}?sources=0&annotations=duration`)
      durations = data.durations?.[0]?.slice(1) ?? null
      if (durations) source = 'osrm'
    } catch {
      durations = null
    }
  }
  destinations.forEach((d, i) => {
    const base = durations?.[i]
    if (typeof base === 'number') {
      out[d.id] = applyTraffic(interpolateLine(from, d.location), base, ctx).etaSeconds
    } else {
      out[d.id] = estimateRoute(from, d.location, ctx).etaSeconds
    }
  })
  return { etas: out, source }
}

/** Full road route, choosing an OSRM alternative that avoids active flood zones when possible. */
export async function routeTo(from: LatLng, to: LatLng, ctx: TrafficContext, offline: boolean): Promise<RouteResult> {
  if (offline) return estimateRoute(from, to, ctx, 'cached')
  try {
    const data = await fetchJson(
      `${OSRM}/route/v1/driving/${coord(from)};${coord(to)}?overview=full&geometries=geojson&alternatives=3`,
    )
    const routes: { geometry: { coordinates: [number, number][] }; duration: number; distance: number }[] = data.routes ?? []
    if (!routes.length) throw new Error('no route')
    const scored = routes.map((r) => {
      const geometry = r.geometry.coordinates.map(([lng, lat]) => [lat, lng] as LatLng)
      return { geometry, base: r.duration, distance: r.distance, ...applyTraffic(geometry, r.duration, ctx) }
    })
    const primary = scored[0]
    const best = scored.reduce((a, b) => (b.etaSeconds < a.etaSeconds ? b : a))
    const floodAvoided = primary.floodCrossed.filter((z) => !best.floodCrossed.includes(z))
    return {
      geometry: best.geometry,
      baseSeconds: best.base,
      distanceMeters: best.distance,
      etaSeconds: best.etaSeconds,
      congestionFactor: best.congestionFactor,
      floodPenaltySeconds: best.floodPenaltySeconds,
      floodCrossed: best.floodCrossed,
      floodAvoided,
      corridorsHit: best.corridorsHit,
      source: 'osrm',
    }
  } catch {
    return estimateRoute(from, to, ctx)
  }
}
