import { errorMessage } from '../domain/errors.js';
import {
  ageIn, localParts, nextOccurrence, phoneToChatId, pickTemplate, planOccurrences, renderGroupMessage, renderMessage, scheduleOptions,
} from '../domain/birthdays.js';

export class SendError extends Error {
  name = 'SendError';

  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

/**
 * Sends birthday messages on the day, at the configured time, and on demand from the UI.
 *
 * Every send is recorded as `sending` before it goes out and updated afterwards. A scheduled message is
 * sent at most once per person and year: if the bridge stops between sending and recording the result,
 * the row stays `sending` and is never retried automatically, since a missing wish is better than a
 * duplicate one in the family group. A missed send time is caught up later the same day, never after.
 * In simulation mode, due messages are only recorded; turning simulation off the same day still sends them.
 * People celebrated the same day share one grouped message: a row each, linked by a group id, sent once.
 */
export class BirthdayScheduler {
  #timer = null;
  #ticking = null;

  /**
   * @param {object} deps
   * @param {import('./ports.js').BirthdayRepository} deps.birthdays
   * @param {import('./ports.js').MessageSender} deps.sender
   * @param {string} deps.groupId
   * @param {string} deps.timeZone
   */
  constructor({ birthdays, sender, groupId, timeZone, logger, intervalMs = 30_000, now = Date.now, random = Math.random }) {
    Object.assign(this, { birthdays, sender, groupId, timeZone, logger, intervalMs, now, random });
  }

  start() {
    this.#timer = setInterval(() => void this.tick(), this.intervalMs);
    void this.tick();
  }

