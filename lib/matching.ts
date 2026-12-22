import type {
  Candidate,
  EmergencyType,
  Exclusion,
  Hospital,
  MatchResult,
  Requirement,
  RequirementKey,
  Severity,
} from '@/lib/types'

/**
 * City-agnostic matching. Works on any Hospital[] — no city data lives here.
 * 1. Exclude hospitals whose (verified) data shows a missing requirement.
 * 2. Rank the rest by ETA, data freshness (confidence) and spare capacity.
 */

export const EMERGENCY_LABEL: Record<EmergencyType, string> = {
  stroke: 'Stroke',
  cardiac_arrest: 'Cardiac arrest',
  major_trauma: 'Major trauma',
  obstetric: 'Obstetric',
}

export const REQUIREMENT_LABEL: Record<RequirementKey, string> = {
  icuBed: 'ICU bed',
  cardiologist: 'On-duty cardiologist',
  cathLab: 'Cath lab',
  neurologist: 'On-duty neurologist',
  neurosurgeon: 'On-duty neurosurgeon',
  traumaTeam: 'Trauma team',
  obstetricTeam: 'Obstetric team',
  ct: 'CT scanner',
  blood: 'Blood units',
  ventilator: 'Ventilator',
}

export function requirementsFor(type: EmergencyType, severity: Severity): Requirement[] {
  const r = (key: RequirementKey, min?: number): Requirement => ({ key, label: REQUIREMENT_LABEL[key], min })
  const critical = severity === 'critical'
  const serious = severity !== 'moderate'
  switch (type) {
    case 'stroke':
      return [r('ct'), r('neurologist'), r('icuBed', 1), ...(critical ? [r('ventilator', 1)] : [])]
    case 'cardiac_arrest':
      return [r('cardiologist'), r('cathLab'), r('icuBed', 1), r('ventilator', 1)]
    case 'major_trauma':
      return [
        r('traumaTeam'),
        r('ct'),
        r('blood', critical ? 6 : 4),
        r('icuBed', 1),
        ...(serious ? [r('neurosurgeon')] : []),
        ...(critical ? [r('ventilator', 1)] : []),
      ]
    case 'obstetric':
      return [r('obstetricTeam'), r('blood', critical ? 4 : 2), ...(critical ? [r('icuBed', 1)] : [])]
  }
}

export function meets(h: Hospital, req: Requirement): boolean {
  const c = h.capacity
  switch (req.key) {
    case 'icuBed':
      return c.icuBeds >= (req.min ?? 1)
    case 'ventilator':
      return c.ventilators >= (req.min ?? 1)
    case 'blood':
      return c.bloodUnits >= (req.min ?? 1)
    case 'ct':
      return c.ctAvailable
    case 'cathLab':
      return c.cathLab
    case 'cardiologist':
      return c.onDuty.cardiologist
    case 'neurologist':
      return c.onDuty.neurologist
    case 'neurosurgeon':
      return c.onDuty.neurosurgeon
    case 'traumaTeam':
      return c.onDuty.traumaTeam
    case 'obstetricTeam':
      return c.onDuty.obstetricTeam
  }
}

export function missingRequirements(h: Hospital, reqs: Requirement[]): string[] {
  return reqs.filter((q) => !meets(h, q)).map((q) => (q.min && q.min > 1 ? `${q.label} (need ${q.min})` : q.label))
}

/** Confidence in a hospital's readiness data, 0-1, decaying with age. */
export function confidenceOf(h: Hospital, now: number): number {
  const ageMin = (now - h.updatedAt) / 60000
  if (h.readinessSource === 'none') return 0.2
  if (h.readinessSource === 'live') {
    if (ageMin <= 5) return 0.97
    if (ageMin <= 15) return 0.85
    return 0.5 // live feed has gone quiet
  }
  if (ageMin <= 15) return 0.85
  if (ageMin <= 60) return 0.65
  if (ageMin <= 180) return 0.45
  return 0.3
}

