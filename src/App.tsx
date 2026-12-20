/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Header } from './components/Header';
import { SosBanner } from './components/SosBanner';
import { MissionControlConsole } from './components/MissionControlConsole';
import { EmergencyCallGrid } from './components/EmergencyCallGrid';
import { FirstAidSection } from './components/FirstAidSection';
import { TravelerModeSection } from './components/TravelerModeSection';
import { PharmacySection } from './components/PharmacySection';
import { WeatherAlertCard } from './components/WeatherAlertCard';
import { WeatherTargetLocation } from './utils/weatherService';
import { ServicesSection } from './components/ServicesSection';
import { MedicalIdSection } from './components/MedicalIdSection';
import { MedicalCredentialVaultCard } from './components/MedicalCredentialVaultCard';
import { MedicalIdModal } from './components/MedicalIdModal';
import { EmergencyCredentialModal } from './components/EmergencyCredentialModal';
import { EmergencyDialerModal } from './components/EmergencyDialerModal';
import { KeychainLinkModal } from './components/KeychainLinkModal';
import { ResponderEmergencyView } from './components/ResponderEmergencyView';
import { InstallAppModal } from './components/InstallAppModal';
import { SystemControlModal } from './components/SystemControlModal';
import { PushAlertsModal } from './components/PushAlertsModal';
import { WelcomeOnboardingModal } from './components/WelcomeOnboardingModal';
import { MonthlyRenewalModal } from './components/MonthlyRenewalModal';
import { WelcomeContext } from './utils/welcomeVoice';
import { OfflineStatusBanner } from './components/OfflineStatusBanner';
import { FeedbackSection } from './components/FeedbackSection';
import { syncEmergencyRecordToWorker } from './utils/offlineManager';
import { BottomNav } from './components/BottomNav';
import {
  Coordinates,
  getStoredCoords,
  saveStoredCoords,
  getLastRealGpsCoords,
  saveLastRealGpsCoords,
  isVerifiedEmergencyCoords,
  shouldReplaceEmergencyCoords,
  estimateCoordsFromPuntaAltaAddress,
  describePuntaAltaLocation,
  DEFAULT_PUNTA_ALTA_COORDS,
  isWithinPuntaAltaArea,
  fetchIpFallbackCoordinates,
  sortByHaversineDistance,
  reverseGeocodeDetailedLocation
} from './utils/geo';
import {
  loadMedicalRecord,
  MedicalRecord,
  hasMedicalData,
  hasCompletePersonalFicha,
  getMissingCoreFichaFields,
  linkRecordToKeychain,
  fetchRecordFromCloud,
  optimizeRecordPhoto,
  findMatchingLocalHdPhoto,
  recordsMatchSamePerson,
  clearMedicalRecord,
  SAMPLE_DEMO_RECORD,
  getFreshSampleDemoRecord
} from './utils/medicalData';
import {
  fetchSystemConfig,
  getStoredSystemConfig,
  formatCurrency,
  isMembershipUnlockedLocally,
  verifyMercadoPagoPaymentClient,
  verifyMercadoPagoSubscriptionClient,
  isDeviceAuthorizedInConfig,
  SystemConfig
} from './utils/systemConfig';
import {
  getCurrentDeviceHash,
  hashDeviceCode,
  normalizeDeviceCode,
  setLocalDeviceCode
} from './utils/adminDevices';
import { MercadoPagoReturnFeedback } from './components/MembershipGateCard';
import { subscribeToActiveCall, ActiveCall, closeActiveCall, playChirp } from './utils/callHandler';
import {
  PUNTA_ALTA_PHARMACIES,
  getDutyPharmaciesForDate,
  syncDutyScheduleFromServer
} from './data/puntaAltaData';
import {
  speakNaturalSpanish,
  stopVoiceAssistant,
  buildDutyPharmaciesSpeech
} from './utils/voiceAssistant';
import { useAuth } from './context/AuthContext';
import { auth } from './firebase/firebase';
import {
  saveMedicalRecordToFirestore,
  loadMedicalRecordFromFirestore,
  fetchKeychainFromFirestore,
  deleteKeychainFromFirestore,
  verifyKeychainLinkingEligibility,
  KeychainLinkingCheckResult
} from './firebase/firestoreService';
import { usePWAInstall } from './utils/usePWAInstall';
import { logSystemEvent } from './utils/systemTelemetry';
import { DailyMedicationSection } from './components/DailyMedicationSection';
import {
  DailyMedication,
  MEDICATION_DUE_EVENT,
  MedicationDueEventDetail,
  markMedicationTakenToday,
  snoozeMedicationReminder,
  startMedicationReminderLoop
} from './utils/medicationReminders';
import {
  GALACTIC_SOUND_DURATION_MS,
  isGalacticSoundPlaying,
  playGalacticMedicationSound
} from './utils/galacticSound';
import { HeartHandshake, QrCode, Link2, Tag, Settings, X, ShieldCheck, Eye, Lock, Pill, CheckCircle2, Clock, ArrowUp, Volume2, Landmark } from 'lucide-react';
import { safeDownloadPng } from './utils/safePngDownload';