  async stop() {
    clearInterval(this.#timer);
    this.#timer = null;
    await this.#ticking;
  }

  /** Sends every message that is due. Overlapping calls share one run. Never throws. */
  tick() {
    this.#ticking ??= this.#sendDue()
      .catch(err => this.logger.error('Birthday check failed', { err }))
      .finally(() => { this.#ticking = null; });
    return this.#ticking;
  }

  async #sendDue() {
    const settings = this.birthdays.settings();
    if (!settings.enabled) return [];
    const now = this.now();
    const kind = settings.simulate ? 'simulated' : 'scheduled';
    const people = this.birthdays.list().filter(b => b.enabled);
    const plans = planOccurrences(people, now, scheduleOptions(settings, this.timeZone), settings);

    // Who is due now, as units: one person, or everyone sharing a grouped message.
    const units = new Map();
    for (const b of people) {
      const plan = plans.get(b.id);
      if (plan.daysUntil !== 0 || now < plan.sendAt) continue;
      const key = plan.groupWith.length ? `group:${plan.date}` : `one:${b.id}`;
      units.set(key, { year: plan.year, members: [...(units.get(key)?.members ?? []), b] });
    }

    const sent = [];
    for (const { year, members } of units.values()) {
      // Anyone already wished this year (or already simulated, in simulation mode) is left out.
      const pending = members.filter(b => !this.birthdays.findSend(b.id, year, 'scheduled')
        && !(kind === 'simulated' && this.birthdays.findSend(b.id, year, kind)));
      if (pending.length > 1) {
        const text = renderGroupMessage(this.#pick(settings.groupTemplates),
          pending.map(b => ({ name: b.name, age: ageIn(b, year) })));
        const sends = this.birthdays.claimGroupSend(pending, { year, kind, chatId: this.groupId, text });
        if (sends.length) sent.push(...await this.#deliver(sends));
      } else if (pending.length === 1) {
        const [b] = pending;
        const text = renderMessage(pickTemplate(b, settings.templates, this.random), { name: b.name, age: ageIn(b, year) });
        const send = this.birthdays.claimSend({ birthdayId: b.id, name: b.name, year, kind, chatId: this.chatFor(b), text });
        if (send) sent.push(...await this.#deliver([send]));
      }
    }
    return sent;
  }

  #pick(templates) {
    return templates[Math.floor(this.random() * templates.length) % templates.length];
  }

  /**
   * Sends a person's message now. `test` goes to your own "Message yourself" chat; `manual` goes to the
   * person's real destination and does not count as this year's scheduled message.
   */
  async sendNow(birthdayId, { kind = 'test' } = {}) {
    const birthday = this.birthdays.get(birthdayId);
    if (!birthday) throw new SendError('Anniversaire introuvable', 404);
    const settings = this.birthdays.settings();
    const { year } = nextOccurrence(birthday, this.now(), scheduleOptions(settings, this.timeZone));
    const text = renderMessage(pickTemplate(birthday, settings.templates, this.random), { name: birthday.name, age: ageIn(birthday, year) });
    const chatId = kind === 'test' ? await this.#selfChat() : this.chatFor(birthday);
    const send = this.birthdays.claimSend({ birthdayId, name: birthday.name, year, kind, chatId, text });
    return (await this.#deliver([send]))[0];
  }

  /** Sends a text you wrote to your own chat, to check how it looks in WhatsApp. */
  async sendPreview(text) {
    if (!text?.trim()) throw new SendError('Le message est vide');
    const chatId = await this.#selfChat();
    const year = localParts(this.now(), this.timeZone).year;
    const send = this.birthdays.claimSend({ birthdayId: null, name: 'Aperçu', year, kind: 'test', chatId, text: text.trim() });
    return (await this.#deliver([send]))[0];
  }

  /** Tries a failed send again, with the same text and destination; a grouped message is sent once for all. */
  async retry(sendId) {
    const failed = this.birthdays.getSend(sendId);
    if (!failed) throw new SendError('Envoi introuvable', 404);
    if (failed.status !== 'failed') throw new SendError("Seuls les envois en échec peuvent être relancés", 409);
    const rows = failed.groupId ? this.birthdays.groupSends(failed.groupId).filter(r => r.status === 'failed') : [failed];
    const sends = rows.map(r => this.birthdays.reopenSend(r.id, { chatId: r.chatId, text: r.text })).filter(Boolean);
    if (!sends.length) throw new SendError('Cet envoi est déjà en cours', 409);
    const results = await this.#deliver(sends);
    return results.find(s => s.id === sendId) ?? results[0];
  }

  chatFor(birthday) {
    return birthday.target === 'private' ? phoneToChatId(birthday.phone) ?? this.groupId : this.groupId;
  }

  async #selfChat() {
    const chatId = await this.sender.selfChatId();
    if (!chatId) throw new SendError("WhatsApp n'est pas encore connecté", 503);
    return chatId;
  }

  /** Sends one message (shared by every row of a grouped send) and records the outcome on each row. */
  async #deliver(sends) {
    if (!sends.length) return [];
    const [first] = sends;
    const ids = sends.map(s => s.id);
    const log = { send: ids.join(','), kind: first.kind, name: sends.map(s => s.name).join(', '), chat: first.chatId };
    const reload = () => ids.map(id => this.birthdays.getSend(id));
    if (first.kind === 'simulated') {
      for (const id of ids) this.birthdays.markSimulated(id);
      this.logger.info('Simulation: would send birthday message', { ...log, text: first.text });
      return reload();
    }
    try {
      const { id: messageId } = await this.sender.sendText(first.chatId, first.text);
      for (const id of ids) this.birthdays.markSent(id, messageId ?? null);
      this.logger.info(first.kind === 'test' ? 'Sent test birthday message' : 'Sent birthday message', log);
    } catch (err) {
      for (const id of ids) {
        if (err?.uncertain) this.birthdays.markUncertain(id, errorMessage(err));
        else this.birthdays.markFailed(id, errorMessage(err));
      }
      if (err?.uncertain) this.logger.warn('Birthday message may have been sent; not retrying', { ...log, err });
      else this.logger.error('Birthday message failed', { ...log, err });
    }
    return reload();
  }
}
