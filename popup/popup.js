// SPDX-License-Identifier: MIT
'use strict';


let accounts = [];
let visibleAccounts = [];
let activeTab = 'manual';
let globalTick = null;
let pendingWebdavSyncEnable = false;
let syncSettings = {
  enabled:false,
  intervalMinutes:5,
  lastUploadedAt:null,
  lastDownloadedAt:null,
  connected:false,
};
let vaultStatus = { encryptionEnabled:false, unlocked:true, lastUnlockedAt:null };
let vaultTimerSettings = { autoLockEnabled:false, autoLockMinutes:15 };
let debugState = { enabled:false };
let featureSettings = { autofillEnabled:true, rightclickEnabled:true, rightclickAutofillEnabled:true };
// Popup state for the optional clock-sync settings panel.
let clockSyncSettings = { enabled:false, sources:['google'], maxOffsetSeconds:300, intervalMinutes:1440 };
let clockSyncState = { offsetMs:null, lastSyncAt:null, lastSyncResult:null };
let clockSyncBusy = false;
let siteFilterEnabled = true;
let currentSiteHostname = '';
let currentSiteTabId = null;
let debugUiUnlocked = false;
let uiLanguage = 'zh-CN';
let uiTheme = 'auto';
let editingAccountId = null;
const debugTapTimes = [];
const DEBUG_TAP_WINDOW_MS = 1600;
let displayCodesById = new Map();
let displayCodeRefreshInFlight = null;
let displayClockRevision = 0;
let accountSettings = { sequence: {} };
let dragAccountId = null;
let touchDragState = null;
const TOUCH_DRAG_HOLD_MS = 320;

const I18N = {};
let availableLanguages = [];
const DEFAULT_LOCALE_ID = window.Vault2FALocales ? window.Vault2FALocales.DEFAULT_LOCALE_ID : 'en-US';
const POPUP_FALLBACK = {
  "localOnly": "Local only",
  "syncOn": "Sync ON ·",
  "storageModeLabel": "Storage mode:",
  "storageModeSync": "本地 + WebDAV 云端同步",
  "storageModeLocal": "Local only",
  "lastUpload": "Last upload:",
  "lastDownload": "Last local overwrite from cloud:",
  "uploadSuccess": "Uploaded local data",
  "syncSaved": "Sync settings saved",
  "syncDisabled": "Sync settings saved",
  "noAccountsToExport": "No account to export",
  "copied": "Copied!",
  "addAccount": "Add Account",
  "editAccount": "Edit Account",
  "showQrCode": "Export via QR",
  "showQrCodeSuccess": "QR Code generated in new tab.",
  "reorderAccount": "Reorder all accounts by issuers' first letter",
  "reorderAccountSuccess": "Accounts reordered.",
  "noAccountsYet": "No account yet",
  "emptySub": "Add your first account using the\n+ button below.",
  "vaultLocked": "Vault Locked",
  "vaultLockSub": "Local vault is locked. Enter your passphrase to unlock this browser session.",
  "unlockVault": "Unlock Vault",
  "searchPlaceholder": "Search accounts...",
  "syncEnabledHint": "Only encrypted vault data is uploaded. Enable local vault encryption and log in to WebDAV first.",
  "syncNeedsEncryption": "Set a vault passphrase below and click Apply Security Setting. WebDAV sync will be enabled after local encryption is applied.",
  "syncNeedsEncryption": "Set a vault passphrase below and click Apply Security Setting. WebDAV sync will be enabled after local encryption is applied.",
  "syncDirectionHint": "Automatic sync uploads local changes to the cloud, including deletions. It is a backup, not an undelete or recovery feature.",
  "syncUploadHint": "Upload Now replaces the cloud backup with the current local vault.",
  "syncDownloadHint": "Download Now replaces the local vault with the cloud backup and asks for confirmation first.",
  "syncEnableText": "启用 WebDAV 自动同步",
  "syncSaveBtn": "Save Sync Settings",
  "webdavLogoutBtn": "退出登录",
  "webdavLoginBtn": "Log in now",
  "syncUploadBtn": "Upload Now",
  "syncDownloadBtn": "Download Now",
  "syncWarnOverwrite": "Downloading will replace the local encrypted vault.",
  "webdavUrlLabel": "服务器地址",
  "webdavUsernameLabel": "用户名",
  "webdavPasswordLabel": "密码",
  "webdavLoginBtn": "现在登录",
  "addDrawerTitle": "Add Account",
  "tabManual": "Manual",
  "tabQr": "Scan QR",
  "tabUri": "URI",
  "labelIssuer": "Issuer / Service",
  "labelAccount": "Account / Email",
  "labelSecret": "Secret Key",
  "labelSecretFormat": "Secret Format",
  "labelAutofillPatterns": "Autofill Patterns",
  "hintAutofillPatterns": "Comma-separated. Supports * wildcard matching.",
  "hintAutofillExample": "Example: github.com, *.github.com",
  "autofillMatchLabel": "Matching",
  "noAutofillRules": "No autofill rules set",
  "labelType": "Type",
  "labelDigits": "Digits",
  "labelPeriod": "Period",
  "qrTabTitle": "Scan a QR Code",
  "qrTabSub": "A new tab will open where you can drop or pick your QR image. The account will be added automatically when scanned.",
  "openQrTab": "Open QR Scanner Tab",
  "labelUri": "otpauth:// otpauth-migration:// URI",
  "hintUri": "Paste from your QR reader or another authenticator's export.",
  "saveAccountBtn": "Add Account",
  "exportDrawerTitle": "Export Accounts",
  "exportHint": "Keep these safe — they contain your secrets.",
  "copyExportBtn": "Copy to Clipboard",
  "exportJsonBtn": "Download JSON File",
  "exportUriLabel": "otpauth:// URIs",
  "importDrawerTitle": "Import Accounts",
  "importInputLabel": "Paste otpauth:// otpauth-migration:// URIs (one per line) or JSON",
  "importFileHint": "JSON file import opens in a new tab.",
  "openJsonImportTabBtn": "Open JSON Import Tab",
  "importBtn": "Import",
  "editDrawerTitle": "Edit Account",
  "editSaveBtn": "Save Changes",
  "deleteConfirm": "Delete this account?",
  "editBtnTitle": "Edit",
  "saveEditSuccess": "Account updated",
  "settingDrawerTitle": "Setting",
  "settingSecurityTitle": "Sync & Security",
  "clockSyncTitle": "Clock Sync",
  "clockSyncSourcesLabel": "Time Sources",
  "clockSyncSourceGoogle": "Google",
  "clockSyncSourceCloudflare": "Cloudflare",
  "clockSyncSourcesHint": "Select up to 3 sources. Requests go to the selected providers.",
  "clockSyncMaxOffsetLabel": "Maximum Accepted Offset (seconds)",
  "clockSyncEnableText": "Sync the clock automatically",
  "clockSyncIntervalLabel": "Sync Interval (minutes)",
  "clockSyncSave": "Save Settings",
  "clockSyncNow": "Sync Now",
  "clockSyncClear": "Clear Offset",
  "clockSyncChooseSources": "Select 1 to 3 time sources.",
  "clockSyncInvalidNumbers": "Enter a positive whole number for the offset limit and interval.",
  "clockSyncLastAttempt": "Last sync: {time}",
  "clockSyncLastResult": "Result: {result}",
  "clockSyncOffset": "Applied offset: {offset} s",
  "clockSyncSystemTime": "Using system time",
  "clockSyncNever": "Never",
  "clockSyncSuccess": "Succeeded",
  "clockSyncFailed": "Failed",
  "clockSyncInProgress": "Syncing clock…",
  "clockSyncActionFailed": "Could not update clock sync. Try again.",
  "clockSyncPermissionRequired": "Allow Vault2FA to access the selected time sources when Firefox asks, then sync again.",
  "clockSyncPermissionDenied": "Website access was not granted. Clock sync cannot contact the selected time sources.",
  "clockSyncSettingsSaved": "Clock sync settings saved",
  "clockSyncOffsetCleared": "Clock offset cleared",
  "settingPermissionTitle": "Permission",
  "settingDebugTitle": "Debugging",
  "vaultEnableText": "Enable local encryption",
  "vaultEnableHint": "When enabled, local accounts are encrypted at rest. Unlock is required once per browser session.",
  "labelVaultPassphrase": "Vault Passphrase",
  "vaultTimerEnableText": "Enable automatic vault lock",
  "vaultTimerEnableHint": "Automatically lock the vault after inactivity when encryption is enabled.",
  "labelVaultTimerPeriod": "Auto-lock period (minutes)",
  "applyVaultBtn": "Apply Security Setting",
  "lockVaultBtn": "Lock Vault Now",
  "vaultLockedPill": "Locked",
  "needEncryptBeforeLock": "You need to encrypt the vault first.",
  "themeToggleTitle": "Toggle light/dark theme",
  "themeLight": "Light mode",
  "themeDark": "Dark mode",
  "vaultLockedActionBlocked": "Unlock Vault to use this feature.",
  "debugEnableText": "Enable debug mode",
  "debugHint": "When enabled, info logs are stored locally and can be downloaded as a .txt file.",
  "debugDownloadBtn": "Download Debug Log",
  "debugCopyBtn": "复制全部日志",
  "debugClearBtn": "清空日志",
  "debugCopiedToast": "日志已复制到剪贴板",
  "debugClearedToast": "日志已清空",
  "debugUnlockedToast": "Debug switch unlocked",
  "debugModeOn": "Debug mode enabled",
  "debugModeOff": "Debug mode disabled",
  "debugLogEmpty": "No debug log available.",
  "importNothing": "Nothing to import.",
  "importDuplicateConfirm": "Detected {count} imported item(s) with similar names. Import all parsed accounts anyway?",
  "importSummary": "Imported {ok} account(s){failPart}{dupPart}",
  "importFailPart": ", failed {count}",
  "importDupPart": ", have duplicate {count}",
  "openJsonImportTabStatus": "JSON import tab opened — continue there.",
  "exportJsonEmpty": "No accounts available to export.",
  "exportJsonFilename": "vault2fa-accounts-{timestamp}.json",
  "exportJsonEncrypted": "Local vault is encrypted. Export as encrypted?",
  "nextCodeTitle": "Next code",
  "deleteBtnTitle": "Delete",
  "clickToCopy": "click to copy",
  "unknown": "Unknown",
  "noLabel": "(no label)",
  "invalidSecretByFormat": "Invalid secret for selected format.",
  "btnImportTitle": "Import accounts",
  "btnExportTitle": "Export accounts",
  "btnSyncTitle": "Sync and security",
  "btnLangTitle": "Switch language",
  "unlockPassphrasePlaceholder": "Passphrase",
  "vaultPassphrasePlaceholder": "At least 6 characters",
  "secretFormatUtf8": "String (UTF-8)",
  "secretFormatLatin1": "String (Latin-1)",
  "btnLangText": "🌐",
  "jsonMissingAccounts": "Invalid JSON format: missing accounts array.",
  "jsonMissingSecretOrLabel": "JSON contains item(s) without secret or account label.",
  "duplicateHint": "Warning: found {count} similar account name{suffix}. You will be asked to confirm before adding.",
  "never": "Never",
  "vaultMetaEncryption": "Local encryption:",
  "enabled": "Enabled",
  "disabled": "Disabled",
  "vaultMetaState": "Vault state:",
  "unlocked": "Unlocked",
  "locked": "Locked",
  "notRequired": "Not required",
  "vaultMetaLastUnlock": "Last unlock:",
  "vaultUnlockedToast": "Vault unlocked",
  "qrTabOpenedStatus": "QR scanner tab opened — scan your code there. This popup will update automatically.",
  "qrAccountAdded": "QR account added!",
  "needOtpAuthUri": "Please enter an otpauth:// URI.",
  "useOpenQrTabBtn": "Use the \"Open QR Scanner Tab\" button above.",
  "secretRequired": "Secret key is required.",
  "accountNameRequired": "Account name is required.",
  "accountAdded": "Account added",
  "accountSaved": "Account saved",
  "noEditAccountSelected": "No account selected for editing.",
  "accountNotExists": "Account no longer exists.",
  "confirmCloudOverwrite": "Cloud data will overwrite your current local accounts. Continue?",
  "downloadedCloudData": "Downloaded cloud data",
  "confirmDisableEncryption": "Disable local encryption and store data locally without encryption?",
  "securitySettingChanged": "Security settings updated",
  "securitySettingUnchanged": "Security settings unchanged",
  "vaultLockedToast": "Vault locked",
  "popupLoadFailed": "Failed to load popup",
  "migrationAccountsImported": "Account imported from third-party source!",
  "langVersionMismatch": "Language file version mismatches with add-on version",
  "confirmCloudEncryptedOverwrite": "The downloaded sync data is encrypted and needs decryption. Overwrite local data with encrypted payload and lock vault now?",
  "downloadedEncryptedCloudData": "Encrypted cloud data downloaded. Vault is locked.",
  "permissionAutofillEnableText": "Enable autofill feature",
  "permissionAutofillEnableHint": "Fill in 2FA related input fields in websites.",
  "permissionRightclickEnableQRScanText": "Enable right-click QR scan",
  "permissionRightclickEnableQRScanHint": "Show a QR scanning action in the right-click image context menu.",
  "permissionRightclickEnableAutofillText": "Enable open-autofill-popup context menu",
  "permissionRightclickEnableAutofillHint": "Show a open-autofill-popup action in the right-click input-field context menu.",
  "permissionSaveBtn": "Save Permission Settings",
  "permissionSavedToast": "Permission Settings saved"
};
let popupVersion = '';

function resolveLocaleId(value){
  const raw = String(value || '').trim();
  if(window.Vault2FALocales && raw){
    const mapped = window.Vault2FALocales.localeIdFromLanguage(raw);
    if(mapped) return mapped;
  }
  if(raw.includes('-')) return raw;
  return raw.toLowerCase().startsWith('zh') ? 'zh-CN' : DEFAULT_LOCALE_ID;
}

async function loadPopupLocale(localeId){
  if(!window.Vault2FALocales) return;
  const target = resolveLocaleId(localeId);
  const section = await window.Vault2FALocales.getSection('popup', target);
  I18N[target] = Object.assign({}, I18N[target] || {}, section || {});
}

async function loadAvailableLanguages(){
  if(!window.Vault2FALocales) return;
  availableLanguages = await window.Vault2FALocales.getAvailableLanguages();
  try {
    const manifest = browser.runtime.getManifest && browser.runtime.getManifest();
    popupVersion = String((manifest && manifest.version) || '');
  } catch (_) {
    popupVersion = '';
  }
}