export default function App() {
  const { user, isAdmin, signInWithGoogle } = useAuth();
  const [medicalRecord, setMedicalRecord] = useState<MedicalRecord | null>(null);
  const [isFromLink, setIsFromLink] = useState<boolean>(false);
  const [showFullPortal, setShowFullPortal] = useState<boolean>(false);
  const [isSosModalOpen, setIsSosModalOpen] = useState<boolean>(false);
  const [sosModalFocusTarget, setSosModalFocusTarget] = useState<'contactos' | null>(null);
  const [isQrModalOpen, setIsQrModalOpen] = useState<boolean>(false);
  const [isKeychainModalOpen, setIsKeychainModalOpen] = useState<boolean>(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState<boolean>(false);
  const [installModalTab, setInstallModalTab] = useState<'qr' | 'android' | 'iphone' | 'pc'>('qr');
  const [showScrollTop, setShowScrollTop] = useState<boolean>(false);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  useEffect(() => {
    const getScrollOffset = () =>
      Math.max(
        window.scrollY || 0,
        window.pageYOffset || 0,
        document.documentElement?.scrollTop || 0,
        document.body?.scrollTop || 0
      );

    const onScroll = () => {
      setShowScrollTop(getScrollOffset() > 260);
    };
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll, { capture: true });
  }, []);

  const handleScrollToTop = () => {
    playChirp('click');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    document.documentElement?.scrollTo({ top: 0, behavior: 'smooth' });
    document.body?.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const isMobileUa =
    typeof navigator !== 'undefined' &&
    /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent);
  const defaultInstallTab: 'android' | 'iphone' | 'pc' = isIOS ? 'iphone' : isMobileUa ? 'android' : 'pc';
  const handleQuickInstallOrOpenModal = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setInstallModalTab(defaultInstallTab);
        setIsInstallModalOpen(true);
      }
    } else {
      setInstallModalTab(defaultInstallTab);
      setIsInstallModalOpen(true);
    }
  };
  const [isSystemControlOpen, setIsSystemControlOpen] = useState<boolean>(false);
  const [operatorSessionActive, setOperatorSessionActive] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('vortex_operator_mode_v1') === '1';
    } catch {
      return false;
    }
  });
  const [systemConfig, setSystemConfig] = useState<SystemConfig>(getStoredSystemConfig());
  const [systemConfigLoadedFromCloud, setSystemConfigLoadedFromCloud] = useState<boolean>(false);
  const [currentDeviceHash, setCurrentDeviceHash] = useState<string>('');
  const [pendingDevicePassCode, setPendingDevicePassCode] = useState<string>('');
  const [pendingUrlControlOpen, setPendingUrlControlOpen] = useState<boolean>(false);
  const [citizenPreviewMode, setCitizenPreviewMode] = useState<boolean>(false);
  const isDeviceAuthorized = isDeviceAuthorizedInConfig(systemConfig, currentDeviceHash);
  const hasAnyAuthorizedDevice = (systemConfig.authorizedDeviceHashes?.length || 0) > 0;
  const canOpenMissionControl =
    systemConfig.strictDeviceAccess === false ||
    !hasAnyAuthorizedDevice ||
    isAdmin ||
    isDeviceAuthorized ||
    operatorSessionActive;
  const showOperatorHud = (isAdmin || operatorSessionActive) && !citizenPreviewMode;

  useEffect(() => {
    getCurrentDeviceHash().then(setCurrentDeviceHash).catch(() => {});
  }, []);

  useEffect(() => {
    if (
      systemConfig.strictDeviceAccess !== false &&
      hasAnyAuthorizedDevice &&
      currentDeviceHash &&
      !isAdmin &&
      !isDeviceAuthorized &&
      operatorSessionActive
    ) {
      setOperatorSessionActive(false);
      setCitizenPreviewMode(false);
      try {
        sessionStorage.removeItem('vortex_operator_mode_v1');
      } catch {}
    }
  }, [systemConfig.strictDeviceAccess, hasAnyAuthorizedDevice, currentDeviceHash, isAdmin, isDeviceAuthorized, operatorSessionActive]);

  useEffect(() => {
    if (!pendingDevicePassCode) return;
    let cancelled = false;
    hashDeviceCode(pendingDevicePassCode)
      .then((candidateHash) => {
        if (cancelled) return;
        if (candidateHash && isDeviceAuthorizedInConfig(systemConfig, candidateHash)) {
          setLocalDeviceCode(pendingDevicePassCode);
          setCurrentDeviceHash(candidateHash);
          window.dispatchEvent(new CustomEvent('vortex_device_code_updated'));
          setPendingDevicePassCode('');
          playChirp('success');
          setIsSystemControlOpen(true);
        } else if (systemConfigLoadedFromCloud) {
          setPendingDevicePassCode('');
        }
      })
      .catch(() => {
        if (!cancelled && systemConfigLoadedFromCloud) setPendingDevicePassCode('');
      });
    return () => {
      cancelled = true;
    };
  }, [pendingDevicePassCode, systemConfig, systemConfigLoadedFromCloud]);

  useEffect(() => {
    if (!pendingUrlControlOpen) return;
    if (canOpenMissionControl) {
      setIsSystemControlOpen(true);
      setPendingUrlControlOpen(false);
      return;
    }
    const timer = setTimeout(() => {
      setPendingUrlControlOpen(false);
    }, 3500);
    return () => clearTimeout(timer);
  }, [pendingUrlControlOpen, canOpenMissionControl]);
  const [isPushModalOpen, setIsPushModalOpen] = useState<boolean>(false);
  const [isWelcomeModalOpen, setIsWelcomeModalOpen] = useState<boolean>(false);
  const [welcomeContext, setWelcomeContext] = useState<WelcomeContext>('default');
  const [isTriggeredByScan, setIsTriggeredByScan] = useState<boolean>(false);
  const [isMembershipUnlocked, setIsMembershipUnlocked] = useState<boolean>(() =>
    isMembershipUnlockedLocally()
  );
  const [isRegistrationOpen, setIsRegistrationOpen] = useState<boolean>(false);
  const [isRenewalModalOpen, setIsRenewalModalOpen] = useState<boolean>(false);
  const [mpReturnFeedback, setMpReturnFeedback] = useState<MercadoPagoReturnFeedback | null>(null);
  const [isDemoPreviewOpen, setIsDemoPreviewOpen] = useState<boolean>(false);
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  const [scannedUnlinkedId, setScannedUnlinkedId] = useState<string | null>(null);
  const [isLinkingScannedKeychain, setIsLinkingScannedKeychain] = useState<boolean>(false);
  const [scannedLinkError, setScannedLinkError] = useState<string>('');
  const [scannedLinkConflict, setScannedLinkConflict] = useState<KeychainLinkingCheckResult | null>(null);
  const [confirmClearRecord, setConfirmClearRecord] = useState<boolean>(false);
  const [dutyClockTick, setDutyClockTick] = useState<number>(0);
  const [isSpeakingTopDuty, setIsSpeakingTopDuty] = useState<boolean>(false);
  const [topDutySpokenSubtitle, setTopDutySpokenSubtitle] = useState<string>('');
  const [dueMedicationAlert, setDueMedicationAlert] = useState<{
    medication: DailyMedication;
    isTest?: boolean;
  } | null>(null);
  const [isRepeatingMedSound, setIsRepeatingMedSound] = useState<boolean>(false);

  // Real device GPS/network coordinates (never fabricated with hardcoded Colon 415)
  const [coords, setCoords] = useState<Coordinates | null>(
    () => getStoredCoords() || getLastRealGpsCoords(15 * 60 * 1000)
  );
  // Strictly verified real device GPS/network coordinates for SOS & medical emergencies
  const [emergencyCoords, setEmergencyCoords] = useState<Coordinates | null>(() => getLastRealGpsCoords());
  // Separate coarse IP fallback ONLY for warning/outage diagnostics (never treated as verified GPS)
  const [ipFallbackCoords, setIpFallbackCoords] = useState<Coordinates | null>(null);
  const emergencyCoordsRef = useRef<Coordinates | null>(emergencyCoords);
  emergencyCoordsRef.current = emergencyCoords;
  const gpsPermissionDeniedRef = useRef<boolean>(false);
  const gpsRequestInFlightRef = useRef<boolean>(false);
  const lastIpFallbackAtRef = useRef<number>(0);
  const lastReverseGeocodeRef = useRef<{ lat: number; lng: number; at: number } | null>(null);
  const [travelerWeatherTarget, setTravelerWeatherTarget] = useState<WeatherTargetLocation | null>(null);

  // Synchronized pharmacy radar origin selected in PharmacySection (for consistent Header label)
  const [pharmacyOrigin, setPharmacyOrigin] = useState<{
    coords: Coordinates | null;
    label: string;
    mode: 'gps' | 'manual' | 'domicilio' | 'centro';
  }>(() => {
    try {
      const pref = localStorage.getItem('vortex_preferred_origin_mode_v4');
      if (pref) {
        const p = JSON.parse(pref);
        if (p?.label && /414\s*\/\s*415|col[oó]n\s*415/i.test(String(p.label))) {
          return { coords: null, label: '', mode: 'gps' };
        }
        if (p?.mode && p.mode !== 'gps') {
          return {
            coords: p.coords || null,
            label: p.label || '',
            mode: p.mode
          };
        }
      }
    } catch {}
    return { coords: null, label: '', mode: 'gps' };
  });

  const applyEmergencyCoords = (incoming: Coordinates) => {
    setEmergencyCoords((prev) => (shouldReplaceEmergencyCoords(prev, incoming) ? incoming : prev));
    saveLastRealGpsCoords(incoming);
  };

  const [gpsStatus, setGpsStatus] = useState<string>('Buscando señal GPS real del dispositivo…');

  // Dynamic duty shift label & nearest duty pharmacy for Header
  const currentDutyInfo = useMemo(() => {
    return getDutyPharmaciesForDate(new Date());
  }, [dutyClockTick]);

  const shiftLabel = currentDutyInfo.shiftLabel;

  const effectivePharmacyOrigin = useMemo((): { coords: Coordinates | null; tag: string } => {
    if (pharmacyOrigin.mode === 'manual' && pharmacyOrigin.coords) {
      return { coords: pharmacyOrigin.coords, tag: pharmacyOrigin.label || 'Ubicación elegida' };
    }
    if (pharmacyOrigin.mode === 'domicilio') {
      const dom = estimateCoordsFromPuntaAltaAddress(medicalRecord?.domicilio);
      if (dom) {
        return { coords: dom, tag: 'tu domicilio' };
      }
    }
    if (pharmacyOrigin.mode === 'centro') {
      return { coords: DEFAULT_PUNTA_ALTA_COORDS, tag: 'Centro' };
    }
    if (coords && isVerifiedEmergencyCoords(coords)) {
      return {
        coords,
        tag: isWithinPuntaAltaArea(coords) ? 'tu GPS' : describePuntaAltaLocation(coords)
      };
    }
    return { coords: null, tag: '' };
  }, [pharmacyOrigin, medicalRecord?.domicilio, coords]);

  const headerLocationLabel = useMemo(() => {
    const dutyPharmacies = PUNTA_ALTA_PHARMACIES.filter((p) =>
      currentDutyInfo.pharmacyIds.includes(p.id)
    );
    const pool = dutyPharmacies.length > 0 ? dutyPharmacies : PUNTA_ALTA_PHARMACIES;

    if (!effectivePharmacyOrigin.coords) {
      return 'Farmacias de turno · Activar GPS o elegir calle';
    }

    const sorted = sortByHaversineDistance(pool, effectivePharmacyOrigin.coords);
    const closest = sorted[0];
    if (!closest) return 'Punta Alta · Turno 24h';
    const distLabel =
      closest.distMeters < 1000
        ? `a ${closest.distMeters}m`
        : `a ${(closest.distMeters / 1000).toFixed(1).replace('.', ',')} km`;
    if (pharmacyOrigin.mode === 'gps' && !isWithinPuntaAltaArea(effectivePharmacyOrigin.coords)) {
      const travelerWhere = describePuntaAltaLocation(effectivePharmacyOrigin.coords);
      return `En viaje (${travelerWhere}) · Guardias y servicios locales en Modo Viajero`;
    }
    return `Turno más cercana (${effectivePharmacyOrigin.tag}): ${closest.name} (${distLabel})`;
  }, [effectivePharmacyOrigin, pharmacyOrigin.mode, currentDutyInfo.pharmacyIds]);

  const sortedActiveDutyPharmacies = useMemo(() => {
    const dutyPharmacies = PUNTA_ALTA_PHARMACIES.filter((p) =>
      currentDutyInfo.pharmacyIds.includes(p.id)
    );
    const pool = dutyPharmacies.length > 0 ? dutyPharmacies : PUNTA_ALTA_PHARMACIES;
    const refCoords = effectivePharmacyOrigin.coords || DEFAULT_PUNTA_ALTA_COORDS;
    return sortByHaversineDistance(pool, refCoords);
  }, [currentDutyInfo.pharmacyIds, effectivePharmacyOrigin.coords]);

  const topDutyClosestSummary = useMemo(() => {
    const closest = sortedActiveDutyPharmacies[0];
    if (!closest) return 'Tocá para oír las farmacias de turno de hoy';
    const distLabel =
      closest.distMeters < 1000
        ? `a ${closest.distMeters} m`
        : `a ${(closest.distMeters / 1000).toFixed(1).replace('.', ',')} km`;
    return `Hoy: ${closest.name} (${closest.address} · ${distLabel})`;
  }, [sortedActiveDutyPharmacies]);

  const handleToggleTopDutyVoice = async () => {
    if (isSpeakingTopDuty) {
      stopVoiceAssistant();
      setIsSpeakingTopDuty(false);
      setTopDutySpokenSubtitle('');
      return;
    }

    if (sortedActiveDutyPharmacies.length === 0) return;

    playChirp('click');
    let originDescription = 'Plaza Belgrano (Centro)';
    if (effectivePharmacyOrigin.coords) {
      if (pharmacyOrigin.mode === 'manual' && pharmacyOrigin.label) {
        originDescription = pharmacyOrigin.label;
      } else if (pharmacyOrigin.mode === 'domicilio') {
        originDescription = 'tu domicilio guardado';
      } else if (pharmacyOrigin.mode === 'centro') {
        originDescription = 'Plaza Belgrano (Centro)';
      } else if (
        typeof effectivePharmacyOrigin.coords.accuracy === 'number' &&
        effectivePharmacyOrigin.coords.accuracy > 150
      ) {
        originDescription = 'tu ubicación aproximada por red en Punta Alta';
      } else {
        originDescription = 'tu ubicación GPS actual';
      }
    }

    const text = buildDutyPharmaciesSpeech(
      sortedActiveDutyPharmacies.map((p) => ({ pharmacy: p, distKm: p.distKm })),
      originDescription
    );
    setTopDutySpokenSubtitle(text);
    setIsSpeakingTopDuty(true);

    await speakNaturalSpanish(
      text,
      0.92,
      () => setIsSpeakingTopDuty(true),
      () => {
        setIsSpeakingTopDuty(false);
        setTopDutySpokenSubtitle('');
      },
      () => {
        setIsSpeakingTopDuty(false);
        setTopDutySpokenSubtitle('');
      },
      'sos_banner_duty'
    );
  };

  // Subscribe to call dispatcher, origin changes, duty updates & system config updates
  useEffect(() => {
    const unsubscribe = subscribeToActiveCall((call) => {
      setActiveCall(call);
    });

    const handleConfigUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<SystemConfig>;
      if (customEvent.detail) {
        setSystemConfig(customEvent.detail);
      }
    };
    window.addEventListener('vortex_config_updated', handleConfigUpdated);

    const handleMembershipUpdated = () => {
      setIsMembershipUnlocked(isMembershipUnlockedLocally());
    };
    window.addEventListener('vortex_membership_unlocked', handleMembershipUpdated);

    const handleOriginChanged = (e: Event) => {
      const customEvent = e as CustomEvent<{
        coords?: Coordinates | null;
        label?: string;
        mode?: 'gps' | 'manual' | 'domicilio' | 'centro';
      }>;
      if (customEvent.detail) {
        setPharmacyOrigin({
          coords: customEvent.detail.coords || null,
          label: customEvent.detail.label || '',
          mode: customEvent.detail.mode || 'gps'
        });
      }
    };
    window.addEventListener('vortex_origin_changed', handleOriginChanged);

    const handleRealGpsUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<Coordinates>;
      if (customEvent.detail && isVerifiedEmergencyCoords(customEvent.detail)) {
        setEmergencyCoords((prev) =>
          shouldReplaceEmergencyCoords(prev, customEvent.detail) ? customEvent.detail : prev
        );
      }
    };
    window.addEventListener('vortex_real_gps_updated', handleRealGpsUpdated);

    const handleDutyUpdated = () => {
      setDutyClockTick((t) => t + 1);
    };
    window.addEventListener('vortex_duty_updated', handleDutyUpdated);

    const handleVoiceState = (e: Event) => {
      const detail = (e as CustomEvent<{ active: boolean; sourceId?: string | null }>).detail;
      if (!detail?.active || (detail.sourceId && detail.sourceId !== 'sos_banner_duty')) {
        setIsSpeakingTopDuty(false);
        setTopDutySpokenSubtitle('');
      }
    };
    window.addEventListener('vortex_voice_state', handleVoiceState);

    const handleAppInstalled = () => {
      try {
        localStorage.setItem('vortex_welcome_seen_install_v1', '1');
      } catch {}
      setIsInstallModalOpen(false);
      setIsTriggeredByScan(false);
      setWelcomeContext('installed');
      setIsWelcomeModalOpen(true);
    };
    window.addEventListener('vortex_app_installed', handleAppInstalled);

    // First-time launch of the installed standalone PWA on Android/iOS
    let standaloneTimer: ReturnType<typeof setTimeout> | undefined;
    const isStandaloneLaunch =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (isStandaloneLaunch) {
      let alreadyWelcomed = false;
      try {
        alreadyWelcomed = localStorage.getItem('vortex_welcome_seen_install_v1') === '1';
      } catch {
        alreadyWelcomed = false;
      }
      if (!alreadyWelcomed) {
        standaloneTimer = setTimeout(() => {
          try {
            localStorage.setItem('vortex_welcome_seen_install_v1', '1');
          } catch {}
          setIsTriggeredByScan(false);
          setWelcomeContext('installed');
          setIsWelcomeModalOpen(true);
        }, 450);
      }
    }

    // If opened with ?instalar=1 from preview or direct link, open the Install modal on the matching platform tab
    let installQueryTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const rawEquipoClave = searchParams.get('equipo_clave');
      if (rawEquipoClave) {
        const cleanPass = normalizeDeviceCode(rawEquipoClave);
        searchParams.delete('equipo_clave');
        const cleanQuery = searchParams.toString();
        const cleanUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', cleanUrl);
        if (cleanPass && cleanPass.length >= 6) {
          setPendingDevicePassCode(cleanPass);
        }
      }

      if (searchParams.get('instalar') === '1' && !isStandaloneLaunch) {
        const ua = window.navigator.userAgent.toLowerCase();
        const isIosUa = /iphone|ipad|ipod/.test(ua);
        const isMobileUa = /android|mobile/.test(ua);
        setInstallModalTab(isIosUa ? 'iphone' : isMobileUa ? 'android' : 'pc');
        installQueryTimer = setTimeout(() => {
          setIsInstallModalOpen(true);
        }, 250);
      }

      // Handle Mercado Pago automatic checkout return (verify payment truth strictly on backend)
      const isMpReturn =
        searchParams.get('mp_return') === '1' ||
        searchParams.has('payment_id') ||
        searchParams.has('collection_id');
      if (isMpReturn) {
        const rawPaymentId =
          searchParams.get('payment_id') || searchParams.get('collection_id') || '';
        const mpStatusParam = (
          searchParams.get('mp_status') ||
          searchParams.get('status') ||
          searchParams.get('collection_status') ||
          ''
        ).toLowerCase();
        const extRefParam =
          searchParams.get('external_reference') || searchParams.get('ref') || '';

        const mpKeys = [
          'mp_return',
          'mp_status',
          'ref',
          'collection_id',
          'collection_status',
          'payment_id',
          'status',
          'external_reference',
          'payment_type',
          'merchant_order_id',
          'preference_id',
          'site_id',
          'processing_mode',
          'merchant_account_id'
        ];
        mpKeys.forEach((k) => searchParams.delete(k));
        const cleanQuery = searchParams.toString();
        const cleanUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', cleanUrl);

        if (hasMedicalData(loadMedicalRecord().record)) {
          setIsRenewalModalOpen(true);
        } else {
          setIsRegistrationOpen(true);
        }
        setTimeout(() => {
          document.getElementById('ficha-medica')?.scrollIntoView({ behavior: 'smooth' });
        }, 280);

        if (rawPaymentId && /^\d{5,20}$/.test(rawPaymentId.trim())) {
          setMpReturnFeedback({
            state: 'verifying',
            message: 'Verificando tu pago con Mercado Pago para activar tu membresía…'
          });
          verifyMercadoPagoPaymentClient({
            paymentId: rawPaymentId.trim(),
            externalReference: extRefParam.trim() || undefined
          }).then((res) => {
            if (res.verified) {
              setIsMembershipUnlocked(true);
              playChirp('success');
              setMpReturnFeedback({
                state: 'approved',
                message: `✔ Pago aprobado en Mercado Pago (#${res.paymentId}). ¡Tu Membresía Vortex ID ya quedó activa automáticamente!`
              });
            } else if (res.pending) {
              setMpReturnFeedback({
                state: 'pending',
                message:
                  res.error ||
                  'Tu pago está en proceso de acreditación. Apenas se apruebe podés validar con tu N° de operación.'
              });
            } else {
              setMpReturnFeedback({
                state: 'error',
                message: res.error || 'No pudimos confirmar la aprobación del pago en Mercado Pago.'
              });
            }
          });
        } else if (mpStatusParam === 'failure' || mpStatusParam === 'rejected') {
          setMpReturnFeedback({
            state: 'error',
            message: 'El pago en Mercado Pago no se completó o fue cancelado. Podés reintentar cuando quieras.'
          });
        } else if (mpStatusParam === 'pending' || mpStatusParam === 'in_process') {
          setMpReturnFeedback({
            state: 'pending',
            message: 'Tu pago quedó pendiente en Mercado Pago. Apenas se acredite podés validarlo con tu N° de operación.'
          });
        }
      }

      // Handle Mercado Pago automatic monthly subscription return (Preapproval verification on backend)
      const isMpSubReturn =
        searchParams.get('mp_sub_return') === '1' || searchParams.has('preapproval_id');
      if (isMpSubReturn) {
        const preapprovalIdParam = searchParams.get('preapproval_id') || '';
        const extRefParam = searchParams.get('external_reference') || searchParams.get('ref') || '';

        ['mp_sub_return', 'preapproval_id', 'ref', 'external_reference'].forEach((k) =>
          searchParams.delete(k)
        );
        const cleanQuery = searchParams.toString();
        const cleanUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', cleanUrl);

        if (hasMedicalData(loadMedicalRecord().record)) {
          setIsRenewalModalOpen(true);
        } else {
          setIsRegistrationOpen(true);
        }
        setTimeout(() => {
          document.getElementById('ficha-medica')?.scrollIntoView({ behavior: 'smooth' });
        }, 280);

        setMpReturnFeedback({
          state: 'verifying',
          message: 'Confirmando tu adhesión al Débito Automático con Mercado Pago…'
        });
        verifyMercadoPagoSubscriptionClient({
          preapprovalId: preapprovalIdParam.trim() || undefined,
          externalReference: extRefParam.trim() || undefined
        }).then((res) => {
          if (res.verified) {
            setIsMembershipUnlocked(true);
            playChirp('success');
            setMpReturnFeedback({
              state: 'approved',
              message: `✔ ¡Débito Automático Mensual activado en Mercado Pago! Tu membresía se renovará automáticamente todos los meses.`
            });
          } else if (res.pending) {
            setMpReturnFeedback({
              state: 'pending',
              message:
                res.error ||
                'Tu suscripción quedó pendiente de autorización en Mercado Pago. Si ya autorizaste, reintentá en unos segundos.'
            });
          } else {
            setMpReturnFeedback({
              state: 'error',
              message:
                res.error ||
                'No pudimos confirmar la autorización del débito automático todavía.'
            });
          }
        });
      }
    } catch {
      // ignore URL cleanup errors
    }

    const dutyTimer = setInterval(() => {
      setDutyClockTick((t) => t + 1);
    }, 60000);

    fetchSystemConfig().then((cfg) => {
      setSystemConfig(cfg);
      setSystemConfigLoadedFromCloud(true);
    });

    let lastConfigRefreshAt = Date.now();
    const handleVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastConfigRefreshAt < 15000) return;
      lastConfigRefreshAt = now;
      fetchSystemConfig().then((cfg) => {
        setSystemConfig(cfg);
      });
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    syncDutyScheduleFromServer().then(() => {
      setDutyClockTick((t) => t + 1);
    });

    // Daily Medication Reminder Scheduler
    const stopMedicationLoop = startMedicationReminderLoop();
    const handleMedicationDue = (e: Event) => {
      const detail = (e as CustomEvent<MedicationDueEventDetail>).detail;
      if (detail?.medication) {
        setDueMedicationAlert({ medication: detail.medication, isTest: detail.isTest });
      }
    };
    window.addEventListener(MEDICATION_DUE_EVENT, handleMedicationDue);

    return () => {
      unsubscribe();
      stopMedicationLoop();
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener(MEDICATION_DUE_EVENT, handleMedicationDue);
      window.removeEventListener('vortex_config_updated', handleConfigUpdated);
      window.removeEventListener('vortex_membership_unlocked', handleMembershipUpdated);
      window.removeEventListener('vortex_origin_changed', handleOriginChanged);
      window.removeEventListener('vortex_real_gps_updated', handleRealGpsUpdated);
      window.removeEventListener('vortex_duty_updated', handleDutyUpdated);
      window.removeEventListener('vortex_voice_state', handleVoiceState);
      window.removeEventListener('vortex_app_installed', handleAppInstalled);
      if (standaloneTimer) clearTimeout(standaloneTimer);
      if (installQueryTimer) clearTimeout(installQueryTimer);
      clearInterval(dutyTimer);
    };
  }, []);

  // Load Medical Record on Mount (either from URL hash #d=..., #id=..., localStorage, or Cloud API)
  useEffect(() => {
    const initRecord = async () => {
      const { record, isFromLink: fromLink, scannedKeychainNumber, isUnlinkedScannedKeychain } = loadMedicalRecord();
      let active = record;

      if (active) {
        // When scanning a QR on the same device, immediately restore the stored 400x400 HD portrait
        if (fromLink) {
          const localHd = findMatchingLocalHdPhoto(active);
          if (localHd) {
            active = { ...active, foto: localHd };
          }
        }

        setMedicalRecord(active);
        syncEmergencyRecordToWorker(active);
        setIsFromLink(fromLink);
        if (fromLink) {
          setShowFullPortal(false);
        }

        // Preserve HD foto (400x400) while upgrading any legacy blurry <=950B QR portrait to crisp 128x128
        let shouldUpgradeQr = false;
        if (!fromLink && active.foto) {
          const hasLegacyTinyQr = Boolean(
            active.fotoQr && active.fotoQr.length <= 950 && active.foto.length > 3000
          );
          let alreadyAttemptedUpgrade = false;
          try {
            alreadyAttemptedUpgrade = Boolean(sessionStorage.getItem('vortex_qr_hd_upgraded_v2'));
          } catch {
            alreadyAttemptedUpgrade = false;
          }
          if (
            !active.fotoQr ||
            active.fotoQr.length > 1650 ||
            active.foto.length > 55000 ||
            (hasLegacyTinyQr && !alreadyAttemptedUpgrade)
          ) {
            shouldUpgradeQr = true;
            try {
              sessionStorage.setItem('vortex_qr_hd_upgraded_v2', '1');
            } catch {
              // ignore
            }
          }
        }

        if (shouldUpgradeQr) {
          optimizeRecordPhoto(active, true).then((optimized) => {
            if (
              optimized.foto !== active?.foto ||
              optimized.fotoQr !== active?.fotoQr
            ) {
              setMedicalRecord((prev) =>
                prev
                  ? { ...prev, foto: optimized.foto, fotoQr: optimized.fotoQr }
                  : optimized
              );
              syncEmergencyRecordToWorker(optimized);
            }
          });
        }

        // Hydrate HD photo/data from Firestore & Cloud API if active record came from a link or lacks HD portrait
        if (active.keychainId) {
          Promise.all([
            fetchKeychainFromFirestore(active.keychainId).catch(() => null),
            fetchRecordFromCloud(active.keychainId).catch(() => null)
          ]).then(([fsRec, apiRec]) => {
            const candidates = [fsRec, apiRec].filter(Boolean) as MedicalRecord[];
            setMedicalRecord((prev) => {
              const base = prev || active!;
              let bestFoto = base.foto || '';
              for (const cand of candidates) {
                if (
                  cand.foto &&
                  cand.foto.startsWith('data:image/') &&
                  cand.foto.length > bestFoto.length
                ) {
                  bestFoto = cand.foto;
                }
              }
              if (!bestFoto || bestFoto === base.foto) return base;
              const updated = { ...base, foto: bestFoto };
              syncEmergencyRecordToWorker(updated);
              return updated;
            });
          });
        } else if (!active.foto || active.foto.length < 3000) {
          Promise.all([
            fetchRecordFromCloud().catch(() => null),
            user?.uid ? loadMedicalRecordFromFirestore(user.uid).catch(() => null) : Promise.resolve(null)
          ]).then(([apiRec, fsUserRec]) => {
            const candidates = [fsUserRec, apiRec].filter(Boolean) as MedicalRecord[];
            setMedicalRecord((prev) => {
              const base = prev || active!;
              let bestFoto = base.foto || '';
              for (const cand of candidates) {
                if (
                  cand.foto &&
                  cand.foto.startsWith('data:image/') &&
                  cand.foto.length > bestFoto.length + 1000 &&
                  (!fromLink || recordsMatchSamePerson(base, cand))
                ) {
                  bestFoto = cand.foto;
                }
              }
              if (!bestFoto || bestFoto === base.foto) return base;
              const updated = { ...base, foto: bestFoto };
              syncEmergencyRecordToWorker(updated);
              return updated;
            });
          });
        }
      } else if (scannedKeychainNumber) {
        // Query Firestore or cloud backend for this physical keychain (never crash if offline/blocked)
        let cloudRecord: MedicalRecord | null = null;
        try {
          cloudRecord = await fetchKeychainFromFirestore(scannedKeychainNumber);
        } catch {
          cloudRecord = null;
        }
        if (!cloudRecord) {
          cloudRecord = await fetchRecordFromCloud(scannedKeychainNumber);
        }
        if (cloudRecord && hasMedicalData(cloudRecord)) {
          setMedicalRecord(cloudRecord);
          setIsFromLink(true);
          setShowFullPortal(false);
          setScannedUnlinkedId(null);
        } else if (isUnlinkedScannedKeychain) {
          setScannedUnlinkedId(scannedKeychainNumber);
          let localOwnerRecord: MedicalRecord | null = null;
          try {
            const rawLocal = localStorage.getItem('vortexid');
            if (rawLocal) {
              const parsedLocal = JSON.parse(rawLocal) as MedicalRecord;
              if (hasMedicalData(parsedLocal)) {
                localOwnerRecord = parsedLocal;
              }
            }
          } catch {
            localOwnerRecord = null;
          }
          setMedicalRecord(localOwnerRecord);
        }
      } else {
        // Option 2: Brand new installation starts completely empty!
        // No dummy or preloaded data is forced onto new visitors.
        setMedicalRecord(null);
      }

      // Check private operator URL route (?cmd=control, ?admin=1, #control)
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const wantsControl =
          urlParams.get('cmd') === 'control' ||
          urlParams.get('admin') === '1' ||
          window.location.hash === '#control';
        if (wantsControl) {
          setPendingUrlControlOpen(true);
          if (urlParams.has('cmd') || urlParams.has('admin')) {
            urlParams.delete('cmd');
            urlParams.delete('admin');
            const cleanQuery = urlParams.toString();
            const cleanUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}${window.location.hash === '#control' ? '' : window.location.hash}`;
            window.history.replaceState({}, '', cleanUrl);
          } else if (window.location.hash === '#control') {
            window.history.replaceState({}, '', `${window.location.pathname}${window.location.search}`);
          }
        }
      } catch {}

      // Check if user entered via QR code scan or referral (?alta=1, ?welcome=1, ?scan=new, #bienvenido)
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const isAltaParam = urlParams.get('alta') === '1';
        const isWelcomeParam =
          isAltaParam ||
          urlParams.get('welcome') === '1' ||
          urlParams.get('scan') === 'new' ||
          urlParams.get('origen') === 'qr' ||
          window.location.hash === '#bienvenido';

        if (isWelcomeParam && !active && !scannedKeychainNumber) {
          clearMedicalRecord();
          setMedicalRecord(null);
          setIsFromLink(false);
          setShowFullPortal(true);
          setScannedUnlinkedId(null);
          if (isAltaParam || window.location.hash === '#ficha-medica') {
            setIsRegistrationOpen(true);
            setTimeout(() => {
              document.getElementById('ficha-medica')?.scrollIntoView({ behavior: 'smooth' });
            }, 250);
          } else {
            setIsTriggeredByScan(true);
            setWelcomeContext('scan');
            setIsWelcomeModalOpen(true);
          }
        }
      } catch {}
    };

    initRecord();

    window.addEventListener('hashchange', initRecord);

    return () => {
      window.removeEventListener('hashchange', initRecord);
    };
  }, []);

  // Multi-Stage Geolocation Watcher (fast GPS + network triangulation + throttled IP diagnostic)
  const requestGeolocation = (forceFresh = false) => {
    const isForced = forceFresh === true;
    if (isForced) {
      gpsPermissionDeniedRef.current = false;
    }

    const tryThrottledIpFallback = (onResult: (ipCoords: Coordinates | null) => void) => {
      const now = Date.now();
      if (!isForced && now - lastIpFallbackAtRef.current < 60000) {
        onResult(null);
        return;
      }
      lastIpFallbackAtRef.current = now;
      fetchIpFallbackCoordinates()
        .then(onResult)
        .catch(() => onResult(null));
    };

    const tryThrottledReverseGeocode = (c: Coordinates, onResolved: (cityLabel: string) => void) => {
      const prev = lastReverseGeocodeRef.current;
      const now = Date.now();
      if (
        !isForced &&
        prev &&
        now - prev.at < 60000 &&
        Math.abs(prev.lat - c.lat) < 0.0045 &&
        Math.abs(prev.lng - c.lng) < 0.0045
      ) {
        return;
      }
      lastReverseGeocodeRef.current = { lat: c.lat, lng: c.lng, at: now };
      reverseGeocodeDetailedLocation(c)
        .then((place) => {
          if (!place) return;
          const cityLabel = [place.locality, place.state].filter(Boolean).join(', ') || place.displayLabel;
          onResolved(cityLabel);
        })
        .catch(() => {});
    };

    if (!('geolocation' in navigator)) {
      setGpsStatus('⚠️ Este navegador no soporta GPS. Indicá tu esquina o localidad manualmente.');
      tryThrottledIpFallback((ipCoords) => {
        if (ipCoords) {
          setIpFallbackCoords(ipCoords);
          if (isWithinPuntaAltaArea(ipCoords)) {
            setGpsStatus('⚠️ Sin GPS hardware · Red aproximada en Punta Alta (confirmar esquina).');
          }
        }
      });
      return;
    }

    if (!isForced && (gpsPermissionDeniedRef.current || gpsRequestInFlightRef.current)) {
      return;
    }

    gpsRequestInFlightRef.current = true;
    setGpsStatus(isForced ? 'Actualizando GPS en vivo…' : 'Buscando señal GPS real del dispositivo…');

    const handleCoarseBrowserFix = (lat: number, lng: number, acc: number) => {
      const coarseHint: Coordinates = {
        lat,
        lng,
        accuracy: acc,
        source: 'ip',
        timestamp: Date.now()
      };
      setIpFallbackCoords(coarseHint);
      const kmApprox = Math.max(1, Math.round(acc / 1000));
      setGpsStatus(
        `⚠️ Señal de red muy aproximada (±${kmApprox} km · no exacta). Activá GPS preciso o escribí tu localidad.`
      );
    };

    const applyVerifiedDeviceCoords = (
      rawLat: number,
      rawLng: number,
      acc: number,
      source: 'gps' | 'network',
      statusPrefix: string
    ) => {
      gpsPermissionDeniedRef.current = false;
      const nextCoords: Coordinates = {
        lat: rawLat,
        lng: rawLng,
        accuracy: acc,
        source,
        timestamp: Date.now()
      };
      if (isForced) {
        setEmergencyCoords(nextCoords);
        setCoords(nextCoords);
        saveLastRealGpsCoords(nextCoords);
      } else {
        applyEmergencyCoords(nextCoords);
        setCoords((prev) => (shouldReplaceEmergencyCoords(prev, nextCoords) ? nextCoords : prev));
      }
      saveStoredCoords(nextCoords);
      const zone = describePuntaAltaLocation(nextCoords);
      setGpsStatus(`${statusPrefix} (±${acc}m · ${zone})`);

      if (!isWithinPuntaAltaArea(nextCoords)) {
        tryThrottledReverseGeocode(nextCoords, (cityLabel) => {
          setCoords((prev) =>
            prev && Math.abs(prev.lat - rawLat) < 0.005 && Math.abs(prev.lng - rawLng) < 0.005
              ? { ...prev, label: cityLabel }
              : prev
          );
          setGpsStatus(`${statusPrefix} (±${acc}m · ${cityLabel})`);
        });
      }
    };

    // Stage 1: High accuracy GPS hardware
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        gpsRequestInFlightRef.current = false;
        const acc = Math.round(pos.coords.accuracy || 15);
        if (acc > 1500) {
          handleCoarseBrowserFix(pos.coords.latitude, pos.coords.longitude, acc);
          return;
        }
        applyVerifiedDeviceCoords(
          pos.coords.latitude,
          pos.coords.longitude,
          acc,
          acc > 250 ? 'network' : 'gps',
          '📍 GPS en vivo'
        );
      },
      (err) => {
        // Stage 2: If timeout or unavailable, fallback to device WiFi/cell network geolocation
        if (err.code === 2 || err.code === 3) {
          logSystemEvent({
            level: 'warn',
            category: 'gps',
            source: 'Geolocalización',
            message:
              err.code === 3
                ? 'Timeout al obtener GPS de alta precisión; usando red WiFi/celular'
                : 'Señal satelital GPS no disponible; intentando red WiFi/celular',
            detail: err.message
          });
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              gpsRequestInFlightRef.current = false;
              const acc = Math.round(pos.coords.accuracy || 120);
              if (acc > 1500) {
                handleCoarseBrowserFix(pos.coords.latitude, pos.coords.longitude, acc);
                return;
              }
              applyVerifiedDeviceCoords(
                pos.coords.latitude,
                pos.coords.longitude,
                acc,
                'network',
                '📍 Ubicación por red móvil/WiFi'
              );
            },
            (fallbackErr) => {
              gpsRequestInFlightRef.current = false;
              logSystemEvent({
                level: 'error',
                category: 'gps',
                source: 'Geolocalización',
                message: 'Fallo total de GPS y triangulación por red; consultando IP aproximada',
                detail: fallbackErr?.message || `Código ${fallbackErr?.code}`
              });
              // Coarse IP fallback ONLY stored as non-verified diagnostic hint
              tryThrottledIpFallback((ipCoords) => {
                if (ipCoords) {
                  setIpFallbackCoords(ipCoords);
                  if (isWithinPuntaAltaArea(ipCoords)) {
                    setGpsStatus('⚠️ Sin GPS satelital · Red aproximada en Punta Alta (no exacta).');
                  } else {
                    setGpsStatus(
                      `⚠️ Sin GPS satelital (${ipCoords.label ? `red detectada en ${ipCoords.label}` : 'ubicación no exacta'}). Activá Ubicación o elegí tu localidad.`
                    );
                  }
                } else {
                  setGpsStatus('⚠️ Sin señal GPS en este momento. Verificá tener Ubicación activa o elegí tu localidad.');
                }
              });
            },
            {
              enableHighAccuracy: false,
              timeout: 5000,
              maximumAge: isForced ? 0 : 30000
            }
          );
        } else if (err.code === 1) {
          gpsRequestInFlightRef.current = false;
          gpsPermissionDeniedRef.current = true;
          logSystemEvent({
            level: 'error',
            category: 'gps',
            source: 'Geolocalización',
            message: 'Permiso de GPS denegado por el usuario o navegador',
            detail: err.message || 'PERMISSION_DENIED'
          });
          // Permission denied -> record IP diagnostic only once, never keep polling
          tryThrottledIpFallback((ipCoords) => {
            if (ipCoords) {
              setIpFallbackCoords(ipCoords);
            }
            setGpsStatus('⚠️ Permiso GPS bloqueado. Activá Ubicación en tu navegador o elegí tu localidad manualmente.');
          });
        } else {
          gpsRequestInFlightRef.current = false;
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: isForced ? 0 : 10000
      }
    );
  };

  // Continuous geolocation watch + auto-refresh when app wakes from background or lacks fresh GPS
  useEffect(() => {
    const timer = setTimeout(() => {
      requestGeolocation();
    }, 350);

    let watchId: number | undefined;
    if ('geolocation' in navigator) {
      try {
        watchId = navigator.geolocation.watchPosition(
          (pos) => {
            gpsPermissionDeniedRef.current = false;
            const acc = Math.round(pos.coords.accuracy || 15);
            if (acc > 1500) {
              setIpFallbackCoords({
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
                accuracy: acc,
                source: 'ip',
                timestamp: Date.now()
              });
              return;
            }
            const nextCoords: Coordinates = {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              accuracy: acc,
              source: acc > 250 ? 'network' : 'gps',
              timestamp: Date.now()
            };
            applyEmergencyCoords(nextCoords);
            setCoords((prev) => (shouldReplaceEmergencyCoords(prev, nextCoords) ? nextCoords : prev));
            saveStoredCoords(nextCoords);
            const zone = describePuntaAltaLocation(nextCoords);
            setGpsStatus(`📍 GPS en vivo (±${acc}m · ${zone})`);
            if (!isWithinPuntaAltaArea(nextCoords)) {
              const prevGeo = lastReverseGeocodeRef.current;
              const now = Date.now();
              if (
                !prevGeo ||
                now - prevGeo.at >= 60000 ||
                Math.abs(prevGeo.lat - nextCoords.lat) >= 0.0045 ||
                Math.abs(prevGeo.lng - nextCoords.lng) >= 0.0045
              ) {
                lastReverseGeocodeRef.current = { lat: nextCoords.lat, lng: nextCoords.lng, at: now };
                reverseGeocodeDetailedLocation(nextCoords)
                  .then((place) => {
                    if (!place) return;
                    const cityLabel = [place.locality, place.state].filter(Boolean).join(', ') || place.displayLabel;
                    setGpsStatus(`📍 GPS en vivo (±${acc}m · ${cityLabel})`);
                  })
                  .catch(() => {});
              }
            }
          },
          () => {
            // Keep existing coords if watch temporarily loses signal
          },
          {
            enableHighAccuracy: true,
            maximumAge: 10000,
            timeout: 15000
          }
        );
      } catch {
        // ignore
      }
    }

    const handleVisibilityRefresh = () => {
      if (document.visibilityState === 'visible' && !gpsPermissionDeniedRef.current) {
        const last = getLastRealGpsCoords(20000);
        if (!last) {
          requestGeolocation();
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityRefresh);

    const retryTimer = setInterval(() => {
      if (gpsPermissionDeniedRef.current || gpsRequestInFlightRef.current) return;
      const curr = emergencyCoordsRef.current;
      const isMissingOrStale =
        !curr ||
        !curr.timestamp ||
        Date.now() - curr.timestamp > 60000;
      if (isMissingOrStale && document.visibilityState === 'visible') {
        requestGeolocation();
      }
    }, 60000);

    return () => {
      clearTimeout(timer);
      clearInterval(retryTimer);
      document.removeEventListener('visibilitychange', handleVisibilityRefresh);
      if (watchId !== undefined && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchId);
      }
    };
  }, []);

  // Synchronize user's private emergency record with Firestore when signed in
  useEffect(() => {
    if (!user) return;
    if (!medicalRecord) {
      loadMedicalRecordFromFirestore(user.uid)
        .then((cloudRec) => {
          if (cloudRec && hasMedicalData(cloudRec)) {
            setMedicalRecord(cloudRec);
            syncEmergencyRecordToWorker(cloudRec);
          }
        })
        .catch(() => {});
    } else if (isFromLink && (!medicalRecord.foto || medicalRecord.foto.length < 3000)) {
      loadMedicalRecordFromFirestore(user.uid)
        .then((cloudRec) => {
          if (
            cloudRec?.foto &&
            cloudRec.foto.startsWith('data:image/') &&
            cloudRec.foto.length > (medicalRecord.foto?.length || 0) + 1000 &&
            recordsMatchSamePerson(medicalRecord, cloudRec)
          ) {
            setMedicalRecord((prev) => {
              if (!prev) return prev;
              const updated = { ...prev, foto: cloudRec.foto };
              syncEmergencyRecordToWorker(updated);
              return updated;
            });
          }
        })
        .catch(() => {});
    } else if (!isFromLink && hasMedicalData(medicalRecord)) {
      // Back up locally saved record & linked keychain ID to Firestore once signed in
      saveMedicalRecordToFirestore(medicalRecord, user.uid).catch(() => {});
    }
  }, [user]);

  const openMedicalRegistration = () => {
    setIsRegistrationOpen(true);
    setTimeout(() => {
      const section = document.getElementById('ficha-medica');
      if (section) {
        section.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const firstInput = section.querySelector<HTMLInputElement>('#ficha-field-nombre input');
        firstInput?.focus();
      }
    }, 120);
  };

  const handleRecordUpdated = (updatedRecord: MedicalRecord) => {
    const hadCompleteBefore = hasCompletePersonalFicha(medicalRecord);
    setMedicalRecord(updatedRecord);
    setIsRegistrationOpen(false);
    syncEmergencyRecordToWorker(updatedRecord);
    if (user) {
      saveMedicalRecordToFirestore(updatedRecord, user.uid).catch(() => {});
    }
    if (!hadCompleteBefore && hasCompletePersonalFicha(updatedRecord) && !isFromLink) {
      setIsSosModalOpen(false);
      setIsQrModalOpen(false);
      setIsTriggeredByScan(false);
      setWelcomeContext('data_saved');
      setIsWelcomeModalOpen(true);
      try {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {}
    }
  };

  const hasData = hasMedicalData(medicalRecord);
  const hasCompleteFicha = hasCompletePersonalFicha(medicalRecord);
  const missingCoreFields = getMissingCoreFichaFields(medicalRecord);

  const handlePrimarySosAction = () => {
    playChirp('click');
    if (!hasData) {
      openMedicalRegistration();
    } else {
      setIsSosModalOpen(true);
    }
  };

  return (
    <div className="min-h-screen text-slate-900 dark:text-[#eaf3ff] pb-[calc(7.5rem+env(safe-area-inset-bottom,0px))] sm:pb-28 px-3 sm:px-4 max-w-xl sm:max-w-2xl mx-auto overflow-x-clip selection:bg-[#37c8ff]/30">
      {/* Offline Status & Life-Saving Assurance Banner */}
      <OfflineStatusBanner
        medicalRecord={medicalRecord}
        onOpenSos={handlePrimarySosAction}
      />

      {/* Rescuer Emergency Mode: When another person scans the QR keychain, show ONLY the medical rescue sheet */}
      {isFromLink && medicalRecord && !showFullPortal ? (
        <>
          <div className="pt-3 pb-2.5 px-1 flex items-center justify-between gap-2 border-b border-slate-200 dark:border-[#162d59]/80 mb-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-[#061229] border border-sky-500/70 dark:border-cyan-400/70 overflow-hidden shrink-0 shadow-sm dark:shadow-[0_0_12px_rgba(55,200,255,0.2)]">
                <img
                  src="/assets/aistudio/image__2__7d12aee0.png"
                  alt="Logo Vortex ID"
                  className="w-full h-full object-contain translate-y-[7%] scale-[1.52]"
                />
              </div>
              <div className="min-w-0 leading-none">
                <span className="block text-sm font-black font-heading text-slate-900 dark:text-white uppercase tracking-wider truncate">
                  Vortex ID · Modo Socorrista
                </span>
                <span className="block text-[10px] font-mono text-sky-700 dark:text-cyan-300/80 uppercase tracking-widest mt-0.5 truncate">
                  Protocolo Auxilio · Punta Alta
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowFullPortal(true)}
              className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 dark:bg-[#08132c] dark:hover:bg-[#10244d] border border-slate-300 dark:border-[#24478a] text-[11px] text-sky-700 dark:text-cyan-300 hover:text-slate-950 dark:hover:text-white font-semibold shrink-0 transition"
            >
              Ver portal →
            </button>
          </div>

          <ResponderEmergencyView
            record={medicalRecord}
            coords={coords}
            emergencyCoords={emergencyCoords}
            ipFallback={ipFallbackCoords}
            onRequestCoords={requestGeolocation}
            gpsStatus={gpsStatus}
            onOpenPortal={() => setShowFullPortal(true)}
            onOpenInstallGuide={() => setIsInstallModalOpen(true)}
          />
        </>
      ) : (
        <>
          {/* Compact Top Command Bar */}
          <Header
            onOpenCommand={canOpenMissionControl ? () => setIsSystemControlOpen(true) : undefined}
            showCommandButton={canOpenMissionControl}
            onInstallApp={handleQuickInstallOrOpenModal}
            isInstallable={isInstallable}
            isInstalled={isInstalled}
          />

          {/* Exclusive Operator Command HUD (Never visible to citizens) */}
          {showOperatorHud && !isFromLink && (
            <div className="my-2.5 px-3 py-2 rounded-xl bg-gradient-to-r from-amber-50 via-white to-sky-50 dark:from-amber-950/80 dark:via-[#161205] dark:to-[#081533] border border-amber-400/80 dark:border-amber-400/60 flex flex-wrap items-center justify-between gap-2 text-xs shadow-sm dark:shadow-lg">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" aria-hidden="true" />
                <span className="font-black text-amber-900 dark:text-amber-200 tracking-wide uppercase text-[10px] sm:text-[11px] truncate">
                  Modo Comando · {systemConfig.isMembershipRequired ? 'Bloqueo ON' : 'Prueba Abierta'} · {formatCurrency(systemConfig.monthlyFee)}/mes
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsSystemControlOpen(true)}
                  className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-gray-950 font-black text-[11px] flex items-center gap-1 transition active:scale-95"
                >
                  <Settings className="w-3 h-3" aria-hidden="true" />
                  <span>Control General</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCitizenPreviewMode(true)}
                  className="px-2.5 py-1 rounded-lg bg-white hover:bg-sky-50 dark:bg-[#081533] dark:hover:bg-[#102658] border border-sky-400/60 dark:border-cyan-400/50 text-sky-800 dark:text-cyan-200 font-bold text-[11px] flex items-center gap-1 transition"
                  title="Ocultar barra de operador temporalmente para ver la app como un ciudadano"
                >
                  <Eye className="w-3 h-3" aria-hidden="true" />
                  <span className="hidden sm:inline">Vista Ciudadana</span>
                </button>
                {operatorSessionActive && !isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setOperatorSessionActive(false);
                      setCitizenPreviewMode(false);
                      try {
                        sessionStorage.removeItem('vortex_operator_mode_v1');
                      } catch {}
                    }}
                    className="px-2 py-1 rounded-lg bg-red-50 hover:bg-red-100 dark:bg-black/50 dark:hover:bg-red-950/70 border border-red-400/60 dark:border-red-400/40 text-red-700 dark:text-red-200 font-bold text-[11px] flex items-center gap-1 transition"
                    title="Cerrar sesión de operador"
                  >
                    <Lock className="w-3 h-3" aria-hidden="true" />
                    <span className="hidden sm:inline">Bloquear</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {citizenPreviewMode && (isAdmin || operatorSessionActive) && !isFromLink && (
            <div className="my-2 flex justify-end">
              <button
                type="button"
                onClick={() => setCitizenPreviewMode(false)}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#07132c] border border-amber-500/60 dark:border-amber-400/40 text-amber-800 dark:text-amber-200/90 hover:text-slate-950 dark:hover:text-white text-[10px] font-bold flex items-center gap-1 transition"
              >
                <ShieldCheck className="w-3 h-3 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                <span>Restaurar barra Comando</span>
              </button>
            </div>
          )}

          {/* Sticky Return Bar for Responders who temporarily switched to Portal View */}
          {isFromLink && medicalRecord && (
            <div className="sticky top-2 z-40 my-3 p-3 rounded-2xl bg-gradient-to-r from-red-700 via-rose-600 to-red-700 text-white flex items-center justify-between shadow-2xl border-2 border-white/90">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-yellow-300 shrink-0" />
                <span className="text-xs font-black uppercase tracking-wide truncate">
                  Asistiendo a: {medicalRecord.nombre}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowFullPortal(false)}
                className="px-3 py-1.5 bg-white hover:bg-yellow-100 text-red-700 font-black text-xs rounded-xl shadow active:scale-95 transition shrink-0"
              >
                Volver a Ficha SOS
              </button>
            </div>
          )}

          {/* Daily Medication Reminder Banner */}
          {dueMedicationAlert && !isFromLink && (
            <div className="sticky top-2 z-40 my-3 p-3.5 rounded-2xl bg-gradient-to-r from-indigo-50 via-cyan-50 to-sky-50 dark:from-[#0b1033] dark:via-[#0b2354] dark:to-[#083344] border-2 border-indigo-400 dark:border-cyan-400 shadow-[0_8px_28px_rgba(34,211,238,0.28)] text-slate-900 dark:text-white animate-fade-in">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-cyan-500/20 border border-indigo-400 dark:border-cyan-400 flex items-center justify-center text-indigo-700 dark:text-cyan-300 shrink-0 mt-0.5 shadow-inner">
                    <Pill className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-black uppercase tracking-wider text-sky-700 dark:text-cyan-300">
                        {dueMedicationAlert.isTest
                          ? 'Recordatorio de prueba'
                          : 'Recordatorio de medicación'}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-white dark:bg-black/40 border border-sky-300 dark:border-cyan-500/40 text-sky-800 dark:text-cyan-200 font-mono text-[10px] font-bold">
                        {dueMedicationAlert.medication.time} hs
                      </span>
                    </div>
                    <p className="text-sm sm:text-base font-black text-slate-900 dark:text-white mt-0.5">
                      {dueMedicationAlert.medication.name}
                      {dueMedicationAlert.medication.dose
                        ? ` · ${dueMedicationAlert.medication.dose}`
                        : ''}
                    </p>
                    {dueMedicationAlert.medication.notes && (
                      <p className="text-xs text-slate-700 dark:text-cyan-100/90">
                        {dueMedicationAlert.medication.notes}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDueMedicationAlert(null)}
                  className="p-1 rounded-lg text-slate-500 dark:text-cyan-200 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 transition shrink-0"
                  aria-label="Cerrar recordatorio"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                {!dueMedicationAlert.isTest && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        playChirp('success');
                        markMedicationTakenToday(dueMedicationAlert.medication.id, true);
                        setDueMedicationAlert(null);
                      }}
                      className="flex-1 min-w-[140px] py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-[#050b1f] font-black text-xs flex items-center justify-center gap-1.5 shadow active:scale-95 transition"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Ya la tomé</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playChirp('click');
                        snoozeMedicationReminder(dueMedicationAlert.medication.id, 10);
                        setDueMedicationAlert(null);
                      }}
                      className="py-2 px-3 rounded-xl bg-white hover:bg-slate-100 dark:bg-[#07122c] dark:hover:bg-[#0f275e] border border-sky-300 dark:border-cyan-400/50 text-sky-800 dark:text-cyan-200 font-bold text-xs flex items-center gap-1.5 transition active:scale-95"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>Posponer 10 min</span>
                    </button>
                  </>
                )}
                {dueMedicationAlert.isTest && (
                  <button
                    type="button"
                    onClick={() => setDueMedicationAlert(null)}
                    className="py-1.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 dark:bg-cyan-500 dark:hover:bg-cyan-400 text-white dark:text-[#050b1f] font-bold text-xs transition"
                  >
                    Entendido
                  </button>
                )}
                <button
                  type="button"
                  disabled={isRepeatingMedSound}
                  aria-busy={isRepeatingMedSound}
                  onClick={() => {
                    if (isRepeatingMedSound || isGalacticSoundPlaying()) return;
                    if (playGalacticMedicationSound(true)) {
                      setIsRepeatingMedSound(true);
                      window.setTimeout(() => setIsRepeatingMedSound(false), GALACTIC_SOUND_DURATION_MS);
                    }
                  }}
                  className={`py-1.5 px-2.5 rounded-xl border font-bold text-xs flex items-center gap-1 transition ${
                    isRepeatingMedSound
                      ? 'bg-indigo-200 dark:bg-indigo-800/60 border-indigo-400 text-indigo-900 dark:text-indigo-100 cursor-wait opacity-80'
                      : 'bg-indigo-100 hover:bg-indigo-200 dark:bg-indigo-500/20 dark:hover:bg-indigo-500/35 border-indigo-300 dark:border-indigo-400/50 text-indigo-800 dark:text-indigo-200 active:scale-95'
                  }`}
                  title="Volver a escuchar sonido galáctico"
                >
                  <Volume2 className={`w-3.5 h-3.5 ${isRepeatingMedSound ? 'animate-pulse' : ''}`} />
                  <span>{isRepeatingMedSound ? 'Reproduciendo…' : 'Repetir sonido'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Unlinked Keychain Detected Prompt Banner */}
          {scannedUnlinkedId && (
            <div className="my-3 p-4 rounded-2xl bg-gradient-to-r from-amber-50 via-yellow-50 to-sky-50 dark:from-amber-950 dark:via-[#1e1b0a] dark:to-[#0d2252] border-2 border-amber-500 dark:border-amber-400 shadow-xl space-y-2.5 animate-fade-in">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-500/20 border border-amber-500 dark:border-amber-400 flex items-center justify-center text-xl shrink-0">
                    🏷️
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <span>Llavero Físico #{scannedUnlinkedId} Detectado</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-black">Nuevo</span>
                    </h3>
                    <p className="text-xs text-amber-900 dark:text-amber-200/90 mt-0.5 leading-snug">
                      {hasData
                        ? user
                          ? `Detectamos que ya tenés tu ficha médica cargada (${medicalRecord?.nombre}). ¿Querés vincular este llavero en la nube con 1 clic?`
                          : `Ya tenés tu ficha cargada (${medicalRecord?.nombre}). Conectá Google para asociar el #${scannedUnlinkedId} en la nube y que otro celular pueda verlo.`
                        : 'Cargá tu ficha médica e iniciá sesión con Google para asociarla a este llavero físico en 1 clic.'}
                    </p>
                  </div>
                </div>
                {hasData ? (
                  <button
                    type="button"
                    disabled={isLinkingScannedKeychain}
                    onClick={async () => {
                      if (!medicalRecord || !scannedUnlinkedId) return;
                      setScannedLinkError('');
                      setScannedLinkConflict(null);
                      setIsLinkingScannedKeychain(true);
                      try {
                        let activeUser = auth.currentUser || user;
                        if (!activeUser) {
                          await signInWithGoogle();
                          activeUser = auth.currentUser;
                        }
                        if (!activeUser) {
                          setScannedLinkError('Conectá tu cuenta Google para poder subir el llavero a la nube.');
                          return;
                        }
                        const eligibility = await verifyKeychainLinkingEligibility(
                          scannedUnlinkedId,
                          medicalRecord,
                          activeUser.uid
                        );
                        if (!eligibility.canProceed || eligibility.requiresConfirmation) {
                          setScannedLinkConflict(eligibility);
                          setScannedLinkError(eligibility.message);
                          return;
                        }
                        await saveMedicalRecordToFirestore(
                          { ...medicalRecord, keychainId: scannedUnlinkedId },
                          activeUser.uid
                        );
                        const updated = linkRecordToKeychain(scannedUnlinkedId, medicalRecord);
                        handleRecordUpdated(updated);
                        setScannedUnlinkedId(null);
                        setScannedLinkConflict(null);
                        setIsQrModalOpen(true);
                      } catch (err: unknown) {
                        const msg = err instanceof Error ? err.message : '';
                        if (/popup-closed-by-user|cancelled/i.test(msg)) {
                          setScannedLinkError('Cancelaste el acceso con Google. Conectalo para vincular el llavero en la nube.');
                        } else if (/permission|insufficient/i.test(msg)) {
                          setScannedLinkError(`El llavero #${scannedUnlinkedId} ya pertenece a otro titular.`);
                        } else {
                          setScannedLinkError('No se pudo vincular el llavero en la nube. Intentá nuevamente.');
                        }
                      } finally {
                        setIsLinkingScannedKeychain(false);
                      }
                    }}
                    className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-gray-950 font-bold text-xs shrink-0 shadow-lg active:scale-95 transition disabled:opacity-60"
                  >
                    {isLinkingScannedKeychain
                      ? 'Verificando y subiendo…'
                      : user
                        ? '🔗 Vincular ya'
                        : '🔗 Conectar Google y vincular'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setScannedUnlinkedId(null);
                      setScannedLinkConflict(null);
                      openMedicalRegistration();
                    }}
                    className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shrink-0 shadow-lg active:scale-95 transition"
                  >
                    Completar ficha
                  </button>
                )}
              </div>
              {scannedLinkError && (
                <div className="text-xs font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-500/50 rounded-xl px-3 py-2 space-y-2">
                  <p>{scannedLinkError}</p>
                  {scannedLinkConflict && (
                    <div className="flex flex-wrap gap-2">
                      {scannedLinkConflict.assignedKeychainId && (
                        <button
                          type="button"
                          disabled={isLinkingScannedKeychain}
                          onClick={async () => {
                            const activeUser = auth.currentUser || user;
                            if (!medicalRecord || !activeUser || !scannedLinkConflict.assignedKeychainId) return;
                            const targetId = scannedLinkConflict.assignedKeychainId;
                            setIsLinkingScannedKeychain(true);
                            try {
                              await saveMedicalRecordToFirestore(
                                { ...medicalRecord, keychainId: targetId },
                                activeUser.uid
                              );
                              const updated = linkRecordToKeychain(targetId, medicalRecord);
                              handleRecordUpdated(updated);
                              setScannedUnlinkedId(null);
                              setScannedLinkConflict(null);
                              setScannedLinkError('');
                              setIsQrModalOpen(true);
                            } finally {
                              setIsLinkingScannedKeychain(false);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] shadow transition active:scale-95"
                        >
                          Usar mi llavero asignado #{scannedLinkConflict.assignedKeychainId}
                        </button>
                      )}
                      {scannedLinkConflict.canProceed && scannedLinkConflict.requiresConfirmation && (
                        <button
                          type="button"
                          disabled={isLinkingScannedKeychain}
                          onClick={async () => {
                            const activeUser = auth.currentUser || user;
                            if (!medicalRecord || !activeUser || !scannedUnlinkedId) return;
                            setIsLinkingScannedKeychain(true);
                            try {
                              await saveMedicalRecordToFirestore(
                                { ...medicalRecord, keychainId: scannedUnlinkedId },
                                activeUser.uid
                              );
                              const updated = linkRecordToKeychain(scannedUnlinkedId, medicalRecord);
                              handleRecordUpdated(updated);
                              setScannedUnlinkedId(null);
                              setScannedLinkConflict(null);
                              setScannedLinkError('');
                              setIsQrModalOpen(true);
                            } finally {
                              setIsLinkingScannedKeychain(false);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold text-[11px] shadow transition active:scale-95"
                        >
                          Confirmar #{scannedUnlinkedId} igualmente
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Main SOS Banner: Priority 1 right below compact Top Bar */}
          {!isFromLink && (
            <SosBanner
              onOpenSos={handlePrimarySosAction}
              onToggleSpeakPharmacies={handleToggleTopDutyVoice}
              isSpeakingPharmacies={isSpeakingTopDuty}
              closestDutySummary={topDutyClosestSummary}
              spokenSubtitle={topDutySpokenSubtitle}
              onScrollToPharmacies={() => {
                document.getElementById('farmacias')?.scrollIntoView({ behavior: 'smooth' });
              }}
              hasMedicalData={hasData}
              name={medicalRecord?.nombre}
            />
          )}

          {/* Consola de Módulos arriba (debajo de SOS) solo cuando la Ficha ya fue guardada */}
          {!isFromLink && hasData && (
            <MissionControlConsole
              shiftLabel={shiftLabel}
              locationLabel={headerLocationLabel}
              onScrollToPharmacy={() => {
                document.getElementById('farmacias')?.scrollIntoView({ behavior: 'smooth' });
              }}
              onOpenQrModal={() => setIsQrModalOpen(true)}
              onOpenKeychainModal={() => setIsKeychainModalOpen(true)}
              onScrollToEmergencies={() => {
                document.getElementById('emergencias')?.scrollIntoView({ behavior: 'smooth' });
              }}
              onOpenPushModal={() => setIsPushModalOpen(true)}
              onScrollToFirstAid={() => {
                document.getElementById('primeros-auxilios')?.scrollIntoView({ behavior: 'smooth' });
              }}
              onScrollToTraveler={() => {
                document.getElementById('modo-viajero')?.scrollIntoView({ behavior: 'smooth' });
              }}
              keychainId={medicalRecord?.keychainId}
              hasMedicalData={hasData}
              hasCompleteFicha={hasCompleteFicha}
            />
          )}

          {/* Paso 1 para suscriptor nuevo: por defecto la Ficha de Asistencia Personal está oculta
              detrás de un botón compacto; al abrirla y guardar la carga se oculta automáticamente. */}
          {!hasData && (
            isRegistrationOpen ? (
              <MedicalIdSection
                medicalRecord={medicalRecord}
                onRecordUpdated={(rec) => {
                  const hadDataBefore = hasMedicalData(medicalRecord);
                  handleRecordUpdated(rec);
                  if (hadDataBefore && hasCompletePersonalFicha(rec)) {
                    setIsQrModalOpen(true);
                  }
                }}
                onRecordCleared={() => setMedicalRecord(null)}
                onOpenSosModal={() => setIsSosModalOpen(true)}
                onOpenKeychainModal={() => setIsKeychainModalOpen(true)}
                onOpenQrModal={() => setIsQrModalOpen(true)}
                systemConfig={systemConfig}
                isMembershipUnlocked={isMembershipUnlocked}
                onMembershipUnlocked={() => setIsMembershipUnlocked(true)}
                onPreviewDemoSos={() => setIsDemoPreviewOpen(true)}
                mpFeedback={mpReturnFeedback}
                onCollapse={() => setIsRegistrationOpen(false)}
                allowDemoFill={showOperatorHud}
              />
            ) : (
              <MedicalCredentialVaultCard
                onOpenRegistration={() => setIsRegistrationOpen(true)}
                onPreviewDemoSos={() => setIsDemoPreviewOpen(true)}
              />
            )
          )}

          {/* Consola de Módulos debajo de la Ficha mientras el usuario todavía no guardó sus datos */}
          {!isFromLink && !hasData && (
            <MissionControlConsole
              shiftLabel={shiftLabel}
              locationLabel={headerLocationLabel}
              onScrollToPharmacy={() => {
                document.getElementById('farmacias')?.scrollIntoView({ behavior: 'smooth' });
              }}
              onOpenQrModal={() => setIsQrModalOpen(true)}
              onOpenKeychainModal={() => setIsKeychainModalOpen(true)}
              onScrollToEmergencies={() => {
                document.getElementById('emergencias')?.scrollIntoView({ behavior: 'smooth' });
              }}
              onOpenPushModal={() => setIsPushModalOpen(true)}
              onScrollToFirstAid={() => {
                document.getElementById('primeros-auxilios')?.scrollIntoView({ behavior: 'smooth' });
              }}
              onScrollToTraveler={() => {
                document.getElementById('modo-viajero')?.scrollIntoView({ behavior: 'smooth' });
              }}
              keychainId={medicalRecord?.keychainId}
              hasMedicalData={hasData}
              hasCompleteFicha={hasCompleteFicha}
            />
          )}

          {/* Weather Alert Widget (Nationwide SMN CAP/ACP + Punta Alta / Traveler Location) */}
          <WeatherAlertCard
            deviceCoords={emergencyCoords}
            travelerTarget={travelerWeatherTarget}
            onClearTravelerTarget={() => setTravelerWeatherTarget(null)}
          />

      {/* Duty Pharmacies with Live Geolocation & Voice Assistant */}
      <PharmacySection
        coords={coords}
        onRequestCoords={requestGeolocation}
        gpsStatus={gpsStatus}
        medicalRecord={medicalRecord}
      />

      {/* Direct Emergency Call Grid (911, 107, 100, 103, HNPB, Hosp. Eva Perón) */}
      <EmergencyCallGrid
        medicalRecord={medicalRecord}
        coords={emergencyCoords}
        healthOriginCoords={effectivePharmacyOrigin.coords || emergencyCoords}
        ipFallback={ipFallbackCoords}
        onRequestCoords={requestGeolocation}
        gpsStatus={gpsStatus}
        onOpenMedicalForm={() => {
          if (!hasData) {
            openMedicalRegistration();
          } else {
            setSosModalFocusTarget('contactos');
            setIsSosModalOpen(true);
          }
        }}
      />

      {/* Interactive First Aid & Bystander Emergency Guides (CPR 110 BPM, Heimlich, Wounds, Seizures) */}
      <FirstAidSection defaultExpanded={false} />

      {/* Modo Viajero (Ruta, Vacaciones y Emergencias fuera de Punta Alta) */}
      <TravelerModeSection
        coords={emergencyCoords}
        ipFallback={ipFallbackCoords}
        onRequestCoords={() => requestGeolocation(true)}
        gpsStatus={gpsStatus}
        medicalRecord={medicalRecord}
        onOpenQrModal={() => setIsQrModalOpen(true)}
        isOperatorOrTestMode={showOperatorHud || (import.meta.env.DEV && !citizenPreviewMode)}
        onTravelerWeatherTargetChange={setTravelerWeatherTarget}
      />

      {/* Featured Pharmacy & 24h Transport Services with Real Photos */}
      <ServicesSection
        coords={effectivePharmacyOrigin.coords || coords}
        canManageSponsors={showOperatorHud}
      />

      {/* Ficha de Asistencia Personal:
          Una vez cargada, el formulario completo y la historia clínica se ocultan automáticamente.
          Solo queda esta credencial compacta protegida con PIN y acceso directo a QR / llavero. */}
      {hasData && (
        <section id="ficha-medica" className="my-5 p-4 rounded-3xl bg-gradient-to-r from-white via-sky-50/60 to-white dark:from-[#0a1f55] dark:via-[#0b1d46] dark:to-[#07122c] border border-sky-400/70 dark:border-[#37c8ff]/60 shadow-md dark:shadow-xl dark:shadow-blue-950/70 scroll-mt-20">
          <div className="flex flex-col items-center text-center gap-2.5">
            <div className="relative shrink-0">
              <div
                className="w-20 h-20 rounded-2xl overflow-hidden border-2 border-sky-500 dark:border-[#37c8ff] bg-gradient-to-tr from-blue-600 to-[#37c8ff] text-white flex items-center justify-center shadow-md dark:shadow-blue-900/50 shrink-0"
                style={{ width: '80px', height: '80px', minWidth: '80px', minHeight: '80px' }}
              >
                {medicalRecord?.foto ? (
                  <img
                    src={medicalRecord.foto}
                    alt="Foto titular"
                    className="w-full h-full object-cover block"
                    loading="eager"
                  />
                ) : (
                  <span className="text-3xl">🪪</span>
                )}
              </div>
              {medicalRecord?.foto && (
                <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow text-[10px] font-bold">
                  ✓
                </span>
              )}
            </div>
            <div>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 shrink-0" />
                  Ficha protegida con PIN
                </span>
                {medicalRecord?.sangre && (
                  <span className="text-[10px] font-black bg-red-600 text-white px-2 py-0.5 rounded-full">
                    {medicalRecord.sangre}
                  </span>
                )}
              </div>
              <h3 className="text-lg sm:text-xl font-black font-heading text-slate-900 dark:text-white mt-0.5">
                MI CREDENCIAL Y QR PARA LLAVERO
              </h3>
              <p className="text-xs text-slate-600 dark:text-[#9db6dd]">
                {medicalRecord?.nombre ? `Titular: ${medicalRecord.nombre}` : 'Datos listos para auxilio'} · Ocultos al público
              </p>
            </div>
          </div>

          {!hasCompleteFicha && (
            <div className="mt-3 p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-400/80 text-amber-900 dark:text-amber-100 text-xs leading-snug text-center">
              <strong>Ficha incompleta:</strong> Para activar tu QR offline, las alertas por WhatsApp y la vinculación de llavero, abrí tu Ficha SOS y completá: <strong>{missingCoreFields.join(', ')}</strong>.
            </div>
          )}

          <div className="mt-3.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!hasCompleteFicha}
              onClick={() => {
                if (!hasCompleteFicha) return;
                setIsQrModalOpen(true);
              }}
              title={
                hasCompleteFicha
                  ? 'Ver o descargar tu credencial QR'
                  : `Completá todos tus datos personales para activar el QR (${missingCoreFields.join(', ')})`
              }
              className={`py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition ${
                hasCompleteFicha
                  ? 'bg-gradient-to-r from-blue-600 to-[#1e5bff] hover:opacity-95 text-white shadow-md active:scale-95'
                  : 'bg-slate-200 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500 border border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
              }`}
            >
              <QrCode className="w-4 h-4" />
              <span>Ver / Descargar mi QR</span>
            </button>

            <button
              type="button"
              onClick={() => setIsSosModalOpen(true)}
              className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#07122c] dark:hover:bg-[#0f275e] border border-sky-400/70 dark:border-[#37c8ff]/60 text-slate-900 dark:text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition active:scale-95"
            >
              <span>{hasCompleteFicha ? 'Abrir Ficha SOS' : 'Completar Ficha SOS'}</span>
            </button>
          </div>

          {/* Medicación Diaria y Recordatorios Simples */}
          <div id="medicacion-diaria" className="mt-3.5">
            <DailyMedicationSection
              compact={true}
              defaultExpanded={false}
            />
          </div>

          {/* Dedicated Physical Keychain Link Action Banner */}
          <div className="mt-3.5 pt-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 p-3 rounded-2xl bg-amber-50/70 dark:bg-gradient-to-r dark:from-[#071536] dark:via-[#091b42] dark:to-[#0a1838] border border-amber-500/60 shadow-sm dark:shadow-lg">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-500/20 border border-amber-500 dark:border-amber-400 flex items-center justify-center text-amber-700 dark:text-amber-300 shrink-0">
                <Link2 className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                    Llavero Físico (#ID)
                  </span>
                  {medicalRecord?.keychainId ? (
                    user ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40">
                        #{medicalRecord.keychainId} EN LA NUBE
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/40">
                        #{medicalRecord.keychainId} SOLO LOCAL
                      </span>
                    )
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/40">
                      Sin asociar
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-600 dark:text-[#9db6dd]">
                  {medicalRecord?.keychainId
                    ? user
                      ? `Enlazado al llavero #${medicalRecord.keychainId}. Quien lo escanee desde cualquier celular verá tu ficha.`
                      : `El #${medicalRecord.keychainId} está solo en este celular. Tocá "Subir a la Nube" y conectá Google para que funcione al escanearlo.`
                    : hasCompleteFicha
                    ? '¿Tenés un llavero con número impreso (ej: 0001)? Vinculalo acá con tu cuenta Google.'
                    : 'Completá todos tus datos personales en la Ficha SOS para habilitar la vinculación.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={!hasCompleteFicha}
              onClick={() => {
                if (!hasCompleteFicha) return;
                setIsKeychainModalOpen(true);
              }}
              title={
                hasCompleteFicha
                  ? 'Vincular o gestionar llavero físico'
                  : 'Completá todos tus datos personales para vincular un llavero'
              }
              className={`px-4 py-2.5 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition shrink-0 ${
                hasCompleteFicha
                  ? 'bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 hover:from-amber-400 hover:to-amber-300 text-black shadow-md active:scale-95'
                  : 'bg-slate-200 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500 border border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>
                {medicalRecord?.keychainId
                  ? user
                    ? 'Gestionar Llavero'
                    : 'Subir a la Nube'
                  : '🔗 Vincular Llavero Físico'}
              </span>
            </button>
          </div>

          {systemConfig.isMembershipRequired && (
            <div className="mt-3 pt-3 border-t border-slate-200/80 dark:border-[#1e3f8f]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <Landmark className="w-4 h-4 text-sky-700 dark:text-cyan-300 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <span className="text-xs font-bold text-slate-900 dark:text-white block">
                    Cuota mensual ({formatCurrency(systemConfig.monthlyFee)}) · Pago mes a mes
                  </span>
                  <span className="text-[11px] text-slate-600 dark:text-[#9db6dd] block leading-snug">
                    Consultá nuestro Alias/CBU para Cuenta DNI, MODO o Bancos y enviá tu comprobante sin débito automático.
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  playChirp('click');
                  setIsRenewalModalOpen(true);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 dark:bg-[#0d2252] dark:hover:bg-[#133075] border border-sky-400/70 dark:border-[#37c8ff]/50 text-sky-800 dark:text-cyan-200 font-bold text-xs flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap active:scale-95 transition"
              >
                <Landmark className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Renovar cuota mensual</span>
              </button>
            </div>
          )}

          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!hasCompleteFicha}
              onClick={() => {
                if (!hasCompleteFicha) return;
                setIsFromLink(true);
                setShowFullPortal(false);
              }}
              title={
                hasCompleteFicha
                  ? 'Previsualizar la vista pública de socorrista'
                  : 'Completá todos tus datos personales para probar la vista de socorrista'
              }
              className={`py-2.5 px-3 rounded-xl border font-semibold text-xs flex items-center justify-center gap-1.5 transition ${
                hasCompleteFicha
                  ? 'bg-sky-50 hover:bg-sky-100 dark:bg-[#0d2252] dark:hover:bg-[#133075] border-sky-400/60 dark:border-[#37c8ff]/40 text-sky-700 dark:text-[#37c8ff] hover:text-slate-950 dark:hover:text-white active:scale-95'
                  : 'bg-slate-200 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
              }`}
            >
              <span>👁️ Probar vista de socorrista</span>
            </button>

            {!confirmClearRecord ? (
              <button
                type="button"
                onClick={() => setConfirmClearRecord(true)}
                className="py-2.5 px-3 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-950/80 border border-red-400/60 dark:border-red-500/40 text-red-700 dark:text-red-300 hover:text-red-900 dark:hover:text-red-200 font-semibold text-xs flex items-center justify-center gap-1.5 transition active:scale-95"
              >
                <span>🗑️ Limpiar / Cargar otra persona</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5 bg-red-100 dark:bg-red-950/90 border border-red-500 rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => {
                    clearMedicalRecord();
                    setMedicalRecord(null);
                    setConfirmClearRecord(false);
                    openMedicalRegistration();
                  }}
                  className="flex-1 py-1.5 px-2 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold text-[11px]"
                >
                  Confirmar borrado
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearRecord(false)}
                  className="py-1.5 px-2.5 rounded-lg bg-white dark:bg-black/40 text-slate-700 dark:text-gray-200 text-[11px] font-semibold"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Official Futuristic QR & Install App Banner for Users & Families */}
      {(() => {
        const netlifyOrigin = 'https://proyectososvortexid.netlify.app';
        const activeTargetBase =
          systemConfig.customDomain && systemConfig.customDomain.trim().startsWith('http')
            ? systemConfig.customDomain.trim().replace(/\/+$/, '')
            : netlifyOrigin;
        const bannerQrSrc = '/assets/qr_vortex_id_futurista.png?v=43';

        return (
          <section className="my-5 p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-sky-50 via-white to-blue-50 dark:from-[#071739] dark:via-[#07243b] dark:to-[#0a1f55] border-2 border-sky-400/80 dark:border-cyan-400/80 shadow-md dark:shadow-2xl">
            <div className="flex flex-col items-center text-center gap-3 w-full">
              <button
                type="button"
                onClick={() => {
                  setInstallModalTab('qr');
                  setIsInstallModalOpen(true);
                }}
                className="w-24 h-24 rounded-2xl bg-white p-1.5 border-2 border-sky-500 dark:border-cyan-400 shadow-md dark:shadow-lg dark:shadow-cyan-950/70 shrink-0 hover:scale-105 active:scale-95 transition"
                title="Ampliar y compartir QR Oficial Vortex ID"
              >
                <img
                  src={bannerQrSrc}
                  alt="QR Oficial Vortex ID Futurista"
                  className="w-full h-full object-contain rounded-lg block"
                  referrerPolicy="no-referrer"
                />
              </button>
              <div className="min-w-0 w-full max-w-lg">
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white uppercase tracking-wide">
                  QR Oficial & Instalar App
                </h3>
                <p className="text-xs text-slate-600 dark:text-[#9db6dd] mt-0.5 leading-snug">
                  Abre:{' '}
                  <span className="font-mono text-sky-700 dark:text-cyan-300 break-all">
                    {activeTargetBase.replace(/^https?:\/\//, '')}
                  </span>
                </p>
                <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setInstallModalTab('qr');
                      setIsInstallModalOpen(true);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 dark:from-cyan-400 dark:to-blue-500 hover:brightness-110 text-white dark:text-gray-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>Ver QR / Instalar App</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      safeDownloadPng(bannerQrSrc, 'vortex_id_qr_futurista_punta_alta.png').then((res) => {
                        if (!res.ok || res.isInIframe) {
                          setInstallModalTab('qr');
                          setIsInstallModalOpen(true);
                        }
                      });
                    }}
                    className="px-3 py-2 rounded-xl bg-white hover:bg-sky-50 dark:bg-[#050b1f] dark:hover:bg-[#0d2252] border border-sky-400/70 dark:border-cyan-400/60 text-sky-800 dark:text-cyan-200 font-bold text-xs flex items-center justify-center gap-1.5 transition active:scale-95"
                  >
                    <span>Descargar PNG</span>
                  </button>
                </div>
              </div>
            </div>
          </section>
        );
      })()}

      {/* Dudas, Consultas y Sugerencias */}
      <FeedbackSection
        adminPhone={systemConfig.adminPhone}
        defaultUserName={medicalRecord?.nombre || ''}
      />

      {/* Volver al principio al llegar al final */}
      <div className="mt-6 flex justify-center">
        <button
          type="button"
          onClick={handleScrollToTop}
          className="min-h-[44px] w-full sm:w-auto px-5 py-2.5 rounded-2xl bg-sky-50 hover:bg-sky-100 dark:bg-[#081533] dark:hover:bg-[#0e2454] border border-sky-400/70 dark:border-[#37c8ff]/50 text-sky-800 dark:text-cyan-200 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm active:scale-95 transition"
        >
          <ArrowUp className="w-4 h-4 text-sky-700 dark:text-[#37c8ff]" aria-hidden="true" />
          <span>Volver al principio (Inicio / SOS)</span>
        </button>
      </div>

      {/* Footer */}
      <footer className="mt-6 mb-6 text-center text-xs text-slate-600 dark:text-[#9db6dd] space-y-1">
        <p>
          <strong className="text-sky-700 dark:text-[#37c8ff]">VORTEX ID · PUNTA ALTA</strong>
        </p>
        <p>Un solo QR en tu llavero, asistencia inmediata en cualquier emergencia.</p>
        <p className="text-[10px] text-slate-500 dark:text-gray-500 pt-2">
          Ante emergencias con riesgo de vida llamar inmediatamente al 107 (Salud) o 911 (Seguridad).
        </p>
      </footer>

      {/* Botón flotante para subir rápido dentro del rango visible del celular */}
      {showScrollTop && (
        <div className="fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom,0px))] z-40 pointer-events-none px-3 sm:px-4">
          <div className="max-w-xl sm:max-w-2xl mx-auto flex justify-end">
            <button
              type="button"
              onClick={handleScrollToTop}
              aria-label="Subir al principio de la aplicación"
              title="Subir al principio"
              className="pointer-events-auto min-h-[44px] px-3.5 py-2 rounded-full bg-sky-600 hover:bg-sky-500 dark:bg-[#0b235a]/95 dark:hover:bg-[#13357e] border-2 border-white dark:border-[#37c8ff] text-white dark:text-cyan-100 shadow-xl backdrop-blur-md flex items-center justify-center gap-1.5 text-xs font-extrabold active:scale-95 transition"
            >
              <ArrowUp className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Subir</span>
            </button>
          </div>
        </div>
      )}

      {/* Bottom Floating Navigation (only shown in standard portal view) */}
      <BottomNav
        onOpenSos={handlePrimarySosAction}
        onOpenQrModal={() => setIsQrModalOpen(true)}
        hasMedicalData={hasData}
        hasCompleteFicha={hasCompleteFicha}
      />
    </>
  )}

      {/* Emergency Dialing HUD / Modal (Guarantees call launches or gives 1-tap dial/copy) */}
      <EmergencyDialerModal
        activeCall={activeCall}
        onClose={closeActiveCall}
      />

      {/* La Ficha Principal: SOS Emergency Medical ID Modal with in-place PIN-protected editor */}
      <MedicalIdModal
        isOpen={isSosModalOpen || isDemoPreviewOpen}
        onClose={() => {
          setIsSosModalOpen(false);
          setIsDemoPreviewOpen(false);
          setSosModalFocusTarget(null);
        }}
        record={isDemoPreviewOpen ? getFreshSampleDemoRecord() : medicalRecord}
        coords={emergencyCoords}
        ipFallback={ipFallbackCoords}
        gpsStatus={gpsStatus}
        onRequestCoords={requestGeolocation}
        onRecordUpdated={isDemoPreviewOpen ? undefined : handleRecordUpdated}
        onOpenQrModal={isDemoPreviewOpen ? undefined : () => setIsQrModalOpen(true)}
        initialFocusTarget={isDemoPreviewOpen ? null : sosModalFocusTarget}
        onFocusTargetConsumed={() => setSosModalFocusTarget(null)}
        onStartRegistration={() => {
          setIsSosModalOpen(false);
          setIsDemoPreviewOpen(false);
          setShowFullPortal(true);
          setIsRegistrationOpen(true);
          setTimeout(() => {
            const section = document.getElementById('ficha-medica');
            if (section) {
              section.scrollIntoView({ behavior: 'smooth', block: 'start' });
              const firstInput = section.querySelector<HTMLInputElement>('#ficha-field-nombre input');
              if (firstInput) {
                setTimeout(() => firstInput.focus({ preventScroll: true }), 450);
              }
            }
          }, 150);
        }}
      />

      {/* Mi QR y Credencial de Emergencia Modal (High-res QR Badge, Wallpaper generator, Copy link) */}
      <EmergencyCredentialModal
        isOpen={isQrModalOpen}
        onClose={() => setIsQrModalOpen(false)}
        record={medicalRecord}
        onOpenSosModal={() => setIsSosModalOpen(true)}
        onOpenEditForm={() => {
          if (!hasData) {
            openMedicalRegistration();
          } else {
            setIsSosModalOpen(true);
          }
        }}
        onRecordUpdated={handleRecordUpdated}
        onKeychainUnlinked={(oldId) => {
          if (user) {
            deleteKeychainFromFirestore(oldId).catch(() => {});
          }
        }}
      />

      {/* Dedicated Physical Keychain Link Modal */}
      <KeychainLinkModal
        isOpen={isKeychainModalOpen}
        onClose={() => setIsKeychainModalOpen(false)}
        record={medicalRecord}
        onRecordUpdated={handleRecordUpdated}
        onKeychainUnlinked={(oldId) => {
          if (user) {
            deleteKeychainFromFirestore(oldId).catch(() => {});
          }
        }}
      />

      {/* Dedicated PWA Install & Distribution Modal Guide */}
      <InstallAppModal
        isOpen={isInstallModalOpen}
        onClose={() => {
          setIsInstallModalOpen(false);
          try {
            const searchParams = new URLSearchParams(window.location.search);
            if (searchParams.has('instalar')) {
              searchParams.delete('instalar');
              const nextSearch = searchParams.toString();
              const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
              window.history.replaceState({}, '', nextUrl);
            }
          } catch {}
        }}
        initialTab={installModalTab}
        isOperatorAdmin={showOperatorHud}
      />

      {/* Celebratory Welcome & Spoken Onboarding Modal for New Scans, App Install & Data Save */}
      <WelcomeOnboardingModal
        isOpen={isWelcomeModalOpen}
        onClose={() => setIsWelcomeModalOpen(false)}
        isTriggeredByScan={isTriggeredByScan}
        welcomeContext={welcomeContext}
        systemConfig={systemConfig}
        isMembershipUnlocked={isMembershipUnlocked}
        userName={medicalRecord?.nombre}
        hasMedicalData={hasCompleteFicha}
        onOpenQrModal={() => setIsQrModalOpen(true)}
        onStartRegistration={() => {
          setIsWelcomeModalOpen(false);
          // If unconfigured, start 100% empty
          if (!medicalRecord) {
            clearMedicalRecord();
            setMedicalRecord(null);
          }
          setIsRegistrationOpen(true);
          // Scroll directly to blank medical ID registration form (or Membership Gate)
          setTimeout(() => {
            const section = document.getElementById('ficha-medica') || document.querySelector('section');
            if (section) {
              section.scrollIntoView({ behavior: 'smooth' });
            }
          }, 150);
        }}
        onExplorePharmacies={() => {
          setIsWelcomeModalOpen(false);
          setTimeout(() => {
            document.getElementById('farmacias')?.scrollIntoView({ behavior: 'smooth' });
          }, 150);
        }}
      />

      {/* Centro de Control General del Sistema (Acceso exclusivo Operador) */}
      <SystemControlModal
        isOpen={isSystemControlOpen && canOpenMissionControl}
        onClose={() => setIsSystemControlOpen(false)}
        onConfigSaved={(cfg) => setSystemConfig(cfg)}
        onUnlocked={() => {
          setOperatorSessionActive(true);
          setCitizenPreviewMode(false);
          try {
            sessionStorage.setItem('vortex_operator_mode_v1', '1');
          } catch {}
        }}
        onPreviewWelcomeCelebration={() => {
          setIsTriggeredByScan(false);
          setWelcomeContext('default');
          setIsWelcomeModalOpen(true);
        }}
        onOpenCreatorQrTools={() => {
          setInstallModalTab('qr');
          setIsInstallModalOpen(true);
        }}
      />

      {/* Centro de Notificaciones Push (Emergencias, Farmacias de Turno, Alerta Clima) */}
      <PushAlertsModal
        isOpen={isPushModalOpen}
        onClose={() => setIsPushModalOpen(false)}
        onOpenPharmacySection={() => {
          document.getElementById('farmacias')?.scrollIntoView({ behavior: 'smooth' });
        }}
      />

      {/* Renovación Mensual para suscriptores que abonan mes a mes (Banco / Billetera / MP Pago Único) */}
      <MonthlyRenewalModal
        isOpen={isRenewalModalOpen}
        onClose={() => setIsRenewalModalOpen(false)}
        systemConfig={systemConfig}
        medicalRecord={medicalRecord}
        mpFeedback={mpReturnFeedback}
        onRenewed={() => setIsMembershipUnlocked(true)}
      />
    </div>
  );
}
