'use client'

import { ArrowRightLeft, CheckCircle2, Link2, Plus, Stethoscope } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { CITIES } from '@/lib/cities'
import { EMERGENCY_LABEL } from '@/lib/matching'
import { useMedRoute } from '@/lib/store'
import type { Severity, Vitals } from '@/lib/types'
import { CaseIntake, VitalsEditor } from '@/components/medroute/case-intake'
import { CityMap } from '@/components/medroute/map'
import { DecisionSupportNote, DestinationCard, RankingList } from '@/components/medroute/recommendation'
import { ImpactPanel } from '@/components/medroute/impact-panel'
import { Panel, Segmented } from '@/components/medroute/ui-bits'

export function CrewView() {
  const crewCaseId = useMedRoute((s) => s.crewCaseId)
  const setCrewCase = useMedRoute((s) => s.setCrewCase)
  const c = useMedRoute((s) => (s.crewCaseId ? s.cases[s.crewCaseId] : undefined))
  const city = CITIES[useMedRoute((s) => s.cityId)]
  const [pickup, setPickup] = useState(city.pickupPresets[0])

  if (!crewCaseId || !c) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold text-balance">New patient</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">Choose the emergency, say how serious it is and check the vital signs.</p>
        </div>
        <CaseIntake mode="crew" pickup={pickup} onPickupChange={setPickup} onCreated={(id) => setCrewCase(id)} />
        <DecisionSupportNote />
      </div>
    )
  }

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-col">
            <span className="font-mono text-xs text-muted-foreground">{c.id} · {c.pickupLabel}</span>
            <h1 className="text-xl font-semibold">
              {EMERGENCY_LABEL[c.emergency]} · {c.severity} · {c.ageBand} {c.sex}
            </h1>
          </div>
          <Button variant="outline" size="lg" onClick={() => setCrewCase(null)}>
            <Plus aria-hidden /> New
          </Button>
        </div>
        <DestinationCard caseId={c.id} />
        <CrewActions caseId={c.id} />
        <DecisionSupportNote />
      </div>
      <div className="flex flex-col gap-4">
        <CityMap caseIds={[c.id]} className="h-72 lg:h-96" />
        <ConditionUpdate caseId={c.id} vitals={c.vitals} severity={c.severity} />
        <Panel title="Why this hospital">
          <RankingList caseId={c.id} />
        </Panel>
        <ImpactPanel caseId={c.id} />
      </div>
    </div>
  )
}

function CrewActions({ caseId }: { caseId: string }) {
  const c = useMedRoute((s) => s.cases[caseId])
  const noCapacity = useMedRoute((s) => s.markArrivedNoCapacity)
  const handover = useMedRoute((s) => s.handover)
  const log = useMedRoute((s) => s.log)
  const [copied, setCopied] = useState(false)

  const familyUrl = typeof window !== 'undefined' ? `${window.location.origin}/track/${c.familyToken}` : ''

  return (
    <div className="flex flex-col gap-2">
      {c.status === 'arrived' && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Button className="h-16 bg-ready text-lg text-ready-foreground hover:bg-ready/90" onClick={() => handover(caseId)}>
            <CheckCircle2 className="size-5" aria-hidden /> Handed over
          </Button>
          <Button variant="outline" className="h-16 border-2 border-destructive text-lg text-destructive" onClick={() => noCapacity(caseId)}>
            <ArrowRightLeft className="size-5" aria-hidden /> No capacity — transfer
          </Button>
        </div>
      )}
      {c.status === 'enroute' && (
        <Button variant="outline" className="h-14 border-2 text-base" onClick={() => noCapacity(caseId)}>
          <ArrowRightLeft className="size-5" aria-hidden /> Hospital can&apos;t take us — find next
        </Button>
      )}
      {c.status === 'handed_over' && (
        <p className="rounded-lg bg-ready px-4 py-3 font-semibold text-ready-foreground">Patient handed over. Case closed.</p>
      )}
      <Button
        variant="ghost"
        className="h-11 justify-start"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(familyUrl)
          } catch {}
          setCopied(true)
          log('Family link shared', `${caseId}: destination + ETA only`, 'crew')
          setTimeout(() => setCopied(false), 2000)
        }}
      >
        <Link2 aria-hidden /> {copied ? 'Family link copied' : 'Copy family link (destination & ETA only)'}
      </Button>
    </div>
  )
}

function ConditionUpdate({ caseId, vitals, severity }: { caseId: string; vitals: Vitals; severity: Severity }) {
  const update = useMedRoute((s) => s.updateCondition)
  const [draft, setDraft] = useState(vitals)
  const [sev, setSev] = useState(severity)
  const dirty = JSON.stringify(draft) !== JSON.stringify(vitals) || sev !== severity
  return (
    <Panel title="Condition" action={<Stethoscope className="size-4 text-muted-foreground" aria-hidden />}>
      <Segmented
        label="Severity"
        value={sev}
        onChange={setSev}
        options={[
          { value: 'moderate', label: 'Moderate' },
          { value: 'serious', label: 'Serious' },
          { value: 'critical', label: 'Critical' },
        ]}
      />
      <VitalsEditor value={draft} onChange={setDraft} />
      <Button disabled={!dirty} className="h-11" onClick={() => update(caseId, { vitals: draft, severity: sev })}>
        Send update to hospital now
      </Button>
    </Panel>
  )
}
