import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { SendError } from '../../core/birthdayScheduler.js';
import {
  DEFAULT_SETTINGS, GROUP_PLACEHOLDERS, PLACEHOLDERS, isValidTime, joinNames, phoneToChatId, planOccurrences, scheduleOptions, validateBirthday,
} from '../../domain/birthdays.js';

const MONITOR_PATHS = new Set(['/healthz', '/api/homepage']);
const MONTHS_FR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/**
 * The web UI and its JSON API. It runs inside the bridge because only one process can use the WhatsApp
 * session. Logins are left to the reverse proxy (Traefik + Authelia); with UI_TRUSTED_PROXIES set, every
 * other address is refused, so the proxy cannot be bypassed from the LAN.
 *
 * @param {object} deps
 * @param {ReturnType<import('../../config.js').loadConfig>} deps.config
 * @param {import('../sqlite/sqliteJobRepository.js').SqliteJobRepository} deps.jobs
 * @param {import('../sqlite/sqliteBirthdayRepository.js').SqliteBirthdayRepository} deps.birthdays
 * @param {import('../../core/birthdayScheduler.js').BirthdayScheduler} deps.scheduler
 * @param {import('../../core/bridgeStatus.js').BridgeStatus} deps.status
 */
export function createHttpServer({ config, jobs, birthdays, scheduler, sender, status, logger, version, now = Date.now }) {
  const { trustedProxies, monitorIps, webDir, immichPublicUrl } = config.ui;
  const app = Fastify({ logger: false, bodyLimit: 1024 * 1024 });
  const timeZone = config.timeZone;

  app.addHook('onRequest', async (req, reply) => {
    const ip = clientIp(req);
    const allowed = !trustedProxies.length || trustedProxies.includes(ip)
      || (MONITOR_PATHS.has(req.routeOptions.url) && monitorIps.includes(ip));
    if (!allowed) {
      logger.warn('Refused web UI request from an untrusted address', { ip, url: req.url });
      return reply.code(403).send({ error: 'Accès refusé' });
    }
    // Cross-site forms can't send JSON without a CORS preflight, which this server never allows.
    if (!['GET', 'HEAD'].includes(req.method) && !String(req.headers['content-type']).startsWith('application/json')) {
      return reply.code(415).send({ error: 'Content-Type application/json attendu' });
    }
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof SendError) return reply.code(err.status).send({ error: err.message });
    if (err.validation || err.statusCode === 400) return reply.code(400).send({ error: err.message });
    logger.error('Web UI request failed', { url: req.url, err });
    return reply.code(err.statusCode ?? 500).send({ error: err.message ?? 'Erreur interne' });
  });

  // Each person with their next occurrence; grouping is worked out over everyone, whatever `list` holds.
  const withNext = (list, at = now()) => {
    const settings = birthdays.settings();
    const plans = planOccurrences(birthdays.list(), at, scheduleOptions(settings, timeZone), settings);
    const last = birthdays.lastScheduledSends();
    return list
      .map(b => ({ ...b, next: plans.get(b.id), lastSend: last.get(b.id) ?? null }))
      .sort((a, b) => a.next.daysUntil - b.next.daysUntil || a.next.sendAt - b.next.sendAt || a.name.localeCompare(b.name, 'fr'));
  };
  const settingsResponse = settings => ({
    ...settings, timeZone, placeholders: PLACEHOLDERS, groupPlaceholders: GROUP_PLACEHOLDERS, defaults: DEFAULT_SETTINGS,
  });
  const requireWhatsApp = () => {
    if (status.whatsapp.state !== 'ready') throw new SendError("WhatsApp n'est pas encore connecté", 503);
  };
  const idParam = req => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw new SendError('Identifiant invalide');
    return id;
  };

  // --- Monitoring -------------------------------------------------------------------------------------
  app.get('/healthz', async (req, reply) => {
    const ready = status.whatsapp.state === 'ready';
    return reply.code(ready ? 200 : 503).send({ status: ready ? 'ok' : 'degraded', whatsapp: status.whatsapp.state, version });
  });

  app.get('/api/homepage', async () => {
    const [next] = withNext(birthdays.list().filter(b => b.enabled));
    const stats = jobs.stats();
    return {
      whatsapp: WHATSAPP_LABELS[status.whatsapp.state] ?? status.whatsapp.state,
      nextBirthday: next ? `${joinNames([next.name, ...next.next.groupWith.map(o => o.name)])} · ${countdown(next.next.daysUntil)}` : '—',
      imported: jobs.importedCount(),
      pending: stats.pending + stats.uploaded,
      failed: stats.failed,
      messagesSent: birthdays.sendStats().sent,
    };
  });

  // --- Overview ---------------------------------------------------------------------------------------
  app.get('/api/overview', async req => {
    const immich = await status.immich();
    const settings = birthdays.settings();
    const all = birthdays.list();
    const stats = jobs.stats();
    stats.done = jobs.importedCount();
    return {
      version, now: now(), startedAt: status.startedAt, timeZone, dryRun: config.dryRun,
      user: req.headers['remote-name'] ?? req.headers['remote-user'] ?? null,
      groupConfigured: Boolean(config.groupId),
      whatsapp: status.whatsapp,
      immich: {
        ...immich,
        albumName: config.immich.albumName,
        url: immichPublicUrl ?? null,
        albumUrl: immichPublicUrl && immich.album ? `${immichPublicUrl}/albums/${immich.album.id}` : null,
      },
      uploads: {
        stats, paused: jobs.isPaused(), lastImport: jobs.lastImport(),
        recentErrors: jobs.recentErrors(5).map(job => ({ id: job.id, status: job.status, attempts: job.attempts, error: job.lastError, takenAt: job.takenAt })),
      },
      backfill: { ...jobs.backfillState(), run: status.backfill },
      birthdays: {
        enabled: settings.enabled, simulate: settings.simulate, sendFrom: settings.sendFrom, sendTo: settings.sendTo,
        total: all.length, active: all.filter(b => b.enabled).length,
        upcoming: withNext(all.filter(b => b.enabled)).slice(0, 6),
        sendStats: birthdays.sendStats(),
      },
      recentSends: birthdays.sends(8),
    };
  });

  app.get('/api/stats/imports', async req => {
    const months = Math.min(Math.max(Number(req.query.months) || 12, 1), 120);
    const start = new Date(now());
    start.setUTCDate(1);
    start.setUTCMonth(start.getUTCMonth() - months + 1);
    start.setUTCHours(0, 0, 0, 0);
    const rows = new Map(jobs.importsByMonth(Math.floor(start.getTime() / 1000)).map(r => [r.month, r]));
    const series = [];
    for (let i = 0; i < months; i++) {
      const d = new Date(start);
      d.setUTCMonth(start.getUTCMonth() + i);
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const row = rows.get(key);
      series.push({ month: key, label: `${MONTHS_FR[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`, photos: row?.photos ?? 0, videos: row?.videos ?? 0 });
    }
    return series;
  });

  // --- Birthdays --------------------------------------------------------------------------------------
  app.get('/api/birthdays', async () => withNext(birthdays.list()));

  app.post('/api/birthdays', async (req, reply) => {
    const input = parseBirthday(req.body);
    return reply.code(201).send(withNext([birthdays.create(input)])[0]);
  });

  app.post('/api/birthdays/import', async req => {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!items.length) throw new SendError('Aucune ligne à importer');
    const parsed = items.map((item, index) => {
      try {
        return parseBirthday(item);
      } catch (err) {
        throw new SendError(`Ligne ${index + 1} (${item?.name ?? '?'}) : ${err.message}`);
      }
    });
    return { created: birthdays.createMany(parsed).length };
  });

  app.put('/api/birthdays/:id', async req => {
    const updated = birthdays.update(idParam(req), parseBirthday(req.body));
    if (!updated) throw new SendError('Anniversaire introuvable', 404);
    return withNext([updated])[0];
  });

  app.patch('/api/birthdays/:id', async req => {
    const existing = birthdays.get(idParam(req));
    if (!existing) throw new SendError('Anniversaire introuvable', 404);
    const updated = birthdays.update(existing.id, parseBirthday({ ...existing, ...req.body }));
    return withNext([updated])[0];
  });

  app.delete('/api/birthdays/:id', async (req, reply) => {
    if (!birthdays.remove(idParam(req))) throw new SendError('Anniversaire introuvable', 404);
    return reply.code(204).send();
  });

  app.post('/api/birthdays/:id/test', async req => {
    requireWhatsApp();
    return scheduler.sendNow(idParam(req), { kind: 'test' });
  });

  app.post('/api/birthdays/:id/send', async req => {
    requireWhatsApp();
    return scheduler.sendNow(idParam(req), { kind: 'manual' });
  });

  app.post('/api/preview/send', async req => {
    requireWhatsApp();
    return scheduler.sendPreview(String(req.body?.text ?? ''));
  });

  // Read-only: asks WhatsApp whether the number has an account. Sends nothing.
  app.post('/api/whatsapp/check', async req => {
    const chatId = phoneToChatId(req.body?.phone);
    if (!chatId) throw new SendError('Numéro invalide (format international attendu)');
    requireWhatsApp();
    if (!sender?.lidForPhone) return { chatId, onWhatsApp: null };
    return { chatId, onWhatsApp: Boolean(await sender.lidForPhone(chatId)) };
  });

  // --- Settings and history ---------------------------------------------------------------------------
  app.get('/api/settings', async () => ({
    ...settingsResponse(birthdays.settings()),
  }));

  app.put('/api/settings', async req => {
    const body = req.body ?? {};
    const current = birthdays.settings();
    for (const key of ['sendFrom', 'sendTo']) {
      if (body[key] != null && !isValidTime(body[key])) throw new SendError("Heure d'envoi invalide (HH:MM)");
    }
    if ((body.sendTo ?? current.sendTo) < (body.sendFrom ?? current.sendFrom)) throw new SendError("La fin de la plage doit suivre son début");
    for (const key of ['templates', 'groupTemplates']) {
      if (body[key] != null && (!Array.isArray(body[key]) || !body[key].some(t => String(t).trim()))) {
        throw new SendError('Il faut au moins un modèle de message');
      }
    }
    const saved = birthdays.saveSettings({
      ...current, ...pick(body, ['enabled', 'simulate', 'sendFrom', 'sendTo', 'templates', 'groupSameDay', 'groupTemplates']),
    });
    logger.info('Birthday settings updated', { enabled: saved.enabled, simulate: saved.simulate, window: `${saved.sendFrom}-${saved.sendTo}` });
    // A changed time or switch may make a message due right away.
    void scheduler.tick();
    return settingsResponse(saved);
  });

  app.get('/api/sends', async req => birthdays.sends(Math.min(Number(req.query.limit) || 100, 500)));

  app.post('/api/sends/:id/retry', async req => {
    requireWhatsApp();
    return scheduler.retry(idParam(req));
  });

  // --- Bridge controls (same as the CLI) --------------------------------------------------------------
  app.post('/api/bridge/pause', async () => {
    jobs.setPaused(true);
    logger.info('Paused from the web UI');
    return { paused: true };
  });
  app.post('/api/bridge/resume', async () => {
    jobs.setPaused(false);
    logger.info('Resumed from the web UI');
    return { paused: false };
  });
  app.post('/api/bridge/retry-failed', async () => ({ requeued: jobs.retryFailed() }));
  app.post('/api/bridge/rescan', async () => ({ reset: jobs.resetBackfill() > 0 }));
  app.post('/api/immich/check', async () => status.immich({ force: true }));

  // --- Static UI --------------------------------------------------------------------------------------
  if (fs.existsSync(path.join(webDir, 'index.html'))) {
    app.register(fastifyStatic, { root: webDir, wildcard: false, maxAge: '1h' });
    // Client-side routes all serve the app shell.
    app.setNotFoundHandler((req, reply) => {
      if (req.method !== 'GET' || req.url.startsWith('/api/')) return reply.code(404).send({ error: 'Introuvable' });
      return reply.header('Cache-Control', 'no-cache').sendFile('index.html');
    });
  } else {
    logger.warn('Web UI files not found; only the API is served (build them with: npm run build:web)', { webDir });
  }

  return app;
}

