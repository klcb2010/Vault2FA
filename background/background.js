// SPDX-License-Identifier: MIT
'use strict';

browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const handleMessage = async () => {
    await window.Vault2FALocales.getPreferredLocaleId();
    if(['inspectJsonImport', 'importAccountsFromJson', 'buildJsonExportPayload',
      'getClockSyncInfo', 'saveClockSyncSettings', 'syncClockNow', 'clearClockSyncOffset'].includes(message.action)
      && (!sender || sender.id !== browser.runtime.id || !String(sender.url || '').startsWith(browser.runtime.getURL('')))){
      sendResponse({ success: false, error: 'Permission denied.', code: 'PERMISSION_DENIED' });
      return;
    }
    const autofillDenied = await guardAutofillMessage(message, sender);
    if(autofillDenied){
      sendResponse(autofillDenied);
      return;
    }

    switch(message.action){
      case 'logPopupLifecycle': {
        try {
          const payload = (message && message.payload) || {};
          const entries = Array.isArray(payload.entries)
            ? payload.entries.filter(entry => entry && typeof entry === 'object')
            : [];
          if(entries.length){
            const store = await browser.storage.local.get('popupLifecycleLog');
            const ring = Array.isArray(store.popupLifecycleLog) ? store.popupLifecycleLog : [];
            ring.push(...entries.slice(0, 40));
            await browser.storage.local.set({ popupLifecycleLog: ring.slice(-200) });
          }
          await appendDebugInfoSafely('Popup lifecycle', payload);
        } catch (_) {}
        sendResponse({ success: true });
        return;
      }
      case 'getAccounts': {
        const accounts = await getLocalAccounts();
        await touchVaultActivity();
        sendResponse({ success: true, accounts });
        return;
      }
      case 'saveAccounts': {
        const accounts = Array.isArray(message.accounts) ? message.accounts : [];
        const currentAccounts = await getLocalAccounts();
        // A popup can briefly hold its initial empty array while boot/loading is
        // still in progress. Never let that stale snapshot erase a populated
        // vault. The only permitted empty write is an explicit last-account
        // deletion initiated by the user after the confirmation dialog.
        if(accounts.length === 0 && currentAccounts.length > 0 && message.allowEmpty !== true){
          await appendDebugInfo('Blocked stale empty account save', {
            existingCount: currentAccounts.length,
            incomingCount: 0,
            senderUrl: String(sender && sender.url || ''),
          });
          sendResponse({ success: false, error: '账号列表尚未加载完成，已阻止空列表覆盖。请重新打开扩展后重试。', code: 'STALE_EMPTY_ACCOUNTS' });
          return;
        }
        await setLocalAccounts(accounts);
        await touchVaultActivity();
        await appendDebugInfo('Accounts saved locally', {
          count: accounts.length,
          allowEmpty: message.allowEmpty === true,
        });
        sendResponse({ success: true, sync: { queued: true }, settings: await getSyncSettings() });
        return;
      }
      case 'getSyncSettings': {
        sendResponse({ success: true, settings: await getSyncSettings() });
        return;
      }
      case 'loginWebdav': {
        const result = await loginWebdav(message.settings || {});
        sendResponse(result);
        return;
      }
      case 'logoutWebdav': {
        const result = await logoutWebdav();
        sendResponse(result);
        return;
      }
      case 'saveSyncSettings': {
        const incoming = message.settings || {};
        const credentials = await getWebdavCredentials();
        if(incoming.enabled && !credentials) throw new Error('请先登录 WebDAV 服务器。');
        if(incoming.enabled){
          const vault = await getVaultSettings();
          if(!vault.encryptionEnabled) throw new Error('请先开启本地保险库加密，再启用自动同步。');
        }
        const settings = await setSyncSettings({
          enabled: !!incoming.enabled,
          connected: !!credentials,
        });
        sendResponse({ success: true, settings, upload: { skipped: true } });
        return;
      }
      case 'getClockSyncInfo': {
        sendResponse({ success: true, ...await getClockSyncInfo() });
        return;
      }
      case 'saveClockSyncSettings': {
        sendResponse({ success: true, ...await saveClockSyncSettings(message.settings) });
        return;
      }
      case 'syncClockNow': {
        sendResponse({ success: true, ...await runClockSync('manual') });
        return;
      }
      case 'clearClockSyncOffset': {
        sendResponse({ success: true, state: await clearClockSyncOffset() });
        return;
      }
      case 'getFeatureSettings': {
        sendResponse({ success: true, settings: await getFeatureSettings() });
        return;
      }
      case 'saveFeatureSettings': {
        const incoming = message.settings || {};
        const settings = await setFeatureSettings({
          autofillEnabled: incoming.autofillEnabled !== false,
          rightclickEnabled: incoming.rightclickEnabled !== false,
          rightclickAutofillEnabled: incoming.rightclickAutofillEnabled !== false,
        });
        sendResponse({ success: true, settings });
        return;
      }
      case 'uploadSyncNow': {
        const upload = await uploadToSync();
        sendResponse({ success: true, upload, settings: await getSyncSettings() });
        return;
      }

      case 'openQrPreviewForAccount': {
        sendResponse(await openQrPreviewForAccount(message.id));
        return;
      }

      case 'getOtpAuthUriForAccount': {
        sendResponse(await getOtpAuthUriForAccountResponse(message.id));
        return;
      }

      case 'buildOtpAuthUrisForExport': {
        const accounts = await getLocalAccounts();
        const uris = accounts.map(account => {
          try {
            return buildOtpAuthUriForAccount(account);
          } catch (_) {
            return null;
          }
        }).filter(Boolean);
        sendResponse({ success: true, uris });
        return;
      }

      case 'buildJsonExportPayload': {
        sendResponse({ success: true, payload: await buildJsonTransferExport({ encrypted: !!message.encrypted }) });
        return;
      }
      case 'inspectJsonImport': {
        sendResponse(await inspectJsonTransfer(message));
        return;
      }
      case 'normalizeAccountForPopup': {
        const account = normalizeImportedAccountRecord(message.account || {});
        sendResponse({ success: true, account });
        return;
      }

      case 'parseAccountsForImport': {
        const rawText = message.rawText || '';
        const parsed = parseAccountsForImportData(rawText);
        const rawUriSecretFingerprint = await getOtpAuthUriSecretFingerprint(rawText);
        if(parsed.accounts.length && rawUriSecretFingerprint){
          const importedDiagnostics = await Promise.all(parsed.accounts.map(async account => ({
            id: String(account.id || ''),
            issuer: String(account.issuer || ''),
            label: String(account.label || ''),
            type: account.type === 'hotp' ? 'hotp' : 'totp',
            algorithm: String(account.algorithm || 'SHA1'),
            digits: Number(account.digits || 6),
            period: account.period != null ? Number(account.period) : 30,
            secretFingerprint: await getAccountSecretFingerprint(account),
            rawUriSecretMatches: rawUriSecretFingerprint === await getAccountSecretFingerprint(account),
          })));
          await appendDebugInfo('Manual URI import secret integrity diagnostic', {
            rawUriSecretFingerprint,
            imported: importedDiagnostics,
            fingerprintsMatch: importedDiagnostics.every(item => item.rawUriSecretMatches),
          });
        }
        sendResponse({ success: true, parsed: parsed.accounts, fail: parsed.fail, inputType: parsed.inputType });
        return;
      }

      case 'cancelContextQr': {
        sendResponse(cancelContextQr(message, sender));
        return;
      }
      case 'getContextQrImage': {
        sendResponse(await getContextQrImage(message, sender));
        return;
      }
      case 'addAccountsFromQrPayload': {
        const parsed = parseAccountsForImportData(message.payload || '');
        if(!parsed.accounts.length) throw new Error('No QR code data was found.');
        const existing = await getLocalAccounts();
        const rawUriSecretFingerprint = await getOtpAuthUriSecretFingerprint(message.payload || '');
        const identityKey = async account => JSON.stringify({
          issuer: String(account.issuer || '').trim().toLowerCase(),
          label: String(account.label || '').trim().toLowerCase(),
          type: account.type === 'hotp' ? 'hotp' : 'totp',
          algorithm: String(account.algorithm || 'SHA1').toUpperCase(),
          digits: Number(account.digits || 6),
          period: account.type === 'hotp' ? null : Number(account.period || 30),
          counter: account.type === 'hotp' ? Number(account.counter || 0) : null,
          secret: await getAccountSecretFingerprint(account),
        });
        const known = new Set();
        for(const account of existing) known.add(await identityKey(account));
        const imported = [];
        const skipped = [];
        for(const account of parsed.accounts){
          const key = await identityKey(account);
          if(known.has(key)){
            skipped.push(account);
            continue;
          }
          known.add(key);
          imported.push(account);
        }
        const importedDiagnostics = await Promise.all(imported.map(async account => ({
          id: String(account.id || ''),
          issuer: String(account.issuer || ''),
          label: String(account.label || ''),
          type: account.type === 'hotp' ? 'hotp' : 'totp',
          algorithm: String(account.algorithm || 'SHA1'),
          digits: Number(account.digits || 6),
          period: account.period != null ? Number(account.period) : 30,
          secretFingerprint: await getAccountSecretFingerprint(account),
          rawUriSecretMatches: rawUriSecretFingerprint
            ? rawUriSecretFingerprint === await getAccountSecretFingerprint(account)
            : null,
        })));
        const merged = existing.concat(imported);
        if(imported.length) await setLocalAccounts(merged);
        const persisted = imported.length ? await getLocalAccounts() : existing;
        const persistedDiagnostics = await Promise.all(imported.map(async account => {
          const stored = persisted.find(item => String(item.id) === String(account.id));
          return {
            id: String(account.id || ''),
            foundAfterSave: !!stored,
            secretFingerprint: stored ? await getAccountSecretFingerprint(stored) : null,
          };
        }));
        await appendDebugInfo('QR import secret integrity diagnostic', {
          rawUriSecretFingerprint,
          imported: importedDiagnostics,
          persisted: persistedDiagnostics,
          skippedDuplicateCount: skipped.length,
          fingerprintsMatch: importedDiagnostics.every((item, index) =>
            item.secretFingerprint === persistedDiagnostics[index].secretFingerprint &&
            persistedDiagnostics[index].foundAfterSave
          ),
        });
        await touchVaultActivity();
        const sync = { queued: true };
        await appendDebugInfo('addAccountsFromQrPayload stored successfully', {
          importedCount: imported.length,
          skippedDuplicateCount: skipped.length,
          failedCount: parsed.fail,
          totalAccounts: merged.length,
        });
        sendResponse({
          success: true,
          accounts: imported,
          importedCount: imported.length,
          skippedDuplicateCount: skipped.length,
          failedCount: parsed.fail,
          sync,
          settings: await getSyncSettings(),
        });
        return;
      }
      case 'importAccountsFromJson': {
        sendResponse(await importJsonTransfer(message));
        return;
      }
      case 'getAccountsForAutofill': {
        const hostname = String(message.hostname || '').trim().toLowerCase();
        let accounts = [];
        try {
          accounts = await getLocalAccounts();
        } catch (err) {
          if(err && err.code === 'NEED_UNLOCK'){
            sendResponse({ success: true, accounts: [], locked: true });
            return;
          }
          throw err;
        }
        await ensureOtpClockSyncFresh();
        const timestamp = await getClockSyncTimestamp();
        const matches = accounts
          .filter(account => getAccountPatterns(account).some(pattern => matchHostname(hostname, pattern)))
          .map(account => {
            const codeInfo = buildAutofillCodeInfo(account, timestamp);
            return {
              id: account.id,
              issuer: account.issuer || '',
              label: account.label || '',
              type: account.type === 'hotp' ? 'hotp' : 'totp',
              digits: Number(account.digits || 6),
              period: account.period != null ? Number(account.period) : undefined,
              counter: account.counter != null ? Number(account.counter) : undefined,
              autofillPatterns: getAccountPatterns(account),
              currentCode: codeInfo.code,
              remaining: codeInfo.remaining,
              codePeriod: codeInfo.period,
            };
          });
        sendResponse({ success: true, accounts: matches, locked: false });
        return;
      }
      case 'generateCodeForAutofillById': {
        const id = String(message.id || '');
        if(!id) throw new Error('Account ID is required.');
        const hostname = String(message.hostname || '').trim().toLowerCase();
        const accounts = await getLocalAccounts();
        const account = accounts.find(item => String(item.id) === id);
        if(!account) throw new Error('Account not found.');
        const patterns = getAccountPatterns(account);
        if(hostname && patterns.length && !patterns.some(pattern => matchHostname(hostname, pattern))){
          throw new Error('Account does not match this host.');
        }
        await ensureOtpClockSyncFresh();
        const info = buildAutofillCodeInfo(account, await getClockSyncTimestamp());
        sendResponse({
          success: true,
          id,
          code: info.code,
          remaining: info.remaining,
          period: info.period,
        });
        return;
      }
      case 'generateCodesForDisplay': {
        const ids = Array.isArray(message.ids) ? message.ids.map(v => String(v || '')).filter(Boolean) : [];
        if(!ids.length){
          sendResponse({ success: true, items: [] });
          return;
        }
        const idSet = new Set(ids);
        const accounts = await getLocalAccounts();
        const byId = new Map(accounts.map(acc => [String(acc.id || ''), acc]));
        const items = [];
        await ensureOtpClockSyncFresh();
        const clockInfo = await getClockSyncTimestampInfo();
        const timestamp = clockInfo.timestamp;
        for(const id of ids){
          if(!idSet.has(id)) continue;
          const account = byId.get(id);
          if(!account) continue;
          items.push(buildDisplayCodeInfo(account, timestamp));
        }
        for(const item of items){
          if(item.type === 'totp'){
            await appendDebugInfo('TOTP generation diagnostic', {
              accountId: item.id,
              timestamp: item.generatedAt,
              timestampRoundedToSecond: Math.round(item.generatedAt / 1000) * 1000,
              authenticatorCompatibleCounter: Math.floor(Math.round(item.generatedAt / 1000) / Math.max(1, Number(item.period || 30))),
              counter: item.counter,
              counterMatchesAuthenticatorRounding: item.counter === Math.floor(Math.round(item.generatedAt / 1000) / Math.max(1, Number(item.period || 30))),
              algorithm: item.algorithm,
              digits: item.digits,
              period: item.period,
              remaining: item.remaining,
              nextRefreshAt: item.nextRefreshAt,
              offsetSource: clockInfo.offsetSource,
              offsetMs: clockInfo.offsetMs,
              clockSyncLastAt: clockInfo.lastSyncAt,
              clockSyncLastResult: clockInfo.lastSyncResult,
            });
          }
        }
        sendResponse({ success: true, items });
        return;
      }
      case 'downloadSyncToLocal': {
        const data = await downloadFromSync({
          apply: !message.dryRun,
          allowEncrypted: !!message.allowEncrypted,
        });
        sendResponse(data);
        return;
      }
      case 'getDebugState': {
        sendResponse({ success: true, debug: await getDebugSettings() });
        return;
      }
      case 'setDebugEnabled': {
        const debug = await setDebugEnabled(!!message.enabled);
        sendResponse({ success: true, debug });
        return;
      }
      case 'appendDebugInfo': {
        await appendDebugInfoSafely(String(message.message || ''), message.context);
        sendResponse({ success: true });
        return;
      }
      case 'getDebugLogText': {
        sendResponse({ success: true, text: await getDebugLogText() });
        return;
      }
      case 'clearDebugLog': {
        await browser.storage.local.remove('debugInfoLog');
        sendResponse({ success: true });
        return;
      }
      case 'getVaultStatus': {
        sendResponse(await getVaultStatus());
        return;
      }
      case 'unlockVault': {
        sendResponse(await unlockVault(String(message.passphrase || '')));
        return;
      }
      case 'lockVault': {
        sendResponse(await lockVault('manual'));
        return;
      }
      case 'enableEncryption': {
        sendResponse(await enableEncryption(String(message.passphrase || '')));
        return;
      }
      case 'disableEncryption': {
        sendResponse(await disableEncryption(String(message.passphrase || '')));
        return;
      }
      case 'getVaultTimerSettings': {
        const vault = await getVaultSettings();
        sendResponse({ success: true, settings: { autoLockEnabled: !!vault.autoLockEnabled, autoLockMinutes: normalizeAutoLockMinutes(vault.autoLockMinutes) } });
        return;
      }
      case 'saveVaultTimerSettings': {
        const incoming = message.settings || {};
        const settings = await setVaultSettings({
          autoLockEnabled: !!incoming.autoLockEnabled,
          autoLockMinutes: normalizeAutoLockMinutes(incoming.autoLockMinutes),
        });
        await scheduleVaultAutoLock();
        sendResponse({ success: true, settings: { autoLockEnabled: !!settings.autoLockEnabled, autoLockMinutes: normalizeAutoLockMinutes(settings.autoLockMinutes) } });
        return;
      }
      default:
        sendResponse({ success: false, error: 'Unknown action.' });
    }
  };
  const serialized = ['saveAccounts', 'saveSyncSettings', 'saveFeatureSettings',
    'uploadSyncNow', 'downloadSyncToLocal', 'unlockVault', 'lockVault', 'enableEncryption',
    'disableEncryption', 'saveVaultTimerSettings', 'buildJsonExportPayload'].includes(message && message.action);
  (serialized ? queueVaultOperation(handleMessage) : handleMessage()).catch(async err => {
    const isJsonTransfer = ['inspectJsonImport', 'importAccountsFromJson'].includes(message && message.action);
    await appendDebugInfoSafely('Background message handler error', {
      action: message && message.action ? message.action : '(unknown)',
      ...(isJsonTransfer ? getDebugErrorInfo(err) : {
        error: err && err.message ? err.message : String(err),
        stack: err && err.stack ? err.stack : null,
        request: message,
      }),
    });
    sendResponse({ success: false, error: err && err.message ? err.message : String(err), code: err && err.code ? err.code : undefined });
  });
  return true;
});

