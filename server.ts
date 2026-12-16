import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import {
  parseColegioDutyRoster,
  detectMonthYearFromEmailText,
  stripHtmlToStructuredText,
  isColegioPharmacyEmail
} from './src/data/colegioParser.ts';
import {
  getMercadoPagoConfigStatus,
  createMercadoPagoPreference,
  createMercadoPagoSubscription,
  verifyMercadoPagoPayment,
  verifyMercadoPagoSubscription,
  verifyMercadoPagoAuthorizedPayment,
  verifyMercadoPagoWebhookSignature,
  VerifiedPaymentResult,
  VerifiedSubscriptionResult
} from './server/mercadoPago.ts';
import { getUnifiedPuntaAltaWeather, getUnifiedWeatherReport } from './server/weather.ts';
import {
  TravelerCategory,
  fetchTravelerOverviewServer,
  queryTravelerNearby,
  resolveTravelerPlace,
  searchTravelerPlace
} from './server/traveler.ts';
import { ServerCryptoVault } from './server/cryptoVault.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface ClinicalEventPayload {
  id: string;
  type: 'internacion' | 'cirugia' | 'antecedente' | 'otro';
  title: string;
  date?: string;
  institution?: string;
  details?: string;
}

interface MedicalRecordPayload {
  keychainId?: string;
  nombre?: string;
  dni?: string;
  domicilio?: string;
  sangre?: string;
  sangreLaboratorio?: string;
  sangreCertificado?: string;
  sangreTieneDoc?: boolean;
  donanteOrganos?: string;
  donanteRegistro?: string;
  donanteCertificado?: string;
  donanteTieneDoc?: boolean;
  enf?: string;
  med?: string;
  obraSocial?: string;
  doc?: string;
  tel?: string;
  cfam?: string;
  cami?: string;
  cmed?: string;
  foto?: string;
  fotoQr?: string;
  sexo?: string;
  embarazada?: boolean;
  embarazoFum?: string;
  embarazoObstetra?: string;
  historialClinico?: ClinicalEventPayload[];
  cirugiasPrevias?: string;
  internacionesPrevias?: string;
  antecedentesFamiliares?: string;
  historialClinicoProtected?: boolean;
  pinHash?: string;
  updatedAt?: string;
}

interface DatabaseStructure {
  primaryRecord: MedicalRecordPayload | null;
  keychains: Record<string, MedicalRecordPayload>;
}

interface SystemConfigPayload {
  monthlyFee: number;
  currency: string;
  membershipTitle: string;
  billingDescription: string;
  paymentAlias: string;
  paymentCbu: string;
  paymentHolder: string;
  adminPhone: string;
  adminPin?: string;
  adminPinSecretHash?: string;
  adminPinSha256?: string;
  isMembershipRequired: boolean;
  activationCodeHash?: string;
  activationCodePlain?: string;
  customDomain?: string;
  pharmacyAdOverride?: Record<string, unknown> | null;
  remisAdOverride?: Record<string, unknown> | null;
  updatedAt?: string;
}

// Crisp default verified face photo for initial emergency record
const DEFAULT_VERIFIED_PHOTO =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" fill="%23071536"/><circle cx="48" cy="40" r="19" fill="%23f8d1ab"/><rect x="41" y="52" width="14" height="18" fill="%23f1c29b"/><path d="M14 96 C24 70 72 70 82 96 Z" fill="%231e5bff"/><path d="M40 69 L48 80 L56 69" stroke="%23ffffff" stroke-width="2" fill="none"/><ellipse cx="48" cy="27" rx="21" ry="14" fill="%23382215"/><circle cx="41" cy="39" r="2.5" fill="%231c2833"/><circle cx="55" cy="39" r="2.5" fill="%231c2833"/><path d="M48 40 L46 47 L50 47" stroke="%23d99f73" stroke-width="1.8" fill="none"/><path d="M42 52 Q48 56 54 52" stroke="%23a85038" stroke-width="2" fill="none"/><rect x="2" y="2" width="92" height="92" rx="14" fill="none" stroke="%2337c8ff" stroke-width="3"/></svg>';

const INITIAL_PRIMARY_RECORD: MedicalRecordPayload = {
  keychainId: '0042',
  nombre: 'Carlos Alberto Gómez',
  dni: '28.452.910',
  domicilio: 'Colón 415, Punta Alta',
  sangre: 'O+',
  enf: 'Hipertensión controlada · Alergia severa a Penicilina',
  med: 'Losartán 50mg (1 comprimido cada mañana)',
  obraSocial: 'DIBA / IOSFA (Afiliado N° 48201-9)',
  doc: 'Dra. Marcela Rossi (Clínica Coronel Rosales)',
  tel: '02932421222',
  cfam: '2932456789',
  cami: '2932654321',
  cmed: '02932421222',
  foto: DEFAULT_VERIFIED_PHOTO,
  historialClinico: [
    {
      id: 'h1',
      type: 'cirugia',
      title: 'Apendicectomía Laparoscópica',
      date: 'Noviembre 2018',
      institution: 'Hospital Naval Puerto Belgrano',
      details: 'Sin complicaciones posoperatorias. Buena tolerancia anestésica.'
    },
    {
      id: 'h2',
      type: 'internacion',
      title: 'Internación por Neumonía Bilateral',
      date: 'Julio 2021 (7 días)',
      institution: 'Hospital Municipal Eva Perón',
      details: 'Oxigenoterapia y antibióticos macrólidos (respetar alergia estricta a penicilinas).'
    },
    {
      id: 'h3',
      type: 'antecedente',
      title: 'Cardiopatía Isquémica e Hipertensión',
      date: 'Línea paterna directa',
      institution: 'Punta Alta',
      details: 'Padre con infarto agudo de miocardio a los 62 años. Madre con HTA crónica.'
    }
  ],
  cirugiasPrevias: 'Apendicectomía Laparoscópica (2018 - Hospital Naval)',
  internacionesPrevias: 'Neumonía bilateral (Julio 2021 - Hospital Eva Perón)',
  antecedentesFamiliares: 'Padre: Infarto a los 62 años. Madre: Hipertensión arterial.',
  historialClinicoProtected: true,
  updatedAt: new Date().toISOString()
};

const DEFAULT_SYSTEM_CONFIG: SystemConfigPayload = {
  monthlyFee: 3000,
  currency: 'ARS',
  membershipTitle: 'Membresía Oficial Vortex ID',
  billingDescription: 'Mantenimiento del servicio 24hs, alojamiento seguro en la nube y respuesta inmediata ante accidentes en Punta Alta.',
  paymentAlias: 'vortex.id.auxilio',
  paymentCbu: '0000003100049281048201',
  paymentHolder: 'VORTEX ID · PUNTA ALTA',
  adminPhone: '2932420000',
  adminPin: '1234',
  isMembershipRequired: false,
  activationCodeHash: '0e790feb7507f71d95d3743b15b81aacee754df726f79e9c11c937bac92afb8b',
  activationCodePlain: 'VORTEXPA',
  customDomain: '',
  updatedAt: '2026-01-01T00:00:00.000Z'
};


