import { openDatabase } from './database.js';

const PAUSED_KEY = 'paused';

/** @implements {import('../../core/ports.js').JobRepository} */
export class SqliteJobRepository {
  #db;
  #sql;

  constructor(file) {
    this.#db = openDatabase(file);
    const prepare = sql => this.#db.prepare(sql);
    this.#sql = {
      has: prepare('SELECT 1 FROM jobs WHERE id = ?'),
      enqueue: prepare(`INSERT OR IGNORE INTO jobs (id, filename, mimetype, timestamp, status)
                        VALUES (@id, @filename, @mimetype, @takenAt, 'pending')`),
      nextBatch: prepare(`SELECT * FROM jobs WHERE status IN ('pending', 'uploaded') AND next_attempt_at <= ?
                          ORDER BY timestamp, id LIMIT ?`),
      markUploaded: prepare("UPDATE jobs SET status = 'uploaded', asset_id = ?, last_error = NULL WHERE id = ?"),
      markDone: prepare("UPDATE jobs SET status = 'done', last_error = NULL WHERE id = ?"),
      scheduleRetry: prepare('UPDATE jobs SET attempts = attempts + 1, last_error = ?, next_attempt_at = ? WHERE id = ?'),
      markFailed: prepare("UPDATE jobs SET attempts = attempts + 1, last_error = ?, status = 'failed' WHERE id = ?"),
      retryFailed: prepare(`UPDATE jobs SET status = CASE WHEN asset_id IS NULL THEN 'pending' ELSE 'uploaded' END,
                            attempts = 0, next_attempt_at = 0 WHERE status = 'failed'`),
      stats: prepare('SELECT status, COUNT(*) AS count FROM jobs GROUP BY status'),
      recentErrors: prepare(`SELECT * FROM jobs WHERE last_error IS NOT NULL AND status != 'done'
                             ORDER BY timestamp DESC LIMIT ?`),
      resetBackfill: prepare("DELETE FROM settings WHERE key LIKE 'backfill:%'"),
      getSetting: prepare('SELECT value FROM settings WHERE key = ?'),
      exportItem: prepare('SELECT * FROM export_items WHERE sha1 = ?'),
      exportedCount: prepare("SELECT COUNT(*) AS count FROM export_items WHERE status IN ('imported', 'in-immich')"),
      recordExportItem: prepare(`INSERT INTO export_items (sha1, name, taken_at, status, asset_id, updated_at)
                                 VALUES (@sha1, @name, @takenAt, @status, @assetId, @updatedAt)
                                 ON CONFLICT(sha1) DO UPDATE SET status = excluded.status, asset_id = excluded.asset_id,
                                   updated_at = excluded.updated_at`),
      bridgeMedia: prepare("SELECT timestamp, mimetype FROM jobs WHERE status != 'failed'"),
      importsByMonth: prepare(`SELECT month, SUM(photos) AS photos, SUM(videos) AS videos
                               FROM (
                                 SELECT strftime('%Y-%m', timestamp, 'unixepoch') AS month,
                                   SUM(mimetype LIKE 'image/%') AS photos, SUM(mimetype LIKE 'video/%') AS videos
                                 FROM jobs WHERE status = 'done' AND timestamp >= ? GROUP BY month
                                 UNION ALL
                                 SELECT strftime('%Y-%m', taken_at, 'unixepoch') AS month,
                                   SUM(name LIKE '%-PHOTO-%') AS photos,
                                   SUM(name LIKE '%-VIDEO-%' OR name LIKE '%-GIF-%') AS videos
                                 FROM export_items WHERE status IN ('imported', 'in-immich') AND taken_at >= ? GROUP BY month
                               )
                               GROUP BY month ORDER BY month`),
      lastImport: prepare(`SELECT MAX(timestamp) AS ts FROM (
                             SELECT MAX(timestamp) AS timestamp FROM jobs WHERE status = 'done'
                             UNION ALL
                             SELECT MAX(taken_at) AS timestamp FROM export_items WHERE status IN ('imported', 'in-immich')
                           )`),
      backfillSettings: prepare("SELECT key, value FROM settings WHERE key LIKE 'backfill:%'"),
      setSetting: prepare(`INSERT INTO settings (key, value) VALUES (?, ?)
                           ON CONFLICT(key) DO UPDATE SET value = excluded.value`),
    };
  }

  has(id) {
    return Boolean(this.#sql.has.get(id));
  }

  enqueue(job) {
    return this.#sql.enqueue.run(job).changes > 0;
  }

  nextBatch(now, limit) {
    return this.#sql.nextBatch.all(now, limit).map(toJob);
  }

  markUploaded(id, assetId) {
    this.#sql.markUploaded.run(assetId, id);
  }

  markDone(id) {
    this.#sql.markDone.run(id);
  }

  recordFailure(id, error, retryAt) {
    if (retryAt == null) this.#sql.markFailed.run(error, id);
    else this.#sql.scheduleRetry.run(error, retryAt, id);
  }

  retryFailed() {
    return this.#sql.retryFailed.run().changes;
  }

  stats() {
    const counts = { pending: 0, uploaded: 0, done: 0, failed: 0 };
    for (const { status, count } of this.#sql.stats.all()) counts[status] = count;
    return counts;
  }

  recentErrors(limit = 5) {
    return this.#sql.recentErrors.all(limit).map(toJob);
  }

  /** Forgets completed history scans, so the next start scans again. */
  resetBackfill() {
    return this.#sql.resetBackfill.run().changes;
  }

  /** @returns {{status: string, assetId: string|null}|undefined} what an earlier export import did with this file */
  exportItem(sha1) {
    const row = this.#sql.exportItem.get(sha1);
    return row && { status: row.status, assetId: row.asset_id };
  }

  recordExportItem({ sha1, name, takenAt, status, assetId = null }) {
    this.#sql.recordExportItem.run({ sha1, name, takenAt, status, assetId, updatedAt: Date.now() });
  }

  /** Send time (Unix seconds) and kind of every message the bridge itself imported or queued. */
  bridgeMedia() {
    return this.#sql.bridgeMedia.all().map(row => ({ timestamp: row.timestamp, kind: row.mimetype.split('/')[0] }));
  }

  /** Photos and videos imported per month (by send date) since `sinceSeconds`. */
  importsByMonth(sinceSeconds) {
    return this.#sql.importsByMonth.all(sinceSeconds, sinceSeconds)
      .map(row => ({ month: row.month, photos: row.photos, videos: row.videos }));
  }

  /** Number of media items successfully added by either the WhatsApp bridge or chat-export importer. */
  importedCount() {
    return this.stats().done + this.#sql.exportedCount.get().count;
  }

  /** Send time (Unix seconds) of the newest imported media, regardless of source, or null. */
  lastImport() {
    return this.#sql.lastImport.get().ts ?? null;
  }

  /** @returns {{complete: boolean, following: boolean}} whether a history scan finished or is in progress */
  backfillState() {
    const rows = this.#sql.backfillSettings.all();
    return {
      complete: rows.some(row => row.key.startsWith('backfill:v2:') && row.value === 'complete'),
      following: rows.some(row => row.key.startsWith('backfill:sync:') && row.value !== ''),
    };
  }

  isPaused() {
    return this.getSetting(PAUSED_KEY) === 'true';
  }

  setPaused(paused) {
    this.setSetting(PAUSED_KEY, String(paused));
  }

  getSetting(key) {
    return this.#sql.getSetting.get(key)?.value;
  }

  setSetting(key, value) {
    this.#sql.setSetting.run(key, value);
  }

  close() {
    if (this.#db.open) this.#db.close();
  }
}

function toJob(row) {
  return {
    id: row.id,
    filename: row.filename,
    mimetype: row.mimetype,
    takenAt: row.timestamp,
    status: row.status,
    assetId: row.asset_id,
    attempts: row.attempts,
    lastError: row.last_error,
  };
}
