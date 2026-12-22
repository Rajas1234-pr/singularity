'use client'

import { Phone } from 'lucide-react'
import { useState } from 'react'
import { CITIES } from '@/lib/cities'
import { EMERGENCY_LABEL } from '@/lib/matching'
import { useMedRoute } from '@/lib/store'
import type { LatLng } from '@/lib/types'
import { cn } from '@/lib/utils'
import { AuditLog } from '@/components/medroute/audit-log'
import { CaseIntake } from '@/components/medroute/case-intake'
import { ImpactPanel } from '@/components/medroute/impact-panel'
import { CityMap } from '@/components/medroute/map'
import { DecisionSupportNote, RankingList, useCurrentPreAlert } from '@/components/medroute/recommendation'
import { formatEta, Panel, StatusPill } from '@/components/medroute/ui-bits'

export function DispatcherView() {
  const city = CITIES[useMedRoute((s) => s.cityId)]
  const cases = useMedRoute((s) => s.cases)
  const [pickup, setPickup] = useState<{ label: string; location: LatLng }>(city.pickupPresets[1])
  const [selected, setSelected] = useState<string | null>(null)
  const active = Object.values(cases)
    .filter((c) => c.status !== 'handed_over')
    .sort((a, b) => b.createdAt - a.createdAt)
  const sel = selected && cases[selected] ? selected : (active[0]?.id ?? null)

  return (
    <div className="grid w-full gap-4 xl:grid-cols-[380px_minmax(0,1fr)_360px]">
      <Panel title="Take a call" action={<Phone className="size-4 text-muted-foreground" aria-hidden />}>
        <CaseIntake mode="dispatcher" pickup={pickup} onPickupChange={setPickup} onCreated={setSelected} />
        <DecisionSupportNote />
      </Panel>

      <div className="flex flex-col gap-4">
        <CityMap
          className="h-[420px] xl:h-[520px]"
          pickup={pickup.location}
          fitTo="city"
          onPick={(p) => setPickup({ label: `Pin ${p[0].toFixed(4)}, ${p[1].toFixed(4)}`, location: p })}
        />
        <Panel title={`Active cases (${active.length})`}>
          {active.length === 0 ? (
            <p className="text-sm text-muted-foreground">No active cases. Create one or press Try a demo.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {active.map((c) => (
                <CaseRow key={c.id} id={c.id} selected={c.id === sel} onSelect={() => setSelected(c.id)} />
              ))}
            </ul>
          )}
        </Panel>
        {sel && (
          <Panel title={`Ranking for ${sel}`}>
            <RankingList caseId={sel} />
          </Panel>
        )}
      </div>

      <div className="flex flex-col gap-4">
        <ImpactPanel caseId={sel} />
        <AuditLog />
      </div>
    </div>
  )
}

function CaseRow({ id, selected, onSelect }: { id: string; selected: boolean; onSelect: () => void }) {
  const c = useMedRoute((s) => s.cases[id])
  const hospitals = useMedRoute((s) => s.hospitals)
  const city = CITIES[useMedRoute((s) => s.cityId)]
  const pa = useCurrentPreAlert(c)
  const h = hospitals.find((x) => x.id === c.destinationId)
  const amb = city.ambulances.find((a) => a.id === c.ambulanceId)
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className={cn('flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-left', selected && 'border-secondary ring-1 ring-secondary')}
      >
        <div className="flex min-w-0 flex-col">
          <span className="font-medium">
            <span className="font-mono">{c.id}</span> · {EMERGENCY_LABEL[c.emergency]} · {c.severity}
          </span>
          <span className="text-xs text-muted-foreground">
            {amb?.callSign} from {c.pickupLabel} → {h?.name ?? 'ranking…'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {pa && <StatusPill status={pa.queued ? 'queued' : pa.status} />}
          <span className="font-mono text-sm tabular-nums">
            {c.status === 'arrived' ? 'arrived' : `${formatEta(c.remainingSeconds)} min`}
          </span>
        </div>
      </button>
    </li>
  )
}
