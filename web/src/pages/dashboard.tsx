import { Link } from 'react-router'
import { QRCodeSVG } from 'qrcode.react'
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { ExternalLink, FlaskConical, Pause, Plus, Send as SendIcon } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { CalendarLeaf } from '@/components/calendar-leaf'
import { useEditor } from '@/components/editor-context'
import { PeopleAvatars, PersonAvatar } from '@/components/person-avatar'
import { Dot, KIND_LABELS, SendBadge, WHATSAPP_LABELS, collapseSends, whatsappTone } from '@/components/status'
import { WhatsAppBubble } from '@/components/whatsapp-bubble'
import type { Birthday, Overview } from '@/lib/api'
import { countdown, dayMonth, joinNames, longDate, number, renderGroupMessage, renderMessage, time, timeAgo } from '@/lib/format'
import { useBridgeAction, useImports, useOverview, useSendPreview, useSettings, useTestBirthday } from '@/lib/queries'

export function DashboardPage() {
  const { data, isLoading } = useOverview()
  if (isLoading || !data) return <DashboardSkeleton />
  const [next, ...rest] = data.birthdays.upcoming
  // People wished together with the next birthday are shown in it, not again below.
  const later = rest.filter(b => !next?.next.groupWith.some(o => o.id === b.id))
  const thisMonth = data.birthdays.upcoming.filter(b => b.next.daysUntil <= 31).length

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold first-letter:uppercase">{longDate(data.now, data.timeZone)}</h1>
        <p className="mt-1 text-muted-foreground">
          {thisMonth === 0 ? 'Aucun anniversaire dans les 30 prochains jours.' : `${thisMonth} anniversaire${thisMonth > 1 ? 's' : ''} dans les 30 prochains jours.`}
        </p>
      </div>

      <Notices data={data} />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        {next ? <NextBirthday birthday={next} data={data} /> : <NoBirthdays />}
        <StatusPanel data={data} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Later birthdays={later} />
        <ImportsChart />
      </div>

      <RecentSends data={data} />
    </div>
  )
}

function Notices({ data }: { data: Overview }) {
  const bridge = useBridgeAction()
  return (
    <>
      {data.whatsapp.state === 'qr' && data.whatsapp.qr && (
        <Card className="border-marigold">
          <CardContent className="flex flex-wrap items-center gap-6">
            <div className="rounded-lg bg-white p-3"><QRCodeSVG value={data.whatsapp.qr} size={180} /></div>
            <div className="max-w-md space-y-2">
              <h2 className="text-xl font-semibold">Reliez WhatsApp</h2>
              <p className="text-muted-foreground">
                Sur votre téléphone : WhatsApp → Réglages → Appareils connectés → Connecter un appareil, puis scannez ce code. Il se renouvelle toutes les 20 secondes.
              </p>
            </div>
          </CardContent>
        </Card>
      )}
      {data.whatsapp.state === 'loading' && (
        <Alert>
          <AlertTitle>Chargement de WhatsApp Web</AlertTitle>
          <AlertDescription><Progress value={data.whatsapp.percent ?? 0} className="mt-2 w-64" /></AlertDescription>
        </Alert>
      )}
      {data.birthdays.simulate && (
        <Alert className="border-marigold/60 bg-marigold-soft">
          <FlaskConical />
          <AlertTitle>Mode simulation activé</AlertTitle>
          <AlertDescription>Les messages d’anniversaire sont enregistrés dans l’historique, mais rien n’est envoyé. <Link className="underline" to="/messages">Désactiver</Link></AlertDescription>
        </Alert>
      )}
      {!data.birthdays.enabled && (
        <Alert>
          <AlertTitle>Les messages automatiques sont désactivés</AlertTitle>
          <AlertDescription><Link className="underline" to="/messages">Les réactiver dans Messages</Link></AlertDescription>
        </Alert>
      )}
      {data.dryRun && (
        <Alert>
          <AlertTitle>Essai à blanc (DRY_RUN)</AlertTitle>
          <AlertDescription>Rien n’est envoyé à Immich ni sur WhatsApp, et les données sont effacées à chaque démarrage.</AlertDescription>
        </Alert>
      )}
      {data.uploads.paused && (
        <Alert>
          <Pause />
          <AlertTitle>Imports en pause</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-2">
            Les nouvelles photos sont gardées en file, sans être envoyées à Immich.
            <Button size="xs" variant="outline" onClick={() => bridge.mutate('resume')}>Reprendre</Button>
          </AlertDescription>
        </Alert>
      )}
    </>
  )
}

