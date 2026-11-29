import { normalizeSettings } from '../../domain/birthdays.js';
import { openDatabase } from './database.js';

const SETTINGS_KEY = 'birthdays:settings';
const FIELDS = ['name', 'month', 'day', 'year', 'phone', 'target', 'sendTime', 'sendTimeEnd', 'message', 'notes', 'enabled'];

/** @implements {import('../../core/ports.js').BirthdayRepository} */
export class SqliteBirthdayRepository {
  #db;
  #sql;

  constructor(file, { now = Date.now } = {}) {
    this.now = now;
    this.#db = openDatabase(file);
    const prepare = sql => this.#db.prepare(sql);
    this.#sql = {
      list: prepare('SELECT * FROM birthdays ORDER BY month, day, name'),
      get: prepare('SELECT * FROM birthdays WHERE id = ?'),
      insert: prepare(`INSERT INTO birthdays (name, month, day, year, phone, target, send_time, send_time_end, message, notes, enabled,
                         created_at, updated_at)
                       VALUES (@name, @month, @day, @year, @phone, @target, @sendTime, @sendTimeEnd, @message, @notes, @enabled, @now, @now)`),
      update: prepare(`UPDATE birthdays SET name = @name, month = @month, day = @day, year = @year, phone = @phone, target = @target,
                         send_time = @sendTime, send_time_end = @sendTimeEnd, message = @message, notes = @notes, enabled = @enabled, updated_at = @now
                       WHERE id = @id`),
      remove: prepare('DELETE FROM birthdays WHERE id = ?'),
      findSend: prepare('SELECT * FROM birthday_sends WHERE kind = ? AND birthday_id = ? AND year = ? ORDER BY id DESC LIMIT 1'),
      claim: prepare(`INSERT OR IGNORE INTO birthday_sends (birthday_id, name, year, kind, chat_id, text, status, group_id, created_at, updated_at)
                      VALUES (@birthdayId, @name, @year, @kind, @chatId, @text, 'sending', @groupId, @now, @now)`),
      groupSends: prepare('SELECT * FROM birthday_sends WHERE group_id = ? ORDER BY id'),
      finish: prepare('UPDATE birthday_sends SET status = @status, error = @error, message_id = @messageId, updated_at = @now WHERE id = @id'),
      reopen: prepare(`UPDATE birthday_sends SET status = 'sending', error = NULL, chat_id = @chatId, text = @text, updated_at = @now
                       WHERE id = @id AND status = 'failed'`),
      send: prepare('SELECT * FROM birthday_sends WHERE id = ?'),
      sends: prepare('SELECT * FROM birthday_sends ORDER BY created_at DESC, id DESC LIMIT ?'),
      lastSends: prepare(`SELECT s.* FROM birthday_sends s
                          JOIN (SELECT birthday_id, MAX(id) AS id FROM birthday_sends WHERE kind IN ('scheduled', 'simulated')
                                GROUP BY birthday_id) last
                          ON s.id = last.id`),
      sendStats: prepare('SELECT status, COUNT(*) AS count FROM birthday_sends WHERE kind != \'test\' GROUP BY status'),
      getSetting: prepare('SELECT value FROM settings WHERE key = ?'),
      setSetting: prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
    };
  }

  list() {
    return this.#sql.list.all().map(toBirthday);
  }

  get(id) {
    const row = this.#sql.get.get(id);
    return row ? toBirthday(row) : null;
  }

  create(birthday) {
    const { lastInsertRowid } = this.#sql.insert.run({ ...toRow(birthday), now: this.now() });
    return this.get(Number(lastInsertRowid));
  }

  /** Several at once, all or nothing. */
  createMany(birthdays) {
    return this.#db.transaction(items => items.map(item => this.create(item)))(birthdays);
  }

  update(id, birthday) {
    const changed = this.#sql.update.run({ ...toRow(birthday), id, now: this.now() }).changes;
    return changed ? this.get(id) : null;
  }

  remove(id) {
    return this.#sql.remove.run(id).changes > 0;
  }

  settings() {
    try {
      return normalizeSettings(JSON.parse(this.#sql.getSetting.get(SETTINGS_KEY)?.value ?? '{}'));
    } catch {
      return normalizeSettings();
    }
  }

  saveSettings(settings) {
    const normalized = normalizeSettings(settings);
    this.#sql.setSetting.run(SETTINGS_KEY, JSON.stringify(normalized));
    return normalized;
  }

  /** The latest send of this kind for this person and year, if any. */
  findSend(birthdayId, year, kind = 'scheduled') {
    const row = this.#sql.findSend.get(kind, birthdayId, year);
    return row ? toSend(row) : null;
  }

  /**
   * Records a send as in progress before it happens. For scheduled sends, returns null when one already
   * exists for that person and year, which is what guarantees a single message per birthday.
   */
  claimSend({ birthdayId, name, year, kind, chatId, text, groupId = null }) {
    const { changes, lastInsertRowid } = this.#sql.claim.run({ birthdayId, name, year, kind, chatId, text, groupId, now: this.now() });
    return changes ? this.getSend(Number(lastInsertRowid)) : null;
  }

  /**
   * One grouped message for several people: a row each, sharing a group id, all or none of them claimed in
   * one transaction. People who already have a send of this kind this year are left out.
   * @returns {import('../../core/ports.js').BirthdaySend[]} the claimed rows
   */
  claimGroupSend(members, { year, kind, chatId, text }) {
    const groupId = `${kind}:${year}:${members.map(m => m.id).join('-')}:${this.now()}`;
    return this.#db.transaction(() => members
      .map(m => this.claimSend({ birthdayId: m.id, name: m.name, year, kind, chatId, text, groupId }))
      .filter(Boolean))();
  }

  /** Every row of a grouped send. */
  groupSends(groupId) {
    return this.#sql.groupSends.all(groupId).map(toSend);
  }

  /** Reuses a failed send for another attempt; null when it isn't failed (any more). */
  reopenSend(id, { chatId, text }) {
    return this.#sql.reopen.run({ id, chatId, text, now: this.now() }).changes ? this.getSend(id) : null;
  }

  markSent(id, messageId = null) {
    this.#sql.finish.run({ id, status: 'sent', error: null, messageId, now: this.now() });
  }

  markSimulated(id) {
    this.#sql.finish.run({ id, status: 'simulated', error: null, messageId: null, now: this.now() });
  }

  /** The send may have gone out; it is never retried. */
  markUncertain(id, error) {
    this.#sql.finish.run({ id, status: 'uncertain', error, messageId: null, now: this.now() });
  }

  markFailed(id, error) {
    this.#sql.finish.run({ id, status: 'failed', error, messageId: null, now: this.now() });
  }

  getSend(id) {
    const row = this.#sql.send.get(id);
    return row ? toSend(row) : null;
  }

  sends(limit = 50) {
    return this.#sql.sends.all(limit).map(toSend);
  }

  /** birthdayId -> its most recent scheduled (or simulated) send. */
  lastScheduledSends() {
    return new Map(this.#sql.lastSends.all().map(row => [row.birthday_id, toSend(row)]));
  }

  sendStats() {
    const counts = { sent: 0, failed: 0, sending: 0, simulated: 0, uncertain: 0 };
    for (const { status, count } of this.#sql.sendStats.all()) counts[status] = count;
    return counts;
  }

  close() {
    if (this.#db.open) this.#db.close();
  }
}

function toRow(b) {
  const row = Object.fromEntries(FIELDS.map(field => [field, b[field] ?? null]));
  row.name = row.name?.trim();
  row.target ??= 'group';
  row.enabled = b.enabled === false ? 0 : 1;
  for (const field of ['phone', 'message', 'notes', 'sendTime', 'sendTimeEnd']) if (typeof row[field] === 'string' && !row[field].trim()) row[field] = null;
  return row;
}

function toBirthday(row) {
  return {
    id: row.id, name: row.name, month: row.month, day: row.day, year: row.year, phone: row.phone, target: row.target,
    sendTime: row.send_time, sendTimeEnd: row.send_time_end ?? null, message: row.message, notes: row.notes, enabled: Boolean(row.enabled),
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

function toSend(row) {
  return {
    id: row.id, birthdayId: row.birthday_id, name: row.name, year: row.year, kind: row.kind, chatId: row.chat_id,
    text: row.text, status: row.status, error: row.error, messageId: row.message_id, groupId: row.group_id ?? null,
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}
