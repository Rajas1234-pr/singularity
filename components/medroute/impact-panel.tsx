'use client'

import { DOOR_TO_TREATMENT, EMERGENCY_LABEL, TRANSFER_DELAY_MIN } from '@/lib/matching'
import { transferEstimate, useMedRoute } from '@/lib/store'
import { cn } from '@/lib/utils'
import { DataTag, Panel } from '@/components/medroute/ui-bits'

export function ImpactPanel({ caseId, className }: { caseId?: string | null; className?: string }) {
  const cases = useMedRoute((s) => s.cases)
  const hospitals = useMedRoute((s) => s.hospitals)
  const ctx = useMedRoute((s) => s.ctx)
  const c = caseId ? cases[caseId] : Object.values(cases).sort((a, b) => b.createdAt - a.createdAt)[0]

  if (!c?.baseline || !c.destinationId || !c.route) {
    return (
      <Panel title="Impact" action={<DataTag kind="SIMULATED" />} className={className}>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Start a case or press Try a demo to compare time to treatment against nearest-hospital routing.
        </p>
      </Panel>
    )
  }

  const d2t = DOOR_TO_TREATMENT[c.emergency]
  const dest = hospitals.find((h) => h.id === c.destinationId)!
  const nearest = hospitals.find((h) => h.id === c.baseline!.nearestId)!

  const medDrive = ((c.driveElapsed ?? 0) + c.remainingSeconds) / 60
  const medTotal = medDrive + d2t.prealerted

  const nearDrive = c.baseline.nearestEta / 60
  const transfer = c.baseline.nearestCapable ? 0 : transferEstimate(nearest.location, dest.location, ctx()) / 60
  const nearTotal = c.baseline.nearestCapable
    ? nearDrive + d2t.walkIn
    : nearDrive + TRANSFER_DELAY_MIN + transfer + d2t.walkIn
  const saved = Math.round(nearTotal - medTotal)
  const max = Math.max(nearTotal, medTotal)

  const rows = [
    {
      label: 'MedRoute',
      sub: `${dest.name}, pre-alerted`,
      parts: [
        { label: 'Drive', min: medDrive, tone: 'bg-secondary' },
        { label: 'Door to treatment', min: d2t.prealerted, tone: 'bg-ready' },
      ],
      total: medTotal,
    },
    {
      label: 'Nearest hospital',
      sub: `${nearest.name}${c.baseline.nearestCapable ? ', no pre-alert' : ' — cannot treat, transfer'}`,
      parts: c.baseline.nearestCapable
        ? [
            { label: 'Drive', min: nearDrive, tone: 'bg-secondary' },
            { label: 'Door to treatment', min: d2t.walkIn, tone: 'bg-muted-foreground' },
          ]
        : [
            { label: 'Drive', min: nearDrive, tone: 'bg-secondary' },
            { label: 'Assess & arrange transfer', min: TRANSFER_DELAY_MIN, tone: 'bg-destructive' },
            { label: 'Transfer drive', min: transfer, tone: 'bg-secondary/60' },
            { label: 'Door to treatment', min: d2t.walkIn, tone: 'bg-muted-foreground' },
          ],
      total: nearTotal,
    },
  ]

  return (
    <Panel title={`Impact · ${EMERGENCY_LABEL[c.emergency]} ${c.id}`} action={<DataTag kind="SIMULATED" />} className={className}>
      <div className="flex items-baseline gap-2">
        <span className={cn('font-mono text-4xl font-semibold tabular-nums', saved > 0 ? 'text-ready' : 'text-foreground')}>
          {saved > 0 ? `−${saved}` : saved === 0 ? '0' : `+${Math.abs(saved)}`}
        </span>
        <span className="text-sm text-muted-foreground">min to treatment vs nearest-hospital routing</span>
      </div>
      <div className="flex flex-col gap-4">
        {rows.map((r) => (
          <div key={r.label} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span>
                <span className="font-medium">{r.label}</span>
                <span className="text-muted-foreground"> · {r.sub}</span>
              </span>
              <span className="font-mono tabular-nums">{Math.round(r.total)} min</span>
            </div>
            <div className="flex h-3 overflow-hidden rounded-sm bg-muted" style={{ width: `${(r.total / max) * 100}%` }}>
              {r.parts.map((p) => (
                <span key={p.label} title={`${p.label}: ${Math.round(p.min)} min`} className={p.tone} style={{ width: `${(p.min / r.total) * 100}%` }} />
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{r.parts.map((p) => `${p.label} ${Math.round(p.min)}`).join(' + ')}</p>
          </div>
        ))}
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Drive times use OSRM roads with simulated traffic. Door-to-treatment and transfer delays are illustrative assumptions, not clinical benchmarks.
      </p>
    </Panel>
  )
}
