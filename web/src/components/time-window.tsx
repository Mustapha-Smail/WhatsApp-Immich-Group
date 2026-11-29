import { cn } from '@/lib/utils'

const toMinutes = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

/** A 24-hour strip showing when messages can go out, with an optional marker for a planned send. */
export function TimeWindowBar({ from, to, at, className }: { from: string; to: string; at?: string; className?: string }) {
  const day = 24 * 60
  const left = (toMinutes(from) / day) * 100
  const width = Math.max(((toMinutes(to) - toMinutes(from)) / day) * 100, 0.6)
  return (
    <div className={cn('space-y-1', className)} aria-hidden>
      <div className="relative h-2.5 rounded-full bg-muted">
        <div className="absolute inset-y-0 rounded-full bg-marigold" style={{ left: `${left}%`, width: `${width}%` }} />
        {at && <div className="absolute -top-1 h-4.5 w-0.5 rounded-full bg-foreground" style={{ left: `${(toMinutes(at) / day) * 100}%` }} />}
      </div>
      <div className="flex justify-between text-[0.7rem] tabular text-muted-foreground">
        {['00h', '06h', '12h', '18h', '24h'].map(h => <span key={h}>{h}</span>)}
      </div>
    </div>
  )
}

export function windowLabel(from: string, to: string) {
  return from === to ? `à ${from}` : `entre ${from} et ${to}`
}
