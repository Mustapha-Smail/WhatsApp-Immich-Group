export type Target = 'group' | 'private'

export interface Occurrence {
  year: number
  month: number
  day: number
  date: string
  sendAt: number
  window: { from: string; to: string }
  /** Others celebrated the same day who share this person's grouped message. */
  groupWith: Array<{ id: number; name: string }>
  age: number | null
  daysUntil: number
}

export interface Send {
  id: number
  birthdayId: number | null
  name: string
  year: number
  kind: 'scheduled' | 'simulated' | 'manual' | 'test'
  chatId: string
  text: string
  status: 'sending' | 'sent' | 'simulated' | 'uncertain' | 'failed'
  error: string | null
  messageId: string | null
  groupId: string | null
  createdAt: number
  updatedAt: number
}

export interface BirthdayInput {
  name: string
  month: number
  day: number
  year: number | null
  phone: string | null
  target: Target
  sendTime: string | null
  sendTimeEnd: string | null
  message: string | null
  notes: string | null
  enabled: boolean
}

export interface Birthday extends BirthdayInput {
  id: number
  createdAt: number
  updatedAt: number
  next: Occurrence
  lastSend: Send | null
}

export interface Settings {
  enabled: boolean
  simulate: boolean
  sendFrom: string
  sendTo: string
  templates: string[]
  timeZone: string
  groupSameDay: boolean
  groupTemplates: string[]
  placeholders: Record<string, string>
  groupPlaceholders: Record<string, string>
  defaults: { templates: string[]; groupTemplates: string[]; sendFrom: string; sendTo: string }
}

export type WhatsAppState = 'starting' | 'qr' | 'authenticated' | 'loading' | 'ready' | 'disconnected'

export interface Overview {
  version: string
  now: number
  startedAt: number
  timeZone: string
  dryRun: boolean
  user: string | null
  groupConfigured: boolean
  whatsapp: { state: WhatsAppState; since: number; qr: string | null; percent: number | null; me: string | null; reason: string | null }
  immich: {
    ok: boolean
    configured: boolean
    checkedAt: number
    error: string | null
    album: { id: string; assetCount: number | null } | null
    albumName: string
    url: string | null
    albumUrl: string | null
  }
  uploads: {
    stats: { pending: number; uploaded: number; done: number; failed: number }
    paused: boolean
    lastImport: number | null
    recentErrors: Array<{ id: string; status: string; attempts: number; error: string; takenAt: number }>
  }
  backfill: { complete: boolean; following: boolean; run: { status: string; since: number } }
  birthdays: {
    enabled: boolean
    simulate: boolean
    sendFrom: string
    sendTo: string
    total: number
    active: number
    upcoming: Birthday[]
    sendStats: { sent: number; failed: number; sending: number; simulated: number; uncertain: number }
  }
  recentSends: Send[]
}

export interface ImportMonth {
  month: string
  label: string
  photos: number
  videos: number
}

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const write = method !== 'GET'
  const res = await fetch(url, {
    method,
    // The server only accepts JSON writes (cross-site form protection), even without a payload.
    headers: write ? { 'Content-Type': 'application/json' } : undefined,
    body: write ? JSON.stringify(body ?? {}) : undefined,
  })
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(data.error ?? `Erreur ${res.status}`, res.status)
  return data as T
}

export const api = {
  overview: () => request<Overview>('GET', '/api/overview'),
  imports: (months = 12) => request<ImportMonth[]>('GET', `/api/stats/imports?months=${months}`),
  birthdays: () => request<Birthday[]>('GET', '/api/birthdays'),
  createBirthday: (input: BirthdayInput) => request<Birthday>('POST', '/api/birthdays', input),
  updateBirthday: (id: number, input: BirthdayInput) => request<Birthday>('PUT', `/api/birthdays/${id}`, input),
  toggleBirthday: (id: number, enabled: boolean) => request<Birthday>('PATCH', `/api/birthdays/${id}`, { enabled }),
  deleteBirthday: (id: number) => request<void>('DELETE', `/api/birthdays/${id}`),
  importBirthdays: (items: Partial<BirthdayInput>[]) => request<{ created: number }>('POST', '/api/birthdays/import', { items }),
  testBirthday: (id: number) => request<Send>('POST', `/api/birthdays/${id}/test`),
  sendBirthday: (id: number) => request<Send>('POST', `/api/birthdays/${id}/send`),
  sendPreview: (text: string) => request<Send>('POST', '/api/preview/send', { text }),
  settings: () => request<Settings>('GET', '/api/settings'),
  saveSettings: (settings: Partial<Settings>) => request<Settings>('PUT', '/api/settings', settings),
  sends: (limit = 200) => request<Send[]>('GET', `/api/sends?limit=${limit}`),
  retrySend: (id: number) => request<Send>('POST', `/api/sends/${id}/retry`),
  pause: () => request<{ paused: boolean }>('POST', '/api/bridge/pause'),
  resume: () => request<{ paused: boolean }>('POST', '/api/bridge/resume'),
  retryFailed: () => request<{ requeued: number }>('POST', '/api/bridge/retry-failed'),
  rescan: () => request<{ reset: boolean }>('POST', '/api/bridge/rescan'),
  checkPhone: (phone: string) => request<{ chatId: string; onWhatsApp: boolean | null }>('POST', '/api/whatsapp/check', { phone }),
  checkImmich: () => request<Overview['immich']>('POST', '/api/immich/check'),
}
