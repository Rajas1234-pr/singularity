'use client'

import { Moon, Play, RotateCcw, Settings, ShieldCheck, Sun, Waves, WifiOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { CITIES } from '@/lib/cities'
import { isPeak } from '@/lib/routing'
import { useMedRoute } from '@/lib/store'
import type { Role } from '@/lib/types'
import { cn } from '@/lib/utils'
import { CrewView } from '@/components/medroute/crew-view'
import { DispatcherView } from '@/components/medroute/dispatcher-view'
import { FamilyView } from '@/components/medroute/family-view'
import { HospitalView } from '@/components/medroute/hospital-view'
import { Segmented, Switch } from '@/components/medroute/ui-bits'

const ROLES: { value: Role; label: string }[] = [
  { value: 'crew', label: 'Ambulance' },
  { value: 'dispatcher', label: 'Dispatcher' },
  { value: 'hospital', label: 'Hospital' },
  { value: 'family', label: 'Family' },
]

const ROLE_HELP: Record<Role, string> = {
  crew: 'Enter the patient details to find a hospital that is ready.',
  dispatcher: 'Take a call, assign an ambulance and follow active cases.',
  hospital: 'See incoming patients and accept or decline them.',
  family: 'See where your relative is going and when they will arrive.',
}

function ThemeToggle() {
  const [dark, setDark] = useState(false)
  useEffect(() => {
    let saved: string | null = null
    try {
      saved = localStorage.getItem('medroute-theme')
    } catch {}
    const on = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches
    setDark(on)
    document.documentElement.classList.toggle('dark', on)
  }, [])
  const toggle = () => {
    setDark(!dark)
    document.documentElement.classList.toggle('dark', !dark)
    try {
      localStorage.setItem('medroute-theme', dark ? 'light' : 'dark')
    } catch {}
  }
  return (
    <Button variant="outline" size="lg" onClick={toggle}>
      {dark ? <Sun aria-hidden /> : <Moon aria-hidden />} {dark ? 'Day mode' : 'Night mode'}
    </Button>
  )
}

export function useHydrated() {
  const [hydrated, setHydrated] = useState(false)
  useEffect(() => {
    const p = useMedRoute.persist.rehydrate()
    Promise.resolve(p).then(() => setHydrated(true))
  }, [])
  return hydrated
}

function useTicker() {
  useEffect(() => {
    useMedRoute.setState({ lastTickAt: Date.now() })
    const t = setInterval(() => useMedRoute.getState().tick(), 1000)
    return () => clearInterval(t)
  }, [])
}

export function AppShell() {
  const hydrated = useHydrated()
  if (!hydrated) {
    return <div className="flex min-h-dvh items-center justify-center text-sm text-muted-foreground">Loading MedRoute…</div>
  }
  return <Shell />
}

function Shell() {
  useTicker()
  const role = useMedRoute((s) => s.role)
  const setRole = useMedRoute((s) => s.setRole)
  const consent = useMedRoute((s) => s.consentAccepted)

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-[1000] border-b bg-card/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-md bg-primary font-mono text-sm font-bold text-primary-foreground" aria-hidden>
              MR
            </span>
            <div className="flex flex-col leading-tight">
              <span className="font-semibold">MedRoute</span>
              <span className="text-xs text-muted-foreground">Mumbai MMR · prototype</span>
            </div>
          </div>
          <ThemeToggle />
          <Segmented label="View as" value={role} onChange={setRole} options={ROLES} className="w-full sm:w-auto sm:min-w-80" />
        </div>
        <ControlBar />
      </header>
      <p className="mx-auto w-full max-w-[1600px] px-4 pt-4 text-base text-muted-foreground">{ROLE_HELP[role]}</p>
      <main className="mx-auto flex w-full max-w-[1600px] flex-1 px-4 py-5">
        {role === 'crew' && <CrewView />}
        {role === 'dispatcher' && <DispatcherView />}
        {role === 'hospital' && <HospitalView />}
        {role === 'family' && <FamilyView />}
      </main>
      {!consent && <ConsentNotice />}
    </div>
  )
}