async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const vault = new ServerCryptoVault(__dirname);
  app.set('trust proxy', 1);

  // Baseline HTTP security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    next();
  });

  // Never cache private/API responses by default
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  // Accept up to 15mb payload for base64 photo profiles
  app.use(express.json({ limit: '15mb' }));

  // Clean JSON error response when request body contains malformed JSON
  app.use((err: unknown, req: Request, res: Response, next: express.NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      if (req.path.startsWith('/api/')) {
        return res.status(400).json({ success: false, error: 'Formato JSON inválido en la solicitud.' });
      }
    }
    return next(err);
  });

  const DB_FILE = path.join(__dirname, '.records_db.json');
  const CONFIG_FILE = path.join(__dirname, '.system_config.json');

  const hashAdminPinServer = (pin: string): string =>
    crypto.createHash('sha256').update(pin.trim()).digest('hex');

  let db: DatabaseStructure = {
    primaryRecord: null,
    keychains: {}
  };

  let systemConfig: SystemConfigPayload = {
    ...DEFAULT_SYSTEM_CONFIG,
    adminPin: undefined,
    adminPinSecretHash: vault.hashPinScrypt(DEFAULT_SYSTEM_CONFIG.adminPin || '1234'),
    adminPinSha256: hashAdminPinServer(DEFAULT_SYSTEM_CONFIG.adminPin || '1234')
  };

  const persistDb = () => {
    vault.writeEncryptedJsonFile(DB_FILE, db);
  };

  const persistConfig = () => {
    const { adminPin: _omitPlainPin, ...safeToPersist } = systemConfig;
    vault.writeEncryptedJsonFile(CONFIG_FILE, safeToPersist);
  };

  // Load & auto-encrypt Records DB at rest (AES-256-GCM)
  try {
    const loadedDb = vault.readEncryptedJsonFile<DatabaseStructure>(DB_FILE, {
      primaryRecord: null,
      keychains: {}
    });
    if (loadedDb.data && typeof loadedDb.data === 'object') {
      db = {
        primaryRecord: loadedDb.data.primaryRecord || null,
        keychains: loadedDb.data.keychains && typeof loadedDb.data.keychains === 'object' ? loadedDb.data.keychains : {}
      };
    }
    if (loadedDb.migratedFromPlaintext) {
      persistDb();
    }
  } catch (err) {
    console.error('Error loading DB file:', err);
  }

  // Load & auto-encrypt System Config at rest (migrating plaintext adminPin to salted scrypt hash)
  try {
    const loadedCfg = vault.readEncryptedJsonFile<Partial<SystemConfigPayload>>(CONFIG_FILE, {});
    if (loadedCfg.existed && loadedCfg.data && typeof loadedCfg.data === 'object') {
      const merged = { ...DEFAULT_SYSTEM_CONFIG, ...loadedCfg.data };
      const legacyPlainPin = typeof loadedCfg.data.adminPin === 'string' && loadedCfg.data.adminPin.trim()
        ? loadedCfg.data.adminPin.trim()
        : !loadedCfg.data.adminPinSecretHash
          ? (DEFAULT_SYSTEM_CONFIG.adminPin || '1234')
          : '';

      const adminPinSecretHash = loadedCfg.data.adminPinSecretHash || vault.hashPinScrypt(legacyPlainPin || '1234');
      const adminPinSha256 =
        loadedCfg.data.adminPinSha256 ||
        (legacyPlainPin ? hashAdminPinServer(legacyPlainPin) : hashAdminPinServer('1234'));

      systemConfig = {
        ...merged,
        adminPin: undefined,
        adminPinSecretHash,
        adminPinSha256
      };

      if (loadedCfg.migratedFromPlaintext || Boolean(loadedCfg.data.adminPin) || !loadedCfg.data.adminPinSecretHash) {
        persistConfig();
      }
    } else {
      persistConfig();
    }
  } catch (err) {
    console.error('Error loading config file:', err);
  }

  const safeStringEquals = (a: string, b: string): boolean => {
    if (!a || !b) return false;
    const digestA = crypto.createHash('sha256').update(a).digest();
    const digestB = crypto.createHash('sha256').update(b).digest();
    return crypto.timingSafeEqual(digestA, digestB);
  };

  // In-memory sliding-window rate limiter for sensitive auth & public write endpoints
  const rateBuckets = new Map<string, number[]>();
  const createRateLimiter = (scope: string, maxRequests: number, windowMs: number) => {
    return (req: Request, res: Response, next: express.NextFunction) => {
      const ip = String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
      const key = `${scope}:${ip}`;
      const now = Date.now();
      const recent = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
      if (recent.length >= maxRequests) {
        return res.status(429).json({
          success: false,
          valid: false,
          error: 'Demasiados intentos en poco tiempo. Esperá unos minutos e intentá nuevamente.'
        });
      }
      recent.push(now);
      rateBuckets.set(key, recent);
      if (rateBuckets.size > 1000) {
        for (const [k, timestamps] of rateBuckets.entries()) {
          if (timestamps.every((ts) => now - ts >= windowMs)) rateBuckets.delete(k);
        }
      }
      return next();
    };
  };

  const verifyPinLimiter = createRateLimiter('verify_pin', 15, 10 * 60 * 1000);
  const recoverPinLimiter = createRateLimiter('recover_pin', 6, 15 * 60 * 1000);
  const feedbackLimiter = createRateLimiter('feedback', 12, 10 * 60 * 1000);
  const recordsWriteLimiter = createRateLimiter('records_write', 40, 10 * 60 * 1000);
  const keychainLookupLimiter = createRateLimiter('keychain_lookup', 45, 10 * 60 * 1000);

  const failedAdminAttempts = new Map<string, number[]>();
  const ADMIN_FAIL_WINDOW_MS = 15 * 60 * 1000;
  const MAX_ADMIN_FAILS = 20;

  const isIpBlockedForAdminAuth = (req: Request): boolean => {
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
    const now = Date.now();
    const recent = (failedAdminAttempts.get(ip) || []).filter((ts) => now - ts < ADMIN_FAIL_WINDOW_MS);
    failedAdminAttempts.set(ip, recent);
    return recent.length >= MAX_ADMIN_FAILS;
  };

  const recordFailedAdminAttempt = (req: Request) => {
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
    const now = Date.now();
    const recent = (failedAdminAttempts.get(ip) || []).filter((ts) => now - ts < ADMIN_FAIL_WINDOW_MS);
    recent.push(now);
    failedAdminAttempts.set(ip, recent);
  };

  const sanitizeImageOrUrl = (val: unknown, maxLen = 2_500_000): string | undefined => {
    if (typeof val !== 'string') return undefined;
    const trimmed = val.trim();
    if (!trimmed || trimmed.length > maxLen) return undefined;
    if (
      trimmed.startsWith('data:image/') ||
      trimmed.startsWith('https://') ||
      trimmed.startsWith('http://') ||
      trimmed.startsWith('/')
    ) {
      return trimmed;
    }
    return undefined;
  };

  const sanitizeClinicalEvents = (events: unknown): ClinicalEventPayload[] | undefined => {
    if (!Array.isArray(events)) return undefined;
    const allowedTypes = new Set(['internacion', 'cirugia', 'antecedente', 'otro']);
    return events
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .slice(0, 40)
      .map((item, idx) => ({
        id: String(item.id || `evt-${idx}`).slice(0, 64),
        type: (allowedTypes.has(String(item.type)) ? String(item.type) : 'otro') as ClinicalEventPayload['type'],
        title: String(item.title || '').trim().slice(0, 160),
        date: item.date ? String(item.date).trim().slice(0, 80) : undefined,
        institution: item.institution ? String(item.institution).trim().slice(0, 140) : undefined,
        details: item.details ? String(item.details).trim().slice(0, 600) : undefined
      }))
      .filter((e) => Boolean(e.title));
  };

  const sanitizeMedicalRecord = (raw: unknown): MedicalRecordPayload | null => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const src = raw as Record<string, unknown>;
    const str = (key: string, maxLen = 400): string | undefined => {
      if (typeof src[key] !== 'string') return undefined;
      return src[key].trim().slice(0, maxLen);
    };

    const cleanKeychain = str('keychainId', 32)?.toUpperCase().replace(/^#/, '').replace(/[^A-Z0-9_-]/g, '');

    const out: MedicalRecordPayload = {
      keychainId: cleanKeychain || undefined,
      nombre: str('nombre', 140),
      dni: str('dni', 32),
      domicilio: str('domicilio', 220),
      sangre: str('sangre', 16),
      sangreLaboratorio: str('sangreLaboratorio', 180),
      sangreCertificado: sanitizeImageOrUrl(src.sangreCertificado),
      sangreTieneDoc: typeof src.sangreTieneDoc === 'boolean' ? src.sangreTieneDoc : undefined,
      donanteOrganos: str('donanteOrganos', 16),
      donanteRegistro: str('donanteRegistro', 120),
      donanteCertificado: sanitizeImageOrUrl(src.donanteCertificado),
      donanteTieneDoc: typeof src.donanteTieneDoc === 'boolean' ? src.donanteTieneDoc : undefined,
      enf: str('enf', 1200),
      med: str('med', 1200),
      obraSocial: str('obraSocial', 180),
      doc: str('doc', 160),
      tel: str('tel', 40),
      cfam: str('cfam', 40),
      cami: str('cami', 40),
      cmed: str('cmed', 40),
      foto: sanitizeImageOrUrl(src.foto),
      fotoQr: sanitizeImageOrUrl(src.fotoQr, 8000),
      sexo: str('sexo', 24),
      embarazada: typeof src.embarazada === 'boolean' ? src.embarazada : undefined,
      embarazoFum: str('embarazoFum', 24),
      embarazoObstetra: str('embarazoObstetra', 300),
      historialClinico: sanitizeClinicalEvents(src.historialClinico),
      cirugiasPrevias: str('cirugiasPrevias', 800),
      internacionesPrevias: str('internacionesPrevias', 800),
      antecedentesFamiliares: str('antecedentesFamiliares', 800),
      historialClinicoProtected:
        typeof src.historialClinicoProtected === 'boolean' ? src.historialClinicoProtected : undefined,
      pinHash: str('pinHash', 128),
      updatedAt: new Date().toISOString()
    };

    return out;
  };

  const sanitizeConfig = (cfg: SystemConfigPayload) => {
    const {
      adminPin: _plainPin,
      adminPinSecretHash: _scryptHash,
      adminPinSha256,
      activationCodePlain: _plainCode,
      ...safe
    } = cfg;
    const effectiveSha = adminPinSha256 || hashAdminPinServer('1234');
    const defaultSha = hashAdminPinServer('1234');
    return {
      ...safe,
      adminPinHash: effectiveSha,
      hasCustomPin: effectiveSha !== defaultSha
    };
  };

  const hashActivationCodeServer = (code: string): string =>
    crypto.createHash('sha256').update(code.trim().toUpperCase()).digest('hex');

  const getProvidedBearerToken = (req: Request): string => {
    const authHeader = String(req.header('authorization') || '').trim();
    if (authHeader.toLowerCase().startsWith('bearer ')) {
      return authHeader.slice(7).trim();
    }
    return '';
  };

  const getProvidedPin = (req: Request): string => {
    const headerPin = req.header('x-admin-pin');
    if (typeof headerPin === 'string' && headerPin.trim()) return headerPin.trim();
    const bodyPin = (req.body as Record<string, unknown> | undefined)?.currentAdminPin;
    if (typeof bodyPin === 'string' && bodyPin.trim()) return bodyPin.trim();
    return '';
  };

  const verifyAdminPinCandidate = (candidatePin: string): boolean => {
    const clean = candidatePin.trim();
    if (!clean) return false;
    if (systemConfig.adminPinSecretHash && vault.verifyPinScrypt(clean, systemConfig.adminPinSecretHash)) {
      return true;
    }
    if (systemConfig.adminPinSha256) {
      return safeStringEquals(hashAdminPinServer(clean), systemConfig.adminPinSha256);
    }
    return false;
  };

  const isValidAdminPin = (req: Request): boolean => {
    const bearer = getProvidedBearerToken(req);
    if (bearer && vault.verifyAdminSessionToken(bearer)) {
      return true;
    }
    if (isIpBlockedForAdminAuth(req)) {
      return false;
    }
    const provided = getProvidedPin(req);
    if (!provided) return false;
    const valid = verifyAdminPinCandidate(provided);
    if (!valid) {
      recordFailedAdminAttempt(req);
    }
    return valid;
  };

  const requireAdmin = (req: Request, res: Response, errorMessage: string): boolean => {
    const bearer = getProvidedBearerToken(req);
    if (bearer && vault.verifyAdminSessionToken(bearer)) {
      return true;
    }
    if (isIpBlockedForAdminAuth(req)) {
      res.status(429).json({ error: 'Demasiados intentos de autorización fallidos. Esperá unos minutos.' });
      return false;
    }
    const provided = getProvidedPin(req);
    if (provided && verifyAdminPinCandidate(provided)) {
      return true;
    }
    if (provided || bearer) {
      recordFailedAdminAttempt(req);
    }
    res.status(401).json({ error: errorMessage });
    return false;
  };

  // --- API Endpoints ---

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  // Verify Administrator PIN and issue signed HMAC-SHA256 Bearer session token
  app.post('/api/system/verify-pin', verifyPinLimiter, (req: Request, res: Response) => {
    const { pin } = (req.body || {}) as { pin?: string };
    const provided = String(pin || '').trim();
    if (!provided) {
      return res.status(400).json({ valid: false, error: 'PIN requerido.' });
    }
    const valid = verifyAdminPinCandidate(provided);
    if (!valid) {
      recordFailedAdminAttempt(req);
      return res.status(401).json({ valid: false, error: 'PIN incorrecto.' });
    }
    const adminToken = vault.issueAdminSessionToken();
    return res.json({
      valid: true,
      adminToken,
      expiresInSec: 8 * 60 * 60,
      activationCodePlain: systemConfig.activationCodePlain || ''
    });
  });

  // Get System Configuration (monthly membership fee, alias, etc. — never exposes adminPin or plaintext activation code)
  app.get('/api/system/config', (_req: Request, res: Response) => {
    res.json({ success: true, config: sanitizeConfig(systemConfig) });
  });

  // Get admin-only system secrets (plaintext activation code hint for authenticated operator)
  app.get('/api/system/admin-config', (req: Request, res: Response) => {
    if (!requireAdmin(req, res, 'Autorización de administrador requerida.')) return;
    return res.json({
      success: true,
      config: sanitizeConfig(systemConfig),
      activationCodePlain: systemConfig.activationCodePlain || ''
    });
  });

  // Update System Configuration (Control General del Sistema - requires Bearer session or current admin PIN)
  app.post('/api/system/config', (req: Request, res: Response) => {
    const incoming = req.body as Partial<SystemConfigPayload> & {
      currentAdminPin?: string;
      newAdminPin?: string;
      activationCodePlain?: string;
    };
    if (!incoming || typeof incoming !== 'object') {
      return res.status(400).json({ error: 'Configuración inválida' });
    }

    if (!requireAdmin(req, res, 'Autorización requerida: sesión o PIN de administrador inválido o faltante.')) {
      return;
    }

    const {
      currentAdminPin: _cur,
      newAdminPin,
      adminPin: incomingAdminPin,
      adminPinSecretHash: _ignoreScrypt,
      adminPinSha256: _ignoreSha,
      activationCodePlain: incomingPlainCode,
      ...safeIncoming
    } = incoming;
    const candidatePin = String(newAdminPin || incomingAdminPin || '').trim();
    const hasPinUpdate = candidatePin.length >= 4;
    const nextPinSlice = hasPinUpdate ? candidatePin.slice(0, 8) : '';

    const cleanPlainCode =
      typeof incomingPlainCode === 'string' && incomingPlainCode.trim()
        ? incomingPlainCode.trim().toUpperCase().slice(0, 24)
        : undefined;
    const computedActivationHash = cleanPlainCode
      ? hashActivationCodeServer(cleanPlainCode)
      : safeIncoming.activationCodeHash || systemConfig.activationCodeHash;

    systemConfig = {
      ...systemConfig,
      ...safeIncoming,
      adminPin: undefined,
      ...(hasPinUpdate
        ? {
            adminPinSecretHash: vault.hashPinScrypt(nextPinSlice),
            adminPinSha256: hashAdminPinServer(nextPinSlice)
          }
        : {}),
      ...(cleanPlainCode ? { activationCodePlain: cleanPlainCode } : {}),
      activationCodeHash: computedActivationHash,
      monthlyFee:
        incoming.monthlyFee !== undefined && !Number.isNaN(Number(incoming.monthlyFee))
          ? Math.max(0, Number(incoming.monthlyFee))
          : systemConfig.monthlyFee,
      updatedAt: new Date().toISOString()
    };

    persistConfig();
    console.log(
      `[Vortex ID Admin] System config updated: Cuota mensual $${systemConfig.monthlyFee} ARS (Alias: ${systemConfig.paymentAlias})`
    );
    res.json({
      success: true,
      config: sanitizeConfig(systemConfig),
      activationCodePlain: systemConfig.activationCodePlain || ''
    });
  });

  // Recover / Reset Administrator PIN after verifying owner email or registered admin phone
  app.post('/api/system/recover-pin', recoverPinLimiter, (req: Request, res: Response) => {
    const { identity, newPin } = req.body as { identity?: string; newPin?: string };
    const cleanIdentity = String(identity || '').trim().toLowerCase();

    if (!cleanIdentity) {
      return res.status(400).json({ error: 'Ingresá tu correo de administrador o número de WhatsApp registrado.' });
    }

    const ownerEmails = ['omlupa@gmail.com'];
    const identityDigits = cleanIdentity.replace(/\D/g, '');
    const configuredPhoneDigits = String(systemConfig.adminPhone || '').replace(/\D/g, '');

    const matchesEmail = ownerEmails.includes(cleanIdentity);
    const matchesPhone =
      identityDigits.length >= 6 &&
      configuredPhoneDigits.length >= 6 &&
      (configuredPhoneDigits === identityDigits ||
        configuredPhoneDigits.endsWith(identityDigits) ||
        identityDigits.endsWith(configuredPhoneDigits));

    if (!matchesEmail && !matchesPhone) {
      return res.status(403).json({
        error: 'El correo o WhatsApp ingresado no coincide con los datos del administrador registrados.'
      });
    }

    const cleanedNewPin = String(newPin || '').trim();
    if (cleanedNewPin && cleanedNewPin.length < 4) {
      return res.status(400).json({ error: 'La nueva clave PIN debe tener al menos 4 caracteres.' });
    }

    const nextPin = cleanedNewPin ? cleanedNewPin.slice(0, 8) : '1234';
    systemConfig = {
      ...systemConfig,
      adminPin: undefined,
      adminPinSecretHash: vault.hashPinScrypt(nextPin),
      adminPinSha256: hashAdminPinServer(nextPin),
      updatedAt: new Date().toISOString()
    };

    persistConfig();
    const adminToken = vault.issueAdminSessionToken();
    console.log(`[Vortex ID Admin] Administrator PIN recovered/reset via ${matchesEmail ? 'email' : 'phone'}.`);
    res.json({ success: true, adminPin: nextPin, adminToken, config: sanitizeConfig(systemConfig) });
  });

  // Public emergency offline bundle (zero personal PII — only emergency services, pharmacies count & public config)
  app.get('/api/emergency/offline-bundle', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({
      success: true,
      timestamp: new Date().toISOString(),
      offlineReady: true,
      city: 'Punta Alta, Coronel Rosales',
      emergencyServices: [
        { id: '911', title: '911 · Policía Comunal', subtitle: 'Emergencias de Seguridad Punta Alta', directDial: '911' },
        { id: '107', title: '107 · SAME y Ambulancia', subtitle: 'Hospital Municipal Eva Perón (Guardia)', directDial: '107' },
        { id: '100', title: '100 · Bomberos Voluntarios', subtitle: 'Cuartel Central Mitre 537', directDial: '100' },
        { id: '103', title: '103 · Defensa Civil', subtitle: 'Temporal / Inundación · Municipio Coronel Rosales', directDial: '103' },
        { id: 'hnpb', title: 'Hospital Naval Puerto Belgrano', subtitle: 'Guardia Médica 24hs', directDial: '02932489600' },
        { id: 'hosp_muni', title: 'Hospital Municipal Eva Perón', subtitle: 'Guardia Adultos y Pediátrica · Uriburu 650', directDial: '02932421222' }
      ],
      pharmaciesCount: 20,
      systemConfig: sanitizeConfig(systemConfig)
    });
  });

  const DUTY_FILE = path.join(__dirname, '.duty_schedule.json');
  let customDutySchedule: Record<string, string[]> = {};

  const persistDutySchedule = () => {
    vault.writeEncryptedJsonFile(DUTY_FILE, customDutySchedule);
  };

  try {
    const loadedDuty = vault.readEncryptedJsonFile<Record<string, string[]>>(DUTY_FILE, {});
    if (loadedDuty.data && typeof loadedDuty.data === 'object' && !Array.isArray(loadedDuty.data)) {
      customDutySchedule = loadedDuty.data;
    }
    if (loadedDuty.migratedFromPlaintext) {
      persistDutySchedule();
    }
  } catch (err) {
    console.error('Error loading duty schedule file:', err);
  }

  // Get synced duty schedule for all months
  app.get('/api/pharmacies/duty-schedule', (_req: Request, res: Response) => {
    res.json({
      success: true,
      schedule: customDutySchedule,
      updatedAt: new Date().toISOString()
    });
  });

  // Save / Update duty schedule (single date or full month - protected by admin session)
  app.post('/api/pharmacies/duty-schedule', (req: Request, res: Response) => {
    if (!requireAdmin(req, res, 'PIN o sesión de administrador requerido para modificar guardias.')) {
      return;
    }

    const body = req.body as { schedule?: Record<string, string[]>; dateKey?: string; pharmacyIds?: string[] };
    if (!body || typeof body !== 'object') {
      return res.status(400).json({ error: 'Datos de turno inválidos.' });
    }

    const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
    const sanitizePharmacyIds = (ids: unknown): string[] | null => {
      if (!Array.isArray(ids)) return null;
      return ids
        .filter((id): id is string => typeof id === 'string')
        .map((id) => id.trim().slice(0, 32))
        .filter((id) => /^[a-zA-Z0-9_-]+$/.test(id))
        .slice(0, 10);
    };

    if (body.schedule && typeof body.schedule === 'object' && !Array.isArray(body.schedule)) {
      const sanitizedEntries: Record<string, string[]> = {};
      for (const [dateKey, ids] of Object.entries(body.schedule)) {
        if (!DATE_KEY_RE.test(dateKey)) continue;
        const cleanIds = sanitizePharmacyIds(ids);
        if (cleanIds) sanitizedEntries[dateKey] = cleanIds;
      }
      if (Object.keys(sanitizedEntries).length === 0) {
        return res.status(400).json({ error: 'Ninguna fecha válida encontrada (formato esperado YYYY-MM-DD).' });
      }
      customDutySchedule = {
        ...customDutySchedule,
        ...sanitizedEntries
      };
      persistDutySchedule();
      console.log(`[Vortex ID Duty] Updated ${Object.keys(sanitizedEntries).length} duty dates in schedule.`);
      return res.json({ success: true, schedule: customDutySchedule });
    }

    if (typeof body.dateKey === 'string' && DATE_KEY_RE.test(body.dateKey.trim()) && Array.isArray(body.pharmacyIds)) {
      const cleanDateKey = body.dateKey.trim();
      const cleanIds = sanitizePharmacyIds(body.pharmacyIds);
      if (!cleanIds) {
        return res.status(400).json({ error: 'Lista de farmacias inválida.' });
      }
      customDutySchedule[cleanDateKey] = cleanIds;
      persistDutySchedule();
      console.log(`[Vortex ID Duty] Set duty for ${cleanDateKey}: ${cleanIds.join(', ')}`);
      return res.json({ success: true, schedule: customDutySchedule });
    }

    return res.status(400).json({ error: 'Formato esperado: { schedule: { "YYYY-MM-DD": ["f1", "f2"] } }' });
  });

  // Delete a duty override for a single date (protected by admin PIN)
  app.delete('/api/pharmacies/duty-schedule/:dateKey', (req: Request, res: Response) => {
    if (!isValidAdminPin(req)) {
      return res.status(401).json({ error: 'PIN de administrador requerido para restablecer guardias.' });
    }
    const cleanDateKey = String(req.params.dateKey || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDateKey)) {
      return res.status(400).json({ error: 'Fecha inválida (esperado YYYY-MM-DD).' });
    }
    if (customDutySchedule[cleanDateKey]) {
      delete customDutySchedule[cleanDateKey];
      persistDutySchedule();
      console.log(`[Vortex ID Duty] Cleared duty override for ${cleanDateKey}`);
    }
    return res.json({ success: true, schedule: customDutySchedule });
  });

  // --- Colegio Farmacéutico Yahoo IMAP & Webhook Draft Watcher ---
  interface ColegioDraftPayload {
    id: string;
    source: 'yahoo_imap' | 'webhook';
    sender: string;
    subject: string;
    receivedAt: string;
    rawText: string;
    detectedMonth: number;
    detectedYear: number;
    parsedSchedule: Record<string, string[]>;
    matchedCount: number;
    unrecognizedCount: number;
    hasPdfAttachment?: boolean;
    attachmentNote?: string;
    status: 'pending' | 'applied' | 'dismissed';
    createdAt: string;
  }

  interface ColegioInboxState {
    lastCheckedAt?: string;
    lastError?: string;
    processedIds: string[];
    draft: ColegioDraftPayload | null;
  }

  const INBOX_STATE_FILE = path.join(__dirname, '.colegio_inbox_state.json');
  let colegioInboxState: ColegioInboxState = {
    processedIds: [],
    draft: null
  };

  const persistInboxState = () => {
    vault.writeEncryptedJsonFile(INBOX_STATE_FILE, colegioInboxState);
  };

  try {
    const loadedInbox = vault.readEncryptedJsonFile<Partial<ColegioInboxState>>(INBOX_STATE_FILE, {});
    if (loadedInbox.existed && loadedInbox.data && typeof loadedInbox.data === 'object') {
      colegioInboxState = {
        lastCheckedAt: typeof loadedInbox.data.lastCheckedAt === 'string' ? loadedInbox.data.lastCheckedAt : undefined,
        lastError: typeof loadedInbox.data.lastError === 'string' ? loadedInbox.data.lastError : undefined,
        processedIds: Array.isArray(loadedInbox.data.processedIds) ? loadedInbox.data.processedIds.slice(-80) : [],
        draft: loadedInbox.data.draft || null
      };
      if (loadedInbox.migratedFromPlaintext) {
        persistInboxState();
      }
    }
  } catch (err) {
    console.error('Error loading Colegio inbox state:', err);
  }

  const maskEmailAddress = (email: string): string => {
    const clean = (email || '').trim();
    const atIdx = clean.indexOf('@');
    if (atIdx <= 1) return clean ? '***' : '';
    const local = clean.slice(0, atIdx);
    const domain = clean.slice(atIdx);
    return `${local.slice(0, 2)}***${domain}`;
  };

  const buildColegioDraft = (params: {
    id: string;
    source: 'yahoo_imap' | 'webhook';
    sender: string;
    subject: string;
    receivedAt: string;
    rawText: string;
    rawHtml?: string;
    hasPdfAttachment?: boolean;
    attachmentNote?: string;
  }): ColegioDraftPayload => {
    const htmlConverted = params.rawHtml ? stripHtmlToStructuredText(params.rawHtml) : '';
    const textCandidate = (params.rawText || '').trim();
    const combinedRaw =
      textCandidate.length >= 40
        ? textCandidate
        : htmlConverted || textCandidate || params.subject || '';
    const safeRawText = combinedRaw.slice(0, 100_000);

    const refDate = new Date(params.receivedAt);
    const validRefDate = Number.isNaN(refDate.getTime()) ? new Date() : refDate;
    const { month, year } = detectMonthYearFromEmailText(params.subject, safeRawText, validRefDate);
    const parsed = parseColegioDutyRoster(safeRawText, year, month);

    return {
      id: params.id.slice(0, 140),
      source: params.source,
      sender: params.sender.slice(0, 180),
      subject: params.subject.slice(0, 240),
      receivedAt: params.receivedAt,
      rawText: safeRawText,
      detectedMonth: month,
      detectedYear: year,
      parsedSchedule: parsed.schedule,
      matchedCount: parsed.matchedCount,
      unrecognizedCount: parsed.unrecognizedLines.length,
      hasPdfAttachment: Boolean(params.hasPdfAttachment),
      attachmentNote: params.attachmentNote,
      status: 'pending',
      createdAt: new Date().toISOString()
    };
  };

  let isCheckingYahooInbox = false;
  const yahooInboxLimiter = createRateLimiter('yahoo_inbox', 10, 5 * 60 * 1000);
  const webhookInboxLimiter = createRateLimiter('colegio_webhook', 20, 10 * 60 * 1000);

  const checkYahooInboxForColegio = async (
    forceReparse = false
  ): Promise<{ checked: boolean; foundNew: boolean; error?: string }> => {
    const user = (process.env.YAHOO_IMAP_USER || '').trim();
    const pass = (process.env.YAHOO_IMAP_APP_PASSWORD || '').trim();
    const customFilter = (process.env.COLEGIO_EMAIL_FILTER || '').trim();

    if (!user || !pass) {
      return { checked: false, foundNew: false };
    }
    if (isCheckingYahooInbox) {
      return { checked: false, foundNew: false };
    }

    isCheckingYahooInbox = true;
    const client = new ImapFlow({
      host: 'imap.mail.yahoo.com',
      port: 993,
      secure: true,
      auth: { user, pass },
      logger: false,
      connectionTimeout: 12000,
      greetingTimeout: 10000,
      socketTimeout: 15000
    });

    try {
      await client.connect();
      const lock = await client.getMailboxLock('INBOX', { readOnly: true });
      let foundNew = false;

      try {
        const sinceDate = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000);
        const uids = await client.search({ since: sinceDate }, { uid: true });
        const recentUids = Array.isArray(uids) ? uids.slice(-30).reverse() : [];

        for (const uid of recentUids) {
          const msg = await client.fetchOne(uid, { source: true, uid: true, envelope: true }, { uid: true });
          if (!msg || !msg.source) continue;

          const parsedMail = await simpleParser(msg.source);
          const sender =
            parsedMail.from?.text ||
            (msg.envelope?.from?.[0]?.address ? String(msg.envelope.from[0].address) : 'Remitente desconocido');
          const subject = String(parsedMail.subject || msg.envelope?.subject || 'Sin asunto').trim();
          const messageId = String(parsedMail.messageId || `yahoo-uid-${uid}`).trim();

          const textAttachments = (parsedMail.attachments || [])
            .filter((att) => {
              const mime = (att.contentType || '').toLowerCase();
              const fname = (att.filename || '').toLowerCase();
              return mime.startsWith('text/') || fname.endsWith('.txt') || fname.endsWith('.csv');
            })
            .map((att) => att.content?.toString('utf-8') || '')
            .filter(Boolean)
            .join('\n');

          const hasPdf = (parsedMail.attachments || []).some((att) => {
            const mime = (att.contentType || '').toLowerCase();
            const fname = (att.filename || '').toLowerCase();
            return mime.includes('pdf') || fname.endsWith('.pdf') || mime.startsWith('image/');
          });

          const plainBody = [
            parsedMail.text || '',
            parsedMail.html ? stripHtmlToStructuredText(String(parsedMail.html)) : '',
            textAttachments
          ]
            .filter(Boolean)
            .join('\n');

          if (!isColegioPharmacyEmail(sender, subject, plainBody, customFilter)) {
            continue;
          }

          if (!forceReparse && colegioInboxState.processedIds.includes(messageId)) {
            // Newest matching message was already processed/applied/dismissed
            break;
          }

          const receivedAt = parsedMail.date ? parsedMail.date.toISOString() : new Date().toISOString();
          const draft = buildColegioDraft({
            id: messageId,
            source: 'yahoo_imap',
            sender,
            subject,
            receivedAt,
            rawText: [parsedMail.text || '', textAttachments].filter(Boolean).join('\n'),
            rawHtml: typeof parsedMail.html === 'string' ? parsedMail.html : undefined,
            hasPdfAttachment: hasPdf,
            attachmentNote:
              hasPdf
                ? 'Este correo incluye un adjunto PDF o imagen. Si no detecta todos los días automáticamente, abrí el adjunto en tu Yahoo y pegá su texto aquí.'
                : undefined
          });

          colegioInboxState.draft = draft;
          if (!colegioInboxState.processedIds.includes(messageId)) {
            colegioInboxState.processedIds = [...colegioInboxState.processedIds.slice(-79), messageId];
          }
          foundNew = true;
          break;
        }
      } finally {
        lock.release();
      }

      colegioInboxState.lastCheckedAt = new Date().toISOString();
      colegioInboxState.lastError = undefined;
      persistInboxState();
      return { checked: true, foundNew };
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : String(err || 'Error de conexión IMAP');
      const friendlyError =
        /auth|login|invalid credentials|a00|bad/i.test(rawMsg)
          ? 'Yahoo rechazó el acceso IMAP. Verificá usar una "Contraseña de aplicación" generada en Seguridad de tu cuenta Yahoo (no tu clave habitual).'
          : `No se pudo conectar a Yahoo Mail (${rawMsg.slice(0, 120)}).`;
      colegioInboxState.lastCheckedAt = new Date().toISOString();
      colegioInboxState.lastError = friendlyError;
      persistInboxState();
      return { checked: false, foundNew: false, error: friendlyError };
    } finally {
      isCheckingYahooInbox = false;
      await client.logout().catch(() => {});
    }
  };

  if (process.env.YAHOO_IMAP_USER && process.env.YAHOO_IMAP_APP_PASSWORD) {
    setTimeout(() => {
      checkYahooInboxForColegio(false).catch(() => {});
    }, 12000);
    setInterval(() => {
      checkYahooInboxForColegio(false).catch(() => {});
    }, 15 * 60 * 1000);
  }

  // Get Yahoo Inbox watcher status + pending Colegio draft (Admin PIN required)
  app.get('/api/pharmacies/colegio-inbox', yahooInboxLimiter, (req: Request, res: Response) => {
    if (!isValidAdminPin(req)) {
      return res.status(401).json({ error: 'PIN de administrador requerido.' });
    }
    const user = (process.env.YAHOO_IMAP_USER || '').trim();
    const pass = (process.env.YAHOO_IMAP_APP_PASSWORD || '').trim();
    res.json({
      success: true,
      configured: Boolean(user && pass),
      maskedEmail: user ? maskEmailAddress(user) : '',
      webhookConfigured: Boolean((process.env.COLEGIO_WEBHOOK_SECRET || '').trim()),
      checking: isCheckingYahooInbox,
      lastCheckedAt: colegioInboxState.lastCheckedAt || null,
      lastError: colegioInboxState.lastError || null,
      draft: colegioInboxState.draft
    });
  });

  // Trigger an on-demand Yahoo Mail check for new Colegio Farmacéutico emails (Admin PIN required)
  app.post('/api/pharmacies/colegio-inbox/check', yahooInboxLimiter, async (req: Request, res: Response) => {
    if (!isValidAdminPin(req)) {
      return res.status(401).json({ error: 'PIN de administrador requerido.' });
    }
    const user = (process.env.YAHOO_IMAP_USER || '').trim();
    const pass = (process.env.YAHOO_IMAP_APP_PASSWORD || '').trim();
    if (!user || !pass) {
      return res.status(400).json({
        success: false,
        configured: false,
        error: 'Faltan las variables YAHOO_IMAP_USER y YAHOO_IMAP_APP_PASSWORD en Settings -> Secrets.'
      });
    }
    const forceReparse = Boolean((req.body as { forceReparse?: boolean } | undefined)?.forceReparse);
    const result = await checkYahooInboxForColegio(forceReparse);
    return res.json({
      success: !result.error,
      configured: true,
      maskedEmail: maskEmailAddress(user),
      foundNew: result.foundNew,
      lastCheckedAt: colegioInboxState.lastCheckedAt || null,
      lastError: colegioInboxState.lastError || null,
      draft: colegioInboxState.draft
    });
  });

  // Mark pending Colegio email draft as applied or dismissed (Admin PIN required)
  app.post('/api/pharmacies/colegio-inbox/resolve', (req: Request, res: Response) => {
    if (!isValidAdminPin(req)) {
      return res.status(401).json({ error: 'PIN de administrador requerido.' });
    }
    const { status } = (req.body || {}) as { status?: string };
    if (status !== 'applied' && status !== 'dismissed') {
      return res.status(400).json({ error: 'Estado inválido (se espera "applied" o "dismissed").' });
    }
    if (colegioInboxState.draft) {
      colegioInboxState.draft = {
        ...colegioInboxState.draft,
        status
      };
      if (!colegioInboxState.processedIds.includes(colegioInboxState.draft.id)) {
        colegioInboxState.processedIds = [...colegioInboxState.processedIds.slice(-79), colegioInboxState.draft.id];
      }
      persistInboxState();
    }
    return res.json({ success: true, draft: colegioInboxState.draft });
  });

  // Optional webhook endpoint for Make/Zapier/Yahoo forwarders (secured via COLEGIO_WEBHOOK_SECRET or Admin PIN)
  app.post('/api/pharmacies/colegio-webhook', webhookInboxLimiter, (req: Request, res: Response) => {
    const configuredSecret = (process.env.COLEGIO_WEBHOOK_SECRET || '').trim();
    const headerSecret = String(req.header('x-webhook-secret') || '').trim();
    const authHeader = String(req.header('authorization') || '').trim();
    const bearerSecret = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
    const providedSecret = headerSecret || bearerSecret;

    const authorizedBySecret = Boolean(configuredSecret && providedSecret && safeStringEquals(providedSecret, configuredSecret));
    if (!authorizedBySecret && !isValidAdminPin(req)) {
      return res.status(401).json({ error: 'Token webhook o PIN de administrador inválido.' });
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const sender = String(body.sender || body.from || 'Colegio Farmacéutico').trim();
    const subject = String(body.subject || 'Circular Farmacias de Turno').trim();
    const rawText = typeof body.text === 'string' ? body.text : '';
    const rawHtml = typeof body.html === 'string' ? body.html : undefined;
    const receivedAt =
      typeof body.receivedAt === 'string' && !Number.isNaN(Date.parse(body.receivedAt))
        ? new Date(body.receivedAt).toISOString()
        : new Date().toISOString();

    if (!rawText.trim() && !rawHtml?.trim()) {
      return res.status(400).json({ error: 'Falta el contenido del correo (text o html).' });
    }

    const id = String(body.id || `webhook-${Date.now()}`).trim();
    const draft = buildColegioDraft({
      id,
      source: 'webhook',
      sender,
      subject,
      receivedAt,
      rawText,
      rawHtml
    });

    colegioInboxState.draft = draft;
    colegioInboxState.lastCheckedAt = new Date().toISOString();
    colegioInboxState.lastError = undefined;
    persistInboxState();

    return res.json({
      success: true,
      draft: {
        id: draft.id,
        detectedMonth: draft.detectedMonth,
        detectedYear: draft.detectedYear,
        matchedCount: draft.matchedCount,
        status: draft.status
      }
    });
  });

  // Helper to verify device record sync token against target record
  const hasRecordOwnershipAuth = (
    req: Request,
    targetRecord: MedicalRecordPayload | null | undefined
  ): boolean => {
    if (isValidAdminPin(req)) return true;
    const rawToken = String(req.header('x-record-token') || '').trim();
    if (!rawToken) return false;
    const tokenPayload = vault.verifyRecordSyncToken(rawToken);
    if (!tokenPayload) return false;
    if (!targetRecord) return true;

    const targetKey = (targetRecord.keychainId || '').trim().toUpperCase().replace(/^#/, '');
    if (tokenPayload.keychainId && targetKey && tokenPayload.keychainId === targetKey) {
      return true;
    }
    const targetDniHash = vault.hashDniForToken(targetRecord.dni);
    if (tokenPayload.dniHash && targetDniHash && tokenPayload.dniHash === targetDniHash) {
      return true;
    }
    if (!targetKey && !targetDniHash && !tokenPayload.keychainId && !tokenPayload.dniHash) {
      return true;
    }
    return false;
  };

  // Get primary medical record (requires Admin session or matching device sync token)
  app.get('/api/records/primary', (req: Request, res: Response) => {
    if (!hasRecordOwnershipAuth(req, db.primaryRecord)) {
      return res.status(401).json({ success: false, error: 'Token de sincronización requerido.' });
    }
    if (!db.primaryRecord) {
      return res.json({ success: true, record: null });
    }
    const { pinHash: _omitPinHash, ...safeRecord } = db.primaryRecord;
    return res.json({ success: true, record: safeRecord });
  });

  // Get keychain count publicly; only return PII records when authenticated with admin session
  app.get('/api/records/all', (req: Request, res: Response) => {
    const count = Object.keys(db.keychains).length;
    if (req.query.includeRecords === 'true') {
      if (!requireAdmin(req, res, 'Autorización de administrador requerida para listar fichas.')) {
        return;
      }
      return res.json({
        success: true,
        count,
        primaryRecord: db.primaryRecord,
        keychains: db.keychains
      });
    }
    res.json({
      success: true,
      count
    });
  });

  // --- Subscribers Roster & Billing Database Store (initialized early for auto-enrollment) ---
  interface SubscriberPayload {
    id: string;
    fullName: string;
    dni?: string;
    phone: string;
    altPhone?: string;
    address?: string;
    neighborhood?: string;
    keychainId?: string;
    paymentStatus: 'al_dia' | 'adeuda' | 'prueba' | 'baja';
    planType?: 'individual' | 'familiar' | 'comercio';
    monthlyFee: number;
    lastPaymentAmount?: number;
    lastPaymentDate?: string;
    nextDueDate?: string;
    paymentMethod?: 'mercadopago' | 'transferencia' | 'efectivo' | 'bonificado';
    payerAliasOrName?: string;
    activationCodeDelivered?: boolean;
    notes?: string;
    createdAt: string;
    updatedAt: string;
  }

  const SUBSCRIBERS_FILE = path.join(__dirname, '.subscribers_db.json');
  let subscribersList: SubscriberPayload[] = [];
  const persistSubscribers = () => {
    vault.writeEncryptedJsonFile(SUBSCRIBERS_FILE, subscribersList);
  };
  try {
    const loadedSubs = vault.readEncryptedJsonFile<SubscriberPayload[]>(SUBSCRIBERS_FILE, []);
    if (Array.isArray(loadedSubs.data)) {
      subscribersList = loadedSubs.data;
    }
    if (loadedSubs.migratedFromPlaintext) {
      persistSubscribers();
    }
  } catch (err) {
    console.error('Error loading subscribers file:', err);
    subscribersList = [];
  }

  const autoUpsertSubscriberFromMedicalRecord = (record: MedicalRecordPayload) => {
    const cleanName = String(record.nombre || '').trim();
    if (!cleanName) return;

    const cleanKey = String(record.keychainId || '').trim().toUpperCase().replace(/^#/, '');
    const cleanDni = String(record.dni || '').trim();
    const cleanDniDigits = cleanDni.replace(/\D/g, '');
    const cleanPhone = String(record.tel || record.cfam || '').trim();
    const cleanAlt = record.cfam && record.cfam !== record.tel ? String(record.cfam).trim() : '';
    const cleanAddress = String(record.domicilio || '').trim();

    if (!cleanPhone && !cleanKey && !cleanDniDigits) return;

    const now = new Date().toISOString();
    const todayDate = now.slice(0, 10);
    const nextMonthDateObj = new Date();
    nextMonthDateObj.setMonth(nextMonthDateObj.getMonth() + 1);
    const nextMonthDate = nextMonthDateObj.toISOString().slice(0, 10);

    const matchIdx = subscribersList.findIndex((s) => {
      if (cleanKey && (s.keychainId || '').toUpperCase() === cleanKey) return true;
      const sDniDigits = (s.dni || '').replace(/\D/g, '');
      if (cleanDniDigits && sDniDigits && sDniDigits === cleanDniDigits) return true;
      return (
        s.fullName.trim().toLowerCase() === cleanName.toLowerCase() &&
        Boolean(cleanPhone) &&
        s.phone.replace(/\D/g, '') === cleanPhone.replace(/\D/g, '')
      );
    });

    if (matchIdx >= 0) {
      const prev = subscribersList[matchIdx];
      subscribersList[matchIdx] = {
        ...prev,
        fullName: cleanName.slice(0, 140),
        dni: cleanDni ? cleanDni.slice(0, 24) : prev.dni,
        phone: (cleanPhone || prev.phone).slice(0, 40),
        altPhone: cleanAlt ? cleanAlt.slice(0, 40) : prev.altPhone,
        address: cleanAddress ? cleanAddress.slice(0, 200) : prev.address,
        keychainId: cleanKey ? cleanKey.slice(0, 32) : prev.keychainId,
        updatedAt: now
      };
    } else {
      const generatedId = cleanKey
        ? `sub_kc_${cleanKey.replace(/[^a-zA-Z0-9_-]/g, '')}`
        : cleanDniDigits
          ? `sub_dni_${cleanDniDigits}`
          : `sub_app_${Date.now()}`;

      subscribersList.unshift({
        id: generatedId.slice(0, 128),
        fullName: cleanName.slice(0, 140),
        dni: cleanDni.slice(0, 24),
        phone: (cleanPhone || 'Sin teléfono cargado').slice(0, 40),
        altPhone: cleanAlt.slice(0, 40),
        address: cleanAddress.slice(0, 200),
        neighborhood: '',
        keychainId: cleanKey.slice(0, 32),
        paymentStatus: systemConfig.isMembershipRequired ? 'adeuda' : 'prueba',
        planType: 'individual',
        monthlyFee: Number(systemConfig.monthlyFee) || 3000,
        lastPaymentAmount: 0,
        lastPaymentDate: '',
        nextDueDate: systemConfig.isMembershipRequired ? todayDate : nextMonthDate,
        paymentMethod: 'mercadopago',
        payerAliasOrName: '',
        activationCodeDelivered: false,
        notes: 'Cargado automáticamente al registrarse en la aplicación.',
        createdAt: now,
        updatedAt: now
      });
    }
    persistSubscribers();
  };

  // Save / Sync primary medical record (rate-limited, protected against cross-person hijack, issues signed device token)
  app.post('/api/records/primary', recordsWriteLimiter, (req: Request, res: Response) => {
    const record = sanitizeMedicalRecord(req.body);
    if (!record) {
      return res.status(400).json({ error: 'Formato de ficha inválido' });
    }

    // Prevent unauthenticated overwrite of an existing keychain owned by a different person
    if (record.keychainId && db.keychains[record.keychainId]) {
      const existingKc = db.keychains[record.keychainId];
      const existingDniDigits = String(existingKc.dni || '').replace(/\D/g, '');
      const incomingDniDigits = String(record.dni || '').replace(/\D/g, '');
      const sameDni = Boolean(existingDniDigits && incomingDniDigits && existingDniDigits === incomingDniDigits);
      if (existingDniDigits && !sameDni && !hasRecordOwnershipAuth(req, existingKc)) {
        return res.status(403).json({ error: 'Este llavero ya pertenece a otro titular verificado.' });
      }
    }

    // Preserve previous photo only if no new photo was provided AND identity/keychain matches
    if (!record.foto && db.primaryRecord?.foto) {
      const sameDni = !record.dni || !db.primaryRecord.dni || record.dni === db.primaryRecord.dni;
      const sameKey = !record.keychainId || !db.primaryRecord.keychainId || record.keychainId === db.primaryRecord.keychainId;
      if (sameDni && sameKey) {
        record.foto = db.primaryRecord.foto;
      }
    }

    db.primaryRecord = record;

    if (record.keychainId) {
      db.keychains[record.keychainId] = record;
    }

    persistDb();
    autoUpsertSubscriberFromMedicalRecord(record);
    const recordToken = vault.issueRecordSyncToken({
      keychainId: record.keychainId,
      dni: record.dni
    });
    console.log(`[Vortex ID Sync] Primary record updated: ${record.nombre || 'Sin nombre'} (Photo: ${record.foto ? 'YES' : 'NO'}, Keychain: ${record.keychainId || 'NONE'})`);
    res.json({ success: true, record, recordToken });
  });

  // Query medical record by correlative keychain ID (#0042) — QR responder endpoint (rate-limited, no PIN hash leaked)
  app.get('/api/records/keychain/:id', keychainLookupLimiter, (req: Request, res: Response) => {
    const rawId = req.params.id;
    const cleanId = String(rawId).trim().toUpperCase().replace(/^#/, '');
    if (!/^[A-Z0-9_-]{1,32}$/.test(cleanId)) {
      return res.status(400).json({ found: false, message: 'ID de llavero inválido.' });
    }

    const record = db.keychains[cleanId] || (
      db.primaryRecord?.keychainId?.toUpperCase() === cleanId ? db.primaryRecord : null
    );

    if (record) {
      const { pinHash: _omitPinHash, ...publicRescueRecord } = record;
      res.json({ found: true, record: publicRescueRecord });
    } else {
      res.status(404).json({ found: false, message: `Llavero #${cleanId} aún no fue vinculado.` });
    }
  });

  // Delete / Reset primary record (requires Admin session or matching device sync token)
  app.delete('/api/records/primary', (req: Request, res: Response) => {
    if (!hasRecordOwnershipAuth(req, db.primaryRecord)) {
      return res.status(401).json({ error: 'Autorización requerida para eliminar la ficha primaria.' });
    }
    db.primaryRecord = null;
    persistDb();
    console.log('[Vortex ID] Primary record cleared');
    res.json({ success: true, message: 'Ficha médica primaria eliminada' });
  });

  // Geocoding endpoint to resolve any address or corner in Punta Alta or across Argentina
  app.get('/api/geocode', async (req: Request, res: Response) => {
    const q = req.query.q as string;
    if (!q || typeof q !== 'string') {
      return res.status(400).json({ error: 'Query parameter q is required' });
    }
    const clean = q.toLowerCase().trim();

    // 1. Exact local matches for Punta Alta (instant zero-latency response)
    const exactMatches: Record<string, { lat: number; lng: number; label: string }> = {
      'colon 414': { lat: -38.882207, lng: -62.083263, label: 'Colón 414, Punta Alta' },
      'colón 414': { lat: -38.882207, lng: -62.083263, label: 'Colón 414, Punta Alta' },
      'colon 415': { lat: -38.882207, lng: -62.083263, label: 'Colón 415, Punta Alta' },
      'colón 415': { lat: -38.882207, lng: -62.083263, label: 'Colón 415, Punta Alta' },
      '25 de mayo 345': { lat: -38.882494, lng: -62.078526, label: '25 de Mayo 345 (Farmacia Fontanarrosa), Punta Alta' },
      'colon y rivadavia': { lat: -38.880805, lng: -62.080533, label: 'Colón y Rivadavia (Farmacia Argentina)' },
      'colón y rivadavia': { lat: -38.880805, lng: -62.080533, label: 'Colón y Rivadavia (Farmacia Argentina)' },
      'rivadavia 199': { lat: -38.880805, lng: -62.080533, label: 'Rivadavia 199 (esq. Colón), Punta Alta' },
      'espora 428': { lat: -38.880344, lng: -62.072798, label: 'Espora 428 (Farmacia García), Punta Alta' },
      'brown 502': { lat: -38.879905, lng: -62.076123, label: 'Brown 502 (Farmacia Veron), Punta Alta' },
      'tucuman 138': { lat: -38.881948, lng: -62.062903, label: 'Av. Tucumán 138 (Maciel - Acceso Ruta 249), Punta Alta' }
    };
    for (const [key, val] of Object.entries(exactMatches)) {
      if (clean.includes(key)) {
        return res.json({ success: true, ...val, source: 'exact_calibrated' });
      }
    }

    // 2. Query Nominatim OpenStreetMap for real-world geocoding in Argentina
    try {
      const searchQuery = clean.includes('punta alta') || clean.includes('argentina')
        ? clean
        : `${clean}, Punta Alta, Buenos Aires, Argentina`;
      const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=ar&q=${encodeURIComponent(searchQuery)}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'VortexID-EmergencyApp/1.0 (contact@vortexid.org)'
        }
      });
      clearTimeout(timer);
      if (resp.ok) {
        const results = await resp.json();
        if (Array.isArray(results) && results.length > 0) {
          const first = results[0];
          return res.json({
            success: true,
            lat: parseFloat(first.lat),
            lng: parseFloat(first.lon),
            label: first.display_name.split(',').slice(0, 3).join(','),
            source: 'openstreetmap'
          });
        }
      }
    } catch (err) {
      console.warn('[Geocode API Error]', err);
    }

    // Not found: do NOT pretend Plaza Belgrano is the requested street
    res.json({
      success: false,
      found: false,
      error: 'No pudimos ubicar esa dirección exacta en Punta Alta.',
      source: 'not_found'
    });
  });

  // Traveler Mode Geocoding & Nearby Emergency Services Proxy (shared with Netlify Function)
  app.get('/api/traveler/reverse', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return res.status(400).json({ success: false, error: 'Coordenadas inválidas.' });
    }
    const place = await resolveTravelerPlace(lat, lng);
    return res.json({ success: Boolean(place), place });
  });

  app.get('/api/traveler/place', async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim().slice(0, 120);
    if (q.length < 2) {
      return res.status(400).json({ success: false, error: 'Ingresá una localidad válida.' });
    }
    const payload = await searchTravelerPlace(q);
    return res.json(payload);
  });

  app.get('/api/traveler/nearby', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const category = String(req.query.category || 'hospital').trim() as TravelerCategory;
    const allowedCats = new Set(['hospital', 'pharmacy', 'police', 'fuel']);
    if (!allowedCats.has(category) || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return res.status(400).json({ success: false, error: 'Parámetros de búsqueda inválidos.' });
    }
    const items = await queryTravelerNearby(category, lat, lng);
    return res.json({ success: true, items });
  });

  app.get('/api/traveler/overview', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return res.status(400).json({ success: false, error: 'Coordenadas inválidas.' });
    }
    const payload = await fetchTravelerOverviewServer(lat, lng);
    return res.json(payload);
  });

  // Link a physical keychain number to a record (rate-limited, blocks hijacking an existing keychain)
  app.post('/api/records/link', recordsWriteLimiter, (req: Request, res: Response) => {
    const { keychainId, record } = (req.body || {}) as { keychainId?: string; record?: unknown };
    const cleanId = typeof keychainId === 'string'
      ? keychainId.trim().toUpperCase().replace(/^#/, '').replace(/[^A-Z0-9_-]/g, '').slice(0, 32)
      : '';
    const sanitized = sanitizeMedicalRecord(record);
    if (!cleanId || !sanitized) {
      return res.status(400).json({ error: 'Faltan parámetros requeridos o el formato del llavero/ficha es inválido.' });
    }

    const existingSameKeychain = db.keychains[cleanId];
    if (existingSameKeychain) {
      const existingDniDigits = String(existingSameKeychain.dni || '').replace(/\D/g, '');
      const incomingDniDigits = String(sanitized.dni || '').replace(/\D/g, '');
      const sameDni = Boolean(existingDniDigits && incomingDniDigits && existingDniDigits === incomingDniDigits);
      if (existingDniDigits && !sameDni && !hasRecordOwnershipAuth(req, existingSameKeychain)) {
        return res.status(403).json({
          error: `El llavero #${cleanId} ya está vinculado a otro titular. Usá un número distinto o autorización de administrador.`
        });
      }
    }

    const resolvedPhoto =
      sanitized.foto ||
      (existingSameKeychain && existingSameKeychain.foto !== DEFAULT_VERIFIED_PHOTO
        ? existingSameKeychain.foto
        : undefined);

    const updatedRecord: MedicalRecordPayload = {
      ...sanitized,
      keychainId: cleanId,
      foto: resolvedPhoto,
      updatedAt: new Date().toISOString()
    };

    db.keychains[cleanId] = updatedRecord;
    db.primaryRecord = updatedRecord;
    persistDb();
    autoUpsertSubscriberFromMedicalRecord(updatedRecord);
    const recordToken = vault.issueRecordSyncToken({
      keychainId: cleanId,
      dni: updatedRecord.dni
    });

    console.log(`[Vortex ID Link] Keychain #${cleanId} linked to ${updatedRecord.nombre || 'titular'}`);
    res.json({ success: true, record: updatedRecord, recordToken });
  });

  // --- Subscribers Roster & Billing Database API (Admin PIN Protected) ---
  app.get('/api/subscribers', (req: Request, res: Response) => {
    if (!isValidAdminPin(req)) {
      return res.status(401).json({ error: 'PIN de administrador requerido para consultar el padrón de suscriptores.' });
    }
    res.json({ success: true, subscribers: subscribersList });
  });

  app.post('/api/subscribers', (req: Request, res: Response) => {
    if (!isValidAdminPin(req)) {
      return res.status(401).json({ error: 'PIN de administrador requerido para guardar suscriptores.' });
    }
    const body = req.body as Partial<SubscriberPayload>;
    if (!body || typeof body !== 'object' || !String(body.fullName || '').trim() || !String(body.phone || '').trim()) {
      return res.status(400).json({ error: 'Nombre completo y número de celular son obligatorios.' });
    }

    const now = new Date().toISOString();
    const id = String(body.id || `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`)
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 128);

    const existingIdx = subscribersList.findIndex((s) => s.id === id);
    const createdAt = existingIdx >= 0 ? subscribersList[existingIdx].createdAt : (body.createdAt || now);

    const record: SubscriberPayload = {
      id,
      fullName: String(body.fullName).trim().slice(0, 140),
      dni: String(body.dni || '').trim().slice(0, 24),
      phone: String(body.phone).trim().slice(0, 40),
      altPhone: String(body.altPhone || '').trim().slice(0, 40),
      address: String(body.address || '').trim().slice(0, 200),
      neighborhood: String(body.neighborhood || '').trim().slice(0, 80),
      keychainId: String(body.keychainId || '').trim().toUpperCase().replace(/^#/, '').slice(0, 32),
      paymentStatus:
        body.paymentStatus === 'al_dia' ||
        body.paymentStatus === 'adeuda' ||
        body.paymentStatus === 'prueba' ||
        body.paymentStatus === 'baja'
          ? body.paymentStatus
          : 'adeuda',
      planType:
        body.planType === 'familiar' || body.planType === 'comercio' ? body.planType : 'individual',
      monthlyFee: Math.max(0, Math.min(10000000, Number(body.monthlyFee ?? systemConfig.monthlyFee) || 0)),
      lastPaymentAmount:
        body.lastPaymentAmount !== undefined && body.lastPaymentAmount !== null
          ? Math.max(0, Math.min(10000000, Number(body.lastPaymentAmount) || 0))
          : 0,
      lastPaymentDate: String(body.lastPaymentDate || '').trim().slice(0, 32),
      nextDueDate: String(body.nextDueDate || '').trim().slice(0, 32),
      paymentMethod:
        body.paymentMethod === 'transferencia' ||
        body.paymentMethod === 'efectivo' ||
        body.paymentMethod === 'bonificado'
          ? body.paymentMethod
          : 'mercadopago',
      payerAliasOrName: String(body.payerAliasOrName || '').trim().slice(0, 120),
      activationCodeDelivered: Boolean(body.activationCodeDelivered),
      notes: String(body.notes || '').trim().slice(0, 500),
      createdAt,
      updatedAt: now
    };

    if (existingIdx >= 0) {
      subscribersList[existingIdx] = record;
    } else {
      subscribersList.unshift(record);
    }
    persistSubscribers();
    res.json({ success: true, subscriber: record });
  });

  app.delete('/api/subscribers/:id', (req: Request, res: Response) => {
    if (!isValidAdminPin(req)) {
      return res.status(401).json({ error: 'PIN de administrador requerido para eliminar suscriptores.' });
    }
    const targetId = String(req.params.id || '').trim();
    const before = subscribersList.length;
    subscribersList = subscribersList.filter((s) => s.id !== targetId);
    if (subscribersList.length !== before) {
      persistSubscribers();
    }
    res.json({ success: true, removed: before !== subscribersList.length });
  });

  // --- Mercado Pago Checkout Pro & Recurring Subscriptions (Débito Automático) ---
  const mpCreateLimiter = createRateLimiter('mp_create', 15, 10 * 60 * 1000);
  const mpVerifyLimiter = createRateLimiter('mp_verify', 25, 10 * 60 * 1000);

  interface StoredPreapprovalCtx {
    externalReference: string;
    preapprovalId: string;
    holderName: string;
    dni: string;
    phone: string;
    payerEmail: string;
    createdAt: string;
  }
  const MP_SUBS_FILE = path.join(__dirname, '.mp_subscriptions.json');
  let mpPreapprovalContexts: StoredPreapprovalCtx[] = [];
  const persistMpPreapprovals = () => {
    vault.writeEncryptedJsonFile(MP_SUBS_FILE, mpPreapprovalContexts.slice(0, 500));
  };
  try {
    const loadedMp = vault.readEncryptedJsonFile<StoredPreapprovalCtx[]>(MP_SUBS_FILE, []);
    if (Array.isArray(loadedMp.data)) mpPreapprovalContexts = loadedMp.data.slice(0, 500);
    if (loadedMp.migratedFromPlaintext) persistMpPreapprovals();
  } catch {
    mpPreapprovalContexts = [];
  }
  const savePreapprovalContext = (ctx: StoredPreapprovalCtx) => {
    mpPreapprovalContexts = [
      ctx,
      ...mpPreapprovalContexts.filter(
        (c) => c.preapprovalId !== ctx.preapprovalId && c.externalReference !== ctx.externalReference
      )
    ].slice(0, 500);
    persistMpPreapprovals();
  };
  const findPreapprovalContext = (preapprovalId?: string, externalReference?: string) =>
    mpPreapprovalContexts.find(
      (c) =>
        (preapprovalId && c.preapprovalId === preapprovalId) ||
        (externalReference && c.externalReference === externalReference)
    );

  const upsertSubscriberFromVerifiedMpPayment = (verified: VerifiedPaymentResult) => {
    const ctx = findPreapprovalContext(verified.subscriptionId, verified.externalReference);
    const mergedHolder = verified.holderName || ctx?.holderName || '';
    const mergedDni = verified.dni || ctx?.dni || '';
    const mergedPhone = verified.phone || ctx?.phone || '';

    const paymentTag = `MP#${verified.paymentId}`;
    const alreadyRecorded = subscribersList.find((s) => (s.notes || '').includes(paymentTag));
    if (alreadyRecorded) return alreadyRecorded;

    const now = new Date().toISOString();
    const todayDate = now.slice(0, 10);
    const nextMonthDateObj = new Date();
    nextMonthDateObj.setMonth(nextMonthDateObj.getMonth() + 1);
    const nextMonthDate = nextMonthDateObj.toISOString().slice(0, 10);

    const cleanDni = mergedDni.trim();
    const cleanDniDigits = cleanDni.replace(/\D/g, '');
    const cleanPhone = mergedPhone.trim();
    const cleanPhoneDigits = cleanPhone.replace(/\D/g, '');
    const cleanName = (mergedHolder || verified.payerName || ctx?.payerEmail || 'Suscriptor Mercado Pago')
      .trim()
      .slice(0, 140);
    const subTag = verified.subscriptionId ? `SUB#${verified.subscriptionId}` : '';

    const matchIdx = subscribersList.findIndex((s) => {
      if (subTag && (s.notes || '').includes(subTag)) return true;
      const sDniDigits = (s.dni || '').replace(/\D/g, '');
      if (cleanDniDigits && sDniDigits && sDniDigits === cleanDniDigits) return true;
      const sPhoneDigits = (s.phone || '').replace(/\D/g, '');
      if (cleanPhoneDigits && sPhoneDigits && sPhoneDigits === cleanPhoneDigits) return true;
      return Boolean(cleanName && s.fullName.trim().toLowerCase() === cleanName.toLowerCase());
    });

    const label = verified.isRecurringDebit ? `Débito Automático ${paymentTag}` : `Pago automático ${paymentTag}`;

    if (matchIdx >= 0) {
      const prev = subscribersList[matchIdx];
      const updated: SubscriberPayload = {
        ...prev,
        fullName: prev.fullName || cleanName,
        dni: prev.dni || cleanDni.slice(0, 24),
        phone: prev.phone && prev.phone !== 'Sin teléfono cargado' ? prev.phone : (cleanPhone || 'Mercado Pago').slice(0, 40),
        paymentStatus: 'al_dia',
        paymentMethod: 'mercadopago',
        lastPaymentAmount: verified.amount,
        lastPaymentDate: todayDate,
        nextDueDate: nextMonthDate,
        payerAliasOrName: (verified.payerName || ctx?.payerEmail || prev.payerAliasOrName || '').slice(0, 120),
        activationCodeDelivered: true,
        notes: `${prev.notes ? `${prev.notes} · ` : ''}${label} ($${verified.amount})`.slice(0, 500),
        updatedAt: now
      };
      subscribersList[matchIdx] = updated;
      persistSubscribers();
      return updated;
    }

    const created: SubscriberPayload = {
      id: `sub_mp_${verified.paymentId}`.slice(0, 128),
      fullName: cleanName,
      dni: cleanDni.slice(0, 24),
      phone: (cleanPhone || verified.payerEmail || ctx?.payerEmail || 'Mercado Pago').slice(0, 40),
      altPhone: '',
      address: '',
      neighborhood: '',
      keychainId: '',
      paymentStatus: 'al_dia',
      planType: 'individual',
      monthlyFee: Number(systemConfig.monthlyFee) || verified.amount,
      lastPaymentAmount: verified.amount,
      lastPaymentDate: todayDate,
      nextDueDate: nextMonthDate,
      paymentMethod: 'mercadopago',
      payerAliasOrName: (verified.payerName || ctx?.payerEmail || '').slice(0, 120),
      activationCodeDelivered: true,
      notes: `Alta automática verificada ${label} ($${verified.amount})`,
      createdAt: now,
      updatedAt: now
    };
    subscribersList.unshift(created);
    persistSubscribers();
    return created;
  };

  const upsertSubscriberFromVerifiedMpSubscription = (verified: VerifiedSubscriptionResult) => {
    const ctx = findPreapprovalContext(verified.subscriptionId, verified.externalReference);
    const mergedHolder = verified.holderName || ctx?.holderName || '';
    const mergedDni = verified.dni || ctx?.dni || '';
    const mergedPhone = verified.phone || ctx?.phone || '';
    const mergedEmail = verified.payerEmail || ctx?.payerEmail || '';

    const subTag = `SUB#${verified.subscriptionId}`;
    const alreadyRecorded = subscribersList.find((s) => (s.notes || '').includes(subTag));
    if (alreadyRecorded) return alreadyRecorded;

    const now = new Date().toISOString();
    const todayDate = now.slice(0, 10);
    const cleanDni = mergedDni.trim();
    const cleanDniDigits = cleanDni.replace(/\D/g, '');
    const cleanPhone = mergedPhone.trim();
    const cleanPhoneDigits = cleanPhone.replace(/\D/g, '');
    const cleanName = (mergedHolder || mergedEmail || 'Suscriptor Débito Automático MP')
      .trim()
      .slice(0, 140);

    const matchIdx = subscribersList.findIndex((s) => {
      const sDniDigits = (s.dni || '').replace(/\D/g, '');
      if (cleanDniDigits && sDniDigits && sDniDigits === cleanDniDigits) return true;
      const sPhoneDigits = (s.phone || '').replace(/\D/g, '');
      if (cleanPhoneDigits && sPhoneDigits && sPhoneDigits === cleanPhoneDigits) return true;
      return Boolean(cleanName && s.fullName.trim().toLowerCase() === cleanName.toLowerCase());
    });

    if (matchIdx >= 0) {
      const prev = subscribersList[matchIdx];
      const updated: SubscriberPayload = {
        ...prev,
        fullName: prev.fullName || cleanName,
        dni: prev.dni || cleanDni.slice(0, 24),
        phone: prev.phone && prev.phone !== 'Sin teléfono cargado' ? prev.phone : (cleanPhone || mergedEmail || 'Mercado Pago').slice(0, 40),
        paymentStatus: 'al_dia',
        paymentMethod: 'mercadopago',
        lastPaymentAmount: verified.amount,
        lastPaymentDate: todayDate,
        nextDueDate: verified.nextPaymentDate || prev.nextDueDate,
        payerAliasOrName: `Débito Automático MP · ${mergedEmail || cleanName}`.slice(0, 120),
        activationCodeDelivered: true,
        notes: `${prev.notes ? `${prev.notes} · ` : ''}Débito Automático Mensual ${subTag} ($${verified.amount}/mes)`.slice(0, 500),
        updatedAt: now
      };
      subscribersList[matchIdx] = updated;
      persistSubscribers();
      return updated;
    }

    const created: SubscriberPayload = {
      id: `sub_mpauto_${verified.subscriptionId.slice(-16)}`.slice(0, 128),
      fullName: cleanName,
      dni: cleanDni.slice(0, 24),
      phone: (cleanPhone || mergedEmail || 'Mercado Pago').slice(0, 40),
      altPhone: '',
      address: '',
      neighborhood: '',
      keychainId: '',
      paymentStatus: 'al_dia',
      planType: 'individual',
      monthlyFee: Number(systemConfig.monthlyFee) || verified.amount,
      lastPaymentAmount: verified.amount,
      lastPaymentDate: todayDate,
      nextDueDate: verified.nextPaymentDate,
      paymentMethod: 'mercadopago',
      payerAliasOrName: `Débito Automático MP · ${mergedEmail || cleanName}`.slice(0, 120),
      activationCodeDelivered: true,
      notes: `Alta automática con Débito Automático Mensual ${subTag} ($${verified.amount}/mes)`,
      createdAt: now,
      updatedAt: now
    };
    subscribersList.unshift(created);
    persistSubscribers();
    return created;
  };

  app.get('/api/payments/mercadopago/status', (_req: Request, res: Response) => {
    const status = getMercadoPagoConfigStatus();
    res.json({
      success: true,
      ...status,
      monthlyFee: Number(systemConfig.monthlyFee) || 3000
    });
  });

  app.post('/api/payments/mercadopago/create-preference', mpCreateLimiter, async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const returnOrigin =
      typeof body.returnOrigin === 'string' && body.returnOrigin.trim()
        ? body.returnOrigin.trim()
        : `${req.protocol}://${req.get('host') || 'localhost:3000'}`;

    const result = await createMercadoPagoPreference({
      holderName: typeof body.holderName === 'string' ? body.holderName : '',
      dni: typeof body.dni === 'string' ? body.dni : '',
      phone: typeof body.phone === 'string' ? body.phone : '',
      returnOrigin,
      billingConfig: {
        monthlyFee: Number(systemConfig.monthlyFee) || 3000,
        membershipTitle: systemConfig.membershipTitle,
        billingDescription: systemConfig.billingDescription
      }
    });

    if (!result.ok) {
      return res.status(result.status).json({ success: false, error: result.error });
    }
    return res.json({
      success: true,
      preferenceId: result.preferenceId,
      initPoint: result.initPoint,
      externalReference: result.externalReference,
      amount: result.amount,
      mode: result.mode
    });
  });

  app.post('/api/payments/mercadopago/create-subscription', mpCreateLimiter, async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const returnOrigin =
      typeof body.returnOrigin === 'string' && body.returnOrigin.trim()
        ? body.returnOrigin.trim()
        : `${req.protocol}://${req.get('host') || 'localhost:3000'}`;

    const holderName = typeof body.holderName === 'string' ? body.holderName.trim().slice(0, 100) : '';
    const dni = typeof body.dni === 'string' ? body.dni.trim().slice(0, 24) : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 32) : '';
    const payerEmail = typeof body.payerEmail === 'string' ? body.payerEmail.trim() : '';

    const result = await createMercadoPagoSubscription({
      payerEmail,
      holderName,
      dni,
      phone,
      returnOrigin,
      billingConfig: {
        monthlyFee: Number(systemConfig.monthlyFee) || 3000,
        membershipTitle: systemConfig.membershipTitle,
        billingDescription: systemConfig.billingDescription
      }
    });

    if (!result.ok) {
      return res.status(result.status).json({ success: false, error: result.error });
    }

    savePreapprovalContext({
      externalReference: result.externalReference,
      preapprovalId: result.preapprovalId,
      holderName,
      dni,
      phone,
      payerEmail: result.payerEmail,
      createdAt: new Date().toISOString()
    });

    return res.json({
      success: true,
      preapprovalId: result.preapprovalId,
      initPoint: result.initPoint,
      externalReference: result.externalReference,
      amount: result.amount,
      payerEmail: result.payerEmail,
      mode: result.mode
    });
  });

  app.post('/api/payments/mercadopago/verify', mpVerifyLimiter, async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const paymentId = typeof body.paymentId === 'string' || typeof body.paymentId === 'number'
      ? String(body.paymentId)
      : '';

    const result = await verifyMercadoPagoPayment({
      paymentId,
      externalReference: typeof body.externalReference === 'string' ? body.externalReference : undefined,
      holderName: typeof body.holderName === 'string' ? body.holderName : undefined,
      dni: typeof body.dni === 'string' ? body.dni : undefined,
      phone: typeof body.phone === 'string' ? body.phone : undefined,
      billingConfig: {
        monthlyFee: Number(systemConfig.monthlyFee) || 3000,
        membershipTitle: systemConfig.membershipTitle,
        billingDescription: systemConfig.billingDescription
      }
    });

    if (!result.ok) {
      return res.status(result.status).json({ success: false, verified: false, error: result.error });
    }

    if (!result.verified) {
      return res.json({
        success: true,
        verified: false,
        pending: result.pending,
        status: result.status,
        error: result.error
      });
    }

    upsertSubscriberFromVerifiedMpPayment(result);
    console.log(`[Vortex ID Mercado Pago] Verified payment #${result.paymentId} ($${result.amount}) for ${result.holderName || result.payerName}`);

    return res.json({
      success: true,
      verified: true,
      paymentId: result.paymentId,
      amount: result.amount,
      payerName: result.payerName,
      holderName: result.holderName,
      dni: result.dni,
      phone: result.phone,
      approvedAt: result.approvedAt
    });
  });

  app.post('/api/payments/mercadopago/verify-subscription', mpVerifyLimiter, async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const preapprovalId = typeof body.preapprovalId === 'string' ? body.preapprovalId.trim() : '';

    const result = await verifyMercadoPagoSubscription({
      preapprovalId,
      externalReference: typeof body.externalReference === 'string' ? body.externalReference : undefined,
      holderName: typeof body.holderName === 'string' ? body.holderName : undefined,
      dni: typeof body.dni === 'string' ? body.dni : undefined,
      phone: typeof body.phone === 'string' ? body.phone : undefined,
      billingConfig: {
        monthlyFee: Number(systemConfig.monthlyFee) || 3000,
        membershipTitle: systemConfig.membershipTitle,
        billingDescription: systemConfig.billingDescription
      }
    });

    if (!result.ok) {
      return res.status(result.status).json({ success: false, verified: false, error: result.error });
    }

    if (!result.verified) {
      return res.json({
        success: true,
        verified: false,
        pending: result.pending,
        status: result.status,
        error: result.error
      });
    }

    const saved = upsertSubscriberFromVerifiedMpSubscription(result);
    console.log(`[Vortex ID MP Suscripción] Authorized preapproval #${result.subscriptionId} ($${result.amount}/mes) for ${saved.fullName}`);

    return res.json({
      success: true,
      verified: true,
      subscriptionId: result.subscriptionId,
      amount: result.amount,
      payerEmail: result.payerEmail,
      holderName: saved.fullName,
      dni: saved.dni || result.dni,
      phone: saved.phone || result.phone,
      nextPaymentDate: result.nextPaymentDate,
      approvedAt: result.approvedAt
    });
  });

  app.post('/api/payments/mercadopago/webhook', async (req: Request, res: Response) => {
    const body = (req.body || {}) as { type?: string; topic?: string; action?: string; data?: { id?: string | number }; id?: string | number };
    const topic = String(req.query.type || req.query.topic || body.type || body.topic || '').trim().toLowerCase();
    const dataId = String(req.query['data.id'] || req.query.id || body.data?.id || body.id || '').trim();

    if (!dataId || !/^[a-zA-Z0-9_-]{5,64}$/.test(dataId)) {
      return res.status(200).json({ received: true, ignored: true });
    }

    const sigOk = verifyMercadoPagoWebhookSignature({
      xSignature: String(req.header('x-signature') || ''),
      xRequestId: String(req.header('x-request-id') || ''),
      dataId
    });
    if (!sigOk) {
      return res.status(401).json({ error: 'Firma webhook inválida.' });
    }

    const billingConfig = {
      monthlyFee: Number(systemConfig.monthlyFee) || 3000,
      membershipTitle: systemConfig.membershipTitle,
      billingDescription: systemConfig.billingDescription
    };

    if (topic === 'subscription_preapproval' || topic === 'preapproval') {
      const subRes = await verifyMercadoPagoSubscription({ preapprovalId: dataId, billingConfig });
      if (subRes.ok && subRes.verified) {
        upsertSubscriberFromVerifiedMpSubscription(subRes);
        console.log(`[Vortex ID MP Webhook] Authorized subscription #${subRes.subscriptionId} ($${subRes.amount}/mes)`);
      }
      return res.status(200).json({ received: true });
    }

    if (topic === 'subscription_authorized_payment') {
      const authRes = await verifyMercadoPagoAuthorizedPayment({ authorizedPaymentId: dataId, billingConfig });
      if (authRes.ok && authRes.verified) {
        upsertSubscriberFromVerifiedMpPayment(authRes);
        console.log(`[Vortex ID MP Webhook] Recurring debit #${authRes.paymentId} ($${authRes.amount})`);
      }
      return res.status(200).json({ received: true });
    }

    if (topic && topic !== 'payment') {
      return res.status(200).json({ received: true, ignored: true });
    }
    if (!/^\d{5,20}$/.test(dataId)) {
      return res.status(200).json({ received: true, ignored: true });
    }

    const verified = await verifyMercadoPagoPayment({ paymentId: dataId, billingConfig });
    if (verified.ok && verified.verified) {
      upsertSubscriberFromVerifiedMpPayment(verified);
      console.log(`[Vortex ID MP Webhook] Approved payment #${verified.paymentId} ($${verified.amount})`);
    }
    return res.status(200).json({ received: true });
  });

  // --- Live Meteorological & Severe Weather Alert API (Nationwide SMN CAP/ACP + Nearest METAR + Multi-Model) ---
  const handleWeatherRequest = async (req: Request, res: Response) => {
    try {
      const forceRefresh = req.query.force === '1';
      const rawLat = typeof req.query.lat === 'string' ? Number(req.query.lat) : NaN;
      const rawLon = typeof req.query.lon === 'string' ? Number(req.query.lon) : NaN;
      const hasCoords =
        Number.isFinite(rawLat) &&
        Number.isFinite(rawLon) &&
        Math.abs(rawLat) <= 90 &&
        Math.abs(rawLon) <= 180;
      const cleanStr = (v: unknown) =>
        typeof v === 'string' ? v.replace(/[\r\n\t<>]/g, ' ').trim().slice(0, 80) : undefined;

      const report = hasCoords
        ? await getUnifiedWeatherReport({
            lat: rawLat,
            lon: rawLon,
            label: cleanStr(req.query.label),
            locality: cleanStr(req.query.locality),
            province: cleanStr(req.query.province),
            forceRefresh
          })
        : await getUnifiedPuntaAltaWeather(forceRefresh);

      res.setHeader('Cache-Control', 'no-store');
      return res.json({ success: true, report });
    } catch (err) {
      console.error('[Weather API Error]', err);
      return res.status(500).json({ success: false, error: 'Error al consultar la estación meteorológica.' });
    }
  };
  app.get('/api/weather/punta-alta', handleWeatherRequest);
  app.get('/api/weather/live', handleWeatherRequest);

  // --- Push Notifications API ---
  const ALERTS_FILE = path.join(__dirname, '.alerts_db.json');
  let pushAlerts: any[] = [];
  const isLegacyPlaceholderAlert = (item: any) => {
    const hay = `${item?.title || ''} ${item?.body || ''}`.toLowerCase();
    return hay.includes('farmacia del pueblo') || hay.includes('paso 498');
  };
  const persistAlerts = () => {
    vault.writeEncryptedJsonFile(ALERTS_FILE, pushAlerts.slice(0, 50));
  };
  try {
    const loadedAlerts = vault.readEncryptedJsonFile<any[]>(ALERTS_FILE, []);
    pushAlerts = Array.isArray(loadedAlerts.data)
      ? loadedAlerts.data.filter((item) => !isLegacyPlaceholderAlert(item))
      : [];
    if (loadedAlerts.migratedFromPlaintext) persistAlerts();
  } catch {
    pushAlerts = [];
  }

  // Get push notification alert history
  app.get('/api/push/history', (_req: Request, res: Response) => {
    res.json({ success: true, alerts: pushAlerts.filter((item) => !isLegacyPlaceholderAlert(item)) });
  });

  // Real-time System Telemetry & Gemini API Probe (Admin authenticated, cached 30s unless ?force=1)
  let geminiProbeCache: {
    checkedAtMs: number;
    payload: {
      configured: boolean;
      status: 'nominal' | 'error' | 'unconfigured';
      httpStatus?: number;
      latencyMs: number | null;
      detail: string;
    };
  } | null = null;

  app.get('/api/telemetry/status', async (req: Request, res: Response) => {
    if (!requireAdmin(req, res, 'Autorización de administrador requerida para telemetría del servidor.')) {
      return;
    }
    const force = req.query.force === '1';
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    const nowMs = Date.now();

    let geminiStatus: {
      configured: boolean;
      status: 'nominal' | 'error' | 'unconfigured';
      httpStatus?: number;
      latencyMs: number | null;
      detail: string;
    };

    if (!apiKey) {
      geminiStatus = {
        configured: false,
        status: 'unconfigured',
        latencyMs: null,
        detail: 'Clave GEMINI_API_KEY no configurada en las variables de entorno.'
      };
    } else if (!force && geminiProbeCache && nowMs - geminiProbeCache.checkedAtMs < 30000) {
      geminiStatus = geminiProbeCache.payload;
    } else {
      const startMs = Date.now();
      try {
        const probeRes = await fetch(
          'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',
          {
            method: 'GET',
            headers: { 'x-goog-api-key': apiKey },
            signal: AbortSignal.timeout(4000)
          }
        );
        const latencyMs = Math.max(1, Date.now() - startMs);
        if (probeRes.ok) {
          geminiStatus = {
            configured: true,
            status: 'nominal',
            httpStatus: probeRes.status,
            latencyMs,
            detail: `Endpoint generativelanguage.googleapis.com operativo (HTTP ${probeRes.status}).`
          };
        } else {
          geminiStatus = {
            configured: true,
            status: 'error',
            httpStatus: probeRes.status,
            latencyMs,
            detail: `Gemini API respondió HTTP ${probeRes.status}. Verificá cuota o permisos de clave.`
          };
        }
      } catch (err) {
        const latencyMs = Math.max(1, Date.now() - startMs);
        geminiStatus = {
          configured: true,
          status: 'error',
          latencyMs,
          detail: err instanceof Error ? err.message : 'Timeout al contactar Gemini API.'
        };
      }
      geminiProbeCache = { checkedAtMs: nowMs, payload: geminiStatus };
    }

    const mem = process.memoryUsage();
    res.json({
      success: true,
      time: new Date().toISOString(),
      uptimeSec: Math.round(process.uptime()),
      memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
      keychainsCount: Object.keys(db.keychains || {}).length,
      pushAlertsCount: Array.isArray(pushAlerts) ? pushAlerts.length : 0,
      security: {
        atRestEncryption: 'AES-256-GCM',
        tokenSigning: 'HMAC-SHA256',
        customEncryptionKey: vault.isCustomEncryptionKeyConfigured(),
        customSigningSecret: vault.isCustomSigningKeyConfigured()
      },
      gemini: geminiStatus
    });
  });

  // Broadcast push alert to users and store (emergency SOS allowed; admin broadcasts require PIN)
  app.post('/api/push/broadcast', (req: Request, res: Response) => {
    const alert = (req.body || {}) as Record<string, unknown>;
    const rawTitle = typeof alert.title === 'string' ? alert.title.trim().slice(0, 140) : '';
    const rawBody = typeof alert.body === 'string' ? alert.body.trim().slice(0, 600) : '';
    if (rawTitle.length < 3 || rawBody.length < 3) {
      return res.status(400).json({ error: 'Título y mensaje requeridos (mínimo 3 caracteres).' });
    }

    const allowedTypes = new Set(['emergency', 'pharmacy', 'weather', 'general']);
    const normalizedType = allowedTypes.has(String(alert.type)) ? String(alert.type) : 'general';
    const isEmergencyAlert = normalizedType === 'emergency' || alert.urgent === true;
    if (!isEmergencyAlert && !isValidAdminPin(req)) {
      return res.status(401).json({ error: 'PIN de administrador requerido para emitir comunicados generales.' });
    }

    const rawDataUrl = typeof alert.dataUrl === 'string' ? alert.dataUrl.trim() : '/';
    const safeDataUrl = rawDataUrl.startsWith('/') && !rawDataUrl.startsWith('//') ? rawDataUrl.slice(0, 200) : '/';

    const newAlert = {
      id: typeof alert.id === 'string' ? alert.id.slice(0, 64) : `alert-${Date.now()}`,
      type: normalizedType,
      title: rawTitle,
      body: rawBody,
      timestamp: new Date().toISOString(),
      dataUrl: safeDataUrl,
      urgent: Boolean(alert.urgent)
    };

    pushAlerts.unshift(newAlert);
    if (pushAlerts.length > 50) pushAlerts = pushAlerts.slice(0, 50);
    persistAlerts();

    console.log(`[Vortex ID Push] Alert Broadcasted: [${newAlert.type.toUpperCase()}] ${newAlert.title}`);
    res.json({ success: true, alert: newAlert });
  });

  // Citizen Questions & Suggestions Inbox
  const FEEDBACK_FILE = path.join(__dirname, '.feedback_db.json');
  interface FeedbackEntry {
    id: string;
    topic: string;
    name: string;
    contact: string;
    message: string;
    createdAt: string;
  }
  let feedbackList: FeedbackEntry[] = [];
  const persistFeedback = () => {
    vault.writeEncryptedJsonFile(FEEDBACK_FILE, feedbackList);
  };
  try {
    const loadedFb = vault.readEncryptedJsonFile<FeedbackEntry[]>(FEEDBACK_FILE, []);
    if (Array.isArray(loadedFb.data)) feedbackList = loadedFb.data;
    if (loadedFb.migratedFromPlaintext) persistFeedback();
  } catch (err) {
    console.error('Error loading feedback file:', err);
  }

  app.post('/api/feedback', feedbackLimiter, (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
    if (rawMessage.length < 5 || rawMessage.length > 1200) {
      return res.status(400).json({ error: 'Escribí un mensaje entre 5 y 1200 caracteres.' });
    }
    const rawTopic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 40) : 'Consulta';
    const rawName = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
    const rawContact = typeof body.contact === 'string' ? body.contact.trim().slice(0, 100) : '';

    const entry: FeedbackEntry = {
      id: `fb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      topic: rawTopic || 'Consulta',
      name: rawName || 'Anónimo',
      contact: rawContact,
      message: rawMessage,
      createdAt: new Date().toISOString()
    };

    feedbackList.unshift(entry);
    if (feedbackList.length > 150) feedbackList = feedbackList.slice(0, 150);
    persistFeedback();

    res.json({ success: true, id: entry.id, createdAt: entry.createdAt });
  });

  app.get('/api/feedback', (req: Request, res: Response) => {
    if (!isValidAdminPin(req)) {
      return res.status(401).json({ error: 'PIN de administrador requerido.' });
    }
    res.json({ success: true, count: feedbackList.length, items: feedbackList });
  });

  // Vite Integration
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Vortex ID Server online at http://0.0.0.0:${PORT} (Monthly Fee: $${systemConfig.monthlyFee})`);
  });
}

startServer().catch((err) => {
  console.error('Error starting server:', err);
  process.exit(1);
});
