import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  CreditCard,
  Copy,
  Check,
  Send,
  KeyRound,
  Lock,
  Unlock,
  Sparkles,
  Eye,
  HeartPulse,
  CheckCircle2,
  ExternalLink,
  Zap,
  Loader2,
  AlertCircle,
  RefreshCw,
  Mail
} from 'lucide-react';
import {
  SystemConfig,
  MercadoPagoStatusResponse,
  formatCurrency,
  buildMembershipWhatsAppUrl,
  verifyActivationCode,
  unlockMembershipLocally,
  fetchMercadoPagoStatus,
  createMercadoPagoCheckout,
  createMercadoPagoSubscriptionClient,
  verifyMercadoPagoPaymentClient,
  verifyMercadoPagoSubscriptionClient
} from '../utils/systemConfig';
import { playChirp, openExternalUrl } from '../utils/callHandler';
import { KeychainGiftBanner } from './KeychainGiftBanner';

export interface MercadoPagoReturnFeedback {
  state: 'idle' | 'verifying' | 'approved' | 'pending' | 'error';
  message?: string;
}

interface MembershipGateCardProps {
  systemConfig: SystemConfig;
  isUnlocked: boolean;
  onUnlocked: () => void;
  onPreviewDemoSos?: () => void;
  mpFeedback?: MercadoPagoReturnFeedback | null;
  compact?: boolean;
}

