'use client'

import { useEffect } from 'react'
import { useMedRoute } from '@/lib/store'
import { useHydrated } from '@/components/medroute/app-shell'
import { FamilyCard } from '@/components/medroute/family-view'

export function TrackClient({ token }: { token: string }) {
  const hydrated = useHydrated()
  const caseId = useMedRoute((s) => Object.values(s.cases).find((c) => c.familyToken === token)?.id)

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'medroute-v1') void useMedRoute.persist.rehydrate()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-4 p-4">
      <span className="text-sm font-semibold">MedRoute</span>
      {!hydrated ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : caseId ? (
        <FamilyCard caseId={caseId} />
      ) : (
        <p className="text-sm leading-relaxed text-muted-foreground">
          This link has expired or is not available on this device. In the prototype, links open in the same browser as the crew app.
        </p>
      )}
    </main>
  )
}
