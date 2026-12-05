import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createHttpServer } from '../../src/adapters/http/server.js';
import { SqliteBirthdayRepository } from '../../src/adapters/sqlite/sqliteBirthdayRepository.js';
import { BirthdayScheduler } from '../../src/core/birthdayScheduler.js';
import { BridgeStatus } from '../../src/core/bridgeStatus.js';
import { GROUP, fakeLibrary, memoryJobs, silentLogger, tempDir, testConfig } from '../helpers.js';

const NOW = Date.parse('2026-11-29T08:00:00+01:00');
const PROXY = '192.168.1.30';
const DASH = '192.168.1.39';

function setup(env = {}) {
  const config = testConfig({ UI_PORT: '8080', UI_TRUSTED_PROXIES: PROXY, UI_MONITOR_IPS: DASH, UI_WEB_DIR: tempDir(), ...env });
  const jobs = memoryJobs();
  const birthdays = new SqliteBirthdayRepository(':memory:', { now: () => NOW });
  const sent = [];
  const sender = {
    async sendText(chatId, text) { sent.push({ chatId, text }); return { id: 'w1' }; },
    async selfChatId() { return 'me@c.us'; },
    async lidForPhone(chatId) { return chatId.startsWith('33') ? 'x@lid' : null; },
  };
  const scheduler = new BirthdayScheduler({ birthdays, sender, groupId: GROUP, timeZone: 'Europe/Paris', logger: silentLogger(), now: () => NOW });
  const status = new BridgeStatus({ library: fakeLibrary(), now: () => NOW });
  const server = createHttpServer({ config, jobs, birthdays, scheduler, sender, status, logger: silentLogger(), version: 'test', now: () => NOW });
  const call = (method, url, { body, ip = PROXY, headers = {} } = {}) => server.inject({
    method, url, remoteAddress: ip, headers: body === undefined ? headers : { 'content-type': 'application/json', ...headers },
    payload: body === undefined ? undefined : JSON.stringify(body),
  });
  return { server, call, birthdays, status, sent, jobs };
}

