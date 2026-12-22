'use client'

import { Check, Clock, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { EMERGENCY_LABEL, REQUIREMENT_LABEL } from '@/lib/matching'
import { useMedRoute } from '@/lib/store'
import type { HospitalCapacity, PreAlert } from '@/lib/types'
import { cn } from '@/lib/utils'
import { DataTag, Field, formatEta, inputClass, Panel, StatusPill, Switch } from '@/components/medroute/ui-bits'

const DECLINE_REASONS = ['No ICU bed', 'CT scanner down', 'Specialist in surgery', 'Cath lab busy', 'ER on diversion']

export function HospitalView() {
  const hospitals = useMedRoute((s) => s.hospitals)
  const deskId = useMedRoute((s) => s.hospitalDeskId)
  const setDesk = useMedRoute((s) => s.setHospitalDesk)
  const prealerts = useMedRoute((s) => s.prealerts)
  const h = hospitals.find((x) => x.id === deskId) ?? hospitals[0]

  const incoming = Object.values(prealerts)
    .filter((p) => p.hospitalId === h.id && !p.queued && (p.status === 'pending' || p.status === 'accepted'))
    .sort((a, b) => b.sentAt - a.sentAt)
  const history = Object.values(prealerts)
    .filter((p) => p.hospitalId === h.id && !['pending', 'accepted'].includes(p.status))
    .sort((a, b) => b.sentAt - a.sentAt)
    .slice(0, 6)

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">Emergency department</span>
            <h1 className="text-2xl font-semibold text-balance">{h.name}</h1>
            <span className="text-sm text-muted-foreground">{h.operator} · {h.address}</span>
          </div>
          <label className="flex flex-col gap-1 sm:w-72">
            <span className="text-xs font-medium text-muted-foreground">Desk</span>
            <select className={inputClass} value={h.id} onChange={(e) => setDesk(e.target.value)}>
              {hospitals.map((x) => (
                <option key={x.id} value={x.id}>{x.name}</option>
              ))}
            </select>
          </label>
        </div>

        <Panel title={`Incoming (${incoming.length})`}>
          {incoming.length === 0 ? (
            <p className="text-sm leading-relaxed text-muted-foreground">
              No ambulances inbound. Pre-alerts appear here the moment a crew is routed to you, and refresh every 30 seconds.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {incoming.map((p) => (
                <IncomingCard key={p.id} pa={p} />
              ))}
            </ul>
          )}
        </Panel>

        {history.length > 0 && (
          <Panel title="Recent">
            <ul className="flex flex-col gap-2 text-sm">
              {history.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <span className="font-mono">{p.caseId}</span> · {EMERGENCY_LABEL[p.payload.caseType]}
                    {p.declineReason && <span className="text-muted-foreground"> — {p.declineReason}</span>}
                  </span>
                  <StatusPill status={p.status} />
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>

      <CapacityForm key={h.id} hospitalId={h.id} />
    </div>
  )
}

function IncomingCard({ pa }: { pa: PreAlert }) {
  const c = useMedRoute((s) => s.cases[pa.caseId])
  const respond = useMedRoute((s) => s.respondPreAlert)
  const toggle = useMedRoute((s) => s.toggleChecklist)
  const [now, setNow] = useState(() => Date.now())
  const [declining, setDeclining] = useState(false)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const p = pa.payload
  const left = Math.max(0, 60 - Math.floor((now - pa.sentAt) / 1000))
  const done = Object.values(pa.checklist).filter(Boolean).length
  const total = Object.keys(pa.checklist).length

  return (
    <li className={cn('flex flex-col gap-3 rounded-xl border-2 p-4', pa.status === 'pending' ? 'border-destructive' : 'border-ready')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold">{EMERGENCY_LABEL[p.caseType]}</h3>
            <span className="rounded-sm bg-secondary px-1.5 py-0.5 text-xs font-medium text-secondary-foreground">{p.severity}</span>
            <StatusPill status={pa.status} />
          </div>
          <span className="text-sm text-muted-foreground">
            <span className="font-mono">{pa.caseId}</span> · {p.ageBand} · {p.sex} · refreshed {pa.refreshCount}×
          </span>
        </div>
        <div className="flex flex-col items-end">
          <span className="text-xs font-medium text-muted-foreground">
            {c?.status === 'arrived' ? 'At door' : 'Arriving in'}
          </span>
          <span className="font-mono text-4xl leading-none font-semibold tabular-nums">
            {c?.status === 'arrived' ? '0' : formatEta(c?.remainingSeconds ?? p.etaMinutes * 60)}
            <span className="ml-1 text-base font-normal text-muted-foreground">min</span>
          </span>
        </div>
      </div>

      <dl className="grid grid-cols-5 gap-2">
        {[
          ['HR', p.vitals.heartRate],
          ['SBP', p.vitals.systolic],
          ['SpO₂', p.vitals.spo2],
          ['GCS', p.vitals.gcs],
          ['RR', p.vitals.respRate],
        ].map(([k, v]) => (
          <div key={k} className="flex flex-col rounded-md bg-muted px-2 py-1.5">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="font-mono text-lg font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>

      <p className="text-sm leading-relaxed">
        <span className="text-muted-foreground">Given: </span>
        {p.treatmentGiven.join(', ') || 'none'}
        <span className="text-muted-foreground"> · Needs: </span>
        {p.needs.map((n) => REQUIREMENT_LABEL[n]).join(', ')}
      </p>

      {pa.status === 'pending' && !declining && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Button className="h-12 flex-1 bg-ready text-base text-ready-foreground hover:bg-ready/90" onClick={() => respond(pa.id, true)}>
            <Check aria-hidden /> Accept
          </Button>
          <Button variant="outline" className="h-12 flex-1 border-2 text-base" onClick={() => setDeclining(true)}>
            <X aria-hidden /> Decline
          </Button>
          <span className="flex items-center gap-1 font-mono text-sm text-muted-foreground tabular-nums">
            <Clock className="size-4" aria-hidden /> auto-reroute in {left}s
          </span>
        </div>
      )}
      {pa.status === 'pending' && declining && (
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Reason (crew is rerouted instantly)</span>
          <div className="flex flex-wrap gap-2">
            {DECLINE_REASONS.map((r) => (
              <Button key={r} variant="outline" onClick={() => respond(pa.id, false, r)}>
                {r}
              </Button>
            ))}
            <Button variant="ghost" onClick={() => setDeclining(false)}>Back</Button>
          </div>
        </div>
      )}

      {pa.status === 'accepted' && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">
            Prepare · {done}/{total}
          </legend>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {Object.entries(pa.checklist).map(([item, on]) => (
              <label key={item} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm">
                <input type="checkbox" checked={on} onChange={() => toggle(pa.id, item)} className="size-4 accent-[var(--ready)]" />
                <span className={cn(on && 'text-muted-foreground line-through')}>{item}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </li>
  )
}

function CapacityForm({ hospitalId }: { hospitalId: string }) {
  const h = useMedRoute((s) => s.hospitals.find((x) => x.id === hospitalId)!)
  const update = useMedRoute((s) => s.updateCapacity)
  const [cap, setCap] = useState<HospitalCapacity>(h.capacity)
  const mins = Math.round((Date.now() - h.updatedAt) / 60000)
  const dirty = JSON.stringify(cap) !== JSON.stringify(h.capacity)
  const num = (k: 'icuBeds' | 'ventilators' | 'bloodUnits', label: string) => (
    <Field label={label}>
      <input
        type="number"
        min={0}
        inputMode="numeric"
        className={cn(inputClass, 'font-mono text-lg')}
        value={cap[k]}
        onChange={(e) => setCap({ ...cap, [k]: Math.max(0, Number(e.target.value)) })}
      />
    </Field>
  )
  const duty = (k: keyof HospitalCapacity['onDuty'], label: string) => (
    <Switch label={label} checked={cap.onDuty[k]} onChange={(v) => setCap({ ...cap, onDuty: { ...cap.onDuty, [k]: v } })} />
  )

  return (
    <Panel title="Capacity" action={<DataTag kind="SIMULATED" />} className="self-start">
      <p className="text-sm leading-relaxed text-muted-foreground">
        {h.readinessSource === 'live'
          ? `Live feed (HIS) · updated ${mins < 1 ? 'just now' : `${mins} min ago`}`
          : h.readinessSource === 'manual'
            ? `Manual entry · updated ${mins} min ago${mins > 30 ? ' — stale, crews see low confidence' : ''}`
            : 'No readiness feed. Crews are told to call before arriving. Saving here switches you to manual entry.'}
      </p>
      <div className="grid grid-cols-3 gap-2">
        {num('icuBeds', 'ICU beds')}
        {num('ventilators', 'Vents')}
        {num('bloodUnits', 'Blood u')}
      </div>
      <div className="flex flex-col gap-2.5">
        <Switch label="CT available" checked={cap.ctAvailable} onChange={(v) => setCap({ ...cap, ctAvailable: v })} />
        <Switch label="Cath lab open" checked={cap.cathLab} onChange={(v) => setCap({ ...cap, cathLab: v })} />
        {duty('cardiologist', 'Cardiologist on duty')}
        {duty('neurologist', 'Neurologist on duty')}
        {duty('neurosurgeon', 'Neurosurgeon on duty')}
        {duty('traumaTeam', 'Trauma team')}
        {duty('obstetricTeam', 'Obstetric team')}
      </div>
      <Button className="h-11" disabled={!dirty} onClick={() => update(hospitalId, cap)}>
        Publish capacity
      </Button>
      <p className="text-xs leading-relaxed text-muted-foreground">
        If you lose something an inbound patient needs, that crew is rerouted immediately.
      </p>
    </Panel>
  )
}
