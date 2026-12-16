import React, { useState, useEffect } from 'react';
import {
  Lock,
  Unlock,
  KeyRound,
  Save,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Heart,
  Pill,
  User,
  MapPin,
  Phone,
  Eye,
  EyeOff,
  Link2,
  Tag,
  QrCode,
  Trash2,
  Sparkles,
  RotateCcw,
  HelpCircle,
  ZoomIn,
  BadgeCheck,
  Award,
  Zap,
  ClipboardList,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import {
  MedicalRecord,
  BLOOD_TYPES,
  saveMedicalRecord,
  hashPin,
  getStoredPinHash,
  savePinHash,
  hasMedicalData,
  hasCompletePersonalFicha,
  getMissingCoreFichaFields,
  clearMedicalRecord,
  SAMPLE_DEMO_RECORD,
  getFreshSampleDemoRecord,
  calculatePregnancyProgress,
  optimizeRecordPhoto
} from '../utils/medicalData';
import { playChirp } from '../utils/callHandler';
import { PhotoUploader } from './PhotoUploader';
import { ClinicalHistorySection } from './ClinicalHistorySection';
import { PregnancyFields } from './PregnancyFields';
import {
  BloodAndDonorFields,
  DonorAndBloodStatusCard,
  getMedicalValidationStatus
} from './BloodAndDonorFields';
import { SystemConfig, getStoredSystemConfig, isMembershipUnlockedLocally } from '../utils/systemConfig';
import { MembershipGateCard, MercadoPagoReturnFeedback } from './MembershipGateCard';
import { PersonalPinRecoveryBox } from './PersonalPinRecoveryBox';
import { DailyMedicationSection } from './DailyMedicationSection';
import { KeychainGiftBanner } from './KeychainGiftBanner';

interface MedicalIdSectionProps {
  medicalRecord: MedicalRecord | null;
  onRecordUpdated: (record: MedicalRecord) => void;
  onRecordCleared?: () => void;
  onOpenSosModal: () => void;
  onOpenKeychainModal?: () => void;
  onOpenQrModal?: () => void;
  systemConfig?: SystemConfig;
  isMembershipUnlocked?: boolean;
  onMembershipUnlocked?: () => void;
  onPreviewDemoSos?: () => void;
  mpFeedback?: MercadoPagoReturnFeedback | null;
  onCollapse?: () => void;
  allowDemoFill?: boolean;
}

export const MedicalIdSection: React.FC<MedicalIdSectionProps> = ({
  medicalRecord,
  onRecordUpdated,
  onRecordCleared,
  onOpenSosModal,
  onOpenKeychainModal,
  onOpenQrModal,
  systemConfig,
  isMembershipUnlocked,
  onMembershipUnlocked,
  onPreviewDemoSos,
  mpFeedback,
  onCollapse,
  allowDemoFill = false
}) => {
  const effectiveConfig = systemConfig || getStoredSystemConfig();
  const [localUnlocked, setLocalUnlocked] = useState<boolean>(() => isMembershipUnlockedLocally());
  const effectiveUnlocked =
    typeof isMembershipUnlocked === 'boolean' ? isMembershipUnlocked : localUnlocked;
  const isGateBlocked = Boolean(effectiveConfig.isMembershipRequired && !effectiveUnlocked);
  const [isUnlocked, setIsUnlocked] = useState<boolean>(false);
  const [showPinDialog, setShowPinDialog] = useState<boolean>(false);
  const [showClearConfirm, setShowClearConfirm] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState<string>('');
  const [showUnlockPin, setShowUnlockPin] = useState<boolean>(false);
  const [showRecoveryMode, setShowRecoveryMode] = useState<boolean>(false);
  const [pinError, setPinError] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [showFieldErrors, setShowFieldErrors] = useState<boolean>(false);
  const [demoLoaded, setDemoLoaded] = useState<boolean>(false);
  const [savingDemo, setSavingDemo] = useState<boolean>(false);
  const [formMode, setFormMode] = useState<'fast' | 'complete'>('fast');
  const [showNewPin, setShowNewPin] = useState<boolean>(false);
  const [showConfirmPin, setShowConfirmPin] = useState<boolean>(false);

  // Form state
  const [formData, setFormData] = useState<MedicalRecord>({});
  const [newPin, setNewPin] = useState<string>('');
  const [confirmPin, setConfirmPin] = useState<string>('');
  const [largeTextMode, setLargeTextMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('vortex_large_text_mode_v1') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const syncLargeText = () => {
      try {
        setLargeTextMode(localStorage.getItem('vortex_large_text_mode_v1') === '1');
      } catch {}
    };
    window.addEventListener('vortex_large_text_changed', syncLargeText);
    return () => window.removeEventListener('vortex_large_text_changed', syncLargeText);
  }, []);

  const toggleLargeTextMode = () => {
    playChirp('click');
    setLargeTextMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('vortex_large_text_mode_v1', next ? '1' : '0');
        window.dispatchEvent(new CustomEvent('vortex_large_text_changed'));
      } catch {}
      return next;
    });
  };

  const hasData = hasMedicalData(medicalRecord);
  const isFichaComplete = hasCompletePersonalFicha(medicalRecord);
  const missingFields = getMissingCoreFichaFields(medicalRecord);
  const hasPinConfigured = Boolean(getStoredPinHash());

  const missingFormFields = getMissingCoreFichaFields(formData);
  const hasNombreError = showFieldErrors && !formData.nombre?.trim();
  const hasDniError = showFieldErrors && !formData.dni?.trim();
  const hasDomicilioError = showFieldErrors && !formData.domicilio?.trim();
  const hasSangreError = showFieldErrors && !formData.sangre?.trim();
  const hasContactoError =
    showFieldErrors &&
    !(
      formData.tel?.trim() ||
      formData.cfam?.trim() ||
      formData.cami?.trim() ||
      formData.cmed?.trim()
    );
  const hasPinLengthError =
    showFieldErrors &&
    ((!hasPinConfigured && !/^\d{4,6}$/.test(newPin.trim())) ||
      (Boolean(newPin.trim()) && !/^\d{4,6}$/.test(newPin.trim())));
  const hasPinMismatchError =
    showFieldErrors &&
    (!hasPinConfigured || Boolean(newPin.trim())) &&
    Boolean(newPin.trim()) &&
    newPin !== confirmPin;

  useEffect(() => {
    if (medicalRecord && hasMedicalData(medicalRecord)) {
      setFormData(medicalRecord);
      const hasExtendedData = Boolean(
        medicalRecord.enf?.trim() ||
        medicalRecord.med?.trim() ||
        medicalRecord.obraSocial?.trim() ||
        medicalRecord.doc?.trim() ||
        medicalRecord.donanteOrganos ||
        medicalRecord.sangreCertificado ||
        medicalRecord.donanteCertificado ||
        medicalRecord.cfam?.trim() ||
        medicalRecord.cami?.trim() ||
        medicalRecord.cmed?.trim() ||
        medicalRecord.embarazada
      );
      setFormMode(hasExtendedData ? 'complete' : 'fast');
    } else {
      setFormData({});
      setIsUnlocked(true);
      setFormMode('fast');
    }
  }, [medicalRecord]);

  // Handle PIN Unlock
  const handleUnlock = async () => {
    const storedHash = getStoredPinHash();
    if (!storedHash) {
      setIsUnlocked(true);
      setShowPinDialog(false);
      return;
    }

    if (!pinInput.trim()) {
      setPinError('Ingresá tu clave numérica');
      return;
    }

    try {
      const enteredHash = await hashPin(pinInput);
      if (enteredHash === storedHash) {
        setIsUnlocked(true);
        setShowPinDialog(false);
        setPinInput('');
        setPinError('');
        playChirp('success');
      } else {
        setPinError('Clave incorrecta. No se permiten cambios no autorizados.');
        playChirp('click');
      }
    } catch {
      setPinError('Error al validar la clave.');
    }
  };

  // Lock form immediately
  const handleLock = () => {
    setIsUnlocked(false);
    setShowPinDialog(false);
    setShowFieldErrors(false);
    setPinInput('');
    setPinError('');
    setNewPin('');
    setConfirmPin('');
    playChirp('click');
  };

  // Handle complete wipe to start fresh from scratch (Option 2)
  const handleConfirmWipe = () => {
    clearMedicalRecord();
    setFormData({});
    setIsUnlocked(true);
    setShowClearConfirm(false);
    setShowPinDialog(false);
    setShowFieldErrors(false);
    if (onRecordCleared) onRecordCleared();
    setStatusMessage('✔ Ficha reiniciada. Podés cargar tu propia foto y tus datos desde cero.');
    playChirp('success');
    setTimeout(() => setStatusMessage(''), 5000);
  };

  // Helper to load sample test data if user wants to preview or test scanning
  const handleLoadDemo = () => {
    const freshDemo = getFreshSampleDemoRecord();
    setFormData(freshDemo);
    setFormMode('complete');
    setDemoLoaded(true);
    setShowFieldErrors(false);
    setStatusMessage(
      '✔ Datos de prueba cargados (Carlos Alberto Gómez · Llavero #0042). Revisalos abajo y tocá "Guardar Demo (PIN 1234)" o creá tu propio PIN.'
    );
    playChirp('success');
    setTimeout(() => {
      document.getElementById('ficha-form-start')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      });
    }, 60);
  };

  // 1-tap activation for Demo mode so users testing the app can immediately generate QR, Wallpaper & SOS view
  const handleQuickSaveDemo = async () => {
    if (savingDemo) return;
    setSavingDemo(true);
    try {
      const base = hasMedicalData(formData) ? { ...formData } : getFreshSampleDemoRecord();
      if (!hasPinConfigured) {
        const pinToUse = /^\d{4,6}$/.test(newPin.trim()) && newPin === confirmPin ? newPin.trim() : '1234';
        const hashed = await hashPin(pinToUse);
        savePinHash(hashed);
      }
      let recordToSave: MedicalRecord = base;
      if (recordToSave.foto) {
        recordToSave = await optimizeRecordPhoto(recordToSave, true);
      }
      const saved = saveMedicalRecord(recordToSave);
      if (saved) {
        onRecordUpdated(recordToSave);
        setDemoLoaded(false);
        setIsUnlocked(false);
        setNewPin('');
        setConfirmPin('');
        setStatusMessage('✔ Ficha Demo guardada y activada (PIN de prueba: 1234). Ya podés probar tu QR, Fondo de Bloqueo y Vista SOS.');
        playChirp('success');
        setTimeout(() => setStatusMessage(''), 7000);
      } else {
        setStatusMessage('No se pudo guardar la ficha Demo en este dispositivo.');
      }
    } finally {
      setSavingDemo(false);
    }
  };

  // Helper to clear form in edit mode
  const handleClearForm = () => {
    setFormData({});
    setDemoLoaded(false);
    setShowFieldErrors(false);
    setFormMode('fast');
    setStatusMessage('Formulario en blanco listo para completar.');
    playChirp('click');
    setTimeout(() => setStatusMessage(''), 3000);
  };

  // Handle Form Change
  const handleChange = (field: keyof MedicalRecord, value: any) => {
    setFormData((prev) => {
      const next = {
        ...prev,
        [field]: value
      };
      if (showFieldErrors && getMissingCoreFichaFields(next).length === 0) {
        setStatusMessage('');
      }
      return next;
    });
  };

  // Handle Save
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();

    const missing = getMissingCoreFichaFields(formData);
    if (missing.length > 0) {
      setShowFieldErrors(true);
      setStatusMessage(
        `Faltan campos críticos para activar todas las funciones SOS (WhatsApp de auxilio, Mi QR y Llavero): ${missing.join(', ')}.`
      );
      playChirp('click');
      const firstMissingId = !formData.nombre?.trim()
        ? 'ficha-field-nombre'
        : !formData.dni?.trim()
          ? 'ficha-field-dni'
          : !formData.domicilio?.trim()
            ? 'ficha-field-domicilio'
            : !formData.sangre?.trim()
              ? 'ficha-field-sangre'
              : 'ficha-field-contactos';
      setTimeout(() => {
        document.getElementById(firstMissingId)?.scrollIntoView({
          behavior: 'smooth',
          block: 'center'
        });
      }, 60);
      return;
    }

    // If no PIN configured yet, require one
    if (!hasPinConfigured) {
      if (!newPin.trim() || !/^\d{4,6}$/.test(newPin.trim())) {
        setShowFieldErrors(true);
        setStatusMessage('Es obligatorio crear una clave de 4 a 6 números para proteger tus datos.');
        document.getElementById('ficha-field-pin')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      if (newPin !== confirmPin) {
        setShowFieldErrors(true);
        setStatusMessage('Las dos claves ingresadas no coinciden.');
        document.getElementById('ficha-field-pin')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      const hashed = await hashPin(newPin.trim());
      savePinHash(hashed);
    } else if (newPin.trim()) {
      // User is updating their PIN
      if (!/^\d{4,6}$/.test(newPin.trim())) {
        setShowFieldErrors(true);
        setStatusMessage('La nueva clave debe tener de 4 a 6 números.');
        document.getElementById('ficha-field-pin')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      if (newPin !== confirmPin) {
        setShowFieldErrors(true);
        setStatusMessage('Las dos claves ingresadas no coinciden.');
        document.getElementById('ficha-field-pin')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      const hashed = await hashPin(newPin.trim());
      savePinHash(hashed);
    }

    setShowFieldErrors(false);

    let recordToSave: MedicalRecord = formData;
    if (recordToSave.foto) {
      recordToSave = await optimizeRecordPhoto(recordToSave, true);
      setFormData(recordToSave);
    } else if (recordToSave.fotoQr) {
      recordToSave = { ...recordToSave, fotoQr: undefined };
    }

    const saved = saveMedicalRecord(recordToSave);
    if (saved) {
      const missingAfterSave = getMissingCoreFichaFields(recordToSave);
      onRecordUpdated(recordToSave);
      setIsUnlocked(false); // Hide form immediately upon saving as requested!
      setNewPin('');
      setConfirmPin('');
      setStatusMessage(
        missingAfterSave.length > 0
          ? `ℹ️ Ficha guardada. Para activar WhatsApp SOS y QR completá: ${missingAfterSave.join(', ')}.`
          : '✔ Datos guardados y protegidos con clave. El formulario se ha bloqueado.'
      );
      playChirp('success');
      setTimeout(() => setStatusMessage(''), 6000);
    } else {
      setStatusMessage('No se pudo guardar en este dispositivo.');
    }
  };

  return (
    <section id="ficha-medica" className="my-5 rounded-3xl bg-gradient-to-b from-white dark:from-[#0b1d46] to-slate-50 dark:to-[#07122c] border border-blue-500 dark:border-[#1e5bff] p-4 sm:p-5 shadow-2xl shadow-blue-950/60 scroll-mt-20">
      {/* Centered Title Header */}
      <div className="flex flex-col items-center text-center gap-2 pb-3 border-b border-slate-300 dark:border-[#1e3f8f]/60">
        <div className="w-10 h-10 rounded-2xl bg-blue-100 dark:bg-blue-600/30 border border-blue-500 flex items-center justify-center text-xl shadow-xs">
          🪪
        </div>
        <div>
          <h2 className="text-xl sm:text-2xl font-black font-heading tracking-wide text-slate-900 dark:text-white">
            FICHA DE ASISTENCIA PERSONAL
          </h2>
          <p className="text-xs text-slate-600 dark:text-[#9db6dd] mt-0.5">
            Tus datos en este dispositivo · Protegidos bajo clave
          </p>
        </div>

        {hasData && isUnlocked && (
          <button
            type="button"
            onClick={handleLock}
            className="flex items-center justify-center gap-1.5 py-1.5 px-3.5 rounded-xl bg-sky-50 dark:bg-[#0a1f55] hover:bg-sky-100 dark:hover:bg-[#122e7a] border border-[#37c8ff]/60 text-xs font-semibold text-slate-900 dark:text-white transition active:scale-95"
          >
            <Lock className="w-3.5 h-3.5 text-sky-700 dark:text-[#37c8ff]" />
            <span>Bloquear ahora</span>
          </button>
        )}

        {!hasData && onCollapse && (
          <button
            type="button"
            onClick={() => {
              playChirp('click');
              onCollapse();
            }}
            className="flex items-center justify-center gap-1.5 py-1.5 px-3.5 rounded-xl bg-slate-100 dark:bg-[#0a1f55] hover:bg-slate-200 dark:hover:bg-[#122e7a] border border-slate-300 dark:border-[#37c8ff]/50 text-xs font-semibold text-slate-700 dark:text-slate-200 transition active:scale-95"
          >
            <ChevronUp className="w-3.5 h-3.5 text-sky-700 dark:text-[#37c8ff]" />
            <span>Ocultar ficha</span>
          </button>
        )}
      </div>

      {statusMessage && (() => {
        const isPositiveStatus = statusMessage.startsWith('✔') || statusMessage.startsWith('ℹ️') || statusMessage.startsWith('Formulario');
        return (
          <div
            className={`my-3 p-3.5 rounded-xl border text-xs font-semibold text-center animate-fade-in flex items-center justify-center gap-2 ${
              isPositiveStatus
                ? 'bg-emerald-50 dark:bg-emerald-950/90 border-emerald-400 dark:border-emerald-500 text-emerald-700 dark:text-emerald-300'
                : 'bg-red-50 dark:bg-red-950/90 border-red-400 dark:border-red-500 text-red-800 dark:text-red-200'
            }`}
          >
            {isPositiveStatus ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-700 dark:text-red-400 shrink-0" />
            )}
            <span>{statusMessage}</span>
          </div>
        );
      })()}

      {/* CASE 1: Data is loaded and form is LOCKED (Default Safe State) */}
      {hasData && !isUnlocked ? (
        <div className="mt-4 space-y-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-[#07122c] border border-slate-300 dark:border-[#1e3f8f] space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <span>FICHA ACTIVA EN ESTE DISPOSITIVO</span>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 dark:bg-[#0a1f55] text-sky-700 dark:text-[#37c8ff] border border-blue-400 dark:border-[#1e5bff]/50">
                🔒 Formulario oculto
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-3">
                {/* Photo with security check badge */}
                <div className="relative shrink-0">
                  <div className="w-24 h-24 sm:w-28 sm:h-28 min-w-[96px] min-h-[96px] sm:min-w-[112px] sm:min-h-[112px] rounded-2xl overflow-hidden border-2 border-sky-500 dark:border-[#37c8ff] bg-white dark:bg-[#07122c] flex items-center justify-center shadow-lg shadow-blue-950 shrink-0">
                    {medicalRecord?.foto ? (
                      <img
                        src={medicalRecord.foto}
                        alt="Foto titular"
                        className="w-full h-full object-cover block"
                        loading="eager"
                      />
                    ) : (
                      <User className="w-10 h-10 text-sky-700 dark:text-[#37c8ff]/60" />
                    )}
                  </div>
                  {medicalRecord?.foto && (
                    <span className="absolute -bottom-1 -right-1 px-1.5 py-0.5 rounded-md bg-emerald-600 text-white text-[9px] font-black uppercase tracking-wider flex items-center gap-0.5 shadow">
                      <ShieldCheck className="w-2.5 h-2.5" />
                      ID OK
                    </span>
                  )}
                </div>

                <div>
                  <span className="text-xs text-slate-600 dark:text-[#9db6dd] uppercase font-bold tracking-wider">
                    Persona titular
                  </span>
                  <div className="text-2xl font-black font-heading text-slate-900 dark:text-white">
                    {medicalRecord?.nombre}
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                    {medicalRecord?.dni && (
                      <span className="text-xs text-sky-700 dark:text-[#37c8ff]">DNI: {medicalRecord.dni}</span>
                    )}
                    {(() => {
                      const v = getMedicalValidationStatus(medicalRecord);
                      if (v.isDonorValidated) {
                        return (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-400/20 border border-amber-300 dark:border-amber-300/75 text-amber-800 dark:text-amber-200 text-[10px] font-black uppercase">
                            <Award className="w-3 h-3 text-amber-700 dark:text-amber-300" />
                            <span>Donante Validado</span>
                          </span>
                        );
                      }
                      if (v.donorState === 'si') {
                        return (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 border border-emerald-400/60 text-emerald-800 dark:text-emerald-200 text-[10px] font-bold uppercase">
                            <span>💚 Donante</span>
                          </span>
                        );
                      }
                      return null;
                    })()}
                  </div>
                  {medicalRecord?.domicilio && (
                    <div className="text-xs text-slate-700 dark:text-gray-300 flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3 h-3 text-sky-700 dark:text-[#37c8ff]" />
                      <span>{medicalRecord.domicilio}</span>
                    </div>
                  )}
                </div>
              </div>

              {medicalRecord?.sangre && (() => {
                const v = getMedicalValidationStatus(medicalRecord);
                return (
                  <div className="relative shrink-0">
                    <div
                      className={`text-center px-4 py-2 rounded-2xl bg-gradient-to-b from-red-600 to-rose-800 text-white border-2 shadow-md ${
                        v.isBloodValidated
                          ? 'border-amber-400 dark:border-amber-300 ring-2 ring-emerald-400/70'
                          : 'border-red-400 dark:border-red-300'
                      }`}
                    >
                      <span className="text-[10px] font-bold tracking-wider block opacity-90">GRUPO</span>
                      <span className="text-3xl font-black font-heading tracking-widest">
                        {medicalRecord.sangre}
                      </span>
                    </div>
                    {v.isBloodValidated && (
                      <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-emerald-600 border border-amber-300 text-white text-[9px] font-black uppercase tracking-wider inline-flex items-center gap-0.5 shadow whitespace-nowrap">
                        <BadgeCheck className="w-2.5 h-2.5 text-amber-200" />
                        <span>VALIDADO</span>
                      </span>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Medical Summary Badges */}
            <div className="pt-2 border-t border-slate-300 dark:border-[#1e3f8f]/40 space-y-1.5 text-xs">
              <DonorAndBloodStatusCard record={medicalRecord} compact={true} />
              {(() => {
                const preg = calculatePregnancyProgress(medicalRecord);
                if (!preg) return null;
                return (
                  <div className="p-2.5 rounded-xl bg-pink-50 dark:bg-pink-950/60 border border-pink-300 dark:border-pink-400/60 flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-pink-800 dark:text-pink-200 font-bold">
                      🤰 Embarazo en curso: <span className="text-slate-900 dark:text-white">{preg.detailedLabel}</span>
                    </div>
                    {preg.dueDateFormatted && (
                      <span className="text-[11px] text-pink-700 dark:text-pink-300 font-semibold">
                        FPP: {preg.dueDateFormatted}
                      </span>
                    )}
                  </div>
                );
              })()}
              {medicalRecord?.enf && (
                <div className="flex items-start gap-1.5 text-amber-700 dark:text-amber-300">
                  <span className="font-bold shrink-0">Alergias / Enfermedad:</span>
                  <span className="text-slate-900 dark:text-white">{medicalRecord.enf}</span>
                </div>
              )}
              {medicalRecord?.med && (
                <div className="flex items-start gap-1.5 text-sky-700 dark:text-cyan-300">
                  <span className="font-bold shrink-0">Medicación:</span>
                  <span className="text-slate-900 dark:text-white">{medicalRecord.med}</span>
                </div>
              )}
              {medicalRecord?.tel && (
                <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                  <Phone className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-bold">Contacto de auxilio:</span>
                  <span className="text-slate-900 dark:text-white font-mono">{medicalRecord.tel}</span>
                </div>
              )}

              {/* Physical Keychain Link Status */}
              <div className="pt-2 border-t border-slate-300 dark:border-[#1e3f8f]/40 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                  <span className="text-slate-600 dark:text-[#9db6dd]">Llavero Físico:</span>
                  {medicalRecord?.keychainId ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 font-mono">
                      #{medicalRecord.keychainId} ACTIVO
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40">
                      Sin vincular
                    </span>
                  )}
                </div>

                {onOpenKeychainModal && (
                  <button
                    type="button"
                    disabled={!isFichaComplete}
                    onClick={() => {
                      if (!isFichaComplete) return;
                      onOpenKeychainModal();
                    }}
                    title={
                      isFichaComplete
                        ? 'Vincular o gestionar llavero físico'
                        : `Completá tus datos personales para vincular un llavero (faltan: ${missingFields.join(', ')})`
                    }
                    className={`px-2.5 py-1 rounded-lg border text-xs font-bold flex items-center gap-1 transition ${
                      isFichaComplete
                        ? 'bg-gradient-to-r from-amber-500/20 to-amber-600/30 hover:from-amber-500/30 hover:to-amber-600/40 border-amber-400 dark:border-amber-400 text-amber-700 dark:text-amber-300 hover:text-slate-950 dark:hover:text-white active:scale-95'
                        : 'bg-slate-200 dark:bg-slate-800/70 border-slate-300 dark:border-slate-700 text-slate-400 dark:text-slate-500 cursor-not-allowed opacity-70'
                    }`}
                  >
                    <Link2 className="w-3 h-3" />
                    <span>{medicalRecord?.keychainId ? 'Gestionar' : 'Vincular Llavero'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {!isFichaComplete && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-400/80 text-xs text-amber-900 dark:text-amber-100 leading-snug">
              <strong>Ficha incompleta:</strong> Para activar WhatsApp SOS, descarga de QR y llavero físico, desbloqueá con PIN y completá: <strong>{missingFields.join(', ')}</strong>.
            </div>
          )}

          <KeychainGiftBanner
            keychainId={medicalRecord?.keychainId}
            isFichaComplete={isFichaComplete}
            onAction={
              medicalRecord?.keychainId
                ? onOpenQrModal
                : onOpenKeychainModal
            }
          />

          <DailyMedicationSection
            compact={true}
            defaultExpanded={false}
          />

          <p className="text-xs text-slate-600 dark:text-[#9db6dd] leading-relaxed">
            🛡️ Los datos están guardados de forma segura en este celular. Nadie puede ver el formulario ni alterar la información sin ingresar tu clave secreta.
          </p>

          {/* Action to modify: requires PIN & View QR & Wipe */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {onOpenQrModal && (
              <button
                type="button"
                disabled={!isFichaComplete}
                onClick={() => {
                  if (!isFichaComplete) return;
                  onOpenQrModal();
                }}
                title={
                  isFichaComplete
                    ? 'Ver o descargar tu credencial QR'
                    : `Completá tus datos personales para habilitar el QR (faltan: ${missingFields.join(', ')})`
                }
                className={`py-3 px-3 rounded-xl font-bold text-xs sm:text-sm tracking-wide transition flex items-center justify-center gap-2 ${
                  isFichaComplete
                    ? 'bg-gradient-to-r from-blue-600 to-[#1e5bff] hover:opacity-95 text-white active:scale-95 shadow-md shadow-blue-950'
                    : 'bg-slate-200 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500 border border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
                }`}
              >
                <QrCode className={`w-4 h-4 ${isFichaComplete ? 'text-sky-100 dark:text-[#37c8ff]' : 'text-slate-400 dark:text-slate-500'}`} />
                <span>Ver / Descargar QR</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSosModal}
              className="py-3 px-3 rounded-xl bg-gradient-to-r from-red-600 to-rose-700 hover:from-red-500 hover:to-rose-600 text-white font-bold text-xs sm:text-sm transition active:scale-95 flex items-center justify-center gap-2 shadow-md shadow-red-950"
            >
              <span>Ver Ficha SOS</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowPinDialog(true);
                setShowClearConfirm(false);
                setPinError('');
                setPinInput('');
              }}
              className="flex items-center justify-center gap-1.5 py-3 px-3 rounded-xl bg-sky-50 dark:bg-[#0a1f55] hover:bg-sky-100 dark:hover:bg-[#122e7a] border border-sky-500 dark:border-[#37c8ff] text-slate-900 dark:text-white font-bold text-xs sm:text-sm tracking-wide transition active:scale-95 shadow-md"
            >
              <KeyRound className="w-4 h-4 text-sky-700 dark:text-[#37c8ff]" />
              <span>Modificar (PIN)</span>
            </button>
          </div>

          {/* Reset / Wipe button to let user start completely empty */}
          <div className="pt-1 flex justify-center">
            <button
              type="button"
              onClick={() => {
                setShowClearConfirm(true);
                setShowPinDialog(false);
              }}
              className="text-xs text-red-700 dark:text-red-300 hover:text-red-800 dark:hover:text-red-200 py-1.5 px-3 rounded-xl bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-950/80 border border-red-300 dark:border-red-500/40 flex items-center gap-1.5 transition active:scale-95"
            >
              <Trash2 className="w-3.5 h-3.5 text-red-700 dark:text-red-400" />
              <span>Limpiar ficha / Cargar datos de otra persona</span>
            </button>
          </div>

          {/* Wipe Confirmation Dialog */}
          {showClearConfirm && (
            <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/90 border-2 border-red-400 dark:border-red-500 space-y-3 animate-fade-in text-center">
              <div className="text-slate-900 dark:text-white font-bold text-sm">
                ¿Querés borrar la ficha actual para cargar una nueva persona desde cero?
              </div>
              <p className="text-xs text-red-800 dark:text-red-200">
                Se eliminarán los datos de este celular y el formulario quedará completamente en blanco listo para subir tu foto y escribir tus datos.
              </p>
              <div className="flex gap-2 justify-center pt-1">
                <button
                  type="button"
                  onClick={handleConfirmWipe}
                  className="py-2 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs shadow-md transition active:scale-95"
                >
                  Sí, borrar y empezar de cero
                </button>
                <button
                  type="button"
                  onClick={() => setShowClearConfirm(false)}
                  className="py-2 px-4 rounded-xl bg-slate-100 dark:bg-gray-800 hover:bg-slate-200 dark:hover:bg-gray-700 text-slate-700 dark:text-gray-200 font-bold text-xs transition active:scale-95"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {/* PIN Dialog Modal */}
          {showPinDialog && (
            <div className="p-4 rounded-2xl bg-white dark:bg-[#07122c] border-2 border-sky-500 dark:border-[#37c8ff] space-y-3 animate-fade-in">
              {!showRecoveryMode ? (
                <>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white font-heading">
                      <Lock className="w-4 h-4 text-sky-700 dark:text-[#37c8ff]" />
                      <span>INGRESÁ TU CLAVE PARA DESBLOQUEAR</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowPinDialog(false);
                        setShowRecoveryMode(false);
                        setPinError('');
                      }}
                      className="text-xs text-slate-600 dark:text-[#9db6dd] hover:text-slate-950 dark:hover:text-white"
                    >
                      Cancelar
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <input
                        type={showUnlockPin ? 'text' : 'password'}
                        inputMode="numeric"
                        maxLength={6}
                        placeholder="Tu clave (4 a 6 números)"
                        value={pinInput}
                        onChange={(e) => {
                          setPinInput(e.target.value);
                          if (pinError) setPinError('');
                        }}
                        onKeyDown={(e) => e.key === 'Enter' && handleUnlock()}
                        className="w-full py-2.5 pl-4 pr-10 rounded-xl bg-slate-50 dark:bg-[#050b1f] border border-blue-500 dark:border-[#1e5bff] text-center text-xl tracking-widest text-slate-900 dark:text-white focus:outline-none focus:border-sky-600 dark:focus:border-[#37c8ff]"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => setShowUnlockPin((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-sky-700 dark:text-[#37c8ff] hover:text-slate-950 dark:hover:text-white transition"
                        aria-label={showUnlockPin ? 'Ocultar clave' : 'Ver clave'}
                        title={showUnlockPin ? 'Ocultar clave' : 'Ver clave'}
                      >
                        {showUnlockPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleUnlock}
                      className="py-2.5 px-5 rounded-xl bg-gradient-to-r from-blue-600 to-[#1e5bff] hover:from-blue-500 hover:to-blue-600 text-white font-bold text-sm shadow-md transition active:scale-95"
                    >
                      Desbloquear
                    </button>
                  </div>

                  {pinError && <p className="text-xs text-red-700 dark:text-red-400 font-semibold">{pinError}</p>}

                  <div className="pt-0.5 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        playChirp('click');
                        setPinError('');
                        setShowRecoveryMode(true);
                      }}
                      className="text-xs text-sky-700 dark:text-[#37c8ff] hover:text-slate-950 dark:hover:text-white underline underline-offset-4 flex items-center gap-1.5 font-semibold transition"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>¿Olvidaste tu clave? Recuperar</span>
                    </button>
                  </div>
                </>
              ) : (
                <PersonalPinRecoveryBox
                  record={medicalRecord}
                  onCancel={() => setShowRecoveryMode(false)}
                  onRecovered={() => {
                    setShowRecoveryMode(false);
                    setShowPinDialog(false);
                    setIsUnlocked(true);
                    setPinInput('');
                    setPinError('');
                    setStatusMessage('✔ Clave restablecida correctamente. Ya podés editar tu ficha.');
                    setTimeout(() => setStatusMessage(''), 5000);
                  }}
                />
              )}
            </div>
          )}
        </div>
      ) : (
        /* CASE 2: Editing Form (Shown on first time setup OR after unlocking with PIN) */
        <div className="mt-4 space-y-4">
          {/* Membership Status / Payment & Activation Gate */}
          <MembershipGateCard
            systemConfig={effectiveConfig}
            isUnlocked={effectiveUnlocked}
            onUnlocked={() => {
              setLocalUnlocked(true);
              if (onMembershipUnlocked) onMembershipUnlocked();
            }}
            onPreviewDemoSos={onPreviewDemoSos}
            mpFeedback={mpFeedback}
          />

          {isGateBlocked ? null : (
            <>
          {!hasData && !demoLoaded && (
            <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-sky-100/80 dark:from-[#0d2a6e]/70 via-sky-50/70 dark:via-[#091b42] to-slate-50 dark:to-[#071536] border-2 border-sky-500 dark:border-[#37c8ff] text-slate-900 dark:text-white space-y-3 shadow-xl">
              <div className="flex items-center gap-2.5">
                <span className="text-2xl sm:text-3xl">👋</span>
                <div>
                  <strong className="block text-base sm:text-lg text-sky-700 dark:text-[#37c8ff] font-heading font-black tracking-wide">
                    ¡BIENVENIDO A VORTEX ID · PUNTA ALTA!
                  </strong>
                  <p className="text-xs text-slate-600 dark:text-[#9db6dd]">
                    Ficha de protección médica vacía · Lista para que cargues tus datos
                  </p>
                </div>
              </div>
              <p className="text-xs sm:text-sm text-slate-900 dark:text-[#eaf3ff] leading-relaxed">
                Este es el sistema oficial de socorro de Punta Alta. Subí tu foto y completá tu información personal a continuación para activar tu cobertura ante accidentes y emergencias. Al guardar tu ficha, todo este formulario se ocultará automáticamente bajo PIN para que la app quede corta, limpia y privada.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-xs text-slate-600 dark:text-[#9db6dd]">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#050b1f]/80 border border-blue-400 dark:border-[#1e5bff]/40 flex items-center gap-2">
                  <span className="text-base">📸</span>
                  <span>1. Subí tu foto o selfie</span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#050b1f]/80 border border-blue-400 dark:border-[#1e5bff]/40 flex items-center gap-2">
                  <span className="text-base">🪪</span>
                  <span>2. Nombre, DNI y contactos</span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#050b1f]/80 border border-blue-400 dark:border-[#1e5bff]/40 flex items-center gap-2">
                  <span className="text-base">🔒</span>
                  <span>3. Creá tu PIN de 4 números</span>
                </div>
              </div>
              <KeychainGiftBanner variant="compact" />
              <div className="pt-2 flex items-center justify-between flex-wrap gap-2 border-t border-slate-300 dark:border-[#1e3f8f]/40">
                <span className="text-[11px] text-slate-600 dark:text-[#9db6dd]">
                  ¿Querés probar con un ejemplo primero?
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {onPreviewDemoSos && (
                    <button
                      type="button"
                      onClick={() => {
                        playChirp('click');
                        onPreviewDemoSos();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#07122c] hover:bg-sky-50 dark:hover:bg-[#0d2252] border border-sky-400/70 text-xs font-bold text-sky-700 dark:text-cyan-300 flex items-center gap-1.5 transition active:scale-95"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Ver Demo SOS</span>
                    </button>
                  )}
                  {allowDemoFill && (
                    <button
                      type="button"
                      onClick={handleLoadDemo}
                      className="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/90 hover:bg-blue-100 dark:hover:bg-blue-900 border border-sky-400 dark:border-[#37c8ff]/70 text-xs font-bold text-sky-700 dark:text-[#37c8ff] hover:text-slate-950 dark:hover:text-white flex items-center gap-1.5 transition active:scale-95 shadow"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                      <span>Cargar datos de prueba (Demo)</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {demoLoaded && (
            <div
              id="ficha-form-start"
              className="p-4 rounded-2xl bg-gradient-to-r from-emerald-50 dark:from-emerald-950/80 via-sky-50/70 dark:via-[#081c38] to-white dark:to-[#071536] border-2 border-emerald-500 dark:border-emerald-400 text-slate-900 dark:text-white space-y-3 shadow-lg animate-fade-in scroll-mt-24"
            >
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div>
                    <strong className="text-sm font-black text-emerald-800 dark:text-emerald-300 block">
                      Datos de prueba cargados en el formulario
                    </strong>
                    <span className="text-xs text-slate-700 dark:text-[#cfe4ff]">
                      Titular ejemplo: <strong>{formData.nombre || 'Carlos Alberto Gómez'}</strong> · Grupo{' '}
                      <strong>{formData.sangre || 'O+'}</strong> · Llavero <strong>#{formData.keychainId || '0042'}</strong>
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClearForm}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#050b1f] border border-slate-300 dark:border-[#1e3f8f] text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white"
                >
                  Volver a blanco
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingDemo}
                  onClick={handleQuickSaveDemo}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center gap-1.5 shadow active:scale-95 transition disabled:opacity-60"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{savingDemo ? 'Activando Demo…' : 'Guardar y Activar Demo ahora (PIN 1234)'}</span>
                </button>
                {onPreviewDemoSos && (
                  <button
                    type="button"
                    onClick={() => {
                      playChirp('click');
                      onPreviewDemoSos();
                    }}
                    className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#07122c] hover:bg-sky-50 dark:hover:bg-[#0d2252] border border-sky-400 text-sky-800 dark:text-cyan-200 font-bold text-xs flex items-center gap-1.5 active:scale-95 transition"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Ver Demo Ficha SOS</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Accessibility: Large Text Mode Toggle for Low-Vision Users */}
          <div className="p-3 rounded-2xl bg-white dark:bg-[#071536] border border-sky-300 dark:border-cyan-400/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-cyan-500/20 border border-cyan-400/60 flex items-center justify-center text-sky-700 dark:text-cyan-300 shrink-0">
                <ZoomIn className="w-5 h-5" />
              </div>
              <div>
                <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white block">
                  Modo Letra Grande (Poca Visión)
                </span>
                <span className="text-[11px] text-slate-600 dark:text-[#9db6dd]">
                  Agranda textos, casillas y bordes para completar tus datos con mayor claridad.
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={toggleLargeTextMode}
              className={`px-3.5 py-2 rounded-xl text-xs font-black transition active:scale-95 shrink-0 border ${
                largeTextMode
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-gray-950 border-emerald-300 shadow-md'
                  : 'bg-sky-50 dark:bg-[#0a235c] hover:bg-sky-100 dark:hover:bg-[#12368a] text-sky-800 dark:text-cyan-200 border-sky-300 dark:border-cyan-400/70'
              }`}
            >
              {largeTextMode ? '✓ Letra Grande ACTIVADA' : '🔍 Activar Letra Grande'}
            </button>
          </div>

          {/* Mode Switcher: Carga Rápida (1 min) vs Ficha Completa */}
          <div className="p-2 rounded-2xl bg-slate-100 dark:bg-[#050c20] border border-slate-200 dark:border-[#1e3f8f] grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                playChirp('click');
                setFormMode('fast');
              }}
              className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                formMode === 'fast'
                  ? 'bg-cyan-500 text-slate-950 shadow-md'
                  : 'bg-white/70 dark:bg-[#071536] text-slate-700 dark:text-[#b4ccf0] hover:bg-white dark:hover:bg-[#0c2152]'
              }`}
            >
              <Zap className="w-3.5 h-3.5 shrink-0" />
              <span>Carga Rápida (1 min)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                playChirp('click');
                setFormMode('complete');
              }}
              className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                formMode === 'complete'
                  ? 'bg-blue-600 text-white shadow-md'
                  : 'bg-white/70 dark:bg-[#071536] text-slate-700 dark:text-[#b4ccf0] hover:bg-white dark:hover:bg-[#0c2152]'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5 shrink-0" />
              <span>Ficha Completa</span>
            </button>
          </div>

          <form
            id={demoLoaded ? undefined : 'ficha-form-start'}
            noValidate
            onSubmit={handleSave}
            className={`space-y-3 scroll-mt-24 ${largeTextMode ? 'vortex-large-text' : ''}`}
          >
            {/* Profile Photo Uploader */}
            <PhotoUploader
              currentPhoto={formData.foto}
              onPhotoSelected={(foto) =>
                setFormData((prev) => ({ ...prev, foto: foto || '', fotoQr: undefined }))
              }
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div id="ficha-field-nombre">
                <label className={`block text-xs font-semibold mb-1 ${hasNombreError ? 'text-red-700 dark:text-red-300 font-bold' : 'text-slate-600 dark:text-[#9db6dd]'}`}>
                  Nombre y apellido completo *
                </label>
                <input
                  type="text"
                  placeholder="Ej: Juan Carlos Pérez"
                  value={formData.nombre || ''}
                  onChange={(e) => handleChange('nombre', e.target.value)}
                  aria-invalid={hasNombreError}
                  className={`w-full py-2.5 px-3 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none transition ${
                    hasNombreError
                      ? 'bg-red-50/50 dark:bg-red-950/30 border-2 border-red-500 ring-2 ring-red-500/20 focus:border-red-600 dark:focus:border-red-400'
                      : 'bg-white dark:bg-[#07122c] border border-slate-300 dark:border-[#1e3f8f] focus:border-sky-600 dark:focus:border-[#37c8ff]'
                  }`}
                />
                {hasNombreError && (
                  <p className="mt-1 text-[11px] font-semibold text-red-700 dark:text-red-300">
                    Ingresá tu nombre y apellido completo.
                  </p>
                )}
              </div>

              <div id="ficha-field-dni">
                <label className={`block text-xs font-semibold mb-1 ${hasDniError ? 'text-red-700 dark:text-red-300 font-bold' : 'text-slate-600 dark:text-[#9db6dd]'}`}>
                  DNI / Documento de identidad *
                </label>
                <input
                  type="text"
                  placeholder="Ej: 28.456.789"
                  value={formData.dni || ''}
                  onChange={(e) => handleChange('dni', e.target.value)}
                  aria-invalid={hasDniError}
                  className={`w-full py-2.5 px-3 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none transition ${
                    hasDniError
                      ? 'bg-red-50/50 dark:bg-red-950/30 border-2 border-red-500 ring-2 ring-red-500/20 focus:border-red-600 dark:focus:border-red-400'
                      : 'bg-white dark:bg-[#07122c] border border-slate-300 dark:border-[#1e3f8f] focus:border-sky-600 dark:focus:border-[#37c8ff]'
                  }`}
                />
                {hasDniError && (
                  <p className="mt-1 text-[11px] font-semibold text-red-700 dark:text-red-300">
                    Ingresá tu DNI para identificación en guardia.
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div id="ficha-field-domicilio" className="sm:col-span-2">
                <label className={`block text-xs font-semibold mb-1 ${hasDomicilioError ? 'text-red-700 dark:text-red-300 font-bold' : 'text-slate-600 dark:text-[#9db6dd]'}`}>
                  Domicilio en Punta Alta *
                </label>
                <input
                  type="text"
                  placeholder="Ej: Paso 1234, Punta Alta"
                  value={formData.domicilio || ''}
                  onChange={(e) => handleChange('domicilio', e.target.value)}
                  aria-invalid={hasDomicilioError}
                  className={`w-full py-2.5 px-3 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none transition ${
                    hasDomicilioError
                      ? 'bg-red-50/50 dark:bg-red-950/30 border-2 border-red-500 ring-2 ring-red-500/20 focus:border-red-600 dark:focus:border-red-400'
                      : 'bg-white dark:bg-[#07122c] border border-slate-300 dark:border-[#1e3f8f] focus:border-sky-600 dark:focus:border-[#37c8ff]'
                  }`}
                />
                {hasDomicilioError && (
                  <p className="mt-1 text-[11px] font-semibold text-red-700 dark:text-red-300">
                    Ingresá tu domicilio declarado de referencia.
                  </p>
                )}
              </div>

              <div id="ficha-field-sangre">
                <label className={`block text-xs font-semibold mb-1 ${hasSangreError ? 'text-red-700 dark:text-red-300 font-bold' : 'text-slate-600 dark:text-[#9db6dd]'}`}>
                  Grupo Sanguíneo *
                </label>
                <select
                  value={formData.sangre || ''}
                  onChange={(e) => handleChange('sangre', e.target.value)}
                  aria-invalid={hasSangreError}
                  className={`w-full py-2.5 px-3 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none transition ${
                    hasSangreError
                      ? 'bg-red-50/50 dark:bg-red-950/30 border-2 border-red-500 ring-2 ring-red-500/20 focus:border-red-600 dark:focus:border-red-400'
                      : 'bg-white dark:bg-[#07122c] border border-slate-300 dark:border-[#1e3f8f] focus:border-sky-600 dark:focus:border-[#37c8ff]'
                  }`}
                >
                  <option value="">Seleccionar</option>
                  {BLOOD_TYPES.map((bt) => (
                    <option key={bt} value={bt}>
                      {bt}
                    </option>
                  ))}
                </select>
                {hasSangreError && (
                  <p className="mt-1 text-[11px] font-semibold text-red-700 dark:text-red-300">
                    Seleccioná tu grupo sanguíneo.
                  </p>
                )}
              </div>
            </div>

            {formMode === 'complete' && (
              <>
                {/* Respaldo de Grupo Sanguíneo y Donante de Órganos (INCUCAI) */}
                <BloodAndDonorFields
                  formData={formData}
                  onChange={handleChange}
                />

                {/* Selector de Sexo Biológico y Datos de Embarazo Auto-Actualizables */}
                <PregnancyFields
                  formData={formData}
                  onChange={handleChange}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-amber-700 dark:text-amber-300 mb-1">
                      ¿Tiene alguna enfermedad o alergia?
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: Hipertensión, Diabetes, Alérgico a penicilina"
                      value={formData.enf || ''}
                      onChange={(e) => handleChange('enf', e.target.value)}
                      className="w-full py-2.5 px-3 rounded-xl bg-white dark:bg-[#07122c] border border-slate-300 dark:border-[#1e3f8f] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-sky-700 dark:text-cyan-300 mb-1">
                      ¿Toma medicamentos habitualmente?
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: Losartán 50mg, Levotiroxina"
                      value={formData.med || ''}
                      onChange={(e) => handleChange('med', e.target.value)}
                      className="w-full py-2.5 px-3 rounded-xl bg-white dark:bg-[#07122c] border border-slate-300 dark:border-[#1e3f8f] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                    />
                  </div>
                </div>

                {/* Gestión de Medicación Diaria y Recordatorios Simples */}
                <DailyMedicationSection
                  compact={true}
                  defaultExpanded={false}
                  currentSosMedText={formData.med}
                  onSyncToSosMedField={(summary) => handleChange('med', summary)}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-[#9db6dd] mb-1">
                      Obra Social / Prepaga (DIBA, IOMA, PAMI, etc.)
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: DIBA, IOMA, PAMI, OSDE"
                      value={formData.obraSocial || ''}
                      onChange={(e) => handleChange('obraSocial', e.target.value)}
                      className="w-full py-2.5 px-3 rounded-xl bg-white dark:bg-[#07122c] border border-slate-300 dark:border-[#1e3f8f] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-600 dark:focus:border-[#37c8ff]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-[#9db6dd] mb-1">
                      Médico de cabecera / Centro de salud
                    </label>
                    <input
                      type="text"
                      placeholder="Nombre de tu doctor o clínica"
                      value={formData.doc || ''}
                      onChange={(e) => handleChange('doc', e.target.value)}
                      className="w-full py-2.5 px-3 rounded-xl bg-white dark:bg-[#07122c] border border-slate-300 dark:border-[#1e3f8f] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-600 dark:focus:border-[#37c8ff]"
                    />
                  </div>
                </div>
              </>
            )}

            {/* Contact Phones */}
            <div
              id="ficha-field-contactos"
              className={`p-3.5 rounded-2xl space-y-3 transition ${
                hasContactoError
                  ? 'bg-red-50/40 dark:bg-red-950/25 border-2 border-red-500 ring-2 ring-red-500/20'
                  : 'bg-white dark:bg-[#07122c] border border-slate-300 dark:border-[#1e3f8f]/80'
              }`}
            >
              <h4 className={`text-xs font-bold uppercase tracking-wider ${hasContactoError ? 'text-red-700 dark:text-red-300' : 'text-sky-700 dark:text-[#37c8ff]'}`}>
                {formMode === 'fast'
                  ? 'Teléfono / WhatsApp de emergencia *'
                  : 'Teléfonos y WhatsApp para auxilio de emergencia *'}
              </h4>
              <p className={`text-[11px] ${hasContactoError ? 'text-red-700 dark:text-red-200 font-semibold' : 'text-slate-600 dark:text-[#9db6dd]'}`}>
                {hasContactoError
                  ? 'Falta un contacto de emergencia: ingresá al menos un teléfono o número de WhatsApp.'
                  : formMode === 'fast'
                    ? 'Con un solo número de WhatsApp o teléfono (ej: 2932123456) ya alcanza para activar tus alertas SOS y el QR.'
                    : 'Cargá al menos un teléfono o WhatsApp con código de área (ej: 2932123456) para activar los envíos de auxilio y el QR.'}
              </p>

              <div className={`grid grid-cols-1 ${formMode === 'complete' ? 'sm:grid-cols-2' : ''} gap-3`}>
                <div>
                  <label className="block text-xs text-slate-700 dark:text-gray-300 mb-1">
                    {formMode === 'fast' ? 'Teléfono o WhatsApp de auxilio (ej: familiar) *' : 'Teléfono principal de auxilio'}
                  </label>
                  <input
                    type="tel"
                    placeholder="Ej: 2932420000"
                    value={formData.tel || ''}
                    onChange={(e) => handleChange('tel', e.target.value)}
                    aria-invalid={hasContactoError}
                    className={`w-full py-2.5 px-3 rounded-lg bg-slate-50 dark:bg-[#050b1f] text-sm text-slate-900 dark:text-white focus:outline-none ${
                      hasContactoError
                        ? 'border-2 border-red-500 focus:border-red-600 dark:focus:border-red-400'
                        : 'border border-slate-300 dark:border-[#1e3f8f] focus:border-sky-600 dark:focus:border-[#37c8ff]'
                    }`}
                  />
                </div>

                {formMode === 'complete' && (
                  <>
                    <div>
                      <label className="block text-xs text-slate-700 dark:text-gray-300 mb-1">WhatsApp de Familiar</label>
                      <input
                        type="tel"
                        placeholder="Ej: 2932123456"
                        value={formData.cfam || ''}
                        onChange={(e) => handleChange('cfam', e.target.value)}
                        aria-invalid={hasContactoError}
                        className={`w-full py-2.5 px-3 rounded-lg bg-slate-50 dark:bg-[#050b1f] text-sm text-slate-900 dark:text-white focus:outline-none ${
                          hasContactoError
                            ? 'border-2 border-red-500 focus:border-red-600 dark:focus:border-red-400'
                            : 'border border-slate-300 dark:border-[#1e3f8f] focus:border-emerald-500 dark:focus:border-emerald-400'
                        }`}
                      />
                    </div>

                    <div>
                      <label className="block text-xs text-slate-700 dark:text-gray-300 mb-1">WhatsApp de Amigo / Allegado</label>
                      <input
                        type="tel"
                        placeholder="Ej: 2932654321"
                        value={formData.cami || ''}
                        onChange={(e) => handleChange('cami', e.target.value)}
                        aria-invalid={hasContactoError}
                        className={`w-full py-2.5 px-3 rounded-lg bg-slate-50 dark:bg-[#050b1f] text-sm text-slate-900 dark:text-white focus:outline-none ${
                          hasContactoError
                            ? 'border-2 border-red-500 focus:border-red-600 dark:focus:border-red-400'
                            : 'border border-slate-300 dark:border-[#1e3f8f] focus:border-emerald-500 dark:focus:border-emerald-400'
                        }`}
                      />
                    </div>

                    <div>
                      <label className="block text-xs text-slate-700 dark:text-gray-300 mb-1">WhatsApp de Médico de cabecera</label>
                      <input
                        type="tel"
                        placeholder="Ej: 2932987654"
                        value={formData.cmed || ''}
                        onChange={(e) => handleChange('cmed', e.target.value)}
                        aria-invalid={hasContactoError}
                        className={`w-full py-2.5 px-3 rounded-lg bg-slate-50 dark:bg-[#050b1f] text-sm text-slate-900 dark:text-white focus:outline-none ${
                          hasContactoError
                            ? 'border-2 border-red-500 focus:border-red-600 dark:focus:border-red-400'
                            : 'border border-slate-300 dark:border-[#1e3f8f] focus:border-emerald-500 dark:focus:border-emerald-400'
                        }`}
                      />
                    </div>
                  </>
                )}
              </div>
            </div>

            {formMode === 'fast' ? (
              <button
                type="button"
                onClick={() => {
                  playChirp('click');
                  setFormMode('complete');
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-sky-50 dark:bg-[#071536] hover:bg-sky-100 dark:hover:bg-[#0c2152] border border-dashed border-sky-400/70 text-sky-800 dark:text-cyan-200 text-xs font-bold flex items-center justify-center gap-2 transition"
              >
                <ChevronDown className="w-4 h-4 shrink-0" />
                <span>+ Agregar alergias, medicación, donante, obra social o más teléfonos (opcional)</span>
              </button>
            ) : (
              <>
                {/* Historial Clínico y Antecedentes (Editable) */}
                <ClinicalHistorySection
                  record={medicalRecord}
                  isEditing={true}
                  editForm={formData}
                  onFormChange={handleChange}
                />
                <button
                  type="button"
                  onClick={() => {
                    playChirp('click');
                    setFormMode('fast');
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-[#07122c] border border-slate-200 dark:border-[#1e3f8f] text-slate-600 dark:text-[#9db6dd] text-[11px] font-semibold flex items-center justify-center gap-1.5"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Volver a vista rápida (solo datos esenciales)</span>
                </button>
              </>
            )}

            {/* Clave de Seguridad OBLIGATORIA */}
            <div
              id="ficha-field-pin"
              className={`p-3.5 rounded-2xl space-y-2 transition ${
                hasPinLengthError || hasPinMismatchError
                  ? 'bg-red-50/40 dark:bg-red-950/25 border-2 border-red-500 ring-2 ring-red-500/20'
                  : 'bg-white dark:bg-[#091535] border-2 border-[#37c8ff]/60'
              }`}
            >
              <div className="flex items-center gap-2">
                <KeyRound className={`w-4 h-4 ${hasPinLengthError || hasPinMismatchError ? 'text-red-600 dark:text-red-400' : 'text-sky-700 dark:text-[#37c8ff]'}`} />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                  {hasPinConfigured ? 'Cambiar clave PIN de seguridad (opcional)' : 'Crear clave PIN de seguridad (obligatoria)'}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-[#9db6dd]">
                Esta clave numérica (4 a 6 números) protegerá tus datos. Una vez guardados, nadie podrá ver este formulario ni alterarlo sin tu clave.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="relative">
                  <input
                    type={showNewPin ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="Clave (4 a 6 números)"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    className={`w-full py-2.5 pl-3 pr-10 rounded-xl bg-white dark:bg-[#07122c] text-sm text-slate-900 dark:text-white focus:outline-none ${
                      hasPinLengthError
                        ? 'border-2 border-red-500 focus:border-red-600'
                        : 'border border-slate-300 dark:border-[#1e3f8f] focus:border-sky-600 dark:focus:border-[#37c8ff]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPin((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-sky-700 dark:text-slate-400 dark:hover:text-cyan-300"
                    aria-label={showNewPin ? 'Ocultar clave' : 'Ver clave'}
                  >
                    {showNewPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                <div className="relative">
                  <input
                    type={showConfirmPin ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="Repetir clave para confirmar"
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value)}
                    className={`w-full py-2.5 pl-3 pr-10 rounded-xl bg-white dark:bg-[#07122c] text-sm text-slate-900 dark:text-white focus:outline-none ${
                      hasPinMismatchError
                        ? 'border-2 border-red-500 focus:border-red-600'
                        : 'border border-slate-300 dark:border-[#1e3f8f] focus:border-sky-600 dark:focus:border-[#37c8ff]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPin((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-sky-700 dark:text-slate-400 dark:hover:text-cyan-300"
                    aria-label={showConfirmPin ? 'Ocultar confirmación' : 'Ver confirmación'}
                  >
                    {showConfirmPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              {(hasPinLengthError || hasPinMismatchError) && (
                <p className="text-[11px] font-semibold text-red-700 dark:text-red-300">
                  {hasPinLengthError
                    ? 'Ingresá una clave numérica de 4 a 6 dígitos.'
                    : 'Las dos claves ingresadas deben coincidir.'}
                </p>
              )}
            </div>

            {showFieldErrors && missingFormFields.length > 0 && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/85 border-2 border-red-500 text-xs text-red-900 dark:text-red-100 space-y-1.5 animate-fade-in"
              >
                <div className="flex items-center gap-2 font-black uppercase tracking-wide text-red-700 dark:text-red-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Completá los campos obligatorios para activar las funciones SOS</span>
                </div>
                <p className="leading-snug">
                  Para habilitar el envío por WhatsApp, la descarga de Mi QR y el Llavero Físico, completá los campos resaltados en rojo:
                </p>
                <ul className="list-disc list-inside font-bold space-y-0.5 text-red-800 dark:text-red-200">
                  {missingFormFields.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Save Buttons */}
            <div className="pt-2 flex flex-col sm:flex-row gap-2">
              <button
                type="submit"
                className="flex-1 flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl bg-gradient-to-r from-blue-600 to-[#1e5bff] hover:from-blue-500 hover:to-blue-600 text-white font-bold text-base font-heading tracking-wide shadow-lg shadow-blue-950 transition active:scale-95"
              >
                <Save className="w-5 h-5" />
                <span>GUARDAR DATOS Y BLOQUEAR FORMULARIO</span>
              </button>

              {allowDemoFill && (
                <button
                  type="button"
                  onClick={handleLoadDemo}
                  className="py-3 px-4 rounded-xl bg-blue-50 dark:bg-blue-950/70 hover:bg-blue-100 dark:hover:bg-blue-900 border border-sky-400 dark:border-[#37c8ff]/60 text-sky-800 dark:text-cyan-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition active:scale-95"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300" />
                  <span>Cargar datos Demo</span>
                </button>
              )}

              {Boolean(formData.nombre || formData.dni || formData.foto) && (
                <button
                  type="button"
                  onClick={handleClearForm}
                  className="py-3 px-4 rounded-xl bg-slate-100 dark:bg-gray-900 hover:bg-slate-100 dark:hover:bg-gray-800 border border-slate-300 dark:border-gray-700 text-slate-700 dark:text-gray-300 text-xs font-semibold transition active:scale-95"
                >
                  Limpiar campos
                </button>
              )}

              {hasData && (
                <button
                  type="button"
                  onClick={handleLock}
                  className="py-3 px-4 rounded-xl bg-white dark:bg-[#07122c] hover:bg-slate-200/70 dark:hover:bg-white/10 border border-slate-300 dark:border-gray-700 text-slate-700 dark:text-gray-300 text-xs font-semibold transition"
                >
                  Cancelar y bloquear
                </button>
              )}
            </div>
          </form>
            </>
          )}
        </div>
      )}
    </section>
  );
};
