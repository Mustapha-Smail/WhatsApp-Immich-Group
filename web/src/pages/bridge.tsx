import { useState } from 'react'
import { ExternalLink, History, Pause, Play, RefreshCw, RotateCw } from 'lucide-react'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { PageHeader } from '@/components/page'
import { Dot, WHATSAPP_LABELS, whatsappTone } from '@/components/status'
import { ImportsChart } from '@/pages/dashboard'
import { dateTime, number, timeAgo } from '@/lib/format'
import { useBridgeAction, useOverview } from '@/lib/queries'

export function BridgePage() {
  const { data } = useOverview()
  const action = useBridgeAction()
  const [months, setMonths] = useState(12)
  if (!data) return <Skeleton className="h-[32rem]" />
  const { stats, paused } = data.uploads

  const counters = [
    { label: 'Importées', value: stats.done, hint: 'dans Immich et dans l’album' },
    { label: 'En attente', value: stats.pending, hint: 'téléchargées, pas encore envoyées' },
    { label: 'Dans Immich', value: stats.uploaded, hint: 'reste à ajouter à l’album' },
    { label: 'En échec', value: stats.failed, hint: 'après plusieurs tentatives', bad: stats.failed > 0 },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pont WhatsApp → Immich"
        description={`Chaque photo et vidéo du groupe est copiée dans l’album « ${data.immich.albumName} ». Démarré ${timeAgo(data.startedAt, data.now)}.`}
        actions={<>
          {paused
            ? <Button onClick={() => action.mutate('resume')}><Play /> Reprendre les imports</Button>
            : <Button variant="outline" onClick={() => action.mutate('pause')}><Pause /> Mettre en pause</Button>}
          {data.immich.albumUrl && <Button variant="outline" asChild><a href={data.immich.albumUrl} target="_blank" rel="noreferrer">Ouvrir l’album <ExternalLink /></a></Button>}
        </>}
      />

      <Card className="py-0">
        <div className="grid divide-y sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
          {counters.map(c => (
            <div key={c.label} className="p-5">
              <p className="text-muted-foreground">{c.label}</p>
              <p className={`mt-1 font-heading text-3xl font-bold tabular ${c.bad ? 'text-destructive' : ''}`}>{number(c.value)}</p>
              <p className="text-sm text-muted-foreground">{c.hint}</p>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="font-heading text-lg">Connexions</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-start gap-3">
              <span className="mt-1.5"><Dot tone={whatsappTone(data.whatsapp.state)} /></span>
              <div className="flex-1">
                <p className="font-medium">WhatsApp : {WHATSAPP_LABELS[data.whatsapp.state].toLowerCase()}</p>
                <p className="text-sm text-muted-foreground">
                  {data.whatsapp.me && `Compte ${data.whatsapp.me}, `}depuis {timeAgo(data.whatsapp.since, data.now)}
                  {!data.groupConfigured && '. Aucun groupe configuré (WHATSAPP_GROUP_ID).'}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="mt-1.5"><Dot tone={!data.immich.configured ? 'idle' : data.immich.ok ? 'ok' : 'bad'} /></span>
              <div className="flex-1">
                <p className="font-medium">Immich : {data.immich.ok ? 'joignable' : data.immich.configured ? 'injoignable' : 'non configuré'}</p>
                <p className="text-sm text-muted-foreground">
                  {data.immich.error ?? (data.immich.album?.assetCount != null ? `${number(data.immich.album.assetCount)} éléments dans l’album` : 'L’album sera créé au premier import')}
                  , vérifié {timeAgo(data.immich.checkedAt, data.now)}
                </p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => action.mutate('checkImmich')} disabled={action.isPending}><RefreshCw /> Vérifier</Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-heading text-lg">Historique du groupe</CardTitle>
            <CardDescription>
              {data.backfill.complete
                ? 'Tout l’historique disponible a été importé.'
                : data.backfill.run.status === 'running'
                  ? 'Le pont suit la synchronisation de l’historique depuis votre téléphone.'
                  : 'L’import de l’historique reprendra au prochain démarrage.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <AlertDialog>
              <AlertDialogTrigger asChild><Button variant="outline"><History /> Relire l’historique</Button></AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Relire l’historique au prochain démarrage ?</AlertDialogTitle>
                  <AlertDialogDescription>Le pont parcourt à nouveau tout le groupe au prochain redémarrage. Les photos déjà importées sont ignorées.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Annuler</AlertDialogCancel>
                  <AlertDialogAction onClick={() => action.mutate('rescan')}>Relire l’historique</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <Button variant="outline" disabled={!stats.failed || action.isPending} onClick={() => action.mutate('retryFailed')}>
              <RotateCw /> Relancer les échecs{stats.failed > 0 && ` (${stats.failed})`}
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-3">
        <div className="flex justify-end">
          <ToggleGroup type="single" variant="outline" size="sm" value={String(months)} onValueChange={v => v && setMonths(Number(v))} aria-label="Période">
            <ToggleGroupItem value="12">12 mois</ToggleGroupItem>
            <ToggleGroupItem value="36">3 ans</ToggleGroupItem>
            <ToggleGroupItem value="120">10 ans</ToggleGroupItem>
          </ToggleGroup>
        </div>
        <ImportsChart months={months} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="font-heading text-lg">Erreurs récentes</CardTitle>
          <CardAction>{stats.failed > 0 && <Button size="sm" variant="ghost" onClick={() => action.mutate('retryFailed')}>Tout relancer</Button>}</CardAction>
        </CardHeader>
        <CardContent>
          {!data.uploads.recentErrors.length ? <p className="text-muted-foreground">Aucune erreur.</p> : (
            <ul className="divide-y">
              {data.uploads.recentErrors.map(e => (
                <li key={e.id} className="py-2.5">
                  <p className="text-sm">{e.error}</p>
                  <p className="text-xs text-muted-foreground">
                    Photo du {dateTime(e.takenAt * 1000)}, {e.attempts} tentative{e.attempts > 1 ? 's' : ''}, {e.status === 'failed' ? 'abandonnée' : 'sera réessayée'}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