describe('web UI server', () => {
  let t;
  beforeEach(() => { t = setup(); });

  it('only answers the reverse proxy, plus monitors on their endpoints', async () => {
    assert.equal((await t.call('GET', '/api/birthdays', { ip: '192.168.1.50' })).statusCode, 403);
    assert.equal((await t.call('GET', '/api/birthdays', { ip: DASH })).statusCode, 403);
    assert.equal((await t.call('GET', '/api/homepage', { ip: DASH })).statusCode, 200);
    assert.equal((await t.call('GET', '/healthz', { ip: DASH })).statusCode, 503, 'WhatsApp not ready yet');
    t.status.setWhatsApp({ state: 'ready' });
    assert.equal((await t.call('GET', '/healthz', { ip: DASH })).statusCode, 200);
    assert.equal((await t.call('GET', '/api/birthdays')).statusCode, 200);
  });

  it('refuses writes that are not JSON (cross-site form posts)', async () => {
    const res = await t.call('POST', '/api/bridge/pause', { headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    assert.equal(res.statusCode, 415);
    assert.equal(t.jobs.isPaused(), false);
  });

  it('creates, lists with the next occurrence, updates and deletes birthdays', async () => {
    const created = await t.call('POST', '/api/birthdays', { body: { name: 'Anna', month: 12, day: 2, year: 1990 } });
    assert.equal(created.statusCode, 201);
    const anna = created.json();
    assert.equal(anna.next.daysUntil, 3);
    assert.equal(anna.next.age, 36);

    const invalid = await t.call('POST', '/api/birthdays', { body: { name: '', month: 2, day: 30 } });
    assert.equal(invalid.statusCode, 400);
    assert.match(invalid.json().error, /nom est obligatoire/);

    const toggled = await t.call('PATCH', `/api/birthdays/${anna.id}`, { body: { enabled: false } });
    assert.equal(toggled.json().enabled, false);
    assert.equal(toggled.json().year, 1990, 'patch keeps other fields');

    assert.equal((await t.call('DELETE', `/api/birthdays/${anna.id}`, { body: {} })).statusCode, 204);
    assert.deepEqual((await t.call('GET', '/api/birthdays')).json(), []);
  });

  it('imports several birthdays at once, all or nothing', async () => {
    const bad = await t.call('POST', '/api/birthdays/import', { body: { items: [{ name: 'A', month: 1, day: 1 }, { name: 'B', month: 13, day: 1 }] } });
    assert.equal(bad.statusCode, 400);
    assert.match(bad.json().error, /Ligne 2/);
    assert.equal(t.birthdays.list().length, 0);
    const ok = await t.call('POST', '/api/birthdays/import', { body: { items: [{ name: 'A', month: 1, day: 1 }, { name: 'B', month: 2, day: 3 }] } });
    assert.deepEqual(ok.json(), { created: 2 });
  });

  it('sends tests to your own chat once WhatsApp is ready', async () => {
    const { id } = t.birthdays.create({ name: 'Anna', month: 12, day: 2 });
    assert.equal((await t.call('POST', `/api/birthdays/${id}/test`, { body: {} })).statusCode, 503);
    t.status.setWhatsApp({ state: 'ready' });
    const res = await t.call('POST', `/api/birthdays/${id}/test`, { body: {} });
    assert.equal(res.json().status, 'sent');
    assert.equal(t.sent[0].chatId, 'me@c.us');
  });

  it('checks whether a number is on WhatsApp, without sending', async () => {
    t.status.setWhatsApp({ state: 'ready' });
    assert.deepEqual((await t.call('POST', '/api/whatsapp/check', { body: { phone: '+33 6 12 34 56 78' } })).json(),
      { chatId: '33612345678@c.us', onWhatsApp: true });
    assert.equal((await t.call('POST', '/api/whatsapp/check', { body: { phone: '+213 5 55 12 34 56' } })).json().onWhatsApp, false);
    assert.equal((await t.call('POST', '/api/whatsapp/check', { body: { phone: '06 12' } })).statusCode, 400);
    assert.deepEqual(t.sent, []);
  });

  it('validates and saves settings', async () => {
    assert.equal((await t.call('PUT', '/api/settings', { body: { sendFrom: '9h' } })).statusCode, 400);
    assert.equal((await t.call('PUT', '/api/settings', { body: { sendFrom: '12:00', sendTo: '10:00' } })).statusCode, 400);
    assert.equal((await t.call('PUT', '/api/settings', { body: { templates: [' '] } })).statusCode, 400);
    const res = await t.call('PUT', '/api/settings', { body: { sendFrom: '08:15', sendTo: '10:45', simulate: true } });
    assert.deepEqual([res.json().sendFrom, res.json().sendTo], ['08:15', '10:45']);
    assert.equal(t.birthdays.settings().simulate, true);
  });

  it('lists who shares a birthday, and names them together for Homepage', async () => {
    const anna = t.birthdays.create({ name: 'Anna', month: 11, day: 30 });
    t.birthdays.create({ name: 'Paul', month: 11, day: 30 });
    const list = (await t.call('GET', '/api/birthdays')).json();
    assert.deepEqual(list.find(b => b.id === anna.id).next.groupWith.map(o => o.name), ['Paul']);
    assert.equal(list[0].next.sendAt, list[1].next.sendAt);
    assert.equal((await t.call('GET', '/api/homepage', { ip: DASH })).json().nextBirthday, 'Anna et Paul · demain');
    const off = await t.call('PUT', '/api/settings', { body: { groupSameDay: false } });
    assert.equal(off.json().groupSameDay, false);
    assert.deepEqual((await t.call('GET', '/api/birthdays')).json()[0].next.groupWith, []);
  });

    it('summarizes for the Homepage widget', async () => {
    t.birthdays.create({ name: 'Anna', month: 11, day: 30 });
    const body = (await t.call('GET', '/api/homepage', { ip: DASH })).json();
    assert.equal(body.nextBirthday, 'Anna · demain');
    assert.equal(body.whatsapp, 'Démarrage');
  });

  it('includes successful ZIP imports in dashboard totals and chart without double-counting bridge matches', async () => {
    const bridgeTime = Math.floor(Date.parse('2026-10-10T12:00:00Z') / 1000);
    t.jobs.enqueue({ id: 'bridge-photo', filename: 'bridge.jpg', mimetype: 'image/jpeg', takenAt: bridgeTime });
    t.jobs.markDone('bridge-photo');
    t.jobs.recordExportItem({
      sha1: 'zip-photo', name: '00000001-PHOTO-2026-10-11-12-00-00.jpg',
      takenAt: Math.floor(Date.parse('2026-10-11T12:00:00Z') / 1000), status: 'imported',
    });
    t.jobs.recordExportItem({
      sha1: 'zip-video', name: '00000002-VIDEO-2026-11-20-12-00-00.mp4',
      takenAt: Math.floor(Date.parse('2026-11-20T12:00:00Z') / 1000), status: 'in-immich',
    });
    t.jobs.recordExportItem({
      sha1: 'bridge-match', name: '00000003-PHOTO-2026-10-10-12-00-00.jpg',
      takenAt: bridgeTime, status: 'imported-by-bridge',
    });

    const overview = (await t.call('GET', '/api/overview')).json();
    assert.equal(overview.uploads.stats.done, 3);
    assert.equal(overview.uploads.lastImport, Math.floor(Date.parse('2026-11-20T12:00:00Z') / 1000));
    assert.equal((await t.call('GET', '/api/homepage', { ip: DASH })).json().imported, 3);

    const series = (await t.call('GET', '/api/stats/imports?months=3')).json();
    assert.deepEqual(series.map(s => s.month), ['2026-09', '2026-10', '2026-11']);
    assert.deepEqual(series.map(({ photos, videos }) => [photos, videos]), [[0, 0], [2, 0], [0, 1]]);
  });
});