const STATIC_TEXT_MAP = {
  lockTitle: 'vaultLocked', lockSub: 'vaultLockSub', btnUnlock: 'unlockVault',
  emptyTitle: 'noAccountsYet', addDrawerTitle: 'addDrawerTitle', tabManualBtn: 'tabManual', tabQrBtn: 'tabQr', tabUriBtn: 'tabUri',
  labelIssuer: 'labelIssuer', labelAccount: 'labelAccount', labelSecret: 'labelSecret', labelSecretFormat: 'labelSecretFormat', labelAutofillPatterns: 'labelAutofillPatterns', editLabelAutofillPatterns: 'labelAutofillPatterns',
  hintAutofillPatterns: 'hintAutofillPatterns', editHintAutofillPatterns: 'hintAutofillPatterns',
  labelType: 'labelType', labelDigits: 'labelDigits', labelPeriod: 'labelPeriod', qrTabTitle: 'qrTabTitle', qrTabSub: 'qrTabSub',
  btnOpenQrTab: 'openQrTab', labelUri: 'labelUri', hintUri: 'hintUri', btnSave: 'saveAccountBtn', exportDrawerTitle: 'exportDrawerTitle',
  exportHint: 'exportHint', btnCopyExport: 'copyExportBtn', btnDownloadExportJson: 'exportJsonBtn', exportUriLabel: 'exportUriLabel', importDrawerTitle: 'importDrawerTitle', importInputLabel: 'importInputLabel', importFileHint: 'importFileHint', btnOpenJsonImportTab: 'openJsonImportTabBtn', btnDoImport: 'importBtn',
  editDrawerTitle: 'editDrawerTitle', editLabelIssuer: 'labelIssuer', editLabelAccount: 'labelAccount', btnSaveEdit: 'editSaveBtn',
  settingDrawerTitle: 'settingDrawerTitle', settingSecurityTitle: 'settingSecurityTitle', settingPermissionTitle: 'settingPermissionTitle', settingSiteFilterTitle: 'settingSiteFilterTitle',
  siteFilterEnabledText: 'siteFilterEnabledText', siteFilterEnabledHint: 'siteFilterEnabledHint',
  settingDebugTitle: 'settingDebugTitle',
  clockSyncTitle: 'clockSyncTitle', clockSyncSourcesLabel: 'clockSyncSourcesLabel',
  clockSyncSourceGoogle: 'clockSyncSourceGoogle', clockSyncSourceCloudflare: 'clockSyncSourceCloudflare',
  clockSyncSourcesHint: 'clockSyncSourcesHint', clockSyncMaxOffsetLabel: 'clockSyncMaxOffsetLabel',
  clockSyncEnableText: 'clockSyncEnableText', clockSyncIntervalLabel: 'clockSyncIntervalLabel',
  clockSyncSave: 'clockSyncSave', clockSyncNow: 'clockSyncNow', clockSyncClear: 'clockSyncClear',
  permissionAutofillEnableText: 'permissionAutofillEnableText', permissionAutofillEnableHint: 'permissionAutofillEnableHint',
  permissionRightclickEnableQRScanText: 'permissionRightclickEnableQRScanText', permissionRightclickEnableQRScanHint: 'permissionRightclickEnableQRScanHint',
  permissionRightclickEnableAutofillText: 'permissionRightclickEnableAutofillText', permissionRightclickEnableAutofillHint: 'permissionRightclickEnableAutofillHint',
  btnSavePermission: 'permissionSaveBtn',
  syncEnableText: 'syncEnableText', syncEnabledHint: 'syncEnabledHint', labelWebdavUrl: 'webdavUrlLabel', labelWebdavUsername: 'webdavUsernameLabel', labelWebdavPassword: 'webdavPasswordLabel', btnLoginWebdav: 'webdavLoginBtn', btnLogoutWebdav: 'webdavLogoutBtn',
  btnUploadSync: 'syncUploadBtn',
  btnDownloadSync: 'syncDownloadBtn', syncWarnOverwrite: 'syncWarnOverwrite', syncDirectionHint: 'syncDirectionHint', syncUploadHint: 'syncUploadHint', syncDownloadHint: 'syncDownloadHint', vaultEnableText: 'vaultEnableText',
  vaultEnableHint: 'vaultEnableHint', labelVaultPassphrase: 'labelVaultPassphrase',
  vaultTimerEnableText: 'vaultTimerEnableText', vaultTimerEnableHint: 'vaultTimerEnableHint', labelVaultTimerPeriod: 'labelVaultTimerPeriod',
  btnApplyVault: 'applyVaultBtn', btnLockVault: 'lockVaultBtn',
  vaultLockedPill: 'vaultLockedPill', btnAdd: 'addAccount', debugEnableText: 'debugEnableText',
  debugHint: 'debugHint', btnDownloadDebug: 'debugDownloadBtn', btnCopyDebug: 'debugCopyBtn', btnClearDebug: 'debugClearBtn'
};

