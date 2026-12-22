'use client'

import { Activity, Baby, HeartPulse, Loader2, Siren, Zap } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { CITIES } from '@/lib/cities'
import { haversine } from '@/lib/geo'
import { EMERGENCY_LABEL, requirementsFor } from '@/lib/matching'
import { useMedRoute } from '@/lib/store'
import type { EmergencyType, LatLng, Role, Severity, Vitals } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Field, inputClass, Segmented } from '@/components/medroute/ui-bits'

const EMERGENCIES: { value: EmergencyType; icon: typeof Zap }[] = [
  { value: 'stroke', icon: Zap },
  { value: 'cardiac_arrest', icon: HeartPulse },
  { value: 'major_trauma', icon: Activity },
  { value: 'obstetric', icon: Baby },
]

const DEFAULT_VITALS: Record<EmergencyType, Vitals> = {
  stroke: { heartRate: 92, systolic: 170, spo2: 95, gcs: 13, respRate: 18 },
  cardiac_arrest: { heartRate: 0, systolic: 0, spo2: 80, gcs: 3, respRate: 0 },
  major_trauma: { heartRate: 124, systolic: 92, spo2: 92, gcs: 12, respRate: 26 },
  obstetric: { heartRate: 110, systolic: 100, spo2: 97, gcs: 15, respRate: 22 },
}

const TREATMENTS = ['Oxygen', 'IV access', 'Glucose checked', 'Onset time recorded', 'CPR', 'Defibrillation', 'Haemorrhage control', 'Splinting', 'Aspirin']

const VITAL_FIELDS: { key: keyof Vitals; label: string; unit: string }[] = [
  { key: 'heartRate', label: 'Heart rate', unit: 'bpm' },
  { key: 'systolic', label: 'Blood pressure (top)', unit: 'mmHg' },
  { key: 'spo2', label: 'Oxygen level', unit: '%' },
  { key: 'gcs', label: 'Consciousness', unit: '/15' },
  { key: 'respRate', label: 'Breathing rate', unit: '/min' },
]

export function VitalsEditor({ value, onChange, large }: { value: Vitals; onChange: (v: Vitals) => void; large?: boolean }) {
  return (
    <div className="grid grid-cols-3 gap-2 lg:grid-cols-3">
      {VITAL_FIELDS.map((f) => (
        <label key={f.key} className="flex flex-col gap-1 rounded-lg border bg-card p-2">
          <span className="text-xs font-medium text-muted-foreground">
            {f.label} <span className="font-normal">{f.unit}</span>
          </span>
          <input
            type="number"
            inputMode="numeric"
            value={value[f.key]}
            onChange={(e) => onChange({ ...value, [f.key]: Number(e.target.value) })}
            className={cn('w-full bg-transparent font-mono font-semibold outline-none tabular-nums', large ? 'text-2xl' : 'text-lg')}
          />
        </label>
      ))}
    </div>
  )
}

