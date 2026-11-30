// Keep renderMessage in step with src/domain/birthdays.js on the server.

export const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
export const MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? ''
}

export function renderMessage(template: string, { name, age }: { name: string; age: number | null }) {
  let text = template
  if (age == null) text = text.replace(/\s*\{age\}(\s*ans)?/g, '')
  return text.replaceAll('{prenom}', firstName(name)).replaceAll('{nom}', name.trim()).replaceAll('{age}', String(age)).trim()
}

export function dayMonth(day: number, month: number) {
  return `${day === 1 ? '1er' : day} ${MONTHS[month - 1]}`
}

export function countdown(days: number) {
  if (days === 0) return "Aujourd'hui"
  if (days === 1) return 'Demain'
  if (days < 7) return `Dans ${days} jours`
  if (days < 60) return `Dans ${Math.round(days / 7) === 1 ? '1 semaine' : `${Math.round(days / 7)} semaines`}`
  return `Dans ${Math.round(days / 30.4)} mois`
}

const relative = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' })

export function timeAgo(ms: number, now = Date.now()) {
  const seconds = Math.round((ms - now) / 1000)
  const abs = Math.abs(seconds)
  if (abs < 60) return relative.format(seconds, 'second')
  if (abs < 3600) return relative.format(Math.round(seconds / 60), 'minute')
  if (abs < 86400) return relative.format(Math.round(seconds / 3600), 'hour')
  if (abs < 86400 * 30) return relative.format(Math.round(seconds / 86400), 'day')
  return dateTime(ms)
}

export function dateTime(ms: number, timeZone?: string) {
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(ms)
}

export function longDate(ms: number, timeZone?: string) {
  return new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone }).format(ms)
}

export function time(ms: number, timeZone?: string) {
  return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone }).format(ms)
}

export function number(n: number) {
  return new Intl.NumberFormat('fr-FR').format(n)
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

/** A stable, soft hue per person, so the same face always gets the same colour. */
export function hueFor(name: string) {
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return hash % 360
}

export function chatLabel(chatId: string) {
  if (chatId.endsWith('@g.us')) return 'Groupe famille'
  if (chatId === 'dry-run:self' || chatId.endsWith('@lid')) return 'Moi'
  const digits = chatId.split('@')[0]
  return `+${digits}`
}

export function isLeapYear(year: number) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

export function daysInMonth(month: number) {
  return new Date(2024, month, 0).getDate()
}

/** "Anna", "Anna et Paul", "Anna, Paul et Léa". */
export function joinNames(names: string[]) {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} et ${names.at(-1)}`
}

export function renderGroupMessage(template: string, names: string[]) {
  return template.replaceAll('{prenoms}', joinNames(names.map(firstName))).replaceAll('{noms}', joinNames(names.map(n => n.trim()))).trim()
}
