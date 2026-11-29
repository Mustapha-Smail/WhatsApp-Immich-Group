import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { EmojiPicker } from '@/components/emoji-picker'
import { PhoneInput } from '@/components/phone-input'
import { TimeWindowBar, windowLabel } from '@/components/time-window'
import { WhatsAppBubble } from '@/components/whatsapp-bubble'
import type { Birthday, BirthdayInput } from '@/lib/api'
import { MONTHS, daysInMonth, isLeapYear, joinNames, renderMessage, time } from '@/lib/format'
import { useOverview, useSaveBirthday, useSettings } from '@/lib/queries'

const EMPTY: BirthdayInput = {
  name: '', month: 1, day: 1, year: null, phone: null, target: 'group', sendTime: null, sendTimeEnd: null, message: null, notes: null, enabled: true,
}

type TimeMode = 'shared' | 'window' | 'exact'
const timeModeOf = (b: BirthdayInput): TimeMode => (!b.sendTime ? 'shared' : b.sendTimeEnd ? 'window' : 'exact')

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  birthday?: Birthday | null
}

export function BirthdaySheet({ open, onOpenChange, birthday }: Props) {
  const [form, setForm] = useState<BirthdayInput>(EMPTY)
  const [customMessage, setCustomMessage] = useState(false)
  const save = useSaveBirthday()
  const { data: settings } = useSettings()
  const { data: overview } = useOverview()
  const messageRef = useRef<HTMLTextAreaElement>(null)
  const [phoneValid, setPhoneValid] = useState(true)

  useEffect(() => {
    if (!open) return
    const initial = birthday ? { ...EMPTY, ...birthday } : EMPTY
    setForm(initial)
    setCustomMessage(Boolean(initial.message))
  }, [open, birthday])

  const set = <K extends keyof BirthdayInput>(key: K, value: BirthdayInput[K]) => setForm(f => ({ ...f, [key]: value }))
  const maxDay = daysInMonth(form.month)
  const thisYear = new Date().getFullYear()
  const age = form.year ? (birthday?.next.year ?? thisYear) - form.year : null
  const template = customMessage ? (form.message ?? '') : (settings?.templates[0] ?? '')
  const preview = renderMessage(template, { name: form.name || 'Prénom', age })
  const timeMode = timeModeOf(form)
  const setTimeMode = (mode: TimeMode) => setForm(f => ({
    ...f,
    sendTime: mode === 'shared' ? null : f.sendTime ?? settings?.sendFrom ?? '09:00',
    sendTimeEnd: mode === 'window' ? f.sendTimeEnd ?? settings?.sendTo ?? '11:00' : null,
  }))
  const windowInvalid = timeMode === 'window' && !!form.sendTime && !!form.sendTimeEnd && form.sendTimeEnd < form.sendTime
  // The planned moment is only known for what's saved; changing the window moves it.
  const unchangedTime = birthday && birthday.sendTime === form.sendTime && birthday.sendTimeEnd === form.sendTimeEnd
  const leapWarning = form.month === 2 && form.day === 29 && (form.year == null || isLeapYear(form.year))

  const insert = (snippet: string) => {
    const el = messageRef.current
    const current = form.message ?? ''
    const at = el?.selectionStart ?? current.length
    set('message', current.slice(0, at) + snippet + current.slice(el?.selectionEnd ?? at))
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(at + snippet.length, at + snippet.length)
    })
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const input = { ...form, message: customMessage ? form.message : null, day: Math.min(form.day, maxDay) }
    save.mutate({ id: birthday?.id, input }, { onSuccess: () => onOpenChange(false) })
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg">
        <SheetHeader className="border-b">
          <SheetTitle className="font-heading text-xl">{birthday ? `Modifier ${birthday.name}` : 'Nouvel anniversaire'}</SheetTitle>
          <SheetDescription>Le message part dans le groupe famille le jour J, à un moment choisi au hasard dans la plage d’envoi.</SheetDescription>
        </SheetHeader>

        <form id="birthday-form" onSubmit={submit} className="flex-1 p-4">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="name">Nom</FieldLabel>
              <Input id="name" autoFocus required value={form.name} onChange={e => set('name', e.target.value)} placeholder="Anna Martin" />
              <FieldDescription>Le premier mot sert de prénom dans le message.</FieldDescription>
            </Field>

            <div className="grid grid-cols-[5rem_1fr_6rem] gap-3">
              <Field>
                <FieldLabel>Jour</FieldLabel>
                <Select value={String(Math.min(form.day, maxDay))} onValueChange={v => set('day', Number(v))}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Array.from({ length: maxDay }, (_, i) => <SelectItem key={i} value={String(i + 1)}>{i + 1}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>Mois</FieldLabel>
                <Select value={String(form.month)} onValueChange={v => set('month', Number(v))}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MONTHS.map((m, i) => <SelectItem key={m} value={String(i + 1)} className="capitalize">{m}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="year">Année</FieldLabel>
                <Input id="year" inputMode="numeric" placeholder="1990" value={form.year ?? ''} className="tabular"
                  onChange={e => set('year', e.target.value ? Number(e.target.value.replace(/\D/g, '').slice(0, 4)) : null)} />
              </Field>
            </div>
            {leapWarning && <p className="-mt-3 text-sm text-muted-foreground">Les autres années, le message part le 28 février.</p>}

            <Field>
              <FieldLabel>Où envoyer le message</FieldLabel>
              <ToggleGroup type="single" variant="outline" value={form.target} onValueChange={v => v && set('target', v as BirthdayInput['target'])} className="w-full">
                <ToggleGroupItem value="group" className="flex-1">Groupe famille</ToggleGroupItem>
                <ToggleGroupItem value="private" className="flex-1">Message privé</ToggleGroupItem>
              </ToggleGroup>
            </Field>

            <Field>
              <FieldLabel htmlFor="phone">Téléphone {form.target === 'group' && <span className="font-normal text-muted-foreground">(facultatif)</span>}</FieldLabel>
              <PhoneInput id="phone" value={form.phone} onChange={v => set('phone', v)} onValidityChange={setPhoneValid}
                required={form.target === 'private'} canCheck={overview?.whatsapp.state === 'ready'} />
              <FieldDescription>Nécessaire pour un message privé, et plus tard pour mentionner la personne.</FieldDescription>
            </Field>

            <Field>
              <FieldLabel>Heure d’envoi</FieldLabel>
              <ToggleGroup type="single" variant="outline" value={timeMode} onValueChange={v => v && setTimeMode(v as TimeMode)} className="w-full">
                <ToggleGroupItem value="shared" className="flex-1">Plage commune</ToggleGroupItem>
                <ToggleGroupItem value="window" className="flex-1">Sa plage</ToggleGroupItem>
                <ToggleGroupItem value="exact" className="flex-1">Heure exacte</ToggleGroupItem>
              </ToggleGroup>
              {timeMode === 'shared' && (
                <FieldDescription>Un moment au hasard {windowLabel(settings?.sendFrom ?? '09:00', settings?.sendTo ?? '11:00')}, comme pour tout le monde.</FieldDescription>
              )}
              {timeMode === 'window' && (
                <div className="flex items-center gap-2">
                  <Input type="time" className="w-28 tabular" aria-label="Début" value={form.sendTime ?? ''} onChange={e => e.target.value && set('sendTime', e.target.value)} />
                  <span className="text-muted-foreground">à</span>
                  <Input type="time" className="w-28 tabular" aria-label="Fin" aria-invalid={windowInvalid} value={form.sendTimeEnd ?? ''}
                    onChange={e => e.target.value && set('sendTimeEnd', e.target.value)} />
                </div>
              )}
              {timeMode === 'exact' && (
                <div className="flex items-center gap-2">
                  <Input type="time" className="w-28 tabular" aria-label="Heure exacte" value={form.sendTime ?? ''} onChange={e => e.target.value && set('sendTime', e.target.value)} />
                  <span className="text-sm text-muted-foreground">Par exemple 00:00 pour être le premier.</span>
                </div>
              )}
              {windowInvalid && <p className="text-sm text-destructive">La fin doit suivre le début.</p>}
              {birthday && unchangedTime && birthday.next.window.from !== birthday.next.window.to && overview && (
                <>
                  <TimeWindowBar from={birthday.next.window.from} to={birthday.next.window.to} at={time(birthday.next.sendAt, overview.timeZone)} />
                  <FieldDescription>Cette année, le message partira vers {time(birthday.next.sendAt, overview.timeZone)}.</FieldDescription>
                </>
              )}
            </Field>

            {birthday && birthday.next.groupWith.length > 0 && (
              <p className="rounded-lg border border-marigold/50 bg-marigold-soft px-3 py-2 text-sm">
                Même jour d’anniversaire que {joinNames(birthday.next.groupWith.map(o => o.name))} : un seul message vous souhaitera ensemble, avec les modèles groupés de la page Messages.
                Un message personnalisé, une heure à part ou un message privé le sortent du groupe.
              </p>
            )}

            <Field>
              <FieldLabel>Message</FieldLabel>
              <ToggleGroup type="single" variant="outline" value={customMessage ? 'custom' : 'shared'} className="w-full"
                onValueChange={v => {
                  if (!v) return
                  setCustomMessage(v === 'custom')
                  if (v === 'custom' && !form.message) set('message', settings?.templates[0] ?? '')
                }}>
                <ToggleGroupItem value="shared" className="flex-1">Modèles partagés</ToggleGroupItem>
                <ToggleGroupItem value="custom" className="flex-1">Message personnalisé</ToggleGroupItem>
              </ToggleGroup>
              {customMessage ? (
                <div className="rounded-lg border bg-card focus-within:ring-2 focus-within:ring-ring/40">
                  <Textarea ref={messageRef} rows={4} value={form.message ?? ''} onChange={e => set('message', e.target.value)}
                    className="resize-none border-0 shadow-none focus-visible:ring-0" aria-label="Message personnalisé" />
                  <div className="flex items-center gap-1 border-t px-2 py-1">
                    {['{prenom}', '{age}', '{nom}'].map(p => (
                      <Button key={p} type="button" variant="ghost" size="xs" onClick={() => insert(p)} className="font-mono text-xs">{p}</Button>
                    ))}
                    <span className="flex-1" />
                    <EmojiPicker onPick={insert} />
                  </div>
                </div>
              ) : (
                <FieldDescription>
                  Un des {settings?.templates.length ?? 0} modèles de la page Messages, tiré au hasard chaque année.
                </FieldDescription>
              )}
              {customMessage && /\{age\}/.test(form.message ?? '') && !form.year && (
                <p className="text-sm text-marigold-ink">Sans année de naissance, {'{age}'} sera retiré du message.</p>
              )}
            </Field>

            <div>
              <p className="mb-2 text-sm font-medium">Aperçu{!customMessage && ' (premier modèle)'}</p>
              <WhatsAppBubble text={preview} time={birthday && unchangedTime && overview ? time(birthday.next.sendAt, overview.timeZone) : form.sendTime ?? settings?.sendFrom} />
            </div>

            <Field>
              <FieldLabel htmlFor="notes">Notes</FieldLabel>
              <Textarea id="notes" rows={2} placeholder="Idées cadeau, surnom…" value={form.notes ?? ''} onChange={e => set('notes', e.target.value || null)} />
            </Field>

            <Field orientation="horizontal" className="rounded-lg border p-3">
              <div className="flex-1">
                <FieldLabel htmlFor="enabled">Envoyer automatiquement</FieldLabel>
                <FieldDescription>Désactivez pour garder la date sans envoyer de message.</FieldDescription>
              </div>
              <Switch id="enabled" checked={form.enabled} onCheckedChange={v => set('enabled', v)} />
            </Field>
          </FieldGroup>
        </form>

        <SheetFooter className="sticky bottom-0 flex-row justify-end border-t bg-background">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Annuler</Button>
          <Button type="submit" form="birthday-form" disabled={save.isPending || !phoneValid || windowInvalid}>
            {birthday ? 'Enregistrer' : 'Ajouter'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
