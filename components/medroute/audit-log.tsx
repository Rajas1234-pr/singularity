'use client'

import { useMedRoute } from '@/lib/store'
import { Panel } from '@/components/medroute/ui-bits'

const fmt = new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' })

export function AuditLog({ className, limit = 60 }: { className?: string; limit?: number }) {
  const audit = useMedRoute((s) => s.audit)
  return (
    <Panel title="Audit log" action={<span className="font-mono text-xs text-muted-foreground">{audit.length} entries</span>} className={className}>
      {audit.length === 0 ? (
        <p className="text-sm text-muted-foreground">Every view, alert and override is recorded here with role and time.</p>
      ) : (
        <ol className="flex max-h-80 flex-col gap-2 overflow-y-auto pr-1" aria-live="polite">
          {audit.slice(0, limit).map((e) => (
            <li key={e.id} className="grid grid-cols-[auto_1fr] gap-x-3 text-sm">
              <time className="font-mono text-xs text-muted-foreground tabular-nums">{fmt.format(e.at)}</time>
              <div className="flex min-w-0 flex-col">
                <span className="font-medium">
                  {e.action} <span className="font-mono text-xs font-normal text-muted-foreground">[{e.role}]</span>
                </span>
                <span className="text-xs leading-relaxed text-pretty text-muted-foreground">{e.detail}</span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  )
}