const WHATSAPP_LABELS = {
  starting: 'Démarrage', qr: 'QR code à scanner', authenticated: 'Authentifié', loading: 'Chargement', ready: 'Connecté',
  disconnected: 'Déconnecté',
};

function countdown(days) {
  if (days === 0) return "aujourd'hui";
  if (days === 1) return 'demain';
  return `dans ${days} j`;
}

function clientIp(req) {
  return String(req.socket.remoteAddress ?? '').replace(/^::ffff:/, '');
}

function pick(object, keys) {
  return Object.fromEntries(keys.filter(key => object[key] !== undefined).map(key => [key, object[key]]));
}

const optionalText = value => (typeof value === 'string' && value.trim() ? value.trim() : null);
const optionalInt = value => (value === '' || value == null ? null : Number(value));

/** Request body -> birthday fields; throws a SendError listing every problem. */
export function parseBirthday(body = {}) {
  const birthday = {
    name: String(body.name ?? '').trim(),
    month: Number(body.month),
    day: Number(body.day),
    year: optionalInt(body.year),
    phone: optionalText(body.phone),
    target: body.target === 'private' ? 'private' : 'group',
    sendTime: optionalText(body.sendTime),
    sendTimeEnd: optionalText(body.sendTime) ? optionalText(body.sendTimeEnd) : null,
    message: optionalText(body.message),
    notes: optionalText(body.notes),
    enabled: body.enabled !== false,
  };
  const errors = validateBirthday(birthday);
  if (errors.length) throw new SendError(errors.join(' · '));
  return birthday;
}
