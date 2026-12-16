import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

interface EncryptedEnvelopeV1 {
  v: 1;
  alg: 'aes-256-gcm';
  iv: string;
  tag: string;
  data: string;
}

const ENCRYPTED_FIELD_PREFIX = 'vtx_f1:';
const SCRYPT_PIN_PREFIX = 'scrypt$v1$';
const ADMIN_TOKEN_PREFIX = 'vtxa1.';
const RECORD_TOKEN_PREFIX = 'vtxr1.';
const DEFAULT_ADMIN_TOKEN_TTL_SEC = 8 * 60 * 60; // 8 hours
const DEFAULT_RECORD_TOKEN_TTL_SEC = 30 * 24 * 60 * 60; // 30 days

export interface AdminTokenPayload {
  sub: 'admin';
  role: 'admin';
  iat: number;
  exp: number;
  jti: string;
}

export interface RecordTokenPayload {
  sub: 'device_record';
  keychainId?: string;
  dniHash?: string;
  iat: number;
  exp: number;
  jti: string;
}

function toBase64Url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf-8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(input: string): Buffer {
  const std = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = std.length % 4;
  return Buffer.from(pad ? std + '='.repeat(4 - pad) : std, 'base64');
}

export class ServerCryptoVault {
  private readonly masterKey: Buffer;
  private readonly signingKey: Buffer;

  constructor(baseDir: string) {
    this.masterKey = ServerCryptoVault.resolveMasterKey(baseDir);
    this.signingKey = ServerCryptoVault.resolveSigningKey(this.masterKey);
  }

  private static resolveMasterKey(baseDir: string): Buffer {
    const envSecret = (
      process.env.API_ENCRYPTION_KEY ||
      process.env.DATA_ENCRYPTION_KEY ||
      ''
    ).trim();

    if (envSecret.length >= 16) {
      return crypto.scryptSync(envSecret, 'vortex-id-at-rest-salt-v1', 32);
    }

    const keyFile = path.join(baseDir, '.vortex_master.key');
    try {
      if (fs.existsSync(keyFile)) {
        const rawHex = fs.readFileSync(keyFile, 'utf-8').trim();
        if (/^[0-9a-fA-F]{64}$/.test(rawHex)) {
          return Buffer.from(rawHex, 'hex');
        }
      }
    } catch {
      // fall through to regenerate safely
    }

    const generated = crypto.randomBytes(32);
    try {
      fs.writeFileSync(keyFile, generated.toString('hex') + '\n', {
        encoding: 'utf-8',
        mode: 0o600
      });
      try {
        fs.chmodSync(keyFile, 0o600);
      } catch {
        // ignore chmod errors on restricted filesystems
      }
    } catch (err) {
      console.warn('[CryptoVault] Could not persist .vortex_master.key; using ephemeral key:', err);
    }
    return generated;
  }

  private static resolveSigningKey(masterKey: Buffer): Buffer {
    const envSigning = (process.env.API_SIGNING_SECRET || '').trim();
    if (envSigning.length >= 16) {
      return crypto.scryptSync(envSigning, 'vortex-id-hmac-signing-v1', 32);
    }
    return crypto.createHmac('sha256', masterKey).update('vortex-id-signing-subkey-v1').digest();
  }

  public isCustomEncryptionKeyConfigured(): boolean {
    return (process.env.API_ENCRYPTION_KEY || process.env.DATA_ENCRYPTION_KEY || '').trim().length >= 16;
  }

  public isCustomSigningKeyConfigured(): boolean {
    return (process.env.API_SIGNING_SECRET || '').trim().length >= 16;
  }

  // --- AES-256-GCM Envelope Encryption at Rest ---

