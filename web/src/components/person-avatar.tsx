import { cn } from '@/lib/utils'
import { hueFor, initials } from '@/lib/format'

export function PersonAvatar({ name, className, muted }: { name: string; className?: string; muted?: boolean }) {
  const hue = hueFor(name)
  return (
    <span
      aria-hidden
      className={cn('inline-flex size-9 shrink-0 items-center justify-center rounded-full font-heading text-sm font-semibold', muted && 'opacity-50 grayscale', className)}
      style={{ backgroundColor: `oklch(0.9 0.06 ${hue})`, color: `oklch(0.35 0.09 ${hue})` }}
    >
      {initials(name)}
    </span>
  )
}
