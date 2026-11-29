import { CheckCheck } from 'lucide-react'
import { cn } from '@/lib/utils'

/** How the message will look in the family group, sent from your account. */
export function WhatsAppBubble({ text, time = '09:00', className }: { text: string; time?: string; className?: string }) {
  return (
    <div className={cn('rounded-xl bg-[#EFE7DD] p-4 dark:bg-[#0B141A]', className)}>
      <div className="ml-auto w-fit max-w-[85%] rounded-lg rounded-tr-none bg-[#D9FDD3] px-3 pb-1.5 pt-2 text-[0.94rem] leading-snug text-[#111B21] shadow-sm dark:bg-[#005C4B] dark:text-[#E9EDEF]">
        <p className="whitespace-pre-wrap break-words">{text || <span className="opacity-50">Message vide</span>}</p>
        <div className="mt-0.5 flex items-center justify-end gap-1 text-[0.68rem] opacity-60">
          {time}
          <CheckCheck className="size-3.5 text-[#53BDEB]" />
        </div>
      </div>
    </div>
  )
}
