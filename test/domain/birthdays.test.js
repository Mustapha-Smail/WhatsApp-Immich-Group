import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  joinNames, planOccurrences, renderGroupMessage,
  celebrationDay, dueYear, nextOccurrence, normalizeSettings, phoneToChatId, pickTemplate, renderMessage, sendInstant, validateBirthday,
  windowPosition,
} from '../../src/domain/birthdays.js';

// A zero-width window: an exact time, so the dates are easy to check.
const PARIS = { timeZone: 'Europe/Paris', sendFrom: '09:00', sendTo: '09:00' };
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

  it('picks a random moment in the window, different each year and stable across restarts', () => {
    const window = { timeZone: 'Europe/Paris', sendFrom: '09:00', sendTo: '11:00' };
    const start = paris('2026-11-29T09:00:00');
    const end = paris('2026-11-29T11:00:00');
    const times = [1, 2, 3, 4, 5, 6, 7, 8].map(id => sendInstant({ id, month: 11, day: 29 }, 2026, window));
    for (const t of times) assert.ok(t >= start && t <= end, new Date(t).toISOString());
    assert.ok(new Set(times).size >= 7, 'people get different times');
    assert.ok(times.some(t => new Date(t).getUTCSeconds() !== 0), 'not on the minute');
    assert.equal(sendInstant({ id: 1, month: 11, day: 29 }, 2026, window), times[0]);
    assert.notEqual(sendInstant({ id: 1, month: 11, day: 29 }, 2027, window) - Date.parse('2027-11-29T08:00:00Z'), times[0] - start);
    assert.ok(windowPosition(1, 2026) >= 0 && windowPosition(1, 2026) < 1);
  });

  it("uses a person's own window, or an exact time when it has no end", () => {
    const shared = { timeZone: 'Europe/Paris', sendFrom: '09:00', sendTo: '11:00' };
    assert.equal(sendInstant({ id: 1, month: 11, day: 29, sendTime: '00:00' }, 2026, shared), paris('2026-11-29T00:00:00'));
    const own = sendInstant({ id: 1, month: 11, day: 29, sendTime: '18:00', sendTimeEnd: '19:00' }, 2026, shared);
    assert.ok(own >= paris('2026-11-29T18:00:00') && own <= paris('2026-11-29T19:00:00'));
    assert.deepEqual(nextOccurrence({ id: 1, month: 12, day: 1 }, paris('2026-11-29T08:00:00'), shared).window, { from: '09:00', to: '11:00' });
  });

  it('joins names the French way and renders grouped messages', () => {
    assert.equal(joinNames(['Anna']), 'Anna');
    assert.equal(joinNames(['Anna', 'Paul']), 'Anna et Paul');
    assert.equal(joinNames(['Anna', 'Paul', 'Léa']), 'Anna, Paul et Léa');
    assert.equal(renderGroupMessage('Bravo {prenoms} ({noms})', [{ name: 'Anna Martin' }, { name: 'Paul Durand' }]),
      'Bravo Anna et Paul (Anna Martin et Paul Durand)');
  });

  it('plans people born the same day as one group, at one moment, leaving out custom setups', () => {
    const window = { timeZone: 'Europe/Paris', sendFrom: '09:00', sendTo: '11:00' };
    const people = [
      { id: 1, name: 'Anna', month: 12, day: 3 },
      { id: 2, name: 'Paul', month: 12, day: 3 },
      { id: 3, name: 'Léa', month: 12, day: 3, message: 'Coucou {prenom}' },
      { id: 4, name: 'Sam', month: 12, day: 3, sendTime: '00:00' },
      { id: 5, name: 'Zoé', month: 12, day: 3, target: 'private', phone: '+33612345678' },
      { id: 6, name: 'Max', month: 12, day: 4 },
      { id: 7, name: 'Off', month: 12, day: 3, enabled: false },
    ];
    const plans = planOccurrences(people, paris('2026-11-29T08:00:00'), window);
    assert.deepEqual(plans.get(1).groupWith, [{ id: 2, name: 'Paul' }]);
    assert.deepEqual(plans.get(2).groupWith, [{ id: 1, name: 'Anna' }]);
    assert.equal(plans.get(1).sendAt, plans.get(2).sendAt);
    for (const id of [3, 4, 5, 6, 7]) assert.deepEqual(plans.get(id).groupWith, [], `person ${id}`);
    assert.deepEqual(planOccurrences(people, paris('2026-11-29T08:00:00'), window, { groupSameDay: false }).get(1).groupWith, []);
  });

  it('groups a Feb 29 birthday with Feb 28 in other years', () => {
    const plans = planOccurrences([{ id: 1, name: 'A', month: 2, day: 29 }, { id: 2, name: 'B', month: 2, day: 28 }],
      paris('2027-01-01T08:00:00'), PARIS);
    assert.equal(plans.get(1).groupWith.length, 1);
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
    assert.deepEqual(validateBirthday({ name: 'A', month: 1, day: 1, sendTime: '10:00', sendTimeEnd: '09:00' }), ["L'heure de fin doit suivre l'heure de début"]);
    assert.deepEqual(validateBirthday({ name: 'A', month: 1, day: 1, sendTimeEnd: '09:00' }), ['Une heure de fin demande une heure de début']);
    assert.ok(validateBirthday({ name: 'A', month: 1, day: 1, target: 'private' }).length);
  });

  it('normalizes stored settings', () => {
    const s = normalizeSettings({ enabled: false, sendFrom: '25:00', templates: ['', 'Hi'] });
    assert.deepEqual({ ...s, groupTemplates: undefined }, {
      enabled: false, simulate: false, sendFrom: '09:00', sendTo: '11:00', templates: ['Hi'], groupSameDay: true, groupTemplates: undefined,
    });
    assert.equal(s.groupTemplates.length, 2);
    // The single time of earlier versions becomes the start of a two-hour window.
    assert.deepEqual([normalizeSettings({ defaultTime: '08:30' }).sendFrom, normalizeSettings({ defaultTime: '08:30' }).sendTo], ['08:30', '10:30']);
    assert.equal(normalizeSettings({ defaultTime: '23:00' }).sendTo, '23:59');
    assert.equal(normalizeSettings({ sendFrom: '12:00', sendTo: '10:00' }).sendTo, '12:00');
    assert.equal(normalizeSettings({ templates: [] }).templates.length, 2);
  });
});
