#!/usr/bin/env python3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

def patch(relative, old, new):
    path = ROOT / relative
    source = path.read_text(encoding="utf-8")
    if new and new in source:
        return
    count = source.count(old)
    if count != 1:
        preview = " ".join(old.strip().splitlines()[:2])[:120]
        raise SystemExit(f"[mod] anchor mismatch in {relative}: {count} :: {preview}")
    path.write_text(source.replace(old, new, 1), encoding="utf-8")

# Footer sync badge, extension version link, and locked-pill placement.
patch("popup/popup.html",
    '<div class="sync-badge" id="syncBadge"><div class="sync-dot" id="syncDot"></div><span id="syncBadgeText">Local only</span></div>',
    '<div class="sync-badge" id="syncBadge"><span id="syncBadgeText">Local only</span><span class="sync-version-label" id="permissionVersionLabel">版本：</span><a class="sync-version-link" id="permissionVersionLink" href="https://addons.mozilla.org/zh-CN/developers/addon/2d26ddb08f7841948d04/versions" target="_blank" rel="noopener noreferrer"></a></div>')
patch("popup/popup.js",
    "tf('permissionVersionLabel', 'Current version:')",
    "tf('permissionVersionLabel', '版本：')")
patch("popup/popup.js",
    "tf('permissionVersionLinkTitle', 'View add-on versions')",
    "tf('permissionVersionLinkTitle', '查看扩展版本')")
# Apply footer styles as a single idempotent override. Upstream CSS may already
# contain earlier local edits, so do not depend on fragile upstream anchors.
css_path = ROOT / "popup/popup.css"
css_source = css_path.read_text(encoding="utf-8")
if "/* Vault2FA local footer overrides */" not in css_source:
    css_source += """
/* Vault2FA local footer overrides */
.sync-badge {
  display:flex; align-items:center; gap:4px; padding:6px 13px;
  border-radius:var(--rs); background:var(--accent); color:#000;
  font-family:inherit; font-size:12px; font-weight:600; white-space:nowrap;
}
.sync-badge.offline, .sync-badge.syncing { color:#000; }
.sync-badge.offline .sync-dot, .sync-badge.syncing .sync-dot { background:#000; }
.vault-pill { left:calc(50% + 58px); }
.sync-version-label { margin-left:6px; color:inherit; font:inherit; white-space:nowrap; }
.sync-version-link { color:inherit; font:inherit; text-decoration:underline; text-underline-offset:2px; white-space:nowrap; }
.sync-version-link:hover { opacity:.8; }
"""
    css_path.write_text(css_source, encoding="utf-8")

# Remove the editable-field context menu entry; retain image QR scanning.
patch("background/context-menu.js",
    """    if(featureSettings.rightclickAutofillEnabled !== false){
      browser.contextMenus.create({
        id: AUTOFILL_CONTEXT_MENU_ID,
        title: getContextMenuTitle(language, 'openAutofillPopup'),
        contexts: ['editable'],
      });
    }
""",
    "    // Vault2FA mod: editable-field context menu intentionally removed.\n")

# Import/export all extension settings, including WebDAV credentials.
patch("popup/popup.html",
    '    <div class="err" id="vaultErr"></div>',
    '''    <div class="err" id="vaultErr"></div>''')
# Put import and export as separate first-level actions in the settings menu.
patch("popup/popup.html",
    '''      </button>
      <label class="settings-menu-item site-filter-menu-item">''',
    '''      </button>
      <button class="settings-menu-item" id="btnImportAllSettings" type="button" title="导入将覆盖对应设置，不会覆盖验证码账号和本地加密密钥。">
        <span class="settings-menu-label">导入全部设置</span>
      </button>
      <button class="settings-menu-item" id="btnExportAllSettings" type="button" title="导出文件包含 WebDAV 用户名和密码明文，请妥善保管。">
        <span class="settings-menu-label">导出全部设置</span>
      </button>
      <label class="settings-menu-item site-filter-menu-item">''')
patch("popup/popup.html",
    '    <div class="settings-section" data-settings-panel="security">',
    '''    <input id="importAllSettingsFile" type="file" accept="application/json,.json" style="display:none" />
    <div class="err" id="allSettingsErr"></div>
    <div class="settings-section" data-settings-panel="security">''')

