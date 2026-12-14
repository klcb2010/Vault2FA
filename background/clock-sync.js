// SPDX-License-Identifier: MIT
'use strict';

const CLOCK_SYNC_SETTINGS_KEY = 'clockSyncSettings';
const CLOCK_SYNC_STATE_KEY = 'clockSyncState';
const CLOCK_SYNC_ALARM = 'clockSync';
const CLOCK_SYNC_SOURCES = Object.freeze({
  google: 'https://www.google.com/generate_204',
  cloudflare: 'https://cp.cloudflare.com/',
});
const CLOCK_SYNC_MAX_SOURCES = 3;
const CLOCK_SYNC_TIMEOUT_MS = 5000;
const CLOCK_SYNC_MAX_RTT_MS = 2000;
const DEFAULT_CLOCK_SYNC_SETTINGS = {
  enabled: false,
  sources: ['google'],
  maxOffsetSeconds: 300,
  intervalMinutes: 1440,
};
const DEFAULT_CLOCK_SYNC_STATE = {
  offsetMs: null,
  lastSyncAt: null,
  lastSyncResult: null,
};

let clockSyncTail = Promise.resolve();
let clockSyncRun = null;

function queueClockSyncOperation(operation){
  const result = clockSyncTail.then(operation);
  clockSyncTail = result.catch(() => {});
  return result;
}

function normalizeClockSyncSettings(input = {}){
  const sources = Array.isArray(input.sources)
    ? [...new Set(input.sources.filter(id => typeof id === 'string' && Object.hasOwn(CLOCK_SYNC_SOURCES, id)))].slice(0, CLOCK_SYNC_MAX_SOURCES)
    : [];
  return {
    enabled: input.enabled === true,
    sources: sources.length ? sources : DEFAULT_CLOCK_SYNC_SETTINGS.sources,
    maxOffsetSeconds: Number.isInteger(input.maxOffsetSeconds) && input.maxOffsetSeconds > 0
      && Number.isSafeInteger(input.maxOffsetSeconds * 1000) ? input.maxOffsetSeconds : DEFAULT_CLOCK_SYNC_SETTINGS.maxOffsetSeconds,
    intervalMinutes: Number.isInteger(input.intervalMinutes) && input.intervalMinutes > 0
      && Number.isSafeInteger(input.intervalMinutes * 60000) ? input.intervalMinutes : DEFAULT_CLOCK_SYNC_SETTINGS.intervalMinutes,
  };
}

async function getClockSyncInfo(){
  const stored = await browser.storage.local.get([CLOCK_SYNC_SETTINGS_KEY, CLOCK_SYNC_STATE_KEY]);
  return {
    settings: normalizeClockSyncSettings(stored[CLOCK_SYNC_SETTINGS_KEY] || {}),
    state: Object.assign({}, DEFAULT_CLOCK_SYNC_STATE, stored[CLOCK_SYNC_STATE_KEY]),
  };
}

async function getClockSyncTimestampInfo(){
  // Wait for the stored fallback calibration before generating any code.
  if(typeof otpClockOffsetReady !== 'undefined') await otpClockOffsetReady;
  const stored = await browser.storage.local.get([CLOCK_SYNC_STATE_KEY]).catch(() => ({}));
  const state = stored[CLOCK_SYNC_STATE_KEY] || {};
  // Only trust the newer calibration after an explicitly successful sync.
  // A failed sync must never keep silently applying an old, stale offset.
  const stateIsFresh = state.lastSyncResult === 'success'
    && Number.isFinite(state.offsetMs)
    && Number.isFinite(state.lastSyncAt)
    && Date.now() - state.lastSyncAt >= 0
    && Date.now() - state.lastSyncAt <= 7 * 24 * 60 * 60 * 1000;
  const offsetMs = stateIsFresh
    ? state.offsetMs
    : getOtpClockOffsetSeconds() * 1000;
  return {
    timestamp: Date.now() + offsetMs,
    offsetMs,
    offsetSource: stateIsFresh ? 'clockSyncState' : 'otpClockOffsetSeconds',
    lastSyncAt: stateIsFresh
      ? state.lastSyncAt
      : (otpClockLastSyncedAt || null),
    lastSyncResult: stateIsFresh ? state.lastSyncResult : otpClockLastSyncResult,
  };
}

async function getClockSyncTimestamp(){
  return (await getClockSyncTimestampInfo()).timestamp;
}

function nextClockSyncAt(settings, state, now){
  // A wall clock jump backwards must not postpone the next attempt indefinitely.
  if(!Number.isFinite(state.lastSyncAt) || state.lastSyncAt > now) return now;
  return state.lastSyncAt + settings.intervalMinutes * 60000;
}

