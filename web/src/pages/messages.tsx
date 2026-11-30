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
import type { Birthday } from '@/lib/api'
import { joinNames, renderGroupMessage, renderMessage } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useBirthdays, useOverview, useSaveSettings, useSendPreview, useSettings } from '@/lib/queries'

type ListKind = 'single' | 'group'

const SAMPLE_PERSON = { id: 'sample', label: 'Exemple : Anna, 36 ans', name: 'Anna Martin', age: 36 as number | null }
const SAMPLE_GROUP = { id: 'sample', label: 'Exemple : Anna et Paul', names: ['Anna Martin', 'Paul Durand'] }

/** Same-day groups among the family, as they'll be wished this year. */
function sameDayGroups(birthdays: Birthday[]) {
  const seen = new Set<string>()
  const groups: Array<{ id: string; label: string; names: string[] }> = []
  for (const b of birthdays) {
    if (!b.next.groupWith.length) continue
    const names = [b.name, ...b.next.groupWith.map(o => o.name)].sort((x, y) => x.localeCompare(y, 'fr'))
    const id = names.join('|')
    if (seen.has(id)) continue
    seen.add(id)
    groups.push({ id, label: joinNames(names), names })
  }
  return groups
}

export function MessagesPage() {
  const { data: settings } = useSettings()
  const { data: birthdays } = useBirthdays()
  const { data: overview } = useOverview()
  const save = useSaveSettings()
  const sendPreview = useSendPreview()
  const [templates, setTemplates] = useState<string[]>([])
  const [groupTemplates, setGroupTemplates] = useState<string[]>([])
  const [sendFrom, setSendFrom] = useState('09:00')
  const [sendTo, setSendTo] = useState('11:00')
  const [selected, setSelected] = useState<{ list: ListKind; index: number }>({ list: 'single', index: 0 })
  const [person, setPerson] = useState('sample')
  const [group, setGroup] = useState('sample')

  const reset = () => {
    if (!settings) return
    setTemplates(settings.templates)
    setGroupTemplates(settings.groupTemplates)
    setSendFrom(settings.sendFrom)
    setSendTo(settings.sendTo)
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(reset, [settings])

  if (!settings) return <Skeleton className="h-[32rem]" />

  const windowInvalid = sendTo < sendFrom
  const dirty = sendFrom !== settings.sendFrom || sendTo !== settings.sendTo
    || JSON.stringify(templates) !== JSON.stringify(settings.templates)
    || JSON.stringify(groupTemplates) !== JSON.stringify(settings.groupTemplates)

  const people = [SAMPLE_PERSON, ...(birthdays ?? []).map(b => ({
    id: String(b.id), label: `${b.name}${b.next.age != null ? `, ${b.next.age} ans` : ''}`, name: b.name, age: b.next.age,
  }))]
  const groups = [SAMPLE_GROUP, ...sameDayGroups(birthdays ?? [])]
  const isGroup = selected.list === 'group'
  const who = people.find(p => p.id === person) ?? SAMPLE_PERSON
  const together = groups.find(g => g.id === group) ?? SAMPLE_GROUP
  const preview = isGroup
    ? renderGroupMessage(groupTemplates[selected.index] ?? '', together.names)
    : renderMessage(templates[selected.index] ?? '', who)

  const toggle = (key: 'enabled' | 'simulate' | 'groupSameDay', value: boolean) => save.mutate({ [key]: value }, {
    onSuccess: () => toast.success({
      enabled: value ? 'Messages automatiques activés' : 'Messages automatiques désactivés',
      simulate: value ? 'Mode simulation activé' : 'Mode simulation désactivé : les messages partiront pour de vrai',
      groupSameDay: value ? 'Un seul message pour les anniversaires du même jour' : 'Un message par personne, même le même jour',
    }[key]),
  })
  const submit = () => save.mutate(
    { templates: templates.filter(t => t.trim()), groupTemplates: groupTemplates.filter(t => t.trim()), sendFrom, sendTo },
    { onSuccess: () => toast.success('Messages enregistrés') },
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Messages"
        description="Ce que le pont écrit dans le groupe, et quand. Chaque année, un modèle est tiré au hasard, sauf pour les personnes qui ont un message personnalisé."
        actions={dirty && <>
          <Button variant="outline" onClick={reset}>Annuler</Button>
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
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="font-heading text-lg">Modèles</CardTitle>
              <CardDescription>
                <code>{'{prenom}'}</code> devient le prénom, <code>{'{age}'}</code> l’âge atteint (retiré si l’année de naissance est inconnue), <code>{'{nom}'}</code> le nom complet.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <TemplateList
                templates={templates} onChange={setTemplates} placeholders={['{prenom}', '{age}', '{nom}']}
                selected={selected.list === 'single' ? selected.index : null} onSelect={index => setSelected({ list: 'single', index })}
                newTemplate="Joyeux anniversaire {prenom} ! " defaults={settings.defaults.templates}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <Field orientation="horizontal">
                <div className="flex-1">
                  <CardTitle className="font-heading text-lg">Anniversaires le même jour</CardTitle>
                  <CardDescription className="mt-1.5">
                    Quand plusieurs personnes sont nées le même jour, un seul message les souhaite ensemble, au même moment.
                    Les personnes qui ont un message personnalisé, leur propre heure ou un message privé gardent leur message à part.
                  </CardDescription>
                </div>
                <Switch checked={settings.groupSameDay} onCheckedChange={v => toggle('groupSameDay', v)} aria-label="Un seul message pour les anniversaires du même jour" />
              </Field>
            </CardHeader>
            {settings.groupSameDay && (
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  <code>{'{prenoms}'}</code> devient « Anna et Paul » ou « Anna, Paul et Léa », <code>{'{noms}'}</code> les noms complets.
                </p>
                <TemplateList
                  templates={groupTemplates} onChange={setGroupTemplates} placeholders={['{prenoms}', '{noms}']}
                  selected={selected.list === 'group' ? selected.index : null} onSelect={index => setSelected({ list: 'group', index })}
                  newTemplate="Joyeux anniversaire à {prenoms} ! " defaults={settings.defaults.groupTemplates}
                />
              </CardContent>
            )}
          </Card>
        </div>

        <Card className="h-fit xl:sticky xl:top-20">
          <CardHeader>
            <CardTitle className="font-heading text-lg">Aperçu</CardTitle>
            <CardDescription>
              {isGroup ? 'Modèle groupé' : 'Modèle'} {selected.index + 1}, tel qu’il apparaîtra dans le groupe.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {isGroup ? (
              <Select value={group} onValueChange={setGroup}>
                <SelectTrigger className="w-full" aria-label="Personnes pour l’aperçu"><SelectValue /></SelectTrigger>
                <SelectContent>{groups.map(g => <SelectItem key={g.id} value={g.id}>{g.label}</SelectItem>)}</SelectContent>
              </Select>
            ) : (
              <Select value={person} onValueChange={setPerson}>
                <SelectTrigger className="w-full" aria-label="Personne pour l’aperçu"><SelectValue /></SelectTrigger>
                <SelectContent>{people.map(p => <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>)}</SelectContent>
              </Select>
            )}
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

interface TemplateListProps {
  templates: string[]
  onChange: (templates: string[]) => void
  placeholders: string[]
  selected: number | null
  onSelect: (index: number) => void
  newTemplate: string
  defaults: string[]
}

/** Editable list of message templates, with placeholder chips and emoji. */
function TemplateList({ templates, onChange, placeholders, selected, onSelect, newTemplate, defaults }: TemplateListProps) {
  const refs = useRef<(HTMLTextAreaElement | null)[]>([])
  const update = (index: number, value: string) => onChange(templates.map((t, i) => (i === index ? value : t)))
  const insert = (index: number, snippet: string) => {
    const el = refs.current[index]
    const current = templates[index]
    const at = el?.selectionStart ?? current.length
    update(index, current.slice(0, at) + snippet + current.slice(el?.selectionEnd ?? at))
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + snippet.length, at + snippet.length) })
  }

  return (
    <div className="space-y-3">
      {templates.map((template, index) => (
        <div key={index} onFocus={() => onSelect(index)}
          className={cn('rounded-lg border bg-card transition-shadow', selected === index && 'ring-2 ring-marigold/50')}>
          <Textarea ref={el => { refs.current[index] = el }} rows={3} value={template} onChange={e => update(index, e.target.value)}
            className="resize-none border-0 shadow-none focus-visible:ring-0" aria-label={`Modèle ${index + 1}`} />
          <div className="flex items-center gap-1 border-t px-2 py-1">
            {placeholders.map(p => (
              <Button key={p} variant="ghost" size="xs" className="font-mono text-xs" onClick={() => insert(index, p)}>{p}</Button>
            ))}
            <span className="flex-1" />
            <EmojiPicker onPick={e => insert(index, e)} />
            <Button variant="ghost" size="icon-sm" aria-label={`Supprimer le modèle ${index + 1}`} disabled={templates.length === 1}
              onClick={() => { onChange(templates.filter((_, i) => i !== index)); onSelect(0) }}>
              <Trash2 />
            </Button>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => { onChange([...templates, newTemplate]); onSelect(templates.length) }}>
          <Plus /> Ajouter un modèle
        </Button>
        <Button variant="ghost" onClick={() => onChange(defaults)}><RotateCcw /> Modèles d’origine</Button>
      </div>
    </div>
  )
}
