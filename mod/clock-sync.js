// SPDX-License-Identifier: MIT
'use strict';

// Vault2FA uses Unix epoch milliseconds as its only clock representation.
// Local time zones (including UTC+8) are presentation-only and never enter
// the TOTP counter calculation.
const CLOCK_SYNC_SETTINGS_KEY = 'clockSyncSettings';
const CLOCK_SYNC_STATE_KEY = 'clockSyncState';
const CLOCK_SYNC_ALARM = 'clockSync';
const OTP_CLOCK_SYNC_ALARM = 'vault2fa-clock-sync';
const CLOCK_SYNC_INTERVAL_MS = 6 * 60 * 60 * 1000;
const CLOCK_SYNC_RETRY_COOLDOWN_MS = 2 * 60 * 1000;
const CLOCK_SYNC_TIMEOUT_MS = 7000;
const CLOCK_SYNC_MAX_RTT_MS = 2500;
const CLOCK_SYNC_SOURCES = Object.freeze({
  google: 'https://www.google.com/generate_204',
  cloudflare: 'https://cp.cloudflare.com/',
  microsoft: 'https://www.microsoft.com/',
});
const DEFAULT_CLOCK_SYNC_SETTINGS = Object.freeze({
  enabled: true,
  sources: ['google', 'cloudflare', 'microsoft'],
  maxOffsetSeconds: 300,
  intervalMinutes: 360,
});
const DEFAULT_CLOCK_SYNC_STATE = Object.freeze({
  offsetMs: 0,
  lastSyncAt: null,
  lastSyncResult: 'never',
  source: null,
  acceptedSources: [],
});

let clockSyncPromise = null;
let clockSyncLastAttemptAt = 0;
let clockSyncOffsetMs = 0;
let clockSyncOffsetReady = null;

function normalizeClockSyncSettings(input = {}) {
  const sources = Array.isArray(input.sources)
    ? [...new Set(input.sources.filter(id => typeof id === 'string' && Object.hasOwn(CLOCK_SYNC_SOURCES, id)))]
    : [];
  return {
    enabled: input.enabled !== false,
    sources: sources.length ? sources : [...DEFAULT_CLOCK_SYNC_SETTINGS.sources],
    maxOffsetSeconds: Number.isInteger(input.maxOffsetSeconds) && input.maxOffsetSeconds > 0
      ? Math.min(input.maxOffsetSeconds, 3600) : DEFAULT_CLOCK_SYNC_SETTINGS.maxOffsetSeconds,
    intervalMinutes: Number.isInteger(input.intervalMinutes) && input.intervalMinutes > 0
      ? Math.min(input.intervalMinutes, 1440) : DEFAULT_CLOCK_SYNC_SETTINGS.intervalMinutes,
  };
}

async function loadClockSyncState() {
  const stored = await browser.storage.local.get([
    CLOCK_SYNC_SETTINGS_KEY, CLOCK_SYNC_STATE_KEY,
    'otpClockOffsetSeconds', 'otpClockLastSyncedAt', 'otpClockLastSyncResult',
  ]);
  const settings = normalizeClockSyncSettings(stored[CLOCK_SYNC_SETTINGS_KEY] || {});
  let state = Object.assign({}, DEFAULT_CLOCK_SYNC_STATE, stored[CLOCK_SYNC_STATE_KEY] || {});
  // One-time, non-destructive migration of the previous offset. Only migrate
  // a known successful calibration; a failed/unknown legacy value is ignored.
  if (!stored[CLOCK_SYNC_STATE_KEY] && stored.otpClockLastSyncResult === 'success'
      && Number.isFinite(Number(stored.otpClockOffsetSeconds))) {
    const legacyAt = Number(stored.otpClockLastSyncedAt);
    if (Number.isFinite(legacyAt) && legacyAt > 0 && Date.now() - legacyAt >= 0
        && Date.now() - legacyAt <= 7 * 24 * 60 * 60 * 1000) {
      state = {
        ...state,
        offsetMs: Number(stored.otpClockOffsetSeconds) * 1000,
        lastSyncAt: legacyAt,
        lastSyncResult: 'success',
        source: 'legacy-migration',
        acceptedSources: ['legacy-migration'],
      };
      await browser.storage.local.set({ [CLOCK_SYNC_STATE_KEY]: state });
    }
  }
  clockSyncOffsetMs = Number.isFinite(state.offsetMs) ? state.offsetMs : 0;
  return { settings, state };
}