export function CaseIntake({ mode, pickup, onPickupChange, onCreated }: {
  mode: Extract<Role, 'crew' | 'dispatcher'>
  pickup: { label: string; location: LatLng }
  onPickupChange: (p: { label: string; location: LatLng }) => void
  onCreated?: (id: string) => void
}) {
  const cityId = useMedRoute((s) => s.cityId)
  const createCase = useMedRoute((s) => s.createCase)
  const cases = useMedRoute((s) => s.cases)
  const city = CITIES[cityId]
  const large = mode === 'crew'

  const [emergency, setEmergency] = useState<EmergencyType>('stroke')
  const [severity, setSeverity] = useState<Severity>('serious')
  const [ageBand, setAgeBand] = useState('50-59')
  const [sex, setSex] = useState<'F' | 'M' | 'X'>('F')
  const [vitals, setVitals] = useState<Vitals>(DEFAULT_VITALS.stroke)
  const [treatment, setTreatment] = useState<string[]>(['Oxygen'])
  const busyAmbulances = new Set(Object.values(cases).filter((c) => c.status !== 'handed_over').map((c) => c.ambulanceId))
  const nearestFree =
    [...city.ambulances]
      .filter((a) => !busyAmbulances.has(a.id))
      .sort((a, b) => haversine(a.base, pickup.location) - haversine(b.base, pickup.location))[0]?.id ?? city.ambulances[0].id
  const [ambulanceId, setAmbulanceId] = useState<string | null>(null)
  const chosenAmbulance = ambulanceId ?? nearestFree
  const [submitting, setSubmitting] = useState(false)

  const submit = async () => {
    setSubmitting(true)
    try {
      const id = await createCase({
        pickup: pickup.location,
        pickupLabel: pickup.label,
        emergency,
        severity,
        ageBand,
        sex,
        vitals,
        treatmentGiven: treatment,
        ambulanceId: chosenAmbulance,
        createdBy: mode,
      })
      onCreated?.(id)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-bold text-foreground">What is the emergency?</legend>
        <div className="grid grid-cols-2 gap-2">
          {EMERGENCIES.map(({ value, icon: Icon }) => (
            <button
              key={value}
              type="button"
              aria-pressed={emergency === value}
              onClick={() => {
                setEmergency(value)
                setVitals(DEFAULT_VITALS[value])
              }}
              className={cn(
                'flex items-center gap-3 rounded-xl border-2 text-left font-semibold transition-colors',
                large ? 'min-h-20 px-4 text-lg' : 'min-h-12 px-3 text-sm',
                emergency === value ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:border-foreground/40',
              )}
            >
              <Icon className={large ? 'size-6' : 'size-4'} aria-hidden />
              {EMERGENCY_LABEL[value]}
            </button>
          ))}
        </div>
      </fieldset>

      <Field label="How serious is it?">
        <Segmented
          label="Severity"
          size={large ? 'lg' : 'md'}
          value={severity}
          onChange={setSeverity}
          options={[
            { value: 'moderate', label: 'Moderate' },
            { value: 'serious', label: 'Serious' },
            { value: 'critical', label: 'Critical' },
          ]}
        />
      </Field>

      <p className="text-sm leading-relaxed text-muted-foreground">
        Hospital must have:{' '}
        <span className="font-medium text-foreground">
          {requirementsFor(emergency, severity)
            .map((r) => (r.min && r.min > 1 ? `${r.label} ×${r.min}` : r.label))
            .join(' · ')}
        </span>
      </p>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Age group">
          <select className={inputClass} value={ageBand} onChange={(e) => setAgeBand(e.target.value)}>
            {['0-17', '18-29', '30-39', '40-49', '50-59', '60-69', '70-79', '80+'].map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </Field>
        <Field label="Sex">
          <Segmented
            label="Sex"
            value={sex}
            onChange={setSex}
            options={[
              { value: 'F', label: 'F' },
              { value: 'M', label: 'M' },
              { value: 'X', label: 'Other' },
            ]}
          />
        </Field>
      </div>

      <Field label="Vitals">
        <VitalsEditor value={vitals} onChange={setVitals} large={large} />
      </Field>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-bold text-foreground">Treatment already given</legend>
        <div className="flex flex-wrap gap-2">
          {TREATMENTS.map((t) => {
            const on = treatment.includes(t)
            return (
              <button
                key={t}
                type="button"
                aria-pressed={on}
                onClick={() => setTreatment(on ? treatment.filter((x) => x !== t) : [...treatment, t])}
                className={cn(
                  'min-h-11 rounded-full border px-4 text-sm',
                  on ? 'border-secondary bg-secondary text-secondary-foreground' : 'bg-card text-muted-foreground',
                )}
              >
                {t}
              </button>
            )
          })}
        </div>
      </fieldset>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Pickup location" hint={mode === 'dispatcher' ? 'Or click the map to drop a pin' : undefined}>
          <select
            className={inputClass}
            value={city.pickupPresets.some((p) => p.label === pickup.label) ? pickup.label : '__pin'}
            onChange={(e) => {
              const p = city.pickupPresets.find((x) => x.label === e.target.value)
              if (p) onPickupChange(p)
            }}
          >
            {!city.pickupPresets.some((p) => p.label === pickup.label) && <option value="__pin">{pickup.label}</option>}
            {city.pickupPresets.map((p) => (
              <option key={p.label}>{p.label}</option>
            ))}
          </select>
        </Field>
        <Field label={mode === 'crew' ? 'This unit' : 'Assign ambulance'}>
          <select className={inputClass} value={chosenAmbulance} onChange={(e) => setAmbulanceId(e.target.value)}>
            {city.ambulances.map((a) => (
              <option key={a.id} value={a.id} disabled={busyAmbulances.has(a.id)}>
                {a.callSign} · {a.operator} · {a.baseLabel}
                {busyAmbulances.has(a.id) ? ' (on case)' : a.id === nearestFree ? ' (nearest free)' : ''}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Button
        onClick={submit}
        disabled={submitting}
        className={cn('w-full bg-destructive font-semibold text-destructive-foreground hover:bg-destructive/90', large ? 'h-16 text-lg' : 'h-11 text-base')}
      >
        {submitting ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Siren className="size-5" aria-hidden />}
        {submitting ? 'Ranking hospitals…' : mode === 'crew' ? 'Find a ready hospital' : 'Create case and find hospital'}
      </Button>
    </div>
  )
}