export const MembershipGateCard: React.FC<MembershipGateCardProps> = ({
  systemConfig,
  isUnlocked,
  onUnlocked,
  onPreviewDemoSos,
  mpFeedback,
  compact = false
}) => {
  const [copiedAlias, setCopiedAlias] = useState<boolean>(false);
  const [copiedCbu, setCopiedCbu] = useState<boolean>(false);
  const [applicantName, setApplicantName] = useState<string>('');
  const [applicantDni, setApplicantDni] = useState<string>('');
  const [activationCode, setActivationCode] = useState<string>('');
  const [verifying, setVerifying] = useState<boolean>(false);
  const [codeError, setCodeError] = useState<string>('');
  const [justUnlockedMsg, setJustUnlockedMsg] = useState<string>('');

  // Mercado Pago Automatic Checkout state
  const [mpStatus, setMpStatus] = useState<MercadoPagoStatusResponse>({
    configured: false,
    mode: 'unconfigured'
  });
  const [mpStatusChecked, setMpStatusChecked] = useState<boolean>(false);
  const [mpBillingMode, setMpBillingMode] = useState<'subscription' | 'one_time'>('subscription');
  const [mpPayerEmail, setMpPayerEmail] = useState<string>('');
  const [mpCreating, setMpCreating] = useState<boolean>(false);
  const [mpError, setMpError] = useState<string>('');
  const [showManualOpVerify, setShowManualOpVerify] = useState<boolean>(false);
  const [mpOperationId, setMpOperationId] = useState<string>('');
  const [mpVerifyingOp, setMpVerifyingOp] = useState<boolean>(false);

  useEffect(() => {
    if (!systemConfig.isMembershipRequired || isUnlocked) return;
    let active = true;
    fetchMercadoPagoStatus().then((status) => {
      if (!active) return;
      setMpStatus(status);
      setMpStatusChecked(true);
    });
    return () => {
      active = false;
    };
  }, [systemConfig.isMembershipRequired, isUnlocked]);

  const feeFormatted = formatCurrency(systemConfig.monthlyFee);
  const alias = systemConfig.paymentAlias || 'vortex.id.auxilio';
  const cbu = systemConfig.paymentCbu || '';
  const holder = systemConfig.paymentHolder || 'VORTEX ID · PUNTA ALTA';

  const handleCopyAlias = async () => {
    playChirp('click');
    try {
      await navigator.clipboard.writeText(alias);
    } catch {
      // fallback ignore
    }
    setCopiedAlias(true);
    setTimeout(() => setCopiedAlias(false), 2200);
  };

  const handleCopyCbu = async () => {
    if (!cbu) return;
    playChirp('click');
    try {
      await navigator.clipboard.writeText(cbu);
    } catch {
      // fallback ignore
    }
    setCopiedCbu(true);
    setTimeout(() => setCopiedCbu(false), 2200);
  };

  const handleSendWhatsAppReceipt = () => {
    playChirp('click');
    const url = buildMembershipWhatsAppUrl(systemConfig, {
      nombre: applicantName,
      dni: applicantDni
    });
    openExternalUrl(url);
  };

  const handleStartMercadoPagoCheckout = async () => {
    playChirp('click');
    setMpError('');

    if (mpBillingMode === 'subscription') {
      const cleanEmail = mpPayerEmail.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
        setMpError('Ingresá el email de tu cuenta de Mercado Pago para adherirte al débito automático mensual.');
        return;
      }

      setMpCreating(true);
      try {
        const result = await createMercadoPagoSubscriptionClient({
          payerEmail: cleanEmail,
          holderName: applicantName,
          dni: applicantDni
        });
        if (!result.ok || !result.initPoint) {
          setMpError(result.error || 'No se pudo iniciar el débito automático con Mercado Pago.');
          return;
        }

        const isInsideIframe = (() => {
          try {
            return window.self !== window.top;
          } catch {
            return true;
          }
        })();

        if (isInsideIframe) {
          openExternalUrl(result.initPoint);
          setShowManualOpVerify(true);
        } else {
          window.location.assign(result.initPoint);
        }
      } finally {
        setMpCreating(false);
      }
      return;
    }

    setMpCreating(true);
    try {
      const result = await createMercadoPagoCheckout({
        holderName: applicantName,
        dni: applicantDni
      });
      if (!result.ok || !result.initPoint) {
        setMpError(result.error || 'No se pudo iniciar el pago con Mercado Pago.');
        return;
      }

      const isInsideIframe = (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })();

      if (isInsideIframe) {
        openExternalUrl(result.initPoint);
        setShowManualOpVerify(true);
      } else {
        window.location.assign(result.initPoint);
      }
    } finally {
      setMpCreating(false);
    }
  };

  const handleVerifyMpOperationId = async (e: React.FormEvent) => {
    e.preventDefault();
    setMpError('');
    const clean = mpOperationId.trim();

    if (mpBillingMode === 'subscription') {
      setMpVerifyingOp(true);
      try {
        const res = await verifyMercadoPagoSubscriptionClient({
          preapprovalId: clean || undefined,
          holderName: applicantName,
          dni: applicantDni
        });
        if (res.verified) {
          playChirp('success');
          setJustUnlockedMsg(
            `✔ ¡Débito Automático Mensual activado en Mercado Pago! Tu membresía quedó activa y se renovará mes a mes.`
          );
          onUnlocked();
        } else {
          playChirp('click');
          setMpError(res.error || 'Todavía no figura autorizada la suscripción en Mercado Pago.');
        }
      } finally {
        setMpVerifyingOp(false);
      }
      return;
    }

    const cleanDigits = clean.replace(/\D/g, '');
    if (!cleanDigits) {
      setMpError('Ingresá el número de operación que figura en tu comprobante de Mercado Pago.');
      return;
    }

    setMpVerifyingOp(true);
    try {
      const res = await verifyMercadoPagoPaymentClient({
        paymentId: cleanDigits,
        holderName: applicantName,
        dni: applicantDni
      });
      if (res.verified) {
        playChirp('success');
        setJustUnlockedMsg(
          `✔ Pago aprobado en Mercado Pago (#${res.paymentId}). ¡Membresía activada automáticamente!`
        );
        onUnlocked();
      } else {
        playChirp('click');
        setMpError(res.error || 'No pudimos confirmar la aprobación de ese pago todavía.');
      }
    } finally {
      setMpVerifyingOp(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeError('');
    if (!activationCode.trim()) {
      setCodeError('Ingresá el Código de Alta que recibiste por WhatsApp.');
      return;
    }

    setVerifying(true);
    try {
      const ok = await verifyActivationCode(activationCode, systemConfig);
      if (ok) {
        unlockMembershipLocally({
          holderName: applicantName.trim(),
          phone: applicantDni.trim(),
          method: 'code'
        });
        playChirp('success');
        setJustUnlockedMsg('✔ ¡Membresía activada! Ya podés cargar tu foto, datos vitales y descargar tu QR.');
        onUnlocked();
      } else {
        playChirp('click');
        setCodeError('Código incorrecto. Verificá las letras/números o pedilo enviando el comprobante por WhatsApp.');
      }
    } finally {
      setVerifying(false);
    }
  };

  // CASE A: Open Trial Mode (isMembershipRequired === false) -> Non-invasive informational strip only
  if (!systemConfig.isMembershipRequired) {
    return (
      <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-emerald-50 dark:from-emerald-950/70 via-sky-50/70 dark:via-[#0a2342] to-slate-50 dark:to-[#071536] border border-emerald-300 dark:border-emerald-400/60 shadow-lg space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-400/50">
              <Sparkles className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-xs sm:text-sm font-black text-emerald-700 dark:text-emerald-300 uppercase tracking-wide">
                Modo Prueba Abierta · Carga Gratuita Habilitada
              </h3>
              <p className="text-[11px] text-slate-700 dark:text-[#cfe4ff]">
                Cargá tu ficha médica ahora y probá tu QR en la pantalla bloqueada sin costo inicial.
              </p>
            </div>
          </div>

            <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-black/50 border border-amber-300 dark:border-amber-400/50 text-[11px] font-bold text-amber-700 dark:text-amber-300 font-mono">
            Plan mensual: {feeFormatted}
          </span>
        </div>

        <p className="text-[11px] text-amber-800 dark:text-amber-200 font-medium leading-snug">
          🎁 Además, al completar y activar tu ficha te llevás tu <strong>llavero con el QR de tu ficha clínica de regalo</strong>.
        </p>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-emerald-300 dark:border-emerald-500/20 text-[11px] text-slate-600 dark:text-[#9db6dd]">
          <div className="flex items-center gap-1.5">
            <span>Alias de adhesión voluntaria:</span>
            <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-black/60 text-sky-700 dark:text-cyan-300 font-mono font-bold select-all">
              {alias}
            </code>
            <button
              type="button"
              onClick={handleCopyAlias}
              className="p-1 rounded bg-slate-100 dark:bg-white/10 hover:bg-slate-200/70 dark:hover:bg-white/20 text-slate-900 dark:text-white transition"
              title="Copiar alias"
            >
              {copiedAlias ? <Check className="w-3 h-3 text-emerald-700 dark:text-emerald-400" /> : <Copy className="w-3 h-3" />}
            </button>
          </div>

          {onPreviewDemoSos && (
            <button
              type="button"
              onClick={() => {
                playChirp('click');
                onPreviewDemoSos();
              }}
              className="text-sky-700 dark:text-cyan-300 hover:text-slate-950 dark:hover:text-white font-bold flex items-center gap-1 underline underline-offset-2"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Ver ejemplo de cómo salva vidas</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  // CASE B: Membership required AND already unlocked on this device
  if (isUnlocked) {
    const unlockedLabel =
      justUnlockedMsg ||
      (mpFeedback?.state === 'approved' ? mpFeedback.message : '') ||
      'Membresía Vortex ID verificada · Carga de Ficha y QR habilitada';

    return (
      <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-300 dark:border-emerald-500/60 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-bold">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{unlockedLabel}</span>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 border border-emerald-400/50 text-[10px] font-black text-emerald-800 dark:text-emerald-200 uppercase">
          Activa
        </span>
      </div>
    );
  }

  // CASE C: Membership required AND NOT unlocked yet -> Automatic Mercado Pago + Manual Alias/WhatsApp Gate
  return (
    <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-b from-white dark:from-[#0d2254] via-sky-50/70 dark:via-[#081638] to-slate-50 dark:to-[#050b1f] border-2 border-amber-400 dark:border-amber-400 shadow-2xl shadow-amber-950/40 space-y-4 text-slate-900 dark:text-white animate-fade-in">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-amber-300 dark:border-amber-400/30 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-500 to-yellow-400 text-black flex items-center justify-center shadow-lg shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-400/50">
                Alta Oficial Punta Alta
              </span>
              <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                <Lock className="w-3 h-3" />{' '}
                {mpStatus.configured ? 'Activación Automática 24hs' : 'Activación Personalizada'}
              </span>
            </div>
            <h3 className="text-base sm:text-lg font-black font-heading tracking-wide text-slate-900 dark:text-white mt-0.5">
              Activá tu Ficha SOS y QR Personal
            </h3>
          </div>
        </div>

        <div className="text-right shrink-0 bg-slate-100 dark:bg-black/50 px-3 py-1.5 rounded-2xl border border-amber-300 dark:border-amber-400/60">
          <span className="text-[10px] text-amber-800 dark:text-amber-200 uppercase font-bold block">Membresía</span>
          <span className="text-lg font-black text-amber-700 dark:text-amber-300 font-mono">{feeFormatted}</span>
          <span className="text-[10px] text-slate-700 dark:text-gray-300 block">/ mes</span>
        </div>
      </div>

      {/* Return-from-MercadoPago Verification Banner */}
      {mpFeedback && mpFeedback.state !== 'idle' && (
        <div
          className={`p-3 rounded-2xl border text-xs flex items-start gap-2.5 ${
            mpFeedback.state === 'verifying'
              ? 'bg-sky-50 dark:bg-sky-950/70 border-sky-400 text-sky-800 dark:text-sky-200'
              : mpFeedback.state === 'pending'
                ? 'bg-amber-50 dark:bg-amber-950/70 border-amber-400 text-amber-900 dark:text-amber-200'
                : 'bg-red-50 dark:bg-red-950/70 border-red-400 text-red-800 dark:text-red-200'
          }`}
        >
          {mpFeedback.state === 'verifying' ? (
            <Loader2 className="w-4 h-4 animate-spin shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="font-semibold leading-snug">{mpFeedback.message}</span>
        </div>
      )}

      {/* Non-invasive Free Emergency Promise */}
      <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-500/40 text-[11px] text-emerald-800 dark:text-emerald-100 flex items-start gap-2 leading-snug">
        <HeartPulse className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
        <span>
          <strong>Compromiso Comunitario:</strong> Las llamadas de emergencia al <strong>107 / 911</strong>, las farmacias de turno 24hs y el escaneo ante accidentes son <strong>siempre gratuitos</strong>. La membresía mantiene tu ficha cifrada, QR HD para pantalla bloqueada y soporte local.
        </span>
      </div>

      {/* Complimentary QR Clinical Record Keychain Gift */}
      <KeychainGiftBanner variant="compact" />

      {/* Preview Demo before paying */}
      {onPreviewDemoSos && !compact && (
        <div className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-white dark:bg-[#071330] border border-sky-300 dark:border-cyan-400/50">
          <div className="text-xs text-sky-800 dark:text-cyan-100 leading-snug">
            <strong className="text-sky-700 dark:text-cyan-300 block">¿Querés ver primero cómo salva tu vida?</strong>
            Probá una ficha real de auxilio antes de abonar.
          </div>
          <button
            type="button"
            onClick={() => {
              playChirp('click');
              onPreviewDemoSos();
            }}
            className="px-3 py-2 rounded-xl bg-sky-100 dark:bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400 text-sky-800 dark:text-cyan-200 font-bold text-xs flex items-center gap-1.5 shrink-0 active:scale-95 transition"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Ver Demo SOS</span>
          </button>
        </div>
      )}

      {/* Applicant basic details (shared for Automatic MP & WhatsApp receipt) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input
          type="text"
          placeholder="Tu nombre y apellido (para tu alta)"
          value={applicantName}
          onChange={(e) => setApplicantName(e.target.value)}
          className="w-full py-2 px-3 rounded-xl bg-white dark:bg-[#0a1838] border border-slate-300 dark:border-[#1e3f8f] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
        />
        <input
          type="text"
          placeholder="DNI o celular (opcional)"
          value={applicantDni}
          onChange={(e) => setApplicantDni(e.target.value)}
          className="w-full py-2 px-3 rounded-xl bg-white dark:bg-[#0a1838] border border-slate-300 dark:border-[#1e3f8f] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
        />
      </div>

      {/* OPTION 1: Automatic Mercado Pago (Monthly Recurring Debit OR One-Time Payment) */}
      {mpStatusChecked && mpStatus.configured && (
        <div className="p-3.5 rounded-2xl bg-gradient-to-br from-sky-50 via-white to-cyan-50 dark:from-[#071e3d] dark:via-[#061834] dark:to-[#041127] border-2 border-[#009EE3] space-y-3 shadow-lg">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-black uppercase tracking-wider text-[#007eb5] dark:text-[#38bdf8] flex items-center gap-1.5">
              <Zap className="w-4 h-4" />
              <span>Opción Rápida · Mercado Pago Automático</span>
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-400/50">
              Desbloqueo al instante
            </span>
          </div>

          {/* Billing Mode Selector: Débito Automático Mensual vs Pago Único */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                playChirp('click');
                setMpBillingMode('subscription');
                setMpError('');
              }}
              className={`p-2.5 rounded-xl border text-left transition ${
                mpBillingMode === 'subscription'
                  ? 'bg-[#009EE3]/15 dark:bg-[#009EE3]/25 border-[#009EE3] ring-1 ring-[#009EE3]/60'
                  : 'bg-white/80 dark:bg-[#050b1f]/60 border-slate-300 dark:border-white/15 hover:border-[#009EE3]/60'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-black text-slate-900 dark:text-white">
                <RefreshCw className="w-3.5 h-3.5 text-[#009EE3]" />
                <span>Débito Automático Mensual</span>
              </div>
              <span className="text-[11px] text-slate-600 dark:text-slate-300 block mt-0.5 leading-snug">
                Tarjeta de crédito, débito adherida o saldo en Mercado Pago
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                playChirp('click');
                setMpBillingMode('one_time');
                setMpError('');
              }}
              className={`p-2.5 rounded-xl border text-left transition ${
                mpBillingMode === 'one_time'
                  ? 'bg-[#009EE3]/15 dark:bg-[#009EE3]/25 border-[#009EE3] ring-1 ring-[#009EE3]/60'
                  : 'bg-white/80 dark:bg-[#050b1f]/60 border-slate-300 dark:border-white/15 hover:border-[#009EE3]/60'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-black text-slate-900 dark:text-white">
                <CreditCard className="w-3.5 h-3.5 text-[#009EE3]" />
                <span>Pago Único (Solo este mes)</span>
              </div>
              <span className="text-[11px] text-slate-600 dark:text-slate-300 block mt-0.5 leading-snug">
                Abonás una sola vez sin renovación automática
              </span>
            </button>
          </div>

          {mpBillingMode === 'subscription' ? (
            <div className="space-y-2">
              <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-snug">
                Adherite una única vez con tu <strong>tarjeta de crédito, débito adherida o saldo de Mercado Pago</strong>. Se debita {feeFormatted} por mes automáticamente y podés pausar o cancelar cuando quieras.
              </p>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#009EE3] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={mpPayerEmail}
                  onChange={(e) => {
                    setMpPayerEmail(e.target.value);
                    if (mpError) setMpError('');
                  }}
                  placeholder="Email de tu cuenta Mercado Pago (para débito automático)"
                  className="w-full py-2.5 pl-9 pr-3 rounded-xl bg-white dark:bg-[#050b1f] border border-sky-300 dark:border-cyan-500/50 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#009EE3]"
                />
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-snug">
              Aboná este mes con tu cuenta de Mercado Pago, débito o crédito. Apenas se aprueba el pago, el sistema verifica la operación y <strong>habilita tu ficha automáticamente sin esperar código</strong>.
            </p>
          )}

          <button
            type="button"
            disabled={mpCreating}
            onClick={handleStartMercadoPagoCheckout}
            className="w-full py-3 px-4 rounded-xl bg-[#009EE3] hover:bg-[#0089c7] text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-sky-950/30 active:scale-95 transition disabled:opacity-60"
          >
            {mpCreating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Conectando con Mercado Pago…</span>
              </>
            ) : mpBillingMode === 'subscription' ? (
              <>
                <RefreshCw className="w-4 h-4" />
                <span>Adherirme al Débito Automático ({feeFormatted}/mes)</span>
              </>
            ) : (
              <>
                <CreditCard className="w-4 h-4" />
                <span>Pagar {feeFormatted} con Mercado Pago (1 mes)</span>
              </>
            )}
          </button>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => setShowManualOpVerify((v) => !v)}
              className="text-[11px] text-[#007eb5] dark:text-cyan-300 hover:underline font-semibold"
            >
              {showManualOpVerify
                ? 'Ocultar validación manual'
                : mpBillingMode === 'subscription'
                  ? '¿Ya autorizaste el débito en otra pestaña? Confirmar ahora'
                  : '¿Ya pagaste en otra pestaña? Validar por N° de operación'}
            </button>
          </div>

          {showManualOpVerify && (
            <form onSubmit={handleVerifyMpOperationId} className="pt-2 border-t border-sky-200 dark:border-sky-800/60 flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                inputMode={mpBillingMode === 'subscription' ? 'text' : 'numeric'}
                value={mpOperationId}
                onChange={(e) => {
                  setMpOperationId(
                    mpBillingMode === 'subscription'
                      ? e.target.value
                      : e.target.value.replace(/\D/g, '')
                  );
                  if (mpError) setMpError('');
                }}
                placeholder={
                  mpBillingMode === 'subscription'
                    ? 'ID de suscripción (o dejalo vacío si acabás de autorizar acá)'
                    : 'N° de operación de Mercado Pago (solo números)'
                }
                className="flex-1 py-2 px-3 rounded-xl bg-white dark:bg-[#050b1f] border border-sky-300 dark:border-cyan-500/50 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-[#009EE3]"
              />
              <button
                type="submit"
                disabled={mpVerifyingOp}
                className="py-2 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-60"
              >
                {mpVerifyingOp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                <span>
                  {mpVerifyingOp
                    ? 'Validando…'
                    : mpBillingMode === 'subscription'
                      ? 'Confirmar Débito'
                      : 'Validar Pago'}
                </span>
              </button>
            </form>
          )}

          {mpError && (
            <p className="text-xs text-red-700 dark:text-red-300 font-semibold bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-500/40 rounded-xl p-2">
              {mpError}
            </p>
          )}
        </div>
      )}

      {/* OPTION 2: Transfer by Alias + WhatsApp Receipt + Activation Code */}
      <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#050b1f] border border-blue-400 dark:border-[#1e5bff]/70 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-black uppercase tracking-wider text-sky-700 dark:text-[#37c8ff] flex items-center gap-1.5">
            <CreditCard className="w-4 h-4" />
            <span>
              {mpStatus.configured
                ? `Opción Alternativa · Transferencia al Alias (${feeFormatted})`
                : `Paso 1 · Transferí ${feeFormatted}`}
            </span>
          </span>
          <a
            href="https://www.mercadopago.com.ar/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] text-sky-700 dark:text-cyan-300 hover:text-slate-950 dark:hover:text-white font-bold flex items-center gap-1 underline"
          >
            <span>Abrir Mercado Pago</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="p-2.5 rounded-xl bg-white dark:bg-[#0a1838] border border-sky-300 dark:border-cyan-500/40 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[10px] text-slate-600 dark:text-gray-400 block uppercase font-bold">Alias (Mercado Pago / Banco)</span>
              <span className="text-sm font-mono font-black text-slate-900 dark:text-white select-all truncate block">{alias}</span>
            </div>
            <button
              type="button"
              onClick={handleCopyAlias}
              className="px-2.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-black font-black text-[11px] flex items-center gap-1 shrink-0 active:scale-95 transition"
            >
              {copiedAlias ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedAlias ? 'Copiado' : 'Copiar'}</span>
            </button>
          </div>

          <div className="p-2.5 rounded-xl bg-white dark:bg-[#0a1838] border border-slate-300 dark:border-[#1e3f8f] flex flex-col justify-center">
            <span className="text-[10px] text-slate-600 dark:text-gray-400 block uppercase font-bold">Titular de la cuenta</span>
            <span className="text-xs font-bold text-amber-800 dark:text-amber-200 truncate">{holder}</span>
            {cbu && (
              <button
                type="button"
                onClick={handleCopyCbu}
                className="mt-1 text-[10px] text-sky-700 dark:text-cyan-300 hover:text-slate-950 dark:hover:text-white font-mono flex items-center gap-1 text-left"
              >
                <span>CBU/CVU: {cbu.slice(0, 12)}…</span>
                {copiedCbu ? <Check className="w-3 h-3 text-emerald-700 dark:text-emerald-400" /> : <Copy className="w-3 h-3" />}
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleSendWhatsAppReceipt}
          className="w-full py-2.5 px-4 rounded-xl bg-[#25D366] hover:bg-[#20ba59] text-gray-950 font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md active:scale-95 transition"
        >
          <Send className="w-4 h-4 text-gray-950" />
          <span>Enviar Comprobante por WhatsApp y Pedir Código</span>
        </button>
      </div>

      {/* STEP 3: Enter Activation Code received from Admin */}
      <form
        onSubmit={handleVerifyCode}
        className="p-3.5 rounded-2xl bg-white dark:bg-[#071536] border-2 border-amber-300 dark:border-amber-400/70 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-black uppercase tracking-wider text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
            <KeyRound className="w-4 h-4" />
            <span>¿Tenés un Código de Alta? Ingresalo acá</span>
          </label>
          <span className="text-[10px] text-slate-700 dark:text-gray-300">Activación manual por WhatsApp</span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={activationCode}
            onChange={(e) => {
              setActivationCode(e.target.value.toUpperCase());
              if (codeError) setCodeError('');
            }}
            placeholder="Ingresá tu código recibido"
            className="flex-1 py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-[#050b1f] border border-amber-300 dark:border-amber-400/70 text-sm font-mono font-black tracking-widest text-slate-900 dark:text-white uppercase text-center focus:outline-none focus:border-amber-500 dark:focus:border-amber-300"
          />
          <button
            type="submit"
            disabled={verifying}
            className="py-2.5 px-5 rounded-xl bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-400 hover:opacity-95 text-black font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-lg active:scale-95 transition disabled:opacity-50"
          >
            <Unlock className="w-4 h-4" />
            <span>{verifying ? 'Verificando…' : 'Activar y Cargar Datos'}</span>
          </button>
        </div>

        {codeError && (
          <p className="text-xs text-red-700 dark:text-red-400 font-bold bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-500/40 rounded-xl p-2 text-center">
            {codeError}
          </p>
        )}
      </form>
    </div>
  );
};
