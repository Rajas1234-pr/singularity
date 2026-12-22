'use client'

import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { useEffect, useMemo } from 'react'
import { Circle, CircleMarker, MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import { CITIES } from '@/lib/cities'
import { isPeak } from '@/lib/routing'
import { useMedRoute } from '@/lib/store'
import type { LatLng } from '@/lib/types'

export interface MapViewProps {
  caseIds?: string[]
  pickup?: LatLng | null
  onPick?: (p: LatLng) => void
  highlightHospitalId?: string | null
  fitTo?: 'route' | 'city'
}

const COLORS = {
  ink: 'oklch(0.24 0.035 258)',
  red: 'oklch(0.56 0.205 27)',
  green: 'oklch(0.52 0.12 158)',
  slate: 'oklch(0.48 0.02 255)',
}

function ambulanceIcon(label: string) {
  return L.divIcon({
    className: '',
    iconSize: [0, 0],
    html: `<div style="transform:translate(-50%,-50%);display:flex;align-items:center;gap:4px;white-space:nowrap">
      <span style="display:block;width:16px;height:16px;border-radius:4px;background:${COLORS.red};border:2px solid white;box-shadow:0 0 0 2px ${COLORS.red}"></span>
      <span style="font:600 11px var(--font-mono);background:white;color:${COLORS.ink};padding:1px 4px;border-radius:3px;border:1px solid ${COLORS.ink}">${label}</span>
    </div>`,
  })
}

function PickHandler({ onPick }: { onPick?: (p: LatLng) => void }) {
  useMapEvents({
    click(e) {
      onPick?.([e.latlng.lat, e.latlng.lng])
    },
  })
  return null
}

function Fit({ points }: { points: LatLng[] }) {
  const map = useMap()
  const key = points.map((p) => p.join(',')).join('|')
  useEffect(() => {
    if (points.length >= 2) map.fitBounds(L.latLngBounds(points), { padding: [30, 30], maxZoom: 14 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map])
  return null
}

export default function MapView({ caseIds, pickup, onPick, highlightHospitalId, fitTo = 'route' }: MapViewProps) {
  const cityId = useMedRoute((s) => s.cityId)
  const hospitals = useMedRoute((s) => s.hospitals)
  const cases = useMedRoute((s) => s.cases)
  const activeFloodIds = useMedRoute((s) => s.activeFloodIds)
  const hour = useMedRoute((s) => (s.clockMode === 'live' ? s.hour() : s.simHour))
  const city = CITIES[cityId]
  const peak = isPeak(city, hour)

  const shown = useMemo(
    () =>
      Object.values(cases).filter(
        (c) => (caseIds ? caseIds.includes(c.id) : true) && c.status !== 'handed_over',
      ),
    [cases, caseIds],
  )

  const fitPoints: LatLng[] = useMemo(() => {
    if (fitTo === 'city') return []
    const pts: LatLng[] = []
    for (const c of shown) {
      if (c.route) {
        pts.push(c.position)
        const h = hospitals.find((x) => x.id === c.destinationId)
        if (h) pts.push(h.location)
      } else pts.push(c.pickup)
    }
    if (pickup && pts.length) pts.push(pickup)
    return pts
  }, [shown, hospitals, pickup, fitTo])

  return (
    <MapContainer center={city.center} zoom={city.zoom} className="size-full" scrollWheelZoom attributionControl>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · Routing <a href="https://project-osrm.org">OSRM</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <PickHandler onPick={onPick} />
      <Fit points={fitPoints} />

      {peak &&
        city.corridors.map((c) => (
          <Polyline key={c.id} positions={c.path} pathOptions={{ color: COLORS.red, weight: 7, opacity: 0.18 }}>
            <Tooltip sticky>
              {c.name}: peak congestion ×{c.peakMultiplier} (SIMULATED)
            </Tooltip>
          </Polyline>
        ))}

      {city.floodZones
        .filter((z) => activeFloodIds.includes(z.id))
        .map((z) => (
          <Circle
            key={z.id}
            center={z.center}
            radius={z.radiusMeters}
            pathOptions={{ color: COLORS.ink, weight: 1.5, dashArray: '4 4', fillColor: COLORS.slate, fillOpacity: 0.35 }}
          >
            <Tooltip>{z.name}: waterlogged, closed (SIMULATED)</Tooltip>
          </Circle>
        ))}

      {shown.map((c) =>
        c.route ? (
          <Polyline
            key={`r-${c.id}`}
            positions={c.route.geometry}
            pathOptions={{ color: COLORS.ink, weight: 5, opacity: 0.85, dashArray: c.route.source === 'osrm' ? undefined : '6 8' }}
          />
        ) : null,
      )}

      {hospitals.map((h) => {
        const highlighted = h.id === highlightHospitalId || shown.some((c) => c.destinationId === h.id)
        const color = h.readinessSource === 'none' ? COLORS.slate : COLORS.green
        return (
          <CircleMarker
            key={h.id}
            center={h.location}
            radius={highlighted ? 10 : 7}
            pathOptions={{
              color: highlighted ? COLORS.ink : 'white',
              weight: highlighted ? 3 : 2,
              fillColor: color,
              fillOpacity: 1,
            }}
          >
            <Tooltip direction="top" permanent={highlighted}>
              <span className="font-medium">{h.name}</span>
              {!highlighted && <span className="block text-xs">{h.operator} · {h.area}</span>}
            </Tooltip>
          </CircleMarker>
        )
      })}

      {shown.map((c) => (
        <Marker key={`a-${c.id}`} position={c.position} icon={ambulanceIcon(c.id)} />
      ))}

      {pickup && (
        <CircleMarker center={pickup} radius={8} pathOptions={{ color: COLORS.red, weight: 3, fillColor: 'white', fillOpacity: 1 }}>
          <Tooltip direction="top">Pickup</Tooltip>
        </CircleMarker>
      )}
    </MapContainer>
  )
}
