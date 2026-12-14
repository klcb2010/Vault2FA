// SPDX-License-Identifier: MIT
'use strict';

async function getAccountSecretFingerprint(account){
  const secret = String(account && account.secret || '').toUpperCase().replace(/\s+/g, '');
  if(!secret) return null;
  const bytes = new TextEncoder().encode(secret);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
}

async function getOtpAuthUriSecretFingerprint(uri){
  try {
    const parsed = new URL(String(uri || '').trim());
    const secret = String(parsed.searchParams.get('secret') || '').toUpperCase().replace(/\s+/g, '');
    if(!secret) return null;
    const bytes = new TextEncoder().encode(secret);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
  } catch(_) {
    return null;
  }
}

function buildAutofillCodeInfo(account, timestamp = Date.now() + (typeof getOtpClockOffsetSeconds === 'function' ? getOtpClockOffsetSeconds() * 1000 : 0)){
  const type = account && account.type === 'hotp' ? 'hotp' : 'totp';
  const algorithm = String((account && account.algorithm) || 'SHA1');
  const digits = Math.max(6, Number((account && account.digits) || 6));
  const secret = String((account && account.secret) || '').trim();
  if(!secret) throw new Error('Secret is required.');
  const normalizedSecret = secret.toUpperCase().replace(/\s+/g, '');
  const otpSecret = OTPAuth.Secret.fromBase32(normalizedSecret);
  if(type === 'hotp'){
    const counter = Math.max(0, Number((account && account.counter) || 0));
    const code = OTPAuth.HOTP.generate({ secret: otpSecret, algorithm, digits, counter });
    return { code, type, digits, algorithm, counter, period: null, remaining: null };
  }
  const period = Math.max(1, Number((account && account.period) || 30));
  const otp = new OTPAuth.TOTP({ secret: otpSecret, algorithm, digits, period });
  // Use one timestamp for code, counter and countdown to avoid boundary races.
  const code = otp.generate({ timestamp });
  const counter = otp.counter({ timestamp });
  const remainingMs = otp.remaining({ timestamp });
  const remaining = Math.ceil(remainingMs / 1000);
  return { code, type, digits, algorithm, counter, period, remaining, remainingMs, timestamp };
}