function ControlBar() {
  const s = useMedRoute()
  const city = CITIES[s.cityId]
  const hour = s.hour()
  const peak = isPeak(city, hour)
  const peakLabel = city.peakWindows.find((w) => hour >= w.startHour && hour < w.endHour)?.label
  const monsoon = s.activeFloodIds.length === city.floodZones.length
  const [running, setRunning] = useState(false)
  const [confirming, setConfirming] = useState(false)

  return (
    <div className={cn('border-t', s.offline ? 'bg-destructive text-destructive-foreground' : 'bg-muted/60')}>
      <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2 text-sm">
        <Button
          size="sm"
          disabled={running}
          onClick={async () => {
            setRunning(true)
            try {
              await s.runDemo()
            } finally {
              setRunning(false)
            }
          }}
        >
          <Play aria-hidden /> {running ? 'Starting…' : 'Try a demo'}
        </Button>

        {s.offline && (
          <span role="status" className="flex items-center gap-2 font-bold">
            <WifiOff className="size-4" aria-hidden /> Offline, {s.queue.length} waiting to send
          </span>
        )}

        <details className="order-last w-full">
          <summary className="flex w-fit items-center gap-1.5 py-1">
            <Settings className="size-4" aria-hidden /> Demo settings
          </summary>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 py-3">
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Time of day</span>
          <select
            aria-label="Clock"
            className="h-8 rounded-md border bg-card px-2 font-mono text-sm text-foreground"
            value={s.clockMode === 'live' ? 'live' : String(s.simHour)}
            onChange={(e) => (e.target.value === 'live' ? s.setClock('live') : s.setClock('sim', Number(e.target.value)))}
          >
            <option value="live">Live IST</option>
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>
            ))}
          </select>
          <span className={cn('rounded-sm px-1.5 py-0.5 text-xs font-medium', peak ? 'bg-destructive text-destructive-foreground' : 'bg-card text-muted-foreground')}>
            {peak ? peakLabel ?? 'Peak' : 'Off-peak'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Demo speed</span>
          <select
            aria-label="Simulation speed"
            className="h-8 rounded-md border bg-card px-2 font-mono text-sm text-foreground"
            value={s.simSpeed}
            onChange={(e) => s.setSimSpeed(Number(e.target.value))}
          >
            {[1, 5, 10, 30].map((x) => (
              <option key={x} value={x}>{x}×</option>
            ))}
          </select>
        </div>

        <Switch label="Monsoon flooding" checked={monsoon} onChange={s.setAllFloods} />

        <details className="relative">
          <summary className="flex cursor-pointer items-center gap-1.5 text-sm">
            <Waves className="size-4" aria-hidden /> Flood zones ({s.activeFloodIds.length})
          </summary>
          <div className="absolute top-8 left-0 z-[1100] flex w-64 flex-col gap-2 rounded-lg border bg-card p-3 text-foreground shadow-lg">
            {city.floodZones.map((z) => (
              <Switch key={z.id} label={z.name} checked={s.activeFloodIds.includes(z.id)} onChange={() => s.toggleFlood(z.id)} />
            ))}
          </div>
        </details>

        <Switch
          label="No network (tunnel)"
          checked={s.offline}
          onChange={s.setOffline}
        />
          </div>
        </details>

        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setConfirming(!confirming)}>
          <RotateCcw aria-hidden /> Start over
        </Button>
        {confirming && (
          <Button
            variant="outline"
            size="sm"
            className="text-foreground"
            onClick={() => {
              s.reset()
              setConfirming(false)
            }}
          >
            Yes, clear all cases
          </Button>
        )}
      </div>
    </div>
  )
}

function ConsentNotice() {
  const accept = useMedRoute((s) => s.acceptConsent)
  return (
    <div className="fixed inset-0 z-[2000] flex items-end justify-center bg-foreground/40 p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="consent-title">
      <div className="flex w-full max-w-lg flex-col gap-4 rounded-xl border bg-card p-6">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-5 text-ready" aria-hidden />
          <h2 id="consent-title" className="text-lg font-semibold">Emergency-use notice</h2>
        </div>
        <ul className="flex flex-col gap-2 text-sm leading-relaxed">
          <li>Patient data is processed for medical emergency response under the DPDP Act 2023 (Sec. 7).</li>
          <li>Hospitals receive only case type, age band, sex, severity, vitals, treatment and ETA. No name, phone or ID.</li>
          <li>Families see destination and ETA only. Every action is logged.</li>
          <li>MedRoute is decision support. Clinical judgement always overrides it.</li>
          <li>This prototype uses real OpenStreetMap roads and OSRM routing; hospitals, beds, traffic and floods are simulated.</li>
        </ul>
        <Button className="h-11" onClick={accept}>I understand</Button>
      </div>
    </div>
  )
}