export function confidenceLabel(c: number): 'High' | 'Medium' | 'Low' | 'Unknown' {
  if (c >= 0.8) return 'High'
  if (c >= 0.55) return 'Medium'
  if (c >= 0.3) return 'Low'
  return 'Unknown'
}

export function formatAge(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60000))
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  return `${h} h ago`
}

export interface MatchInput {
  emergency: EmergencyType
  severity: Severity
  hospitals: Hospital[]
  etas: Record<string, number>
  now: number
  skipIds?: string[]
}

export function matchHospitals({ emergency, severity, hospitals, etas, now, skipIds = [] }: MatchInput): MatchResult {
  const reqs = requirementsFor(emergency, severity)
  const ranked: Candidate[] = []
  const excluded: Exclusion[] = []

  for (const h of hospitals) {
    if (skipIds.includes(h.id)) {
      excluded.push({ hospitalId: h.id, missing: ['Already declined, timed out or lost capacity for this case'] })
      continue
    }
    const eta = etas[h.id]
    if (eta === undefined) continue

    const callToConfirm = h.readinessSource === 'none'
    if (!callToConfirm) {
      const missing = missingRequirements(h, reqs)
      if (missing.length) {
        excluded.push({ hospitalId: h.id, missing })
        continue
      }
    }

    const confidence = confidenceOf(h, now)
    const etaMin = eta / 60
    const freshnessPenalty = (1 - confidence) * 12
    const capacityBonus = Math.min(h.capacity.icuBeds, 4) * 0.5 + (h.capacity.ventilators > 1 ? 0.5 : 0)
    const score = etaMin + freshnessPenalty - (callToConfirm ? 0 : capacityBonus)

    const reasons: string[] = [`ETA ${Math.round(etaMin)} min`]
    if (callToConfirm) {
      reasons.push('No readiness feed — capabilities unverified, call ER to confirm')
    } else {
      reasons.push(`Has ${reqs.map((r) => r.label.replace('On-duty ', '').toLowerCase()).join(', ')}`)
      reasons.push(`${h.capacity.icuBeds} ICU bed${h.capacity.icuBeds === 1 ? '' : 's'} free`)
    }
    reasons.push(
      `${confidenceLabel(confidence)} confidence (${h.readinessSource} data, ${formatAge(now - h.updatedAt)})`,
    )
    if (freshnessPenalty >= 3) reasons.push(`+${freshnessPenalty.toFixed(1)} min penalty for stale data`)

    ranked.push({ hospitalId: h.id, etaSeconds: eta, confidence, score, reasons, callToConfirm })
  }

  ranked.sort((a, b) => a.score - b.score)
  return { ranked, excluded, computedAt: now }
}

/** Typical door-to-treatment in minutes, with and without a pre-alerted team (SIMULATED). */
export const DOOR_TO_TREATMENT: Record<EmergencyType, { prealerted: number; walkIn: number }> = {
  stroke: { prealerted: 20, walkIn: 50 },
  cardiac_arrest: { prealerted: 12, walkIn: 30 },
  major_trauma: { prealerted: 10, walkIn: 28 },
  obstetric: { prealerted: 15, walkIn: 32 },
}

/** Time lost when the nearest hospital cannot treat and must arrange a transfer (SIMULATED). */
export const TRANSFER_DELAY_MIN = 35

export const CHECKLISTS: Record<EmergencyType, string[]> = {
  stroke: ['Stroke team paged', 'CT scanner cleared', 'Thrombolysis kit ready', 'Neurologist at door', 'ICU bed held'],
  cardiac_arrest: ['Code team paged', 'Cath lab activated', 'Defibrillator checked', 'Ventilator ready', 'ICU bed held'],
  major_trauma: ['Trauma team paged', 'Massive transfusion protocol', 'CT cleared', 'OT on standby', 'Neurosurgeon informed'],
  obstetric: ['Obstetric team paged', 'Labour room ready', 'Blood cross-match', 'Neonatal team informed', 'OT on standby'],
}

export const DECLINE_REASONS = [
  'No ICU bed',
  'CT scanner unavailable',
  'Specialist in surgery',
  'No ventilator',
  'Blood stock low',
  'ER over capacity',
]