const PAL = ['#58a6ff','#3fb950','#d29922','#f78166','#bc8cff','#39c5cf','#ff7b72','#79c0ff'];
function pal(s){ let h=0; for(const c of s) h=(h*31+c.charCodeAt(0))>>>0; return PAL[h%PAL.length]; }
function byId(id){ return document.getElementById(id); }
function settingButton(){ return byId('btnSetting'); }
function fmt(code, d){ return d===8 ? code.slice(0,4)+' '+code.slice(4) : code.slice(0,3)+' '+code.slice(3); }
function escHtml(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function sid(acc){ return 'ac' + String(acc.id).replace(/\W/g,''); }
function t(key){
  return (I18N[uiLanguage] && I18N[uiLanguage][key])
    || POPUP_FALLBACK[key]
    || key;
}
function tFmt(key, values = {}){
  return String(t(key)).replace(/\{(\w+)\}/g, (_, name) => values[name] == null ? '' : String(values[name]));
}
function tf(key, fallback){
  const value = t(key);
  return value === key ? fallback : value;
}

function setMultilineText(el, text){
  if(!el) return;
  el.replaceChildren();
  const parts = String(text || '').split('\n');
  parts.forEach((part, idx) => {
    const span = document.createElement('span');
    span.textContent = part;
    el.appendChild(span);
    if(idx < parts.length - 1) el.appendChild(document.createElement('br'));
  });
}
function systemTheme(){
  const light = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
  return light ? 'light' : 'dark';
}

function applyTheme(){
  const mode = uiTheme === 'light' || uiTheme === 'dark' ? uiTheme : systemTheme();
  document.documentElement.setAttribute('data-theme', mode);
  const themeBtn = byId('btnTheme');
  if(themeBtn){
    const isLight = mode === 'light';
    themeBtn.textContent = isLight ? '☀' : '☾';
    themeBtn.title = `${t('themeToggleTitle')} (${isLight ? t('themeLight') : t('themeDark')})`;
  }
}

function setTheme(mode, persist = true){
  uiTheme = mode === 'light' ? 'light' : mode === 'dark' ? 'dark' : 'auto';
  if(persist) browser.storage.local.set({ uiTheme });
  applyTheme();
}

function applyStaticTranslations(){
  const versionLabel = byId('permissionVersionLabel');
  const versionLink = byId('permissionVersionLink');
  if(versionLabel) versionLabel.textContent = tf('permissionVersionLabel', '版本：');
  if(versionLink){
    let version = popupVersion;
    try {
      const manifest = browser.runtime.getManifest && browser.runtime.getManifest();
      version = String((manifest && manifest.version) || version || '');
    } catch (_) {}
    versionLink.textContent = version;
    versionLink.title = tf('permissionVersionLinkTitle', '查看扩展版本');
  }
  for(const [id, key] of Object.entries(STATIC_TEXT_MAP)){
    const el = byId(id);
    if(!el) continue;
    const value = t(key);
    if(value === key) continue;
    if(id === 'btnAdd'){
      el.textContent = '＋ ' + value;
      continue;
    }
    el.textContent = value;
  }
  const popupFallbackText = {
    settingDrawerTitle: 'Settings',
    settingSecurityTitle: 'Sync & Security',
    settingPermissionTitle: 'Permissions',
    settingSiteFilterTitle: 'Current Website Codes',
    siteFilterEnabledText: 'Only current website codes',
    noWebsiteMatchTitle: 'No codes match this website',
    noWebsiteMatchSub: 'Sites with saved codes: {sites}',
    settingSiteFilterTitle: 'Current Website Codes',
    settingDebugTitle: 'Debugging',
    siteFilterEnabledText: 'Only current website codes',
    noWebsiteMatchTitle: 'No codes match this website',
    noWebsiteMatchSub: 'Sites with saved codes: {sites}',
    siteFilterEnabledHint: 'Automatically match the current website with each account issuer or custom domain rule.',
    permissionAutofillEnableText: 'Enable autofill feature',
    permissionAutofillEnableHint: 'Automatically inject autofill on matched websites.',
    permissionRightclickEnableQRScanText: 'Enable right-click QR scan option',
    permissionRightclickEnableQRScanHint: 'Show a QR scanning action in the browser image context menu.',
    permissionRightclickEnableAutofillText: 'Enable open-autofill-popup context menu',
    permissionRightclickEnableAutofillHint: 'Show a open-autofill-popup action in the right-click input-field context menu.',
    btnSavePermission: 'Save Permission Settings',
    vaultTimerEnableText: 'Enable automatic vault lock',
    vaultTimerEnableHint: 'Automatically lock the vault after inactivity.',
    labelVaultTimerPeriod: 'Auto-lock period (minutes)',
  };
  for(const [id, fallback] of Object.entries(popupFallbackText)){
    const el = byId(id);
    if(!el) continue;
    const key = STATIC_TEXT_MAP[id];
    if(!key) continue;
    el.textContent = tf(key, fallback);
  }
  byId('btnImport').title = t('btnImportTitle');
  byId('btnExport').title = t('btnExportTitle');
  const syncBtn = settingButton();
  if(syncBtn) syncBtn.title = tf('btnSettingTitle', tf('btnSyncTitle', 'Settings'));
  const reorderBtn = byId('btnReorderAll');
  if(reorderBtn) reorderBtn.title = tf('reorderAccount', "Reorder all accounts by issuers' first letter.");
  byId('btnLang').title = t('btnLangTitle');
  byId('btnLang').textContent = t('btnLangText');
  byId('langDrawerTitle').textContent = t('btnLangTitle');
  byId('btnTheme').title = t('themeToggleTitle');
  byId('search').placeholder = t('searchPlaceholder');
  byId('unlockPassphrase').placeholder = t('unlockPassphrasePlaceholder');
  byId('vaultPassphrase').placeholder = t('vaultPassphrasePlaceholder');
  const secretFormatLabels = {
    base32: 'Base32',
    base64: 'Base64',
    hex: 'Hex',
    utf8: t('secretFormatUtf8'),
    latin1: t('secretFormatLatin1'),
  };
  for(const [value, label] of Object.entries(secretFormatLabels)){
    const opt = document.querySelector(`#fSecretFormat option[value="${value}"]`);
    if(opt) opt.textContent = label;
  }
  if(document.querySelector('[data-settings-panel="clockSync"].active')){
    byId('settingSectionTitle').textContent = t('clockSyncTitle');
  }
  updateClockSyncStatus();
  setMultilineText(byId('emptySub'), t('emptySub'));
  renderLanguageDrawer();
}
function majorMinor(version){
  const [major = '', minor = ''] = String(version || '').split('.');
  return `${major}.${minor}`;
}

function renderLanguageDrawer(){
  const listEl = byId('langList');
  if(!listEl) return;
  listEl.replaceChildren();
  const mismatchTipRaw = t('langVersionMismatch');
  const mismatchTip = mismatchTipRaw === 'langVersionMismatch' ? 'Language file version is incompatible with current extension version.' : mismatchTipRaw;
  for(const meta of availableLanguages){
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'lang-item';
    if(meta.localeId === uiLanguage) row.classList.add('active');
    row.addEventListener('click', () => {
      setLanguage(meta.localeId).catch(() => {});
      closeD('drawLang');
    });

    const left = document.createElement('div');
    left.className = 'lang-item-left';
    const name = document.createElement('div');
    name.className = 'lang-item-name';
    name.textContent = meta.language || meta.localeId;
    const locale = document.createElement('div');
    locale.className = 'lang-item-locale';
    locale.textContent = meta.localeId;
    left.append(name, locale);

    const right = document.createElement('div');
    right.className = 'lang-item-right';
    const mismatch = popupVersion && meta.version && majorMinor(popupVersion) !== majorMinor(meta.version);
    if(mismatch){
      const warn = document.createElement('span');
      warn.className = 'lang-item-warn';
      warn.textContent = '⚠';
      warn.title = mismatchTip;
      right.appendChild(warn);
    }
    const translator = document.createElement('span');
    translator.textContent = meta.translator || t('unknown');
    right.appendChild(translator);

    row.append(left, right);
    listEl.appendChild(row);
  }
}

async function setLanguage(next){
  uiLanguage = resolveLocaleId(next);
  await loadPopupLocale(uiLanguage);
  document.documentElement.lang = uiLanguage;
  byId('btnLang').textContent = t('btnLangText');
  browser.storage.local.set({ uiLanguage });
  applyStaticTranslations();
  applyTheme();
  updateSyncUi();
  render();
}


applyTheme();
if(window.matchMedia){
  const popupThemeMedia = window.matchMedia('(prefers-color-scheme: light)');
  const onThemeChange = () => { if(uiTheme === 'auto') applyTheme(); };
  if(popupThemeMedia.addEventListener){
    popupThemeMedia.addEventListener('change', onThemeChange);
  } else if(popupThemeMedia.addListener){
    popupThemeMedia.addListener(onThemeChange);
  }
}

function normalizeName(s){ return String(s || '').toLowerCase().replace(/[@._\-\s]+/g, ' ').trim(); }
function accountKey(acc){ return normalizeName((acc.issuer||'') + ' ' + (acc.label||'')); }

function normalizeAutofillPattern(pattern){
  return String(pattern || '').trim().toLowerCase();
}
function parseAutofillPatterns(raw){
  return String(raw || '').split(',').map(normalizeAutofillPattern).filter(Boolean).filter((item, idx, arr) => arr.indexOf(item) === idx);
}
function formatAutofillPatterns(patterns){
  return (Array.isArray(patterns) ? patterns : []).map(normalizeAutofillPattern).filter(Boolean).join(', ');
}

const ACCOUNT_SETTINGS_KEY = 'accountSettings';

function normalizeSequence(raw){
  const normalized = {};
  if(!raw || typeof raw !== 'object') return normalized;
  for(const [id, value] of Object.entries(raw)){
    const index = Number(value);
    if(!id || !Number.isFinite(index) || index < 0) continue;
    normalized[String(id)] = Math.floor(index);
  }
  return normalized;
}

async function loadAccountSettings(){
  const prefs = await browser.storage.local.get(ACCOUNT_SETTINGS_KEY);
  const data = prefs && prefs[ACCOUNT_SETTINGS_KEY];
  accountSettings = { sequence: normalizeSequence(data && data.sequence) };
}

async function persistAccountSettings(){
  await browser.storage.local.set({
    [ACCOUNT_SETTINGS_KEY]: accountSettings,
  });
}

function normalizeAccountRecord(acc){
  const next = Object.assign({}, acc || {});
  next.autofillPatterns = Array.isArray(next.autofillPatterns)
    ? next.autofillPatterns.map(normalizeAutofillPattern).filter(Boolean).filter((item, idx, arr) => arr.indexOf(item) === idx)
    : [];
  if(!next.autofillPatterns.length && typeof next.domain === 'string' && next.domain.trim()){
    next.autofillPatterns = [normalizeAutofillPattern(next.domain)];
  }
  return next;
}

function compareIssuerOrder(a, b){
  const issuerA = String(a.issuer || '').trim();
  const issuerB = String(b.issuer || '').trim();
  const issuerCmp = issuerA.localeCompare(issuerB, 'en', { numeric: true, sensitivity: 'base' });
  if(issuerCmp !== 0) return issuerCmp;

  const labelA = String(a.label || '').trim();
  const labelB = String(b.label || '').trim();
  const labelCmp = labelA.localeCompare(labelB, 'en', { numeric: true, sensitivity: 'base' });
  if(labelCmp !== 0) return labelCmp;

  return String(a.id || '').localeCompare(String(b.id || ''), 'en', { numeric: true, sensitivity: 'base' });
}

function compareAccountOrder(a, b){
  const sequence = (accountSettings && accountSettings.sequence) || {};
  const posA = sequence[String(a.id || '')];
  const posB = sequence[String(b.id || '')];
  const hasA = Number.isFinite(posA);
  const hasB = Number.isFinite(posB);
  if(hasA && hasB && posA !== posB) return posA - posB;
  if(hasA !== hasB) return hasA ? -1 : 1;

  return compareIssuerOrder(a, b);
}

async function sendMessage(payload){
  const resp = await browser.runtime.sendMessage(payload);
  if(!resp || resp.success === false){
    const err = new Error((resp && resp.error) || 'Request failed.');
    err.code = resp && resp.code;
    throw err;
  }
  return resp;
}

function setNodeState(el, baseClass, stateClass){
  if(!el) return;
  const value = (baseClass + (stateClass ? ' ' + stateClass : '')).trim();
  if(typeof el.className === 'string') {
    el.className = value;
  } else {
    el.setAttribute('class', value);
  }
}

function scheduleDisplayTick(){
  const now = performance.now();
  let delay = 1000;
  for(const acc of visibleAccounts){
    const expiresAt = displayCodesById.get(String(acc.id || ''))?.expiresAt;
    if(expiresAt > now) delay = Math.min(delay, expiresAt - now);
  }
  clearTimeout(globalTick);
  globalTick = setTimeout(() => {
    updateVisibleCodes();
    refreshDisplayCodes().catch(() => {});
    scheduleDisplayTick();
  }, Math.max(1, Math.ceil(delay)));
}

function startTicker(){
  if(globalTick === null) scheduleDisplayTick();
}

function isVaultLocked(){
  return !!(vaultStatus.encryptionEnabled && !vaultStatus.unlocked);
}

function guardVaultUnlocked(){
  if(!isVaultLocked()) return true;
  toast(t('vaultLockedActionBlocked'));
  return false;
}
function stopTicker(){
  if(globalTick !== null){ clearTimeout(globalTick); globalTick = null; }
}

function getDisplayCode(acc){
  const info = displayCodesById.get(String(acc.id || ''));
  if(info){
    if(info.type === 'hotp') return info;
    const remaining = Math.max(0, Math.ceil((info.expiresAt - performance.now()) / 1000));
    return { ...info, remaining, code: remaining ? info.code : '------' };
  }
  if(acc.type === 'hotp') return { code: '------', remaining: null, period: null, counter: Math.max(0, Number(acc.counter || 0)) };
  const period = Math.max(1, Number(acc.period || 30));
  return { code: '------', remaining: period, period };
}

function updateVisibleCodes(){
  for(const acc of visibleAccounts){
    const id = sid(acc);
    const codeEl = byId('code-' + id);
    if(!codeEl) continue;
    const ringEl = byId('rfg-' + id);
    const textEl = byId('rtxt-' + id);
    const { code, remaining, period, counter } = getDisplayCode(acc);
    const isHotp = acc.type === 'hotp';
    const level = isHotp ? '' : (remaining <= 5 ? 'urgent' : remaining <= 10 ? 'warn' : '');
    const pretty = fmt(code, acc.digits || 6);
    if(codeEl.textContent !== pretty) codeEl.textContent = pretty;
    setNodeState(codeEl, 'otp-code', level);
    if(textEl) textEl.textContent = isHotp ? String(Math.max(0, Number(counter || acc.counter || 0))) : String(remaining);
    if(ringEl){
      ringEl.style.strokeDashoffset = isHotp ? '0' : (2 * Math.PI * 13 * (1 - remaining / period)).toFixed(2);
      setNodeState(ringEl, 'ring-fg', level);
    }
  }
}

async function refreshDisplayCodes(){
  if(displayCodeRefreshInFlight) return displayCodeRefreshInFlight;
  const startedAt = performance.now();
  const ids = visibleAccounts.map(acc => String(acc.id || '')).filter(id => {
    if(!id) return false;
    const cached = displayCodesById.get(id);
    return !cached || cached.type === 'hotp' || !(cached.expiresAt > startedAt);
  });
  if(!ids.length) return;
  const revision = displayClockRevision;
  const refresh = sendMessage({ action:'generateCodesForDisplay', ids }).then(resp => {
    if(revision !== displayClockRevision) return;
    // Keep deadlines on the popup's monotonic clock, near the midpoint of the message round trip.
    const sampledAt = (startedAt + performance.now()) / 2;
    for(const item of (resp.items || [])){
      const expiresAt = item.type === 'totp' ? sampledAt + item.remainingMs : null;
      displayCodesById.set(String(item.id || ''), { ...item, expiresAt });
    }
    updateVisibleCodes();
    if(globalTick !== null) scheduleDisplayTick();
  });
  displayCodeRefreshInFlight = refresh;
  try {
    await refresh;
  } finally {
    displayCodeRefreshInFlight = null;
    if(revision !== displayClockRevision) refreshDisplayCodes().catch(() => {});
  }
}

function buildCard(acc){
  const { code, remaining, period, counter } = getDisplayCode(acc);
  const color = pal(acc.issuer || '');
  const level =
    acc.type !== 'hotp' && remaining !== null && remaining <= 5 ? 'urgent' :
    remaining !== null && remaining <= 10 ? 'warn' : '';

  const da = 2 * Math.PI * 13;
  const doff = acc.type === 'hotp' ? '0' : (remaining !== null ? (da * (1 - remaining / period)).toFixed(2) : '0');
  const id = sid(acc);

  const card = document.createElement('div');
  card.className = 'card';
  card.dataset.id = String(acc.id);
  card.draggable = true;

  const top = document.createElement('div');
  top.className = 'card-top';

  const info = document.createElement('div');
  info.className = 'card-info';

  const issuer = document.createElement('div');
  issuer.className = 'card-issuer';

  const dot = document.createElement('span');
  dot.className = 'dot';
  dot.style.backgroundColor = color;

  issuer.appendChild(dot);
  issuer.appendChild(document.createTextNode(acc.issuer || 'Unknown'));

  const label = document.createElement('div');
  label.className = 'card-label';
  label.textContent = acc.label || '';

  info.appendChild(issuer);
  info.appendChild(label);

  const meta = document.createElement('div');
  meta.className = 'card-meta';
  const patterns = Array.isArray(acc.autofillPatterns) ? acc.autofillPatterns.filter(Boolean) : [];
  if(patterns.length){
    const chip = document.createElement('span');
    chip.className = 'meta-chip match';
    chip.textContent = `${t('autofillMatchLabel')}: ${patterns.slice(0, 2).join(', ')}${patterns.length > 2 ? ` +${patterns.length - 2}` : ''}`;
    chip.title = patterns.join(', ');
    meta.appendChild(chip);
  }
  if(meta.childNodes.length) info.appendChild(meta);

  const acts = document.createElement('div');
  acts.className = 'card-acts';

  if (acc.type === 'hotp') {
    const nextBtn = document.createElement('button');
    nextBtn.className = 'act-btn';
    nextBtn.dataset.a = 'next';
    nextBtn.dataset.id = String(acc.id);
    nextBtn.title = t('nextCodeTitle');
    nextBtn.type = 'button';
    nextBtn.textContent = '↻';
    acts.appendChild(nextBtn);
  }

  const shareBtn = document.createElement('button');
  shareBtn.className = 'act-btn share';
  shareBtn.dataset.a = 'share';
  shareBtn.dataset.id = String(acc.id);
  shareBtn.title = tf('showQrCode', 'Export via QR');
  shareBtn.type = 'button';
  shareBtn.textContent = '↗';
  acts.appendChild(shareBtn);

  const editBtn = document.createElement('button');
  editBtn.className = 'act-btn edit';
  editBtn.dataset.a = 'edit';
  editBtn.dataset.id = String(acc.id);
  editBtn.title = t('editBtnTitle');
  editBtn.type = 'button';
  editBtn.textContent = '✎';
  acts.appendChild(editBtn);

  const delBtn = document.createElement('button');
  delBtn.className = 'act-btn del';
  delBtn.dataset.a = 'del';
  delBtn.dataset.id = String(acc.id);
  delBtn.title = t('deleteBtnTitle');
  delBtn.type = 'button';
  delBtn.textContent = '✕';
  acts.appendChild(delBtn);

  top.appendChild(info);
  top.appendChild(acts);

  const otp = document.createElement('div');
  otp.className = 'card-otp';

  const left = document.createElement('div');

  const codeEl = document.createElement('div');
  codeEl.className = level ? `otp-code ${level}` : 'otp-code';
  codeEl.id = `code-${id}`;
  codeEl.textContent = fmt(code, acc.digits || 6);

  const hint = document.createElement('div');
  hint.className = 'otp-hint';
  hint.textContent = t('clickToCopy');

  left.appendChild(codeEl);
  left.appendChild(hint);
  otp.appendChild(left);

  {
    const wrap = document.createElement('div');
    wrap.className = 'ring-wrap';

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'ring-svg');
    svg.setAttribute('width', '34');
    svg.setAttribute('height', '34');
    svg.setAttribute('viewBox', '0 0 34 34');

    const bg = document.createElementNS(svgNS, 'circle');
    bg.setAttribute('class', 'ring-bg');
    bg.setAttribute('cx', '17');
    bg.setAttribute('cy', '17');
    bg.setAttribute('r', '13');
    bg.setAttribute('fill', 'none');
    bg.setAttribute('stroke-width', '2.5');

    const fg = document.createElementNS(svgNS, 'circle');
    fg.setAttribute('class', level ? `ring-fg ${level}` : 'ring-fg');
    fg.setAttribute('cx', '17');
    fg.setAttribute('cy', '17');
    fg.setAttribute('r', '13');
    fg.setAttribute('fill', 'none');
    fg.setAttribute('stroke-width', '2.5');
    fg.setAttribute('stroke-dasharray', da.toFixed(2));
    fg.setAttribute('stroke-dashoffset', doff);
    fg.id = `rfg-${id}`;

    svg.appendChild(bg);
    svg.appendChild(fg);

    const num = document.createElement('div');
    num.className = 'ring-num';
    num.id = `rtxt-${id}`;
    num.textContent = acc.type === 'hotp'
      ? String(Math.max(0, Number(counter || acc.counter || 0)))
      : String(remaining);

    wrap.appendChild(svg);
    wrap.appendChild(num);
    otp.appendChild(wrap);
  }

  card.appendChild(top);
  card.appendChild(otp);

  return card;
}

function persistSequenceFromCurrentOrder(){
  const next = {};
  accounts.forEach((acc, idx) => { next[String(acc.id)] = idx; });
  accountSettings.sequence = next;
}

async function reorderAccount(dragId, dropId){
  const from = accounts.findIndex(a => String(a.id) === String(dragId));
  const to = accounts.findIndex(a => String(a.id) === String(dropId));
  if(from < 0 || to < 0 || from === to) return;
  const [moved] = accounts.splice(from, 1);
  accounts.splice(to, 0, moved);
  persistSequenceFromCurrentOrder();
  await persistAndRender();
}

function clearDragOverStyles(){
  for(const row of byId('list').querySelectorAll('.card.drag-over')) row.classList.remove('drag-over');
}

function finishTouchDrag(){
  if(!touchDragState) return;
  if(touchDragState.timerId) clearTimeout(touchDragState.timerId);
  if(touchDragState.card) touchDragState.card.classList.remove('dragging');
  byId('list').classList.remove('touch-dragging');
  touchDragState = null;
  dragAccountId = null;
  clearDragOverStyles();
}

function startTouchHoldDrag(e){
  if(!guardVaultUnlocked()) return;
  const card = e.target.closest('.card');
  if(!card) return;
  if(e.target.closest('[data-a], .otp-code')) return;
  finishTouchDrag();
  const touch = e.touches && e.touches[0];
  if(!touch) return;
  touchDragState = {
    card,
    startX: touch.clientX,
    startY: touch.clientY,
    lastDropId: null,
    dragging: false,
    timerId: setTimeout(() => {
      if(!touchDragState || touchDragState.card !== card) return;
      touchDragState.dragging = true;
      dragAccountId = String(card.dataset.id || '');
      card.classList.add('dragging');
      byId('list').classList.add('touch-dragging');
    }, TOUCH_DRAG_HOLD_MS),
  };
}