  public encryptString(plaintext: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.masterKey, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf-8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${ENCRYPTED_FIELD_PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
  }

  public decryptString(value: string): string {
    if (!value.startsWith(ENCRYPTED_FIELD_PREFIX)) {
      return value;
    }
    const parts = value.slice(ENCRYPTED_FIELD_PREFIX.length).split(':');
    if (parts.length !== 3) {
      throw new Error('Malformed encrypted field payload.');
    }
    const iv = fromBase64Url(parts[0]);
    const tag = fromBase64Url(parts[1]);
    const ciphertext = fromBase64Url(parts[2]);

    const decipher = crypto.createDecipheriv('aes-256-gcm', this.masterKey, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf-8');
  }

  public isEncryptedString(value: unknown): value is string {
    return typeof value === 'string' && value.startsWith(ENCRYPTED_FIELD_PREFIX);
  }

  public encryptJsonEnvelope(data: unknown): EncryptedEnvelopeV1 {
    const json = JSON.stringify(data);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.masterKey, iv);
    const ciphertext = Buffer.concat([cipher.update(json, 'utf-8'), cipher.final()]);
    const tag = cipher.getAuthTag();

    return {
      v: 1,
      alg: 'aes-256-gcm',
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      data: ciphertext.toString('base64')
    };
  }

  public decryptJsonEnvelope<T>(envelope: EncryptedEnvelopeV1): T {
    const iv = Buffer.from(envelope.iv, 'base64');
    const tag = Buffer.from(envelope.tag, 'base64');
    const ciphertext = Buffer.from(envelope.data, 'base64');

    const decipher = crypto.createDecipheriv('aes-256-gcm', this.masterKey, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf-8');
    return JSON.parse(plaintext) as T;
  }

  private static isEnvelopeV1(parsed: unknown): parsed is EncryptedEnvelopeV1 {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
    const obj = parsed as Record<string, unknown>;
    return (
      obj.v === 1 &&
      obj.alg === 'aes-256-gcm' &&
      typeof obj.iv === 'string' &&
      typeof obj.tag === 'string' &&
      typeof obj.data === 'string'
    );
  }

  public readEncryptedJsonFile<T>(
    filePath: string,
    fallback: T
  ): { data: T; existed: boolean; migratedFromPlaintext: boolean } {
    if (!fs.existsSync(filePath)) {
      return { data: fallback, existed: false, migratedFromPlaintext: false };
    }
    try {
      const raw = fs.readFileSync(filePath, 'utf-8');
      const parsed = JSON.parse(raw) as unknown;
      if (ServerCryptoVault.isEnvelopeV1(parsed)) {
        return {
          data: this.decryptJsonEnvelope<T>(parsed),
          existed: true,
          migratedFromPlaintext: false
        };
      }
      // Legacy plaintext JSON: return parsed and signal migration
      return {
        data: parsed as T,
        existed: true,
        migratedFromPlaintext: true
      };
    } catch (err) {
      console.error(`[CryptoVault] Error reading ${path.basename(filePath)}:`, err);
      return { data: fallback, existed: true, migratedFromPlaintext: false };
    }
  }

  public writeEncryptedJsonFile(filePath: string, data: unknown): void {
    try {
      const envelope = this.encryptJsonEnvelope(data);
      fs.writeFileSync(filePath, JSON.stringify(envelope, null, 2), {
        encoding: 'utf-8',
        mode: 0o600
      });
    } catch (err) {
      console.error(`[CryptoVault] Error writing encrypted ${path.basename(filePath)}:`, err);
    }
  }

  // --- Salted scrypt PIN Hashing ---

  public hashPinScrypt(pin: string): string {
    const clean = pin.trim();
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(clean, salt, 32).toString('hex');
    return `${SCRYPT_PIN_PREFIX}${salt}$${derived}`;
  }

  public verifyPinScrypt(pin: string, storedHash: string): boolean {
    if (!storedHash.startsWith(SCRYPT_PIN_PREFIX)) return false;
    const rest = storedHash.slice(SCRYPT_PIN_PREFIX.length);
    const [salt, expectedHex] = rest.split('$');
    if (!salt || !expectedHex || !/^[0-9a-fA-F]{64}$/.test(expectedHex)) return false;
    const derived = crypto.scryptSync(pin.trim(), salt, 32);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  // --- HMAC-SHA256 Signed Bearer Tokens ---

  private signPayload(prefix: string, payloadObj: object): string {
    const encodedPayload = toBase64Url(JSON.stringify(payloadObj));
    const sig = crypto
      .createHmac('sha256', this.signingKey)
      .update(`${prefix}${encodedPayload}`)
      .digest();
    return `${prefix}${encodedPayload}.${toBase64Url(sig)}`;
  }

  private verifySignedToken<T extends { exp?: number }>(
    token: string,
    expectedPrefix: string
  ): T | null {
    if (!token || !token.startsWith(expectedPrefix)) return null;
    const body = token.slice(expectedPrefix.length);
    const dotIdx = body.indexOf('.');
    if (dotIdx <= 0) return null;

    const encodedPayload = body.slice(0, dotIdx);
    const providedSigStr = body.slice(dotIdx + 1);
    if (!encodedPayload || !providedSigStr) return null;

    try {
      const expectedSig = crypto
        .createHmac('sha256', this.signingKey)
        .update(`${expectedPrefix}${encodedPayload}`)
        .digest();
      const providedSig = fromBase64Url(providedSigStr);
      if (providedSig.length !== expectedSig.length) return null;
      if (!crypto.timingSafeEqual(providedSig, expectedSig)) return null;

      const parsed = JSON.parse(fromBase64Url(encodedPayload).toString('utf-8')) as T;
      if (!parsed || typeof parsed !== 'object') return null;
      const nowSec = Math.floor(Date.now() / 1000);
      if (typeof parsed.exp !== 'number' || parsed.exp < nowSec) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  public issueAdminSessionToken(ttlSeconds = DEFAULT_ADMIN_TOKEN_TTL_SEC): string {
    const nowSec = Math.floor(Date.now() / 1000);
    const payload: AdminTokenPayload = {
      sub: 'admin',
      role: 'admin',
      iat: nowSec,
      exp: nowSec + ttlSeconds,
      jti: crypto.randomBytes(12).toString('hex')
    };
    return this.signPayload(ADMIN_TOKEN_PREFIX, payload);
  }

  public verifyAdminSessionToken(token: string): AdminTokenPayload | null {
    const payload = this.verifySignedToken<AdminTokenPayload>(token.trim(), ADMIN_TOKEN_PREFIX);
    if (!payload || payload.sub !== 'admin' || payload.role !== 'admin') {
      return null;
    }
    return payload;
  }

  public hashDniForToken(dni?: string): string | undefined {
    const digits = String(dni || '').replace(/\D/g, '');
    if (digits.length < 5) return undefined;
    return crypto.createHmac('sha256', this.signingKey).update(`dni:${digits}`).digest('hex').slice(0, 24);
  }

  public issueRecordSyncToken(params: {
    keychainId?: string;
    dni?: string;
    ttlSeconds?: number;
  }): string {
    const nowSec = Math.floor(Date.now() / 1000);
    const payload: RecordTokenPayload = {
      sub: 'device_record',
      keychainId: params.keychainId ? params.keychainId.trim().toUpperCase().replace(/^#/, '') : undefined,
      dniHash: this.hashDniForToken(params.dni),
      iat: nowSec,
      exp: nowSec + (params.ttlSeconds || DEFAULT_RECORD_TOKEN_TTL_SEC),
      jti: crypto.randomBytes(12).toString('hex')
    };
    return this.signPayload(RECORD_TOKEN_PREFIX, payload);
  }

  public verifyRecordSyncToken(token: string): RecordTokenPayload | null {
    const payload = this.verifySignedToken<RecordTokenPayload>(token.trim(), RECORD_TOKEN_PREFIX);
    if (!payload || payload.sub !== 'device_record') {
      return null;
    }
    return payload;
  }
}
