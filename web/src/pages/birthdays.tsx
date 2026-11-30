import { useMemo, useState } from 'react'
import { Download, MoreHorizontal, Plus, Search, Send as SendIcon, Trash2, Upload, Users } from 'lucide-react'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useEditor } from '@/components/editor-context'
import { ImportDialog, exportCsv } from '@/components/import-dialog'
import { PageHeader } from '@/components/page'
import { PersonAvatar } from '@/components/person-avatar'
import { SendBadge } from '@/components/status'
import type { Birthday } from '@/lib/api'
import { MONTHS, countdown, dayMonth, joinNames, time } from '@/lib/format'
import { windowLabel } from '@/components/time-window'
import { cn } from '@/lib/utils'
import { useBirthdays, useDeleteBirthday, useOverview, useSendBirthday, useTestBirthday, useToggleBirthday } from '@/lib/queries'

type Filter = 'all' | 'enabled' | 'disabled' | 'month'

export function BirthdaysPage() {
  const { data: birthdays, isLoading } = useBirthdays()
  const openEditor = useEditor()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [importing, setImporting] = useState(false)

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('fr')
    const month = new Date().getMonth() + 1
    return (birthdays ?? []).filter(b =>
      (!q || b.name.toLocaleLowerCase('fr').includes(q) || b.notes?.toLocaleLowerCase('fr').includes(q))
      && (filter === 'all' || (filter === 'enabled' && b.enabled) || (filter === 'disabled' && !b.enabled) || (filter === 'month' && b.month === month)))
  }, [birthdays, query, filter])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Anniversaires"
        description={birthdays ? `${birthdays.length} personne${birthdays.length > 1 ? 's' : ''}, ${birthdays.filter(b => b.enabled).length} avec message automatique.` : undefined}
        actions={<>
          <Button variant="outline" onClick={() => setImporting(true)}><Upload /> Importer</Button>
          <Button variant="outline" disabled={!birthdays?.length} onClick={() => birthdays && exportCsv(birthdays)}><Download /> Exporter</Button>
          <Button onClick={() => openEditor()}><Plus /> Ajouter</Button>
        </>}
      />
      <ImportDialog open={importing} onOpenChange={setImporting} />

      <Tabs defaultValue="list">
        <div className="flex flex-wrap items-center gap-3">
          <TabsList>
            <TabsTrigger value="list">Liste</TabsTrigger>
            <TabsTrigger value="calendar">Calendrier</TabsTrigger>
          </TabsList>
          <div className="relative min-w-48 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={e => setQuery(e.target.value)} placeholder="Rechercher" className="pl-8" aria-label="Rechercher une personne" />
          </div>
          <ToggleGroup type="single" variant="outline" size="sm" value={filter} onValueChange={v => v && setFilter(v as Filter)}>
            <ToggleGroupItem value="all">Tous</ToggleGroupItem>
            <ToggleGroupItem value="month">Ce mois-ci</ToggleGroupItem>
            <ToggleGroupItem value="enabled">Actifs</ToggleGroupItem>
            <ToggleGroupItem value="disabled">Désactivés</ToggleGroupItem>
          </ToggleGroup>
        </div>

        {isLoading ? <Skeleton className="mt-4 h-96" /> : !birthdays?.length ? (
          <Card className="mt-4"><CardContent>
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon"><Users /></EmptyMedia>
                <EmptyTitle>Personne pour l’instant</EmptyTitle>
                <EmptyDescription>Ajoutez les anniversaires un par un, ou importez une liste depuis un tableur.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent className="flex-row justify-center">
                <Button onClick={() => openEditor()}><Plus /> Ajouter</Button>
                <Button variant="outline" onClick={() => setImporting(true)}><Upload /> Importer</Button>
              </EmptyContent>
            </Empty>
          </CardContent></Card>
        ) : (
          <>
            <TabsContent value="list" className="mt-4"><BirthdayTable birthdays={filtered} /></TabsContent>
            <TabsContent value="calendar" className="mt-4"><YearCalendar birthdays={filtered} /></TabsContent>
          </>
        )}
      </Tabs>
    </div>
  )
}