# Migrate installations that inherited the old English default once.
patch("popup/popup.js",
    "  const prefs = await browser.storage.local.get(['uiLanguage','uiTheme']);",
    """  const prefs = await browser.storage.local.get(['uiLanguage','uiTheme','uiLanguageMigrationV1']);
  if(!prefs.uiLanguageMigrationV1){
    if(!prefs.uiLanguage || prefs.uiLanguage === 'en-US'){
      prefs.uiLanguage = 'zh-CN';
      await browser.storage.local.set({ uiLanguage:'zh-CN', uiLanguageMigrationV1:true });
    } else {
      await browser.storage.local.set({ uiLanguageMigrationV1:true });
    }
  }""")

patch("popup/popup.js",
    "byId('btnLockVault').addEventListener('click', async () => {",
    r'''async function exportAllSettings(){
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

byId('btnLockVault').addEventListener('click', async () => {''')

# Surface the real startup exception in the popup instead of a generic message.
patch("popup/popup.js",
    "  toast(t('popupLoadFailed'));",
    "  toast(t('popupLoadFailed') + ': ' + (err && err.message ? err.message : String(err)));")

# Firefox fork identity and Chinese first-run language.
patch("manifest.json",
    '"id": "vault2fa@example.com"',
    '"id": "vault2fa-klcb@example.com"')
patch("locales/i18n.js",
    "const DEFAULT_LOCALE_ID = 'en-US';",
    "const DEFAULT_LOCALE_ID = 'zh-CN';")
patch("popup/popup.js",
    "let uiLanguage = 'en-US';",
    "let uiLanguage = 'zh-CN';")
patch("popup/popup.js",
    "  const fallbackLocale = availableLanguages[0] ? availableLanguages[0].localeId : DEFAULT_LOCALE_ID;",
    "  const fallbackLocale = DEFAULT_LOCALE_ID;")

# Current-site matching and one-click fill from the popup.
# Current upstream already declares siteFilterEnabled/currentSiteHostname/currentSiteTabId.
# Do not inject duplicate top-level bindings here.

site_filter = r"""function siteFilterPatternMatches(hostname, pattern){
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
  await browser.scripting.insertCSS({
    target:{ tabId:currentSiteTabId, allFrames:false },
    files:['autofill/autofill.css']
  });
  await browser.scripting.executeScript({
    target:{ tabId:currentSiteTabId, allFrames:false },
    files:['third-party/polyfill.min.js','locales/i18n.js','autofill/autofill-content.js']
  });
  const response = await browser.tabs.sendMessage(currentSiteTabId, {
    action:'fillOtpFromPopup',
    accountId:String(account.id || '')
  });
  if(!response || !response.success) throw new Error((response && response.error) || t('noOtpInput'));
  return response;
}
"""
# The current upstream already contains the site-filter implementation.
# Only inject it when syncing from an older upstream revision without these helpers.
popup_js = (ROOT / "popup/popup.js").read_text(encoding="utf-8")
site_filter_markers = (
    "function siteFilterPatternMatches(",
    "const SERVICE_HOST_ALIASES = {",
    "function accountMatchesCurrentSite(",
    "async function initSiteFilter(",
)
site_filter_present = [marker in popup_js for marker in site_filter_markers]
if not any(site_filter_present):
    patch("popup/popup.js", "function render(){\n", site_filter + "function render(){\n")
elif not all(site_filter_present):
    missing = [marker for marker, present in zip(site_filter_markers, site_filter_present) if not present]
    raise SystemExit("[mod] incomplete current-site popup implementation; refusing unsafe reinjection: " + ", ".join(missing))

popup_js = (ROOT / "popup/popup.js").read_text(encoding="utf-8")
for marker in site_filter_markers:
    count = popup_js.count(marker)
    if count != 1:
        raise SystemExit(f"[mod] expected exactly one popup helper {marker!r}, found {count}")

# A confirmed deletion of the final account is an intentional empty save.
# Keep the background stale-empty guard for every other caller.
patch("popup/popup.js",
    """      accounts.splice(index, 1);
      await persistAndRender();""",
    """      accounts.splice(index, 1);
      await persistAndRender({ allowEmpty: accounts.length === 0 });""")

