import React, { useState, useEffect } from 'react';
import {
  X,
  Link2,
  Tag,
  CheckCircle2,
  ShieldCheck,
  User,
  Copy,
  AlertCircle,
  AlertTriangle,
  Unlink,
  Cloud,
  LogIn,
  Loader2,
  QrCode,
  Keyboard,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import {
  MedicalRecord,
  hasMedicalData,
  hasCompletePersonalFicha,
  getMissingCoreFichaFields,
  linkRecordToKeychain,
  unlinkRecordFromKeychain,
  generateCorrelativeUrl,
  generateKeychainUrl
} from '../utils/medicalData';
import { playChirp } from '../utils/callHandler';
import { KeychainGiftBanner } from './KeychainGiftBanner';
import { useAuth } from '../context/AuthContext';
import { auth } from '../firebase/firebase';
import {
  saveMedicalRecordToFirestore,
  verifyKeychainLinkingEligibility,
  lookupAssignedKeychainForRecord,
  normalizeKeychainId,
  KeychainLinkingCheckResult
} from '../firebase/firestoreService';

interface KeychainLinkModalProps {
  isOpen: boolean;
  onClose: () => void;
  record: MedicalRecord | null;
  onRecordUpdated: (updated: MedicalRecord) => void;
  onKeychainUnlinked?: (oldId: string) => void;
}

export const KeychainLinkModal: React.FC<KeychainLinkModalProps> = ({
  isOpen,
  onClose,
  record,
  onRecordUpdated,
  onKeychainUnlinked
}) => {
  const { user, signInWithGoogle } = useAuth();
  const [keychainInput, setKeychainInput] = useState<string>('');
  const [confirmKeychainInput, setConfirmKeychainInput] = useState<string>('');
  const [showManualEntry, setShowManualEntry] = useState<boolean>(false);
  const [successMessage, setSuccessMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [isChanging, setIsChanging] = useState<boolean>(false);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState<boolean>(false);
  const [assignedInfo, setAssignedInfo] = useState<{
    keychainId: string;
    maskedHint: string;
  } | null>(null);
  const [pendingWarningCheck, setPendingWarningCheck] = useState<KeychainLinkingCheckResult | null>(null);
  const [overrideConfirmed, setOverrideConfirmed] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) {
      setPendingWarningCheck(null);
      setOverrideConfirmed(false);
      setErrorMessage('');
      return;
    }
    let cancelled = false;
    if (user && record?.dni) {
      lookupAssignedKeychainForRecord(record)
        .then((res) => {
          if (!cancelled) {
            setAssignedInfo(res ? { keychainId: res.keychainId, maskedHint: res.maskedHint } : null);
          }
        })
        .catch(() => {
          if (!cancelled) setAssignedInfo(null);
        });
    } else {
      setAssignedInfo(null);
    }
    return () => {
      cancelled = true;
    };
  }, [isOpen, user, record?.dni, record?.nombre]);

  if (!isOpen) return null;

  const currentId = record?.keychainId;
  const isFichaComplete = hasCompletePersonalFicha(record);
  const missingFields = getMissingCoreFichaFields(record);

  const cleanInput1 = normalizeKeychainId(keychainInput);
  const cleanInput2 = normalizeKeychainId(confirmKeychainInput);
  const bothEntered = Boolean(cleanInput1 && cleanInput2);
  const inputsMismatch = Boolean(cleanInput1 && cleanInput2 && cleanInput1 !== cleanInput2);

  const handleGoogleConnect = async () => {
    setErrorMessage('');
    setSuccessMessage('');
    setIsSigningIn(true);
    playChirp('click');
    try {
      await signInWithGoogle();
      const signedUser = auth.currentUser;
      if (signedUser && record && hasMedicalData(record)) {
        if (record.keychainId) {
          const check = await verifyKeychainLinkingEligibility(
            record.keychainId,
            record,
            signedUser.uid
          );
          if (!check.canProceed) {
            setErrorMessage(check.message);
            return;
          }
        }
        await saveMedicalRecordToFirestore(record, signedUser.uid);
        if (record.keychainId) {
          setSuccessMessage(
            `¡Cuenta Google conectada! Tu llavero #${record.keychainId} ya quedó subido a la nube para cualquier celular.`
          );
        } else {
          setSuccessMessage(
            '¡Cuenta Google conectada! Ya podés vincular el número de tu llavero en la nube.'
          );
        }
        playChirp('success');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (/popup-closed-by-user|cancelled/i.test(msg)) {
        setErrorMessage(
          'Cancelaste el inicio de sesión con Google. Conectalo para poder subir el llavero a la nube.'
        );
      } else {
        setErrorMessage(
          'No se pudo conectar con Google. Verificá permitir ventanas emergentes e intentá nuevamente.'
        );
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const executeCloudLink = async (cleanId: string, activeUid: string) => {
    if (!record) return;
    const candidateRecord: MedicalRecord = {
      ...record,
      keychainId: cleanId
    };
    await saveMedicalRecordToFirestore(candidateRecord, activeUid);

    const updated = linkRecordToKeychain(record, cleanId);
    onRecordUpdated(updated);
    setSuccessMessage(
      `¡Llavero #${cleanId} vinculado y subido a la nube! Quien lo escanee desde cualquier celular verá toda tu ficha.`
    );
    setIsChanging(false);
    setKeychainInput('');
    setConfirmKeychainInput('');
    setPendingWarningCheck(null);
    setOverrideConfirmed(false);
    setShowManualEntry(false);
    playChirp('success');
  };

  const handleLink = async (directId?: string, forceConfirmed = false) => {
    if (!isFichaComplete || !record) {
      setErrorMessage(
        `Primero completá todos tus datos personales en la Ficha Médica (faltan: ${missingFields.join(', ')}).`
      );
      return;
    }

    const activeUser = auth.currentUser || user;
    if (!activeUser) {
      setErrorMessage(
        'Primero conectá tu cuenta Google para guardar el llavero en la nube y que pueda abrirse desde cualquier otro celular.'
      );
      return;
    }

    let cleanId = '';
    if (directId) {
      cleanId = normalizeKeychainId(directId);
    } else {
      if (!cleanInput1) {
        setErrorMessage('Por favor escribí el número impreso en el llavero (ej: 0001 o 0042).');
        return;
      }
      if (!cleanInput2) {
        setErrorMessage('Por seguridad, volvé a escribir el número en el segundo casillero para confirmarlo.');
        return;
      }
      if (cleanInput1 !== cleanInput2) {
        setErrorMessage(
          `Los dos números no coinciden (#${cleanInput1} vs #${cleanInput2}). Revisá el número impreso en tu llavero.`
        );
        return;
      }
      cleanId = cleanInput1;
    }

    setErrorMessage('');
    setSuccessMessage('');
    setIsSyncingCloud(true);

    try {
      const check = await verifyKeychainLinkingEligibility(cleanId, record, activeUser.uid);

      if (!check.canProceed) {
        setPendingWarningCheck(check);
        setOverrideConfirmed(false);
        setErrorMessage(check.message);
        return;
      }

      if (check.requiresConfirmation && !forceConfirmed) {
        setPendingWarningCheck(check);
        setOverrideConfirmed(false);
        return;
      }

      await executeCloudLink(cleanId, activeUser.uid);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (/permission|insufficient|missing or insufficient/i.test(msg)) {
        setErrorMessage(
          `El llavero #${cleanId} ya está registrado por otro titular o no tenés permiso para sobrescribirlo. Verificá el número impreso.`
        );
      } else {
        setErrorMessage(
          'No pudimos confirmar el guardado en la nube. Verificá tu conexión a internet e intentá nuevamente.'
        );
      }
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handleUnlink = () => {
    if (!record || !record.keychainId) return;
    const oldId = record.keychainId;
    const updated = unlinkRecordFromKeychain(record);
    onRecordUpdated(updated);
    if (onKeychainUnlinked) {
      onKeychainUnlinked(oldId);
    }
    setSuccessMessage(`Se desvinculó el llavero #${oldId}.`);
    setErrorMessage('');
    setPendingWarningCheck(null);
    setOverrideConfirmed(false);
    setIsChanging(false);
    playChirp('click');
  };

  const handleCopyLink = () => {
    if (!isFichaComplete || !currentId) return;
    const url =
      record && hasMedicalData(record)
        ? generateKeychainUrl(record)
        : generateCorrelativeUrl(currentId);
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      playChirp('click');
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 dark:bg-black/85 backdrop-blur-md animate-fade-in overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="keychain-link-title"
    >
      <div className="relative w-full max-w-lg rounded-3xl bg-gradient-to-b from-white dark:from-[#0a1838] via-sky-50/70 dark:via-[#08132d] to-slate-50 dark:to-[#050b1f] border-2 border-blue-500 dark:border-[#1e5bff] p-5 sm:p-6 shadow-2xl shadow-blue-950/80 text-slate-900 dark:text-white my-auto">
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-sky-50 dark:bg-[#0a1f55] hover:bg-sky-100 dark:hover:bg-[#122e7a] border border-[#37c8ff]/60 flex items-center justify-center text-sky-700 dark:text-[#37c8ff] hover:text-slate-950 dark:hover:text-white transition active:scale-95 z-10"
          aria-label="Cerrar ventana"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-3 pb-4 border-b border-slate-300 dark:border-[#1e3f8f]/60 pr-10">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-500/20 border-2 border-amber-400 dark:border-amber-400 flex items-center justify-center text-amber-700 dark:text-amber-300 shadow-md shadow-amber-950/50 shrink-0">
            <Link2 className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400 block">
              ASOCIACIÓN SEGURA DE LLAVERO
            </span>
            <h2 id="keychain-link-title" className="text-xl sm:text-2xl font-black font-heading text-slate-900 dark:text-white">
              Vincular Llavero Físico
            </h2>
          </div>
        </div>

        {/* Holder preview card */}
        <div className="mt-4 p-3.5 rounded-2xl bg-white dark:bg-[#07122c] border border-slate-300 dark:border-[#1e3f8f] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="w-14 h-14 rounded-2xl overflow-hidden border-2 border-sky-500 dark:border-[#37c8ff] bg-sky-50 dark:bg-[#0a1f55] flex items-center justify-center shrink-0"
              style={{ width: '56px', height: '56px', minWidth: '56px', minHeight: '56px' }}
            >
              {record?.foto ? (
                <img
                  src={record.foto}
                  alt="Foto titular"
                  className="w-full h-full object-cover block"
                  loading="eager"
                />
              ) : (
                <User className="w-6 h-6 text-sky-700 dark:text-[#37c8ff]" />
              )}
            </div>
            <div>
              <span className="text-[10px] text-slate-600 dark:text-[#9db6dd] font-bold uppercase tracking-wider">
                Ficha a vincular
              </span>
              <div className="text-base sm:text-lg font-black font-heading text-slate-900 dark:text-white">
                {record?.nombre || 'Titular de la ficha'}
              </div>
              <div className="text-xs text-sky-700 dark:text-[#37c8ff]">
                {record?.dni ? `DNI: ${record.dni}` : 'Punta Alta · Buenos Aires'}
              </div>
            </div>
          </div>

          {record?.sangre && (
            <div className="shrink-0 text-center px-3 py-1.5 rounded-xl bg-red-600 text-white border border-red-400 text-xs font-black font-heading">
              {record.sangre}
            </div>
          )}
        </div>

        {!isFichaComplete && (
          <div className="mt-4 p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/70 border border-amber-400/80 text-amber-900 dark:text-amber-100 text-xs leading-snug">
            <strong>Ficha incompleta:</strong> Para vincular un llavero físico o copiar el enlace SOS, primero completá todos tus datos personales (faltan: <strong>{missingFields.join(', ')}</strong>).
          </div>
        )}

        {/* Cloud / Google Sign-In Gate */}
        {!user ? (
          <div className="mt-4 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border-2 border-amber-400 dark:border-amber-500/80 space-y-3">
            <div className="flex items-start gap-2.5">
              <Cloud className="w-5 h-5 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-xs font-black uppercase tracking-wider text-amber-900 dark:text-amber-200">
                  {currentId
                    ? `Llavero #${currentId} guardado solo en este celular`
                    : 'Conectá Google antes de vincular tu llavero'}
                </h3>
                <p className="text-xs text-amber-900/90 dark:text-amber-100/90 leading-relaxed">
                  {currentId
                    ? `Como todavía no iniciaste sesión con Google, el llavero #${currentId} no está subido a la nube. Conectá tu cuenta Google para que cualquier médico o ambulancia pueda verlo al escanearlo desde otro teléfono.`
                    : 'Para que tu número de llavero (ej: #0001) funcione cuando otra persona lo escanee desde otro celular, primero iniciá sesión con Google para guardar tu ficha en la nube.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={isSigningIn}
              onClick={handleGoogleConnect}
              className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-md flex items-center justify-center gap-2 transition active:scale-95 disabled:opacity-60"
            >
              {isSigningIn ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Conectando cuenta Google…</span>
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  <span>
                    {currentId ? `Conectar Google y subir #${currentId} a la nube` : 'Conectar Google para vincular'}
                  </span>
                </>
              )}
            </button>
          </div>
        ) : (
          <div className="mt-4 px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-400/50 text-emerald-800 dark:text-emerald-200 text-[11px] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>
              Sesión en la nube activa (<strong>{user.email || user.displayName || 'Google'}</strong>): validación automática contra el padrón habilitada.
            </span>
          </div>
        )}

        {/* Success feedback */}
        {successMessage && (
          <div className="mt-4 p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/90 border border-emerald-400 dark:border-emerald-500 text-emerald-800 dark:text-emerald-200 text-xs font-semibold text-center flex items-center justify-center gap-2 animate-fade-in">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Error feedback */}
        {errorMessage && (
          <div className="mt-4 p-3 rounded-2xl bg-red-50 dark:bg-red-950/90 border border-red-400 dark:border-red-500 text-red-800 dark:text-red-200 text-xs font-semibold flex flex-col gap-2 animate-fade-in">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-5 h-5 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
            {pendingWarningCheck?.assignedKeychainId && (
              <button
                type="button"
                disabled={isSyncingCloud}
                onClick={() => handleLink(pendingWarningCheck.assignedKeychainId, true)}
                className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow transition active:scale-95"
              >
                Usar mi llavero asignado #{pendingWarningCheck.assignedKeychainId}
              </button>
            )}
          </div>
        )}

        {/* STATE A: Already Linked */}
        {currentId && !isChanging ? (
          <div className="mt-4 space-y-4">
            <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-50 dark:from-emerald-950/60 to-slate-50 dark:to-[#071536] border-2 border-emerald-300 dark:border-emerald-500/80 shadow-lg">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className={`w-3 h-3 rounded-full ${user ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    {user ? 'Llavero Físico Enlazado en la Nube' : 'Llavero Físico Enlazado (Solo Local)'}
                  </span>
                </div>
                <span className="px-3 py-1 rounded-full bg-emerald-500 text-black font-black font-mono text-sm shadow">
                  #{currentId}
                </span>
              </div>

              <p className="text-xs text-slate-700 dark:text-gray-200 mt-2 leading-relaxed">
                {user ? (
                  <>
                    ¡Tu ficha médica ya está activa en el llavero físico <strong>#{currentId}</strong>! No necesitás volver a cargar nada. Quien escanee el QR del llavero desde cualquier celular verá inmediatamente tu foto, tus contactos de emergencia y tus datos médicos.
                  </>
                ) : (
                  <>
                    El número <strong>#{currentId}</strong> está asociado únicamente en este teléfono. Tocá el botón azul de arriba para conectar Google y publicarlo en la nube.
                  </>
                )}
              </p>

              <div className="mt-3 pt-3 border-t border-emerald-300 dark:border-emerald-500/30 flex items-center justify-between flex-wrap gap-2">
                <span className="text-[11px] text-slate-600 dark:text-[#9db6dd] font-mono">
                  Enlace directo: #id={currentId}
                </span>
                <button
                  type="button"
                  disabled={!isFichaComplete}
                  onClick={handleCopyLink}
                  className="px-3 py-1 rounded-lg bg-sky-50 dark:bg-[#0a1f55] hover:bg-sky-100 dark:hover:bg-[#122e7a] border border-[#37c8ff]/60 text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5 transition active:scale-95 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Copy className="w-3.5 h-3.5 text-sky-700 dark:text-[#37c8ff]" />
                  <span>{copied ? '¡Copiado!' : 'Copiar enlace'}</span>
                </button>
              </div>
            </div>

            {/* Actions for linked keychain */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsChanging(true);
                  setShowManualEntry(true);
                  setErrorMessage('');
                  setPendingWarningCheck(null);
                  setOverrideConfirmed(false);
                }}
                className="py-2.5 px-4 rounded-xl bg-sky-50 dark:bg-[#0a1f55] hover:bg-sky-100 dark:hover:bg-[#122e7a] border border-sky-500 dark:border-[#37c8ff] text-slate-900 dark:text-white font-bold text-xs flex items-center gap-2 transition active:scale-95"
              >
                <Tag className="w-4 h-4 text-sky-700 dark:text-[#37c8ff]" />
                <span>Cambiar número de llavero</span>
              </button>

              <button
                type="button"
                onClick={handleUnlink}
                className="py-2.5 px-4 rounded-xl bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/60 border border-red-300 dark:border-red-500/50 text-red-700 dark:text-red-300 font-semibold text-xs flex items-center gap-2 transition active:scale-95"
              >
                <Unlink className="w-4 h-4 text-red-700 dark:text-red-400" />
                <span>Desvincular</span>
              </button>
            </div>
          </div>
        ) : (
          /* STATE B: Not Linked yet, or Changing */
          <div className="mt-4 space-y-3.5">
            <KeychainGiftBanner variant="compact" />

            {/* Auto-detected assignment from Padrón */}
            {assignedInfo && (
              <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/65 border-2 border-emerald-500 dark:border-emerald-400 space-y-2.5 shadow-md">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-300 shrink-0" />
                    <span className="text-xs font-black uppercase tracking-wider text-emerald-900 dark:text-emerald-200">
                      Número asignado detectado
                    </span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white font-mono font-black text-xs">
                    #{assignedInfo.keychainId}
                  </span>
                </div>
                <p className="text-xs text-emerald-900 dark:text-emerald-100 leading-relaxed">
                  Tu ficha coincide con la reserva del llavero <strong>#{assignedInfo.keychainId}</strong> en el padrón oficial. Podés vincularlo directo sin escribir nada:
                </p>
                <button
                  type="button"
                  disabled={!isFichaComplete || !user || isSyncingCloud}
                  onClick={() => handleLink(assignedInfo.keychainId, true)}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-green-500 hover:from-emerald-500 hover:to-green-400 text-white font-black text-xs shadow-md flex items-center justify-center gap-2 transition active:scale-95 disabled:opacity-50"
                >
                  {isSyncingCloud ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Vinculando #{assignedInfo.keychainId}…</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="w-4 h-4" />
                      <span>Vincular mi llavero #{assignedInfo.keychainId} ahora</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Recommended Zero-Error Path: Scan physical QR or WhatsApp link */}
            <div className="p-4 rounded-2xl bg-white dark:bg-[#07122c] border-2 border-sky-400 dark:border-[#37c8ff]/70 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-black text-sky-700 dark:text-[#37c8ff] uppercase tracking-wider">
                <QrCode className="w-4 h-4 shrink-0" />
                <span>Método recomendado · Sin errores de tipeo</span>
              </div>
              <p className="text-xs text-slate-700 dark:text-gray-200 leading-relaxed">
                Para evitar equivocarte al escribir el número, <strong>escaneá el QR de tu llavero físico</strong> con la cámara de tu celular o abrí el <strong>link directo que te enviamos por WhatsApp</strong>. La aplicación leerá el número sola y lo vinculará en 1 toque.
              </p>
            </div>

            {/* Secondary Option Toggle: Manual Entry with Double Confirmation */}
            <div className="rounded-2xl bg-white dark:bg-[#07122c] border border-amber-300 dark:border-amber-500/50 overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  setShowManualEntry((prev) => !prev);
                  setErrorMessage('');
                  setPendingWarningCheck(null);
                  setOverrideConfirmed(false);
                }}
                className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-amber-50/70 dark:hover:bg-amber-950/30 transition"
              >
                <div className="flex items-center gap-2">
                  <Keyboard className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    ¿No podés escanear? Ingresar el número a mano
                  </span>
                </div>
                {showManualEntry ? (
                  <ChevronUp className="w-4 h-4 text-slate-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500" />
                )}
              </button>

              {showManualEntry && (
                <div className="px-4 pb-4 pt-2 border-t border-amber-200 dark:border-amber-500/30 space-y-3 animate-fade-in">
                  <p className="text-[11px] text-slate-600 dark:text-[#9db6dd] leading-snug">
                    Por seguridad, escribí el número impreso en tu llavero <strong>dos veces</strong> para evitar errores:
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                        1. Número del llavero:
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 font-mono font-bold text-sm">
                          #
                        </span>
                        <input
                          type="text"
                          placeholder="Ej: 0005"
                          disabled={!isFichaComplete || !user || isSyncingCloud}
                          value={keychainInput}
                          onChange={(e) => {
                            setKeychainInput(e.target.value);
                            setErrorMessage('');
                            setPendingWarningCheck(null);
                            setOverrideConfirmed(false);
                          }}
                          className="w-full py-2.5 pl-7 pr-3 rounded-xl bg-slate-50 dark:bg-[#050b1f] border-2 border-blue-500 dark:border-[#1e5bff] focus:border-emerald-500 text-slate-900 dark:text-white font-mono font-bold text-base placeholder-slate-400 focus:outline-none transition uppercase disabled:opacity-45"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                        2. Confirmá el número:
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 font-mono font-bold text-sm">
                          #
                        </span>
                        <input
                          type="text"
                          placeholder="Repetilo acá"
                          disabled={!isFichaComplete || !user || isSyncingCloud}
                          value={confirmKeychainInput}
                          onChange={(e) => {
                            setConfirmKeychainInput(e.target.value);
                            setErrorMessage('');
                            setPendingWarningCheck(null);
                            setOverrideConfirmed(false);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && bothEntered && !inputsMismatch) {
                              void handleLink();
                            }
                          }}
                          className={`w-full py-2.5 pl-7 pr-3 rounded-xl bg-slate-50 dark:bg-[#050b1f] border-2 text-slate-900 dark:text-white font-mono font-bold text-base placeholder-slate-400 focus:outline-none transition uppercase disabled:opacity-45 ${
                            inputsMismatch
                              ? 'border-red-500 focus:border-red-500'
                              : bothEntered && !inputsMismatch
                                ? 'border-emerald-500 focus:border-emerald-500'
                                : 'border-blue-500 dark:border-[#1e5bff] focus:border-emerald-500'
                          }`}
                        />
                      </div>
                    </div>
                  </div>

                  {inputsMismatch && (
                    <p className="text-[11px] font-bold text-red-700 dark:text-red-300 flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>Los dos números no coinciden (#{cleanInput1} vs #{cleanInput2}).</span>
                    </p>
                  )}

                  {bothEntered && !inputsMismatch && !pendingWarningCheck && (
                    <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Coincidencia confirmada: #{cleanInput1}. Tocá para verificar en el padrón y vincular.</span>
                    </p>
                  )}

                  {/* Warning / Confirmation step from Padrón check */}
                  {pendingWarningCheck && pendingWarningCheck.canProceed && pendingWarningCheck.requiresConfirmation && (
                    <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/70 border-2 border-amber-500 space-y-2.5">
                      <div className="flex items-start gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                        <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <span>{pendingWarningCheck.message}</span>
                      </div>

                      {pendingWarningCheck.assignedKeychainId && (
                        <button
                          type="button"
                          disabled={isSyncingCloud}
                          onClick={() => handleLink(pendingWarningCheck.assignedKeychainId, true)}
                          className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow transition active:scale-95"
                        >
                          Usar mi llavero asignado #{pendingWarningCheck.assignedKeychainId}
                        </button>
                      )}

                      <label className="flex items-start gap-2 text-[11px] text-amber-950 dark:text-amber-100 cursor-pointer pt-1">
                        <input
                          type="checkbox"
                          checked={overrideConfirmed}
                          onChange={(e) => setOverrideConfirmed(e.target.checked)}
                          className="mt-0.5 rounded border-amber-500 text-amber-600 focus:ring-amber-500"
                        />
                        <span>
                          Confirmo que tengo el llavero físico <strong>#{pendingWarningCheck.cleanKeychainId}</strong> en mi mano y quiero vincular ese número igualmente.
                        </span>
                      </label>

                      <button
                        type="button"
                        disabled={!overrideConfirmed || isSyncingCloud}
                        onClick={() => handleLink(pendingWarningCheck.cleanKeychainId, true)}
                        className="w-full py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black text-xs shadow transition active:scale-95 disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        {isSyncingCloud ? 'Vinculando…' : `Confirmar y Vincular #${pendingWarningCheck.cleanKeychainId}`}
                      </button>
                    </div>
                  )}

                  {!pendingWarningCheck?.requiresConfirmation && (
                    <button
                      type="button"
                      disabled={!isFichaComplete || !user || isSyncingCloud || !bothEntered || inputsMismatch}
                      onClick={() => void handleLink()}
                      className="w-full py-3 px-5 rounded-xl bg-gradient-to-r from-emerald-600 via-green-600 to-emerald-500 hover:from-emerald-500 hover:to-green-400 text-white font-black font-heading text-sm shadow-lg shadow-emerald-950/30 flex items-center justify-center gap-2 active:scale-95 transition disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      {isSyncingCloud ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Verificando y vinculando…</span>
                        </>
                      ) : (
                        <>
                          <Link2 className="w-4 h-4" />
                          <span>Verificar y Vincular #{cleanInput1 || '---'}</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>

            {isChanging && (
              <button
                type="button"
                onClick={() => {
                  setIsChanging(false);
                  setPendingWarningCheck(null);
                  setOverrideConfirmed(false);
                }}
                className="w-full py-2 text-center text-xs text-slate-600 dark:text-gray-400 hover:text-slate-950 dark:hover:text-white"
              >
                Cancelar cambio y mantener #{currentId}
              </button>
            )}
          </div>
        )}

        {/* Modal Footer button */}
        <div className="mt-6 pt-4 border-t border-slate-300 dark:border-[#1e3f8f]/60 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="py-2.5 px-6 rounded-xl bg-sky-50 dark:bg-[#0a1f55] hover:bg-sky-100 dark:hover:bg-[#122e7a] border border-[#37c8ff]/60 text-slate-900 dark:text-white font-bold text-xs transition active:scale-95"
          >
            Listo / Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
