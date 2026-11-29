import { useEffect, useRef, useState } from 'react'
import { Plus, RotateCcw, Send as SendIcon, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { EmojiPicker } from '@/components/emoji-picker'
import { PageHeader } from '@/components/page'
import { TimeWindowBar } from '@/components/time-window'
import { WhatsAppBubble } from '@/components/whatsapp-bubble'
import { renderMessage } from '@/lib/format'
import { useBirthdays, useOverview, useSaveSettings, useSendPreview, useSettings } from '@/lib/queries'

const SAMPLE = { id: 'sample', name: 'Anna Martin', age: 36 as number | null }

export function MessagesPage() {
  const { data: settings } = useSettings()
  const { data: birthdays } = useBirthdays()
  const { data: overview } = useOverview()
  const save = useSaveSettings()
  const sendPreview = useSendPreview()
  const [templates, setTemplates] = useState<string[]>([])
  const [sendFrom, setSendFrom] = useState('09:00')
  const [sendTo, setSendTo] = useState('11:00')
  const [selected, setSelected] = useState(0)
  const [person, setPerson] = useState('sample')
  const refs = useRef<(HTMLTextAreaElement | null)[]>([])

  useEffect(() => {
    if (!settings) return
    setTemplates(settings.templates)
    setSendFrom(settings.sendFrom)
    setSendTo(settings.sendTo)
  }, [settings])

  if (!settings) return <Skeleton className="h-[32rem]" />

  const windowInvalid = sendTo < sendFrom
  const dirty = sendFrom !== settings.sendFrom || sendTo !== settings.sendTo || JSON.stringify(templates) !== JSON.stringify(settings.templates)
  const people = [SAMPLE, ...(birthdays ?? []).map(b => ({ id: String(b.id), name: b.name, age: b.next.age }))]
  const who = people.find(p => p.id === person) ?? SAMPLE
  const preview = renderMessage(templates[selected] ?? '', who)

  const update = (index: number, value: string) => setTemplates(ts => ts.map((t, i) => (i === index ? value : t)))
  const insert = (index: number, snippet: string) => {
    const el = refs.current[index]
    const current = templates[index]
    const at = el?.selectionStart ?? current.length
    update(index, current.slice(0, at) + snippet + current.slice(el?.selectionEnd ?? at))
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + snippet.length, at + snippet.length) })
  }
  const toggle = (key: 'enabled' | 'simulate', value: boolean) => save.mutate({ [key]: value }, {
    onSuccess: () => toast.success(key === 'enabled'
      ? (value ? 'Messages automatiques activés' : 'Messages automatiques désactivés')
      : (value ? 'Mode simulation activé' : 'Mode simulation désactivé : les messages partiront pour de vrai')),
  })
  const submit = () => save.mutate({ templates: templates.filter(t => t.trim()), sendFrom, sendTo }, { onSuccess: () => toast.success('Messages enregistrés') })

  return (
    <div className="space-y-6">
      <PageHeader
        title="Messages"
        description="Ce que le pont écrit dans le groupe, et quand. Chaque année, un modèle est tiré au hasard, sauf pour les personnes qui ont un message personnalisé."
        actions={dirty && <>
          <Button variant="outline" onClick={() => { setTemplates(settings.templates); setSendFrom(settings.sendFrom); setSendTo(settings.sendTo) }}>Annuler</Button>
          <Button onClick={submit} disabled={save.isPending || windowInvalid}>Enregistrer</Button>
        </>}
      />

      <Card>
        <CardHeader>
          <CardTitle className="font-heading text-lg">Envoi automatique</CardTitle>
          <CardDescription>Heures exprimées dans le fuseau {settings.timeZone}.</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="gap-0 divide-y">
            <Field orientation="horizontal" className="py-4 first:pt-0">
              <div className="flex-1">
                <FieldLabel htmlFor="enabled">Souhaiter les anniversaires</FieldLabel>
                <FieldDescription>Interrupteur général : désactivé, aucun message ne part.</FieldDescription>
              </div>
              <Switch id="enabled" checked={settings.enabled} onCheckedChange={v => toggle('enabled', v)} />
            </Field>
            <Field orientation="horizontal" className="py-4">
              <div className="flex-1">
                <FieldLabel htmlFor="simulate">Mode simulation</FieldLabel>
                <FieldDescription>Les messages du jour sont notés dans l’historique sans être envoyés. Si vous le désactivez le jour même, le vrai message part quand même.</FieldDescription>
              </div>
              <Switch id="simulate" checked={settings.simulate} onCheckedChange={v => toggle('simulate', v)} />
            </Field>
            <Field className="py-4 last:pb-0">
              <div className="flex flex-wrap items-start gap-4">
                <div className="min-w-64 flex-1">
                  <FieldLabel htmlFor="send-from">Plage d’envoi</FieldLabel>
                  <FieldDescription>
                    Chaque message part à un moment tiré au hasard dans cette plage, différent pour chaque personne et chaque année, pour ne pas arriver comme une horloge.
                    Si le pont était arrêté, il rattrape l’envoi plus tard dans la journée, jamais le lendemain.
                  </FieldDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Input id="send-from" type="time" className="w-28 tabular" value={sendFrom} aria-label="Début de la plage"
                    onChange={e => e.target.value && setSendFrom(e.target.value)} />
                  <span className="text-muted-foreground">à</span>
                  <Input type="time" className="w-28 tabular" value={sendTo} aria-label="Fin de la plage" aria-invalid={windowInvalid}
                    onChange={e => e.target.value && setSendTo(e.target.value)} />
                </div>
              </div>
              <TimeWindowBar from={sendFrom} to={windowInvalid ? sendFrom : sendTo} className="max-w-xl" />
              {windowInvalid && <p className="text-sm text-destructive">La fin de la plage doit suivre son début.</p>}
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <Card>
          <CardHeader>
            <CardTitle className="font-heading text-lg">Modèles</CardTitle>
            <CardDescription>
              <code>{'{prenom}'}</code> devient le prénom, <code>{'{age}'}</code> l’âge atteint (retiré si l’année de naissance est inconnue), <code>{'{nom}'}</code> le nom complet.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {templates.map((template, index) => (
              <div key={index} onFocus={() => setSelected(index)}
                className={`rounded-lg border bg-card transition-shadow ${selected === index ? 'ring-2 ring-marigold/50' : ''}`}>
                <Textarea ref={el => { refs.current[index] = el }} rows={3} value={template} onChange={e => update(index, e.target.value)}
                  className="resize-none border-0 shadow-none focus-visible:ring-0" aria-label={`Modèle ${index + 1}`} />
                <div className="flex items-center gap-1 border-t px-2 py-1">
                  {['{prenom}', '{age}', '{nom}'].map(p => (
                    <Button key={p} variant="ghost" size="xs" className="font-mono text-xs" onClick={() => insert(index, p)}>{p}</Button>
                  ))}
                  <span className="flex-1" />
                  <EmojiPicker onPick={e => insert(index, e)} />
                  <Button variant="ghost" size="icon-sm" aria-label={`Supprimer le modèle ${index + 1}`} disabled={templates.length === 1}
                    onClick={() => { setTemplates(ts => ts.filter((_, i) => i !== index)); setSelected(0) }}>
                    <Trash2 />
                  </Button>
                </div>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => { setTemplates(ts => [...ts, 'Joyeux anniversaire {prenom} ! ']); setSelected(templates.length) }}>
                <Plus /> Ajouter un modèle
              </Button>
              <Button variant="ghost" onClick={() => setTemplates(settings.defaults.templates)}><RotateCcw /> Modèles d’origine</Button>
            </div>
          </CardContent>
        </Card>

        <Card className="h-fit xl:sticky xl:top-20">
          <CardHeader>
            <CardTitle className="font-heading text-lg">Aperçu</CardTitle>
            <CardDescription>Modèle {selected + 1}, tel qu’il apparaîtra dans le groupe.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Select value={person} onValueChange={setPerson}>
              <SelectTrigger className="w-full" aria-label="Personne pour l’aperçu"><SelectValue /></SelectTrigger>
              <SelectContent>
                {people.map(p => <SelectItem key={p.id} value={p.id}>{p.id === 'sample' ? 'Exemple : Anna, 36 ans' : `${p.name}${p.age != null ? `, ${p.age} ans` : ''}`}</SelectItem>)}
              </SelectContent>
            </Select>
            <WhatsAppBubble text={preview} time={sendFrom} />
            <Button variant="outline" className="w-full" disabled={!preview || sendPreview.isPending || overview?.whatsapp.state !== 'ready'} onClick={() => sendPreview.mutate(preview)}>
              <SendIcon /> M’envoyer cet aperçu
            </Button>
            <p className="text-xs text-muted-foreground">L’aperçu arrive dans votre discussion « Moi » sur WhatsApp, pas dans le groupe.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
