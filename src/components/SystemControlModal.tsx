import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  X,
  DollarSign,
  ShieldCheck,
  CreditCard,
  Lock,
  Unlock,
  KeyRound,
  CheckCircle2,
  RefreshCw,
  Users,
  Copy,
  Check,
  Send,
  Globe,
  Calendar,
  Eye,
  EyeOff,
  HelpCircle,
  ArrowLeft,
  Activity,
  Terminal,
  Server,
  Database,
  Cpu,
  Satellite,
  Trash2,
  Download,
  Search,
  Radio,
  SlidersHorizontal,
  Video,
  Mail,
  BellRing,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Gift,
  Sparkles,
  QrCode,
  Smartphone,
  Monitor,
  ShieldAlert,
  Plus,
  LogIn,
  Link2
} from 'lucide-react';
import { ColegioDutyImporterModal, ColegioEmailDraftInput } from './ColegioDutyImporterModal';
import { MissionDutySchedulePanel } from './MissionDutySchedulePanel';
import {
  SystemConfig,
  getStoredSystemConfig,
  fetchSystemConfig,
  saveSystemConfig,
  verifyAdminPin,
  recoverAdminPin,
  formatCurrency,
  hashActivationCode,
  getCachedAdminActivationCode,
  setCachedAdminActivationCode,
  syncAdminActivationCodeFromCloud,
  sanitizePlainActivationCode,
  clearMembershipUnlockLocally,
  DEFAULT_ACTIVATION_CODE,
  fetchMercadoPagoStatus,
  MercadoPagoStatusResponse,
  getAdminAuthHeaders,
  clearAdminSessionToken,
  isDeviceAuthorizedInConfig,
  syncAuthorizedDevicesFromCloud,
  saveAuthorizedDevicesList,
  getEffectiveOrigin
} from '../utils/systemConfig';
import {
  AuthorizedDeviceEntry,
  AdminDeviceType,
  generateNewDeviceCode,
  getOrCreateLocalDeviceCode,
  getCurrentDeviceHash,
  detectLocalDeviceInfo,
  normalizeDeviceCode,
  hashDeviceCode,
  getCachedAuthorizedDevicesMeta
} from '../utils/adminDevices';
import { triggerPushNotification, PushAlertType } from '../utils/pushNotifications';
import { playChirp } from '../utils/callHandler';
import { setAdminWeatherOverride } from '../utils/weatherService';
import { getDutyPharmaciesForDate, PUNTA_ALTA_PHARMACIES } from '../data/puntaAltaData';
import { useAuth } from '../context/AuthContext';
import {
  SystemLogEntry,
  SystemTelemetrySnapshot,
  ServiceHealthState,
  getSystemLogs,
  logSystemEvent,
  clearSystemLogs,
  formatLogsAsText,
  probeAllServices
} from '../utils/systemTelemetry';
import { SubscribersManagerPanel } from './SubscribersManagerPanel';
import { loadSubscribers, isSubscriberOverdue } from '../utils/subscribersService';
import { safeDownloadPng } from '../utils/safePngDownload';

interface SystemControlModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfigSaved?: (config: SystemConfig) => void;
  onUnlocked?: () => void;
  onPreviewWelcomeCelebration?: () => void;
  onOpenCreatorQrTools?: () => void;
}

type MissionModuleTab = 'telemetria' | 'suscriptores' | 'membresia' | 'operaciones' | 'push';
type LogFilterScope = 'all' | 'errors' | 'gps' | 'sync' | 'api';

interface ColegioEmailDraft extends ColegioEmailDraftInput {
  status: 'pending' | 'applied' | 'dismissed';
  createdAt: string;
  unrecognizedCount?: number;
}

interface ColegioInboxStatus {
  configured: boolean;
  maskedEmail: string;
  webhookConfigured: boolean;
  checking: boolean;
  lastCheckedAt: string | null;
  lastError: string | null;
  draft: ColegioEmailDraft | null;
}

const COLEGIO_MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

