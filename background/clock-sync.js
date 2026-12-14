// SPDX-License-Identifier: MIT
'use strict';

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

// All TOTP entry points must use this single adjusted Unix timestamp.
function getClockSyncTimestamp(){
  return Date.now() + getOtpClockOffsetSeconds() * 1000;
}

async function loadStoredOtpClockOffset(){
  try {
    const stored = await browser.storage.local.get([
      OTP_CLOCK_OFFSET_KEY,
      'otpClockLastSyncedAt',
    ]);
    const rawOffset = stored && stored[OTP_CLOCK_OFFSET_KEY];
    const rawLastSyncedAt = stored && stored.otpClockLastSyncedAt;
    otpClockLastSyncedAt = Number.isFinite(Number(rawLastSyncedAt)) ? Number(rawLastSyncedAt) : 0;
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

async function syncOtpClockWithGoogle(){
  const controller = new AbortController();
  const requestStartedAt = Date.now();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch('https://www.google.com/generate_204', {
      method: 'HEAD',
      cache: 'no-store',
      credentials: 'omit',
      signal: controller.signal,
    });
    const responseReceivedAt = Date.now();
    const dateHeader = response.headers.get('date');
    if(!dateHeader) throw new Error('Google time response did not include a Date header.');
    const serverTime = new Date(dateHeader).getTime();
    if(!Number.isFinite(serverTime)) throw new Error('Google returned an invalid Date header.');

    // HTTP Date has one-second precision. Use the request midpoint to reduce
    // the effect of network latency on the measured clock offset.
    const roundTripMs = Math.max(0, responseReceivedAt - requestStartedAt);
    const clientMidpoint = requestStartedAt + roundTripMs / 2;
    const offset = Math.round((serverTime - clientMidpoint) / 1000);
    const diagnostic = {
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
      if(typeof appendDebugInfo === 'function'){
        await appendDebugInfo('TOTP clock synchronization rejected', {
          ...diagnostic,
          reason: 'clock_too_far_off',
          storedOffsetSeconds: getOtpClockOffsetSeconds(),
        }).catch(() => {});
      }
      return { success: false, reason: 'clock_too_far_off', offset };
    }

    otpClockOffsetSeconds = offset;
    await browser.storage.local.set({
      [OTP_CLOCK_OFFSET_KEY]: offset,
      otpClockLastSyncedAt: responseReceivedAt,
    });
    otpClockLastSyncedAt = responseReceivedAt;
    if(typeof appendDebugInfo === 'function'){
      await appendDebugInfo('TOTP clock synchronization completed', {
        ...diagnostic,
        success: true,
        storedOffsetSeconds: getOtpClockOffsetSeconds(),
      }).catch(() => {});
    }
    return { success: true, offset, syncedAt: responseReceivedAt };
  } catch (error) {
    if(typeof appendDebugInfo === 'function'){
      await appendDebugInfo('TOTP clock synchronization failed', {
        requestStartedAt,
        requestStartedAtIso: new Date(requestStartedAt).toISOString(),
        responseReceivedAt: Date.now(),
        error: error && error.message ? error.message : String(error),
        usingStoredOffsetSeconds: getOtpClockOffsetSeconds(),
      }).catch(() => {});
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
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
