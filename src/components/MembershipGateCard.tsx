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
  Zap,
  Loader2,
  AlertCircle,
  RefreshCw,
  Mail,
  Landmark,
  BellRing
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

const WALLET_BANK_OPTIONS = [
  'Cuenta DNI',
  'MODO / Banco',
  'Ualá / Naranja X',
  'Personal Pay / Brubank',
  'Transferencia Bancaria'
] as const;

export const MembershipGateCard: React.FC<MembershipGateCardProps> = ({
  systemConfig,
  isUnlocked,
  onUnlocked,
  onPreviewDemoSos,
  mpFeedback,
  compact = false
}) => {
  const [copiedField, setCopiedField] = useState<'alias' | 'cbu' | 'amount' | null>(null);
  const [applicantName, setApplicantName] = useState<string>('');
  const [applicantDni, setApplicantDni] = useState<string>('');
  const [activationCode, setActivationCode] = useState<string>('');
  const [verifying, setVerifying] = useState<boolean>(false);
  const [codeError, setCodeError] = useState<string>('');
  const [justUnlockedMsg, setJustUnlockedMsg] = useState<string>('');

  // Payment channel switcher (Mercado Pago vs Banco / Billetera Virtual)
  const [paymentChannel, setPaymentChannel] = useState<'mercadopago' | 'bank_wallet'>('bank_wallet');
  const [selectedWalletBank, setSelectedWalletBank] = useState<string>('Cuenta DNI');
  const [wantsMonthlyReminder, setWantsMonthlyReminder] = useState<boolean>(true);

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
      if (status.configured) {
        setPaymentChannel((prev) => prev);
      } else {
        setPaymentChannel('bank_wallet');
      }
    });
    return () => {
      active = false;
    };
  }, [systemConfig.isMembershipRequired, isUnlocked]);

  const feeFormatted = formatCurrency(systemConfig.monthlyFee);
  const feeNumeric = String(Math.round(Number(systemConfig.monthlyFee) || 3000));
  const alias = systemConfig.paymentAlias || 'vortex.id.auxilio';
  const cbu = (systemConfig.paymentCbu || '').trim();
  const holder = systemConfig.paymentHolder || 'VORTEX ID · PUNTA ALTA';

  const handleCopyText = async (value: string, field: 'alias' | 'cbu' | 'amount') => {
    if (!value) return;
    playChirp('click');
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // fallback ignore
    }
    setCopiedField(field);
    setTimeout(() => {
      setCopiedField((curr) => (curr === field ? null : curr));
    }, 2200);
  };

  const handleSendWhatsAppReceipt = () => {
    playChirp('click');
    const url = buildMembershipWhatsAppUrl(systemConfig, {
      nombre: applicantName,
      dni: applicantDni,
      walletOrBank: selectedWalletBank,
      monthlyReminder: wantsMonthlyReminder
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
            '¡Débito Automático Mensual activado en Mercado Pago! Tu membresía quedó activa y se renovará mes a mes.'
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
          `Pago aprobado en Mercado Pago (#${res.paymentId}). ¡Membresía activada automáticamente!`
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
        setJustUnlockedMsg('¡Membresía activada! Ya podés cargar tu foto, datos vitales y descargar tu QR.');
        onUnlocked();
      } else {
        playChirp('click');
        setCodeError('Código incorrecto. Verificá las letras/números o pedilo enviando el comprobante por WhatsApp.');
      }
    } finally {
      setVerifying(false);
    }
  };

  // CASE A: Open Trial Mode (isMembershipRequired === false)
  if (!systemConfig.isMembershipRequired) {
    return (
      <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50/80 dark:bg-[#081b2e] border border-emerald-300 dark:border-emerald-500/40 shadow-sm space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
              <Sparkles className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-emerald-800 dark:text-emerald-300">
                Modo Prueba Abierta · Carga Gratuita Habilitada
              </h3>
              <p className="text-xs text-slate-700 dark:text-slate-300">
                Cargá tu ficha médica ahora y probá tu QR en la pantalla bloqueada sin costo inicial.
              </p>
            </div>
          </div>

          <div className="text-xs font-mono tabular-nums font-bold text-amber-800 dark:text-amber-300">
            Plan mensual: {feeFormatted}
          </div>
        </div>

        <p className="text-xs text-amber-900 dark:text-amber-200 leading-snug">
          Al completar y activar tu ficha te llevás tu <strong>llavero con el QR de tu ficha clínica de regalo</strong>.
        </p>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-200 dark:border-emerald-500/20 text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-center gap-2">
            <span>Alias voluntario:</span>
            <code className="font-mono font-bold text-sky-700 dark:text-cyan-300 select-all">
              {alias}
            </code>
            <button
              type="button"
              onClick={() => handleCopyText(alias, 'alias')}
              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-white dark:bg-white/10 hover:bg-slate-100 dark:hover:bg-white/20 border border-slate-200 dark:border-white/15 text-slate-900 dark:text-white text-xs font-medium flex items-center gap-1 transition-colors"
              title="Copiar alias"
            >
              {copiedField === 'alias' ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedField === 'alias' ? 'Copiado' : 'Copiar'}</span>
            </button>
          </div>

          {onPreviewDemoSos && (
            <button
              type="button"
              onClick={() => {
                playChirp('click');
                onPreviewDemoSos();
              }}
              className="min-h-[36px] text-sky-700 dark:text-cyan-300 hover:text-slate-950 dark:hover:text-white font-semibold flex items-center gap-1.5 underline underline-offset-2"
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
      <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-500/50 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 text-emerald-800 dark:text-emerald-200 font-semibold">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{unlockedLabel}</span>
        </div>
        <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
          Activa
        </span>
      </div>
    );
  }

  const isMpAvailable = mpStatusChecked && mpStatus.configured;

  // CASE C: Membership required AND NOT unlocked yet
  return (
    <div className="p-4 sm:p-5 rounded-3xl bg-white dark:bg-[#07142e] border border-amber-300 dark:border-amber-400/70 shadow-xl space-y-5 text-slate-900 dark:text-white">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-white/10">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 flex-wrap">
              <span className="font-semibold text-amber-800 dark:text-amber-300">Alta Oficial Punta Alta</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-medium">
                <Lock className="w-3 h-3" />
                {isMpAvailable ? 'Activación Automática o Transferencia' : 'Activación por Transferencia'}
              </span>
            </div>
            <h3 className="text-lg sm:text-xl font-bold font-heading tracking-wide text-slate-900 dark:text-white mt-0.5">
              Activá tu Ficha SOS y QR Personal
            </h3>
          </div>
        </div>

        <div className="text-right shrink-0">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium block">Cuota mensual</span>
          <span className="text-xl font-bold text-amber-700 dark:text-amber-300 font-mono tabular-nums">
            {feeFormatted}
          </span>
        </div>
      </div>

      {/* Return-from-MercadoPago Verification Banner */}
      {mpFeedback && mpFeedback.state !== 'idle' && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
            mpFeedback.state === 'verifying'
              ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-300 dark:border-sky-500/50 text-sky-800 dark:text-sky-200'
              : mpFeedback.state === 'pending'
                ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-500/50 text-amber-900 dark:text-amber-200'
                : 'bg-red-50 dark:bg-red-950/60 border-red-300 dark:border-red-500/50 text-red-800 dark:text-red-200'
          }`}
        >
          {mpFeedback.state === 'verifying' ? (
            <Loader2 className="w-4 h-4 animate-spin shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="font-medium leading-snug">{mpFeedback.message}</span>
        </div>
      )}

      {/* Community Commitment & Transparent Membership Purpose */}
      <div className="space-y-3.5">
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-50/90 via-white to-sky-50/90 dark:from-[#06221c] dark:via-[#071936] dark:to-[#081533] border border-emerald-400/75 dark:border-emerald-400/50 p-4 sm:p-5 shadow-md space-y-3.5">
          {/* Subtle aerospace corner reticles */}
          <span aria-hidden="true" className="pointer-events-none absolute top-2 left-2 w-3 h-3 border-t-2 border-l-2 border-emerald-600/70 dark:border-emerald-400/70" />
          <span aria-hidden="true" className="pointer-events-none absolute top-2 right-2 w-3 h-3 border-t-2 border-r-2 border-sky-600/70 dark:border-cyan-400/70" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-2 w-3 h-3 border-b-2 border-l-2 border-emerald-600/70 dark:border-emerald-400/70" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 w-3 h-3 border-b-2 border-r-2 border-sky-600/70 dark:border-cyan-400/70" />

          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 border border-emerald-400/60 flex items-center justify-center shrink-0">
              <HeartPulse className="w-5 h-5 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] font-mono font-bold uppercase tracking-[0.12em] text-emerald-800 dark:text-emerald-300 block">
                Compromiso Comunitario · Transparencia
              </span>
              <h4 className="text-base sm:text-lg font-black font-heading tracking-wide text-slate-900 dark:text-white leading-snug">
                El auxilio urgente es siempre gratuito · Tu cuota sostiene tu escudo personal
              </h4>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5 border-t border-emerald-200/80 dark:border-emerald-400/20">
            <div className="space-y-1.5">
              <div className="text-xs sm:text-sm font-extrabold text-emerald-800 dark:text-emerald-300 uppercase tracking-wide flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Siempre gratuito para todos</span>
              </div>
              <ul className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 space-y-1 leading-snug font-medium">
                <li>• Llamadas directas al <strong className="font-bold">107 y 911</strong></li>
                <li>• <strong className="font-bold">Farmacias de turno 24 hs</strong> y alertas</li>
                <li>• Escaneo de tu QR ante cualquier emergencia</li>
              </ul>
            </div>

            <div className="space-y-1.5 pt-2 sm:pt-0 border-t sm:border-t-0 sm:border-l border-emerald-200/80 dark:border-white/15 sm:pl-3.5">
              <div className="text-xs sm:text-sm font-extrabold text-sky-800 dark:text-cyan-300 uppercase tracking-wide flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Qué sostiene tu membresía ({feeFormatted})</span>
              </div>
              <ul className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 space-y-1 leading-snug font-medium">
                <li>• Tu <strong className="font-bold">ficha médica cifrada</strong> disponible 24/7</li>
                <li>• <strong className="font-bold">QR HD</strong> para pantalla bloqueada y llavero</li>
                <li>• Nube segura, mejoras y soporte local</li>
              </ul>
            </div>
          </div>
        </div>

        <KeychainGiftBanner variant="compact" />
      </div>

      {onPreviewDemoSos && !compact && (
        <div className="flex flex-wrap items-center justify-between gap-3 py-2.5 border-y border-slate-200 dark:border-white/10">
          <div className="text-xs text-slate-700 dark:text-slate-200 leading-snug">
            <strong className="text-sky-800 dark:text-cyan-300 block">¿Querés ver primero cómo funciona?</strong>
            Probá una ficha real de auxilio antes de abonar.
          </div>
          <button
            type="button"
            onClick={() => {
              playChirp('click');
              onPreviewDemoSos();
            }}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-sky-50 dark:bg-cyan-500/15 hover:bg-sky-100 dark:hover:bg-cyan-500/25 border border-sky-300 dark:border-cyan-400/50 text-sky-800 dark:text-cyan-200 font-semibold text-xs flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
          >
            <Eye className="w-4 h-4" />
            <span>Ver Demo SOS</span>
          </button>
        </div>
      )}

      {/* Applicant Details */}
      <div className="space-y-2">
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
          1. Tus datos para identificar el alta
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            type="text"
            placeholder="Nombre y apellido del titular"
            value={applicantName}
            onChange={(e) => setApplicantName(e.target.value)}
            className="w-full min-h-[44px] py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-[#0b1b3d] border border-slate-300 dark:border-[#1e3f8f] text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-sky-600 dark:focus:border-cyan-400"
          />
          <input
            type="text"
            placeholder="DNI o celular (opcional)"
            value={applicantDni}
            onChange={(e) => setApplicantDni(e.target.value)}
            className="w-full min-h-[44px] py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-[#0b1b3d] border border-slate-300 dark:border-[#1e3f8f] text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-sky-600 dark:focus:border-cyan-400"
          />
        </div>
      </div>

      {/* Payment Channel Selector */}
      <div className="space-y-3">
        <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
          2. Elegí cómo querés abonar
        </span>

        {isMpAvailable && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-[#040c1f] border border-slate-200 dark:border-white/10">
            <button
              type="button"
              onClick={() => {
                playChirp('click');
                setPaymentChannel('bank_wallet');
              }}
              className={`min-h-[48px] px-3 py-2 rounded-lg text-left transition-colors flex items-center gap-2.5 ${
                paymentChannel === 'bank_wallet'
                  ? 'bg-white dark:bg-[#0f2450] text-slate-900 dark:text-white shadow-sm border border-sky-300 dark:border-cyan-400/50'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Landmark className="w-4 h-4 text-sky-600 dark:text-cyan-400 shrink-0" />
              <div className="min-w-0">
                <span className="text-xs font-bold block truncate">Banco o Billetera Virtual</span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                  Cuenta DNI · MODO · Ualá · Bancos
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                playChirp('click');
                setPaymentChannel('mercadopago');
              }}
              className={`min-h-[48px] px-3 py-2 rounded-lg text-left transition-colors flex items-center gap-2.5 ${
                paymentChannel === 'mercadopago'
                  ? 'bg-white dark:bg-[#0f2450] text-slate-900 dark:text-white shadow-sm border border-[#009EE3]'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Zap className="w-4 h-4 text-[#009EE3] shrink-0" />
              <div className="min-w-0">
                <span className="text-xs font-bold block truncate">Mercado Pago Automático</span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                  Tarjeta · Saldo MP · Débito auto
                </span>
              </div>
            </button>
          </div>
        )}

        {/* CHANNEL A: BANCO O BILLETERA VIRTUAL */}
        {(!isMpAvailable || paymentChannel === 'bank_wallet') && (
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#050f26] border border-sky-200 dark:border-[#1e3f8f] space-y-4">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Landmark className="w-4 h-4 text-sky-700 dark:text-cyan-400 shrink-0" />
                  <span>Transferí desde cualquier Banco o Billetera Virtual</span>
                </h4>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Cuenta DNI · MODO · BNA+ · Ualá · Personal Pay · Naranja X · Brubank · Home Banking
              </p>
            </div>

            {/* Wallet / Bank Selector */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block">
                ¿Desde qué aplicación transferís?
              </span>
              <div className="flex flex-wrap gap-1.5">
                {WALLET_BANK_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      playChirp('click');
                      setSelectedWalletBank(opt);
                    }}
                    className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                      selectedWalletBank === opt
                        ? 'bg-sky-600 dark:bg-cyan-400 text-white dark:text-slate-950 border-sky-600 dark:border-cyan-400'
                        : 'bg-white dark:bg-[#0b1b3d] text-slate-700 dark:text-slate-200 border-slate-300 dark:border-[#1e3f8f] hover:border-sky-500 dark:hover:border-cyan-400'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            {/* Transfer Coordinates (Alias, Full CBU/CVU, Titular, Exact Amount) */}
            <div className="space-y-2.5 pt-1">
              <div className="p-3 rounded-xl bg-white dark:bg-[#0a1838] border border-slate-200 dark:border-[#1e3f8f] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold block">
                    Alias para transferir
                  </span>
                  <span className="text-sm sm:text-base font-mono font-bold text-slate-900 dark:text-white select-all break-all">
                    {alias}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyText(alias, 'alias')}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 dark:bg-cyan-400 dark:hover:bg-cyan-300 text-white dark:text-slate-950 font-bold text-xs flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
                >
                  {copiedField === 'alias' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedField === 'alias' ? 'Copiado' : 'Copiar Alias'}</span>
                </button>
              </div>

              {cbu && (
                <div className="p-3 rounded-xl bg-white dark:bg-[#0a1838] border border-slate-200 dark:border-[#1e3f8f] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold block">
                      CBU / CVU completo
                    </span>
                    <span className="text-xs sm:text-sm font-mono tabular-nums font-bold text-slate-900 dark:text-white select-all break-all">
                      {cbu}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyText(cbu, 'cbu')}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#112654] hover:bg-slate-200 dark:hover:bg-[#17336f] border border-slate-300 dark:border-cyan-500/40 text-slate-900 dark:text-cyan-200 font-bold text-xs flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
                  >
                    {copiedField === 'cbu' ? <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedField === 'cbu' ? 'Copiado' : 'Copiar CBU/CVU'}</span>
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-white dark:bg-[#0a1838] border border-slate-200 dark:border-[#1e3f8f]">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold block">
                    Titular de la cuenta
                  </span>
                  <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-amber-200 block truncate">
                    {holder}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-white dark:bg-[#0a1838] border border-slate-200 dark:border-[#1e3f8f] flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold block">
                      Monto exacto
                    </span>
                    <span className="text-sm font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      {feeFormatted}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyText(feeNumeric, 'amount')}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#112654] hover:bg-slate-200 dark:hover:bg-[#17336f] text-slate-800 dark:text-cyan-200 font-semibold text-xs flex items-center gap-1 shrink-0 whitespace-nowrap transition-colors"
                  >
                    {copiedField === 'amount' ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedField === 'amount' ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Honest Monthly Reminder Option for Banks / Wallets */}
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-white dark:bg-[#0a1838] border border-slate-200 dark:border-[#1e3f8f] cursor-pointer">
              <input
                type="checkbox"
                checked={wantsMonthlyReminder}
                onChange={(e) => setWantsMonthlyReminder(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded accent-sky-600 dark:accent-cyan-400 shrink-0"
              />
              <span className="text-xs text-slate-700 dark:text-slate-200 leading-snug">
                <span className="font-bold flex items-center gap-1.5">
                  <BellRing className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300 shrink-0" />
                  Quiero recordatorio mensual por WhatsApp para renovar desde {selectedWalletBank}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                  Los bancos y billeteras externas no permiten débito automático directo sin tarjeta; cada mes te avisamos por WhatsApp con el alias para transferir en 1 toque.
                </span>
              </span>
            </label>

            <button
              type="button"
              onClick={handleSendWhatsAppReceipt}
              className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-[#25D366] hover:bg-[#20ba59] text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-md active:scale-[0.99] transition-all"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>Enviar Comprobante por WhatsApp y Pedir Código</span>
            </button>
          </div>
        )}

        {/* CHANNEL B: MERCADO PAGO AUTOMÁTICO */}
        {isMpAvailable && paymentChannel === 'mercadopago' && (
          <div className="p-4 rounded-2xl bg-sky-50/70 dark:bg-[#051835] border border-[#009EE3]/60 space-y-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-[#007eb5] dark:text-[#38bdf8] flex items-center gap-1.5">
                <Zap className="w-4 h-4 shrink-0" />
                <span>Desbloqueo automático al instante sin esperar código</span>
              </span>
            </div>

            {/* Billing Mode Selector */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  playChirp('click');
                  setMpBillingMode('subscription');
                  setMpError('');
                }}
                className={`min-h-[56px] p-3 rounded-xl border text-left transition-colors ${
                  mpBillingMode === 'subscription'
                    ? 'bg-white dark:bg-[#0a234a] border-[#009EE3] ring-1 ring-[#009EE3]/50'
                    : 'bg-white/70 dark:bg-[#040f24] border-slate-300 dark:border-white/15 hover:border-[#009EE3]/60'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                  <RefreshCw className="w-3.5 h-3.5 text-[#009EE3]" />
                  <span>Débito Automático Mensual</span>
                </div>
                <span className="text-[11px] text-slate-600 dark:text-slate-300 block mt-0.5 leading-snug">
                  Tarjeta de crédito o débito adherida en Mercado Pago
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  playChirp('click');
                  setMpBillingMode('one_time');
                  setMpError('');
                }}
                className={`min-h-[56px] p-3 rounded-xl border text-left transition-colors ${
                  mpBillingMode === 'one_time'
                    ? 'bg-white dark:bg-[#0a234a] border-[#009EE3] ring-1 ring-[#009EE3]/50'
                    : 'bg-white/70 dark:bg-[#040f24] border-slate-300 dark:border-white/15 hover:border-[#009EE3]/60'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                  <CreditCard className="w-3.5 h-3.5 text-[#009EE3]" />
                  <span>Pago Único (Solo este mes)</span>
                </div>
                <span className="text-[11px] text-slate-600 dark:text-slate-300 block mt-0.5 leading-snug">
                  Dinero en cuenta, débito o crédito sin renovación
                </span>
              </button>
            </div>

            {mpBillingMode === 'subscription' ? (
              <div className="space-y-2">
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-snug">
                  Adherite con tu cuenta de Mercado Pago ({feeFormatted}/mes). Podés pausar o cancelar cuando quieras.
                </p>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#009EE3] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={mpPayerEmail}
                    onChange={(e) => {
                      setMpPayerEmail(e.target.value);
                      if (mpError) setMpError('');
                    }}
                    placeholder="Email de tu cuenta Mercado Pago"
                    className="w-full min-h-[44px] py-2.5 pl-10 pr-3.5 rounded-xl bg-white dark:bg-[#040f24] border border-sky-300 dark:border-cyan-500/50 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#009EE3]"
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-snug">
                Aboná este mes con tu saldo de Mercado Pago, tarjeta de débito o crédito y habilitá tu ficha en el acto.
              </p>
            )}

            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
              Nota: si en Mercado Pago aparece un casillero opcional de <em>cupón de descuento</em>, dejalo vacío. Si preferís pagar desde Cuenta DNI, MODO, Ualá u otro banco, usá la pestaña <strong>Banco o Billetera Virtual</strong>.
            </p>

            <button
              type="button"
              disabled={mpCreating}
              onClick={handleStartMercadoPagoCheckout}
              className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-[#009EE3] hover:bg-[#0089c7] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md active:scale-[0.99] transition-all disabled:opacity-60"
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

            <div>
              <button
                type="button"
                onClick={() => setShowManualOpVerify((v) => !v)}
                className="min-h-[36px] text-xs text-[#007eb5] dark:text-cyan-300 hover:underline font-semibold"
              >
                {showManualOpVerify
                  ? 'Ocultar validación manual'
                  : mpBillingMode === 'subscription'
                    ? '¿Ya autorizaste el débito en otra pestaña? Confirmar ahora'
                    : '¿Ya pagaste en otra pestaña? Validar por N° de operación'}
              </button>
            </div>

            {showManualOpVerify && (
              <form
                onSubmit={handleVerifyMpOperationId}
                className="pt-2.5 border-t border-sky-200 dark:border-sky-800/60 flex flex-col sm:flex-row gap-2"
              >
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
                      ? 'ID de suscripción (o dejalo vacío si acabás de autorizar)'
                      : 'N° de operación de Mercado Pago (solo números)'
                  }
                  className="flex-1 min-h-[44px] py-2 px-3 rounded-xl bg-white dark:bg-[#040f24] border border-sky-300 dark:border-cyan-500/50 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-[#009EE3]"
                />
                <button
                  type="submit"
                  disabled={mpVerifyingOp}
                  className="min-h-[44px] py-2 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-60"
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
              <p className="text-xs text-red-700 dark:text-red-300 font-semibold bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-500/40 rounded-xl p-2.5">
                {mpError}
              </p>
            )}
          </div>
        )}
      </div>

      {/* STEP 3: Enter Activation Code received from Admin */}
      <form
        onSubmit={handleVerifyCode}
        className="p-4 rounded-2xl bg-amber-50/70 dark:bg-[#0b1938] border border-amber-300 dark:border-amber-400/50 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <label className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
            <KeyRound className="w-4 h-4 shrink-0" />
            <span>¿Ya tenés tu Código de Alta? Ingresalo acá</span>
          </label>
          <span className="text-[11px] text-slate-600 dark:text-slate-300">Activación manual por WhatsApp</span>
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
            className="flex-1 min-h-[44px] py-2.5 px-3.5 rounded-xl bg-white dark:bg-[#050b1f] border border-amber-300 dark:border-amber-400/60 text-sm font-mono font-bold tracking-widest text-slate-900 dark:text-white uppercase text-center focus:outline-none focus:border-amber-600 dark:focus:border-amber-300"
          />
          <button
            type="submit"
            disabled={verifying}
            className="min-h-[44px] py-2.5 px-5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors disabled:opacity-50"
          >
            <Unlock className="w-4 h-4" />
            <span>{verifying ? 'Verificando…' : 'Activar y Cargar Datos'}</span>
          </button>
        </div>

        {codeError && (
          <p className="text-xs text-red-700 dark:text-red-300 font-semibold bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-500/40 rounded-xl p-2 text-center">
            {codeError}
          </p>
        )}
      </form>
    </div>
  );
};
