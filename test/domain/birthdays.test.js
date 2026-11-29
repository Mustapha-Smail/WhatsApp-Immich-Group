import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  celebrationDay, dueYear, nextOccurrence, normalizeSettings, phoneToChatId, pickTemplate, renderMessage, validateBirthday,
} from '../../src/domain/birthdays.js';

const PARIS = { timeZone: 'Europe/Paris', defaultTime: '09:00' };
// Wall-clock time in Paris -> epoch ms (winter: UTC+1, summer: UTC+2).
const paris = (iso, offset = '+01:00') => Date.parse(`${iso}${offset}`);

describe('birthdays domain', () => {
  it('celebrates Feb 29 on Feb 28 in other years', () => {
    assert.deepEqual(celebrationDay({ month: 2, day: 29 }, 2027), { month: 2, day: 28 });
    assert.deepEqual(celebrationDay({ month: 2, day: 29 }, 2028), { month: 2, day: 29 });
  });

  it('finds the next occurrence, today included, with age and countdown', () => {
    const anna = { month: 3, day: 12, year: 1990 };
    const next = nextOccurrence(anna, paris('2026-03-12T08:00:00'), PARIS);
    assert.equal(next.date, '2026-03-12');
    assert.equal(next.daysUntil, 0);
    assert.equal(next.age, 36);
    assert.equal(next.sendAt, paris('2026-03-12T09:00:00'));

    const later = nextOccurrence(anna, paris('2026-03-13T08:00:00'), PARIS);
    assert.equal(later.date, '2027-03-12');
    assert.equal(later.daysUntil, 364);
    assert.equal(later.age, 37);
  });

  it('uses the local date, not UTC', () => {
    // 23:30 UTC on June 30 is already July 1 in Paris.
    const next = nextOccurrence({ month: 7, day: 1 }, Date.parse('2026-06-30T23:30:00Z'), PARIS);
    assert.equal(next.daysUntil, 0);
  });

  it('applies the send time in the configured time zone across DST', () => {
    const summer = nextOccurrence({ month: 7, day: 14, sendTime: '08:30' }, paris('2026-07-01T00:00:00', '+02:00'), PARIS);
    assert.equal(summer.sendAt, Date.parse('2026-07-14T06:30:00Z'));
  });

  it('is due from the send time until the end of that local day', () => {
    const b = { month: 11, day: 29 };
    assert.equal(dueYear(b, paris('2026-11-29T08:59:00'), PARIS), null);
    assert.equal(dueYear(b, paris('2026-11-29T09:00:00'), PARIS), 2026);
    assert.equal(dueYear(b, paris('2026-11-29T23:59:00'), PARIS), 2026);
    assert.equal(dueYear(b, paris('2026-11-30T00:01:00'), PARIS), null);
  });

  it('renders placeholders and drops the age when unknown', () => {
    assert.equal(renderMessage('Joyeux anniversaire {prenom} ! {age} ans 🎉', { name: 'Anna Martin', age: 36 }),
      'Joyeux anniversaire Anna ! 36 ans 🎉');
    assert.equal(renderMessage('Bravo {nom}, {age} ans !', { name: ' Anna Martin ', age: null }), 'Bravo Anna Martin, !');
  });

  it("prefers the person's own message, otherwise picks a shared template", () => {
    assert.equal(pickTemplate({ message: 'Perso' }, ['A', 'B']), 'Perso');
    assert.equal(pickTemplate({ message: null }, ['A', 'B'], () => 0.99), 'B');
    assert.equal(pickTemplate({ message: '  ' }, ['A', 'B'], () => 0), 'A');
  });

  it('turns international phone numbers into chat ids', () => {
    assert.equal(phoneToChatId('+33 6 12 34 56 78'), '33612345678@c.us');
    assert.equal(phoneToChatId('0033612345678'), '33612345678@c.us');
    assert.equal(phoneToChatId('06 12 34 56 78'), null);
    assert.equal(phoneToChatId('+33 abc'), null);
  });

  it('validates birthdays with French messages', () => {
    assert.deepEqual(validateBirthday({ name: 'Anna', month: 2, day: 29, year: 2000 }), []);
    assert.deepEqual(validateBirthday({ name: '', month: 2, day: 30 }), ['Le nom est obligatoire', 'Jour invalide']);
    assert.deepEqual(validateBirthday({ name: 'A', month: 2, day: 29, year: 2001 }), ["2001 n'est pas une année bissextile"]);
    assert.ok(validateBirthday({ name: 'A', month: 1, day: 1, target: 'private' }).length);
  });

  it('normalizes stored settings', () => {
    const s = normalizeSettings({ enabled: false, defaultTime: '25:00', templates: ['', 'Hi'] });
    assert.deepEqual(s, { enabled: false, simulate: false, defaultTime: '09:00', templates: ['Hi'] });
    assert.equal(normalizeSettings({ templates: [] }).templates.length, 2);
  });
});
