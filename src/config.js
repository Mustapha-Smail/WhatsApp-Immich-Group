import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { FIXTURE_GROUP_ID } from './adapters/fixtures/fixtureSource.js';
import { isValidTimeZone } from './domain/time.js';

const DEFAULT_WEB_DIR = fileURLToPath(new URL('../web/dist', import.meta.url));

export class ConfigError extends Error {
  name = 'ConfigError';
}

/**
 * Names set in the env file that are overridden by a different value from the shell.
 * `node --env-file` never overrides existing variables, so e.g. an IMMICH_API_KEY exported in
 * ~/.zshrc silently wins over the one in .env.
 */
export function shadowedEnvVars(file = '.env', env = process.env) {
  let fromFile;
  try {
    fromFile = parseEnv(fs.readFileSync(file, 'utf8'));
  } catch {
    return [];
  }
  return Object.keys(fromFile).filter(name => env[name] !== undefined && env[name] !== fromFile[name]);
}

/** Parses and validates the environment. Reports every problem at once. */
export function loadConfig(env = process.env) {
  const errors = [];
  const str = name => env[name]?.trim() || undefined;
  const bool = (name, fallback) => {
    const raw = str(name)?.toLowerCase();
    if (raw === undefined) return fallback;
    if (['true', '1', 'yes'].includes(raw)) return true;
    if (['false', '0', 'no'].includes(raw)) return false;
    errors.push(`${name} must be true or false`);
    return fallback;
  };
  const int = (name, fallback, min = 0) => {
    const raw = str(name);
    if (raw === undefined) return fallback;
    const value = Number(raw);
    if (Number.isInteger(value) && value >= min) return value;
    errors.push(`${name} must be an integer >= ${min}`);
    return fallback;
  };
  const oneOf = (name, values, fallback) => {
    const raw = str(name)?.toLowerCase();
    if (raw === undefined) return fallback;
    if (values.includes(raw)) return raw;
    errors.push(`${name} must be one of: ${values.join(', ')}`);
    return fallback;
  };

  const ipList = name => (str(name) ?? '').split(',').map(ip => ip.trim()).filter(Boolean);

  const dryRun = bool('DRY_RUN', false);
  // Birthdays are sent at local times; containers run in UTC.
  const timeZone = str('TIMEZONE') ?? str('EXPORT_TIMEZONE') ?? 'Europe/Paris';
  if (!isValidTimeZone(timeZone)) errors.push(`TIMEZONE ${timeZone} is not a valid time zone (use e.g. Europe/Paris)`);
  const source = oneOf('MESSAGE_SOURCE', ['whatsapp', 'fixtures'], 'whatsapp');
  const dataDir = path.resolve(str('DATA_DIR') ?? 'data');
  // Dry runs keep their own queue and state so they never mark real messages as imported.
  const stateDir = dryRun ? path.join(dataDir, 'dry-run') : dataDir;
  const fixturesDir = str('FIXTURES_DIR');
  const immichUrl = str('IMMICH_URL')?.replace(/\/+$/, '');
  if (immichUrl && !/^https?:\/\/[^/]+/.test(immichUrl)) errors.push('IMMICH_URL must start with http:// or https://');
  if (source === 'fixtures' && !fixturesDir) errors.push('FIXTURES_DIR is required when MESSAGE_SOURCE=fixtures');

  const config = {
    dryRun,
    runOnce: bool('RUN_ONCE', false),
    source,
    fixturesDir: fixturesDir && path.resolve(fixturesDir),
    groupId: str('WHATSAPP_GROUP_ID') ?? (source === 'fixtures' ? FIXTURE_GROUP_ID : undefined),
    chromiumPath: str('PUPPETEER_EXECUTABLE_PATH'),
    whatsappTimeoutMs: int('WHATSAPP_TIMEOUT_MS', 600_000, 10_000),
    whatsappReadyTimeoutMs: int('WHATSAPP_READY_TIMEOUT_MS', 300_000, 10_000),
    watchNewMessages: bool('WATCH_NEW_MESSAGES', true),
    timeZone,
    ui: {
      // 0 = no web UI.
      port: int('UI_PORT', 0),
      host: str('UI_HOST') ?? '0.0.0.0',
      // Only these addresses may use the UI (the reverse proxy that does the login). Empty = anyone.
      trustedProxies: ipList('UI_TRUSTED_PROXIES'),
      // These may also read /healthz and /api/homepage (dashboard widgets, uptime monitors).
      monitorIps: ipList('UI_MONITOR_IPS'),
      webDir: str('UI_WEB_DIR') ? path.resolve(str('UI_WEB_DIR')) : DEFAULT_WEB_DIR,
      immichPublicUrl: str('IMMICH_PUBLIC_URL')?.replace(/\/+$/, ''),
    },
    paths: {
      dataDir,
      stateDir,
      authDir: path.join(dataDir, 'auth'),
      webCacheDir: path.join(dataDir, 'web-cache'),
      pendingDir: path.join(stateDir, 'pending'),
      database: path.join(stateDir, 'state.sqlite'),
    },
    immich: {
      url: immichUrl,
      apiKey: str('IMMICH_API_KEY'),
      albumName: str('ALBUM_NAME') ?? 'Family WhatsApp',
      deviceId: str('DEVICE_ID') ?? 'wa-family-bridge',
      timeoutMs: int('IMMICH_TIMEOUT_MS', 120_000, 1000),
    },
    media: { maxBytes: int('MAX_MEDIA_MB', 200, 1) * 1024 * 1024 },
    backfill: {
      enabled: bool('BACKFILL_ENABLED', true),
      limit: int('BACKFILL_LIMIT', 0),
      once: bool('BACKFILL_ONCE', true),
      delayMs: int('BACKFILL_DELAY_MS', 250),
      settleMs: int('BACKFILL_SETTLE_MS', 180_000),
      maxWaitMs: int('BACKFILL_MAX_WAIT_MS', 0),
    },
    uploads: {
      intervalMs: int('UPLOAD_INTERVAL_MS', 60_000, 1000),
      maxAttempts: int('MAX_ATTEMPTS', 8, 1),
    },
    log: {
      level: oneOf('LOG_LEVEL', ['debug', 'info', 'warn', 'error'], 'info'),
      format: oneOf('LOG_FORMAT', ['pretty', 'json'], 'pretty'),
    },
  };
  if (errors.length) throw new ConfigError(errors.join('; '));
  return config;
}

/** Checks needed to run the bridge itself (the control CLI needs fewer). */
export function assertRunnable(config) {
  const { url, apiKey } = config.immich;
  if (!config.dryRun && !(url && apiKey)) {
    throw new ConfigError('IMMICH_URL and IMMICH_API_KEY are required (or set DRY_RUN=true)');
  }
  if (Boolean(url) !== Boolean(apiKey)) {
    throw new ConfigError('Set both IMMICH_URL and IMMICH_API_KEY, or neither (dry run only)');
  }
}
