/**
 * Stands in for WhatsApp sending during a dry run, or with the fixtures source: logs and never sends.
 * @implements {import('../../core/ports.js').MessageSender}
 */
export class DryRunSender {
  /** @type {Array<{chatId: string, text: string}>} */
  sent = [];

  constructor({ logger }) {
    this.logger = logger;
  }

  async sendText(chatId, text) {
    this.sent.push({ chatId, text });
    this.logger.info('[dry-run] Would send message', { chat: chatId, text });
    return { id: `dry-run:${this.sent.length}` };
  }

  async lidForPhone(chatId) {
    return `dry-run:${chatId}`;
  }

  async selfChatId() {
    return 'dry-run:self';
  }
}