function generateAccountId(){
  const rand = (crypto && crypto.randomUUID)
    ? crypto.randomUUID().replace(/-/g, '')
    : (Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
  return 'acc_' + rand;
}

function parseSecretByFormat(secretRaw, format){
  const input = String(secretRaw || '').trim();
  const normalized = input.replace(/\s+/g, '');
  switch(String(format || 'base32').toLowerCase()){
    case 'base32':
      return OTPAuth.Secret.fromBase32(normalized.toUpperCase());
    case 'base64': {
      const b64 = normalized.replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '='.repeat((4 - (b64.length % 4 || 4)) % 4);
      const bytes = Uint8Array.from(atob(padded), ch => ch.charCodeAt(0));
      return new OTPAuth.Secret({ buffer: bytes.buffer });
    }
    case 'hex':
      return OTPAuth.Secret.fromHex(normalized);
    case 'utf8':
      return OTPAuth.Secret.fromUTF8(input);
    case 'latin1':
      return OTPAuth.Secret.fromLatin1(input);
    default:
      throw new Error('Unsupported secret format.');
  }
}

function normalizeAccountPatterns(patterns){
  return (Array.isArray(patterns) ? patterns : [])
    .map(v => String(v || '').trim().toLowerCase())
    .filter(Boolean)
    .filter((v, idx, arr) => arr.indexOf(v) === idx);
}

function buildOtpAuthUriForAccount(account){
  if(!account) throw new Error('Account was not found.');
  const type = account.type === 'hotp' ? 'hotp' : 'totp';
  const issuer = String(account.issuer || '').trim();
  const label = String(account.label || '').trim();
  const secret = OTPAuth.Secret.fromBase32(String(account.secret || '').toUpperCase().replace(/\\s+/g, '')).base32;
  const algorithm = String(account.algorithm || 'SHA1').toUpperCase();
  const digits = Math.max(6, Number(account.digits || 6));
  // Match Aegis' OTPAuth URI layout: encode the complete issuer-prefixed
  // label, then serialize parameters in Aegis' stable query order.
  const fullLabel = issuer && !label.toLowerCase().startsWith((issuer + ':').toLowerCase())
    ? issuer + ':' + label
    : label;
  const query = [];
  if(type === 'hotp'){
    query.push(['counter', Math.max(0, Number(account.counter || 0))]);
  } else {
    query.push(['period', Math.max(1, Number(account.period || 30))]);
  }
  query.push(
    ['digits', digits],
    ['algorithm', algorithm],
    ['secret', secret]
  );
  if(issuer) query.push(['issuer', issuer]);
  const queryString = query
    .map(([key, value]) => encodeURIComponent(key) + '=' + encodeURIComponent(String(value)))
    .join('&');
  return 'otpauth://' + type + '/' + encodeURIComponent(fullLabel) + '?' + queryString;
}
function buildDisplayCodeInfo(account, timestamp = Date.now() + (typeof getOtpClockOffsetSeconds === 'function' ? getOtpClockOffsetSeconds() * 1000 : 0)){
  const id = String(account && account.id || '');
  const generatedAt = Number.isFinite(Number(timestamp)) ? Number(timestamp) : Date.now();
  try {
    // The caller supplies the already-adjusted timestamp. Never apply the
    // stored offset a second time in the display path.
    const info = buildAutofillCodeInfo(account, generatedAt);
    return {
      id,
      code: info.code,
      remainingMs: info.remainingMs,
      period: info.period,
      counter: info.counter != null ? Number(info.counter) : undefined,
      algorithm: info.algorithm,
      type: info.type,
      digits: info.digits,
      generatedAt,
    };
  } catch (error) {
    const isHotp = account && account.type === 'hotp';
    const fallbackPeriod = Math.max(1, Number((account && account.period) || 30));
    if(typeof appendDebugInfoSafely === 'function'){
      appendDebugInfoSafely('TOTP display code generation failed', {
        accountId: id,
        error: error && error.message ? error.message : String(error),
      });
    }
    return {
      id,
      code: '------',
      remainingMs: isHotp ? null : fallbackPeriod * 1000,
      period: isHotp ? null : fallbackPeriod,
      type: isHotp ? 'hotp' : 'totp',
      digits: Math.max(6, Number((account && account.digits) || 6)),
      generatedAt,
    };
  }
}

function normalizeImportedAccountRecord(incoming){
  const type = incoming && incoming.type === 'hotp' ? 'hotp' : 'totp';
  const label = String(incoming && incoming.label || '').trim();
  const issuer = String(incoming && incoming.issuer || label).trim() || label;
  const secretFormat = String(incoming && incoming.secretFormat || 'base32').toLowerCase();
  const rawSecret = String(incoming && incoming.secret || '').trim();
  if(!rawSecret) throw new Error('Secret is required.');
  const secret = parseSecretByFormat(rawSecret, secretFormat).base32;
  const account = {
    id: String(incoming && incoming.id || ''),
    type,
    issuer,
    label,
    secret,
    algorithm: String(incoming && incoming.algorithm || 'SHA1').toUpperCase(),
    digits: Math.max(6, Number(incoming && incoming.digits || 6)),
    period: type === 'hotp' ? undefined : Math.max(1, Number(incoming && incoming.period || 30)),
    counter: type === 'hotp' ? Math.max(0, Number(incoming && incoming.counter || 0)) : undefined,
    autofillPatterns: normalizeAccountPatterns(incoming && incoming.autofillPatterns),
  };
  if(!account.id) account.id = generateAccountId();
  if(!account.label) throw new Error('Account label is required.');
  return account;
}

function normalizeStoredAccountRecord(incoming){
  const type = incoming && incoming.type === 'hotp' ? 'hotp' : 'totp';
  const label = String(incoming && incoming.label || '').trim();
  const issuer = String(incoming && incoming.issuer || label).trim() || label;
  const rawSecret = String(incoming && incoming.secret || '').trim();
  if(!rawSecret) throw new Error('Secret is required.');
  const secret = OTPAuth.Secret.fromBase32(rawSecret.toUpperCase().replace(/\s+/g, '')).base32;
  const account = {
    id: String(incoming && incoming.id || ''),
    type,
    issuer,
    label,
    secret,
    algorithm: String(incoming && incoming.algorithm || 'SHA1').toUpperCase(),
    digits: Math.max(6, Number(incoming && incoming.digits || 6)),
    period: type === 'hotp' ? undefined : Math.max(1, Number(incoming && incoming.period || 30)),
    counter: type === 'hotp' ? Math.max(0, Number(incoming && incoming.counter || 0)) : undefined,
    autofillPatterns: normalizeAccountPatterns(incoming && incoming.autofillPatterns),
  };
  if(!account.id) account.id = generateAccountId();
  if(!account.label) throw new Error('Account label is required.');
  return account;
}

function accountFromOtpAuthUri(uri){
  const parsed = OTPAuth.URI.parse(String(uri || '').trim());
  return normalizeImportedAccountRecord({
    id: generateAccountId(),
    type: parsed instanceof OTPAuth.TOTP ? 'totp' : 'hotp',
    issuer: parsed.issuer || '',
    label: parsed.label || '',
    secret: parsed.secret.base32,
    algorithm: parsed.algorithm || 'SHA1',
    digits: parsed.digits,
    period: parsed instanceof OTPAuth.TOTP ? parsed.period : undefined,
    counter: parsed instanceof OTPAuth.HOTP ? parsed.counter : undefined,
    autofillPatterns: [],
  });
}

function expandOtpAuthInput(value){
  const text = String(value || '').trim();
  if(!text) return [];
  if(
    window.Vault2FAGoogleMigration &&
    window.Vault2FAGoogleMigration.isGoogleMigrationUri(text)
  ){
    const decoded = window.Vault2FAGoogleMigration.decodeGoogleMigrationUri(text);
    return (decoded.accounts || []).map(item =>
      window.Vault2FAGoogleMigration.buildOtpAuthUri(item)
    );
  }
  return [text];
}

function parseJsonImportAccounts(raw){
  const file = parseJsonTransfer(raw);
  if(file.encryptedPayload) throw new Error('Use the JSON import page for encrypted files.');
  return file.accounts;
}

function parseUriImportAccounts(raw){
  const lines = String(raw || '').split('\n').map(s => s.trim()).filter(Boolean);
  const accounts = [];
  let fail = 0;
  for(const uri of lines){
    try {
      const expanded = expandOtpAuthInput(uri);
      for(const item of expanded){
        accounts.push(accountFromOtpAuthUri(item));
      }
    } catch (_) {
      fail++;
    }
  }
  return { accounts, fail };
}

function parseAccountsForImportData(raw){
  const input = String(raw || '').trim();
  if(!input) return { accounts: [], fail: 0, inputType: 'empty' };
  if(input.startsWith('{') || input.startsWith('[')){
    return { accounts: parseJsonImportAccounts(input), fail: 0, inputType: 'json' };
  }
  const parsed = parseUriImportAccounts(input);
  return { accounts: parsed.accounts, fail: parsed.fail, inputType: 'uri_lines' };
}

// Imported copies keep their data but cannot reuse IDs already present in the list.
function mergeImportedAccounts(existing, incoming){
  const ids = new Set(existing.map(account => account.id));
  const copies = incoming.map(account => {
    const copy = Object.assign({}, account);
    if(ids.has(copy.id)) copy.id = generateAccountId();
    ids.add(copy.id);
    return copy;
  });
  return existing.concat(copies);
}
