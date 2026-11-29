import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import type { Birthday, BirthdayInput } from '@/lib/api'
import { dayMonth } from '@/lib/format'
import { formatInternational, toInternational } from '@/lib/phone'
import { useImportBirthdays } from '@/lib/queries'

const HEADER = 'Nom;Date;Téléphone;Notes'

interface Row { line: number; input?: Partial<BirthdayInput>; error?: string }

/** One person per line: Nom;Date;Téléphone;Notes, the date as JJ/MM or JJ/MM/AAAA. Commas or tabs also work. */
export function parseCsv(text: string): Row[] {
  const lines = text.split(/\r?\n/)
  const rows: Row[] = []
  lines.forEach((raw, index) => {
    const line = raw.trim()
    if (!line) return
    const separator = line.includes(';') ? ';' : line.includes('\t') ? '\t' : ','
    const [name = '', date = '', phone = '', ...notes] = line.split(separator).map(cell => cell.trim().replace(/^"|"$/g, ''))
    if (index === 0 && /^nom$/i.test(name)) return
    const match = date.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}))?$/)
    if (!name) return rows.push({ line: index + 1, error: 'nom manquant' })
    if (!match) return rows.push({ line: index + 1, error: `date « ${date} » illisible (attendu JJ/MM ou JJ/MM/AAAA)` })
    // Numbers without a country code (06…) are read as French.
    const international = phone ? toInternational(phone, 'FR') : null
    if (phone && !international) return rows.push({ line: index + 1, error: `numéro « ${phone} » illisible` })
    rows.push({
      line: index + 1,
      input: {
        name, day: Number(match[1]), month: Number(match[2]), year: match[3] ? Number(match[3]) : null,
        phone: international, notes: notes.join(separator).trim() || null, target: 'group', enabled: true,
      },
    })
  })
  return rows
}

export function exportCsv(birthdays: Birthday[]) {
  const cell = (value: string | null) => (value ?? '').replaceAll(';', ',').replaceAll('\n', ' ')
  const lines = birthdays.map(b => [
    cell(b.name), `${String(b.day).padStart(2, '0')}/${String(b.month).padStart(2, '0')}${b.year ? `/${b.year}` : ''}`, cell(b.phone), cell(b.notes),
  ].join(';'))
  const blob = new Blob([`﻿${[HEADER, ...lines].join('\n')}\n`], { type: 'text/csv;charset=utf-8' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'anniversaires-famille.csv'
  link.click()
  URL.revokeObjectURL(link.href)
}

export function ImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [text, setText] = useState('')
  const rows = useMemo(() => parseCsv(text), [text])
  const errors = rows.filter(r => r.error)
  const valid = rows.filter(r => r.input)
  const importer = useImportBirthdays()

  const onFile = async (file?: File) => {
    if (file) setText(await file.text())
  }

  const submit = () => importer.mutate(valid.map(r => r.input!), {
    onSuccess: () => {
      setText('')
      onOpenChange(false)
    },
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-heading">Importer des anniversaires</DialogTitle>
          <DialogDescription>
            Une personne par ligne : <code className="rounded bg-muted px-1">Nom;Date;Téléphone;Notes</code>. La date s’écrit 12/03 ou 12/03/1990, le reste est facultatif. Un numéro sans indicatif (06…) est lu comme français.
          </DialogDescription>
        </DialogHeader>
        <Textarea rows={8} value={text} onChange={e => setText(e.target.value)} className="font-mono text-sm"
          placeholder={'Anna Martin;12/03/1990;+33 6 12 34 56 78\nPaul;05/07'} aria-label="Lignes à importer" />
        <div className="flex items-center justify-between gap-2 text-sm">
          <label className="cursor-pointer text-primary underline-offset-4 hover:underline">
            Choisir un fichier CSV
            <input type="file" accept=".csv,text/csv,text/plain" className="sr-only" onChange={e => onFile(e.target.files?.[0])} />
          </label>
          {rows.length > 0 && <span className="text-muted-foreground">{valid.length} prête{valid.length > 1 ? 's' : ''}{errors.length > 0 && `, ${errors.length} à corriger`}</span>}
        </div>
        {valid.length > 0 && (
          <ul className="max-h-40 overflow-y-auto rounded-md border text-sm">
            {valid.map(r => (
              <li key={r.line} className="flex justify-between border-b px-3 py-1.5 last:border-0">
                <span>{r.input!.name}{r.input!.phone && <span className="ml-2 tabular text-muted-foreground">{formatInternational(r.input!.phone)}</span>}</span>
                <span className="text-muted-foreground">{dayMonth(r.input!.day!, r.input!.month!)}{r.input!.year && ` ${r.input!.year}`}</span>
              </li>
            ))}
          </ul>
        )}
        {errors.length > 0 && (
          <ul className="space-y-0.5 text-sm text-destructive">
            {errors.map(r => <li key={r.line}>Ligne {r.line} : {r.error}</li>)}
          </ul>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Annuler</Button>
          <Button disabled={!valid.length || errors.length > 0 || importer.isPending} onClick={submit}>
            Importer {valid.length || ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