if(browser.tabs && typeof browser.tabs.onUpdated !== 'undefined'){
  browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    const url = String((changeInfo && changeInfo.url) || (tab && tab.url) || '');
    if(!url) return;
    maybeInjectAutofillForTab(tabId, url).catch(() => {});
  });
}

window.Vault2FALocales.getPreferredLocaleId().then(setupContextMenus).catch(() => {});
if(browser.runtime && browser.runtime.onInstalled){
  browser.runtime.onInstalled.addListener(() => {
    setupContextMenus().catch(() => {});
    refreshAutofillInjectionForOpenTabs().catch(() => {});
  });
}
if(browser.runtime && browser.runtime.onStartup){
  browser.runtime.onStartup.addListener(() => {
    refreshAutofillInjectionForOpenTabs().catch(() => {});
    scheduleVaultAutoLock().catch(() => {});
  });
}
if(browser.contextMenus && browser.contextMenus.onClicked){
  browser.contextMenus.onClicked.addListener((info, tab) => {
    if(!info) return;
    if(info.menuItemId === QR_CONTEXT_MENU_ID){
      openInpageQrScanner(info, tab).catch(() => {});
      return;
    }
    if(info.menuItemId === AUTOFILL_CONTEXT_MENU_ID){
      openAutofillPopupForTab(tab).catch(() => {});
    }
  });
}
if(browser.alarms && browser.alarms.onAlarm){
  browser.alarms.onAlarm.addListener((alarm) => {
    if(!alarm) return;
    if(alarm.name === CLOCK_SYNC_ALARM){
      checkClockSync('alarm');
      return;
    }
    if(alarm.name === VAULT_AUTO_LOCK_ALARM){
      queueVaultOperation(() => lockVault('auto_timer_expired')).catch(() => {});
      return;
    }
    if(alarm.name === WEBDAV_AUTO_UPLOAD_ALARM){
      runScheduledWebdavUpload().catch(() => {});
      return;
    }
    if(alarm.name === OTP_CLOCK_SYNC_ALARM){
      syncOtpClockWithGoogle().catch(() => {});
      return;
    }
  });
}

if(browser.storage && browser.storage.onChanged){
  browser.storage.onChanged.addListener((changes, areaName) => {
    if(areaName !== 'local') return;
    if(!changes) return;
    if(changes.uiLanguage || changes[FEATURE_SETTINGS_KEY]){
      setupContextMenus().catch(() => {});
    }
    if(changes[FEATURE_SETTINGS_KEY]){
      refreshAutofillInjectionForOpenTabs().catch(() => {});
    }
  });
}

scheduleVaultAutoLock().catch(() => {});
refreshAutofillInjectionForOpenTabs().catch(() => {});