# Record popup startup failures and completion so a toolbar click can be
# distinguished from a popup page that opened but failed during initialization.
patch("popup/popup.js",
    """boot().catch(err => {
  console.error(err);
  toast(t('popupLoadFailed') + ': ' + (err && err.message ? err.message : String(err)));
});""",
    """const popupBootStartedAt = performance.now();
debugInfo('Popup script initialized', {
  readyState: document.readyState,
  hasRuntime: !!(browser && browser.runtime),
}).catch(() => {});
boot().then(() => {
  debugInfo('Popup boot completed', {
    elapsedMs: Math.round(performance.now() - popupBootStartedAt),
    accountCount: accounts.length,
    visibleAccountCount: visibleAccounts.length,
    vaultLocked: isVaultLocked(),
  }).catch(() => {});
}).catch(err => {
  console.error(err);
  debugInfo('Popup boot failed', {
    elapsedMs: Math.round(performance.now() - popupBootStartedAt),
    error: err && err.message ? err.message : String(err),
    stack: String(err && err.stack || '').split('\\n').slice(0, 8).join('\\n'),
  }).catch(() => {});
  toast(t('popupLoadFailed') + ': ' + (err && err.message ? err.message : String(err)));
});""")
patch("popup/popup.js",
    "  empty.style.display = visibleAccounts.length ? 'none' : 'flex';\n  const frag = document.createDocumentFragment();",
    """  empty.style.display = visibleAccounts.length ? 'none' : 'flex';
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
  const frag = document.createDocumentFragment();""")

patch("popup/popup.js",
    "  visibleAccounts = accounts\n    .filter(a => (a.issuer||'').toLowerCase().includes(q) || (a.label||'').toLowerCase().includes(q))",
    "  visibleAccounts = accounts\n    .filter(a => !siteFilterEnabled || accountMatchesCurrentSite(a))\n    .filter(a => (a.issuer||'').toLowerCase().includes(q) || (a.label||'').toLowerCase().includes(q))")
patch("popup/popup.js",
    "byId('search').addEventListener('input', render);",
    "byId('search').addEventListener('input', render);\ninitSiteFilter().catch(err => console.error('[Vault2FA mod] filter init failed', err));")

patch("popup/popup.js",
    "  settingDrawerTitle: 'settingDrawerTitle', settingSecurityTitle: 'settingSecurityTitle', settingPermissionTitle: 'settingPermissionTitle',",
    "  settingDrawerTitle: 'settingDrawerTitle', settingSecurityTitle: 'settingSecurityTitle', settingPermissionTitle: 'settingPermissionTitle', settingSiteFilterTitle: 'settingSiteFilterTitle',\n  siteFilterEnabledText: 'siteFilterEnabledText', siteFilterEnabledHint: 'siteFilterEnabledHint',")
patch("popup/popup.js",
    "    settingPermissionTitle: 'Permissions',",
    "    settingPermissionTitle: 'Permissions',\n    settingSiteFilterTitle: 'Current Website Codes',\n    siteFilterEnabledText: 'Only current website codes',\n    noWebsiteMatchTitle: 'No codes match this website',\n    noWebsiteMatchSub: 'Sites with saved codes: {sites}',")

old_click = """  const codeEl = e.target.closest('.otp-code');
  if(codeEl){
    const card = codeEl.closest('.card');
    const acc = accounts.find(a => String(a.id) === card.dataset.id);
    if(!acc) return;
    if(acc.type === 'hotp') await refreshDisplayCodes();
    const info = getDisplayCode(acc);
    navigator.clipboard.writeText((info && info.code) || '').then(() => toast(t('copied')));
  }"""
new_click = """  const codeEl = e.target.closest('.otp-code');
  if(codeEl){
    const card = codeEl.closest('.card');
    const acc = accounts.find(a => String(a.id) === card.dataset.id);
    if(!acc) return;
    if(!guardVaultUnlocked()) return;
    try {
      await fillAccountInActiveTab(acc);
      toast(t('autofillSuccess'));
    } catch(err) {
      if(acc.type === 'hotp') await refreshDisplayCodes();
      const info = getDisplayCode(acc);
      const code = (info && info.code) || '';
      if(code) await navigator.clipboard.writeText(code);
      toast(code ? t('noOtpInputCopied') : (err.message === 'NO_OTP_INPUT' ? t('noOtpInput') : (err.message || t('noOtpInput'))));
    }
  }"""
