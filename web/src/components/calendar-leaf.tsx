import { cn } from '@/lib/utils'
import { MONTHS } from '@/lib/format'

/** A tear-off calendar page: the one bold element of the interface, used for the next birthday. */
export function CalendarLeaf({ day, month, today, size = 'lg' }: { day: number; month: number; today?: boolean; size?: 'sm' | 'lg' }) {
  const lg = size === 'lg'
  return (
    <div
      className={cn(
        'relative flex shrink-0 flex-col self-start overflow-hidden rounded-xl bg-card text-center shadow-[0_1px_0_var(--border),0_8px_24px_-12px_rgb(27_42_74/0.35)] ring-1 ring-border',
        lg ? 'w-32' : 'w-14',
      )}
    >
      <div className={cn('font-medium text-white', today ? 'bg-rose' : 'bg-marigold', lg ? 'py-1.5 text-sm' : 'py-0.5 text-[0.65rem]')}>
        {MONTHS[month - 1]}
      </div>
      {/* Perforation of the tear-off edge */}
      <div className="flex justify-around px-2 py-0.5" aria-hidden>
        {Array.from({ length: lg ? 7 : 4 }, (_, i) => <span key={i} className="size-1 rounded-full bg-border" />)}
      </div>
      <div className={cn('font-heading font-bold leading-none tabular text-foreground', lg ? 'pb-4 pt-1 text-6xl' : 'pb-1.5 text-2xl')}>{day}</div>
    </div>
  )
}