function BirthdayTable({ birthdays }: { birthdays: Birthday[] }) {
  const openEditor = useEditor()
  const toggle = useToggleBirthday()
  const { data: overview } = useOverview()
  const [confirm, setConfirm] = useState<{ type: 'send' | 'delete'; birthday: Birthday } | null>(null)

  if (!birthdays.length) return <p className="py-10 text-center text-muted-foreground">Aucune personne ne correspond.</p>

  return (
    <Card className="py-0">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">Personne</TableHead>
            <TableHead>Date</TableHead>
            <TableHead className="hidden md:table-cell">Prochain</TableHead>
            <TableHead className="hidden lg:table-cell">Envoi</TableHead>
            <TableHead className="hidden lg:table-cell">Cette année</TableHead>
            <TableHead className="w-12">Actif</TableHead>
            <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {birthdays.map(b => {
            const thisYear = b.lastSend?.year === b.next.year ? b.lastSend : null
            return (
              <TableRow key={b.id} className={cn(!b.enabled && 'text-muted-foreground')}>
                <TableCell className="pl-4">
                  <button onClick={() => openEditor(b)} className="flex items-center gap-3 rounded text-left focus-visible:outline-2">
                    <PersonAvatar name={b.name} muted={!b.enabled} />
                    <span>
                      <span className="block font-medium hover:underline">{b.name}</span>
                      {b.notes && <span className="block max-w-56 truncate text-xs text-muted-foreground">{b.notes}</span>}
                    </span>
                  </button>
                </TableCell>
                <TableCell>
                  {dayMonth(b.day, b.month)}
                  {b.year && <span className="text-muted-foreground"> {b.year}</span>}
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  <span className={cn(b.next.daysUntil === 0 && 'font-medium text-rose')}>{countdown(b.next.daysUntil)}</span>
                  {b.next.age != null && <span className="text-muted-foreground">, {b.next.age} ans</span>}
                </TableCell>
                <TableCell className="hidden lg:table-cell">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="tabular underline decoration-dotted decoration-muted-foreground/50 underline-offset-4">
                        {b.next.window.from === b.next.window.to ? '' : 'vers '}{time(b.next.sendAt, overview?.timeZone)}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      {b.sendTime ? 'Sa plage' : 'Plage commune'} : {windowLabel(b.next.window.from, b.next.window.to)}
                    </TooltipContent>
                  </Tooltip>
                  <span className="text-muted-foreground">{b.target === 'private' ? ', en privé' : ', groupe'}</span>
                  {b.message && <Badge variant="outline" className="ml-2">Personnalisé</Badge>}
                  {b.next.groupWith.length > 0 && (
                    <Badge variant="outline" className="ml-2 border-marigold/60 text-marigold-ink">Avec {joinNames(b.next.groupWith.map(o => o.name))}</Badge>
                  )}
                </TableCell>
                <TableCell className="hidden lg:table-cell">{thisYear ? <SendBadge send={thisYear} /> : <span className="text-muted-foreground">À venir</span>}</TableCell>
                <TableCell>
                  <Switch checked={b.enabled} onCheckedChange={enabled => toggle.mutate({ id: b.id, enabled })} aria-label={`Message automatique pour ${b.name}`} />
                </TableCell>
                <TableCell>
                  <RowActions birthday={b} ready={overview?.whatsapp.state === 'ready'} onConfirm={type => setConfirm({ type, birthday: b })} />
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
    </Card>
  )
}

function RowActions({ birthday, ready, onConfirm }: { birthday: Birthday; ready: boolean; onConfirm: (type: 'send' | 'delete') => void }) {
  const openEditor = useEditor()
  const test = useTestBirthday()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions pour ${birthday.name}`}><MoreHorizontal /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => openEditor(birthday)}>Modifier</DropdownMenuItem>
        <DropdownMenuItem disabled={!ready} onSelect={() => test.mutate({ id: birthday.id })}>M’envoyer un test</DropdownMenuItem>
        <DropdownMenuItem disabled={!ready} onSelect={() => onConfirm('send')}><SendIcon /> Envoyer maintenant</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => onConfirm('delete')}><Trash2 /> Supprimer</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ConfirmDialog({ confirm, onClose }: { confirm: { type: 'send' | 'delete'; birthday: Birthday } | null; onClose: () => void }) {
  const send = useSendBirthday()
  const remove = useDeleteBirthday()
  const b = confirm?.birthday
  const isSend = confirm?.type === 'send'
  return (
    <AlertDialog open={!!confirm} onOpenChange={open => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{isSend ? `Envoyer le message de ${b?.name} maintenant ?` : `Supprimer ${b?.name} ?`}</AlertDialogTitle>
          <AlertDialogDescription>
            {isSend
              ? `Le message part tout de suite ${b?.target === 'private' ? 'en privé' : 'dans le groupe famille'}, depuis votre compte. Le message automatique du jour J reste prévu.`
              : 'La date et le message personnalisé sont supprimés. Les messages déjà envoyés restent dans l’historique.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Annuler</AlertDialogCancel>
          <AlertDialogAction
            className={isSend ? undefined : 'bg-destructive text-white hover:bg-destructive/90'}
            onClick={() => b && (isSend ? send.mutate({ id: b.id, name: b.name }) : remove.mutate({ id: b.id, name: b.name }))}
          >
            {isSend ? 'Envoyer' : 'Supprimer'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function YearCalendar({ birthdays }: { birthdays: Birthday[] }) {
  const openEditor = useEditor()
  const now = new Date()
  const currentMonth = now.getMonth() + 1
  // Starts at the current month, so the year reads as "what's coming".
  const months = Array.from({ length: 12 }, (_, i) => ((currentMonth - 1 + i) % 12) + 1)

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {months.map(month => {
        const people = birthdays.filter(b => b.month === month).sort((a, b) => a.day - b.day)
        const current = month === currentMonth
        return (
          <Card key={month} className={cn('gap-3 py-4', current && 'ring-2 ring-marigold/50')}>
            <div className="flex items-baseline justify-between px-4">
              <h3 className="text-lg font-semibold capitalize">{MONTHS[month - 1]}</h3>
              <span className="text-sm text-muted-foreground">{people.length || ''}</span>
            </div>
            <div className="px-2">
              {people.length === 0 ? <p className="px-2 text-sm text-muted-foreground/70">—</p> : (
                <ul>
                  {people.map(b => {
                    const isToday = current && b.day === now.getDate()
                    return (
                      <li key={b.id}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button onClick={() => openEditor(b)} className={cn('flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-accent focus-visible:outline-2', !b.enabled && 'opacity-50')}>
                              <span className={cn('w-6 text-right font-heading font-semibold tabular', isToday ? 'text-rose' : 'text-marigold-ink')}>{b.day}</span>
                              <PersonAvatar name={b.name} className="size-6 text-[0.6rem]" muted={!b.enabled} />
                              <span className="truncate">{b.name}</span>
                              {isToday && <span aria-label="aujourd'hui">🎉</span>}
                            </button>
                          </TooltipTrigger>
                          <TooltipContent>{countdown(b.next.daysUntil)}{b.next.age != null && `, ${b.next.age} ans`}</TooltipContent>
                        </Tooltip>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </Card>
        )
      })}
    </div>
  )
}