function moveTouchHoldDrag(e){
  if(!touchDragState) return;
  const touch = e.touches && e.touches[0];
  if(!touch) return;
  const dx = touch.clientX - touchDragState.startX;
  const dy = touch.clientY - touchDragState.startY;
  if(!touchDragState.dragging && Math.hypot(dx, dy) > 10){
    finishTouchDrag();
    return;
  }
  if(!touchDragState.dragging) return;
  e.preventDefault();
  const target = document.elementFromPoint(touch.clientX, touch.clientY)?.closest('.card');
  clearDragOverStyles();
  if(!target || String(target.dataset.id || '') === dragAccountId){
    touchDragState.lastDropId = null;
    return;
  }
  target.classList.add('drag-over');
  touchDragState.lastDropId = String(target.dataset.id || '');
}

async function endTouchHoldDrag(){
  if(!touchDragState) return;
  const shouldReorder = touchDragState.dragging && dragAccountId && touchDragState.lastDropId;
  const dragId = dragAccountId;
  const dropId = touchDragState.lastDropId;
  finishTouchDrag();
  if(shouldReorder) await reorderAccount(dragId, dropId);
}


async function openQrPreviewTabForAccountId(accountId){
  await sendMessage({ action:'openQrPreviewForAccount', id: accountId });
}

