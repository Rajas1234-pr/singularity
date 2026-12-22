'use client'

import { cn } from '@/lib/utils'
import type { PreAlertStatus } from '@/lib/types'

export function formatEta(seconds: number) {
  const m = Math.max(0, Math.round(seconds / 60))
  return m < 1 ? '<1' : String(m)
}

export function clockAfter(seconds: number) {
  const d = new Date(Date.now() + seconds * 1000)
  return new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }).format(d)
}

export function DataTag({ kind, className }: { kind: 'REAL' | 'SIMULATED'; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-sm border px-1.5 py-px font-mono text-[10px] font-medium tracking-wider',
        kind === 'REAL' ? 'border-foreground/30 text-foreground' : 'sim-hatch border-muted-foreground/40 text-muted-foreground',
        className,
      )}
      title={kind === 'REAL' ? 'Real data: OpenStreetMap / OSRM' : 'Simulated data for this prototype'}
    >
      {kind}
    </span>
  )
}

const STATUS_STYLE: Record<PreAlertStatus | 'queued', string> = {
  pending: 'border-foreground/30 bg-card text-foreground',
  accepted: 'border-ready bg-ready text-ready-foreground',
  declined: 'border-destructive bg-destructive text-destructive-foreground',
  timeout: 'border-destructive text-destructive bg-card',
  cancelled: 'border-border text-muted-foreground bg-muted line-through',
  queued: 'sim-hatch border-muted-foreground/50 text-foreground',
}

const STATUS_LABEL: Record<PreAlertStatus | 'queued', string> = {
  pending: 'Awaiting reply',
  accepted: 'Accepted',
  declined: 'Declined',
  timeout: 'No reply · 60 s',
  cancelled: 'Cancelled',
  queued: 'Queued offline',
}

export function StatusPill({ status, className }: { status: PreAlertStatus | 'queued'; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium', STATUS_STYLE[status], className)}>
      {status === 'pending' && <span className="size-1.5 animate-pulse rounded-full bg-destructive" aria-hidden />}
      {STATUS_LABEL[status]}
    </span>
  )
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = 'md',
  label,
  className,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string }[]
  size?: 'md' | 'lg'
  label: string
  className?: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('flex rounded-lg border bg-muted p-1 gap-1', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'flex-1 rounded-md font-medium transition-colors',
            size === 'lg' ? 'min-h-12 px-3 text-base' : 'min-h-11 px-2.5 text-sm',
            value === o.value ? 'bg-secondary text-secondary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Switch({
  checked,
  onChange,
  label,
  className,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  className?: string
}) {
  return (
    <label className={cn('inline-flex cursor-pointer items-center gap-2 text-sm', className)}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative h-5 w-9 shrink-0 rounded-full border transition-colors',
          checked ? 'border-primary bg-primary' : 'border-input bg-muted',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 left-0.5 size-3.5 rounded-full bg-card shadow transition-transform',
            checked && 'translate-x-4',
          )}
        />
      </button>
      <span>{label}</span>
    </label>
  )
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-bold text-foreground">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </label>
  )
}

export const inputClass =
  'h-10 w-full rounded-md border border-input bg-card px-3 text-base text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/30 md:text-sm'

export function Panel({
  title,
  action,
  children,
  className,
}: {
  title?: React.ReactNode
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn('flex flex-col rounded-xl border bg-card', className)}>
      {title && (
        <header className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <h2 className="text-sm font-semibold">{title}</h2>
          {action}
        </header>
      )}
      <div className="flex flex-col gap-3 p-4">{children}</div>
    </section>
  )
}
