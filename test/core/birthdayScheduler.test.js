import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { SqliteBirthdayRepository } from '../../src/adapters/sqlite/sqliteBirthdayRepository.js';
import { BirthdayScheduler } from '../../src/core/birthdayScheduler.js';
import { GROUP, silentLogger } from '../helpers.js';

const at = iso => Date.parse(`${iso}+01:00`); // Paris, winter

function fakeSender() {
  const sender = {
    sent: [],
    fail: null,
    async sendText(chatId, text) {
      if (sender.fail) throw sender.fail;
      sender.sent.push({ chatId, text });
      return { id: `wamid-${sender.sent.length}` };
    },
    async selfChatId() { return 'me@c.us'; },
  };
  return sender;
}

describe('BirthdayScheduler', () => {
  let clock;
  let birthdays;
  let sender;
  let scheduler;

  beforeEach(() => {
    clock = at('2026-11-29T08:00:00');
    birthdays = new SqliteBirthdayRepository(':memory:', { now: () => clock });
    sender = fakeSender();
    // An exact time by default, so tests know when a message is due; windows are tested in the domain.
    birthdays.saveSettings({ sendFrom: '09:00', sendTo: '09:00' });
    scheduler = new BirthdayScheduler({
      birthdays, sender, groupId: GROUP, timeZone: 'Europe/Paris', logger: silentLogger(), now: () => clock, random: () => 0,
    });
  });

  it('sends once on the day, at the configured time, to the group', async () => {
    birthdays.saveSettings({ sendFrom: '09:00', sendTo: '09:00', templates: ['Joyeux anniversaire {prenom}, {age} ans !'] });
    birthdays.create({ name: 'Anna Martin', month: 11, day: 29, year: 1990 });
    birthdays.create({ name: 'Paul', month: 11, day: 30 });

    await scheduler.tick();
    assert.equal(sender.sent.length, 0, 'not before 09:00');

    clock = at('2026-11-29T09:00:30');
    await scheduler.tick();
    await scheduler.tick();
    assert.deepEqual(sender.sent, [{ chatId: GROUP, text: 'Joyeux anniversaire Anna, 36 ans !' }]);
    const [send] = birthdays.sends();
    assert.equal(send.status, 'sent');
    assert.equal(send.messageId, 'wamid-1');
  });

  it('sends once within the window, at the moment chosen for that person', async () => {
    birthdays.saveSettings({ sendFrom: '09:00', sendTo: '11:00' });
    birthdays.create({ name: 'Anna', month: 11, day: 29 });
    const sentAt = [];
    for (clock = at('2026-11-29T08:59:00'); clock <= at('2026-11-29T11:01:00'); clock += 30_000) {
      const before = sender.sent.length;
      await scheduler.tick();
      if (sender.sent.length > before) sentAt.push(clock);
    }
    assert.equal(sentAt.length, 1);
    assert.ok(sentAt[0] >= at('2026-11-29T09:00:00') && sentAt[0] <= at('2026-11-29T11:00:30'));
  });

  it('sends one grouped message to the group for people born the same day', async () => {
    birthdays.saveSettings({ ...birthdays.settings(), groupTemplates: ['Joyeux anniversaire à {prenoms} !'] });
    birthdays.create({ name: 'Anna Martin', month: 11, day: 29 });
    birthdays.create({ name: 'Paul', month: 11, day: 29 });
    birthdays.create({ name: 'Léa', month: 11, day: 29, message: 'Coucou {prenom}' });
    clock = at('2026-11-29T09:00:30');
    await scheduler.tick();
    await scheduler.tick();
    assert.deepEqual(sender.sent.map(s => s.text).sort(), ['Coucou Léa', 'Joyeux anniversaire à Anna et Paul !']);
    const grouped = birthdays.sends().filter(s => s.groupId);
    assert.deepEqual(grouped.map(s => [s.name, s.status]).sort(), [['Anna Martin', 'sent'], ['Paul', 'sent']]);
  });

  it('leaves out someone already wished, and sends each separately when grouping is off', async () => {
    const anna = birthdays.create({ name: 'Anna', month: 11, day: 29 });
    birthdays.create({ name: 'Paul', month: 11, day: 29 });
    birthdays.create({ name: 'Léa', month: 11, day: 29 });
    birthdays.claimSend({ birthdayId: anna.id, name: 'Anna', year: 2026, kind: 'scheduled', chatId: GROUP, text: 'déjà' });
    birthdays.saveSettings({ ...birthdays.settings(), groupTemplates: ['Bravo {prenoms}'] });
    clock = at('2026-11-29T09:00:30');
    await scheduler.tick();
    assert.deepEqual(sender.sent.map(s => s.text), ['Bravo Léa et Paul'], 'names in alphabetical order');

    const other = new SqliteBirthdayRepository(':memory:', { now: () => clock });
    other.saveSettings({ sendFrom: '09:00', sendTo: '09:00', groupSameDay: false, templates: ['Salut {prenom}'] });
    other.create({ name: 'Anna', month: 11, day: 29 });
    other.create({ name: 'Paul', month: 11, day: 29 });
    const separate = fakeSender();
    await new BirthdayScheduler({ birthdays: other, sender: separate, groupId: GROUP, timeZone: 'Europe/Paris', logger: silentLogger(), now: () => clock }).tick();
    assert.deepEqual(separate.sent.map(s => s.text).sort(), ['Salut Anna', 'Salut Paul']);
  });

  it('retries a failed grouped message once for everyone', async () => {
    birthdays.create({ name: 'Anna', month: 11, day: 29 });
    birthdays.create({ name: 'Paul', month: 11, day: 29 });
    clock = at('2026-11-29T09:00:30');
    sender.fail = new Error('boom');
    await scheduler.tick();
    sender.fail = null;
    const [failed] = birthdays.sends();
    assert.equal(failed.status, 'failed');
    await scheduler.retry(failed.id);
    assert.equal(sender.sent.length, 1);
    assert.deepEqual(birthdays.sends().map(s => s.status), ['sent', 'sent']);
  });

  it('catches up later the same day, but not the next day', async () => {
    birthdays.create({ name: 'Anna', month: 11, day: 28 });
    birthdays.create({ name: 'Paul', month: 11, day: 29 });
    clock = at('2026-11-29T21:00:00');
    await scheduler.tick();
    assert.equal(sender.sent.length, 1);
    assert.match(sender.sent[0].text, /Paul/);
  });

  it('uses per-person time, message and private target', async () => {
    birthdays.create({ name: 'Anna', month: 11, day: 29, sendTime: '07:30', message: 'Coucou {prenom}', target: 'private', phone: '+33 6 12 34 56 78' });
    await scheduler.tick();
    assert.deepEqual(sender.sent, [{ chatId: '33612345678@c.us', text: 'Coucou Anna' }]);
  });

  it('never retries a failed or interrupted scheduled send by itself', async () => {
    birthdays.create({ name: 'Anna', month: 11, day: 29, sendTime: '07:00' });
    sender.fail = new Error('boom');
    await scheduler.tick();
    sender.fail = null;
    await scheduler.tick();
    assert.equal(sender.sent.length, 0);
    const [failed] = birthdays.sends();
    assert.equal(failed.status, 'failed');
    assert.equal(failed.error, 'boom');

    const retried = await scheduler.retry(failed.id);
    assert.equal(retried.status, 'sent');
    assert.equal(sender.sent.length, 1);
    await assert.rejects(scheduler.retry(failed.id), /échec/);
  });

  it('records a send WhatsApp did not confirm as uncertain, which cannot be retried', async () => {
    birthdays.create({ name: 'Anna', month: 11, day: 29, sendTime: '07:00' });
    sender.fail = Object.assign(new Error('pas confirmé'), { uncertain: true });
    await scheduler.tick();
    sender.fail = null;
    await scheduler.tick();
    const [send] = birthdays.sends();
    assert.equal(send.status, 'uncertain');
    await assert.rejects(scheduler.retry(send.id), /échec/);
    assert.equal(sender.sent.length, 0);
  });

  it('skips disabled people and a disabled feature', async () => {
    birthdays.create({ name: 'Anna', month: 11, day: 29, sendTime: '07:00', enabled: false });
    await scheduler.tick();
    birthdays.create({ name: 'Paul', month: 11, day: 29, sendTime: '07:00' });
    birthdays.saveSettings({ ...birthdays.settings(), enabled: false });
    await scheduler.tick();
    assert.equal(sender.sent.length, 0);
  });

  it('simulation records without sending, and the real message still goes out once it is off', async () => {
    birthdays.create({ name: 'Anna', month: 11, day: 29, sendTime: '07:00' });
    birthdays.saveSettings({ ...birthdays.settings(), simulate: true });
    await scheduler.tick();
    await scheduler.tick();
    assert.equal(sender.sent.length, 0);
    assert.deepEqual(birthdays.sends().map(s => [s.kind, s.status]), [['simulated', 'simulated']]);

    birthdays.saveSettings({ ...birthdays.settings(), simulate: false });
    await scheduler.tick();
    assert.equal(sender.sent.length, 1);
  });

  it('test sends go to your own chat and do not count as the yearly message', async () => {
    const anna = birthdays.create({ name: 'Anna', month: 11, day: 29, sendTime: '07:00' });
    const test = await scheduler.sendNow(anna.id, { kind: 'test' });
    assert.equal(test.chatId, 'me@c.us');
    await scheduler.tick();
    assert.deepEqual(sender.sent.map(s => s.chatId), ['me@c.us', GROUP]);
  });

  it('keeps history after a person is deleted', async () => {
    const anna = birthdays.create({ name: 'Anna', month: 11, day: 29, sendTime: '07:00' });
    await scheduler.tick();
    birthdays.remove(anna.id);
    assert.equal(birthdays.sends()[0].name, 'Anna');
  });
});
