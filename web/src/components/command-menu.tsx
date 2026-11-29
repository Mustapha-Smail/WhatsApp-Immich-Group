import { useEffect } from 'react'
import { useNavigate } from 'react-router'
import { Moon, Pause, Play, Plus } from 'lucide-react'
import { useTheme } from 'next-themes'
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from '@/components/ui/command'
import { useEditor } from '@/components/editor-context'
import { NAV } from '@/components/nav'
import { PersonAvatar } from '@/components/person-avatar'
import { countdown, dayMonth } from '@/lib/format'
import { useBirthdays, useBridgeAction, useOverview } from '@/lib/queries'

export function CommandMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate()
  const openEditor = useEditor()
  const { data: birthdays } = useBirthdays()
  const { data: overview } = useOverview()
  const bridge = useBridgeAction()
  const { resolvedTheme, setTheme } = useTheme()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        onOpenChange(!open)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onOpenChange])

  const run = (fn: () => void) => () => {
    onOpenChange(false)
    fn()
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="Rechercher" description="Aller à une page, une personne ou une action">
      {/* This shadcn version's CommandDialog doesn't include the cmdk root; items need it. */}
      <Command>
      <CommandInput placeholder="Rechercher une personne, une page, une action…" />
      <CommandList>
        <CommandEmpty>Aucun résultat.</CommandEmpty>
        <CommandGroup heading="Actions">
          <CommandItem onSelect={run(() => openEditor())}><Plus />Ajouter un anniversaire</CommandItem>
          {overview && (overview.uploads.paused
            ? <CommandItem onSelect={run(() => bridge.mutate('resume'))}><Play />Reprendre les imports</CommandItem>
            : <CommandItem onSelect={run(() => bridge.mutate('pause'))}><Pause />Mettre les imports en pause</CommandItem>)}
          <CommandItem onSelect={run(() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark'))}><Moon />Changer de thème</CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Pages">
          {NAV.map(item => (
            <CommandItem key={item.to} onSelect={run(() => navigate(item.to))}><item.icon />{item.label}</CommandItem>
          ))}
        </CommandGroup>
        {!!birthdays?.length && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Famille">
              {birthdays.map(b => (
                <CommandItem key={b.id} value={`${b.name} ${dayMonth(b.day, b.month)}`} onSelect={run(() => openEditor(b))}>
                  <PersonAvatar name={b.name} className="size-6 text-[0.6rem]" />
                  <span className="flex-1">{b.name}</span>
                  <span className="text-xs text-muted-foreground">{dayMonth(b.day, b.month)}, {countdown(b.next.daysUntil).toLowerCase()}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}
      </CommandList>
      </Command>
    </CommandDialog>
  )
}
