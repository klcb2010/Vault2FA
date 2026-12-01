// SPDX-License-Identifier: MIT
'use strict';

// Keep TOTP generation aligned with an authoritative HTTP Date header.
// The offset is stored locally and refreshed automatically.
const OTP_CLOCK_OFFSET_KEY = 'otpClockOffsetSeconds';
const OTP_CLOCK_SYNC_ALARM = 'vault2fa-clock-sync';
let otpClockOffsetSeconds = 0;

function getOtpClockOffsetSeconds(){
  return Number.isFinite(otpClockOffsetSeconds) ? otpClockOffsetSeconds : 0;
}

async function syncOtpClockWithGoogle(){
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch('https://www.google.com/generate_204', {
      method: 'HEAD',
      cache: 'no-store',
      credentials: 'omit',
      signal: controller.signal,
    });
    const dateHeader = response.headers.get('date');
    if(!dateHeader) throw new Error('Google time response did not include a Date header.');
    const serverTime = new Date(dateHeader).getTime();
    if(!Number.isFinite(serverTime)) throw new Error('Google returned an invalid Date header.');
    const clientTime = Date.now();
    const offset = Math.round((serverTime - clientTime) / 1000);
    if(Math.abs(offset) > 300){
      return { success: false, reason: 'clock_too_far_off', offset };
    }
    otpClockOffsetSeconds = offset;
    await browser.storage.local.set({
      [OTP_CLOCK_OFFSET_KEY]: offset,
      otpClockLastSyncedAt: clientTime,
    });
    return { success: true, offset, syncedAt: clientTime };
  } finally {
    clearTimeout(timeout);
  }
}

async function initializeOtpClockSync(){
  try {
    const stored = await browser.storage.local.get([
      OTP_CLOCK_OFFSET_KEY,
      'otpClockLastSyncedAt',
    ]);
    const savedOffset = Number(stored && stored[OTP_CLOCK_OFFSET_KEY]);
    otpClockOffsetSeconds = Number.isFinite(savedOffset) ? savedOffset : 0;
  } catch (_) {
    otpClockOffsetSeconds = 0;
  }

  try {
    const result = await syncOtpClockWithGoogle();
    if(typeof appendDebugInfo === 'function'){
      await appendDebugInfo('TOTP clock synchronization completed', {
        success: !!result.success,
        offsetSeconds: result.offset != null ? result.offset : getOtpClockOffsetSeconds(),
        reason: result.reason || null,
      });
    }
    return result;
  } catch (error) {
    if(typeof appendDebugInfo === 'function'){
      await appendDebugInfo('TOTP clock synchronization failed', {
        error: error && error.message ? error.message : String(error),
        usingStoredOffsetSeconds: getOtpClockOffsetSeconds(),
      });
    }
    return { success: false, reason: 'network_error' };
  }
}

if(browser.alarms && browser.alarms.create){
  browser.alarms.create(OTP_CLOCK_SYNC_ALARM, { periodInMinutes: 360 });
}

initializeOtpClockSync().catch(() => {});