function NextBirthday({ birthday, data }: { birthday: Birthday; data: Overview }) {
  const openEditor = useEditor()
  const test = useTestBirthday()
  const testGroup = useSendPreview()
  const { data: settings } = useSettings()
  const { next } = birthday
  const isToday = next.daysUntil === 0
  const sendTime = time(next.sendAt, data.timeZone)
  const grouped = next.groupWith.length > 0
  const names = [birthday.name, ...next.groupWith.map(o => o.name)].sort((a, b) => a.localeCompare(b, 'fr'))
  const text = grouped
    ? renderGroupMessage(settings?.groupTemplates[0] ?? '', names)
    : renderMessage(birthday.message ?? settings?.templates[0] ?? '', { name: birthday.name, age: next.age })
  const sent = birthday.lastSend && birthday.lastSend.year === next.year ? birthday.lastSend : null

  return (
    <Card className={isToday ? 'ring-2 ring-rose/40' : undefined}>
      <CardContent className="flex flex-col gap-6 sm:flex-row">
        <CalendarLeaf day={next.day} month={next.month} today={isToday} />
        <div className="min-w-0 flex-1 space-y-4">
          <div>
            <p className={isToday ? 'font-medium text-rose' : 'text-muted-foreground'}>
              {isToday ? 'C’est aujourd’hui' : `${countdown(next.daysUntil)}, le prochain anniversaire`}
            </p>
            <h2 className="mt-1 text-4xl font-bold leading-tight">{grouped ? joinNames(names) : birthday.name}</h2>
            <p className="mt-1 text-lg text-muted-foreground">
              {grouped
                ? `fêtent leur anniversaire le même jour, un seul message vers ${sendTime} dans le groupe`
                : <>
                  {next.age != null ? `fête ses ${next.age} ans` : 'fête son anniversaire'}
                  , message {next.window.from === next.window.to ? 'à' : 'vers'} {sendTime}{birthday.target === 'private' ? ' en privé' : ' dans le groupe'}
                </>}
            </p>
          </div>
          {sent ? (
            <div className="flex items-center gap-2 text-sm"><SendBadge send={sent} /> {timeAgo(sent.updatedAt, data.now)}</div>
          ) : (
            <WhatsAppBubble className="max-w-lg" text={text} time={sendTime} />
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => openEditor(birthday)}>Modifier</Button>
            <Button variant="ghost" disabled={test.isPending || testGroup.isPending || data.whatsapp.state !== 'ready'}
              onClick={() => (grouped ? testGroup.mutate(text) : test.mutate({ id: birthday.id }))}>
              <SendIcon /> M’envoyer un test
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function NoBirthdays() {
  const openEditor = useEditor()
  return (
    <Card>
      <CardContent>
        <Empty>
          <EmptyHeader>
            <EmptyMedia className="text-5xl">🎂</EmptyMedia>
            <EmptyTitle>Ajoutez le premier anniversaire</EmptyTitle>
            <EmptyDescription>Le pont souhaitera l’anniversaire dans le groupe famille, le jour J, dans la plage d’envoi choisie.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent><Button onClick={() => openEditor()}><Plus /> Ajouter un anniversaire</Button></EmptyContent>
        </Empty>
      </CardContent>
    </Card>
  )
}

function StatusPanel({ data }: { data: Overview }) {
  const { stats } = data.uploads
  const queued = stats.pending + stats.uploaded
  const backfill = data.backfill.complete ? 'Terminé' : data.backfill.run.status === 'running' ? 'En cours' : data.backfill.following ? 'Reprend au démarrage' : 'En attente'
  const rows = [
    {
      label: 'WhatsApp', tone: whatsappTone(data.whatsapp.state),
      value: WHATSAPP_LABELS[data.whatsapp.state], hint: data.whatsapp.me ? `Compte : ${data.whatsapp.me}` : `Depuis ${timeAgo(data.whatsapp.since, data.now)}`,
    },
    {
      label: 'Immich', tone: !data.immich.configured ? 'idle' : data.immich.ok ? 'ok' : 'bad',
      value: !data.immich.configured ? 'Non configuré' : data.immich.ok ? 'Joignable' : 'Injoignable',
      hint: data.immich.error ?? (data.immich.album?.assetCount != null ? `${number(data.immich.album.assetCount)} éléments dans « ${data.immich.albumName} »` : `Album « ${data.immich.albumName} »`),
    },
    {
      label: 'File d’attente', tone: stats.failed ? 'bad' : queued ? 'warn' : 'ok',
      value: queued ? `${number(queued)} en attente` : 'Vide',
      hint: stats.failed ? `${stats.failed} en échec` : data.uploads.lastImport ? `Dernière photo du ${new Date(data.uploads.lastImport * 1000).toLocaleDateString('fr-FR')}` : 'Aucun import encore',
    },
    { label: 'Historique', tone: data.backfill.complete ? 'ok' : 'warn', value: backfill, hint: `${number(stats.done)} photos et vidéos importées` },
  ] as const

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading text-lg">Le pont</CardTitle>
        <CardAction>
          {data.immich.albumUrl && (
            <Button variant="ghost" size="sm" asChild><a href={data.immich.albumUrl} target="_blank" rel="noreferrer">Album <ExternalLink /></a></Button>
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="divide-y">
        {rows.map(row => (
          <Link key={row.label} to="/pont" className="flex items-start gap-3 py-3 first:pt-0 last:pb-0 hover:opacity-80">
            <span className="mt-1.5"><Dot tone={row.tone} /></span>
            <div className="min-w-0 flex-1">
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">{row.label}</span>
                <span className="font-medium">{row.value}</span>
              </div>
              <p className="truncate text-sm text-muted-foreground" title={row.hint}>{row.hint}</p>
            </div>
          </Link>
        ))}
      </CardContent>
    </Card>
  )
}

function Later({ birthdays }: { birthdays: Birthday[] }) {
  const openEditor = useEditor()
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading text-lg">Ensuite</CardTitle>
        <CardAction><Button variant="ghost" size="sm" asChild><Link to="/anniversaires">Tout voir</Link></Button></CardAction>
      </CardHeader>
      <CardContent>
        {birthdays.length === 0 ? (
          <p className="text-muted-foreground">Rien d’autre de prévu pour l’instant.</p>
        ) : (
          <ul className="-mx-2">
            {birthdays.map(b => (
              <li key={b.id}>
                <button onClick={() => openEditor(b)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-accent focus-visible:outline-2">
                  <PersonAvatar name={b.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{b.name}</span>
                    <span className="text-sm text-muted-foreground">
                      {dayMonth(b.next.day, b.next.month)}{b.next.age != null && `, ${b.next.age} ans`}
                      {b.next.groupWith.length > 0 && `, avec ${joinNames(b.next.groupWith.map(o => o.name))}`}
                    </span>
                  </span>
                  <span className="text-sm tabular text-muted-foreground">{countdown(b.next.daysUntil)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

const chartConfig = {
  photos: { label: 'Photos', color: 'var(--chart-1)' },
  videos: { label: 'Vidéos', color: 'var(--chart-2)' },
} satisfies ChartConfig

export function ImportsChart({ months = 12 }: { months?: number }) {
  const { data } = useImports(months)
  const total = data?.reduce((n, m) => n + m.photos + m.videos, 0) ?? 0
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading text-lg">Photos et vidéos du groupe</CardTitle>
        <CardDescription>{number(total)} sur {months} mois, par date d’envoi dans WhatsApp</CardDescription>
      </CardHeader>
      <CardContent>
        {!data ? <Skeleton className="h-56" /> : (
          <ChartContainer config={chartConfig} className="h-56 w-full">
            <BarChart data={data} margin={{ left: -20, right: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} />
              <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={40} />
              <ChartTooltip cursor={{ fill: 'var(--accent)' }} content={<ChartTooltipContent />} />
              <ChartLegend content={<ChartLegendContent />} />
              <Bar dataKey="photos" stackId="a" fill="var(--color-photos)" isAnimationActive={false} />
              <Bar dataKey="videos" stackId="a" fill="var(--color-videos)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
}

function RecentSends({ data }: { data: Overview }) {
  if (!data.recentSends.length) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading text-lg">Derniers messages</CardTitle>
        <CardAction><Button variant="ghost" size="sm" asChild><Link to="/historique">Historique</Link></Button></CardAction>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {collapseSends(data.recentSends).map(({ send, names }) => (
            <li key={send.id} className="flex items-center gap-3 py-2.5">
              <PeopleAvatars names={names} className="size-7 text-xs" />
              <div className="min-w-0 flex-1">
                <p className="truncate"><span className="font-medium">{joinNames(names)}</span> <span className="text-muted-foreground">: {send.text}</span></p>
                <p className="text-xs text-muted-foreground">{KIND_LABELS[send.kind]}, {timeAgo(send.createdAt, data.now)}</p>
              </div>
              <SendBadge send={send} />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-10 w-72" />
      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]"><Skeleton className="h-64" /><Skeleton className="h-64" /></div>
      <div className="grid gap-6 lg:grid-cols-2"><Skeleton className="h-72" /><Skeleton className="h-72" /></div>
    </div>
  )
}
