import { mumbai } from '@/lib/cities/mumbai'
import type { CityConfig } from '@/lib/types'

/** Add a new city by creating a config file and registering it here. Matching/routing code stays unchanged. */
export const CITIES: Record<string, CityConfig> = { mumbai }

export const DEFAULT_CITY_ID = 'mumbai'