function getClockSyncInfo() {
  return loadClockSyncState();
}

async function getClockSyncTimestampInfo() {
  await clockSyncOffsetReady;
  const { state } = await loadClockSyncState();
  const age = Number.isFinite(state.lastSyncAt) ? Date.now() - state.lastSyncAt : Infinity;
  const fresh = state.lastSyncResult === 'success' && age >= 0 && age <= 7 * 24 * 60 * 60 * 1000;
  const offsetMs = fresh && Number.isFinite(state.offsetMs) ? state.offsetMs : 0;
  clockSyncOffsetMs = offsetMs;
  // Match the reference Authenticator implementation exactly: it rounds
  // Unix epoch milliseconds to the nearest whole second before deriving TOTP.
  // This prevents sub-second rounding differences at 30-second boundaries.
  const systemTimestamp = Date.now();
  const adjustedTimestamp = systemTimestamp + offsetMs;
  const timestamp = Math.round(adjustedTimestamp / 1000) * 1000;
  return {
    timestamp,
    systemTimestamp,
    timestampRounding: 'nearest-second-authenticator-compatible',
    offsetMs,
    offsetSource: fresh ? 'clockSyncState' : 'system-clock',
    lastSyncAt: Number.isFinite(state.lastSyncAt) ? state.lastSyncAt : null,
    lastSyncResult: state.lastSyncResult || 'never',
  };
}

async function getClockSyncTimestamp() {
  return (await getClockSyncTimestampInfo()).timestamp;
}

async function scheduleClockSyncAlarm(settings) {
  if (!browser.alarms || !browser.alarms.create) return;
  if (settings.enabled === false) {
    await browser.alarms.clear(CLOCK_SYNC_ALARM);
    await browser.alarms.clear(OTP_CLOCK_SYNC_ALARM);
    return;
  }
  await browser.alarms.create(CLOCK_SYNC_ALARM, {
    periodInMinutes: settings.intervalMinutes || DEFAULT_CLOCK_SYNC_SETTINGS.intervalMinutes,
  });
  // Retire the former independent alarm so only one scheduler remains active.
  await browser.alarms.clear(OTP_CLOCK_SYNC_ALARM);
}

async function writeClockSyncSettings(input) {
  const settings = normalizeClockSyncSettings(input);
  await browser.storage.local.set({ [CLOCK_SYNC_SETTINGS_KEY]: settings });
  return settings;
}

async function saveClockSyncSettings(input) {
  const settings = await writeClockSyncSettings(input);
  const { state } = await loadClockSyncState();
  await scheduleClockSyncAlarm(settings);
  return { settings, state };
}

async function clearClockSyncOffset() {
  clockSyncOffsetMs = 0;
  const { state } = await loadClockSyncState();
  const next = { ...state, offsetMs: 0, lastSyncAt: null, lastSyncResult: 'cleared', source: null, acceptedSources: [] };
  await browser.storage.local.set({ [CLOCK_SYNC_STATE_KEY]: next });
  await appendDebugInfoSafely('Clock sync offset cleared');
  return next;
}

