'use client'

import { AlertTriangle, ChevronDown, Phone, Route, ShieldAlert, Waves, WifiOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { confidenceLabel } from '@/lib/matching'
import { useMedRoute } from '@/lib/store'
import type { EmergencyCase, PreAlert } from '@/lib/types'
import { cn } from '@/lib/utils'
import { clockAfter, DataTag, formatEta, StatusPill } from '@/components/medroute/ui-bits'

export function useCurrentPreAlert(c: EmergencyCase | undefined): PreAlert | undefined {
  return useMedRoute((s) => {
    if (!c) return undefined
    return Object.values(s.prealerts)
      .filter((p) => p.caseId === c.id && p.hospitalId === c.destinationId)
      .sort((a, b) => b.sentAt - a.sentAt)[0]
  })
}

export function DecisionSupportNote({ className }: { className?: string }) {
  return (
    <p className={cn('flex items-start gap-2 text-xs leading-relaxed text-muted-foreground', className)}>
      <ShieldAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      Decision support only. Clinical judgement of the crew and receiving team overrides every recommendation.
    </p>
  )
}

export function DestinationCard({ caseId, size = 'lg' }: { caseId: string; size?: 'lg' | 'md' }) {
  const c = useMedRoute((s) => s.cases[caseId])
  const hospitals = useMedRoute((s) => s.hospitals)
  const offline = useMedRoute((s) => s.offline)
  const pending = useMedRoute((s) => s.pendingMatch[caseId])
  const pa = useCurrentPreAlert(c)
  if (!c) return null
  const h = hospitals.find((x) => x.id === c.destinationId)
  const candidate = c.match?.ranked.find((r) => r.hospitalId === c.destinationId)
  const backup = c.match?.ranked.find((r) => r.hospitalId !== c.destinationId && !c.triedHospitalIds.includes(r.hospitalId))
  const backupH = hospitals.find((x) => x.id === backup?.hospitalId)

  if (!h || !c.route) {
    return (
      <div className="flex min-h-40 flex-col justify-center gap-2 rounded-xl border-2 border-dashed bg-card p-5">
        <p className="text-lg font-semibold">{pending ? 'Ranking hospitals by readiness…' : 'No eligible hospital'}</p>
        <p className="text-sm text-muted-foreground">
          {pending ? 'Checking capability, ETA and data freshness. Start driving toward the main road.' : 'Escalate to dispatcher for manual placement.'}
        </p>
      </div>
    )
  }

  const big = size === 'lg'
  return (
    <div className="flex flex-col overflow-hidden rounded-xl border-2 border-secondary bg-card">
      <div className="flex flex-col gap-3 bg-secondary p-4 text-secondary-foreground sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-xs font-medium opacity-70">
            {c.status === 'arrived' ? 'Arrived at' : c.overridden ? 'Going to (crew override)' : 'Go to'}
          </span>
          <h3 className={cn('font-semibold text-balance', big ? 'text-2xl' : 'text-lg')}>{h.name}</h3>
          <span className="text-sm opacity-80">
            {h.operator} · {h.area}, {h.region}
          </span>
        </div>
        <div className="flex items-end gap-4">
          <div className="flex flex-col items-start sm:items-end">
            <span className="text-xs font-medium opacity-70">ETA</span>
            <span className={cn('font-mono leading-none font-semibold tabular-nums', big ? 'text-6xl' : 'text-4xl')}>
              {formatEta(c.remainingSeconds)}
              <span className="ml-1 text-lg font-normal opacity-70">min</span>
            </span>
          </div>
          <div className="flex flex-col items-start pb-1 sm:items-end">
            <span className="text-xs opacity-70">Arrive</span>
            <span className="font-mono text-lg tabular-nums">{clockAfter(c.remainingSeconds)}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          {pa && <StatusPill status={pa.queued ? 'queued' : pa.status} />}
          {pa?.declineReason && <span className="text-sm text-destructive">{pa.declineReason}</span>}
          {pa && !pa.queued && pa.status !== 'cancelled' && (
            <span className="text-xs text-muted-foreground">Pre-alert refreshed {pa.refreshCount}× · keep driving, no need to wait</span>
          )}
        </div>

        {candidate?.callToConfirm && (
          <a
            href={`tel:${h.erPhone.replace(/\s/g, '')}`}
            className="flex items-center gap-3 rounded-lg border-2 border-destructive px-4 py-3 font-semibold text-destructive"
          >
            <Phone className="size-5" aria-hidden />
            No readiness feed — call to confirm: {h.erPhone}
          </a>
        )}

        {candidate && (
          <ul className="flex flex-col gap-1 text-sm leading-relaxed">
            {candidate.reasons.map((r) => (
              <li key={r} className="flex gap-2">
                <span className="mt-2 size-1 shrink-0 rounded-full bg-foreground" aria-hidden />
                {r}
              </li>
            ))}
          </ul>
        )}

        <RouteFacts c={c} offline={offline} />

        {backupH && backup && (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
            <span>
              <span className="text-muted-foreground">Backup: </span>
              <span className="font-medium">{backupH.name}</span>
            </span>
            <span className="font-mono tabular-nums">{formatEta(backup.etaSeconds)} min</span>
          </div>
        )}
      </div>
    </div>
  )
}

function RouteFacts({ c, offline }: { c: EmergencyCase; offline: boolean }) {
  const r = c.route!
  return (
    <div className="flex flex-col gap-1.5 rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex items-center gap-1.5 font-medium">
          <Route className="size-4" aria-hidden />
          {(r.distanceMeters / 1000).toFixed(1)} km
        </span>
        <span className="text-muted-foreground">
          Free-flow {Math.round(r.baseSeconds / 60)} min × traffic {r.congestionFactor.toFixed(2)}
        </span>
        <DataTag kind={r.source === 'osrm' ? 'REAL' : 'SIMULATED'} />
        <span className="text-xs text-muted-foreground">
          {r.source === 'osrm' ? 'OSRM road route' : r.source === 'cached' ? 'Cached / straight-line (offline)' : 'Estimate (routing unavailable)'}
        </span>
      </div>
      {r.corridorsHit.length > 0 && (
        <p className="flex items-start gap-1.5 text-muted-foreground">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Uses {r.corridorsHit.join(', ')} <DataTag kind="SIMULATED" className="ml-1" />
        </p>
      )}
      {r.floodAvoided.length > 0 && (
        <p className="flex items-start gap-1.5">
          <Waves className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Rerouted around {r.floodAvoided.join(', ')}
        </p>
      )}
      {r.floodCrossed.length > 0 && (
        <p className="flex items-start gap-1.5 text-destructive">
          <Waves className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          No dry alternative: +{Math.round(r.floodPenaltySeconds / 60)} min through {r.floodCrossed.join(', ')}
        </p>
      )}
      {offline && (
        <p className="flex items-start gap-1.5 text-destructive">
          <WifiOff className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Offline: showing last known route and hospital data
        </p>
      )}
    </div>
  )
}

export function RankingList({ caseId, allowOverride = true }: { caseId: string; allowOverride?: boolean }) {
  const c = useMedRoute((s) => s.cases[caseId])
  const hospitals = useMedRoute((s) => s.hospitals)
  const override = useMedRoute((s) => s.overrideDestination)
  if (!c?.match) return null
  const name = (id: string) => hospitals.find((h) => h.id === id)?.name ?? id

  return (
    <div className="flex flex-col gap-3">
      <ol className="flex flex-col gap-2">
        {c.match.ranked.map((r, i) => {
          const current = r.hospitalId === c.destinationId
          const h = hospitals.find((x) => x.id === r.hospitalId)!
          return (
            <li
              key={r.hospitalId}
              className={cn('flex flex-col gap-2 rounded-lg border p-3', current && 'border-secondary ring-1 ring-secondary')}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 gap-3">
                  <span className="font-mono text-sm text-muted-foreground tabular-nums">#{i + 1}</span>
                  <div className="flex min-w-0 flex-col">
                    <span className="font-medium">{h.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {h.operator} · {h.area} · {confidenceLabel(r.confidence)} confidence
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end">
                  <span className="font-mono font-semibold tabular-nums">{formatEta(r.etaSeconds)} min</span>
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">score {r.score.toFixed(1)}</span>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">{r.reasons.join(' · ')}</p>
              {allowOverride && !current && c.status !== 'handed_over' && (
                <Button variant="outline" size="sm" className="self-start" onClick={() => override(caseId, r.hospitalId)}>
                  Send here instead
                </Button>
              )}
              {current && <span className="text-xs font-semibold">Current destination</span>}
            </li>
          )
        })}
      </ol>

      {c.match.excluded.length > 0 && (
        <details className="group rounded-lg border bg-muted/50">
          <summary className="flex cursor-pointer items-center justify-between px-3 py-2 text-sm font-medium">
            {c.match.excluded.length} excluded
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <ul className="flex flex-col gap-1.5 px-3 pb-3 text-sm">
            {c.match.excluded.map((e) => (
              <li key={e.hospitalId}>
                <span className="font-medium">{name(e.hospitalId)}</span>
                <span className="text-muted-foreground">
                  {' — '}
                  {e.missing[0]?.startsWith('Already') ? e.missing[0] : `missing ${e.missing.join(', ')}`}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