function formatUptime(seconds: number | null): string {
  if (seconds === null) return '—';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getStatusVisual(status: ServiceHealthState): {
  glyph: string;
  textClass: string;
  borderClass: string;
} {
  switch (status) {
    case 'nominal':
      return {
        glyph: '●',
        textClass: 'text-emerald-700 dark:text-emerald-400',
        borderClass: 'border-slate-200 dark:border-[#1C2A45]'
      };
    case 'degraded':
    case 'unconfigured':
      return {
        glyph: '▲',
        textClass: 'text-amber-700 dark:text-amber-400',
        borderClass: 'border-amber-300 dark:border-amber-500/40'
      };
    case 'error':
    case 'offline':
      return {
        glyph: '✖',
        textClass: 'text-rose-700 dark:text-rose-400',
        borderClass: 'border-rose-300 dark:border-rose-500/50'
      };
    default:
      return {
        glyph: '◌',
        textClass: 'text-sky-700 dark:text-cyan-400',
        borderClass: 'border-slate-200 dark:border-[#1C2A45]'
      };
  }
}

export const SystemControlModal: React.FC<SystemControlModalProps> = ({
  isOpen,
  onClose,
  onConfigSaved,
  onUnlocked,
  onPreviewWelcomeCelebration,
  onOpenCreatorQrTools
}) => {
  const { user, isAdmin, signInWithGoogle } = useAuth();
  const [config, setConfig] = useState<SystemConfig>(getStoredSystemConfig());
  const [isUnlocked, setIsUnlocked] = useState<boolean>(false);
  const [activeModule, setActiveModule] = useState<MissionModuleTab>('telemetria');
  const [verifiedAdminPin, setVerifiedAdminPin] = useState<string>('');
  const [pendingAdminPin, setPendingAdminPin] = useState<string>('');
  const [verifyingPin, setVerifyingPin] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState<string>('');
  const [pinError, setPinError] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [successMessage, setSuccessMessage] = useState<string>('');
  const [saveWarning, setSaveWarning] = useState<string>('');
  const [saveError, setSaveError] = useState<string>('');
  const [keychainCount, setKeychainCount] = useState<number>(1);
  const [copiedAlias, setCopiedAlias] = useState<boolean>(false);
  const [copiedWhatsAppReply, setCopiedWhatsAppReply] = useState<boolean>(false);
  const [copiedBonifiedReply, setCopiedBonifiedReply] = useState<boolean>(false);
  const [activationCodeInput, setActivationCodeInput] = useState<string>(() => getCachedAdminActivationCode());
  const [activationCodeDirty, setActivationCodeDirty] = useState<boolean>(false);
  const [hasCloudCustomCodeMismatch, setHasCloudCustomCodeMismatch] = useState<boolean>(false);
  const [savingActivationCode, setSavingActivationCode] = useState<boolean>(false);
  const [activationCodeFeedback, setActivationCodeFeedback] = useState<{
    kind: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const [isDutyImporterOpen, setIsDutyImporterOpen] = useState<boolean>(false);
  const [useDraftForImporter, setUseDraftForImporter] = useState<boolean>(false);
  const [colegioInbox, setColegioInbox] = useState<ColegioInboxStatus | null>(null);
  const [checkingYahoo, setCheckingYahoo] = useState<boolean>(false);
  const [resolvingDraft, setResolvingDraft] = useState<boolean>(false);
  const [showYahooGuide, setShowYahooGuide] = useState<boolean>(false);
  const [yahooNotice, setYahooNotice] = useState<string>('');
  const [copiedWebhookUrl, setCopiedWebhookUrl] = useState<boolean>(false);
  const [mpGatewayStatus, setMpGatewayStatus] = useState<MercadoPagoStatusResponse | null>(null);
  const [checkingMpStatus, setCheckingMpStatus] = useState<boolean>(false);

  // PIN visibility & recovery state
  const [showUnlockPin, setShowUnlockPin] = useState<boolean>(false);
  const [showConfigPin, setShowConfigPin] = useState<boolean>(false);
  const [showRecoveryMode, setShowRecoveryMode] = useState<boolean>(false);
  const [recoveryIdentity, setRecoveryIdentity] = useState<string>('');
  const [recoveryNewPin, setRecoveryNewPin] = useState<string>('');
  const [showRecoveryPin, setShowRecoveryPin] = useState<boolean>(false);
  const [recovering, setRecovering] = useState<boolean>(false);
  const [recoveryError, setRecoveryError] = useState<string>('');
  const [recoverySuccess, setRecoverySuccess] = useState<string>('');

  // Push notification broadcast state
  const [pushTitle, setPushTitle] = useState<string>('ALERTA SOS · ACCIDENTE EN VÍA PÚBLICA');
  const [pushBody, setPushBody] = useState<string>('Se requiere presencia y paso prioritario para ambulancia SAME 107.');
  const [pushType, setPushType] = useState<PushAlertType>('emergency');
  const [broadcastingPush, setBroadcastingPush] = useState<boolean>(false);
  const [pushBroadcastMsg, setPushBroadcastMsg] = useState<string>('');

  // NASA Mission Control Telemetry & Logs state
  const [clockText, setClockText] = useState<string>(() =>
    new Date().toLocaleTimeString('es-AR', { hour12: false })
  );
  const [telemetry, setTelemetry] = useState<SystemTelemetrySnapshot | null>(null);
  const [probing, setProbing] = useState<boolean>(false);
  const [autoProbe, setAutoProbe] = useState<boolean>(true);
  const [logs, setLogs] = useState<SystemLogEntry[]>(() => getSystemLogs());
  const [logFilter, setLogFilter] = useState<LogFilterScope>('all');
  const [logSearch, setLogSearch] = useState<string>('');
  const [copiedLogs, setCopiedLogs] = useState<boolean>(false);
  const [testingGps, setTestingGps] = useState<boolean>(false);
  const [subscriberCounts, setSubscriberCounts] = useState<{ total: number; overdue: number }>({
    total: 0,
    overdue: 0
  });
  const [localDeviceCode, setLocalDeviceCodeState] = useState<string>(() => getOrCreateLocalDeviceCode());
  const [localDeviceHash, setLocalDeviceHash] = useState<string>('');
  const localDeviceInfo = useMemo(() => detectLocalDeviceInfo(), []);
  const [authorizedDevices, setAuthorizedDevices] = useState<AuthorizedDeviceEntry[]>(() =>
    getCachedAuthorizedDevicesMeta()
  );
  const [autoAuthorizeCurrentDevice, setAutoAuthorizeCurrentDevice] = useState<boolean>(true);
  const [copiedDeviceCode, setCopiedDeviceCode] = useState<boolean>(false);
  const [checkingDeviceAuth, setCheckingDeviceAuth] = useState<boolean>(false);
  const [deviceGateNotice, setDeviceGateNotice] = useState<string>('');
  const [newDeviceCodeInput, setNewDeviceCodeInput] = useState<string>('');
  const [newDeviceLabelInput, setNewDeviceLabelInput] = useState<string>('');
  const [newDeviceTypeInput, setNewDeviceTypeInput] = useState<AdminDeviceType>('pc');
  const [passDeviceLabelInput, setPassDeviceLabelInput] = useState<string>('');
  const [passDeviceTypeInput, setPassDeviceTypeInput] = useState<AdminDeviceType>('pc');
  const [generatedPassLink, setGeneratedPassLink] = useState<{
    label: string;
    code: string;
    url: string;
  } | null>(null);
  const [copiedPassLink, setCopiedPassLink] = useState<boolean>(false);
  const [savingDevices, setSavingDevices] = useState<boolean>(false);
  const [deviceSectionFeedback, setDeviceSectionFeedback] = useState<{
    kind: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);
  const mainViewportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const syncLocalDeviceIdentity = () => {
      const latestCode = getOrCreateLocalDeviceCode();
      setLocalDeviceCodeState(latestCode);
      getCurrentDeviceHash()
        .then((h) => setLocalDeviceHash(h))
        .catch(() => {});
    };
    syncLocalDeviceIdentity();
    window.addEventListener('vortex_device_code_updated', syncLocalDeviceIdentity);
    return () => {
      window.removeEventListener('vortex_device_code_updated', syncLocalDeviceIdentity);
    };
  }, [isOpen]);

  const handleSubscriberCountsChange = useCallback((total: number, overdue: number) => {
    setSubscriberCounts((prev) =>
      prev.total === total && prev.overdue === overdue ? prev : { total, overdue }
    );
  }, []);

  useEffect(() => {
    if (isUnlocked) {
      mainViewportRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [activeModule, isUnlocked]);

  useEffect(() => {
    if (!isOpen || !isUnlocked || activeModule !== 'membresia') return;
    let active = true;
    fetchMercadoPagoStatus().then((status) => {
      if (active) setMpGatewayStatus(status);
    });
    return () => {
      active = false;
    };
  }, [isOpen, isUnlocked, activeModule]);

  const runTelemetryProbe = useCallback(async (force = false) => {
    setProbing(true);
    try {
      const snap = await probeAllServices(force, verifiedAdminPin);
      setTelemetry(snap);
      if (snap.backendKeychains !== null) {
        setKeychainCount(snap.backendKeychains);
      }
    } finally {
      setProbing(false);
    }
  }, [verifiedAdminPin]);

  // Live mission clock & auto telemetry probe while unlocked
  useEffect(() => {
    if (!isOpen) return;

    const clockInterval = setInterval(() => {
      setClockText(new Date().toLocaleTimeString('es-AR', { hour12: false }));
    }, 1000);

    return () => clearInterval(clockInterval);
  }, [isOpen]);

  const loadColegioInboxStatus = useCallback(async (pin: string) => {
    if (!pin) return;
    try {
      const res = await fetch('/api/pharmacies/colegio-inbox', {
        headers: getAdminAuthHeaders(pin)
      });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok || !ct.includes('application/json')) return;
      const data = await res.json();
      if (data && data.success) {
        setColegioInbox({
          configured: Boolean(data.configured),
          maskedEmail: String(data.maskedEmail || ''),
          webhookConfigured: Boolean(data.webhookConfigured),
          checking: Boolean(data.checking),
          lastCheckedAt: data.lastCheckedAt || null,
          lastError: data.lastError || null,
          draft: data.draft || null
        });
      }
    } catch {
      // silent background check
    }
  }, []);

  const handleCheckYahooInbox = async (forceReparse = false) => {
    if (!verifiedAdminPin) return;
    setCheckingYahoo(true);
    setYahooNotice('');
    playChirp('click');
    try {
      const res = await fetch('/api/pharmacies/colegio-inbox/check', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(verifiedAdminPin)
        },
        body: JSON.stringify({ forceReparse })
      });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!ct.includes('application/json')) {
        setYahooNotice(
          'La función de revisión Yahoo aún no respondió JSON en este entorno. Publicá los últimos cambios en Netlify o usá "Abrir Importador Manual".'
        );
        return;
      }
      const data = await res.json().catch(() => null);
      if (data) {
        setColegioInbox((prev) => ({
          configured: Boolean(data.configured ?? prev?.configured),
          maskedEmail: String(data.maskedEmail ?? prev?.maskedEmail ?? ''),
          webhookConfigured: Boolean(prev?.webhookConfigured),
          checking: false,
          lastCheckedAt: data.lastCheckedAt ?? prev?.lastCheckedAt ?? null,
          lastError: data.error || data.lastError || null,
          draft: data.draft ?? prev?.draft ?? null
        }));
        if (data.error || data.lastError) {
          setYahooNotice(String(data.error || data.lastError));
        } else if (data.foundNew) {
          playChirp('success');
          setYahooNotice('Se detectó una nueva circular del Colegio Farmacéutico en Yahoo Mail y quedó lista para revisar.');
        } else {
          setYahooNotice('Bandeja de Yahoo revisada: no hay circulares nuevas sin procesar.');
        }
      } else {
        setYahooNotice('No se pudo leer la respuesta de Yahoo Mail.');
      }
    } catch {
      setYahooNotice('No se pudo consultar la bandeja de Yahoo Mail en este momento.');
    } finally {
      setCheckingYahoo(false);
    }
  };

  const handleResolveInboxDraft = async (status: 'applied' | 'dismissed') => {
    if (!verifiedAdminPin) return;
    setResolvingDraft(true);
    try {
      const res = await fetch('/api/pharmacies/colegio-inbox/resolve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(verifiedAdminPin)
        },
        body: JSON.stringify({ status })
      });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!ct.includes('application/json')) return;
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setColegioInbox((prev) =>
          prev
            ? {
                ...prev,
                draft: data.draft || (prev.draft ? { ...prev.draft, status } : null)
              }
            : prev
        );
        if (status === 'dismissed') {
          setYahooNotice('Aviso descartado. Podés seguir usando el importador manual en cualquier momento.');
        } else {
          setYahooNotice('Turnos publicados y sincronizados desde la circular detectada.');
        }
      }
    } catch {
      // silent fallback
    } finally {
      setResolvingDraft(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !isUnlocked) return;

    runTelemetryProbe(false);
    loadColegioInboxStatus(verifiedAdminPin);
    setLogs(getSystemLogs());
    loadSubscribers(verifiedAdminPin)
      .then((res) => {
        const overdue = res.subscribers.filter((s) => isSubscriberOverdue(s)).length;
        setSubscriberCounts({ total: res.subscribers.length, overdue });
      })
      .catch(() => {});

    const handleLogAdded = () => setLogs(getSystemLogs());
    const handleLogsCleared = () => setLogs([]);
    window.addEventListener('vortex_system_log_added', handleLogAdded);
    window.addEventListener('vortex_system_logs_cleared', handleLogsCleared);

    let probeTimer: ReturnType<typeof setInterval> | undefined;
    if (autoProbe) {
      probeTimer = setInterval(() => {
        runTelemetryProbe(false);
      }, 15000);
    }

    return () => {
      window.removeEventListener('vortex_system_log_added', handleLogAdded);
      window.removeEventListener('vortex_system_logs_cleared', handleLogsCleared);
      if (probeTimer) clearInterval(probeTimer);
    };
  }, [isOpen, isUnlocked, autoProbe, runTelemetryProbe, verifiedAdminPin, loadColegioInboxStatus]);

  useEffect(() => {
    if (!isOpen || !isUnlocked || !verifiedAdminPin) return;
    let active = true;
    fetch('/api/system/admin-config', {
      headers: getAdminAuthHeaders(verifiedAdminPin)
    })
      .then(async (res) => {
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok || !ct.includes('application/json')) return null;
        return res.json();
      })
      .then((data) => {
        if (!active || !data?.success) return;
        const plain =
          typeof data.activationCodePlain === 'string' && data.activationCodePlain.trim()
            ? data.activationCodePlain.trim().toUpperCase()
            : '';
        if (plain) {
          setCachedAdminActivationCode(plain);
          setActivationCodeInput((prev) => (activationCodeDirty ? prev : plain));
          setHasCloudCustomCodeMismatch(false);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, isUnlocked, verifiedAdminPin, activationCodeDirty]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;

    fetchSystemConfig().then(async (cfg) => {
      if (!active) return;
      setConfig(cfg);
      if (onConfigSaved) onConfigSaved(cfg);

      // Check local cached plaintext against cloud hash
      let matchedPlain = false;
      if (cfg.activationCodeHash) {
        try {
          const currentPlain = sanitizePlainActivationCode(getCachedAdminActivationCode() || DEFAULT_ACTIVATION_CODE);
          const currentHash = await hashActivationCode(currentPlain);
          matchedPlain = currentHash === cfg.activationCodeHash;
          if (active) setHasCloudCustomCodeMismatch(!matchedPlain);
        } catch {
          if (active) setHasCloudCustomCodeMismatch(false);
        }
      }

      // If connected as Google Admin, pull (or migrate) the authoritative plaintext code & authorized devices from Firestore
      if (isAdmin) {
        const [cloudPlain, syncedDevices] = await Promise.all([
          syncAdminActivationCodeFromCloud(cfg.activationCodeHash),
          syncAuthorizedDevicesFromCloud()
        ]);
        if (active && Array.isArray(syncedDevices)) {
          setAuthorizedDevices(syncedDevices);
        }
        if (active && cloudPlain && !activationCodeDirty) {
          setActivationCodeInput(cloudPlain);
          if (cfg.activationCodeHash) {
            try {
              const cloudHash = await hashActivationCode(cloudPlain);
              setHasCloudCustomCodeMismatch(cloudHash !== cfg.activationCodeHash);
            } catch {
              setHasCloudCustomCodeMismatch(false);
            }
          } else {
            setHasCloudCustomCodeMismatch(false);
          }
        }
      }
    });

    fetch('/api/records/all')
      .then((res) => {
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        return res.ok && ct.includes('application/json') ? res.json() : null;
      })
      .then((data) => {
        if (active && data && typeof data.count === 'number') {
          setKeychainCount(data.count || 1);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [isOpen, isAdmin]);

  const errorLogCount = useMemo(
    () => logs.filter((l) => l.level === 'error').length,
    [logs]
  );

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return logs.filter((entry) => {
      if (logFilter === 'errors' && entry.level === 'info') return false;
      if (logFilter === 'gps' && entry.category !== 'gps') return false;
      if (logFilter === 'sync' && entry.category !== 'sync' && entry.category !== 'firestore') {
        return false;
      }
      if (
        logFilter === 'api' &&
        entry.category !== 'api' &&
        entry.category !== 'gemini' &&
        entry.category !== 'firestore'
      ) {
        return false;
      }
      if (q) {
        const hay = `${entry.source} ${entry.category} ${entry.message} ${entry.detail || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, logFilter, logSearch]);

  if (!isOpen) return null;

  const handleCloseModal = () => {
    setPinInput('');
    setPinError('');
    setVerifiedAdminPin('');
    setPendingAdminPin('');
    setShowUnlockPin(false);
    setShowConfigPin(false);
    setShowRecoveryMode(false);
    setRecoveryIdentity('');
    setRecoveryNewPin('');
    setShowRecoveryPin(false);
    setRecoveryError('');
    setRecoverySuccess('');
    setSuccessMessage('');
    setSaveError('');
    setYahooNotice('');
    setUseDraftForImporter(false);
    setColegioInbox(null);
    setIsUnlocked(false);
    setVerifiedAdminPin('');
    clearAdminSessionToken();
    onClose();
  };

  const strictLockActive = config.strictDeviceAccess !== false;
  const hasRegisteredDevices = (config.authorizedDeviceHashes?.length || 0) > 0;
  const isCurrentDeviceAuthorized = isDeviceAuthorizedInConfig(config, localDeviceHash);
  const canAttemptPinUnlock =
    !strictLockActive || !hasRegisteredDevices || isAdmin || isCurrentDeviceAuthorized;

  const persistDevicesUpdate = async (
    nextDevices: AuthorizedDeviceEntry[],
    nextStrict = config.strictDeviceAccess !== false,
    pinOverride?: string
  ) => {
    setSavingDevices(true);
    setDeviceSectionFeedback(null);
    try {
      const res = await saveAuthorizedDevicesList(
        nextDevices,
        pinOverride || verifiedAdminPin,
        nextStrict
      );
      setAuthorizedDevices(res.devices);
      setConfig(res.config);
      if (onConfigSaved) onConfigSaved(res.config);
      if (res.syncedToCloud) {
        playChirp('success');
        setDeviceSectionFeedback({
          kind: 'ok',
          text: 'Lista de equipos autorizados guardada y sincronizada en la nube.'
        });
      } else {
        setDeviceSectionFeedback({
          kind: 'warn',
          text:
            res.error ||
            'Guardado localmente. Conectá Google Admin (omlupa@gmail.com) para aplicarlo en todos los celulares y PCs.'
        });
      }
      return res;
    } catch {
      setDeviceSectionFeedback({
        kind: 'err',
        text: 'No se pudo actualizar la lista de equipos autorizados.'
      });
      return null;
    } finally {
      setSavingDevices(false);
    }
  };

  const handleAuthorizeCurrentDevice = async (customPin?: string) => {
    const hash = localDeviceHash || (await getCurrentDeviceHash());
    if (!hash) return;
    setLocalDeviceHash(hash);
    if (authorizedDevices.some((d) => d.hash === hash)) {
      const hashes = config.authorizedDeviceHashes || [];
      if (hashes.includes(hash)) return;
    }
    const existingWithoutSame = authorizedDevices.filter((d) => d.hash !== hash);
    const entry: AuthorizedDeviceEntry = {
      code: localDeviceCode,
      hash,
      label: localDeviceInfo.suggestedLabel,
      deviceType: localDeviceInfo.deviceType,
      addedAt: new Date().toISOString()
    };
    await persistDevicesUpdate([entry, ...existingWithoutSame], true, customPin);
  };

  const handleAddDeviceByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const normCode = normalizeDeviceCode(newDeviceCodeInput);
    const label = newDeviceLabelInput.trim().slice(0, 80);
    if (!normCode || normCode.length < 6) {
      setDeviceSectionFeedback({
        kind: 'err',
        text: 'Ingresá el Código de Equipo válido que aparece en la otra PC o celular (ej: VX-7F2A-91C4).'
      });
      return;
    }
    if (!label) {
      setDeviceSectionFeedback({
        kind: 'err',
        text: 'Escribí un nombre para identificar ese equipo (ej: PC Consultorio o Celular Nuevo).'
      });
      return;
    }
    const hash = await hashDeviceCode(normCode);
    if (!hash) {
      setDeviceSectionFeedback({ kind: 'err', text: 'No se pudo procesar el código del equipo.' });
      return;
    }
    const existingFiltered = authorizedDevices.filter((d) => d.hash !== hash);
    const entry: AuthorizedDeviceEntry = {
      code: normCode,
      hash,
      label,
      deviceType: newDeviceTypeInput,
      addedAt: new Date().toISOString()
    };
    const res = await persistDevicesUpdate([entry, ...existingFiltered], config.strictDeviceAccess !== false);
    if (res?.ok) {
      setNewDeviceCodeInput('');
      setNewDeviceLabelInput('');
    }
  };

  const handleRevokeDevice = async (hashToRemove: string) => {
    playChirp('click');
    const remaining = authorizedDevices.filter((d) => d.hash !== hashToRemove);
    await persistDevicesUpdate(remaining, config.strictDeviceAccess !== false);
  };

  const handleGenerateDevicePassLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = passDeviceLabelInput.trim().slice(0, 80) || (passDeviceTypeInput === 'pc' ? 'PC Designada' : 'Celular Designado');
    const code = generateNewDeviceCode();
    const hash = await hashDeviceCode(code);
    if (!hash) {
      setDeviceSectionFeedback({ kind: 'err', text: 'No se pudo generar el pase seguro.' });
      return;
    }

    const entry: AuthorizedDeviceEntry = {
      code,
      hash,
      label,
      deviceType: passDeviceTypeInput,
      addedAt: new Date().toISOString()
    };
    const existingFiltered = authorizedDevices.filter((d) => d.hash !== hash);
    const res = await persistDevicesUpdate(
      [entry, ...existingFiltered],
      config.strictDeviceAccess !== false
    );

    if (res) {
      const baseUrl =
        config.customDomain && config.customDomain.trim().startsWith('http')
          ? config.customDomain.trim().replace(/\/+$/, '')
          : typeof window !== 'undefined' &&
              window.location.origin.startsWith('http') &&
              !window.location.origin.includes('aistudio.google.com')
            ? window.location.origin
            : getEffectiveOrigin();
      const url = `${baseUrl}/?equipo_clave=${encodeURIComponent(code)}`;
      setGeneratedPassLink({ label, code, url });
      setCopiedPassLink(false);
      setPassDeviceLabelInput('');
    }
  };

  const handleRefreshDeviceAuthCheck = async () => {
    setCheckingDeviceAuth(true);
    setDeviceGateNotice('');
    playChirp('click');
    try {
      const latest = await fetchSystemConfig();
      setConfig(latest);
      if (onConfigSaved) onConfigSaved(latest);
      const hash = localDeviceHash || (await getCurrentDeviceHash());
      if (isDeviceAuthorizedInConfig(latest, hash)) {
        playChirp('success');
        setDeviceGateNotice('¡Equipo autorizado! Ingresá tu clave PIN para continuar.');
      } else {
        setDeviceGateNotice(
          `El código ${localDeviceCode} todavía no figura autorizado. Pedí o agregalo desde tu equipo principal, o verificá con Google Admin.`
        );
      }
    } finally {
      setCheckingDeviceAuth(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAttemptPinUnlock) {
      setPinError('Este dispositivo no está autorizado para acceder a Control de Misión.');
      return;
    }
    const cleaned = pinInput.trim();
    if (!cleaned) {
      setPinError('Ingresá tu clave PIN de administrador.');
      return;
    }

    setVerifyingPin(true);
    setPinError('');
    try {
      const result = await verifyAdminPin(cleaned);
      if (result.valid) {
        setVerifiedAdminPin(cleaned);
        setPendingAdminPin(cleaned);
        if (result.activationCodePlain) {
          setActivationCodeInput(result.activationCodePlain);
          setActivationCodeDirty(false);
          setHasCloudCustomCodeMismatch(false);
        }
        if (isAdmin && autoAuthorizeCurrentDevice && !isCurrentDeviceAuthorized) {
          void handleAuthorizeCurrentDevice(cleaned);
        }
        setIsUnlocked(true);
        setPinInput('');
        setShowUnlockPin(false);
        playChirp('success');
        logSystemEvent({
          level: 'info',
          category: 'auth',
          source: 'Control de Misión',
          message: `Acceso concedido al panel (${isAdmin ? user?.email : `Equipo ${localDeviceCode}`})`
        });
        onUnlocked?.();
      } else {
        setPinError(
          result.error || 'PIN incorrecto. Tocá el ojo para verificar lo que escribiste o usá "¿Olvidaste tu clave?".'
        );
        logSystemEvent({
          level: 'warn',
          category: 'auth',
          source: 'Control de Misión',
          message: 'Intento fallido de acceso con PIN administrativo'
        });
        playChirp('click');
      }
    } finally {
      setVerifyingPin(false);
    }
  };

  const handleRecoverPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryError('');
    setRecoverySuccess('');

    const cleanIdentity = recoveryIdentity.trim().toLowerCase();
    const verifiedAdminEmail = isAdmin ? (user?.email || 'omlupa@gmail.com') : null;
    if (!cleanIdentity && !verifiedAdminEmail) {
      setRecoveryError('Ingresá tu correo/WhatsApp de administrador o conectate con Google Admin.');
      return;
    }

    setRecovering(true);
    playChirp('click');

    try {
      const res = await recoverAdminPin({
        identity: recoveryIdentity.trim(),
        newPin: recoveryNewPin.trim(),
        verifiedAdminEmail
      });

      if (!res.ok || !res.config) {
        setRecoveryError(res.error || 'No se pudo verificar la identidad del administrador.');
        return;
      }

      const nextPin = String(res.adminPin || '1234');
      setConfig(res.config);
      if (onConfigSaved) onConfigSaved(res.config);
      playChirp('success');
      setRecoverySuccess(`Clave PIN restablecida correctamente a: ${nextPin}. Ingresando al panel…`);

      setTimeout(() => {
        setVerifiedAdminPin(nextPin);
        setPendingAdminPin(nextPin);
        setShowRecoveryMode(false);
        setRecoveryIdentity('');
        setRecoveryNewPin('');
        setRecoverySuccess('');
        setIsUnlocked(true);
        onUnlocked?.();
      }, 1100);
    } catch {
      setRecoveryError('Sin conexión con el servidor. Intentá verificando con Google Admin.');
    } finally {
      setRecovering(false);
    }
  };

  const handleChange = (field: keyof SystemConfig, value: unknown) => {
    setConfig((prev) => ({
      ...prev,
      [field]: value
    }));
  };

  const handleQuickFeeSelect = (amount: number) => {
    playChirp('click');
    setConfig((prev) => ({
      ...prev,
      monthlyFee: amount
    }));
  };

  const handleSaveActivationCode = async (overrideCode?: string): Promise<boolean> => {
    const cleaned = sanitizePlainActivationCode(overrideCode ?? activationCodeInput);
    if (cleaned.length < 3) {
      setActivationCodeFeedback({
        kind: 'error',
        text: 'El Código de Alta debe tener al menos 3 letras o números válidos.'
      });
      return false;
    }

    setSavingActivationCode(true);
    setActivationCodeFeedback(null);
    playChirp('click');

    try {
      setCachedAdminActivationCode(cleaned);
      setActivationCodeInput(cleaned);
      const activationHash = await hashActivationCode(cleaned);

      const result = await saveSystemConfig(
        {
          ...config,
          activationCodeHash: activationHash,
          activationCodePlain: cleaned
        },
        verifiedAdminPin
      );

      setConfig(result.config);
      if (onConfigSaved) onConfigSaved(result.config);

      if (result.ok) {
        setActivationCodeDirty(false);
        setHasCloudCustomCodeMismatch(false);
        if (result.syncedToCloud) {
          playChirp('success');
          setActivationCodeFeedback({
            kind: 'success',
            text: `Código "${cleaned}" guardado y publicado en la nube para todos los dispositivos.`
          });
        } else {
          setActivationCodeFeedback({
            kind: 'warning',
            text: `Código "${cleaned}" guardado en este equipo/servidor. Conectá Google Admin abajo para publicarlo también en Netlify.`
          });
        }
        return true;
      }

      setActivationCodeFeedback({
        kind: 'error',
        text: result.error || 'No se pudo guardar el nuevo código de alta.'
      });
      return false;
    } catch {
      setActivationCodeFeedback({
        kind: 'error',
        text: 'Error al guardar el Código de Alta.'
      });
      return false;
    } finally {
      setSavingActivationCode(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError('');
    setSaveWarning('');
    setSuccessMessage('');
    playChirp('click');

    const cleanedPendingPin = pendingAdminPin.trim();
    if (cleanedPendingPin && cleanedPendingPin.length < 4) {
      setSaveError('La clave PIN de administrador debe tener al menos 4 caracteres.');
      setSaving(false);
      return;
    }

    try {
      const nextPin = cleanedPendingPin || verifiedAdminPin || '1234';
      const cleanedActivation = sanitizePlainActivationCode(activationCodeInput || DEFAULT_ACTIVATION_CODE);
      const shouldUpdateActivation = activationCodeDirty && cleanedActivation.length >= 3;
      const activationHash = shouldUpdateActivation
        ? await hashActivationCode(cleanedActivation)
        : config.activationCodeHash || (await hashActivationCode(cleanedActivation));

      if (shouldUpdateActivation) {
        setCachedAdminActivationCode(cleanedActivation);
      }

      const result = await saveSystemConfig(
        {
          ...config,
          activationCodeHash: activationHash,
          ...(shouldUpdateActivation ? { activationCodePlain: cleanedActivation } : {}),
          newAdminPin: nextPin
        },
        verifiedAdminPin
      );
      setConfig(result.config);
      if (onConfigSaved) onConfigSaved(result.config);

      if (result.ok) {
        setVerifiedAdminPin(nextPin);
        setPendingAdminPin(nextPin);
        if (shouldUpdateActivation) {
          setActivationCodeDirty(false);
          setHasCloudCustomCodeMismatch(false);
          setActivationCodeFeedback(null);
        }
        if (result.syncedToCloud) {
          setSuccessMessage('Configuración guardada y sincronizada en Firestore para todos los dispositivos.');
        } else {
          setSaveWarning(
            result.error
              ? `Guardado solo localmente. ${result.error}`
              : 'Guardado localmente. Conectá Google Admin para publicarlo en Netlify y otros celulares.'
          );
        }
        playChirp('success');
        runTelemetryProbe(false);
      } else {
        setSaveError(result.error || 'No se pudo sincronizar con el servidor.');
      }
    } catch {
      setSaveError('Error al guardar en el servidor.');
    } finally {
      setSaving(false);
    }
  };

  const handleBroadcastPush = async () => {
    if (!pushTitle.trim()) return;
    setBroadcastingPush(true);
    playChirp('click');
    try {
      await triggerPushNotification({
        type: pushType,
        title: pushTitle.trim(),
        body: pushBody.trim() || 'Aviso de Vortex ID Punta Alta',
        urgent: pushType === 'emergency',
        adminPin: verifiedAdminPin
      });

      if (pushType === 'weather') {
        setAdminWeatherOverride({
          alertLevel: 'naranja',
          alertTitle: pushTitle.trim(),
          alertDetail: pushBody.trim(),
          source: 'Comunicado Oficial Defensa Civil Coronel Rosales'
        });
      }

      logSystemEvent({
        level: 'info',
        category: 'api',
        source: 'Difusión Push',
        message: `Alerta transmitida (${pushType}): ${pushTitle.trim()}`
      });

      playChirp('success');
      setPushBroadcastMsg('Alerta transmitida correctamente a los dispositivos suscriptos.');
      setTimeout(() => setPushBroadcastMsg(''), 4500);
    } catch {
      logSystemEvent({
        level: 'error',
        category: 'api',
        source: 'Difusión Push',
        message: 'Error al transmitir alerta push a la red'
      });
      setPushBroadcastMsg('Error al transmitir alerta.');
    } finally {
      setBroadcastingPush(false);
    }
  };

  const handleResetWeatherToLive = () => {
    playChirp('click');
    setAdminWeatherOverride(null);
    setPushBroadcastMsg('Clima restablecido a detección meteorológica en vivo (Open-Meteo / SMN).');
    setTimeout(() => setPushBroadcastMsg(''), 4500);
  };

  const handleCopyAlias = () => {
    playChirp('click');
    navigator.clipboard.writeText(config.paymentAlias || 'vortex.id.auxilio');
    setCopiedAlias(true);
    setTimeout(() => setCopiedAlias(false), 2000);
  };

  const handleCopyWhatsAppReply = async () => {
    playChirp('click');
    const codeToShare = (activationCodeInput || DEFAULT_ACTIVATION_CODE).trim().toUpperCase();
    if (activationCodeDirty) {
      await handleSaveActivationCode(codeToShare);
    }
    const msg =
      `¡Hola! Recibimos y verificamos tu comprobante de Membresía Vortex ID ✅\n\n` +
      `🔑 Tu *Código de Alta* es: *${codeToShare}*\n\n` +
      `Ingresalo en la app (abajo en "¿Ya tenés tu Código de Alta?") para desbloquear la carga de tu foto, grupo sanguíneo, alergias y descargar tu QR personal para pantalla bloqueada.`;
    navigator.clipboard.writeText(msg);
    setCopiedWhatsAppReply(true);
    setTimeout(() => setCopiedWhatsAppReply(false), 2500);
  };

  const handleCopyBonifiedWhatsAppReply = async () => {
    playChirp('click');
    const codeToShare = (activationCodeInput || DEFAULT_ACTIVATION_CODE).trim().toUpperCase();
    if (activationCodeDirty) {
      await handleSaveActivationCode(codeToShare);
    }
    const msg =
      `¡Hola! Te regalamos una *Suscripción 100% Bonificada ($0)* en Vortex ID Punta Alta 🎁✅\n\n` +
      `🔑 Tu *Código de Alta sin cargo* es: *${codeToShare}*\n\n` +
      `Ingresalo en la app para desbloquear gratis la carga de tu foto, grupo sanguíneo, alergias y descargar tu QR personal para pantalla bloqueada.`;
    navigator.clipboard.writeText(msg);
    setCopiedBonifiedReply(true);
    setTimeout(() => setCopiedBonifiedReply(false), 2500);
  };

  const handleRunGpsDiagnostic = () => {
    if (!('geolocation' in navigator)) {
      logSystemEvent({
        level: 'error',
        category: 'gps',
        source: 'Diagnóstico GPS',
        message: 'API navigator.geolocation no disponible en este navegador'
      });
      return;
    }
    setTestingGps(true);
    playChirp('click');
    const start = performance.now();
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const ms = Math.round(performance.now() - start);
        const acc = Math.round(pos.coords.accuracy || 0);
        logSystemEvent({
          level: 'info',
          category: 'gps',
          source: 'Diagnóstico GPS',
          message: `Fijación GPS verificada en ${ms} ms (precisión ±${acc} m)`,
          detail: `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`
        });
        setTestingGps(false);
        runTelemetryProbe(false);
      },
      (err) => {
        logSystemEvent({
          level: 'error',
          category: 'gps',
          source: 'Diagnóstico GPS',
          message: `Fallo en prueba manual de GPS (código ${err.code})`,
          detail: err.message
        });
        setTestingGps(false);
        runTelemetryProbe(false);
      },
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 0 }
    );
  };

  const handleExportLogs = () => {
    const content = formatLogsAsText(logs);
    const blob = new Blob([content || 'Sin eventos registrados.\n'], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vortex_id_logs_${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    playChirp('click');
  };

  const handleCopyLogs = () => {
    navigator.clipboard.writeText(formatLogsAsText(filteredLogs));
    setCopiedLogs(true);
    setTimeout(() => setCopiedLogs(false), 2000);
  };

  const firestoreNode = telemetry?.nodes.find((n) => n.id === 'firestore');
  const geminiNode = telemetry?.nodes.find((n) => n.id === 'gemini');
  const pendingColegioDraft = colegioInbox?.draft?.status === 'pending' ? colegioInbox.draft : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/70 dark:bg-[#03050A]/90 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Control de Misión · Vortex ID"
    >
      {/* LOCKED AUTH GATE OR RECOVERY VIEW */}
      {!isUnlocked ? (
        <div className="w-full max-w-md bg-slate-50 dark:bg-[#060911] border border-slate-200 dark:border-[#1C2A45] rounded-2xl shadow-2xl my-auto text-slate-900 dark:text-slate-100 overflow-hidden">
          <div className="px-5 py-3.5 bg-white dark:bg-[#090E1A] border-b border-slate-200 dark:border-[#1C2A45] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold font-heading tracking-wide text-slate-900 dark:text-white truncate">
                Control de Misión · Vortex ID
              </h2>
              <p className="text-[11px] font-mono text-slate-600 dark:text-slate-400 truncate">
                Acceso administrativo restringido
              </p>
            </div>
            <button
              type="button"
              onClick={handleCloseModal}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/80 text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white transition-colors"
              aria-label="Cerrar panel de control"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-5">
            {!canAttemptPinUnlock ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-500/60 space-y-2">
                  <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 text-xs font-bold uppercase tracking-wider">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>Dispositivo no autorizado</span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                    Control de Misión está restringido únicamente al <strong>celular y la PC autorizados</strong> del administrador. En este equipo no está habilitado el ingreso con PIN.
                  </p>
                </div>

                {/* Device Pairing Code for designating a PC without signing into Gmail there */}
                <div className="p-3.5 rounded-xl bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      Código de este equipo ({localDeviceInfo.suggestedLabel}):
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(localDeviceCode).then(() => {
                          setCopiedDeviceCode(true);
                          playChirp('click');
                          setTimeout(() => setCopiedDeviceCode(false), 2000);
                        });
                      }}
                      className="text-[11px] font-semibold text-sky-700 dark:text-cyan-300 flex items-center gap-1 hover:underline"
                    >
                      {copiedDeviceCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedDeviceCode ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>

                  <div className="py-2 px-3 rounded-lg bg-slate-100 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-center font-mono font-black text-base tracking-widest text-sky-700 dark:text-cyan-300 select-all">
                    {localDeviceCode}
                  </div>

                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                    Si querés designar esta PC sin abrir tu Gmail acá, cargá este código desde tu equipo principal en <em>Equipos Autorizados</em> y tocá verificar:
                  </p>

                  <button
                    type="button"
                    disabled={checkingDeviceAuth}
                    onClick={handleRefreshDeviceAuthCheck}
                    className="w-full py-2 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#08132c] dark:hover:bg-[#10224a] border border-slate-300 dark:border-[#1C2A45] text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-1.5 transition"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingDeviceAuth ? 'animate-spin' : ''}`} />
                    <span>{checkingDeviceAuth ? 'Verificando…' : 'Ya me autorizaron · Verificar'}</span>
                  </button>
                </div>

                {deviceGateNotice && (
                  <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-500/50 rounded-lg px-3 py-2">
                    {deviceGateNotice}
                  </p>
                )}

                {/* Google Admin Verification for changed phone / SIM / personal PC */}
                <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-300 dark:border-sky-500/50 space-y-2.5">
                  <p className="text-xs text-sky-900 dark:text-sky-100 leading-snug">
                    <strong>¿Cambiaste de celular o número, o sos el administrador?</strong> Verificá tu cuenta Google Admin para habilitar este nuevo equipo al instante:
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      signInWithGoogle().catch(() => {});
                    }}
                    className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow flex items-center justify-center gap-2 transition active:scale-95"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>Verificar con Google Admin (omlupa@gmail.com)</span>
                  </button>
                </div>
              </div>
            ) : !showRecoveryMode ? (
              <form onSubmit={handleUnlock} className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 text-xs font-semibold">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>Verificación de Operador</span>
                  </div>
                  {isCurrentDeviceAuthorized ? (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 border border-emerald-400/50 text-emerald-800 dark:text-emerald-300">
                      Equipo Autorizado
                    </span>
                  ) : isAdmin ? (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-950/70 border border-sky-400/50 text-sky-800 dark:text-sky-300">
                      Google Admin
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Ingresá el PIN maestro para abrir telemetría de servidores, consola de errores, cuotas de membresía y difusión comunitaria.
                </p>

                {isAdmin && !isCurrentDeviceAuthorized && (
                  <label className="flex items-start gap-2 p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-500/40 text-[11px] text-emerald-900 dark:text-emerald-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoAuthorizeCurrentDevice}
                      onChange={(e) => setAutoAuthorizeCurrentDevice(e.target.checked)}
                      className="mt-0.5 rounded border-emerald-500 text-emerald-600"
                    />
                    <span>
                      Autorizar automáticamente este equipo (<strong>{localDeviceInfo.suggestedLabel} · {localDeviceCode}</strong>) como dispositivo habilitado.
                    </span>
                  </label>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    PIN de Administrador {!config.hasCustomPin ? '(Por defecto: 1234)' : ''}
                  </label>
                  <div className="relative">
                    <input
                      type={showUnlockPin ? 'text' : 'password'}
                      inputMode="numeric"
                      maxLength={8}
                      value={pinInput}
                      onChange={(e) => {
                        setPinInput(e.target.value);
                        if (pinError) setPinError('');
                      }}
                      placeholder="••••"
                      className="w-full py-2.5 pl-11 pr-11 rounded-lg bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] text-lg text-slate-900 dark:text-white font-mono tracking-widest text-center focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => setShowUnlockPin((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:text-sky-800 dark:hover:text-cyan-300 transition-colors"
                      aria-label={showUnlockPin ? 'Ocultar clave' : 'Visualizar clave'}
                    >
                      {showUnlockPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {pinError && <p className="text-xs text-rose-700 dark:text-rose-400 font-medium mt-1.5">{pinError}</p>}
                </div>

                <button
                  type="submit"
                  disabled={verifyingPin}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <Unlock className="w-4 h-4" />
                  <span>{verifyingPin ? 'Verificando PIN…' : 'Desbloquear Control de Misión'}</span>
                </button>

                <div className="pt-1 flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      playChirp('click');
                      setPinError('');
                      setShowRecoveryMode(true);
                    }}
                    className="text-xs text-sky-700 dark:text-cyan-400 hover:text-sky-800 dark:hover:text-cyan-300 font-medium flex items-center gap-1.5 underline underline-offset-4 transition-colors"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>¿Olvidaste tu clave? Recuperar o restablecer PIN</span>
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleRecoverPin} className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sky-700 dark:text-cyan-400 font-semibold text-sm">
                    <KeyRound className="w-4 h-4 shrink-0" />
                    <span>Recuperar Clave de Administrador</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowRecoveryMode(false);
                      setRecoveryError('');
                      setRecoverySuccess('');
                    }}
                    className="text-xs text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Volver</span>
                  </button>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Verificá tu identidad con Google Admin o con tu correo/WhatsApp registrado para definir un nuevo PIN (vacío restablece a <code className="text-amber-700 dark:text-amber-400">1234</code>).
                </p>

                <div className="p-3 rounded-lg bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] flex items-center justify-between gap-2 flex-wrap">
                  {isAdmin ? (
                    <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>Google Admin verificado ({user?.email})</span>
                    </span>
                  ) : (
                    <>
                      <span className="text-[11px] text-slate-700 dark:text-slate-300">
                        Verificación rápida con Google Admin:
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          signInWithGoogle().catch(() => {});
                        }}
                        className="px-3 py-1.5 rounded-md bg-white text-slate-950 font-semibold text-xs hover:bg-slate-200 transition shrink-0"
                      >
                        Verificar Google Admin
                      </button>
                    </>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Correo de administrador o WhatsApp registrado
                  </label>
                  <input
                    type="text"
                    value={recoveryIdentity}
                    onChange={(e) => {
                      setRecoveryIdentity(e.target.value);
                      if (recoveryError) setRecoveryError('');
                    }}
                    placeholder={isAdmin ? (user?.email || 'omlupa@gmail.com') : 'Ej: tu@correo.com o 2932420000'}
                    className="w-full py-2.5 px-3 rounded-lg bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                    autoFocus
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nueva Clave PIN (4 a 8 caracteres)
                  </label>
                  <div className="relative">
                    <input
                      type={showRecoveryPin ? 'text' : 'password'}
                      inputMode="numeric"
                      maxLength={8}
                      value={recoveryNewPin}
                      onChange={(e) => {
                        setRecoveryNewPin(e.target.value);
                        if (recoveryError) setRecoveryError('');
                      }}
                      placeholder="Vacío = restablecer a 1234"
                      className="w-full py-2.5 pl-3 pr-10 rounded-lg bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRecoveryPin((prev) => !prev)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:text-sky-800 dark:hover:text-cyan-300"
                      aria-label={showRecoveryPin ? 'Ocultar nueva clave' : 'Ver nueva clave'}
                    >
                      {showRecoveryPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {recoveryError && (
                  <p className="text-xs text-rose-700 dark:text-rose-400 font-medium bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-500/40 rounded-lg p-2.5">
                    {recoveryError}
                  </p>
                )}

                {recoverySuccess && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-500/40 rounded-lg p-2.5">
                    {recoverySuccess}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={recovering}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{recovering ? 'Verificando identidad…' : 'Restablecer Clave y Entrar'}</span>
                </button>
              </form>
            )}
          </div>
        </div>
      ) : (
        /* UNLOCKED: MODULAR NASA MISSION CONTROL WORKSPACE */
        <form
          onSubmit={handleSave}
          className="w-full max-w-5xl bg-slate-50 dark:bg-[#060911] border border-slate-200 dark:border-[#1C2A45] rounded-2xl shadow-2xl text-slate-900 dark:text-slate-100 overflow-hidden flex flex-col max-h-[92vh]"
        >
          {/* 1. Top Telemetry Ribbon */}
          <div className="px-4 py-2.5 bg-white dark:bg-[#090E1A] border-b border-slate-200 dark:border-[#1C2A45] flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <Activity className="w-4 h-4 text-sky-700 dark:text-cyan-400 shrink-0" aria-hidden="true" />
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                <h2 className="text-base sm:text-lg font-bold font-heading tracking-wide text-slate-900 dark:text-white whitespace-nowrap">
                  Control de Misión · Vortex ID
                </h2>
                <span className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
                  Punta Alta · {clockText}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => runTelemetryProbe(true)}
                disabled={probing}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#0E1627] hover:bg-slate-100 dark:hover:bg-[#15223B] border border-slate-200 dark:border-[#1C2A45] text-xs font-medium text-sky-700 dark:text-cyan-300 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${probing ? 'animate-spin' : ''}`} />
                <span>{probing ? 'Sondeando…' : 'Sondear API'}</span>
              </button>
              <button
                type="button"
                onClick={handleCloseModal}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/80 text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white transition-colors"
                aria-label="Cerrar panel de control"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* 2. Asymmetric Split Console */}
          <div className="grid grid-cols-1 grid-rows-[auto_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:grid-cols-[248px_1fr] flex-1 min-h-0 overflow-hidden">
            {/* Left Modular Navigation & Live Instrument Readout */}
            <aside className="bg-white dark:bg-[#080D18] border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-[#1C2A45] p-3 lg:p-4 flex flex-col justify-between gap-4 shrink-0 max-h-[38vh] lg:max-h-none overflow-y-auto">
              <nav
                aria-label="Módulos del Control de Misión"
                className="flex flex-wrap lg:flex-col gap-1.5"
              >
                {[
                  { id: 'telemetria' as MissionModuleTab, label: 'Telemetría y Logs', icon: Terminal },
                  { id: 'suscriptores' as MissionModuleTab, label: 'Base de Suscriptores', icon: Users },
                  { id: 'membresia' as MissionModuleTab, label: 'Membresía y Alias', icon: CreditCard },
                  { id: 'operaciones' as MissionModuleTab, label: 'Turnos y Sponsors', icon: SlidersHorizontal },
                  { id: 'push' as MissionModuleTab, label: 'Difusión y Marca', icon: Radio }
                ].map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        playChirp('click');
                        setActiveModule(item.id);
                      }}
                      className={`px-3 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-between gap-2 transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-sky-100 dark:bg-cyan-500/15 border border-cyan-400/50 text-sky-800 dark:text-cyan-200'
                          : 'border border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#0E1627]'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-sky-700 dark:text-cyan-400' : 'text-slate-500'}`} />
                        <span>{item.label}</span>
                      </span>
                      {item.id === 'telemetria' && errorLogCount > 0 && (
                        <span className="font-mono tabular-nums text-[11px] text-rose-700 dark:text-rose-400 font-bold">
                          {errorLogCount}
                        </span>
                      )}
                      {item.id === 'suscriptores' && subscriberCounts.overdue > 0 && (
                        <span className="font-mono tabular-nums text-[11px] text-amber-700 dark:text-amber-400 font-bold">
                          {subscriberCounts.overdue}
                        </span>
                      )}
                      {item.id === 'operaciones' && pendingColegioDraft && (
                        <span className="font-mono tabular-nums text-[11px] text-emerald-700 dark:text-emerald-300 font-bold">
                          1
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              {/* Desktop Live Parameter Readouts (Unboxed Tabular Discipline) */}
              <div className="hidden lg:block pt-3 border-t border-slate-200 dark:border-[#1C2A45] space-y-2.5 text-xs">
                <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Resumen de Instrumentos
                </div>

                <div className="space-y-2 font-mono tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-400">Firestore</span>
                    <span className={firestoreNode ? getStatusVisual(firestoreNode.status).textClass : 'text-slate-600 dark:text-slate-400'}>
                      {firestoreNode
                        ? `${getStatusVisual(firestoreNode.status).glyph} ${firestoreNode.latencyMs !== null ? `${firestoreNode.latencyMs} ms` : firestoreNode.statusLabel}`
                        : '◌ —'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-400">Gemini API</span>
                    <span className={geminiNode ? getStatusVisual(geminiNode.status).textClass : 'text-slate-600 dark:text-slate-400'}>
                      {geminiNode
                        ? `${getStatusVisual(geminiNode.status).glyph} ${geminiNode.latencyMs !== null ? `${geminiNode.latencyMs} ms` : geminiNode.statusLabel}`
                        : '◌ —'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-400">Registro</span>
                    <span className={config.isMembershipRequired ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}>
                      {config.isMembershipRequired ? 'Bloqueo ON' : 'Prueba libre'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-400">Cuota</span>
                    <span className="text-slate-900 dark:text-white">{formatCurrency(config.monthlyFee)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-400">Suscriptores</span>
                    <span className="text-sky-700 dark:text-cyan-300">
                      {subscriberCounts.total}
                      {subscriberCounts.overdue > 0 ? ` (${subscriberCounts.overdue} debe)` : ''}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-400">Llaveros</span>
                    <span className="text-sky-700 dark:text-cyan-300">{keychainCount}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-400">Errores Log</span>
                    <span className={errorLogCount > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}>
                      {errorLogCount}
                    </span>
                  </div>
                </div>
              </div>
            </aside>

            {/* Main Viewport Stage */}
            <div
              ref={mainViewportRef}
              className="h-full min-h-0 overflow-y-auto p-4 sm:p-5 space-y-5 bg-slate-50 dark:bg-[#060911]"
            >
              {pendingColegioDraft && (
                <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-400/70 dark:border-emerald-500/50 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <BellRing className="w-5 h-5 text-emerald-700 dark:text-emerald-300 shrink-0 mt-0.5" />
                      <div className="space-y-1 min-w-0">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          Nueva circular del Colegio Farmacéutico lista para confirmar
                        </h3>
                        <p className="text-xs text-slate-700 dark:text-slate-200 break-words">
                          <span className="font-semibold">Asunto:</span> {pendingColegioDraft.subject}
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 font-mono tabular-nums break-words">
                          {pendingColegioDraft.sender} ·{' '}
                          {COLEGIO_MONTH_NAMES[pendingColegioDraft.detectedMonth - 1] || 'Mes'}{' '}
                          {pendingColegioDraft.detectedYear} · {pendingColegioDraft.matchedCount} días reconocidos
                        </p>
                        {pendingColegioDraft.attachmentNote && (
                          <p className="text-[11px] text-amber-800 dark:text-amber-200">
                            {pendingColegioDraft.attachmentNote}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          playChirp('click');
                          setUseDraftForImporter(true);
                          setIsDutyImporterOpen(true);
                        }}
                        className="min-h-[44px] py-2 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-colors flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>Revisar y Confirmar Turnos</span>
                      </button>
                      <button
                        type="button"
                        disabled={resolvingDraft}
                        onClick={() => handleResolveInboxDraft('dismissed')}
                        className="min-h-[44px] py-2 px-3 rounded-lg bg-white dark:bg-[#0E1627] hover:bg-slate-100 dark:hover:bg-[#15223B] border border-slate-200 dark:border-[#1C2A45] text-slate-700 dark:text-slate-300 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-50"
                      >
                        Descartar aviso
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* MODULE 1: TELEMETRÍA EN VIVO & CONSOLA DE LOGS */}
              {activeModule === 'telemetria' && (
                <div className="space-y-5">
                  {/* Live Server Telemetry Strip (scoped to Telemetría so other modules jump straight to top) */}
                  <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
                    {(telemetry?.nodes || [
                      {
                        id: 'firestore' as const,
                        name: 'Firebase Firestore',
                        status: 'checking' as ServiceHealthState,
                        statusLabel: 'Verificando…',
                        latencyMs: null,
                        detail: 'Midiendo enlace con base en la nube…',
                        endpoint: 'systemSettings/public',
                        checkedAt: ''
                      },
                      {
                        id: 'gemini' as const,
                        name: 'Google Gemini API',
                        status: 'checking' as ServiceHealthState,
                        statusLabel: 'Verificando…',
                        latencyMs: null,
                        detail: 'Consultando estado de endpoint…',
                        endpoint: 'generativelanguage.googleapis.com',
                        checkedAt: ''
                      },
                      {
                        id: 'backend' as const,
                        name: 'API Backend Express',
                        status: 'checking' as ServiceHealthState,
                        statusLabel: 'Verificando…',
                        latencyMs: null,
                        detail: 'Sondeando /api/telemetry/status…',
                        endpoint: '/api/telemetry/status',
                        checkedAt: ''
                      },
                      {
                        id: 'gps_sw' as const,
                        name: 'GPS & Caché Offline',
                        status: 'checking' as ServiceHealthState,
                        statusLabel: 'Verificando…',
                        latencyMs: null,
                        detail: 'Evaluando sensores y Service Worker…',
                        endpoint: 'navigator.geolocation',
                        checkedAt: ''
                      }
                    ]).map((node) => {
                      const vis = getStatusVisual(node.status);
                      const NodeIcon =
                        node.id === 'firestore'
                          ? Database
                          : node.id === 'gemini'
                            ? Cpu
                            : node.id === 'backend'
                              ? Server
                              : Satellite;
                      return (
                        <div
                          key={node.id}
                          className={`p-3.5 rounded-xl bg-white dark:bg-[#0B111E] border ${vis.borderClass} flex flex-col justify-between gap-2`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400 truncate">
                              {node.name}
                            </span>
                            <NodeIcon className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                          </div>
                          <div className="flex items-baseline justify-between gap-2">
                            <span className={`text-xs font-semibold ${vis.textClass} truncate`}>
                              {vis.glyph} {node.statusLabel}
                            </span>
                            <span className="text-lg font-mono tabular-nums font-bold text-slate-900 dark:text-white whitespace-nowrap">
                              {node.latencyMs !== null
                                ? node.id === 'gps_sw'
                                  ? `±${node.latencyMs}m`
                                  : `${node.latencyMs} ms`
                                : '—'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {/* Detailed API & Cloud Diagnostics Table */}
                  <section className="rounded-xl bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1C2A45] flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                          Estado en Tiempo Real · Servidores y APIs
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          Medición directa de latencia y conectividad hacia Firestore, Gemini API, Backend y GPS
                        </p>
                      </div>
                      <div className="flex items-center gap-3 text-xs">
                        <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={autoProbe}
                            onChange={(e) => setAutoProbe(e.target.checked)}
                            className="accent-cyan-400 rounded"
                          />
                          <span>Auto-sondeo 15s</span>
                        </label>
                        {telemetry?.backendUptimeSec !== null && telemetry?.backendUptimeSec !== undefined && (
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            Uptime {formatUptime(telemetry.backendUptimeSec)}
                            {telemetry.backendMemoryMb ? ` · ${telemetry.backendMemoryMb} MB` : ''}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="divide-y divide-slate-200 dark:divide-[#1C2A45]">
                      {(telemetry?.nodes || []).map((node) => {
                        const vis = getStatusVisual(node.status);
                        return (
                          <div
                            key={node.id}
                            className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-[#0E1627]/60 transition-colors"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-slate-900 dark:text-white">{node.name}</span>
                                <span className="text-slate-500">·</span>
                                <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400 truncate">
                                  {node.endpoint}
                                </span>
                              </div>
                              <p className="text-slate-600 dark:text-slate-400 leading-snug">{node.detail}</p>
                            </div>
                            <div className="flex items-center gap-4 shrink-0 font-mono tabular-nums">
                              <span className={`font-semibold ${vis.textClass}`}>
                                {vis.glyph} {node.statusLabel}
                              </span>
                              <span className="text-slate-700 dark:text-slate-200 w-16 text-right">
                                {node.latencyMs !== null
                                  ? node.id === 'gps_sw'
                                    ? `±${node.latencyMs} m`
                                    : `${node.latencyMs} ms`
                                  : '—'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  {/* System Event Log Console */}
                  <section className="rounded-xl bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1C2A45] flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                          Consola de Logs de Eventos del Sistema
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                          {logs.length} registros · {errorLogCount} errores capturados
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleRunGpsDiagnostic}
                          disabled={testingGps}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#0E1627] hover:bg-slate-100 dark:hover:bg-[#15223B] border border-slate-200 dark:border-[#1C2A45] text-xs font-medium text-sky-700 dark:text-cyan-300 flex items-center gap-1.5 transition-colors disabled:opacity-50"
                        >
                          <Satellite className="w-3.5 h-3.5" />
                          <span>{testingGps ? 'Probando GPS…' : 'Probar GPS'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleCopyLogs}
                          disabled={filteredLogs.length === 0}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#0E1627] hover:bg-slate-100 dark:hover:bg-[#15223B] border border-slate-200 dark:border-[#1C2A45] text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors disabled:opacity-40"
                        >
                          {copiedLogs ? <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedLogs ? 'Copiado' : 'Copiar'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleExportLogs}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#0E1627] hover:bg-slate-100 dark:hover:bg-[#15223B] border border-slate-200 dark:border-[#1C2A45] text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Exportar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            clearSystemLogs();
                            playChirp('click');
                          }}
                          disabled={logs.length === 0}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#0E1627] hover:bg-rose-100 dark:hover:bg-rose-950/60 border border-slate-200 dark:border-[#1C2A45] hover:border-rose-500 dark:hover:border-rose-500/40 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-center gap-1.5 transition-colors disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Limpiar</span>
                        </button>
                      </div>
                    </div>

                    {/* Filter & Search Bar */}
                    <div className="px-4 py-2.5 bg-white dark:bg-[#080D18] border-b border-slate-200 dark:border-[#1C2A45] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="flex items-center gap-1 p-1 bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] rounded-lg overflow-x-auto">
                        {[
                          { id: 'all' as LogFilterScope, label: 'Todos' },
                          { id: 'errors' as LogFilterScope, label: 'Errores y Avisos' },
                          { id: 'gps' as LogFilterScope, label: 'GPS' },
                          { id: 'sync' as LogFilterScope, label: 'Sincronización' },
                          { id: 'api' as LogFilterScope, label: 'API / Nube' }
                        ].map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setLogFilter(tab.id)}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                              logFilter === tab.id
                                ? 'bg-sky-100 dark:bg-cyan-500/20 text-sky-800 dark:text-cyan-200'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>

                      <div className="relative sm:w-56">
                        <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={logSearch}
                          onChange={(e) => setLogSearch(e.target.value)}
                          placeholder="Buscar evento o módulo…"
                          className="w-full py-1.5 pl-8 pr-3 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-xs text-slate-900 dark:text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                        />
                      </div>
                    </div>

                    {/* Terminal Log Feed */}
                    <div className="bg-slate-50 dark:bg-[#05080F] max-h-72 overflow-y-auto divide-y divide-slate-200 dark:divide-[#131C30] font-mono text-xs">
                      {filteredLogs.length === 0 ? (
                        <div className="p-6 text-center space-y-2">
                          <p className="text-slate-600 dark:text-slate-400">
                            Sin eventos registrados para este filtro. El sistema opera en estado nominal.
                          </p>
                          <button
                            type="button"
                            onClick={() => runTelemetryProbe(true)}
                            className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] text-sky-700 dark:text-cyan-300 hover:text-slate-950 dark:hover:text-white text-xs font-sans font-medium transition-colors"
                          >
                            Ejecutar sondeo completo ahora
                          </button>
                        </div>
                      ) : (
                        filteredLogs.map((entry) => {
                          const timeStr = new Date(entry.timestamp).toLocaleTimeString('es-AR', {
                            hour12: false
                          });
                          const lvlStyle =
                            entry.level === 'error'
                              ? 'text-rose-700 dark:text-rose-400'
                              : entry.level === 'warn'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400';
                          const lvlText =
                            entry.level === 'error'
                              ? 'ERROR'
                              : entry.level === 'warn'
                                ? 'AVISO'
                                : 'INFO ';

                          return (
                            <div
                              key={entry.id}
                              className="px-3.5 py-2.5 hover:bg-slate-100 dark:hover:bg-[#0A101E] transition-colors flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-3"
                            >
                              <div className="flex items-center gap-2 shrink-0 tabular-nums">
                                <span className="text-slate-500">{timeStr}</span>
                                <span className={`font-bold ${lvlStyle}`}>{lvlText}</span>
                                <span className="text-sky-700 dark:text-cyan-400">{entry.source}</span>
                              </div>
                              <div className="min-w-0 flex-1 font-sans">
                                <span className="text-slate-700 dark:text-slate-200">{entry.message}</span>
                                {entry.detail && (
                                  <span className="block font-mono text-[11px] text-slate-600 dark:text-slate-400 break-all mt-0.5">
                                    {entry.detail}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </section>
                </div>
              )}

              {/* MODULE 2: BASE DE DATOS DE SUSCRIPTORES Y COBROS */}
              {activeModule === 'suscriptores' && (
                <SubscribersManagerPanel
                  systemConfig={config}
                  adminPin={verifiedAdminPin}
                  activationCodeInput={activationCodeInput}
                  isAdmin={isAdmin}
                  onSignInGoogle={() => signInWithGoogle().catch(() => {})}
                  onCountsChange={handleSubscriberCountsChange}
                />
              )}

              {/* MODULE 3: MEMBRESÍA, TARIFAS Y DATOS DE COBRO */}
              {activeModule === 'membresia' && (
                <div className="space-y-4">
                  {/* Modo de Acceso */}
                  <section className="p-4 rounded-xl bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] space-y-3">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                          Modo de Acceso al Registro (QR de Alta)
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                          Elegí si la carga de ficha médica es libre para pruebas o requiere pago y código de alta
                        </p>
                      </div>
                      <span
                        className={`text-xs font-mono font-semibold ${
                          config.isMembershipRequired ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {config.isMembershipRequired ? '● Bloqueo Activo' : '● Prueba Abierta'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          playChirp('click');
                          handleChange('isMembershipRequired', false);
                        }}
                        className={`p-3 rounded-lg border text-left transition-colors ${
                          !config.isMembershipRequired
                            ? 'bg-emerald-100 dark:bg-emerald-500/10 border-emerald-400/60 text-white'
                            : 'bg-white dark:bg-[#080D18] border-slate-200 dark:border-[#1C2A45] text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Prueba Abierta</span>
                          {!config.isMembershipRequired && <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />}
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-snug">
                          Carga libre de datos y generación de QR sin solicitar código de activación.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          playChirp('click');
                          handleChange('isMembershipRequired', true);
                        }}
                        className={`p-3 rounded-lg border text-left transition-colors ${
                          config.isMembershipRequired
                            ? 'bg-rose-100 dark:bg-rose-500/10 border-rose-400/60 text-white'
                            : 'bg-white dark:bg-[#080D18] border-slate-200 dark:border-[#1C2A45] text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-rose-700 dark:text-rose-400">Bloqueado (Pago + WhatsApp)</span>
                          {config.isMembershipRequired && <CheckCircle2 className="w-4 h-4 text-rose-700 dark:text-rose-400" />}
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-snug">
                          Solicita transferencia al Alias, comprobante por WhatsApp e ingreso del Código de Alta.
                        </p>
                      </button>
                    </div>

                    {/* Código de Alta */}
                    <div className="pt-2 border-t border-slate-200 dark:border-[#1C2A45] space-y-2">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                          Código de Alta para clientes verificados
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            clearMembershipUnlockLocally();
                            playChirp('click');
                            setSuccessMessage('Se reinició la activación en este navegador para probar el bloqueo.');
                            setTimeout(() => setSuccessMessage(''), 3500);
                          }}
                          className="text-[11px] text-sky-700 dark:text-cyan-400 hover:text-sky-800 dark:hover:text-cyan-300 underline"
                        >
                          Probar bloqueo en este equipo
                        </button>
                      </div>

                      {hasCloudCustomCodeMismatch && !activationCodeDirty && (
                        <div className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-500/40 rounded-lg px-2.5 py-2 flex flex-wrap items-center justify-between gap-2">
                          <span>
                            {isAdmin
                              ? 'En la nube hay otro Código de Alta activo (guardado antes desde otro dispositivo). Escribí el código y tocá Guardar Código para sincronizarlo aquí también.'
                              : 'En este celular ves el código guardado antes en este navegador, pero en la nube ya hay otro código más reciente. Conectá Google Admin para sincronizarlo o escribí uno nuevo.'}
                          </span>
                          {!isAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                signInWithGoogle().catch(() => {});
                              }}
                              className="px-2.5 py-1 rounded bg-white text-slate-950 font-bold text-[11px] border border-amber-400 hover:bg-slate-100 transition shrink-0"
                            >
                              Conectar Google Admin
                            </button>
                          )}
                        </div>
                      )}

                      {isAdmin && !hasCloudCustomCodeMismatch && (
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                          ✔ Código sincronizado en la nube para tu PC y celular.
                        </p>
                      )}

                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          maxLength={24}
                          value={activationCodeInput}
                          onChange={(e) => {
                            setActivationCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9_ -]/g, ''));
                            setActivationCodeDirty(true);
                            setActivationCodeFeedback(null);
                          }}
                          placeholder="Ej: PA2026"
                          className="flex-1 min-h-[40px] py-2 px-3 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-sm font-mono font-bold tracking-widest text-amber-700 dark:text-amber-300 uppercase text-center focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                        />
                        <button
                          type="button"
                          disabled={savingActivationCode}
                          onClick={() => handleSaveActivationCode()}
                          className="min-h-[40px] py-2 px-3.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shrink-0 disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{savingActivationCode ? 'Guardando…' : 'Guardar Código'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleCopyWhatsAppReply}
                          className="min-h-[40px] py-2 px-3.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors shrink-0"
                        >
                          {copiedWhatsAppReply ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedWhatsAppReply ? 'Respuesta Copiada' : 'Copiar Respuesta WhatsApp'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleCopyBonifiedWhatsAppReply}
                          title="Copiar mensaje con Código de Alta sin cargo para suscripciones bonificadas"
                          className="min-h-[40px] py-2 px-3.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors shrink-0"
                        >
                          {copiedBonifiedReply ? <Check className="w-3.5 h-3.5" /> : <Gift className="w-3.5 h-3.5" />}
                          <span>{copiedBonifiedReply ? 'Alta Bonificada Copiada' : 'Copiar Alta Bonificada'}</span>
                        </button>
                      </div>

                      {activationCodeFeedback && (
                        <p
                          className={`text-[11px] font-medium rounded-lg px-2.5 py-1.5 border ${
                            activationCodeFeedback.kind === 'success'
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-200'
                              : activationCodeFeedback.kind === 'warning'
                                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200'
                                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200'
                          }`}
                        >
                          {activationCodeFeedback.text}
                        </p>
                      )}
                    </div>

                    {/* Google Admin Sync Status */}
                    <div className="pt-2 border-t border-slate-200 dark:border-[#1C2A45] flex items-center justify-between gap-2 flex-wrap text-xs">
                      {isAdmin ? (
                        <span className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 shrink-0" />
                          <span>Nube conectada ({user?.email}): los cambios impactan en Netlify al instante.</span>
                        </span>
                      ) : (
                        <>
                          <span className="text-amber-700 dark:text-amber-300">
                            Conectate como Google Admin para sincronizar los cambios en Netlify:
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              signInWithGoogle().catch(() => {});
                            }}
                            className="px-3 py-1.5 rounded-md bg-white text-slate-950 font-semibold text-xs hover:bg-slate-200 transition shrink-0"
                          >
                            Conectar Google Admin
                          </button>
                        </>
                      )}
                    </div>
                  </section>

                  {/* Estado de Cobro Automático con Mercado Pago */}
                  <section className="p-4 rounded-xl bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <CreditCard className="w-4 h-4 text-sky-600 dark:text-cyan-400" />
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                          Cobro Automático con Mercado Pago (Desbloqueo sin código)
                        </h3>
                      </div>
                      <button
                        type="button"
                        disabled={checkingMpStatus}
                        onClick={async () => {
                          setCheckingMpStatus(true);
                          try {
                            const status = await fetchMercadoPagoStatus();
                            setMpGatewayStatus(status);
                          } finally {
                            setCheckingMpStatus(false);
                          }
                        }}
                        className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-[#080D18] border border-slate-200 dark:border-[#1C2A45] text-[11px] font-semibold text-sky-700 dark:text-cyan-300 hover:bg-slate-200/70 dark:hover:bg-[#111C33] flex items-center gap-1"
                      >
                        <RefreshCw className={`w-3 h-3 ${checkingMpStatus ? 'animate-spin' : ''}`} />
                        <span>Verificar conexión</span>
                      </button>
                    </div>

                    {mpGatewayStatus?.configured ? (
                      <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-500/40 text-xs text-emerald-800 dark:text-emerald-200">
                        ● <strong>Mercado Pago Automático Activo</strong> ({mpGatewayStatus.mode === 'sandbox' ? 'Modo Pruebas (Sandbox)' : 'Modo Producción'}). Los usuarios que paguen con tarjeta o dinero en cuenta se desbloquean automáticamente sin esperar WhatsApp.
                      </div>
                    ) : (
                      <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-500/40 text-[11px] text-amber-900 dark:text-amber-200 space-y-1 leading-snug">
                        <p>
                          <strong>Pendiente de credencial privada:</strong> Para habilitar el cobro automático con Mercado Pago (además del Alias manual), agregá la variable{' '}
                          <code className="px-1 py-0.5 rounded bg-black/10 dark:bg-black/50 font-mono">MERCADOPAGO_ACCESS_TOKEN</code>{' '}
                          con tu <em>Access Token de Producción</em> en los Secretos del proyecto y en las Environment Variables de Netlify.
                        </p>
                      </div>
                    )}
                  </section>

                  {/* Cuota Mensual */}
                  <section className="p-4 rounded-xl bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <DollarSign className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Cuota de Membresía Mensual</h3>
                      </div>
                      <span className="text-sm font-mono tabular-nums font-bold text-amber-700 dark:text-amber-300">
                        {formatCurrency(config.monthlyFee)} / mes
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-3 items-end">
                      <div>
                        <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                          Monto ($ ARS)
                        </label>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-mono text-amber-700 dark:text-amber-400">$</span>
                          <input
                            type="number"
                            min={0}
                            step={100}
                            value={config.monthlyFee}
                            onChange={(e) => handleChange('monthlyFee', Number(e.target.value) || 0)}
                            className="w-full py-2 pl-7 pr-3 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-base font-mono tabular-nums font-bold text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                            required
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-5 gap-1.5">
                        {[2500, 3000, 3500, 4000, 5000].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => handleQuickFeeSelect(amt)}
                            className={`py-2 px-1 rounded-lg text-xs font-mono tabular-nums font-semibold transition-colors border ${
                              config.monthlyFee === amt
                                ? 'bg-amber-400 text-slate-950 border-amber-400 dark:border-amber-300'
                                : 'bg-white dark:bg-[#080D18] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-[#1C2A45] hover:border-sky-500 dark:hover:border-cyan-400/50'
                            }`}
                          >
                            ${amt.toLocaleString('es-AR')}
                          </button>
                        ))}
                      </div>
                    </div>
                  </section>

                  {/* Datos de Cobro */}
                  <section className="p-4 rounded-xl bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Datos de Cobro (Mercado Pago / Banco / WhatsApp)
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Alias Mercado Pago / CVU</label>
                        <div className="relative">
                          <input
                            type="text"
                            value={config.paymentAlias || ''}
                            onChange={(e) => handleChange('paymentAlias', e.target.value)}
                            placeholder="vortex.id.auxilio"
                            className="w-full py-2 pl-3 pr-9 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                          />
                          <button
                            type="button"
                            onClick={handleCopyAlias}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white p-1"
                            title="Copiar alias"
                          >
                            {copiedAlias ? <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Titular de la Cuenta</label>
                        <input
                          type="text"
                          value={config.paymentHolder || ''}
                          onChange={(e) => handleChange('paymentHolder', e.target.value)}
                          placeholder="VORTEX ID PUNTA ALTA"
                          className="w-full py-2 px-3 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">CBU / CVU Bancario</label>
                        <input
                          type="text"
                          value={config.paymentCbu || ''}
                          onChange={(e) => handleChange('paymentCbu', e.target.value)}
                          placeholder="00000031000..."
                          className="w-full py-2 px-3 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">WhatsApp para Comprobantes</label>
                        <input
                          type="tel"
                          value={config.adminPhone || ''}
                          onChange={(e) => handleChange('adminPhone', e.target.value)}
                          placeholder="2932420000"
                          className="w-full py-2 px-3 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                        />
                      </div>
                    </div>
                  </section>

                  {/* Dominio y Seguridad PIN */}
                  <section className="p-4 rounded-xl bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        <Globe className="w-3.5 h-3.5 text-sky-700 dark:text-cyan-400" />
                        <span>Dominio de Producción (Opcional)</span>
                      </label>
                      <input
                        type="url"
                        value={config.customDomain || ''}
                        onChange={(e) => handleChange('customDomain', e.target.value)}
                        placeholder="https://proyectososvortexid.netlify.app"
                        className="w-full py-2 px-3 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-xs font-mono text-sky-700 dark:text-cyan-300 placeholder:text-slate-500 focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                      />
                    </div>

                    <div>
                      <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                        <span>Clave PIN de Administrador</span>
                      </label>
                      <div className="relative">
                        <input
                          type={showConfigPin ? 'text' : 'password'}
                          maxLength={8}
                          value={pendingAdminPin}
                          onChange={(e) => setPendingAdminPin(e.target.value)}
                          className="w-full py-2 pl-3 pr-9 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-xs font-mono font-bold text-amber-700 dark:text-amber-300 focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfigPin((prev) => !prev)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white"
                          aria-label={showConfigPin ? 'Ocultar PIN' : 'Visualizar PIN'}
                        >
                          {showConfigPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </section>

                  {/* Seguridad y Equipos Autorizados (Celular y PCs designadas) */}
                  <section className="p-4 rounded-xl bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                          Equipos Autorizados · Control de Misión
                        </h3>
                      </div>

                      <button
                        type="button"
                        disabled={savingDevices}
                        onClick={() =>
                          persistDevicesUpdate(authorizedDevices, !(config.strictDeviceAccess !== false))
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                          strictLockActive
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-400 text-emerald-800 dark:text-emerald-300'
                            : 'bg-amber-50 dark:bg-amber-950/60 border-amber-400 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {strictLockActive ? '🔒 Bloqueo Activo (Solo Autorizados)' : '🔓 Bloqueo Desactivado'}
                      </button>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      En cualquier celular o PC que <strong>no</strong> esté autorizado, tocar 5 veces el logo <strong>no abrirá nada</strong> ni mostrará el acceso. Si cambiás de celular o de número, iniciá sesión arriba con tu Google Admin (<strong>omlupa@gmail.com</strong>) en el nuevo equipo para habilitarlo; y para otra PC sin abrir Gmail allá, generá un enlace de pase abajo.
                    </p>

                    {/* Current Device Card */}
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {localDeviceInfo.deviceType === 'mobile' ? (
                          <Smartphone className="w-4 h-4 text-sky-700 dark:text-cyan-400 shrink-0" />
                        ) : (
                          <Monitor className="w-4 h-4 text-sky-700 dark:text-cyan-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                            <span>Este equipo ({localDeviceInfo.suggestedLabel})</span>
                            <span className="font-mono text-[11px] text-sky-700 dark:text-cyan-300">
                              {localDeviceCode}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-400">
                            {isCurrentDeviceAuthorized
                              ? 'Autorizado para ingresar con clave PIN.'
                              : 'Todavía no guardado en la lista de equipos habilitados.'}
                          </div>
                        </div>
                      </div>

                      {isCurrentDeviceAuthorized ? (
                        <span className="px-2.5 py-1 rounded-md bg-emerald-100 dark:bg-emerald-950/70 border border-emerald-400/50 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold">
                          ✔ Autorizado
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={savingDevices}
                          onClick={() => void handleAuthorizeCurrentDevice()}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition active:scale-95 disabled:opacity-50"
                        >
                          Autorizar este equipo ahora
                        </button>
                      )}
                    </div>

                    {/* Registered Devices List */}
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                        Equipos registrados ({Math.max(authorizedDevices.length, (config.authorizedDeviceHashes || []).length)})
                      </div>

                      {authorizedDevices.length === 0 && (config.authorizedDeviceHashes || []).length === 0 ? (
                        <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-300/60 rounded-lg px-3 py-2">
                          Aún no registraste equipos. Tocá "Autorizar este equipo ahora" arriba para empezar con este dispositivo.
                        </p>
                      ) : authorizedDevices.length === 0 ? (
                        <p className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] rounded-lg px-3 py-2">
                          Hay {(config.authorizedDeviceHashes || []).length} equipo(s) autorizado(s) en la nube. Conectá Google Admin para ver nombres y códigos.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {authorizedDevices.map((dev) => {
                            const isSelf = dev.hash === localDeviceHash;
                            return (
                              <div
                                key={dev.hash}
                                className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] flex items-center justify-between gap-2"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {dev.deviceType === 'mobile' ? (
                                    <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                  ) : (
                                    <Monitor className="w-4 h-4 text-sky-600 dark:text-cyan-400 shrink-0" />
                                  )}
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                                      <span className="truncate">{dev.label}</span>
                                      {isSelf && (
                                        <span className="px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-900/60 text-sky-800 dark:text-cyan-300 text-[10px] font-semibold">
                                          Este equipo
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                      {dev.code} · {dev.deviceType === 'mobile' ? 'Celular' : 'PC'}
                                    </div>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  disabled={savingDevices}
                                  onClick={() => void handleRevokeDevice(dev.hash)}
                                  className="px-2.5 py-1 rounded-md bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 text-[11px] font-semibold flex items-center gap-1 shrink-0 transition"
                                  title="Quitar acceso a este dispositivo"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Quitar</span>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* 1-click Pass Link Generator for another PC without Gmail */}
                    <form
                      onSubmit={handleGenerateDevicePassLink}
                      className="pt-3 border-t border-slate-200 dark:border-[#1C2A45] space-y-2.5"
                    >
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        <Link2 className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                        <span>Designar otra PC o celular con Enlace de Pase (sin abrir Gmail allá):</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px_auto] gap-2">
                        <input
                          type="text"
                          maxLength={80}
                          value={passDeviceLabelInput}
                          onChange={(e) => setPassDeviceLabelInput(e.target.value)}
                          placeholder="Nombre (ej: PC Mostrador o Notebook)"
                          className="py-2 px-3 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                        />
                        <select
                          value={passDeviceTypeInput}
                          onChange={(e) => setPassDeviceTypeInput(e.target.value as AdminDeviceType)}
                          className="py-2 px-2 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                        >
                          <option value="pc">PC</option>
                          <option value="mobile">Celular</option>
                        </select>
                        <button
                          type="submit"
                          disabled={savingDevices}
                          className="py-2 px-3.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition shrink-0 disabled:opacity-50"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          <span>Crear enlace de pase</span>
                        </button>
                      </div>

                      {generatedPassLink && (
                        <div className="p-3 rounded-xl bg-cyan-50 dark:bg-cyan-950/40 border border-cyan-400/60 space-y-2 text-xs">
                          <div className="font-semibold text-sky-900 dark:text-cyan-200">
                            Pase listo para <strong>{generatedPassLink.label}</strong> ({generatedPassLink.code})
                          </div>
                          <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-snug">
                            Abrí este enlace <strong>una sola vez</strong> en la PC o celular que querés designar para que queden habilitados los 5 toques y la clave PIN:
                          </p>
                          <div className="p-2 rounded-lg bg-white dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] font-mono text-[11px] text-slate-800 dark:text-cyan-200 break-all select-all">
                            {generatedPassLink.url}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(generatedPassLink.url).then(() => {
                                  setCopiedPassLink(true);
                                  playChirp('click');
                                  setTimeout(() => setCopiedPassLink(false), 2500);
                                });
                              }}
                              className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-[11px] inline-flex items-center gap-1.5 transition"
                            >
                              {copiedPassLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                              <span>{copiedPassLink ? 'Enlace copiado' : 'Copiar enlace'}</span>
                            </button>
                            <a
                              href={`https://wa.me/?text=${encodeURIComponent(`Pase de acceso Vortex ID (${generatedPassLink.label}): ${generatedPassLink.url}`)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] inline-flex items-center gap-1.5 transition"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>Enviar por WhatsApp</span>
                            </a>
                          </div>
                        </div>
                      )}
                    </form>

                    {/* Optional manual Device Code entry */}
                    <form
                      onSubmit={handleAddDeviceByCode}
                      className="pt-3 border-t border-slate-200 dark:border-[#1C2A45] space-y-2.5"
                    >
                      <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        ¿Ya tenés un Código de Equipo manualmente? Pegalo acá:
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_110px_auto] gap-2">
                        <input
                          type="text"
                          maxLength={32}
                          value={newDeviceCodeInput}
                          onChange={(e) => setNewDeviceCodeInput(e.target.value.toUpperCase())}
                          placeholder="Código ej: VX-7F2A-91C4"
                          className="py-2 px-3 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                        />
                        <input
                          type="text"
                          maxLength={80}
                          value={newDeviceLabelInput}
                          onChange={(e) => setNewDeviceLabelInput(e.target.value)}
                          placeholder="Nombre (ej: PC Oficina)"
                          className="py-2 px-3 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                        />
                        <select
                          value={newDeviceTypeInput}
                          onChange={(e) => setNewDeviceTypeInput(e.target.value as AdminDeviceType)}
                          className="py-2 px-2 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                        >
                          <option value="pc">PC</option>
                          <option value="mobile">Celular</option>
                        </select>
                        <button
                          type="submit"
                          disabled={savingDevices}
                          className="py-2 px-3.5 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-900 dark:text-white font-bold text-xs flex items-center justify-center gap-1.5 transition shrink-0 disabled:opacity-50"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Autorizar</span>
                        </button>
                      </div>
                    </form>

                    {deviceSectionFeedback && (
                      <p
                        className={`text-[11px] font-medium rounded-lg px-2.5 py-1.5 border ${
                          deviceSectionFeedback.kind === 'ok'
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 text-emerald-800 dark:text-emerald-200'
                            : deviceSectionFeedback.kind === 'warn'
                              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 text-amber-900 dark:text-amber-200'
                              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 text-rose-800 dark:text-rose-200'
                        }`}
                      >
                        {deviceSectionFeedback.text}
                      </p>
                    )}
                  </section>
                </div>
              )}

              {/* MODULE 3: OPERACIONES (TURNOS FARMACIAS & SPONSORS) */}
              {activeModule === 'operaciones' && (
                <div className="space-y-4">
                  <MissionDutySchedulePanel
                    adminPin={verifiedAdminPin}
                    isAdmin={isAdmin}
                    onSignInGoogle={() => signInWithGoogle().catch(() => {})}
                    onOpenImporter={() => {
                      setUseDraftForImporter(false);
                      setIsDutyImporterOpen(true);
                    }}
                  />

                  <section className="p-4 rounded-xl bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <Mail className="w-4 h-4 text-sky-700 dark:text-cyan-400 shrink-0" />
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                            Farmacias de Turno · Vigilancia Automática Yahoo Mail
                          </h3>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed">
                          El servidor revisa periódicamente tu correo Yahoo para detectar circulares del Colegio de Farmacéuticos y pre-cargar el mes completo para que lo revises y apruebes con un clic.
                        </p>

                        <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums">
                          {colegioInbox?.configured ? (
                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                              ● Yahoo IMAP conectado ({colegioInbox.maskedEmail})
                            </span>
                          ) : colegioInbox?.webhookConfigured ? (
                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                              ● Webhook Make / Zapier activo
                            </span>
                          ) : (
                            <span className="text-amber-700 dark:text-amber-400 font-semibold">
                              ▲ Pendiente configurar variables de Yahoo / Webhook
                            </span>
                          )}
                          {colegioInbox?.webhookConfigured && colegioInbox?.configured && (
                            <span className="text-sky-700 dark:text-cyan-400 font-semibold">
                              ● Webhook Make/Zapier listo
                            </span>
                          )}
                          {colegioInbox?.lastCheckedAt && (
                            <span className="text-slate-600 dark:text-slate-400">
                              Última revisión: {new Date(colegioInbox.lastCheckedAt).toLocaleString('es-AR')}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={checkingYahoo}
                          onClick={() => handleCheckYahooInbox(false)}
                          className="min-h-[44px] py-2 px-3.5 rounded-lg bg-white dark:bg-[#0E1627] hover:bg-slate-100 dark:hover:bg-[#15223B] border border-sky-300 dark:border-cyan-400/50 text-sky-800 dark:text-cyan-200 font-semibold text-xs transition-colors flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${checkingYahoo ? 'animate-spin' : ''}`} />
                          <span>{checkingYahoo ? 'Revisando Yahoo…' : 'Revisar Yahoo ahora'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            playChirp('click');
                            setUseDraftForImporter(false);
                            setIsDutyImporterOpen(true);
                          }}
                          className="min-h-[44px] py-2 px-4 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition-colors flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          <span>Abrir Importador Manual</span>
                        </button>
                      </div>
                    </div>

                    {(colegioInbox?.lastError || yahooNotice) && (
                      <div
                        className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                          colegioInbox?.lastError
                            ? 'bg-rose-50 dark:bg-rose-950/35 border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200'
                            : 'bg-sky-50 dark:bg-cyan-950/30 border-sky-300 dark:border-cyan-500/40 text-sky-800 dark:text-cyan-200'
                        }`}
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{yahooNotice || colegioInbox?.lastError}</span>
                      </div>
                    )}

                    <div className="pt-2 border-t border-slate-200 dark:border-[#1C2A45]">
                      <button
                        type="button"
                        onClick={() => setShowYahooGuide((prev) => !prev)}
                        className="min-h-[40px] text-xs font-semibold text-sky-700 dark:text-cyan-300 hover:text-sky-900 dark:hover:text-cyan-200 flex items-center gap-1.5"
                      >
                        {showYahooGuide ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        <span>¿Cómo conectar Yahoo Mail directo o por Make / Zapier?</span>
                      </button>

                      {showYahooGuide && (
                        <div className="mt-2.5 p-3.5 rounded-lg bg-slate-50 dark:bg-[#080D18] border border-slate-200 dark:border-[#1C2A45] space-y-3 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-white mb-1">
                              Opción A · Webhook automático desde Make o Zapier (ideal para Netlify)
                            </p>
                            <ol className="space-y-1.5 list-decimal list-inside">
                              <li>
                                En Netlify (<span className="font-semibold">Site configuration → Environment variables</span>) creá{' '}
                                <code className="font-mono text-sky-700 dark:text-cyan-300">COLEGIO_WEBHOOK_SECRET</code> con una clave secreta tuya.
                              </li>
                              <li>
                                En Make o Zapier conectá tu correo Yahoo y agregá un módulo <span className="font-semibold">HTTP POST</span> hacia esta URL:
                                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                  <code className="px-2.5 py-1.5 rounded bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] font-mono text-[11px] text-sky-700 dark:text-cyan-300 break-all">
                                    {`${(config.customDomain || (typeof window !== 'undefined' ? window.location.origin : 'https://proyectososvortexid.netlify.app')).replace(/\/+$/, '')}/api/pharmacies/colegio-webhook`}
                                  </code>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const base = (config.customDomain || (typeof window !== 'undefined' ? window.location.origin : 'https://proyectososvortexid.netlify.app')).replace(/\/+$/, '');
                                      try {
                                        await navigator.clipboard.writeText(`${base}/api/pharmacies/colegio-webhook`);
                                        setCopiedWebhookUrl(true);
                                        playChirp('success');
                                        setTimeout(() => setCopiedWebhookUrl(false), 2200);
                                      } catch {
                                        // ignore clipboard fallback
                                      }
                                    }}
                                    className="px-2.5 py-1.5 rounded bg-white dark:bg-[#0E1627] hover:bg-slate-100 dark:hover:bg-[#15223B] border border-slate-200 dark:border-[#1C2A45] text-[11px] font-semibold flex items-center gap-1"
                                  >
                                    {copiedWebhookUrl ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                                    <span>{copiedWebhookUrl ? 'Copiada' : 'Copiar URL'}</span>
                                  </button>
                                </div>
                              </li>
                              <li>
                                Enviá header <code className="font-mono text-sky-700 dark:text-cyan-300">x-webhook-secret</code> con tu clave y un JSON con{' '}
                                <code className="font-mono">sender</code>, <code className="font-mono">subject</code> y <code className="font-mono">text</code> (o <code className="font-mono">html</code>). Al instante te aparecerá arriba listo para confirmar y publicar en Firebase.
                              </li>
                            </ol>
                          </div>

                          <div className="pt-2 border-t border-slate-200 dark:border-[#1C2A45]">
                            <p className="font-semibold text-slate-900 dark:text-white mb-1">
                              Opción B · Conexión directa IMAP a Yahoo Mail (sin intermediarios)
                            </p>
                            <ol className="space-y-1.5 list-decimal list-inside">
                              <li>
                                En <span className="font-semibold">Seguridad de tu cuenta Yahoo</span>, activá verificación en 2 pasos y creá una{' '}
                                <span className="font-semibold">Contraseña de aplicación</span>.
                              </li>
                              <li>
                                Cargá en Netlify y AI Studio Secrets las variables{' '}
                                <code className="font-mono text-sky-700 dark:text-cyan-300">YAHOO_IMAP_USER</code> y{' '}
                                <code className="font-mono text-sky-700 dark:text-cyan-300">YAHOO_IMAP_APP_PASSWORD</code> (y opcional{' '}
                                <code className="font-mono text-sky-700 dark:text-cyan-300">COLEGIO_EMAIL_FILTER</code>).
                              </li>
                            </ol>
                          </div>
                        </div>
                      )}
                    </div>
                  </section>

                  <section className="p-4 rounded-xl bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Publicidad Destacada (Farmacia y Remís)
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Editá foto de fachada, nombre, horarios, WhatsApp o redes sociales de los comercios sponsors.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          playChirp('click');
                          onClose();
                          window.dispatchEvent(
                            new CustomEvent('vortex_open_ad_admin', {
                              detail: { target: 'pharmacy', adminPin: verifiedAdminPin }
                            })
                          );
                        }}
                        className="min-h-[40px] py-2 px-3.5 rounded-lg bg-white dark:bg-[#0E1627] hover:bg-slate-100 dark:hover:bg-[#15223B] border border-sky-300 dark:border-cyan-400/50 text-sky-800 dark:text-cyan-200 font-semibold text-xs transition-colors"
                      >
                        Editar Farmacia
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          playChirp('click');
                          onClose();
                          window.dispatchEvent(
                            new CustomEvent('vortex_open_ad_admin', {
                              detail: { target: 'remis', adminPin: verifiedAdminPin }
                            })
                          );
                        }}
                        className="min-h-[40px] py-2 px-3.5 rounded-lg bg-white dark:bg-[#0E1627] hover:bg-slate-100 dark:hover:bg-[#15223B] border border-amber-300 dark:border-amber-400/50 text-amber-800 dark:text-amber-200 font-semibold text-xs transition-colors"
                      >
                        Editar Remís
                      </button>
                    </div>
                  </section>

                  <section className="p-4 rounded-xl bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                      <Users className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                      <span>Llaveros activos registrados en el servidor</span>
                    </div>
                    <span className="font-mono tabular-nums text-sm font-bold text-emerald-700 dark:text-emerald-400">
                      {keychainCount} vinculados
                    </span>
                  </section>
                </div>
              )}

              {/* MODULE 4: DIFUSIÓN PUSH COMUNITARIA + KIT DE MARCA PARA CREADORES */}
              {activeModule === 'push' && (
                <div className="space-y-4">
                  <section className="p-4 rounded-xl bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] space-y-4">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Transmisor de Alertas Push a la Comunidad
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Enviá avisos prioritarios de emergencia, farmacias de guardia o alertas climáticas
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetWeatherToLive}
                      className="text-xs text-sky-700 dark:text-cyan-400 hover:text-sky-800 dark:hover:text-cyan-300 underline transition-colors"
                    >
                      Restablecer clima a SMN en vivo
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPushTitle('ALERTA SOS · ACCIDENTE EN VÍA PÚBLICA');
                        setPushBody('Se requiere presencia y paso prioritario para ambulancia SAME 107.');
                        setPushType('emergency');
                        playChirp('click');
                      }}
                      className="p-2.5 rounded-lg bg-white dark:bg-[#080D18] hover:bg-rose-100 dark:hover:bg-rose-950/50 border border-rose-300 dark:border-rose-500/40 text-xs font-semibold text-rose-700 dark:text-rose-300 text-left transition-colors"
                    >
                      Emergencia SOS
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const currentDuty = getDutyPharmaciesForDate(new Date());
                        const dutyList = PUNTA_ALTA_PHARMACIES.filter((p) =>
                          currentDuty.pharmacyIds.includes(p.id)
                        )
                          .map((p) => `${p.name} (${p.address})`)
                          .join(' · ');
                        setPushTitle('FARMACIAS DE TURNO HOY EN PUNTA ALTA');
                        setPushBody(
                          dutyList
                            ? `Guardia activa 24hs (${currentDuty.activeWindow}): ${dutyList}.`
                            : 'Consultá en la app la farmacia de guardia 24hs más cercana a tu ubicación.'
                        );
                        setPushType('pharmacy');
                        playChirp('click');
                      }}
                      className="p-2.5 rounded-lg bg-white dark:bg-[#080D18] hover:bg-sky-100 dark:hover:bg-cyan-950/50 border border-sky-300 dark:border-cyan-500/40 text-xs font-semibold text-sky-700 dark:text-cyan-300 text-left transition-colors"
                    >
                      Farmacia 24hs
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPushTitle('ALERTA TEMPORAL · SMN PUNTA ALTA');
                        setPushBody('Fuertes ráfagas de viento y lluvia en Coronel Rosales. Guardias 107 y 100 operativas.');
                        setPushType('weather');
                        playChirp('click');
                      }}
                      className="p-2.5 rounded-lg bg-white dark:bg-[#080D18] hover:bg-amber-100 dark:hover:bg-amber-950/50 border border-amber-300 dark:border-amber-500/40 text-xs font-semibold text-amber-700 dark:text-amber-300 text-left transition-colors"
                    >
                      Alerta Clima
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPushTitle('RECORDATORIO DE MEMBRESÍA VORTEX ID');
                        setPushBody(
                          `La cuota mensual de mantenimiento del servicio es de ${formatCurrency(config.monthlyFee)}. Alias: ${config.paymentAlias || 'vortex.id.auxilio'}`
                        );
                        setPushType('general');
                        playChirp('click');
                      }}
                      className="p-2.5 rounded-lg bg-white dark:bg-[#080D18] hover:bg-emerald-100 dark:hover:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-500/40 text-xs font-semibold text-emerald-700 dark:text-emerald-300 text-left transition-colors"
                    >
                      Cuota Mensual
                    </button>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Título de la Alerta</label>
                      <input
                        type="text"
                        value={pushTitle}
                        onChange={(e) => setPushTitle(e.target.value)}
                        placeholder="Título del aviso"
                        className="w-full py-2 px-3 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                      />
                    </div>

                    <div>
                      <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Mensaje de la Alerta</label>
                      <textarea
                        rows={3}
                        value={pushBody}
                        onChange={(e) => setPushBody(e.target.value)}
                        placeholder="Escribí el texto de la alerta..."
                        className="w-full py-2 px-3 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400 resize-none"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={broadcastingPush || !pushTitle.trim()}
                      onClick={handleBroadcastPush}
                      className="min-h-[42px] w-full py-2.5 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                      <span>{broadcastingPush ? 'Transmitiendo Alerta…' : 'Transmitir Alerta Push'}</span>
                    </button>

                    {pushBroadcastMsg && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium text-center">
                        {pushBroadcastMsg}
                      </p>
                    )}
                  </div>
                  </section>

                  {/* Herramientas exclusivas del Creador: Probar Bienvenida y Producción QR/Llaveros */}
                  <section className="p-4 rounded-xl bg-white dark:bg-[#0B111E] border border-cyan-400/50 space-y-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Herramientas del Creador (Pruebas y Producción QR)
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                        Controles internos ocultos para suscriptores: prueba de bienvenida con confites/voz y generación de QR de alta, carteles A4 o planchas de llaveros.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {onPreviewWelcomeCelebration && (
                        <button
                          type="button"
                          onClick={() => {
                            playChirp('click');
                            onClose();
                            onPreviewWelcomeCelebration();
                          }}
                          className="min-h-[44px] px-3 py-2.5 rounded-lg bg-gradient-to-r from-amber-500/15 via-cyan-500/15 to-blue-500/15 hover:from-amber-500/25 hover:to-blue-500/25 border border-sky-300 dark:border-cyan-400/50 text-xs font-bold text-sky-900 dark:text-cyan-200 flex items-center justify-center gap-2 transition"
                        >
                          <Sparkles className="w-4 h-4 text-amber-600 dark:text-yellow-300 shrink-0" />
                          <span>Probar Bienvenida con Confites y Voz</span>
                        </button>
                      )}
                      {onOpenCreatorQrTools && (
                        <button
                          type="button"
                          onClick={() => {
                            playChirp('click');
                            onClose();
                            onOpenCreatorQrTools();
                          }}
                          className="min-h-[44px] px-3 py-2.5 rounded-lg bg-sky-50 dark:bg-[#0E1A35] hover:bg-sky-100 dark:hover:bg-[#16274D] border border-cyan-500/50 text-xs font-bold text-sky-900 dark:text-cyan-200 flex items-center justify-center gap-2 transition"
                        >
                          <QrCode className="w-4 h-4 text-sky-700 dark:text-cyan-300 shrink-0" />
                          <span>Abrir Generador QR Alta, Cartel y Plancha A4</span>
                        </button>
                      )}
                    </div>
                  </section>

                  {/* Uso interno para creadores: Marca y 5 Canales Prácticos de Difusión */}
                  <section className="p-4 rounded-xl bg-white dark:bg-[#0B111E] border border-purple-300 dark:border-purple-500/40 space-y-4">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Marca, Kit Gráfico y Canales Prácticos (Uso interno del creador)
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                        Material comercial y canales de difusión locales. Esta sección solo es visible para administradores dentro de Control de Misión.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 dark:bg-[#080D18] p-3.5 rounded-xl border border-purple-300/60 dark:border-purple-400/30">
                      <div className="flex flex-col items-center text-center gap-2 p-2.5 rounded-xl bg-white dark:bg-[#05080F] border border-sky-300/70 dark:border-cyan-500/30">
                        <div className="w-24 h-24 rounded-2xl overflow-hidden border-2 border-sky-400 dark:border-cyan-400 shadow bg-gradient-to-b from-white dark:from-[#0b2247] to-slate-50 dark:to-[#040c1f]">
                          <img
                            src="/assets/aistudio/image__2__7d12aee0.png"
                            alt="Emblema Oficial Vortex ID"
                            className="w-full h-full object-contain translate-y-[7%] scale-[1.5]"
                          />
                        </div>
                        <div className="space-y-1">
                          <h4 className="text-xs font-bold text-slate-900 dark:text-white">Escudo Oficial Vortex ID</h4>
                          <button
                            type="button"
                            onClick={() => {
                              playChirp('click');
                              safeDownloadPng('/assets/aistudio/image__2__7d12aee0.png', 'vortex_id_escudo_oficial.png');
                            }}
                            className="inline-flex py-1.5 px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-[11px] items-center gap-1.5 shadow active:scale-95 transition"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Descargar Logo PNG</span>
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-col items-center text-center gap-2 p-2.5 rounded-xl bg-white dark:bg-[#05080F] border border-sky-300/70 dark:border-cyan-500/30">
                        <img
                          src="/assets/qr_vortex_id_futurista.png?v=43"
                          alt="QR Oficial Vortex ID Futurista"
                          className="w-24 h-24 rounded-2xl object-contain bg-white p-1 border-2 border-sky-400 dark:border-cyan-400 shadow"
                          referrerPolicy="no-referrer"
                        />
                        <div className="space-y-1">
                          <h4 className="text-xs font-bold text-slate-900 dark:text-white">QR Oficial con Logo Central</h4>
                          <button
                            type="button"
                            onClick={() => {
                              playChirp('click');
                              safeDownloadPng('/assets/qr_vortex_id_futurista.png?v=43', 'vortex_id_qr_futurista_punta_alta.png');
                            }}
                            className="inline-flex py-1.5 px-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-black font-black text-[11px] items-center gap-1.5 shadow active:scale-95 transition"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Descargar QR PNG</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2 text-xs">
                      <span className="font-bold text-sky-700 dark:text-cyan-300 uppercase tracking-wider block">
                        5 Canales Prácticos para Difusión en Punta Alta:
                      </span>
                      <ul className="space-y-2 text-slate-900 dark:text-[#eaf3ff]">
                        <li className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#080D18] border border-slate-200 dark:border-[#1C2A45] flex items-start gap-2">
                          <span className="font-bold text-emerald-700 dark:text-emerald-400 shrink-0">1.</span>
                          <div>
                            <strong className="text-slate-900 dark:text-white block">Farmacias de Turno (El Gancho Inicial):</strong>
                            Dejá stickers QR en mostradores de farmacias: <em>"Mirá qué farmacia está de guardia hoy gratis en tu celular"</em>. La gente la guarda al instante.
                          </div>
                        </li>
                        <li className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#080D18] border border-slate-200 dark:border-[#1C2A45] flex items-start gap-2">
                          <span className="font-bold text-emerald-700 dark:text-emerald-400 shrink-0">2.</span>
                          <div>
                            <strong className="text-slate-900 dark:text-white block">Remises y Taxis de Punta Alta:</strong>
                            Colocar un pequeño código adhesivo en el respaldo: <em>"En caso de urgencia en viaje: guardias médicas y SAME 107 a 1 toque"</em>.
                          </div>
                        </li>
                        <li className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#080D18] border border-slate-200 dark:border-[#1C2A45] flex items-start gap-2">
                          <span className="font-bold text-emerald-700 dark:text-emerald-400 shrink-0">3.</span>
                          <div>
                            <strong className="text-slate-900 dark:text-white block">Centros de Jubilados, PAMI y Familias:</strong>
                            Ofrecer el llavero físico numerado (#ID) para adultos mayores: sus hijos se sienten tranquilos de que ante caídas o descompensaciones el 107 tiene sus datos.
                          </div>
                        </li>
                        <li className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#080D18] border border-slate-200 dark:border-[#1C2A45] flex items-start gap-2">
                          <span className="font-bold text-emerald-700 dark:text-emerald-400 shrink-0">4.</span>
                          <div>
                            <strong className="text-slate-900 dark:text-white block">Mochilas Escolares y Ciclistas:</strong>
                            Ideal para deportistas que entrenan en Ruta 229 o Arroyo Pareja, y niños en escuelas: el llavero en la mochila salva vidas en accidentes.
                          </div>
                        </li>
                        <li className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#080D18] border border-slate-200 dark:border-[#1C2A45] flex items-start gap-2">
                          <span className="font-bold text-emerald-700 dark:text-emerald-400 shrink-0">5.</span>
                          <div>
                            <strong className="text-slate-900 dark:text-white block">Grupos de WhatsApp Barriales:</strong>
                            Compartir el link directo del portal en grupos de Ciudad Atlántida, Nueva Bahía Blanca y centro como servicio vecinal gratuito.
                          </div>
                        </li>
                      </ul>
                    </div>
                  </section>
                </div>
              )}
            </div>
          </div>

          {/* 3. Persistent Bottom Action Bar */}
          <div className="px-4 py-3 bg-white dark:bg-[#090E1A] border-t border-slate-200 dark:border-[#1C2A45] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
            <div className="min-w-0 text-xs">
              {saveError ? (
                <span className="text-rose-700 dark:text-rose-400 font-medium">{saveError}</span>
              ) : saveWarning ? (
                <span className="text-amber-800 dark:text-amber-300 font-medium flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{saveWarning}</span>
                </span>
              ) : successMessage ? (
                <span className="text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{successMessage}</span>
                </span>
              ) : (
                <span className="text-slate-600 dark:text-slate-400">
                  Guardá para aplicar cambios de cuota, bloqueo, cobros o dominio en la nube.
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5 flex-wrap shrink-0">
              <a
                href="/guia-charla-rescatistas-vortex-id.pdf"
                download="Guia_Charla_Rescatistas_Vortex_ID.pdf"
                className="min-h-[40px] py-2 px-3.5 rounded-lg bg-white dark:bg-[#0E1627] hover:bg-slate-100 dark:hover:bg-[#15223B] border border-sky-300 dark:border-cyan-500/40 text-sky-700 dark:text-cyan-300 hover:text-slate-950 dark:hover:text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap"
                title="Descargar guía PDF de 4 páginas para presentación en cuartel de rescatistas"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Guía PDF Charla</span>
              </a>
              <a
                href="/video-redes-vortex-id.mp4"
                download="Video_Redes_Vortex_ID.mp4"
                className="min-h-[40px] py-2 px-3.5 rounded-lg bg-white dark:bg-[#0E1627] hover:bg-slate-100 dark:hover:bg-[#15223B] border border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 hover:text-slate-950 dark:hover:text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap"
                title="Descargar video vertical 1080x1920 MP4 con música para redes sociales"
              >
                <Video className="w-3.5 h-3.5" />
                <span>Video Redes MP4</span>
              </a>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[40px] py-2 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-colors flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
              >
                {saving ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Guardando…</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Guardar Configuración</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleCloseModal}
                className="min-h-[40px] py-2 px-4 rounded-lg bg-white dark:bg-[#0E1627] hover:bg-slate-100 dark:hover:bg-[#15223B] border border-slate-200 dark:border-[#1C2A45] text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors whitespace-nowrap"
              >
                Cerrar
              </button>
            </div>
          </div>
        </form>
      )}

      <ColegioDutyImporterModal
        isOpen={isDutyImporterOpen}
        onClose={() => {
          setIsDutyImporterOpen(false);
          setUseDraftForImporter(false);
        }}
        initialDraft={useDraftForImporter ? colegioInbox?.draft || null : null}
        onDraftApplied={() => {
          handleResolveInboxDraft('applied');
          runTelemetryProbe(false);
        }}
        adminPin={verifiedAdminPin}
      />
    </div>
  );
};
