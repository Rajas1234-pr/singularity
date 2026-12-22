'use client'

import dynamic from 'next/dynamic'
import { cn } from '@/lib/utils'
import { DataTag } from '@/components/medroute/ui-bits'
import type { MapViewProps } from '@/components/medroute/map-view'

const MapView = dynamic(() => import('@/components/medroute/map-view'), {
  ssr: false,
  loading: () => <div className="flex size-full items-center justify-center bg-muted text-sm text-muted-foreground">Loading map…</div>,
})

export function CityMap({ className, ...props }: MapViewProps & { className?: string }) {
  return (
    <div className={cn('relative isolate overflow-hidden rounded-xl border', className)}>
      <MapView {...props} />
      <div className="pointer-events-none absolute top-2 right-2 z-[500] flex gap-1">
        <DataTag kind="REAL" className="bg-card" />
        <span className="rounded-sm bg-card px-1.5 py-px font-mono text-[10px] text-muted-foreground">map · roads</span>
      </div>
    </div>
  )
}
