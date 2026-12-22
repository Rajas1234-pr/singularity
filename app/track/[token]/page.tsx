import type { Metadata } from 'next'
import { TrackClient } from '@/components/medroute/track-client'

export const metadata: Metadata = {
  title: 'MedRoute — Patient on the way',
  robots: { index: false, follow: false },
}

export default async function TrackPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  return <TrackClient token={token} />
}
