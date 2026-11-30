import type { Send, WhatsAppState } from '@/lib/api'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export const WHATSAPP_LABELS: Record<WhatsAppState, string> = {
  starting: 'Démarrage', qr: 'QR code à scanner', authenticated: 'Authentifié', loading: 'Chargement', ready: 'Connecté', disconnected: 'Déconnecté',
}

export function Dot({ tone, pulse }: { tone: 'ok' | 'warn' | 'bad' | 'idle'; pulse?: boolean }) {
  const color = { ok: 'bg-teal', warn: 'bg-marigold', bad: 'bg-destructive', idle: 'bg-muted-foreground/40' }[tone]
  return (
    <span className="relative inline-flex size-2.5 shrink-0">
      {pulse && <span className={cn('absolute inline-flex size-full animate-ping rounded-full opacity-60', color)} />}
      <span className={cn('relative inline-flex size-2.5 rounded-full', color)} />
    </span>
  )
}

export function whatsappTone(state: WhatsAppState) {
  if (state === 'ready') return 'ok'
  if (state === 'disconnected') return 'bad'
  return 'warn'
}

/**
 * It may or may not have gone out: WhatsApp didn't confirm it, or the bridge stopped mid-send (still
 * "sending" minutes later). Never retried, to avoid a duplicate in the group.
 */
export function isUncertain(send: Send, now = Date.now()) {
  return send.status === 'uncertain' || (send.status === 'sending' && now - send.updatedAt > 120_000)
}

export function SendBadge({ send }: { send: Send }) {
  if (isUncertain(send)) return <Badge variant="outline" className="border-marigold text-marigold-ink">Incertain</Badge>
  switch (send.status) {
    case 'sent': return <Badge className="bg-teal-soft text-teal">Envoyé</Badge>
    case 'simulated': return <Badge variant="outline">Simulé</Badge>
    case 'failed': return <Badge variant="destructive">Échec</Badge>
    default: return <Badge variant="secondary">En cours</Badge>
  }
}

export const KIND_LABELS: Record<Send['kind'], string> = {
  scheduled: 'Automatique', simulated: 'Simulation', manual: 'Envoi manuel', test: 'Test',
}

export interface SendEntry { send: Send; names: string[]; rows: Send[] }

/** The rows of one grouped message, as a single entry listing everyone it wished. */
export function collapseSends(sends: Send[]): SendEntry[] {
  const entries: SendEntry[] = []
  const byGroup = new Map<string, SendEntry>()
  for (const send of sends) {
    const existing = send.groupId ? byGroup.get(send.groupId) : undefined
    if (existing) {
      existing.rows.push(send)
      existing.names.push(send.name)
      continue
    }
    const entry = { send, names: [send.name], rows: [send] }
    if (send.groupId) byGroup.set(send.groupId, entry)
    entries.push(entry)
  }
  for (const entry of entries) entry.names.sort((a, b) => a.localeCompare(b, 'fr'))
  return entries
}
