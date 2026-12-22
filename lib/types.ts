/**
 * MedRoute data schema.
 *
 * Provenance tags:
 *  - REAL: map tiles (OpenStreetMap) and road routing (OSRM over OSM roads).
 *  - SIMULATED: hospitals, beds, staff, readiness feeds, traffic multipliers, flood zones.
 */

export type LatLng = [lat: number, lng: number]

export type Role = 'crew' | 'dispatcher' | 'hospital' | 'family'

export type EmergencyType = 'stroke' | 'cardiac_arrest' | 'major_trauma' | 'obstetric'

export type Severity = 'moderate' | 'serious' | 'critical'

export type HospitalOperator = 'BMC' | 'Private' | 'State' | 'NMMC' | 'TMC'

/** Where the hospital's readiness numbers come from. */
export type ReadinessSource = 'live' | 'manual' | 'none'

export interface HospitalCapacity {
  icuBeds: number
  ventilators: number
  /** Units of packed red cells immediately available for emergency release. */
  bloodUnits: number
  ctAvailable: boolean
  cathLab: boolean
  onDuty: {
    cardiologist: boolean
    neurologist: boolean
    neurosurgeon: boolean
    traumaTeam: boolean
    obstetricTeam: boolean
  }
}

export interface Hospital {
  id: string
  name: string
  operator: HospitalOperator
  area: string
  region: string
  location: LatLng
  address: string
  /** Shown to the crew when readiness cannot be verified. Fictional number. */
  erPhone: string
  readinessSource: ReadinessSource
  /** Epoch ms of the last readiness update. */
  updatedAt: number
  capacity: HospitalCapacity
}

/** City config form of a hospital: freshness is expressed relative to app start. */
export type HospitalSeed = Omit<Hospital, 'updatedAt'> & { updatedMinutesAgo: number }

export interface Vitals {
  heartRate: number
  systolic: number
  spo2: number
  gcs: number
  respRate: number
}

/** Pre-alert payload — DPDP Act 2023 data minimisation: no name, phone or ID. */
export interface PreAlertPayload {
  caseType: EmergencyType
  ageBand: string
  sex: 'F' | 'M' | 'X'
  severity: Severity
  vitals: Vitals
  treatmentGiven: string[]
  needs: RequirementKey[]
  etaMinutes: number
}

export type RequirementKey =
  | 'icuBed'
  | 'cardiologist'
  | 'cathLab'
  | 'neurologist'
  | 'neurosurgeon'
  | 'traumaTeam'
  | 'obstetricTeam'
  | 'ct'
  | 'blood'
  | 'ventilator'

export interface Requirement {
  key: RequirementKey
  label: string
  /** Minimum units, for numeric resources. */
  min?: number
}

export type PreAlertStatus = 'pending' | 'accepted' | 'declined' | 'timeout' | 'cancelled'

export interface PreAlert {
  id: string
  caseId: string
  hospitalId: string
  status: PreAlertStatus
  sentAt: number
  lastRefreshAt: number
  refreshCount: number
  respondedAt?: number
  declineReason?: string
  payload: PreAlertPayload
  checklist: Record<string, boolean>
  /** True while the ambulance is offline and the alert has not left the device. */
  queued?: boolean
}

export type CaseStatus = 'dispatched' | 'enroute' | 'arrived' | 'handed_over'

export interface RouteResult {
  geometry: LatLng[]
  /** Free-flow road duration from OSRM in seconds (REAL). */
  baseSeconds: number
  distanceMeters: number
  /** Total ETA after simulated congestion + flood penalties, seconds. */
  etaSeconds: number
  congestionFactor: number
  floodPenaltySeconds: number
  floodAvoided: string[]
  floodCrossed: string[]
  corridorsHit: string[]
  source: 'osrm' | 'estimate' | 'cached'
}

export interface Candidate {
  hospitalId: string
  etaSeconds: number
  confidence: number
  score: number
  reasons: string[]
  callToConfirm: boolean
}

export interface Exclusion {
  hospitalId: string
  missing: string[]
}

export interface MatchResult {
  ranked: Candidate[]
  excluded: Exclusion[]
  computedAt: number
}

export interface EmergencyCase {
  id: string
  createdAt: number
  createdBy: Role
  ambulanceId: string
  pickup: LatLng
  pickupLabel: string
  position: LatLng
  emergency: EmergencyType
  severity: Severity
  ageBand: string
  sex: 'F' | 'M' | 'X'
  vitals: Vitals
  treatmentGiven: string[]
  status: CaseStatus
  destinationId: string | null
  overridden: boolean
  route: RouteResult | null
  /** Seconds remaining on route, ticks down while en route. */
  remainingSeconds: number
  routeProgress: number
  /** Simulated seconds already driven (all legs). */
  driveElapsed: number
  match: MatchResult | null
  triedHospitalIds: string[]
  familyToken: string
  isDemo: boolean
  /** Nearest-hospital baseline for the Impact panel. */
  baseline?: { nearestId: string; nearestEta: number; nearestCapable: boolean }
  arrivedAt?: number
  startedAt: number
}

export interface Ambulance {
  id: string
  callSign: string
  operator: '108' | 'Private'
  base: LatLng
  baseLabel: string
}

export interface FloodZone {
  id: string
  name: string
  center: LatLng
  radiusMeters: number
  /** Penalty when a route must pass through (seconds). */
  penaltySeconds: number
}

export interface Corridor {
  id: string
  name: string
  /** Polyline sample points along the corridor. */
  path: LatLng[]
  /** Multiplier during peak hours. */
  peakMultiplier: number
  /** Multiplier off-peak. */
  offPeakMultiplier: number
}

export interface PeakWindow {
  label: string
  startHour: number
  endHour: number
}

export interface CityConfig {
  id: string
  name: string
  center: LatLng
  zoom: number
  regions: string[]
  hospitals: HospitalSeed[]
  ambulances: Ambulance[]
  floodZones: FloodZone[]
  corridors: Corridor[]
  peakWindows: PeakWindow[]
  /** City-wide traffic multiplier by hour (0-23), applied off-corridor. */
  hourlyBaseMultiplier: number[]
  pickupPresets: { label: string; location: LatLng }[]
  emergencyNumber: string
}

export interface AuditEntry {
  id: string
  at: number
  role: Role
  action: string
  detail: string
}

export interface QueuedAction {
  id: string
  at: number
  kind: 'prealert_send' | 'prealert_refresh' | 'status_update' | 'capacity_update'
  description: string
  caseId?: string
  hospitalId?: string
}
