import { useEffect, useState } from 'react'
import { Check, ChevronsUpDown, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from '@/components/ui/command'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { api } from '@/lib/api'
import { COUNTRIES, TOP_COUNTRIES, countryByIso, formatInternational, splitInternational, toInternational, type Country } from '@/lib/phone'
import { cn } from '@/lib/utils'

interface Props {
  id?: string
  /** International format (+33612345678), or null when empty. */
  value: string | null
  onChange: (value: string | null) => void
  /** Whether the typed text can be read as a number; the parent blocks saving otherwise. */
  onValidityChange?: (valid: boolean) => void
  required?: boolean
  canCheck?: boolean
}

type Check = { state: 'idle' } | { state: 'checking' } | { state: 'done'; onWhatsApp: boolean | null } | { state: 'error'; message: string }

export function PhoneInput({ id, value, onChange, onValidityChange, required, canCheck = true }: Props) {
  const initial = splitInternational(value)
  const [iso, setIso] = useState(initial.iso)
  const [national, setNational] = useState(initial.national)
  const [open, setOpen] = useState(false)
  const [check, setCheck] = useState<Check>({ state: 'idle' })

  // Re-sync when the parent loads another person.
  useEffect(() => {
    if (value === toInternational(national, iso)) return
    const next = splitInternational(value)
    setIso(next.iso)
    setNational(next.national)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  const international = toInternational(national, iso)
  const invalid = national.trim() !== '' && !international
  useEffect(() => onValidityChange?.(!invalid), [invalid, onValidityChange])

  const update = (nextNational: string, nextIso: string) => {
    setNational(nextNational)
    setIso(nextIso)
    setCheck({ state: 'idle' })
    // A number pasted with its code picks the country itself.
    const typed = nextNational.trim()
    if (typed.startsWith('+') || typed.startsWith('00')) {
      const result = toInternational(typed, nextIso)
      if (result) {
        const split = splitInternational(result)
        setIso(split.iso)
        setNational(split.national)
      }
      onChange(result)
      return
    }
    onChange(toInternational(nextNational, nextIso))
  }

  const verify = async () => {
    if (!international) return
    setCheck({ state: 'checking' })
    try {
      const { onWhatsApp } = await api.checkPhone(international)
      setCheck({ state: 'done', onWhatsApp })
    } catch (err) {
      setCheck({ state: 'error', message: (err as Error).message })
    }
  }

  const country = countryByIso(iso)
  const top = TOP_COUNTRIES.map(countryByIso)
  const others = COUNTRIES.filter(c => !TOP_COUNTRIES.includes(c.iso as never))
  const item = (c: Country) => (
    <CommandItem key={c.iso} value={`${c.name} ${c.iso} +${c.dial}`} onSelect={() => { update(national, c.iso); setOpen(false) }}>
      <span className="text-lg leading-none">{c.flag}</span>
      <span className="flex-1 truncate">{c.name}</span>
      <span className="tabular text-muted-foreground">+{c.dial}</span>
      <Check className={cn('size-4', c.iso === iso ? 'opacity-100' : 'opacity-0')} />
    </CommandItem>
  )

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Popover open={open} onOpenChange={setOpen} modal>
          <PopoverTrigger asChild>
            <Button type="button" variant="outline" role="combobox" aria-expanded={open} aria-label={`Indicatif : ${country.name} +${country.dial}`} className="w-28 shrink-0 justify-between px-2.5">
              <span className="flex items-center gap-1.5"><span className="text-lg leading-none">{country.flag}</span><span className="tabular">+{country.dial}</span></span>
              <ChevronsUpDown className="opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-72 p-0" align="start">
            <Command>
              <CommandInput placeholder="Pays ou indicatif…" />
              <CommandList className="max-h-72">
                <CommandEmpty>Aucun pays.</CommandEmpty>
                <CommandGroup heading="Fréquents">{top.map(item)}</CommandGroup>
                <CommandSeparator />
                <CommandGroup heading="Tous les pays">{others.map(item)}</CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        <Input id={id} type="tel" inputMode="tel" autoComplete="tel-national" placeholder={iso === 'FR' ? '06 12 34 56 78' : 'Numéro'}
          value={national} required={required} aria-invalid={invalid} onChange={e => update(e.target.value, iso)} />
      </div>
      {(international || invalid) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {invalid ? <span className="text-destructive">Numéro incomplet ou invalide</span> : (
            <>
              <span className="tabular text-muted-foreground">{formatInternational(international)}</span>
              {canCheck && check.state !== 'done' && (
                <Button type="button" variant="link" size="xs" className="h-auto p-0" disabled={check.state === 'checking'} onClick={verify}>
                  {check.state === 'checking' && <Loader2 className="animate-spin" />} Vérifier sur WhatsApp
                </Button>
              )}
              {check.state === 'done' && (check.onWhatsApp === false
                ? <span className="text-destructive">Ce numéro n’a pas de compte WhatsApp</span>
                : <span className="text-teal">Sur WhatsApp ✓</span>)}
              {check.state === 'error' && <span className="text-destructive">{check.message}</span>}
            </>
          )}
        </div>
      )}
    </div>
  )
}
