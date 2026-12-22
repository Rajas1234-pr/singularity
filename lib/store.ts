'use client'

import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { CITIES, DEFAULT_CITY_ID } from '@/lib/cities'
import { pointAlong } from '@/lib/geo'
import {
  CHECKLISTS,
  EMERGENCY_LABEL,
  matchHospitals,
  missingRequirements,
  requirementsFor,
} from '@/lib/matching'
import { estimateRoute, etasTo, routeTo, type TrafficContext } from '@/lib/routing'
import type {
  AuditEntry,
  EmergencyCase,
  EmergencyType,
  Hospital,
  HospitalCapacity,
  LatLng,
  PreAlert,
  PreAlertPayload,
  QueuedAction,
  Role,
  Severity,
  Vitals,
} from '@/lib/types'

const REFRESH_MS = 30_000
const TIMEOUT_MS = 60_000

const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`

function seedHospitals(cityId: string): Hospital[] {
  const now = Date.now()
  return CITIES[cityId].hospitals.map(({ updatedMinutesAgo, ...h }) => ({
    ...structuredClone(h),
    updatedAt: now - updatedMinutesAgo * 60_000,
  }))
}

export function istHour(): number {
  return Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }).format(new Date())) % 24
}

export interface NewCaseInput {
  pickup: LatLng
  pickupLabel: string
  emergency: EmergencyType
  severity: Severity
  ageBand: string
  sex: 'F' | 'M' | 'X'
  vitals: Vitals
  treatmentGiven: string[]
  ambulanceId: string
  createdBy: Role
  isDemo?: boolean
  forcedHospitalId?: string
}

interface State {
  cityId: string
  role: Role
  hospitalDeskId: string
  consentAccepted: boolean
  crewCaseId: string | null
  hospitals: Hospital[]
  cases: Record<string, EmergencyCase>
  prealerts: Record<string, PreAlert>
  activeFloodIds: string[]
  clockMode: 'live' | 'sim'
  simHour: number
  simSpeed: number
  offline: boolean
  lastSyncAt: number
  queue: QueuedAction[]
  audit: AuditEntry[]
  lastTickAt: number
  lastFeedAt: number
  pendingMatch: Record<string, boolean>
}

interface Actions {
  setRole: (r: Role) => void
  acceptConsent: () => void
  setHospitalDesk: (id: string) => void
  setCrewCase: (id: string | null) => void
  toggleFlood: (id: string) => void
  setAllFloods: (on: boolean) => void
  setClock: (mode: 'live' | 'sim', hour?: number) => void
  setSimSpeed: (s: number) => void
  setOffline: (off: boolean) => void
  log: (action: string, detail: string, role?: Role) => void
  hour: () => number
  ctx: () => TrafficContext
  createCase: (input: NewCaseInput) => Promise<string>
  rematch: (caseId: string, reason: string, forcedHospitalId?: string) => Promise<void>
  assignDestination: (caseId: string, hospitalId: string, reason: string) => Promise<void>
  overrideDestination: (caseId: string, hospitalId: string) => Promise<void>
  updateCondition: (caseId: string, patch: { vitals?: Vitals; severity?: Severity }) => void
  respondPreAlert: (id: string, accept: boolean, reason?: string, simulated?: boolean) => void
  toggleChecklist: (id: string, item: string) => void
  updateCapacity: (hospitalId: string, capacity: HospitalCapacity) => void
  markArrivedNoCapacity: (caseId: string) => void
  handover: (caseId: string) => void
  tick: () => void
  runDemo: () => Promise<void>
  reset: () => void
}

function initialState(): State {
  return {
    cityId: DEFAULT_CITY_ID,
    role: 'crew',
    hospitalDeskId: CITIES[DEFAULT_CITY_ID].hospitals[0].id,
    consentAccepted: false,
    crewCaseId: null,
    hospitals: seedHospitals(DEFAULT_CITY_ID),
    cases: {},
    prealerts: {},
    activeFloodIds: [],
    clockMode: 'live',
    simHour: 18,
    simSpeed: 10,
    offline: false,
    lastSyncAt: Date.now(),
    queue: [],
    audit: [],
    lastTickAt: Date.now(),
    lastFeedAt: Date.now(),
    pendingMatch: {},
  }
}

function buildPayload(c: EmergencyCase, etaSeconds: number): PreAlertPayload {
  // DPDP data minimisation: only clinical fields needed to prepare. No name, phone or ID.
  return {
    caseType: c.emergency,
    ageBand: c.ageBand,
    sex: c.sex,
    severity: c.severity,
    vitals: { ...c.vitals },
    treatmentGiven: [...c.treatmentGiven],
    needs: requirementsFor(c.emergency, c.severity).map((r) => r.key),
    etaMinutes: Math.max(0, Math.round(etaSeconds / 60)),
  }
}

export const useMedRoute = create<State & Actions>()(
  persist(
    (set, get) => ({
      ...initialState(),

      setRole: (role) => {
        set({ role })
        get().log('Role switched', `Viewing as ${role}`, role)
      },
      acceptConsent: () => {
        set({ consentAccepted: true })
        get().log('Emergency-use notice acknowledged', 'Processing under DPDP Act 2023 emergency provisions')
      },
      setHospitalDesk: (hospitalDeskId) => {
        set({ hospitalDeskId })
        const h = get().hospitals.find((x) => x.id === hospitalDeskId)
        get().log('ER desk opened', h?.name ?? hospitalDeskId, 'hospital')
      },
      setCrewCase: (crewCaseId) => set({ crewCaseId }),
      toggleFlood: (id) => {
        const on = get().activeFloodIds.includes(id)
        set({ activeFloodIds: on ? get().activeFloodIds.filter((x) => x !== id) : [...get().activeFloodIds, id] })
        const z = CITIES[get().cityId].floodZones.find((f) => f.id === id)
        get().log(on ? 'Flood zone reopened' : 'Flood zone closed', z?.name ?? id)
      },
      setAllFloods: (on) => {
        set({ activeFloodIds: on ? CITIES[get().cityId].floodZones.map((f) => f.id) : [] })
        get().log(on ? 'Monsoon mode on' : 'Monsoon mode off', on ? 'All flood-prone zones closed' : 'All zones reopened')
      },
      setClock: (clockMode, hour) => set({ clockMode, simHour: hour ?? get().simHour }),
      setSimSpeed: (simSpeed) => set({ simSpeed }),

      setOffline: (offline) => {
        if (offline) {
          set({ offline: true })
          get().log('Connection lost', 'Offline / tunnel mode: using cached route and hospital data, queuing updates', 'crew')
          return
        }
        const now = Date.now()
        const { queue, prealerts } = get()
        const next = { ...prealerts }
        for (const p of Object.values(next)) {
          if (p.queued) next[p.id] = { ...p, queued: false, sentAt: now, lastRefreshAt: now }
        }
        set({ offline: false, queue: [], prealerts: next, lastSyncAt: now })
        get().log('Reconnected', `Synced ${queue.length} queued update${queue.length === 1 ? '' : 's'}`, 'crew')
      },

      log: (action, detail, role) =>
        set((s) => ({
          audit: [{ id: uid('L'), at: Date.now(), role: role ?? s.role, action, detail }, ...s.audit].slice(0, 250),
        })),

      hour: () => (get().clockMode === 'live' ? istHour() : get().simHour),
      ctx: () => ({ city: CITIES[get().cityId], hour: get().hour(), activeFloodIds: get().activeFloodIds }),

      createCase: async (input) => {
        const id = uid('C')
        const now = Date.now()
        const c: EmergencyCase = {
          id,
          createdAt: now,
          startedAt: now,
          createdBy: input.createdBy,
          ambulanceId: input.ambulanceId,
          pickup: input.pickup,
          pickupLabel: input.pickupLabel,
          position: input.pickup,
          emergency: input.emergency,
          severity: input.severity,
          ageBand: input.ageBand,
          sex: input.sex,
          vitals: input.vitals,
          treatmentGiven: input.treatmentGiven,
          status: 'dispatched',
          destinationId: null,
          overridden: false,
          route: null,
          remainingSeconds: 0,
          routeProgress: 0,
          driveElapsed: 0,
          match: null,
          triedHospitalIds: [],
          familyToken: Math.random().toString(36).slice(2, 10),
          isDemo: !!input.isDemo,
        }
        set((s) => ({ cases: { ...s.cases, [id]: c } }))
        get().log(
          'Case created',
          `${id}: ${EMERGENCY_LABEL[input.emergency]}, ${input.severity}, ${input.pickupLabel}`,
          input.createdBy,
        )
        await get().rematch(id, 'Initial match', input.forcedHospitalId)
        return id
      },

      rematch: async (caseId, reason, forcedHospitalId) => {
        const c = get().cases[caseId]
        if (!c) return
        set((s) => ({ pendingMatch: { ...s.pendingMatch, [caseId]: true } }))
        const { hospitals, offline } = get()
        const ctx = get().ctx()
        const { etas, source } = await etasTo(c.position, hospitals, ctx, offline)
        const now = Date.now()
        const fresh = get().cases[caseId]
        if (!fresh) return
        const match = matchHospitals({
          emergency: fresh.emergency,
          severity: fresh.severity,
          hospitals: get().hospitals,
          etas,
          now,
          skipIds: fresh.triedHospitalIds,
        })

        let baseline = fresh.baseline
        if (!baseline) {
          const nearestId = Object.entries(etas).sort((a, b) => a[1] - b[1])[0]?.[0]
          const nearest = hospitals.find((h) => h.id === nearestId)
          if (nearest) {
            const nearestCapable =
              nearest.readinessSource !== 'none' &&
              missingRequirements(nearest, requirementsFor(fresh.emergency, fresh.severity)).length === 0
            baseline = { nearestId: nearest.id, nearestEta: etas[nearest.id], nearestCapable }
          }
        }

        set((s) => ({
          cases: { ...s.cases, [caseId]: { ...s.cases[caseId], match, baseline } },
          pendingMatch: { ...s.pendingMatch, [caseId]: false },
        }))
        get().log('Hospitals ranked', `${caseId}: ${match.ranked.length} eligible, ${match.excluded.length} excluded (${source === 'osrm' ? 'OSRM roads' : 'offline estimate'}). ${reason}`)

        const target = forcedHospitalId ?? match.ranked[0]?.hospitalId
        if (!target) {
          get().log('No eligible hospital', `${caseId}: escalate to dispatcher for manual placement`)
          return
        }
        await get().assignDestination(caseId, target, reason)
      },

      assignDestination: async (caseId, hospitalId, reason) => {
        const c = get().cases[caseId]
        const h = get().hospitals.find((x) => x.id === hospitalId)
        if (!c || !h) return
        const ctx = get().ctx()
        const route = await routeTo(c.position, h.location, ctx, get().offline)
        const now = Date.now()
        const cur = get().cases[caseId]

        const prealerts = { ...get().prealerts }
        for (const p of Object.values(prealerts)) {
          if (p.caseId === caseId && (p.status === 'pending' || p.status === 'accepted') && p.hospitalId !== hospitalId) {
            prealerts[p.id] = { ...p, status: 'cancelled' }
          }
        }
        const updated: EmergencyCase = {
          ...cur,
          destinationId: hospitalId,
          route,
          remainingSeconds: route.etaSeconds,
          routeProgress: 0,
          status: 'enroute',
        }
        const pa: PreAlert = {
          id: uid('PA'),
          caseId,
          hospitalId,
          status: 'pending',
          sentAt: now,
          lastRefreshAt: now,
          refreshCount: 0,
          payload: buildPayload(updated, route.etaSeconds),
          checklist: Object.fromEntries(CHECKLISTS[cur.emergency].map((i) => [i, false])),
          queued: get().offline,
        }
        prealerts[pa.id] = pa
        set((s) => ({
          cases: { ...s.cases, [caseId]: updated },
          prealerts,
          queue: s.offline
            ? [...s.queue, { id: uid('Q'), at: now, kind: 'prealert_send', description: `Pre-alert to ${h.name}`, caseId, hospitalId }]
            : s.queue,
        }))
        get().log(
          get().offline ? 'Pre-alert queued (offline)' : 'Pre-alert sent',
          `${caseId} → ${h.name}, ETA ${Math.round(route.etaSeconds / 60)} min. Fields: case type, age band, sex, severity, vitals, treatment, needs, ETA. ${reason}`,
        )
      },

      overrideDestination: async (caseId, hospitalId) => {
        set((s) => ({ cases: { ...s.cases, [caseId]: { ...s.cases[caseId], overridden: true } } }))
        const h = get().hospitals.find((x) => x.id === hospitalId)
        get().log('Recommendation overridden', `${caseId} → ${h?.name}. Clinical judgement overrides decision support.`)
        await get().assignDestination(caseId, hospitalId, 'Manual override')
      },

      updateCondition: (caseId, patch) => {
        const c = get().cases[caseId]
        if (!c) return
        const updated = { ...c, ...patch }
        const now = Date.now()
        const prealerts = { ...get().prealerts }
        for (const p of Object.values(prealerts)) {
          if (p.caseId === caseId && (p.status === 'pending' || p.status === 'accepted')) {
            prealerts[p.id] = {
              ...p,
              payload: buildPayload(updated, updated.remainingSeconds),
              lastRefreshAt: now,
              refreshCount: p.refreshCount + 1,
            }
          }
        }
        set((s) => ({ cases: { ...s.cases, [caseId]: updated }, prealerts }))
        get().log('Condition changed', `${caseId}: pre-alert refreshed immediately`, 'crew')
        if (patch.severity && patch.severity !== c.severity && updated.destinationId) {
          const h = get().hospitals.find((x) => x.id === updated.destinationId)
          if (h && missingRequirements(h, requirementsFor(updated.emergency, updated.severity)).length) {
            set((s) => ({ cases: { ...s.cases, [caseId]: { ...s.cases[caseId], triedHospitalIds: [...s.cases[caseId].triedHospitalIds, h.id] } } }))
            void get().rematch(caseId, `${h.name} cannot meet new severity`)
          }
        }
      },

      respondPreAlert: (id, accept, reason, simulated) => {
        const p = get().prealerts[id]
        if (!p || p.status !== 'pending') return
        const h = get().hospitals.find((x) => x.id === p.hospitalId)
        set((s) => ({
          prealerts: {
            ...s.prealerts,
            [id]: { ...p, status: accept ? 'accepted' : 'declined', respondedAt: Date.now(), declineReason: reason },
          },
        }))
        get().log(
          accept ? 'Pre-alert accepted' : 'Pre-alert declined',
          `${h?.name}: ${p.caseId}${reason ? ` — ${reason}` : ''}${simulated ? ' (simulated hospital response)' : ''}`,
          'hospital',
        )
        if (!accept) {
          set((s) => ({
            cases: {
              ...s.cases,
              [p.caseId]: { ...s.cases[p.caseId], triedHospitalIds: [...s.cases[p.caseId].triedHospitalIds, p.hospitalId] },
            },
          }))
          void get().rematch(p.caseId, `${h?.name} declined (${reason}); alerting next best`)
        }
      },

      toggleChecklist: (id, item) =>
        set((s) => {
          const p = s.prealerts[id]
          return { prealerts: { ...s.prealerts, [id]: { ...p, checklist: { ...p.checklist, [item]: !p.checklist[item] } } } }
        }),

      updateCapacity: (hospitalId, capacity) => {
        const now = Date.now()
        set((s) => ({
          hospitals: s.hospitals.map((h) =>
            h.id === hospitalId
              ? { ...h, capacity, updatedAt: now, readinessSource: h.readinessSource === 'none' ? 'manual' : h.readinessSource }
              : h,
          ),
        }))
        const h = get().hospitals.find((x) => x.id === hospitalId)!
        get().log('Capacity updated', `${h.name}: ICU ${capacity.icuBeds}, vent ${capacity.ventilators}, blood ${capacity.bloodUnits}`, 'hospital')

        for (const c of Object.values(get().cases)) {
          if (c.destinationId !== hospitalId || c.status !== 'enroute') continue
          const missing = missingRequirements(h, requirementsFor(c.emergency, c.severity))
          if (!missing.length) continue
          const prealerts = { ...get().prealerts }
          for (const p of Object.values(prealerts)) {
            if (p.caseId === c.id && p.hospitalId === hospitalId && (p.status === 'pending' || p.status === 'accepted')) {
              prealerts[p.id] = { ...p, status: 'declined', declineReason: `Lost capacity: ${missing.join(', ')}`, respondedAt: now }
            }
          }
          set((s) => ({
            prealerts,
            cases: { ...s.cases, [c.id]: { ...s.cases[c.id], triedHospitalIds: [...s.cases[c.id].triedHospitalIds, hospitalId] } },
          }))
          void get().rematch(c.id, `${h.name} lost capacity (${missing.join(', ')}); rerouting`)
        }
      },

      markArrivedNoCapacity: (caseId) => {
        const c = get().cases[caseId]
        if (!c?.destinationId) return
        const hid = c.destinationId
        const h = get().hospitals.find((x) => x.id === hid)
        const prealerts = { ...get().prealerts }
        for (const p of Object.values(prealerts)) {
          if (p.caseId === caseId && p.hospitalId === hid && p.status !== 'cancelled') {
            prealerts[p.id] = { ...p, status: 'declined', declineReason: 'No capacity on arrival', respondedAt: Date.now() }
          }
        }
        set((s) => ({
          prealerts,
          cases: { ...s.cases, [caseId]: { ...s.cases[caseId], status: 'enroute', triedHospitalIds: [...c.triedHospitalIds, hid] } },
        }))
        get().log('Onward transfer', `${caseId}: no capacity at ${h?.name} on arrival`, 'crew')
        void get().rematch(caseId, 'Onward transfer after no capacity on arrival')
      },

      handover: (caseId) => {
        set((s) => ({ cases: { ...s.cases, [caseId]: { ...s.cases[caseId], status: 'handed_over' } } }))
        if (get().offline) {
          set((s) => ({ queue: [...s.queue, { id: uid('Q'), at: Date.now(), kind: 'status_update', description: `Handover ${caseId}`, caseId }] }))
        }
        get().log('Patient handed over', caseId, 'crew')
      },

      tick: () => {
        const s = get()
        const now = Date.now()
        const dt = Math.min(now - s.lastTickAt, 5000)
        const cases = { ...s.cases }
        const prealerts = { ...s.prealerts }
        const queue = [...s.queue]
        const toRematch: { id: string; reason: string }[] = []
        const responses: { id: string; accept: boolean; reason?: string }[] = []
        let changed = false

        for (const c of Object.values(cases)) {
          if (c.status !== 'enroute' || !c.route || !c.destinationId) continue
          const step = Math.min(c.remainingSeconds, (dt / 1000) * s.simSpeed)
          const remaining = c.remainingSeconds - step
          const progress = c.route.etaSeconds > 0 ? 1 - remaining / c.route.etaSeconds : 1
          const arrived = remaining <= 0
          cases[c.id] = {
            ...c,
            remainingSeconds: remaining,
            driveElapsed: (c.driveElapsed ?? 0) + step,
            routeProgress: progress,
            position: pointAlong(c.route.geometry, progress),
            status: arrived ? 'arrived' : 'enroute',
            arrivedAt: arrived ? now : c.arrivedAt,
          }
          changed = true
          if (arrived) {
            const h = s.hospitals.find((x) => x.id === c.destinationId)
            queueMicrotask(() => get().log('Ambulance arrived', `${c.id} at ${h?.name}`, 'crew'))
          }

          const active = Object.values(prealerts).filter(
            (p) => p.caseId === c.id && p.hospitalId === c.destinationId && (p.status === 'pending' || p.status === 'accepted'),
          )
          for (const p of active) {
            if (p.queued) continue
            const etaMin = Math.round(remaining / 60)
            const etaDrift = Math.abs(etaMin - p.payload.etaMinutes) >= 2
            if (now - p.lastRefreshAt >= REFRESH_MS || etaDrift) {
              if (s.offline) {
                if (!queue.some((q) => q.kind === 'prealert_refresh' && q.caseId === c.id)) {
                  queue.push({ id: uid('Q'), at: now, kind: 'prealert_refresh', description: `ETA refresh for ${c.id}`, caseId: c.id })
                }
              } else {
                prealerts[p.id] = {
                  ...p,
                  payload: { ...p.payload, etaMinutes: etaMin },
                  lastRefreshAt: now,
                  refreshCount: p.refreshCount + 1,
                }
              }
            }
            if (p.status === 'pending' && !s.offline) {
              const age = now - p.sentAt
              if (c.isDemo && c.triedHospitalIds.length === 0 && age >= 6000) {
                responses.push({ id: p.id, accept: false, reason: 'Specialist in surgery' })
              } else if (c.isDemo && c.triedHospitalIds.length > 0 && age >= 9000) {
                responses.push({ id: p.id, accept: true })
              } else if (age >= TIMEOUT_MS) {
                prealerts[p.id] = { ...prealerts[p.id], status: 'timeout', respondedAt: now }
                cases[c.id] = { ...cases[c.id], triedHospitalIds: [...cases[c.id].triedHospitalIds, p.hospitalId] }
                const h = s.hospitals.find((x) => x.id === p.hospitalId)
                toRematch.push({ id: c.id, reason: `${h?.name} did not respond in 60 s; alerting next best` })
              }
            }
          }
        }

        let hospitals = s.hospitals
        let lastFeedAt = s.lastFeedAt
        if (now - s.lastFeedAt >= REFRESH_MS && !s.offline) {
          hospitals = s.hospitals.map((h) => (h.readinessSource === 'live' ? { ...h, updatedAt: now } : h))
          lastFeedAt = now
          changed = true
        }

        set({
          lastTickAt: now,
          ...(changed || toRematch.length ? { cases, prealerts, queue, hospitals, lastFeedAt } : {}),
        })
        for (const r of responses) get().respondPreAlert(r.id, r.accept, r.reason, true)
        for (const r of toRematch) {
          get().log('Pre-alert timed out', r.reason)
          void get().rematch(r.id, r.reason)
        }
      },

      runDemo: async () => {
        const city = CITIES[get().cityId]
        const kurla = city.pickupPresets.find((p) => p.label.startsWith('Kurla'))!
        set({ ...initialState(), consentAccepted: true, role: 'crew', clockMode: 'sim', simHour: 18, simSpeed: 10 })
        get().log('Demo started', 'Stroke in Kurla West at 18:00 (evening peak). First hospital will decline.')
        const id = await get().createCase({
          pickup: kurla.location,
          pickupLabel: kurla.label,
          emergency: 'stroke',
          severity: 'serious',
          ageBand: '60-69',
          sex: 'M',
          vitals: { heartRate: 96, systolic: 178, spo2: 95, gcs: 13, respRate: 18 },
          treatmentGiven: ['Oxygen', 'Glucose checked', 'Onset time recorded'],
          ambulanceId: 'a-01',
          createdBy: 'crew',
          isDemo: true,
        })
        set({ crewCaseId: id })
      },

      reset: () => {
        set({ ...initialState(), consentAccepted: true })
      },
    }),
    {
      name: 'medroute-v1',
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: (s) => {
        const { pendingMatch: _p, ...rest } = s
        return rest
      },
    },
  ),
)

/** Simple transfer ETA estimate for the Impact panel. */
export function transferEstimate(from: LatLng, to: LatLng, ctx: TrafficContext) {
  return estimateRoute(from, to, ctx).etaSeconds
}
