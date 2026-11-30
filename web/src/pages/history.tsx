import { useMemo, useState } from 'react'
import { History, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { PageHeader } from '@/components/page'
import { PeopleAvatars } from '@/components/person-avatar'
import { KIND_LABELS, SendBadge, collapseSends, isUncertain } from '@/components/status'
import type { Send } from '@/lib/api'
import { chatLabel, dateTime, joinNames } from '@/lib/format'
import { useRetrySend, useSends } from '@/lib/queries'

type Filter = 'all' | 'auto' | 'problems' | 'tests'

const matches: Record<Filter, (s: Send) => boolean> = {
  all: () => true,
  auto: s => s.kind === 'scheduled' || s.kind === 'simulated',
  problems: s => s.status === 'failed' || isUncertain(s),
  tests: s => s.kind === 'test',
}

export function HistoryPage() {
  const { data: sends, isLoading } = useSends()
  const retry = useRetrySend()
  const [filter, setFilter] = useState<Filter>('all')
  // A grouped message is one entry, whoever it wished.
  const visible = useMemo(() => collapseSends(sends ?? []).filter(entry => matches[filter](entry.send)), [sends, filter])
  const problems = collapseSends(sends ?? []).filter(entry => matches.problems(entry.send)).length

  return (
    <div className="space-y-6">
      <PageHeader title="Historique" description="Chaque message envoyé, testé ou simulé, du plus récent au plus ancien." />
      <ToggleGroup type="single" variant="outline" size="sm" value={filter} onValueChange={v => v && setFilter(v as Filter)}>
        <ToggleGroupItem value="all">Tous</ToggleGroupItem>
        <ToggleGroupItem value="auto">Automatiques</ToggleGroupItem>
        <ToggleGroupItem value="problems">À vérifier{problems > 0 && ` (${problems})`}</ToggleGroupItem>
        <ToggleGroupItem value="tests">Tests</ToggleGroupItem>
      </ToggleGroup>

      {isLoading ? <Skeleton className="h-96" /> : !visible.length ? (
        <Card>
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon"><History /></EmptyMedia>
              <EmptyTitle>{filter === 'problems' ? 'Rien à vérifier' : 'Aucun message pour l’instant'}</EmptyTitle>
              <EmptyDescription>{filter === 'problems' ? 'Tous les messages sont bien partis.' : 'Les messages apparaîtront ici dès le premier envoi ou le premier test.'}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </Card>
      ) : (
        <Card className="gap-0 py-0">
          <ol className="divide-y">
            {visible.map(({ send, names }) => (
              <li key={send.id} className="flex gap-4 p-4">
                <PeopleAvatars names={names} />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-medium">{joinNames(names)}</span>
                    <SendBadge send={send} />
                    <span className="text-sm text-muted-foreground">
                      {KIND_LABELS[send.kind]}, vers {send.kind === 'test' ? 'moi' : chatLabel(send.chatId).toLowerCase()}
                    </span>
                  </div>
                  <p className="max-w-prose whitespace-pre-wrap text-muted-foreground">{send.text}</p>
                  {send.error && send.status === 'failed' && <p className="text-sm text-destructive">{send.error}</p>}
                  {isUncertain(send) && (
                    <p className="text-sm text-marigold-ink">
                      {send.status === 'uncertain' ? 'WhatsApp n’a pas confirmé l’envoi.' : 'Le pont s’est arrêté pendant l’envoi.'}{' '}
                      Vérifiez dans la discussion si le message est arrivé : il ne sera pas renvoyé automatiquement, pour éviter un doublon.
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-2">
                  <Tooltip>
                    <TooltipTrigger asChild><time className="text-sm tabular text-muted-foreground">{dateTime(send.createdAt)}</time></TooltipTrigger>
                    <TooltipContent>Mis à jour : {dateTime(send.updatedAt)}</TooltipContent>
                  </Tooltip>
                  {send.status === 'failed' && (
                    <Button size="sm" variant="outline" disabled={retry.isPending} onClick={() => retry.mutate(send.id)}><RotateCw /> Renvoyer</Button>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </Card>
      )}
    </div>
  )
}