function siteFilterPatternMatches(hostname, pattern){
  const host = normalizeAutofillPattern(hostname);
  const rule = normalizeAutofillPattern(pattern);
  if(!host || !rule) return false;
  if(rule.startsWith('*.')){
    const base = rule.slice(2);
    return !!base && (host === base || host.endsWith('.' + base));
  }
  return host === rule;
}
const SERVICE_HOST_ALIASES = {
  github:['github'], google:['google'], cloudflare:['cloudflare'], meta:['meta','facebook'],
  facebook:['facebook'], microsoft:['microsoft','live','outlook'], amazon:['amazon'],
  apple:['apple','icloud'], discord:['discord'], dropbox:['dropbox'], paypal:['paypal'],
  twitter:['twitter','x.com'], x:['x.com','twitter'], linkedin:['linkedin'], reddit:['reddit'],
  steam:['steampowered','steamcommunity'], twitch:['twitch'], yahoo:['yahoo'],
  proton:['proton','protonmail'], bitbucket:['bitbucket'], gitlab:['gitlab']
};
function accountMatchesCurrentSite(account){
  if(!currentSiteHostname) return false;
  const patterns = Array.isArray(account.autofillPatterns) ? account.autofillPatterns : [];
  if(patterns.some(pattern => siteFilterPatternMatches(currentSiteHostname, pattern))) return true;
  const issuer = String(account.issuer || account.label || '').toLowerCase();
  const hostParts = currentSiteHostname.split('.');
  const hostTokens = new Set(hostParts);
  for(const [service, aliases] of Object.entries(SERVICE_HOST_ALIASES)){
    if(issuer.includes(service) && aliases.some(alias => hostParts.some(part => part.includes(alias)))) return true;
  }
  const normalizedIssuer = issuer.replace(/[^a-z0-9]/g, '');
  const genericHostParts = new Set(['www','com','net','org','edu','gov','mil','int','co','uk','us','ca','au','cn','jp','de','fr','io','app','dev','info','biz']);
  return hostParts.some(part => {
    const token = part.replace(/[^a-z0-9]/g, '');
    return token.length > 2 && !genericHostParts.has(token) && normalizedIssuer.includes(token);
  });
}
async function initSiteFilter(){
  const saved = await browser.storage.local.get('siteFilterEnabled');
  siteFilterEnabled = saved && saved.siteFilterEnabled != null ? !!saved.siteFilterEnabled : true;
  try {
    const tabs = await browser.tabs.query({ active:true, currentWindow:true });
    const tab = tabs && tabs[0];
    currentSiteTabId = tab && typeof tab.id === 'number' ? tab.id : null;
    const url = String(tab && tab.url || '');
    if(/^https?:\/\//i.test(url)) currentSiteHostname = new URL(url).hostname.toLowerCase();
  } catch (_) {
    currentSiteHostname = '';
    currentSiteTabId = null;
  }
  const checkbox = byId('siteFilterEnabled');
  if(checkbox){
    checkbox.checked = siteFilterEnabled;
    checkbox.addEventListener('change', async () => {
      siteFilterEnabled = checkbox.checked;
      await browser.storage.local.set({ siteFilterEnabled });
      render();
    });
  }
  render();
}
async function fillAccountInActiveTab(account){
  if(!currentSiteTabId) throw new Error(t('noActiveTab'));
  try {
    if(browser.permissions && typeof browser.permissions.request === 'function'){
      await browser.permissions.request({ origins: ['<all_urls>'] });
    }
  } catch(_) {}
  if(browser.permissions && typeof browser.permissions.contains === 'function'){
    const granted = await browser.permissions.contains({ origins: ['<all_urls>'] }).catch(() => true);
    if(!granted) throw new Error(t('autofillPermissionRequired'));
  }
  let fillStage = 'insertCSS';
  try {
    await browser.scripting.insertCSS({
      target:{ tabId:currentSiteTabId, allFrames:false },
      files:['/autofill/autofill.css']
    });
    fillStage = 'executeScript';
    await browser.scripting.executeScript({
      target:{ tabId:currentSiteTabId, allFrames:false },
      files:['/third-party/polyfill.min.js','/locales/i18n.js','/autofill/autofill-content.js']
    });
    fillStage = 'sendMessage';
    const response = await browser.tabs.sendMessage(currentSiteTabId, {
      action:'fillOtpFromPopup',
      accountId:String(account.id || '')
    });
    if(!response || !response.success) throw new Error((response && response.error) || t('noOtpInput'));
    return response;
  } catch(err) {
    const fillMessage = String(err && err.message || err || '');
    debugInfo('Autofill popup fill failed', { stage: fillStage, error: fillMessage }).catch(() => {});
    if(fillStage !== 'sendMessage' && /unexpected error|permission/i.test(fillMessage)){
      const granted = await browser.permissions.contains({ origins: ['<all_urls>'] }).catch(() => false);
      if(!granted) throw new Error(t('autofillPermissionRequired'));
    }
    throw new Error(fillStage + ': ' + fillMessage);
  }
}
function render(){
  const list = byId('list');
  const empty = byId('empty');
  if(isVaultLocked()){
    visibleAccounts = [];
    empty.style.display = 'none';
    list.replaceChildren(empty);
    stopTicker();
    return;
  }
  const q = byId('search').value.toLowerCase().trim();
  visibleAccounts = accounts
    .filter(a => !siteFilterEnabled || accountMatchesCurrentSite(a))
    .filter(a => (a.issuer||'').toLowerCase().includes(q) || (a.label||'').toLowerCase().includes(q))
    .slice()
    .sort(compareAccountOrder);
  empty.style.display = visibleAccounts.length ? 'none' : 'flex';
  const emptyTitle = byId('emptyTitle');
  const emptySub = byId('emptySub');
  if(siteFilterEnabled && accounts.length && !visibleAccounts.length && !q){
    const siteNames = [...new Set(accounts.map(a => String(a.issuer || a.label || '').trim()).filter(Boolean))];
    const siteSummary = siteNames.join('、');
    emptyTitle.textContent = t('noWebsiteMatchTitle');
    emptySub.textContent = tFmt('noWebsiteMatchSub', { sites: siteSummary || '—' });
  } else {
    emptyTitle.textContent = t('noAccountsYet');
    setMultilineText(emptySub, t('emptySub'));
  }
  const frag = document.createDocumentFragment();
  for(const acc of visibleAccounts) frag.appendChild(buildCard(acc));
  list.replaceChildren(empty, frag);
  if(visibleAccounts.some(a => a.type !== 'hotp')) startTicker(); else stopTicker();
  refreshDisplayCodes().catch(() => {});
}


function toDebugEnglishMessage(message){
  const raw = String(message == null ? '' : message);
  if(!raw) return raw;
  const langPack = I18N[uiLanguage] || {};
  const basePack = I18N[DEFAULT_LOCALE_ID] || {};
  for(const [key, value] of Object.entries(langPack)){
    if(String(value) === raw && basePack[key]) return String(basePack[key]);
  }
  return raw;
}

function toast(msg){
  const t = byId('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._tmr);
  toast._tmr = setTimeout(() => t.classList.remove('show'), 1800);
}

async function debugInfo(message, context){
  try {
    await browser.runtime.sendMessage({ action:'appendDebugInfo', message, context });
  } catch (_) {
    // Ignore debug logging errors to avoid affecting UX.
  }
}

const customScrollbarControllers = [];

function refreshCustomScrollbars(){
  customScrollbarControllers.forEach(controller => controller.update());
}

function openD(id){
  byId(id).classList.add('open');
  requestAnimationFrame(refreshCustomScrollbars);
}
function closeD(id){ byId(id).classList.remove('open'); }

let settingsScrollbarController = null;

function updateSettingsScrollbar(show = false){
  if(!settingsScrollbarController) return;
  settingsScrollbarController.update();
  if(show) settingsScrollbarController.revealTemporarily();
}

function updateSettingsDrawerView(update){
  const drawer = byId('drawSync').querySelector('.settings-drawer');
  const startHeight = drawer.getBoundingClientRect().height;
  update(drawer);

  if(!startHeight || !byId('drawSync').classList.contains('open')){
    clearTimeout(drawer._settingsResizeTimer);
    drawer.classList.remove('is-resizing');
    drawer.style.height = '';
    requestAnimationFrame(() => updateSettingsScrollbar());
    return;
  }

  drawer.style.height = 'auto';
  const maxHeight = parseFloat(getComputedStyle(drawer).maxHeight);
  const endHeight = Math.min(drawer.scrollHeight, Number.isFinite(maxHeight) ? maxHeight : drawer.scrollHeight);
  if(Math.abs(startHeight - endHeight) < 1 || window.matchMedia('(prefers-reduced-motion: reduce)').matches){
    clearTimeout(drawer._settingsResizeTimer);
    drawer.classList.remove('is-resizing');
    drawer.style.height = '';
    requestAnimationFrame(() => updateSettingsScrollbar());
    return;
  }

  drawer.classList.add('is-resizing');
  drawer.style.height = startHeight + 'px';
  drawer.offsetHeight;
  requestAnimationFrame(() => {
    drawer.style.height = endHeight + 'px';
  });
  drawer.addEventListener('transitionend', e => {
    if(e.propertyName !== 'height') return;
    clearTimeout(drawer._settingsResizeTimer);
    drawer.classList.remove('is-resizing');
    drawer.style.height = '';
    updateSettingsScrollbar();
  }, { once:true });
  clearTimeout(drawer._settingsResizeTimer);
  drawer._settingsResizeTimer = setTimeout(() => {
    drawer.classList.remove('is-resizing');
    drawer.style.height = '';
    updateSettingsScrollbar();
  }, 300);
}

function showSettingsMenu(){
  updateSettingsDrawerView(drawer => {
    drawer.classList.remove('is-section-open');
    drawer.querySelectorAll('[data-settings-panel]').forEach(panel => panel.classList.remove('active'));
    byId('settingSectionTitle').textContent = '';
    drawer.scrollTop = 0;
  });
}

function showSettingsSection(section){
  const drawer = byId('drawSync').querySelector('.settings-drawer');
  const entry = drawer.querySelector('[data-settings-section="' + section + '"]');
  const panel = drawer.querySelector('[data-settings-panel="' + section + '"]');
  if(!entry || !panel || entry.style.display === 'none') return;
  updateSettingsDrawerView(settingsDrawer => {
    settingsDrawer.querySelectorAll('[data-settings-panel]').forEach(item => item.classList.toggle('active', item === panel));
    byId('settingSectionTitle').textContent = entry.querySelector('.settings-menu-label').textContent;
    settingsDrawer.classList.add('is-section-open');
    settingsDrawer.scrollTop = 0;
  });
  if(section === 'clockSync') loadClockSyncSettings();
}

function nextAccountId(){
  if(crypto && crypto.randomUUID) return 'acc_' + crypto.randomUUID().replace(/-/g, '');
  return 'acc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

function findPotentialDuplicates(acc, pool = accounts){
  const issuer = normalizeName(acc.issuer);
  const label = normalizeName(acc.label);
  const full = accountKey(acc);
  return pool.filter(existing => {
    const exFull = accountKey(existing);
    const exIssuer = normalizeName(existing.issuer);
    const exLabel = normalizeName(existing.label);
    if(existing.id && acc.id && String(existing.id) === String(acc.id)) return false;
    if(full && exFull === full) return true;
    if(label && exLabel === label) return true;
    if(issuer && label && exIssuer === issuer && (exLabel.includes(label) || label.includes(exLabel))) return true;
    return false;
  });
}

function duplicateWarningText(acc, matches){
  const sample = matches.slice(0, 3).map(m => `${m.issuer || t('unknown')} / ${m.label || t('noLabel')}`).join('\n');
  return `Found ${matches.length} account name match${matches.length > 1 ? 'es' : ''} for:\n${acc.issuer || t('unknown')} / ${acc.label || t('noLabel')}\n\n${sample}${matches.length > 3 ? '\n...' : ''}\n\nAdd it anyway?`;
}

function buildImportSummaryText(parsedCount, failCount, duplicateCount){
  const failPart = failCount ? tFmt('importFailPart', { count: failCount }) : '';
  const dupPart = duplicateCount ? tFmt('importDupPart', { count: duplicateCount }) : '';
  return tFmt('importSummary', { ok: parsedCount, failPart, dupPart });
}

async function parseImportData(raw){
  const resp = await sendMessage({ action:'parseAccountsForImport', rawText: raw });
  if(!resp || resp.success === false) throw new Error((resp && resp.error) || t('importNothing'));
  return { parsed: Array.isArray(resp.parsed) ? resp.parsed : [], fail: Number(resp.fail || 0), inputType: resp.inputType || 'unknown' };
}

async function saveAccounts(options = {}){
  if(accounts.length === 0){
    await debugInfo('Popup attempted empty account save', {
      allowEmpty: options.allowEmpty === true,
      callStack: String(new Error('empty account save callsite').stack || '').split('\\n').slice(0, 8).join('\\n'),
      popupReadyState: document.readyState,
      visibleAccountCount: visibleAccounts.length,
      vaultLocked: isVaultLocked(),
    });
  }
  const resp = await sendMessage({
    action:'saveAccounts',
    accounts,
    allowEmpty: options.allowEmpty === true,
  });
  if(!resp || resp.success === false){
    if(resp && resp.code === 'STALE_EMPTY_ACCOUNTS'){
      accounts = await loadAccounts();
      render();
    }
    throw new Error((resp && resp.error) || 'Could not save accounts.');
  }
  updateSyncBadgeFromResponse(resp);
}

async function persistAndRender(options = {}){
  const ids = new Set(accounts.map(acc => String(acc.id)));
  const seq = (accountSettings && accountSettings.sequence) || {};
  for(const id of Object.keys(seq)){
    if(!ids.has(id)) delete seq[id];
  }
  accountSettings.sequence = normalizeSequence(seq);
  await saveAccounts(options);
  await persistAccountSettings();
  render();
}

async function pushAccount(acc, opts = {}){
  const item = normalizeAccountRecord(Object.assign({}, acc, { id: acc.id || nextAccountId() }));
  const matches = findPotentialDuplicates(item);
  if(matches.length && !opts.skipDuplicateConfirm){
    const ok = window.confirm(duplicateWarningText(item, matches));
    if(!ok) return false;
  }
  accounts.push(item);
  await persistAndRender();
  return true;
}

function resetForm(){
  ['fIssuer','fLabel','fSecret','fUri','fAutofillPatterns'].forEach(id => { const el = byId(id); if(el) el.value = ''; });
  byId('addErr').style.display = 'none';
  byId('dupHint').style.display = 'none';
  byId('fType').value = 'totp';
  byId('fSecretFormat').value = 'base32';
  byId('fDigits').value = '6';
  byId('fPeriod').value = '30';
  setQrStatus('', false);
  if(resetForm.qrPollInterval){ clearInterval(resetForm.qrPollInterval); resetForm.qrPollInterval = null; }
}

function resetEditForm(){
  editingAccountId = null;
  byId('editIssuer').value = '';
  byId('editLabel').value = '';
  byId('editAutofillPatterns').value = '';
  byId('editErr').style.display = 'none';
}

function openEditDrawer(acc){
  editingAccountId = acc.id;
  byId('editIssuer').value = acc.issuer || '';
  byId('editLabel').value = acc.label || '';
  byId('editAutofillPatterns').value = formatAutofillPatterns(acc.autofillPatterns);
  byId('editErr').style.display = 'none';
  openD('drawEdit');
}

function setQrStatus(msg, isErr){
  const el = byId('qrStatus');
  el.textContent = msg;
  el.className = 'qr-status' + (isErr ? ' qr-err' : '');
}

function updateDuplicateHint(){
  const hint = byId('dupHint');
  const draft = {
    issuer: byId('fIssuer').value.trim() || byId('fLabel').value.trim(),
    label: byId('fLabel').value.trim(),
  };
  if(!draft.label){
    hint.style.display = 'none';
    return;
  }
  const matches = findPotentialDuplicates(draft);
  if(!matches.length){
    hint.style.display = 'none';
    return;
  }
  hint.textContent = tFmt('duplicateHint', { count: matches.length, suffix: matches.length > 1 ? 's' : '' });
  hint.style.display = 'block';
}

async function loadAccounts(){
  const resp = await sendMessage({ action:'getAccounts' });
  return (resp.accounts || []).map(normalizeAccountRecord);
}

function fmtTs(ts){ return ts ? new Date(ts).toLocaleString() : t('never'); }

function updateSyncUi(){
  byId('autofillEnabled').checked = featureSettings.autofillEnabled !== false;
  byId('rightclickEnabled').checked = featureSettings.rightclickEnabled !== false;
  byId('rightclickAutofillEnabled').checked = featureSettings.rightclickAutofillEnabled !== false;
  byId('syncEnabled').checked = !!syncSettings.enabled || pendingWebdavSyncEnable;
  const urlField = byId('webdavUrl');
  const usernameField = byId('webdavUsername');
  const passwordField = byId('webdavPassword');
  const loginButton = byId('btnLoginWebdav');
  const logoutButton = byId('btnLogoutWebdav');
  const loggedIn = !!syncSettings.connected;
  if(urlField) urlField.value = loggedIn ? (syncSettings.url || '') : urlField.value;
  if(usernameField) usernameField.value = loggedIn ? (syncSettings.username || '') : usernameField.value;
  if(passwordField){
    // Do not clear an in-progress password entry during asynchronous UI refreshes.
    // On mobile, settings requests may finish after the user has started typing.
    if(loggedIn) passwordField.value = '••••••••••';
    passwordField.disabled = loggedIn;
    passwordField.readOnly = loggedIn;
    passwordField.setAttribute('aria-label', loggedIn ? 'WebDAV 已登录，密码已隐藏' : 'WebDAV 密码');
  }
  if(urlField) urlField.disabled = loggedIn;
  if(usernameField) usernameField.disabled = loggedIn;
  if(loginButton) loginButton.disabled = loggedIn;
  if(logoutButton) logoutButton.style.display = loggedIn ? '' : 'none';
  const meta = [
    t('storageModeLabel') + (syncSettings.enabled && syncSettings.connected ? t('storageModeSync') : t('storageModeLocal')),
    t('lastUpload') + fmtTs(syncSettings.lastUploadedAt),
    t('lastDownload') + fmtTs(syncSettings.lastDownloadedAt),
  ];
  byId('syncMeta').textContent = meta.join('\n');

  const badge = byId('syncBadge');
  const text = byId('syncBadgeText');
  badge.classList.remove('offline', 'syncing');
  if(syncSettings.enabled && syncSettings.connected){
    badge.classList.add('syncing');
    text.textContent = t('syncOn');
  } else {
    badge.classList.add('offline');
    text.textContent = t('localOnly');
  }
}

function updateSyncBadgeFromResponse(resp){
  if(resp && resp.settings) syncSettings = Object.assign({}, syncSettings, resp.settings);
  if(resp && resp.upload && resp.upload.updatedAt) syncSettings.lastUploadedAt = resp.upload.updatedAt;
  if(resp && resp.sync && resp.sync.updatedAt) syncSettings.lastUploadedAt = resp.sync.updatedAt;
  updateSyncUi();
}

function updateDebugUi(){
  const shouldShow = true;
  byId('settingDebugMenuItem').style.display = shouldShow ? 'flex' : 'none';
  byId('debugPanel').style.display = shouldShow ? 'block' : 'none';
  byId('debugEnabled').checked = !!debugState.enabled;
  byId('btnDownloadDebug').disabled = !debugState.enabled;
  const errEl = byId('debugErr');
  if(!shouldShow){
    errEl.style.display = 'none';
    errEl.textContent = '';
  }
}

async function loadSyncSettings(){
  const resp = await sendMessage({ action:'getSyncSettings' });
  if(resp.settings) syncSettings = Object.assign({}, syncSettings, resp.settings);
  updateSyncUi();
}
function clockSyncSourceInputs(){
  return [...byId('clockSyncForm').querySelectorAll('[name="clockSyncSource"]')];
}

function updateClockSyncStatus(){
  const { offsetMs, lastSyncAt, lastSyncResult } = clockSyncState;
  const offset = Number.isFinite(offsetMs)
    ? new Intl.NumberFormat(uiLanguage, { signDisplay: 'exceptZero', maximumFractionDigits: 3 }).format(offsetMs / 1000)
    : null;
  const result = lastSyncResult === 'success' ? t('clockSyncSuccess')
    : lastSyncResult === 'failed' ? t('clockSyncFailed') : t('clockSyncNever');
  byId('clockSyncMeta').textContent = [
    offset === null ? t('clockSyncSystemTime') : tFmt('clockSyncOffset', { offset }),
    tFmt('clockSyncLastAttempt', { time: lastSyncAt ? fmtTs(lastSyncAt) : t('clockSyncNever') }),
    tFmt('clockSyncLastResult', { result }),
    (lastSyncResult === 'success' && Number.isFinite(offsetMs))
      ? ''
      : '⚠ 时间未校准：验证码可能无效（系统时钟偏差或时间源不可达）',
  ].filter(Boolean).join('\n');
  byId('clockSyncClear').disabled = clockSyncBusy || offset === null;
}

function setClockSyncBusy(busy){
  clockSyncBusy = busy;
  for(const control of byId('clockSyncForm').elements) control.disabled = busy;
  byId('clockSyncClear').disabled = busy || !Number.isFinite(clockSyncState.offsetMs);
}

function showClockSyncError(key){
  const error = byId('clockSyncError');
  error.textContent = key ? t(key) : '';
  error.style.display = key ? 'block' : 'none';
  updateSettingsScrollbar();
}

function showClockSyncSettings(settings){
  clockSyncSettings = settings;
  for(const input of clockSyncSourceInputs()) input.checked = settings.sources.includes(input.value);
  byId('clockSyncEnabled').checked = settings.enabled;
  byId('clockSyncMaxOffset').value = settings.maxOffsetSeconds;
  byId('clockSyncInterval').value = settings.intervalMinutes;
}

async function loadClockSyncSettings(){
  if(clockSyncBusy) return;
  setClockSyncBusy(true);
  showClockSyncError();
  try {
    const { settings, state } = await sendMessage({ action: 'getClockSyncInfo' });
    showClockSyncSettings(settings);
    clockSyncState = state;
    updateClockSyncStatus();
  } catch (_) {
    showClockSyncError('clockSyncActionFailed');
  } finally {
    setClockSyncBusy(false);
  }
}

function readClockSyncSettings(){
  const sources = clockSyncSourceInputs().filter(input => input.checked).map(input => input.value);
  if(sources.length < 1 || sources.length > 3){
    showClockSyncError('clockSyncChooseSources');
    return null;
  }
  const maxOffsetSeconds = byId('clockSyncMaxOffset').valueAsNumber;
  const intervalMinutes = byId('clockSyncInterval').valueAsNumber;
  if(maxOffsetSeconds < 1 || !Number.isInteger(maxOffsetSeconds) || !Number.isSafeInteger(maxOffsetSeconds * 1000)
    || intervalMinutes < 1 || !Number.isInteger(intervalMinutes) || !Number.isSafeInteger(intervalMinutes * 60000)){
    showClockSyncError('clockSyncInvalidNumbers');
    return null;
  }
  return { enabled: byId('clockSyncEnabled').checked, sources, maxOffsetSeconds, intervalMinutes };
}

async function loadFeatureSettings(){
  const resp = await sendMessage({ action:'getFeatureSettings' });
  if(resp.settings) featureSettings = Object.assign({}, featureSettings, resp.settings);
  updateSyncUi();
}
async function loadDebugState(){
  const resp = await sendMessage({ action:'getDebugState' });
  if(resp.debug) debugState = Object.assign({}, debugState, resp.debug);
  if(debugState.enabled) debugUiUnlocked = true;
  updateDebugUi();
}

function updateVaultUi(){
  byId('vaultPassphrase').value = '';
  byId('vaultEncryptionEnabled').checked = !!vaultStatus.encryptionEnabled;
  byId('vaultMeta').textContent = [
    t('vaultMetaEncryption') + (vaultStatus.encryptionEnabled ? t('enabled') : t('disabled')),
    t('vaultMetaState') + (vaultStatus.encryptionEnabled ? (vaultStatus.unlocked ? t('unlocked') : t('locked')) : t('notRequired')),
    t('vaultMetaLastUnlock') + fmtTs(vaultStatus.lastUnlockedAt),
  ].join('\n');
  byId('vaultLockedPill').style.display = vaultStatus.encryptionEnabled && !vaultStatus.unlocked ? 'inline-flex' : 'none';
  byId('lockScreen').style.display = vaultStatus.encryptionEnabled && !vaultStatus.unlocked ? 'flex' : 'none';
  const encryptedUploadRow = byId('syncEncryptedUploadRow');
  if(encryptedUploadRow){
    encryptedUploadRow.style.display = vaultStatus.encryptionEnabled ? 'block' : 'none';
  }

  const locked = isVaultLocked();
  const gatedIds = ['btnAdd','btnImport','btnExport','btnSetting','search','btnReorderAll'];
  for(const id of gatedIds){
    const el = byId(id);
    if(!el) continue;
    el.disabled = locked;
    el.classList.toggle('is-disabled', locked);
    el.setAttribute('aria-disabled', locked ? 'true' : 'false');
  }
  render();
}

async function refreshVaultTimerSettings(){
  const resp = await sendMessage({ action:'getVaultTimerSettings' });
  if(resp && resp.settings){
    vaultTimerSettings = Object.assign({}, vaultTimerSettings, resp.settings);
  }
  byId('vaultTimerEnabled').checked = !!vaultTimerSettings.autoLockEnabled;
  byId('vaultTimerPeriod').value = Number(vaultTimerSettings.autoLockMinutes || 15);
}

async function refreshVaultStatus(){
  vaultStatus = await sendMessage({ action:'getVaultStatus' });
  updateVaultUi();
}

async function unlockWithInput(inputId, errId){
  const passphrase = byId(inputId).value;
  const errEl = byId(errId);
  errEl.style.display = 'none';
  try {
    await sendMessage({ action:'unlockVault', passphrase });
    await refreshVaultStatus();
    accounts = await loadAccounts();
    render();
    toast(t('vaultUnlockedToast'));
  } catch(err){
    errEl.textContent = err.message;
    errEl.style.display = 'block';
  }
}


async function migrateAccountSequenceIfMissing(){
  const prefs = await browser.storage.local.get(ACCOUNT_SETTINGS_KEY);
  const raw = prefs && prefs[ACCOUNT_SETTINGS_KEY];
  if(raw && typeof raw === 'object' && raw.sequence && typeof raw.sequence === 'object') return false;
  const beforeOrder = accounts.map(acc => String(acc && acc.id || ''));
  accounts = accounts.slice().sort(compareIssuerOrder);
  persistSequenceFromCurrentOrder();
  await persistAccountSettings();
  await debugInfo('Account sequence migrated to accountSettings.sequence', {
    reason: 'missing_sequence',
    accountCount: accounts.length,
    beforeOrder,
    afterOrder: accounts.map(acc => String(acc && acc.id || '')),
    sequenceSize: Object.keys((accountSettings && accountSettings.sequence) || {}).length,
  });
  return true;
}

async function boot(){
  const prefs = await browser.storage.local.get(['uiLanguage','uiTheme','uiLanguageMigrationV1']);
  if(!prefs.uiLanguageMigrationV1){
    if(!prefs.uiLanguage || prefs.uiLanguage === 'en-US'){
      prefs.uiLanguage = 'zh-CN';
      await browser.storage.local.set({ uiLanguage:'zh-CN', uiLanguageMigrationV1:true });
    } else {
      await browser.storage.local.set({ uiLanguageMigrationV1:true });
    }
  }
  uiTheme = prefs.uiTheme || 'auto';

  // Language resources and account ordering are independent; load them together.
  await Promise.all([loadAvailableLanguages(), loadAccountSettings()]);
  const fallbackLocale = DEFAULT_LOCALE_ID;
  await setLanguage(resolveLocaleId(prefs.uiLanguage || fallbackLocale));
  applyTheme();

  // The vault status is the only prerequisite for reading accounts.
  await refreshVaultStatus();
  if(vaultStatus.encryptionEnabled && !vaultStatus.unlocked){
    accounts = [];
    render();
    // Populate settings after the locked screen is already visible.
    Promise.allSettled([
      refreshVaultTimerSettings(),
      loadFeatureSettings(),
      loadSyncSettings(),
      loadDebugState(),
    ]);
    return;
  }

  // Show the account list as soon as it is available. Secondary settings are
  // loaded concurrently and must not delay the first usable popup render.
  const settingsReady = Promise.allSettled([
    refreshVaultTimerSettings(),
    loadFeatureSettings(),
    loadSyncSettings(),
    loadDebugState(),
  ]);
  accounts = await loadAccounts();
  await migrateAccountSequenceIfMissing();
  render();
  await settingsReady;
}

async function hasUnlimitedStoragePermission(){
  if(!browser.permissions || typeof browser.permissions.contains !== 'function') return true;
  try {
    return !!(await browser.permissions.contains({ permissions: ['unlimitedStorage'] }));
  } catch(_) {
    return false;
  }
}

async function handleDebugLogoTap(){
  const now = Date.now();
  debugTapTimes.push(now);
  while(debugTapTimes.length && now - debugTapTimes[0] > DEBUG_TAP_WINDOW_MS){
    debugTapTimes.shift();
  }
  if(debugTapTimes.length >= 5){
    debugTapTimes.length = 0;
    const granted = await hasUnlimitedStoragePermission();
    if(!granted) return;
    debugUiUnlocked = true;
    updateDebugUi();
    toast(t('debugUnlockedToast'));
  }
}

byId('btnReorderAll').addEventListener('click', async () => {
  if(!guardVaultUnlocked()) return;
  accounts = accounts.slice().sort(compareIssuerOrder);
  persistSequenceFromCurrentOrder();
  await persistAndRender();
  toast(tf('reorderAccountSuccess', 'Accounts reordered.'));
});

byId('btnAdd').addEventListener('click', () => {
  if(!guardVaultUnlocked()) return;
  openD('drawAdd');
});
byId('hdrLogo').addEventListener('click', handleDebugLogoTap);
byId('btnTheme').addEventListener('click', () => setTheme((document.documentElement.getAttribute('data-theme') || 'dark') === 'dark' ? 'light' : 'dark'));
byId('btnLang').addEventListener('click', () => openD('drawLang'));
byId('closeLang').addEventListener('click', () => closeD('drawLang'));
byId('drawLang').addEventListener('click', function(e){ if(e.target===this) closeD('drawLang'); });
byId('closeAdd').addEventListener('click', () => { closeD('drawAdd'); resetForm(); });
byId('drawAdd').addEventListener('click', function(e){ if(e.target===this){ closeD('drawAdd'); resetForm(); } });
const syncEntryBtn = settingButton();
if(syncEntryBtn) syncEntryBtn.addEventListener('click', () => {
  if(!guardVaultUnlocked()) return;
  showSettingsMenu();
  openD('drawSync');
});
byId('backSyncSetting').addEventListener('click', showSettingsMenu);
function createCustomScrollbar(scrollElement, scrollbarElement){
  const thumb = scrollbarElement.querySelector('.custom-scrollbar-thumb');
  let fadeTimer = 0;
  let targetHovered = false;
  let trackHovered = false;
  let drag = null;

  function hasOverflow(){
    return scrollElement.scrollHeight - scrollElement.clientHeight > 1;
  }

  function reveal(){
    if(!hasOverflow()) return;
    if(scrollbarElement.style.display === 'none') update();
    clearTimeout(fadeTimer);
    scrollbarElement.classList.add('visible');
  }

  function fade(){
    clearTimeout(fadeTimer);
    if(targetHovered || trackHovered || drag) return;
    fadeTimer = setTimeout(() => scrollbarElement.classList.remove('visible'), 650);
  }

  function revealTemporarily(){
    reveal();
    fade();
  }

  function update(){
    const rect = scrollElement.getBoundingClientRect();
    if(!rect.width || !rect.height || !hasOverflow()){
      scrollbarElement.style.display = 'none';
      scrollbarElement.classList.remove('visible');
      return;
    }

    scrollbarElement.style.display = 'block';
    const parent = scrollbarElement.offsetParent;
    if(!parent){
      scrollbarElement.style.display = 'none';
      return;
    }

    const parentRect = parent.getBoundingClientRect();
    const trackHeight = Math.max(0, scrollElement.clientHeight - 8);
    const scrollRange = Math.max(0, scrollElement.scrollHeight - scrollElement.clientHeight);
    const thumbHeight = Math.max(24, trackHeight * scrollElement.clientHeight / scrollElement.scrollHeight);
    const thumbRange = Math.max(0, trackHeight - thumbHeight);
    const thumbOffset = scrollRange ? thumbRange * scrollElement.scrollTop / scrollRange : 0;

    scrollbarElement.style.top = (rect.top - parentRect.top) + 'px';
    scrollbarElement.style.right = Math.max(0, parentRect.right - rect.right) + 'px';
    scrollbarElement.style.height = scrollElement.clientHeight + 'px';
    thumb.style.height = thumbHeight + 'px';
    thumb.style.transform = 'translateY(' + thumbOffset + 'px)';
    if(targetHovered || trackHovered || drag){
      scrollbarElement.classList.add('visible');
    }
  }

  scrollElement.addEventListener('scroll', () => {
    update();
    revealTemporarily();
  }, { passive:true });
  scrollElement.addEventListener('pointerenter', e => {
    if(e.pointerType === 'touch') return;
    targetHovered = true;
    reveal();
  });
  scrollElement.addEventListener('pointerleave', () => {
    targetHovered = false;
    fade();
  });
  scrollbarElement.addEventListener('pointerenter', e => {
    if(e.pointerType === 'touch') return;
    trackHovered = true;
    reveal();
  });
  scrollbarElement.addEventListener('pointerleave', () => {
    trackHovered = false;
    fade();
  });

  scrollbarElement.addEventListener('pointerdown', e => {
    update();
    reveal();
    const scrollRange = scrollElement.scrollHeight - scrollElement.clientHeight;
    if(scrollRange <= 0) return;
    const trackRect = scrollbarElement.getBoundingClientRect();
    const thumbRect = thumb.getBoundingClientRect();
    scrollElement.classList.add('custom-scroll-target-dragging');

    if(e.target !== thumb){
      const trackHeight = trackRect.height - 8;
      const thumbRange = Math.max(1, trackHeight - thumbRect.height);
      const desiredThumbTop = Math.max(0, Math.min(thumbRange, e.clientY - trackRect.top - 4 - thumbRect.height / 2));
      scrollElement.scrollTop = scrollRange * desiredThumbTop / thumbRange;
      update();
    }

    drag = {
      pointerId:e.pointerId,
      startY:e.clientY,
      startScrollTop:scrollElement.scrollTop
    };
    scrollbarElement.classList.add('dragging');
    scrollbarElement.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  scrollbarElement.addEventListener('pointermove', e => {
    if(!drag || e.pointerId !== drag.pointerId) return;
    const trackHeight = scrollbarElement.clientHeight - 8;
    const thumbRange = Math.max(1, trackHeight - thumb.getBoundingClientRect().height);
    const scrollRange = Math.max(0, scrollElement.scrollHeight - scrollElement.clientHeight);
    scrollElement.scrollTop = drag.startScrollTop
      + (e.clientY - drag.startY) * scrollRange / thumbRange;
    update();
    reveal();
    e.preventDefault();
  });

  function stopDrag(e){
    if(!drag || e.pointerId !== drag.pointerId) return;
    drag = null;
    scrollElement.classList.remove('custom-scroll-target-dragging');
    scrollbarElement.classList.remove('dragging');
    if(scrollbarElement.hasPointerCapture(e.pointerId)){
      scrollbarElement.releasePointerCapture(e.pointerId);
    }
    update();
    fade();
  }

  scrollbarElement.addEventListener('pointerup', stopDrag);
  scrollbarElement.addEventListener('pointercancel', stopDrag);

  if(typeof ResizeObserver === 'function'){
    new ResizeObserver(update).observe(scrollElement);
  }
  if(typeof MutationObserver === 'function'){
    new MutationObserver(() => requestAnimationFrame(update)).observe(scrollElement, {
      childList:true,
      subtree:true
    });
  }

  const controller = { update, revealTemporarily };
  customScrollbarControllers.push(controller);
  update();
  return controller;
}

createCustomScrollbar(byId('list'), byId('listScrollbar'));
createCustomScrollbar(byId('drawLang').querySelector('.lang-drawer'), byId('langScrollbar'));
settingsScrollbarController = createCustomScrollbar(
  byId('drawSync').querySelector('.settings-drawer'),
  byId('settingsScrollbar')
);
window.addEventListener('resize', refreshCustomScrollbars);
byId('settingsMenu').addEventListener('click', e => {
  const entry = e.target.closest('[data-settings-section]');
  if(entry) showSettingsSection(entry.dataset.settingsSection);
});
// vault2fa-mod: clock host permission is re-requested on demand
async function requestClockSyncHostPermissions(sources){
  const origins = [...new Set(sources.map(source => ({
    google: 'https://www.google.com/*',
    cloudflare: 'https://cp.cloudflare.com/*',
  })[source]).filter(Boolean))];
  if(!origins.length) return true;
  let accepted = false;
  try { accepted = await browser.permissions.request({ origins }); } catch(_) { accepted = false; }
  if(accepted) return true;
  const granted = await browser.permissions.contains({ origins });
  if(!granted) showClockSyncError('clockSyncPermissionDenied');
  return granted;
}

byId('clockSyncForm').addEventListener('submit', async e => {
  e.preventDefault();
  if(clockSyncBusy) return;
  showClockSyncError();
  const settings = readClockSyncSettings();
  if(!settings) return;
  const syncNow = e.submitter?.id === 'clockSyncNow';
  setClockSyncBusy(true);
  if(syncNow) byId('clockSyncMeta').textContent = t('clockSyncInProgress');
  try {
    if(settings.enabled || syncNow){
      const granted = await requestClockSyncHostPermissions(settings.sources);
      if(!granted) return;
    }
    if(!syncNow || JSON.stringify(settings) !== JSON.stringify(clockSyncSettings)){
      const saved = await sendMessage({ action: 'saveClockSyncSettings', settings });
      showClockSyncSettings(saved.settings);
      clockSyncState = saved.state;
    }
    if(syncNow){
      const response = await sendMessage({ action: 'syncClockNow' });
      clockSyncState = response.state;
    } else {
      toast(t('clockSyncSettingsSaved'));
    }
  } catch (_) {
    showClockSyncError('clockSyncActionFailed');
  } finally {
    setClockSyncBusy(false);
    updateClockSyncStatus();
  }
});
byId('clockSyncClear').addEventListener('click', async () => {
  setClockSyncBusy(true);
  showClockSyncError();
  try {
    const { state } = await sendMessage({ action: 'clearClockSyncOffset' });
    clockSyncState = state;
    toast(t('clockSyncOffsetCleared'));
  } catch (_) {
    showClockSyncError('clockSyncActionFailed');
  } finally {
    setClockSyncBusy(false);
    updateClockSyncStatus();
  }
});
byId('closeSync').addEventListener('click', () => {
  closeD('drawSync');
  showSettingsMenu();
});
byId('drawSync').addEventListener('click', function(e){
  if(e.target===this){
    closeD('drawSync');
    showSettingsMenu();
  }
});
byId('closeExport').addEventListener('click', () => closeD('drawExport'));
byId('drawExport').addEventListener('click', function(e){ if(e.target===this) closeD('drawExport'); });
byId('btnImport').addEventListener('click', () => {
  if(!guardVaultUnlocked()) return;
  openD('drawImport');
});
byId('closeImport').addEventListener('click', () => closeD('drawImport'));
byId('drawImport').addEventListener('click', function(e){ if(e.target===this) closeD('drawImport'); });
byId('closeEdit').addEventListener('click', () => { closeD('drawEdit'); resetEditForm(); });
byId('drawEdit').addEventListener('click', function(e){ if(e.target===this){ closeD('drawEdit'); resetEditForm(); } });

for(const btn of document.querySelectorAll('.tab')){
  btn.addEventListener('click', () => {
    activeTab = btn.dataset.tab;
    document.querySelectorAll('.tab').forEach(b => b.classList.remove('on'));
    btn.classList.add('on');
    byId('tabManual').style.display = activeTab==='manual' ? 'block' : 'none';
    byId('tabQr').style.display = activeTab==='qr' ? 'block' : 'none';
    byId('tabUri').style.display = activeTab==='uri' ? 'block' : 'none';
  });
}

byId('btnOpenQrTab').addEventListener('click', () => {
  if(!guardVaultUnlocked()) return;
  browser.storage.local.remove('pendingQrAccount');
  browser.tabs.create({ url: browser.runtime.getURL('qr/qr.html') });
  setQrStatus(t('qrTabOpenedStatus'), false);
  if(resetForm.qrPollInterval) clearInterval(resetForm.qrPollInterval);
  resetForm.qrPollInterval = setInterval(async () => {
    const result = await browser.storage.local.get('pendingQrAccount');
    if(!result.pendingQrAccount) return;
    clearInterval(resetForm.qrPollInterval);
    resetForm.qrPollInterval = null;
    await browser.storage.local.remove('pendingQrAccount');
    const added = await pushAccount(result.pendingQrAccount);
    if(added){ closeD('drawAdd'); resetForm(); toast(t('qrAccountAdded')); }
  }, 800);
});

byId('btnSave').addEventListener('click', async () => {
  if(!guardVaultUnlocked()) return;
  const errEl = byId('addErr');
  errEl.style.display = 'none';
  try {
    let acc;
    if(activeTab === 'uri'){
      const uri = byId('fUri').value.trim();
      if(!uri) throw new Error(t('needOtpAuthUri'));

      const { parsed } = await parseImportData(uri);
      if(!parsed.length) throw new Error(t('needOtpAuthUri'));

      let addedCount = 0;
      for(const item of parsed){
        const added = await pushAccount(item);
        if(added) addedCount++;
      }

      if(addedCount > 0){
         closeD('drawAdd');
         resetForm();
         toast(addedCount > 1 ? tFmt('migrationAccountsImported', { count: addedCount }) : t('accountSaved'));
       }
       return;
    } else if(activeTab === 'qr'){
      throw new Error(t('useOpenQrTabBtn'));
    } else {
      const secret = byId('fSecret').value.trim();
      const label = byId('fLabel').value.trim();
      const secretFormat = byId('fSecretFormat').value;
      if(!secret) throw new Error(t('secretRequired'));
      if(!label) throw new Error(t('accountNameRequired'));
      const draft = {
        type: byId('fType').value,
        issuer: byId('fIssuer').value.trim() || label,
        label,
        secret,
        secretFormat,
        algorithm: 'SHA1',
        digits: parseInt(byId('fDigits').value, 10),
        period: parseInt(byId('fPeriod').value, 10),
        counter: 0,
        autofillPatterns: parseAutofillPatterns(byId('fAutofillPatterns').value),
      };
      try {
        const normalized = await sendMessage({ action:'normalizeAccountForPopup', account: draft });
        acc = normalized && normalized.account;
      } catch(e){
        debugInfo('Popup manual account normalization failed', {
          secretFormat,
          secretLength: secret.length,
          parseError: e && e.message ? e.message : String(e),
          issuer: draft.issuer,
          label,
        });
        throw new Error(t('invalidSecretByFormat'));
      }
      debugInfo('Popup manual account normalized', {
        secretFormat,
        secretLength: secret.length,
        normalizedBase32Length: acc && acc.secret ? acc.secret.length : 0,
        issuer: draft.issuer,
        label,
        type: draft.type,
      });
    }
    const added = await pushAccount(acc);
    debugInfo('Popup add account submit result', {
      activeTab,
      added: !!added,
      accountType: acc && acc.type,
      issuer: acc && acc.issuer,
      label: acc && acc.label,
    });
    if(added){ closeD('drawAdd'); resetForm(); toast(t('accountAdded')); }
  } catch(e){
    debugInfo('Popup add account failed', {
      activeTab,
      error: toDebugEnglishMessage(e && e.message ? e.message : String(e)),
    });
    errEl.textContent = e.message;
    errEl.style.display = 'block';
  }
});

byId('btnExport').addEventListener('click', async () => {
  if(!guardVaultUnlocked()) return;
  if(!accounts.length){ toast(t('noAccountsToExport')); return; }
  const resp = await sendMessage({ action:'buildOtpAuthUrisForExport' });
  const lines = resp && Array.isArray(resp.uris) ? resp.uris : [];
  byId('exportData').value = lines.join('\n');
  openD('drawExport');
});
byId('btnCopyExport').addEventListener('click', () => {
  if(!guardVaultUnlocked()) return;
  navigator.clipboard.writeText(byId('exportData').value).then(() => toast(t('copied')));
});
byId('btnDownloadExportJson').addEventListener('click', async () => {
  if(!guardVaultUnlocked()) return;
  if(!accounts.length){ toast(t('exportJsonEmpty')); return; }
  const exportedMode = vaultStatus.encryptionEnabled
    && window.confirm(tf('exportJsonEncrypted', 'Local vault is encrypted. Export as encrypted?'))
    ? 'encrypted' : 'plaintext';
  let payload;
  try {
    const jsonExport = await sendMessage({ action: 'buildJsonExportPayload', encrypted: exportedMode === 'encrypted' });
    payload = jsonExport.payload;
  } catch(error){
    await debugInfo('Popup JSON export failed', { mode: exportedMode, error: toDebugEnglishMessage(error.message) });
    toast(error.message);
    return;
  }
  debugInfo('Popup JSON export requested', {
    mode: exportedMode,
    accountCount: exportedMode === 'plaintext' ? payload.accounts.length : null,
    fields: exportedMode === 'plaintext' ? ['id','type','issuer','label','secret','algorithm','digits','period','counter','autofillPatterns'] : ['kdf','iterations','salt','keyLength','cipher','version','iv','data'],
  });
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  a.href = url;
  a.download = tFmt('exportJsonFilename', { timestamp: stamp });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  debugInfo('Popup JSON export download triggered', {
    mode: exportedMode,
    accountCount: exportedMode === 'plaintext' ? payload.accounts.length : null,
    filename: a.download,
  });
});

async function applyImportRawText(rawText){
  const errEl = byId('importErr');
  errEl.style.display = 'none';
  try {
    const { parsed, fail, inputType } = await parseImportData(rawText);
    debugInfo('Popup import parse finished', {
      inputType,
      parsedCount: parsed.length,
      failedCount: fail,
    });
    if(!parsed.length){
      errEl.textContent = t('importNothing');
      errEl.style.display = 'block';
      return;
    }
    const duplicateCount = parsed.reduce((n, acc) => n + (findPotentialDuplicates(acc, accounts.concat(parsed)).length ? 1 : 0), 0);
    if(duplicateCount){
      const ok = window.confirm(tFmt('importDuplicateConfirm', { count: duplicateCount }));
      if(!ok) return;
    }
    accounts = accounts.concat(parsed.map(acc => normalizeAccountRecord(Object.assign({}, acc, { id: acc.id || nextAccountId() }))));
    await persistAndRender();
    debugInfo('Popup import persisted', {
      importedCount: parsed.length,
      failedCount: fail,
      duplicateWarned: duplicateCount,
      totalAccounts: accounts.length,
    });
    closeD('drawImport');
    byId('importData').value = '';
    toast(buildImportSummaryText(parsed.length, fail, duplicateCount));
  } catch(err){
    errEl.textContent = err.message;
    errEl.style.display = 'block';
  }
}

byId('btnOpenJsonImportTab').addEventListener('click', () => {
  if(!guardVaultUnlocked()) return;
  browser.tabs.create({ url: browser.runtime.getURL('json-import/json-import.html') });
  toast(t('openJsonImportTabStatus'));
  debugInfo('Popup opened JSON import tab');
});

byId('btnDoImport').addEventListener('click', async () => {
  if(!guardVaultUnlocked()) return;
  await applyImportRawText(byId('importData').value);
});

byId('search').addEventListener('input', render);
initSiteFilter().catch(err => console.error('[Vault2FA mod] filter init failed', err));
byId('fIssuer').addEventListener('input', updateDuplicateHint);
byId('fLabel').addEventListener('input', updateDuplicateHint);

byId('list').addEventListener('click', async e => {
  if(!guardVaultUnlocked()) return;
  const actionBtn = e.target.closest('[data-a]');
  if(actionBtn){
    const index = accounts.findIndex(a => String(a.id) === String(actionBtn.dataset.id));
    if(index < 0) return;
    if(actionBtn.dataset.a === 'del'){
      if(!window.confirm(t('deleteConfirm'))) return;
      accounts.splice(index, 1);
      await persistAndRender({ allowEmpty: accounts.length === 0 });
    }
    if(actionBtn.dataset.a === 'next'){
      accounts[index].counter = (accounts[index].counter || 0) + 1;
      await persistAndRender();
    }
    if(actionBtn.dataset.a === 'edit'){
      openEditDrawer(accounts[index]);
    }
    if(actionBtn.dataset.a === 'share'){
      try {
        await debugInfo('Popup opening QR export preview', {
          accountId: String(accounts[index].id || ''),
          issuer: String(accounts[index].issuer || ''),
          label: String(accounts[index].label || ''),
          type: accounts[index].type === 'hotp' ? 'hotp' : 'totp',
        });
        await openQrPreviewTabForAccountId(accounts[index].id);
        toast(tf('showQrCodeSuccess', 'QR Code generated in new tab.'));
      } catch (err) {
        toast((err && err.message) || 'Failed to generate QR image.');
      }
    }
    return;
  }
  const codeEl = e.target.closest('.otp-code');
  if(codeEl){
    const card = codeEl.closest('.card');
    const acc = accounts.find(a => String(a.id) === card.dataset.id);
    if(!acc) return;
    if(!guardVaultUnlocked()) return;
    try {
      const fillResult = await fillAccountInActiveTab(acc);
      if(fillResult && fillResult.deferred){
        if(acc.type === 'hotp') await refreshDisplayCodes();
        const pendingInfo = getDisplayCode(acc);
        const pendingCode = (pendingInfo && pendingInfo.code) || '';
        if(pendingCode){ try { await navigator.clipboard.writeText(pendingCode); } catch(_) {} }
        toast(t('autofillDeferred'));
      } else {
        toast(t('autofillSuccess'));
      }
    } catch(err) {
      if(acc.type === 'hotp') await refreshDisplayCodes();
      const info = getDisplayCode(acc);
      const code = (info && info.code) || '';
      if(code) await navigator.clipboard.writeText(code);
      const fillError = String(err && err.message || '');
      const fillToast = code
        ? (fillError === 'NO_OTP_INPUT' ? t('noOtpInputCopied') : (fillError || t('noOtpInputCopied')))
        : (fillError === 'NO_OTP_INPUT' ? t('noOtpInput') : (fillError || t('noOtpInput')));
      toast(fillToast);
    }
  }
});


byId('list').addEventListener('dragstart', (e) => {
  const card = e.target.closest('.card');
  if(!card) return;
  dragAccountId = String(card.dataset.id || '');
  card.classList.add('dragging');
  if(e.dataTransfer){
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragAccountId);
  }
});

byId('list').addEventListener('dragend', (e) => {
  const card = e.target.closest('.card');
  if(card) card.classList.remove('dragging');
  dragAccountId = null;
  clearDragOverStyles();
});

byId('list').addEventListener('dragover', (e) => {
  const target = e.target.closest('.card');
  if(!target || !dragAccountId || String(target.dataset.id || '') === dragAccountId) return;
  e.preventDefault();
  if(e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  clearDragOverStyles();
  target.classList.add('drag-over');
});

byId('list').addEventListener('drop', async (e) => {
  const target = e.target.closest('.card');
  if(!target || !dragAccountId) return;
  e.preventDefault();
  target.classList.remove('drag-over');
  await reorderAccount(dragAccountId, String(target.dataset.id || ''));
});
byId('list').addEventListener('touchstart', startTouchHoldDrag, { passive:true });
byId('list').addEventListener('touchmove', moveTouchHoldDrag, { passive:false });
byId('list').addEventListener('touchend', () => { endTouchHoldDrag().catch(() => {}); });
byId('list').addEventListener('touchcancel', finishTouchDrag);
byId('btnSaveEdit').addEventListener('click', async () => {
  if(!guardVaultUnlocked()) return;
  const errEl = byId('editErr');
  errEl.style.display = 'none';
  try {
    if(!editingAccountId) throw new Error(t('noEditAccountSelected'));
    const label = byId('editLabel').value.trim();
    const issuer = byId('editIssuer').value.trim() || label;
    if(!label) throw new Error(t('accountNameRequired'));
    const idx = accounts.findIndex(a => String(a.id) === String(editingAccountId));
    if(idx < 0) throw new Error(t('accountNotExists'));
    accounts[idx].issuer = issuer;
    accounts[idx].label = label;
    accounts[idx].autofillPatterns = parseAutofillPatterns(byId('editAutofillPatterns').value);
    await persistAndRender();
    closeD('drawEdit');
    resetEditForm();
    toast(t('saveEditSuccess'));
  } catch(err){
    errEl.textContent = err.message;
    errEl.style.display = 'block';
  }
});

['copy','cut','contextmenu','selectstart'].forEach(eventName => {
  byId('webdavPassword').addEventListener(eventName, event => {
    if(byId('webdavPassword').disabled) event.preventDefault();
  });
});

byId('btnLoginWebdav').addEventListener('click', async () => {
  const errEl = byId('syncErr'); errEl.style.display = 'none';
  try {
    try { await browser.permissions.request({ origins: ['<all_urls>'] }); } catch(_) {}
    const resp = await sendMessage({ action:'loginWebdav', settings:{
      url: byId('webdavUrl').value.trim(),
      username: byId('webdavUsername').value.trim(),
      password: byId('webdavPassword').value
    }});
    syncSettings = Object.assign({}, syncSettings, resp.settings || {}, { url: resp.url, username: resp.username, connected: true });
    updateSyncUi();
    toast(tf('webdavLoginSuccess', 'WebDAV 登录成功'));
  } catch(err){ errEl.textContent = err.message; errEl.style.display = 'block'; }
});

async function persistWebdavSyncSettings(enabledOverride){
  const errEl = byId('syncErr');
  errEl.style.display = 'none';
  const enabled = typeof enabledOverride === 'boolean' ? enabledOverride : byId('syncEnabled').checked;
  try {
    const resp = await sendMessage({ action:'saveSyncSettings', settings:{ enabled } });
    syncSettings = Object.assign({}, syncSettings, resp.settings || {});
    if(enabled) pendingWebdavSyncEnable = false;
    updateSyncUi();
    return true;
  } catch(err){
    errEl.textContent = err.message;
    errEl.style.display = 'block';
    updateSyncUi();
    return false;
  }
}

byId('syncEnabled').addEventListener('change', async () => {
  if(!guardVaultUnlocked()){
    updateSyncUi();
    return;
  }
  if(!byId('syncEnabled').checked){
    pendingWebdavSyncEnable = false;
    updateSyncUi();
    await persistWebdavSyncSettings(false);
    return;
  }
  // Encryption is mandatory for WebDAV sync. Keep sync disabled until the vault is encrypted.
  if(!vaultStatus.encryptionEnabled){
    pendingWebdavSyncEnable = true;
    byId('vaultEncryptionEnabled').checked = true;
    updateSyncUi();
    const passphraseField = byId('vaultPassphrase');
    passphraseField.scrollIntoView({ behavior:'smooth', block:'center' });
    passphraseField.focus();
    toast(tf('syncNeedsEncryption', 'Set a vault passphrase below, then click Apply Security Setting to enable WebDAV sync.'));
    return;
  }
  await persistWebdavSyncSettings(true);
});

byId('btnLogoutWebdav').addEventListener('click', async () => {
  const errEl = byId('syncErr'); errEl.style.display = 'none';
  try {
    const resp = await sendMessage({ action:'logoutWebdav' });
    syncSettings = Object.assign({}, syncSettings, resp.settings || {}, { connected:false, enabled:false, url:'', username:'' });
    byId('webdavPassword').value = '';
    updateSyncUi();
    toast(tf('webdavLogoutSuccess', '已退出 WebDAV 登录'));
  } catch(err){ errEl.textContent = err.message; errEl.style.display = 'block'; }
});

byId('btnSavePermission').addEventListener('click', async () => {
  if(!guardVaultUnlocked()) return;
  const errEl = byId('permissionErr');
  errEl.style.display = 'none';
  const autofillEnabled = byId('autofillEnabled').checked;
  const rightclickEnabled = byId('rightclickEnabled').checked;
  const rightclickAutofillEnabled = byId('rightclickAutofillEnabled').checked;
  try {
    const resp = await sendMessage({ action:'saveFeatureSettings', settings:{ autofillEnabled, rightclickEnabled, rightclickAutofillEnabled } });
    if(resp.settings) featureSettings = Object.assign({}, featureSettings, resp.settings);
    updateSyncUi();
    toast(tf('permissionSavedToast', 'Permission settings saved'));
  } catch (err) {
    errEl.textContent = err.message;
    errEl.style.display = 'block';
  }
});

byId('btnUploadSync').addEventListener('click', async () => {
  if(!guardVaultUnlocked()) return;
  const errEl = byId('syncErr'); errEl.style.display = 'none';
  try {
    const resp = await sendMessage({ action:'uploadSyncNow' });
    syncSettings.lastUploadedAt = resp.upload && resp.upload.updatedAt ? resp.upload.updatedAt : Date.now();
    updateSyncUi(); updateSyncBadgeFromResponse(resp); toast(t('uploadSuccess'));
  } catch(err){ errEl.textContent = err.message; errEl.style.display = 'block'; }
});

byId('btnDownloadSync').addEventListener('click', async () => {
  if(!guardVaultUnlocked()) return;
  const errEl = byId('syncErr'); errEl.style.display = 'none';
  if(!window.confirm(t('confirmCloudOverwrite'))) return;
  try {
    const preview = await sendMessage({ action:'downloadSyncToLocal', dryRun:true });
    const hasEncryptedHeader = !!(preview && preview.containsEncryptedHeader);
    const encryptedConfirmText = tf('confirmCloudEncryptedOverwrite', 'Downloaded cloud data contains an encrypted vault payload. Overwrite local data with encrypted payload and lock vault now?');
    if(hasEncryptedHeader && !window.confirm(encryptedConfirmText)) return;
    const resp = await sendMessage({ action:'downloadSyncToLocal', allowEncrypted: hasEncryptedHeader });
    syncSettings.lastDownloadedAt = Date.now();
    if(resp && resp.appliedEncryptedPayload){
      await refreshVaultStatus();
      accounts = [];
      render();
      toast(tf('downloadedEncryptedCloudData', 'Downloaded encrypted cloud data and locked vault'));
    } else {
      accounts = Array.isArray(resp.accounts) ? resp.accounts : [];
      render();
      toast(t('downloadedCloudData'));
    }
    updateSyncUi();
  } catch(err){ errEl.textContent = err.message; errEl.style.display = 'block'; }
});

byId('btnApplyVault').addEventListener('click', async () => {
  const errEl = byId('vaultErr'); errEl.style.display = 'none';
  const wantEncrypt = byId('vaultEncryptionEnabled').checked;
  const passphrase = byId('vaultPassphrase').value;
  const autoLockEnabled = byId('vaultTimerEnabled').checked;
  const autoLockMinutes = Math.max(1, parseInt(byId('vaultTimerPeriod').value, 10) || 15);
  try {
    let changed = false;
    if(wantEncrypt && !vaultStatus.encryptionEnabled){
      await sendMessage({ action:'enableEncryption', passphrase });
      changed = true;
    } else if(!wantEncrypt && vaultStatus.encryptionEnabled){
      if(!window.confirm(t('confirmDisableEncryption'))) return;
      await sendMessage({ action:'disableEncryption', passphrase });
      changed = true;
    } else if(wantEncrypt && vaultStatus.encryptionEnabled && !vaultStatus.unlocked){
      await sendMessage({ action:'unlockVault', passphrase });
      toast(t('vaultUnlockedToast'));
    }
    await refreshVaultStatus();
    if(pendingWebdavSyncEnable && vaultStatus.encryptionEnabled){
      const syncEnabled = await persistWebdavSyncSettings(true);
      if(!syncEnabled) throw new Error(byId('syncErr').textContent || 'Failed to enable WebDAV sync.');
    }
    const timerChanged = (autoLockEnabled !== !!vaultTimerSettings.autoLockEnabled)
      || (autoLockMinutes !== Math.max(1, parseInt(vaultTimerSettings.autoLockMinutes, 10) || 15));
    const timerResp = await sendMessage({ action:'saveVaultTimerSettings', settings:{ autoLockEnabled, autoLockMinutes } });
    if(timerResp && timerResp.settings){
      vaultTimerSettings = Object.assign({}, vaultTimerSettings, timerResp.settings);
    }
    if(timerChanged) changed = true;
    toast(tf(changed ? 'securitySettingChanged' : 'securitySettingUnchanged', changed ? 'Security settings updated' : 'Security settings unchanged'));
    await refreshVaultStatus();
    await refreshVaultTimerSettings();
    accounts = await loadAccounts();
    render();
  } catch(err){ errEl.textContent = err.message; errEl.style.display = 'block'; }
});

async function exportAllSettings(){
  const keys = [
    'uiLanguage','uiTheme','siteFilterEnabled','accountSettings',
    'featureSettings','syncSettings','webdavCredentials','vaultSettings','debugSettings'
  ];
  const stored = await browser.storage.local.get(keys);
  const settings = {
    uiLanguage: stored.uiLanguage || 'zh-CN',
    uiTheme: stored.uiTheme || 'auto',
    siteFilterEnabled: stored.siteFilterEnabled !== false,
    accountSettings: stored.accountSettings || {},
    featureSettings: stored.featureSettings || {},
    syncSettings: {
      enabled: !!(stored.syncSettings && stored.syncSettings.enabled),
      lastUploadedAt: stored.syncSettings && stored.syncSettings.lastUploadedAt || null,
      lastDownloadedAt: stored.syncSettings && stored.syncSettings.lastDownloadedAt || null,
    },
    webdavCredentials: stored.webdavCredentials || null,
    vaultSettings: {
      autoLockEnabled: !!(stored.vaultSettings && stored.vaultSettings.autoLockEnabled),
      autoLockMinutes: Number(stored.vaultSettings && stored.vaultSettings.autoLockMinutes || 15),
    },
    debugSettings: stored.debugSettings || { enabled:false },
  };
  const payload = {
    format: 'vault2fa-settings',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type:'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'Vault2FA-settings.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function importAllSettingsFile(file){
  const errEl = byId('allSettingsErr');
  errEl.style.display = 'none';
  try {
    const parsed = JSON.parse(await file.text());
    if(!parsed || parsed.format !== 'vault2fa-settings' || parsed.version !== 1 || !parsed.settings){
      throw new Error('设置文件格式无效或版本不受支持。');
    }
    const incoming = parsed.settings;
    if(!window.confirm('导入将覆盖当前扩展设置，包括 WebDAV 用户名和密码，但不会覆盖验证码账号和本地加密密钥。继续吗？')) return;
    const current = await browser.storage.local.get(['vaultSettings']);
    const currentVault = current.vaultSettings || {};
    const credentials = incoming.webdavCredentials;
    if(credentials && (!credentials.url || !credentials.username || !credentials.password)){
      throw new Error('设置文件中的 WebDAV 凭据不完整。');
    }
    const sync = incoming.syncSettings || {};
    const encryptionEnabled = !!currentVault.encryptionEnabled;
    const restoredSyncEnabled = !!sync.enabled && !!credentials && encryptionEnabled;
    const values = {
      uiLanguage: typeof incoming.uiLanguage === 'string' ? incoming.uiLanguage : 'zh-CN',
      uiTheme: ['auto','light','dark'].includes(incoming.uiTheme) ? incoming.uiTheme : 'auto',
      siteFilterEnabled: incoming.siteFilterEnabled !== false,
      accountSettings: incoming.accountSettings && typeof incoming.accountSettings === 'object' ? incoming.accountSettings : {},
      featureSettings: incoming.featureSettings && typeof incoming.featureSettings === 'object' ? incoming.featureSettings : {},
      syncSettings: {
        enabled: restoredSyncEnabled,
        connected: !!credentials,
        lastUploadedAt: sync.lastUploadedAt || null,
        lastDownloadedAt: sync.lastDownloadedAt || null,
      },
      vaultSettings: Object.assign({}, currentVault, {
        autoLockEnabled: !!(incoming.vaultSettings && incoming.vaultSettings.autoLockEnabled),
        autoLockMinutes: Math.max(1, parseInt(incoming.vaultSettings && incoming.vaultSettings.autoLockMinutes, 10) || 15),
      }),
      debugSettings: incoming.debugSettings && typeof incoming.debugSettings === 'object'
        ? { enabled: !!incoming.debugSettings.enabled } : { enabled:false },
    };
    if(credentials) values.webdavCredentials = credentials;
    await browser.storage.local.set(values);
    if(!credentials) await browser.storage.local.remove('webdavCredentials');
    await sendMessage({ action:'saveVaultTimerSettings', settings:values.vaultSettings });
    if(sync.enabled && !restoredSyncEnabled){
      toast('设置已导入；由于当前保险库未加密或缺少 WebDAV 凭据，自动同步保持关闭。');
    } else {
      toast('全部设置已导入。');
    }
    window.location.reload();
  } catch(err){
    errEl.textContent = err && err.message ? err.message : String(err);
    errEl.style.display = 'block';
  }
}

byId('btnExportAllSettings').addEventListener('click', async () => {
  if(!guardVaultUnlocked()) return;
  try { await exportAllSettings(); }
  catch(err){
    const el = byId('allSettingsErr'); el.textContent = err.message; el.style.display = 'block';
  }
});
byId('btnImportAllSettings').addEventListener('click', () => {
  if(!guardVaultUnlocked()) return;
  byId('importAllSettingsFile').click();
});
byId('importAllSettingsFile').addEventListener('change', async event => {
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if(file) await importAllSettingsFile(file);
});

byId('btnLockVault').addEventListener('click', async () => {
  const errEl = byId('vaultErr'); errEl.style.display = 'none';
  try {
    await sendMessage({ action:'lockVault' });
    await refreshVaultStatus();
    ['drawAdd','drawImport','drawExport','drawSync','drawEdit'].forEach(closeD);
    accounts = [];
    render();
    toast(t('vaultLockedToast'));
  } catch(err){
    if(err && err.code === 'NEED_ENCRYPTION_FIRST'){
      toast(t('needEncryptBeforeLock'));
      return;
    }
    errEl.textContent = err.message;
    errEl.style.display = 'block';
  }
});

byId('debugEnabled').addEventListener('change', async () => {
  const errEl = byId('debugErr');
  errEl.style.display = 'none';
  try {
    const enabled = byId('debugEnabled').checked;
    const resp = await sendMessage({ action:'setDebugEnabled', enabled });
    debugState = Object.assign({}, debugState, (resp && resp.debug) || {});
    if(!debugState.enabled){
      debugUiUnlocked = false;
    }
    updateDebugUi();
    toast(debugState.enabled ? t('debugModeOn') : t('debugModeOff'));
  } catch(err){
    byId('debugEnabled').checked = !!debugState.enabled;
    errEl.textContent = err.message;
    errEl.style.display = 'block';
  }
});

byId('btnCopyDebug').addEventListener('click', async () => {
  const errEl = byId('debugErr');
  errEl.style.display = 'none';
  try {
    const resp = await sendMessage({ action:'getDebugLogText' });
    const logText = String((resp && resp.text) || '');
    if(!logText){
      toast(t('debugLogEmpty'));
      return;
    }
    await navigator.clipboard.writeText(logText);
    toast(t('debugCopiedToast'));
  } catch(err){
    errEl.textContent = err.message;
    errEl.style.display = 'block';
  }
});

byId('btnClearDebug').addEventListener('click', async () => {
  const errEl = byId('debugErr');
  errEl.style.display = 'none';
  try {
    await sendMessage({ action:'clearDebugLog' });
    toast(t('debugClearedToast'));
  } catch(err){
    errEl.textContent = err.message;
    errEl.style.display = 'block';
  }
});

byId('btnDownloadDebug').addEventListener('click', async () => {
  const errEl = byId('debugErr');
  errEl.style.display = 'none';
  try {
    const resp = await sendMessage({ action:'getDebugLogText' });
    const text = String((resp && resp.text) || '');
    if(!text){
      toast(t('debugLogEmpty'));
      return;
    }
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vault2fa-debug-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch(err){
    errEl.textContent = err.message;
    errEl.style.display = 'block';
  }
});

byId('btnUnlock').addEventListener('click', () => unlockWithInput('unlockPassphrase', 'unlockErr'));
byId('unlockPassphrase').addEventListener('keydown', e => { if(e.key === 'Enter') unlockWithInput('unlockPassphrase', 'unlockErr'); });

// vault2fa-mod: no runtime message while the popup panel is still opening
const popupBootStartedAt = performance.now();
try {
  console.info('[Vault2FA] popup script initialized', {
    readyState: document.readyState,
    hasRuntime: !!(browser && browser.runtime),
  });
} catch(_) {}
boot().then(() => {
  try {
    console.info('[Vault2FA] popup boot completed', {
      elapsedMs: Math.round(performance.now() - popupBootStartedAt),
      accountCount: accounts.length,
      visibleAccountCount: visibleAccounts.length,
      vaultLocked: isVaultLocked(),
    });
  } catch(_) {}
}).catch(err => {
  console.error(err);
  toast(t('popupLoadFailed') + ': ' + (err && err.message ? err.message : String(err)));
});

// Settings and clock calibration can change while the action popup is open.
browser.storage.onChanged.addListener((changes, area) => {
  if(area !== 'local') return;
  if(changes.uiLanguage && changes.uiLanguage.newValue !== uiLanguage) setLanguage(changes.uiLanguage.newValue).catch(() => {});
  if(changes.uiTheme) setTheme(changes.uiTheme.newValue, false);
  if(changes.syncSettings) loadSyncSettings().catch(() => {});
  if(changes.featureSettings) loadFeatureSettings().catch(() => {});
  if(changes.clockSyncState){
    const { oldValue, newValue } = changes.clockSyncState;
    clockSyncState = newValue || {};
    updateClockSyncStatus();
    if((oldValue?.offsetMs || 0) !== (newValue?.offsetMs || 0)){
      displayClockRevision++;
      for(const [id, item] of displayCodesById){
        if(item.type === 'totp') displayCodesById.delete(id);
      }
      updateVisibleCodes();
      refreshDisplayCodes().catch(() => {});
    }
  }
});
