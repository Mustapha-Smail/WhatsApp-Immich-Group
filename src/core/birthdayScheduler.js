import { errorMessage } from '../domain/errors.js';
import { ageIn, dueYear, localParts, nextOccurrence, phoneToChatId, pickTemplate, renderMessage } from '../domain/birthdays.js';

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
    const options = { timeZone: this.timeZone, defaultTime: settings.defaultTime };
    const sent = [];
    for (const birthday of this.birthdays.list()) {
      if (!birthday.enabled) continue;
      const year = dueYear(birthday, this.now(), options);
      if (year == null || this.birthdays.findSend(birthday.id, year, 'scheduled')) continue;
      const kind = settings.simulate ? 'simulated' : 'scheduled';
      if (kind === 'simulated' && this.birthdays.findSend(birthday.id, year, kind)) continue;
      const text = renderMessage(pickTemplate(birthday, settings.templates, this.random), { name: birthday.name, age: ageIn(birthday, year) });
      const send = this.birthdays.claimSend({ birthdayId: birthday.id, name: birthday.name, year, kind, chatId: this.chatFor(birthday), text });
      if (!send) continue; // claimed concurrently
      sent.push(await this.#deliver(send));
    }
    return sent;
  }

  /**
   * Sends a person's message now. `test` goes to your own "Message yourself" chat; `manual` goes to the
   * person's real destination and does not count as this year's scheduled message.
   */
  async sendNow(birthdayId, { kind = 'test' } = {}) {
    const birthday = this.birthdays.get(birthdayId);
    if (!birthday) throw new SendError('Anniversaire introuvable', 404);
    const settings = this.birthdays.settings();
    const { year } = nextOccurrence(birthday, this.now(), { timeZone: this.timeZone, defaultTime: settings.defaultTime });
    const text = renderMessage(pickTemplate(birthday, settings.templates, this.random), { name: birthday.name, age: ageIn(birthday, year) });
    const chatId = kind === 'test' ? await this.#selfChat() : this.chatFor(birthday);
    const send = this.birthdays.claimSend({ birthdayId, name: birthday.name, year, kind, chatId, text });
    return this.#deliver(send);
  }

  /** Sends a text you wrote to your own chat, to check how it looks in WhatsApp. */
  async sendPreview(text) {
    if (!text?.trim()) throw new SendError('Le message est vide');
    const chatId = await this.#selfChat();
    const year = localParts(this.now(), this.timeZone).year;
    const send = this.birthdays.claimSend({ birthdayId: null, name: 'Aperçu', year, kind: 'test', chatId, text: text.trim() });
    return this.#deliver(send);
  }

  /** Tries a failed send again, with the same text and destination. */
  async retry(sendId) {
    const failed = this.birthdays.getSend(sendId);
    if (!failed) throw new SendError('Envoi introuvable', 404);
    if (failed.status !== 'failed') throw new SendError("Seuls les envois en échec peuvent être relancés", 409);
    const send = this.birthdays.reopenSend(sendId, { chatId: failed.chatId, text: failed.text });
    if (!send) throw new SendError('Cet envoi est déjà en cours', 409);
    return this.#deliver(send);
  }

  chatFor(birthday) {
    return birthday.target === 'private' ? phoneToChatId(birthday.phone) ?? this.groupId : this.groupId;
  }

  async #selfChat() {
    const chatId = await this.sender.selfChatId();
    if (!chatId) throw new SendError("WhatsApp n'est pas encore connecté", 503);
    return chatId;
  }

  async #deliver(send) {
    const log = { send: send.id, kind: send.kind, name: send.name, chat: send.chatId };
    if (send.kind === 'simulated') {
      this.birthdays.markSimulated(send.id);
      this.logger.info('Simulation: would send birthday message', { ...log, text: send.text });
      return this.birthdays.getSend(send.id);
    }
    try {
      const { id } = await this.sender.sendText(send.chatId, send.text);
      this.birthdays.markSent(send.id, id ?? null);
      this.logger.info(send.kind === 'test' ? 'Sent test birthday message' : 'Sent birthday message', log);
    } catch (err) {
      if (err?.uncertain) {
        this.birthdays.markUncertain(send.id, errorMessage(err));
        this.logger.warn('Birthday message may have been sent; not retrying', { ...log, err });
      } else {
        this.birthdays.markFailed(send.id, errorMessage(err));
        this.logger.error('Birthday message failed', { ...log, err });
      }
    }
    return this.birthdays.getSend(send.id);
  }
}