async function sampleClockSyncSource(source, maxOffsetMs) {
  const startedAt = Date.now();
  return new Promise(async resolve => {
    let settled = false;
    let xhr;
    const finish = result => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    try {
      const sourceUrl = CLOCK_SYNC_SOURCES[source];
      const originPattern = new URL(sourceUrl).origin + '/*';
      let hostPermissionGranted = null;
      let allUrlsPermissionGranted = null;
      let grantedOrigins = [];
      try {
        if (browser.permissions && typeof browser.permissions.contains === 'function') {
          hostPermissionGranted = await browser.permissions.contains({ origins: [originPattern] });
          allUrlsPermissionGranted = await browser.permissions.contains({ origins: ['<all_urls>'] });
        }
        if (browser.permissions && typeof browser.permissions.getAll === 'function') {
          const granted = await browser.permissions.getAll();
          grantedOrigins = Array.isArray(granted.origins) ? granted.origins.slice() : [];
        }
      } catch (_) {}
      const manifestHostPermissions = (browser.runtime.getManifest().host_permissions || []).slice();
      await appendDebugInfoSafely('Clock sync permission diagnostic', {
        source,
        originPattern,
        hostPermissionGranted,
        allUrlsPermissionGranted,
        grantedOrigins,
        manifestHostPermissions,
      });
      // Match the known-good Authenticator Firefox implementation:
      // anonymous XMLHttpRequest (mozAnon) to Google's generate_204 endpoint.
      // Firefox extension fetch() was consistently failing with NetworkError.
      xhr = new XMLHttpRequest({ mozAnon: true });
      xhr.open('HEAD', sourceUrl, true);
      xhr.timeout = CLOCK_SYNC_TIMEOUT_MS;
      xhr.onreadystatechange = () => {
        if (xhr.readyState !== XMLHttpRequest.DONE) return;
        const completedAt = Date.now();
        const rttMs = Math.max(0, completedAt - startedAt);
        const dateHeader = xhr.getResponseHeader('Date');
        const details = {
          source,
          status: xhr.status || 0,
          rttMs,
          dateHeader: dateHeader || null,
          transport: 'XMLHttpRequest-mozAnon',
        };
        if (!dateHeader) {
          finish({ ...details, reason: xhr.status ? 'missing_date' : 'network_error' });
          return;
        }
        const serverTimeMs = Date.parse(dateHeader);
        if (!Number.isFinite(serverTimeMs)) {
          finish({ ...details, reason: 'invalid_date' });
          return;
        }
        // Keep the same calculation as Authenticator: server Date minus the
        // local epoch time at response. This is an integer-second UTC offset;
        // local timezone (UTC+8 included) is never added to TOTP time.
        const offsetMs = Math.round((serverTimeMs - completedAt) / 1000) * 1000;
        if (Math.abs(offsetMs) > maxOffsetMs) {
          finish({ ...details, offsetMs, reason: 'offset_limit' });
          return;
        }
        finish({ ...details, offsetMs, reason: 'accepted' });
      };
      xhr.onerror = () => finish({
        source,
        status: xhr.status || 0,
        rttMs: Math.max(0, Date.now() - startedAt),
        transport: 'XMLHttpRequest-mozAnon',
        reason: 'network_error',
        error: 'XMLHttpRequest onerror',
      });
      xhr.ontimeout = () => finish({
        source,
        status: xhr.status || 0,
        rttMs: Math.max(0, Date.now() - startedAt),
        transport: 'XMLHttpRequest-mozAnon',
        reason: 'timeout',
      });
      xhr.onabort = () => finish({
        source,
        status: xhr.status || 0,
        rttMs: Math.max(0, Date.now() - startedAt),
        transport: 'XMLHttpRequest-mozAnon',
        reason: 'aborted',
      });
      xhr.send();
    } catch (error) {
      finish({
        source,
        rttMs: Math.max(0, Date.now() - startedAt),
        transport: 'XMLHttpRequest-mozAnon',
        reason: 'request_error',
        error: error && error.message ? error.message : String(error),
      });
    }
  });
}

async function performClockSync(settings, previousState, trigger) {
  const samples = await Promise.all(settings.sources.map(source =>
    sampleClockSyncSource(source, settings.maxOffsetSeconds * 1000)));
  for (const sample of samples) {
    const { offsetMs, ...details } = sample;
    await appendDebugInfoSafely('Clock sync source completed', {
      trigger, ...details,
      offsetMs: Number.isFinite(offsetMs) ? Math.round(offsetMs) : null,
    });
  }
  const accepted = samples.filter(sample => sample.reason === 'accepted');
  // A single reachable authoritative source is enough to calibrate; when
  // several work, use their median to reject outliers.
  const offsets = accepted.map(sample => sample.offsetMs).sort((a, b) => a - b);
  let selectedOffset = null;
  if (offsets.length) {
    const middle = Math.floor(offsets.length / 2);
    selectedOffset = offsets.length % 2
      ? offsets[middle] : (offsets[middle - 1] + offsets[middle]) / 2;
  }
  const syncSucceeded = offsets.length > 0;
  const state = {
    offsetMs: syncSucceeded
      ? Math.round(selectedOffset)
      : (Number.isFinite(previousState.offsetMs) ? previousState.offsetMs : 0),
    // Preserve the last successful calibration timestamp after a transient
    // network failure; failed attempts must not make a good offset look new.
    lastSyncAt: syncSucceeded ? Date.now() : previousState.lastSyncAt,
    lastSyncResult: syncSucceeded ? 'success' : (previousState.lastSyncResult === 'success' ? 'success' : 'failed'),
    lastAttemptAt: Date.now(),
    lastAttemptResult: syncSucceeded ? 'success' : 'failed',
    source: syncSucceeded ? (accepted.map(sample => sample.source).join(',') || null) : previousState.source,
    acceptedSources: syncSucceeded ? accepted.map(sample => sample.source) : (previousState.acceptedSources || []),
    failures: samples.filter(sample => sample.reason !== 'accepted').map(sample => ({
      source: sample.source, reason: sample.reason, status: sample.status || null,
    })),
  };
  await browser.storage.local.set({ [CLOCK_SYNC_STATE_KEY]: state });
  clockSyncOffsetMs = state.offsetMs;
  await appendDebugInfoSafely('Clock sync completed', {
    trigger, offsetMs: state.offsetMs, lastSyncResult: state.lastSyncResult,
    acceptedSources: state.acceptedSources, failures: state.failures,
    timezoneOffsetMinutes: new Date().getTimezoneOffset(),
    timeBasis: 'unix-epoch-ms-utc',
  });
  return state;
}

