import { errorMessage } from '../domain/errors.js';

/**
 * Live state of the running bridge, for the web UI: WhatsApp login progress, Immich reachability
 * (checked read-only and cached) and the history scan.
 */
export class BridgeStatus {
  #immich = null;
  #immichCheck = null;

  /** @param {{library: import('./ports.js').MediaLibrary|null, now?: () => number, immichTtlMs?: number}} deps */
  constructor({ library, now = Date.now, immichTtlMs = 300_000 }) {
    Object.assign(this, { library, now, immichTtlMs });
    this.startedAt = now();
    this.whatsapp = { state: 'starting', since: this.startedAt, qr: null, percent: null, me: null, reason: null };
    this.backfill = { status: 'pending', since: this.startedAt };
  }

  /** @param {{state: string, qr?: string, percent?: number, me?: string, reason?: string}} status */
  setWhatsApp(status) {
    const changed = status.state !== this.whatsapp.state;
    this.whatsapp = {
      ...this.whatsapp,
      ...status,
      since: changed ? this.now() : this.whatsapp.since,
      // A QR code is only meaningful while it is the current step.
      qr: status.state === 'qr' ? status.qr : null,
      percent: status.state === 'loading' ? status.percent : null,
    };
  }

  setBackfill(status) {
    this.backfill = { status, since: this.now() };
  }

  /** Immich check, cached for immichTtlMs. Never throws. */
  async immich({ force = false } = {}) {
    const fresh = this.#immich && this.now() - this.#immich.checkedAt < this.immichTtlMs;
    if (fresh && !force) return this.#immich;
    this.#immichCheck ??= this.#checkImmich().finally(() => { this.#immichCheck = null; });
    return this.#immichCheck;
  }

  async #checkImmich() {
    if (!this.library) return (this.#immich = { ok: false, configured: false, checkedAt: this.now(), error: null, album: null });
    try {
      const result = await this.library.verifyAccess({ quiet: true });
      this.#immich = { ok: true, configured: true, checkedAt: this.now(), error: null, album: result?.album ?? null };
    } catch (err) {
      this.#immich = { ok: false, configured: true, checkedAt: this.now(), error: errorMessage(err), album: null };
    }
    return this.#immich;
  }
}