async function scheduleClockSyncAlarm(settings, state){
  if(!settings.enabled){
    await browser.alarms.clear(CLOCK_SYNC_ALARM);
    return;
  }
  const now = Date.now();
  const when = nextClockSyncAt(settings, state, now);
  await browser.alarms.create(CLOCK_SYNC_ALARM, { when });
}

async function writeClockSyncSettings(input){
  const settings = normalizeClockSyncSettings(input);
  await browser.storage.local.set({ [CLOCK_SYNC_SETTINGS_KEY]: settings });
  return settings;
}

function saveClockSyncSettings(input){
  return queueClockSyncOperation(async () => {
    const { state } = await getClockSyncInfo();
    const settings = await writeClockSyncSettings(input);
    await scheduleClockSyncAlarm(settings, state);
    return { settings, state };
  });
}

function clearClockSyncOffset(){
  return queueClockSyncOperation(async () => {
    const { state } = await getClockSyncInfo();
    state.offsetMs = null;
    await browser.storage.local.set({ [CLOCK_SYNC_STATE_KEY]: state });
    await appendDebugInfoSafely('Clock sync offset cleared');
    return state;
  });
}

async function sampleClockSyncSource(source, maxOffsetMs){
  const controller = new AbortController();
  const startWallMs = Date.now();
  const startMonotonicMs = performance.now();
  const timeout = setTimeout(() => controller.abort(), CLOCK_SYNC_TIMEOUT_MS);
  try {
    const response = await fetch(CLOCK_SYNC_SOURCES[source], {
      method: 'HEAD',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: controller.signal,
    });
    const rttMs = performance.now() - startMonotonicMs;
    const sample = { source, status: response.status, rttMs: Math.round(rttMs) };
    if(!response.ok) return { ...sample, reason: 'http_error' };
    const serverTimeMs = Date.parse(response.headers.get('Date'));
    if(!Number.isFinite(serverTimeMs)) return { ...sample, reason: 'invalid_date' };
    if(rttMs > CLOCK_SYNC_MAX_RTT_MS) return { ...sample, reason: 'high_latency' };
    if(Math.abs(Date.now() - startWallMs - rttMs) > 1000) return { ...sample, reason: 'clock_changed' };
    const offsetMs = serverTimeMs - (startWallMs + rttMs / 2);
    if(Math.abs(offsetMs) > maxOffsetMs) return { ...sample, offsetMs: Math.round(offsetMs), reason: 'offset_limit' };
    return { ...sample, offsetMs, reason: 'accepted' };
  } catch (_) {
    return {
      source,
      rttMs: Math.round(performance.now() - startMonotonicMs),
      reason: controller.signal.aborted ? 'timeout' : 'network_error',
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function performClockSync(settings, previousState, trigger){
  const samples = await Promise.all(settings.sources.map(async source => {
    const sample = await sampleClockSyncSource(source, settings.maxOffsetSeconds * 1000);
    const { offsetMs, ...details } = sample;
    await appendDebugInfoSafely('Clock sync source completed', {
      trigger,
      ...details,
      offsetMs: Number.isFinite(offsetMs) ? Math.round(offsetMs) : null,
    });
    return sample;
  }));
  const offsets = samples.filter(sample => sample.reason === 'accepted').map(sample => sample.offsetMs);
  const state = {
    offsetMs: offsets.length ? Math.round((Math.min(...offsets) + Math.max(...offsets)) / 2) : previousState.offsetMs,
    lastSyncAt: Date.now(),
    lastSyncResult: offsets.length ? 'success' : 'failed',
  };
  await browser.storage.local.set({ [CLOCK_SYNC_STATE_KEY]: state });
  await appendDebugInfoSafely('Clock sync completed', {
    trigger,
    ...state,
    acceptedSources: offsets.length,
    selectedSources: settings.sources.length,
    maxOffsetSeconds: settings.maxOffsetSeconds,
  });
  return state;
}

function runClockSync(trigger){
  if(clockSyncRun){
    if(trigger === 'manual') clockSyncRun.trigger = trigger;
    return clockSyncRun.promise;
  }

  const run = { trigger };
  clockSyncRun = run;
  run.promise = queueClockSyncOperation(async () => {
    const { settings, state: previousState } = await getClockSyncInfo();
    const now = Date.now();
    const due = settings.enabled && nextClockSyncAt(settings, previousState, now) <= now;
    if(run.trigger !== 'manual' && !due){
      // A manual request arriving while the alarm is rearmed must start its own attempt.
      clockSyncRun = null;
      await scheduleClockSyncAlarm(settings, previousState);
      return { settings, state: previousState };
    }
    let state = previousState;
    try {
      state = await performClockSync(settings, previousState, run.trigger);
      return { settings, state };
    } finally {
      await scheduleClockSyncAlarm(settings, state);
    }
  }).finally(() => {
    if(clockSyncRun === run) clockSyncRun = null;
  });
  return run.promise;
}

function checkClockSync(trigger){
  runClockSync(trigger).catch(err => appendDebugInfoSafely('Clock sync task failed', {
    trigger,
    ...getDebugErrorInfo(err),
  }));
}


// Keep TOTP generation aligned with an authoritative HTTP Date header.
// Load the last known offset before allowing any code-generation request.
const OTP_CLOCK_OFFSET_KEY = 'otpClockOffsetSeconds';
const OTP_CLOCK_SYNC_ALARM = 'vault2fa-clock-sync';
const OTP_CLOCK_SYNC_INTERVAL_MS = 6 * 60 * 60 * 1000;
let otpClockOffsetSeconds = 0;
let otpClockLastSyncedAt = 0;

function getOtpClockOffsetSeconds(){
  return Number.isFinite(otpClockOffsetSeconds) ? otpClockOffsetSeconds : 0;
}

async function loadStoredOtpClockOffset(){
  try {
    const stored = await browser.storage.local.get([
      OTP_CLOCK_OFFSET_KEY,
      'otpClockLastSyncedAt',
      'otpClockLastSyncResult',
    ]);
    const rawOffset = stored && stored[OTP_CLOCK_OFFSET_KEY];
    const rawLastSyncedAt = stored && stored.otpClockLastSyncedAt;
    otpClockLastSyncedAt = Number.isFinite(Number(rawLastSyncedAt)) ? Number(rawLastSyncedAt) : 0;
    otpClockLastSyncResult = stored && stored.otpClockLastSyncResult || null;
    const savedOffset = rawOffset == null || rawOffset === '' ? 0 : Number(rawOffset);
    otpClockOffsetSeconds = Number.isFinite(savedOffset) ? savedOffset : 0;
  } catch (error) {
    otpClockOffsetSeconds = 0;
    if(typeof appendDebugInfo === 'function'){
      await appendDebugInfo('TOTP stored clock offset load failed', {
        error: error && error.message ? error.message : String(error),
        fallbackOffsetSeconds: 0,
      }).catch(() => {});
    }
  }
  if(typeof appendDebugInfo === 'function'){
    await appendDebugInfo('TOTP stored clock offset loaded', {
      offsetSeconds: getOtpClockOffsetSeconds(),
    }).catch(() => {});
  }
  return getOtpClockOffsetSeconds();
}

// Code generation waits for this promise, but does not wait for network sync.
const otpClockOffsetReady = loadStoredOtpClockOffset();

async function performOtpClockSync(){
  const sources = [
    { name:'Google', url:'https://www.google.com/generate_204' },
    { name:'Cloudflare', url:'https://cp.cloudflare.com/' },
  ];
  const failures = [];
  for(const source of sources){
    const controller = new AbortController();
    const requestStartedAt = Date.now();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(source.url, {
        method: 'HEAD',
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'follow',
        signal: controller.signal,
      });
      const responseReceivedAt = Date.now();
      const dateHeader = response.headers.get('date');
      if(!response.ok) throw new Error(source.name + ' returned HTTP ' + response.status);
      if(!dateHeader) throw new Error(source.name + ' response did not include a Date header.');
      const serverTime = Date.parse(dateHeader);
      if(!Number.isFinite(serverTime)) throw new Error(source.name + ' returned an invalid Date header.');
      const roundTripMs = Math.max(0, responseReceivedAt - requestStartedAt);
      const clientMidpoint = requestStartedAt + roundTripMs / 2;
      const offset = Math.round((serverTime - clientMidpoint) / 1000);
      const diagnostic = {
        source: source.name,
        dateHeader,
        serverTimeIso: new Date(serverTime).toISOString(),
        requestStartedAt,
        requestStartedAtIso: new Date(requestStartedAt).toISOString(),
        responseReceivedAt,
        responseReceivedAtIso: new Date(responseReceivedAt).toISOString(),
        roundTripMs,
        clientMidpointIso: new Date(clientMidpoint).toISOString(),
        offsetSeconds: offset,
      };
      if(Math.abs(offset) > 300){
        failures.push({ source:source.name, reason:'clock_too_far_off', offsetSeconds:offset });
        if(typeof appendDebugInfo === 'function'){
          await appendDebugInfo('TOTP clock synchronization source rejected', {
            ...diagnostic,
            reason:'clock_too_far_off',
            storedOffsetSeconds:getOtpClockOffsetSeconds(),
          }).catch(() => {});
        }
        continue;
      }
      otpClockOffsetSeconds = offset;
      await browser.storage.local.set({
        [OTP_CLOCK_OFFSET_KEY]: offset,
        otpClockLastSyncedAt: responseReceivedAt,
        otpClockLastSyncResult: 'success',
      });
      otpClockLastSyncedAt = responseReceivedAt;
      otpClockLastSyncResult = 'success';
      if(typeof appendDebugInfo === 'function'){
        await appendDebugInfo('TOTP clock synchronization completed', {
          ...diagnostic,
          success:true,
          storedOffsetSeconds:getOtpClockOffsetSeconds(),
          previousSourceFailures:failures,
        }).catch(() => {});
      }
      return { success:true, offset, syncedAt:responseReceivedAt, source:source.name };
    } catch(error){
      const detail = {
        source:source.name,
        error:error && error.message ? error.message : String(error),
        reason:controller.signal.aborted ? 'timeout' : 'network_error',
        usingStoredOffsetSeconds:getOtpClockOffsetSeconds(),
      };
      failures.push(detail);
      if(typeof appendDebugInfo === 'function'){
        await appendDebugInfo('TOTP clock synchronization source failed', {
          requestStartedAt,
          requestStartedAtIso:new Date(requestStartedAt).toISOString(),
          responseReceivedAt:Date.now(),
          ...detail,
        }).catch(() => {});
      }
    } finally {
      clearTimeout(timeout);
    }
  }
  otpClockLastSyncResult = 'failed';
  await browser.storage.local.set({ otpClockLastSyncResult:'failed' }).catch(() => {});
  if(typeof appendDebugInfo === 'function'){
    await appendDebugInfo('TOTP clock synchronization failed', {
      reason:'all_sources_failed',
      failures,
      usingStoredOffsetSeconds:getOtpClockOffsetSeconds(),
    }).catch(() => {});
  }
  return { success:false, reason:'all_sources_failed', failures };
}


let otpClockSyncPromise = null;
let otpClockLastAttemptAt = 0;
let otpClockLastSyncResult = null;
const OTP_CLOCK_SYNC_RETRY_COOLDOWN_MS = 2 * 60 * 1000;

function syncOtpClockWithGoogle(){
  if(otpClockSyncPromise) return otpClockSyncPromise;
  otpClockLastAttemptAt = Date.now();
  otpClockSyncPromise = performOtpClockSync().then(result => {
    otpClockLastSyncResult = result && result.success ? 'success' : 'failed';
    return result;
  }).catch(error => {
    otpClockLastSyncResult = 'failed';
    throw error;
  }).finally(() => {
    otpClockSyncPromise = null;
  });
  return otpClockSyncPromise;
}

async function ensureOtpClockSyncFresh(){
  await otpClockOffsetReady;
  const age = Date.now() - otpClockLastSyncedAt;
  if(otpClockLastSyncedAt > 0 && age >= 0 && age < OTP_CLOCK_SYNC_INTERVAL_MS){
    return { success:true, skipped:true, reason:'recently_synced' };
  }
  if(otpClockLastAttemptAt > 0 && Date.now() - otpClockLastAttemptAt < OTP_CLOCK_SYNC_RETRY_COOLDOWN_MS){
    return { success:false, skipped:true, reason:'retry_cooldown' };
  }
  return syncOtpClockWithGoogle();
}

async function initializeOtpClockSync(){
  await otpClockOffsetReady;
  const elapsedSinceSync = Date.now() - otpClockLastSyncedAt;
  if(otpClockLastSyncedAt > 0 && elapsedSinceSync >= 0 && elapsedSinceSync < OTP_CLOCK_SYNC_INTERVAL_MS){
    if(typeof appendDebugInfo === 'function'){
      await appendDebugInfo('TOTP clock startup synchronization skipped', {
        reason: 'recently_synced',
        storedOffsetSeconds: getOtpClockOffsetSeconds(),
        lastSyncedAt: otpClockLastSyncedAt,
        elapsedSinceSyncMs: elapsedSinceSync,
      }).catch(() => {});
    }
    return { success: true, skipped: true, offset: getOtpClockOffsetSeconds() };
  }
  try {
    return await syncOtpClockWithGoogle();
  } catch (_) {
    return { success: false, reason: 'network_error' };
  }
}

if(browser.alarms && browser.alarms.create){
  browser.alarms.create(OTP_CLOCK_SYNC_ALARM, { periodInMinutes: 360 });
}

// Start network synchronization in the background. A failure leaves the
// previously stored offset in place and never blocks TOTP generation.
const otpClockInitialization = initializeOtpClockSync();
