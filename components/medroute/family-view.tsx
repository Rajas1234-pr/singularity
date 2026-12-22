'use client'

import { MapPin, Phone } from 'lucide-react'
import { useMedRoute } from '@/lib/store'
import { clockAfter, formatEta, Panel } from '@/components/medroute/ui-bits'

export function FamilyCard({ caseId }: { caseId: string }) {
  const c = useMedRoute((s) => s.cases[caseId])
  const h = useMedRoute((s) => s.hospitals.find((x) => x.id === c?.destinationId))
  if (!c) return null

  const status =
    c.status === 'handed_over'
      ? 'With the hospital team'
      : c.status === 'arrived'
        ? 'Arrived at hospital'
        : h
          ? 'On the way'
          : 'Ambulance is with your family member'

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border bg-card">
      <div className="flex flex-col gap-1 bg-secondary p-5 text-secondary-foreground">
        <span className="text-xs font-medium opacity-70">{status}</span>
        <h2 className="text-2xl font-semibold text-balance">{h?.name ?? 'Choosing the best hospital…'}</h2>
        {h && (
          <span className="flex items-start gap-1.5 text-sm opacity-80">
            <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
            {h.address}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-4 p-5">
        {h && c.status === 'enroute' && (
          <div className="flex items-end gap-6">
            <div className="flex flex-col">
              <span className="text-xs text-muted-foreground">Expected in</span>
              <span className="font-mono text-5xl leading-none font-semibold tabular-nums">
                {formatEta(c.remainingSeconds)}
                <span className="ml-1 text-lg font-normal text-muted-foreground">min</span>
              </span>
            </div>
            <div className="flex flex-col">
              <span className="text-xs text-muted-foreground">Around</span>
              <span className="font-mono text-2xl tabular-nums">{clockAfter(c.remainingSeconds)}</span>
            </div>
          </div>
        )}
        {h && (
          <a href={`tel:${h.erPhone.replace(/\s/g, '')}`} className="flex items-center gap-2 text-sm font-medium underline underline-offset-4">
            <Phone className="size-4" aria-hidden /> Hospital emergency desk: {h.erPhone}
          </a>
        )}
        <p className="text-xs leading-relaxed text-muted-foreground">
          This link shows only where the patient is going and when. No medical details are shared. The destination can change if another hospital is better prepared.
        </p>
      </div>
    </div>
  )
}

export function FamilyView() {
  const cases = useMedRoute((s) => s.cases)
  const latest = Object.values(cases).sort((a, b) => b.createdAt - a.createdAt)[0]
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Family view</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          What a relative sees from the shared link. Destination and ETA only.
        </p>
      </div>
      {latest ? (
        <>
          <FamilyCard caseId={latest.id} />
          <a href={`/track/${latest.familyToken}`} className="text-sm underline underline-offset-4" target="_blank" rel="noreferrer">
            Open standalone link
          </a>
        </>
      ) : (
        <Panel>
          <p className="text-sm text-muted-foreground">No active case. Start one as crew or dispatcher.</p>
        </Panel>
      )}
    </div>
  )
}