async function runClockSync(trigger = 'manual') {
  if (clockSyncPromise) return clockSyncPromise;
  clockSyncLastAttemptAt = Date.now();
  clockSyncPromise = (async () => {
    const { settings, state } = await loadClockSyncState();
    if (settings.enabled === false && trigger !== 'manual') return { settings, state };
    const nextState = await performClockSync(settings, state, trigger);
    await scheduleClockSyncAlarm(settings);
    return { settings, state: nextState };
  })().finally(() => { clockSyncPromise = null; });
  return clockSyncPromise;
}

function checkClockSync(trigger) {
  runClockSync(trigger).catch(error => appendDebugInfoSafely('Clock sync task failed', {
    trigger, error: error && error.message ? error.message : String(error),
  }));
}

// Compatibility with existing message handlers and alarm listeners.
function syncOtpClockWithGoogle() {
  return runClockSync('legacy-alarm').then(result => ({
    success: result.state.lastSyncResult === 'success',
    offset: Math.round((result.state.offsetMs || 0) / 1000),
    offsetMs: result.state.offsetMs || 0,
    syncedAt: result.state.lastSyncAt,
    source: result.state.source,
  }));
}

async function ensureOtpClockSyncFresh() {
  await clockSyncOffsetReady;
  const { settings, state } = await loadClockSyncState();
  if (settings.enabled === false) return { success: false, skipped: true, reason: 'disabled' };
  const age = Number.isFinite(state.lastSyncAt) ? Date.now() - state.lastSyncAt : Infinity;
  if (state.lastSyncResult === 'success' && age >= 0 && age < CLOCK_SYNC_INTERVAL_MS) {
    return { success: true, skipped: true, reason: 'recently_synced' };
  }
  if (clockSyncLastAttemptAt && Date.now() - clockSyncLastAttemptAt < CLOCK_SYNC_RETRY_COOLDOWN_MS) {
    return { success: false, skipped: true, reason: 'retry_cooldown' };
  }
  return syncOtpClockWithGoogle();
}

async function initializeOtpClockSync() {
  await clockSyncOffsetReady;
  const { settings, state } = await loadClockSyncState();
  await scheduleClockSyncAlarm(settings);
  const age = Number.isFinite(state.lastSyncAt) ? Date.now() - state.lastSyncAt : Infinity;
  if (settings.enabled && (state.lastSyncResult !== 'success' || age < 0 || age >= CLOCK_SYNC_INTERVAL_MS)) {
    return syncOtpClockWithGoogle();
  }
  return { success: true, skipped: true, offsetMs: state.offsetMs || 0 };
}

const otpClockOffsetReady = Promise.resolve().then(async () => {
  const stored = await browser.storage.local.get(['clockSyncState', 'otpClockOffsetSeconds']);
  const state = stored.clockSyncState || {};
  clockSyncOffsetMs = Number.isFinite(state.offsetMs) ? state.offsetMs : 0;
  return clockSyncOffsetMs;
});
clockSyncOffsetReady.catch(() => {});
const otpClockInitialization = initializeOtpClockSync();