patch("popup/popup.js", old_click, new_click)

# Put the site filter in its own first-level settings page, next to Permissions.
patch("popup/popup.html",
    '      <button class="settings-menu-item" type="button" data-settings-section="permission">',
    '''      <label class="settings-menu-item site-filter-menu-item">
        <span class="settings-menu-label" id="settingSiteFilterTitle">仅显示当前网站验证码</span>
        <input type="checkbox" id="siteFilterEnabled" class="site-filter-menu-toggle" aria-label="仅显示当前网站验证码" />
      </label>
      <button class="settings-menu-item" type="button" data-settings-section="permission">''')

# Declare only the selected clock providers as required host permissions.
# Firefox then presents its native extension-update permission prompt; no
# fragile runtime request from the popup is needed.
import json
manifest_path = ROOT / "manifest.json"
manifest_data = json.loads(manifest_path.read_text(encoding="utf-8"))
clock_origins = ["https://www.google.com/*", "https://cp.cloudflare.com/*"]
existing_hosts = manifest_data.get("host_permissions", [])
manifest_data["host_permissions"] = list(dict.fromkeys(
    [host for host in existing_hosts if host != "<all_urls>" and host not in clock_origins]
    + clock_origins
))
manifest_data.pop("optional_host_permissions", None)
manifest_path.write_text(json.dumps(manifest_data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

# Clock host permissions must be re-requested on demand. A host permission
# declared in manifest.json is granted automatically only on a fresh install;
# after an in-place update (or a refreshed sideloaded XPI) Firefox keeps it
# ungranted, which is exactly the hostPermissionGranted:false / network_error
# seen in the diagnostic logs. request() must be the first await so the click
# gesture from the "Sync now" submit button is still valid.
CLOCK_PERM_MARK = "// vault2fa-mod: clock host permission is re-requested on demand"
clock_perm_new = """// vault2fa-mod: clock host permission is re-requested on demand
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
}"""
clock_perm_path = ROOT / "popup/popup.js"
clock_perm_source = clock_perm_path.read_text(encoding="utf-8")
if CLOCK_PERM_MARK not in clock_perm_source:
    import re
    clock_perm_pattern = re.compile(r"async function requestClockSyncHostPermissions\(sources\)\{.*?\n\}", re.S)
    clock_perm_match = clock_perm_pattern.search(clock_perm_source)
    if not clock_perm_match:
        raise SystemExit("[mod] requestClockSyncHostPermissions not found")
    clock_perm_source = (
        clock_perm_source[:clock_perm_match.start()]
        + clock_perm_new
        + clock_perm_source[clock_perm_match.end():]
    )
    clock_perm_path.write_text(clock_perm_source, encoding="utf-8")

# Retry failed time sync every minute instead of waiting the full configured interval.
clock_retry_path = ROOT / "background" / "clock-sync.js"
clock_retry_source = clock_retry_path.read_text(encoding="utf-8")
if "if(state.lastSyncResult !== 'success') return state.lastSyncAt + 60_000;" not in clock_retry_source:
    patch("background/clock-sync.js",
        """function nextClockSyncAt(settings, state, now){
  // A wall clock jump backwards must not postpone the next attempt indefinitely.
  if(!Number.isFinite(state.lastSyncAt) || state.lastSyncAt > now) return now;
  return state.lastSyncAt + settings.intervalMinutes * 60000;
}""",
        """function nextClockSyncAt(settings, state, now){
  // A wall clock jump backwards must not postpone the next attempt indefinitely.
  if(!Number.isFinite(state.lastSyncAt) || state.lastSyncAt > now) return now;
  if(state.lastSyncResult !== 'success') return state.lastSyncAt + 60_000;
  return state.lastSyncAt + settings.intervalMinutes * 60000;
}""")

# Preserve detailed diagnostics for Firefox host-permission and transport failures.
clock_diag_path = ROOT / "background" / "clock-sync.js"
clock_diag_source = clock_diag_path.read_text(encoding="utf-8")
clock_old_catch = """  } catch (_) {
    return {
      source,
      rttMs: Math.round(performance.now() - startMonotonicMs),
      reason: controller.signal.aborted ? 'timeout' : 'network_error',
    };
  } finally {"""
clock_new_catch = """  } catch (error) {
    let permission = null;
    let grantedOrigins = [];
    try {
      const originPattern = new URL(CLOCK_SYNC_SOURCES[source]).origin + '/*';
      permission = await browser.permissions.contains({ origins: [originPattern] });
      const all = await browser.permissions.getAll();
      grantedOrigins = Array.isArray(all.origins) ? all.origins : [];
    } catch (_) {}
    const details = {
      source,
      originPattern: new URL(CLOCK_SYNC_SOURCES[source]).origin + '/*',
      hostPermissionGranted: permission,
      grantedOrigins,
      rttMs: Math.round(performance.now() - startMonotonicMs),
      reason: controller.signal.aborted ? 'timeout' : 'network_error',
      errorName: error && error.name ? error.name : null,
      errorMessage: error && error.message ? error.message : String(error),
    };
    await appendDebugInfoSafely('Clock sync transport diagnostic', details);
    return details;
  } finally {"""
if clock_old_catch in clock_diag_source:
    clock_diag_source = clock_diag_source.replace(clock_old_catch, clock_new_catch, 1)
clock_diag_path.write_text(clock_diag_source, encoding="utf-8")

# Keep OTP generation independent from stale readiness variables left by older clock mods.
background_path = ROOT / "background" / "background.js"
background_source = background_path.read_text(encoding="utf-8")
background_source = background_source.replace("        await otpClockOffsetReady;\\n", "")
background_path.write_text(background_source, encoding="utf-8")

# Bridge the local display/autofill clock API to upstream's clock-sync implementation.
clock_path = ROOT / "background" / "clock-sync.js"
clock_source = clock_path.read_text(encoding="utf-8")
if "function getClockSyncTimestampInfo()" not in clock_source:
    clock_anchor = """async function getClockSyncTimestamp(){
  const stored = await browser.storage.local.get(CLOCK_SYNC_STATE_KEY).catch(() => ({}));
  const offsetMs = stored[CLOCK_SYNC_STATE_KEY]?.offsetMs;
  return Date.now() + (Number.isFinite(offsetMs) ? offsetMs : 0);
}
"""
    clock_bridge = clock_anchor + """
// Compatibility bridge for local OTP display/autofill code. Clock sync is optional.
const otpClockOffsetReady = Promise.resolve();

async function ensureOtpClockSyncFresh(){
  const { settings, state } = await getClockSyncInfo();
  if(settings.enabled && nextClockSyncAt(settings, state, Date.now()) <= Date.now()){
    await runClockSync('otp');
  }
}

async function getClockSyncTimestampInfo(){
  const { state } = await getClockSyncInfo();
  const offsetMs = Number.isFinite(state.offsetMs) ? state.offsetMs : 0;
  return {
    timestamp: Date.now() + offsetMs,
    offsetMs,
    offsetSource: Number.isFinite(state.offsetMs) && state.lastSyncResult === 'success' ? 'network-sync' : 'system-clock',
    clockSyncLastAt: state.lastSyncAt,
    clockSyncLastResult: state.lastSyncResult,
  };
}
"""
    if clock_anchor not in clock_source:
        raise SystemExit("[mod] upstream clock-sync timestamp anchor changed; compatibility bridge not installed")
    clock_path.write_text(clock_source.replace(clock_anchor, clock_bridge, 1), encoding="utf-8")

# Preserve the upstream clock-sync settings entry when adding local settings actions.
popup_html_path = ROOT / "popup" / "popup.html"
popup_html_current = popup_html_path.read_text(encoding="utf-8")
if 'data-settings-section="clockSync"' not in popup_html_current:
    patch("popup/popup.html",
        '      <button class="settings-menu-item" type="button" data-settings-section="permission">',
        '''      <button class="settings-menu-item" type="button" data-settings-section="clockSync">
        <img class="settings-menu-logo" src="../icons/time.svg" alt="" aria-hidden="true" />
        <span class="settings-menu-label" id="clockSyncTitle">时钟同步</span>
        <img class="settings-menu-chevron" src="../icons/enter.svg" alt="" aria-hidden="true" />
      </button>
      <button class="settings-menu-item" type="button" data-settings-section="permission">''')

# Allow a click on an OTP card to fill the currently focused web input.
patch("autofill/autofill-content.js",
    """    browserApi.runtime.onMessage.addListener((message) => {
      if(!message || message.action !== 'openAutofillPopupHere') return false;
      const input = isSupportedTextInput(state.lastContextInput) && state.lastContextInput.isConnected
        ? state.lastContextInput
        : document.activeElement;
      showAutofillForInput(input).catch(() => hideDropdown());
      return false;
    });""",
    """    browserApi.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if(message && message.action === 'fillOtpFromPopup'){
        (async () => {
          const activeInput = document.activeElement;
          const input = isSupportedTextInput(activeInput)
            ? activeInput
            : (isSupportedTextInput(state.lastContextInput) && state.lastContextInput.isConnected ? state.lastContextInput : null);
          if(!isSupportedTextInput(input)) throw new Error('NO_OTP_INPUT');
          const response = await browserApi.runtime.sendMessage({
            action:'generateCodeForAutofillById',
            id:String(message.accountId || ''),
            hostname:window.location.hostname || ''
          });
          if(!response || response.success === false || !response.code) throw new Error((response && response.error) || 'CODE_GENERATION_FAILED');
          input.focus();
          setNativeInputValue(input, response.code);
          fireInputEvents(input);
          return { success:true };
        })().then(sendResponse).catch(err => sendResponse({ success:false, error:err && err.message ? err.message : String(err) }));
        return true;
      }
      if(!message || message.action !== 'openAutofillPopupHere') return false;
      const input = isSupportedTextInput(state.lastContextInput) && state.lastContextInput.isConnected
        ? state.lastContextInput
        : document.activeElement;
      showAutofillForInput(input).catch(() => hideDropdown());
      return false;
    });""")

# Keep local UI strings stable across clean upstream release syncs.
def set_lang_entries(relative, entries):
    path = ROOT / relative
    lines = path.read_text(encoding="utf-8").splitlines()
    try:
        start = lines.index("[popup]") + 1
    except ValueError:
        raise SystemExit(f"[mod] missing [popup] section in {relative}")
    end = next((i for i in range(start, len(lines)) if lines[i].startswith("[") and lines[i].endswith("]")), len(lines))

    for key, value in entries.items():
        prefix = key + "="
        matches = [i for i in range(start, end) if lines[i].startswith(prefix)]
        if len(matches) > 1:
            raise SystemExit(f"[mod] duplicate locale key in {relative}: {key}")
        line = prefix + value
        if matches:
            lines[matches[0]] = line
        else:
            lines.insert(end, line)
            end += 1

    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


set_lang_entries("locales/zh-CN.lang", {
    "permissionVersionLabel": "版本：",
    "permissionVersionLinkTitle": "查看扩展版本",
    "settingSiteFilterTitle": "仅显示当前网站验证码",
    "siteFilterEnabledText": "仅当前网站验证码",
    "siteFilterEnabledHint": "仅显示与当前网页匹配的已录入验证码",
    "noWebsiteMatchTitle": "当前网站没有匹配的验证码",
    "noWebsiteMatchSub": "已录入验证码的站点：{sites}",
    "autofillSuccess": "已自动填入验证码",
    "noOtpInput": "当前网页没有可填入的输入框",
    "noOtpInputCopied": "未找到输入框，验证码已复制",
    "noActiveTab": "无法获取当前网页",
})
set_lang_entries("locales/en-US.lang", {
    "permissionVersionLabel": "Version:",
    "permissionVersionLinkTitle": "View extension versions",
    "settingSiteFilterTitle": "Current Website Codes",
    "siteFilterEnabledText": "Only current website codes",
    "siteFilterEnabledHint": "Only show saved codes matching the current website.",
    "noWebsiteMatchTitle": "No codes match this website",
    "noWebsiteMatchSub": "Sites with saved codes: {sites}",
    "autofillSuccess": "Verification code filled automatically",
    "noOtpInput": "No suitable input field found on the current page",
    "noOtpInputCopied": "No input field found; code copied instead",
    "noActiveTab": "Unable to access the current tab",
})

# ---------------------------------------------------------------------------
# Popup first-click diagnostics and first-paint optimization.
#
# Firefox only reveals a browser-action popup after the popup document fires
# `load` (ExtensionPopups.ViewPopup.attach awaits browserLoaded, with a 200ms
# grace period). A ~100KB synchronous popup.js delays that load event, and the
# load wait is the only part of the first toolbar click the extension controls.
# Deferring the heavy scripts behind `load` lets the panel appear with the
# already-static skeleton immediately and shortens the window in which the very
# first click can be swallowed. The lifecycle probe records whether the panel
# document was created and whether it ever became visible, so a first click that
# did nothing can be attributed to Firefox or to the popup page.
# ---------------------------------------------------------------------------
POPUP_PROBE_MARK = "<!-- vault2fa-popup-lifecycle-probe -->"
popup_html_file = ROOT / "popup/popup.html"
popup_html_source = popup_html_file.read_text(encoding="utf-8")

if POPUP_PROBE_MARK not in popup_html_source:
    popup_probe_js = """(function(){
  var startedAt = Date.now();
  var buffered = [];
  var shown = document.visibilityState === 'visible';
  function record(stage, extra){
    var entry = Object.assign({
      stage: stage,
      atMs: Math.round(performance.now()),
      nowMs: Date.now(),
      readyState: document.readyState,
      visibility: document.visibilityState,
      width: window.innerWidth,
      height: window.innerHeight,
      href: location.href,
      timeOrigin: Math.round(performance.timeOrigin || 0),
    }, extra || {});
    buffered.push(entry);
    try { console.info('[POPUP-LIFECYCLE]', stage, entry); } catch(_) {}
  }
  function flush(){
    if(!buffered.length) return;
    var payload = { entries: buffered, startedAt: startedAt };
    buffered = [];
    try {
      if(window.browser && browser.runtime && browser.runtime.sendMessage){
        browser.runtime.sendMessage({ action: 'logPopupLifecycle', payload: payload }).catch(function(){});
      }
    } catch(_) {}
  }
  record('document-start', {});
  window.addEventListener('pageshow', function(e){ record('pageshow', { persisted: !!e.persisted }); flush(); });
  window.addEventListener('pagehide', function(e){ record('pagehide', { persisted: !!e.persisted }); flush(); });
  document.addEventListener('visibilitychange', function(){
    if(document.visibilityState === 'visible') shown = true;
    record('visibilitychange', {});
    if(document.visibilityState !== 'visible') flush();
  });
  window.addEventListener('error', function(e){
    record('error', { message: String(e.message || ''), filename: String(e.filename || ''), lineno: e.lineno || 0 });
    flush();
  });
  window.addEventListener('unhandledrejection', function(e){
    record('unhandledrejection', { reason: String(e.reason) });
    flush();
  });
  window.setTimeout(function(){
    if(shown){
      record('panel-visible', { firstPaintMs: Math.round(performance.now()) });
    } else {
      // The popup document exists but the Firefox panel never became visible.
      record('panel-never-shown', { firstPaintMs: Math.round(performance.now()) });
    }
    flush();
  }, 700);
})();
"""
    (ROOT / "popup/lifecycle-probe.js").write_text(popup_probe_js, encoding="utf-8")
    patch("popup/popup.html", "<title>Vault 2FA</title>",
        '<title>Vault 2FA</title>\n' + POPUP_PROBE_MARK + '\n<script src="lifecycle-probe.js"></script>')

POPUP_DEFER_MARK = "<!-- vault2fa-deferred-scripts -->"
popup_html_source = popup_html_file.read_text(encoding="utf-8")
popup_blocking_scripts = """<script src="../third-party/polyfill.min.js"></script>
<script src="../locales/i18n.js"></script>
<script src="popup.js"></script>"""
if POPUP_DEFER_MARK not in popup_html_source:
    if popup_blocking_scripts not in popup_html_source:
        raise SystemExit("[mod] popup script block not found; deferred loader not installed")
    popup_bootstrap_js = """(function(){
  // Load the heavy popup scripts only after the document fired `load`.
  // Firefox shows the browser-action panel after `load` (or a 200ms grace
  // period), so a cheap initial load makes the first toolbar click reveal the
  // panel immediately instead of finishing only on a second click.
  var files = ['../third-party/polyfill.min.js', '../locales/i18n.js', 'popup.js'];
  function loadNext(index){
    if(index >= files.length) return;
    var script = document.createElement('script');
    script.src = files[index];
    script.onload = function(){ loadNext(index + 1); };
    script.onerror = function(){ loadNext(index + 1); };
    document.body.appendChild(script);
  }
  function start(){ loadNext(0); }
  if(document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
})();
"""
    (ROOT / "popup/popup-bootstrap.js").write_text(popup_bootstrap_js, encoding="utf-8")
    patch("popup/popup.html", popup_blocking_scripts,
        POPUP_DEFER_MARK + '\n<script src="popup-bootstrap.js"></script>')

# Persist popup lifecycle events into a dedicated ring buffer that does not
# depend on the debug switch, so a first click that never opened a panel still
# leaves evidence. The entries are appended to the exported debug log too.
POPUP_LIFECYCLE_KEY = "popupLifecycleLog"
popup_lifecycle_case = """      case 'logPopupLifecycle': {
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
"""
background_file = ROOT / "background/background.js"
background_source = background_file.read_text(encoding="utf-8")
if "'logPopupLifecycle': {" not in background_source:
    patch("background/background.js",
        """    switch(message.action){
      case 'getAccounts': {""",
        "    switch(message.action){\n" + popup_lifecycle_case + "      case 'getAccounts': {")
elif "popupLifecycleLog: ring.slice(-200)" not in background_source:
    patch("background/background.js",
        """      case 'logPopupLifecycle': {
        try {
          await appendDebugInfo('Popup lifecycle', (message && message.payload) || {});
        } catch (_) {}
        sendResponse({ success: true });
        return;
      }
""",
        popup_lifecycle_case)

# Attach the popup lifecycle ring buffer to the exported debug log.
patch("background/debug.js",
    """async function getDebugLogText(){
  const result = await browser.storage.local.get(DEBUG_LOG_KEY);
  return String(result[DEBUG_LOG_KEY] || '');
}""",
    """async function getDebugLogText(){
  const result = await browser.storage.local.get([DEBUG_LOG_KEY, 'popupLifecycleLog']);
  const text = String(result[DEBUG_LOG_KEY] || '');
  const lifecycle = Array.isArray(result.popupLifecycleLog) ? result.popupLifecycleLog : [];
  if(!lifecycle.length) return text;
  const lines = lifecycle.map(entry => {
    try { return '[popup-lifecycle] ' + JSON.stringify(entry); }
    catch(_) { return '[popup-lifecycle] <unserializable>'; }
  });
  return text + (text ? '\\n' : '')
    + '--- popup lifecycle (recorded regardless of the debug switch) ---\\n'
    + lines.join('\\n') + '\\n';
}""")

# HTTP time sources answer with 204 directly, but a redirect must not abort the
# sample: follow it instead of failing the request.
patch("background/clock-sync.js", "      redirect: 'error',", "      redirect: 'follow',")

# Never imply that an uncalibrated clock still yields valid codes.
patch("popup/popup.js",
    """  byId('clockSyncMeta').textContent = [
    offset === null ? t('clockSyncSystemTime') : tFmt('clockSyncOffset', { offset }),
    tFmt('clockSyncLastAttempt', { time: lastSyncAt ? fmtTs(lastSyncAt) : t('clockSyncNever') }),
    tFmt('clockSyncLastResult', { result }),
  ].join('\\n');""",
    """  byId('clockSyncMeta').textContent = [
    offset === null ? t('clockSyncSystemTime') : tFmt('clockSyncOffset', { offset }),
    tFmt('clockSyncLastAttempt', { time: lastSyncAt ? fmtTs(lastSyncAt) : t('clockSyncNever') }),
    tFmt('clockSyncLastResult', { result }),
    (lastSyncResult === 'success' && Number.isFinite(offsetMs))
      ? ''
      : '⚠ 时间未校准：验证码可能无效（系统时钟偏差或时间源不可达）',
  ].filter(Boolean).join('\\n');""")

print("[mod] Firefox ID, Chinese default, current-site OTP filter and click-to-fill installed; upstream clock sync preserved")
print("[mod] popup lifecycle probe + deferred popup scripts installed; clock host permission re-request and uncalibrated warning installed")
