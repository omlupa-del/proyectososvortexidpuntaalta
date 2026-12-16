import React, { useEffect, useState } from 'react';
import {
  X,
  Landmark,
  Zap,
  Copy,
  Check,
  Send,
  CreditCard,
  RefreshCw,
  Mail,
  Loader2,
  CheckCircle2,
  AlertCircle,
  BellRing,
  ShieldCheck
} from 'lucide-react';
import {
  SystemConfig,
  MercadoPagoStatusResponse,
  formatCurrency,
  buildMembershipRenewalWhatsAppUrl,
  fetchMercadoPagoStatus,
  createMercadoPagoCheckout,
  createMercadoPagoSubscriptionClient,
  verifyMercadoPagoPaymentClient,
  verifyMercadoPagoSubscriptionClient,
  getMembershipUnlockDetails
} from '../utils/systemConfig';
import { MedicalRecord } from '../utils/medicalData';
import { playChirp, openExternalUrl } from '../utils/callHandler';
import { MercadoPagoReturnFeedback } from './MembershipGateCard';

interface MonthlyRenewalModalProps {
  isOpen: boolean;
  onClose: () => void;
  systemConfig: SystemConfig;
  medicalRecord: MedicalRecord | null;
  mpFeedback?: MercadoPagoReturnFeedback | null;
  onRenewed?: () => void;
}

const WALLET_BANK_OPTIONS = [
  'Cuenta DNI',
  'MODO / Banco',
  'Ualá / Naranja X',
  'Personal Pay / Brubank',
  'Transferencia Bancaria'
] as const;

export const MonthlyRenewalModal: React.FC<MonthlyRenewalModalProps> = ({
  isOpen,
  onClose,
  systemConfig,
  medicalRecord,
  mpFeedback,
  onRenewed
}) => {
  const [channel, setChannel] = useState<'bank_wallet' | 'mercadopago'>('bank_wallet');
  const [selectedWalletBank, setSelectedWalletBank] = useState<string>('Cuenta DNI');
  const [wantsMonthlyReminder, setWantsMonthlyReminder] = useState<boolean>(true);
  const [copiedField, setCopiedField] = useState<'alias' | 'cbu' | 'amount' | null>(null);

  const [mpStatus, setMpStatus] = useState<MercadoPagoStatusResponse>({
    configured: false,
    mode: 'unconfigured'
  });
  const [mpStatusChecked, setMpStatusChecked] = useState<boolean>(false);
  // Default to Pago Único so paying with Mercado Pago balance works immediately without forcing a card subscription
  const [mpBillingMode, setMpBillingMode] = useState<'one_time' | 'subscription'>('one_time');
  const [mpPayerEmail, setMpPayerEmail] = useState<string>('');
  const [mpCreating, setMpCreating] = useState<boolean>(false);
  const [mpError, setMpError] = useState<string>('');
  const [showManualOpVerify, setShowManualOpVerify] = useState<boolean>(false);
  const [mpOperationId, setMpOperationId] = useState<string>('');
  const [mpVerifyingOp, setMpVerifyingOp] = useState<boolean>(false);
  const [renewalSuccessMsg, setRenewalSuccessMsg] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setRenewalSuccessMsg('');
    setMpError('');
    fetchMercadoPagoStatus().then((status) => {
      if (!active) return;
      setMpStatus(status);
      setMpStatusChecked(true);
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const feeFormatted = formatCurrency(systemConfig.monthlyFee);
  const feeNumeric = String(Math.round(Number(systemConfig.monthlyFee) || 3000));
  const alias = systemConfig.paymentAlias || 'vortex.id.auxilio';
  const cbu = (systemConfig.paymentCbu || '').trim();
  const holder = systemConfig.paymentHolder || 'VORTEX ID · PUNTA ALTA';
  const isMpAvailable = mpStatusChecked && mpStatus.configured;
  const unlockInfo = getMembershipUnlockDetails();

  const lastActivityText = (() => {
    if (!unlockInfo?.unlockedAt) return null;
    try {
      return new Date(unlockInfo.unlockedAt).toLocaleDateString('es-AR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      });
    } catch {
      return null;
    }
  })();

  const handleCopyText = async (value: string, field: 'alias' | 'cbu' | 'amount') => {
    if (!value) return;
    playChirp('click');
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // ignore clipboard restriction
    }
    setCopiedField(field);
    setTimeout(() => {
      setCopiedField((curr) => (curr === field ? null : curr));
    }, 2200);
  };

  const handleSendWhatsAppRenewal = () => {
    playChirp('click');
    const url = buildMembershipRenewalWhatsAppUrl(systemConfig, {
      nombre: medicalRecord?.nombre,
      dni: medicalRecord?.dni,
      telefono: medicalRecord?.tel,
      keychainId: medicalRecord?.keychainId,
      walletOrBank: selectedWalletBank,
      monthlyReminder: wantsMonthlyReminder
    });
    openExternalUrl(url);
  };

  const handleStartMercadoPagoRenewal = async () => {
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
          holderName: medicalRecord?.nombre,
          dni: medicalRecord?.dni,
          phone: medicalRecord?.tel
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
        holderName: medicalRecord?.nombre,
        dni: medicalRecord?.dni,
        phone: medicalRecord?.tel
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

  const handleVerifyOperation = async (e: React.FormEvent) => {
    e.preventDefault();
    setMpError('');
    const clean = mpOperationId.trim();

    if (mpBillingMode === 'subscription') {
      setMpVerifyingOp(true);
      try {
        const res = await verifyMercadoPagoSubscriptionClient({
          preapprovalId: clean || undefined,
          holderName: medicalRecord?.nombre,
          dni: medicalRecord?.dni,
          phone: medicalRecord?.tel
        });
        if (res.verified) {
          playChirp('success');
          setRenewalSuccessMsg('¡Débito Automático Mensual activado! Tu suscripción quedó al día.');
          if (onRenewed) onRenewed();
        } else {
          setMpError(res.error || 'Todavía no figura autorizada la suscripción en Mercado Pago.');
        }
      } finally {
        setMpVerifyingOp(false);
      }
      return;
    }

    const cleanDigits = clean.replace(/\D/g, '');
    if (!cleanDigits) {
      setMpError('Ingresá el número de operación de Mercado Pago (solo dígitos).');
      return;
    }

    setMpVerifyingOp(true);
    try {
      const res = await verifyMercadoPagoPaymentClient({
        paymentId: cleanDigits,
        holderName: medicalRecord?.nombre,
        dni: medicalRecord?.dni,
        phone: medicalRecord?.tel
      });
      if (res.verified) {
        playChirp('success');
        setRenewalSuccessMsg(`✔ Pago aprobado (#${res.paymentId}). ¡Tu cuota mensual quedó registrada al día!`);
        if (onRenewed) onRenewed();
      } else {
        setMpError(res.error || 'Todavía no figura aprobado ese pago en Mercado Pago.');
      }
    } finally {
      setMpVerifyingOp(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="renewal-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/75 backdrop-blur-sm animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#07142e] border border-slate-200 dark:border-cyan-400/45 shadow-2xl p-4 sm:p-5 space-y-4 text-slate-900 dark:text-white">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-white/10">
          <div className="min-w-0">
            <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-sky-700 dark:text-cyan-300">
              {medicalRecord?.nombre ? `Titular: ${medicalRecord.nombre}` : 'Renovación de Membresía'}
              {medicalRecord?.keychainId ? ` · Llavero #${medicalRecord.keychainId}` : ''}
            </div>
            <h3 id="renewal-modal-title" className="text-xl font-black font-heading tracking-wide text-slate-900 dark:text-white mt-0.5">
              RENOVAR CUOTA MENSUAL
            </h3>
            {lastActivityText && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Última activación registrada: {lastActivityText}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="text-right">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Cuota mes</span>
              <span className="text-lg font-mono tabular-nums font-bold text-amber-700 dark:text-amber-300">
                {feeFormatted}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar renovación"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#0c1f47] dark:hover:bg-[#132c63] text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {(renewalSuccessMsg || (mpFeedback && mpFeedback.state !== 'idle')) && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
              renewalSuccessMsg || mpFeedback?.state === 'approved'
                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-400 text-emerald-800 dark:text-emerald-200'
                : mpFeedback?.state === 'pending'
                  ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-400 text-amber-900 dark:text-amber-200'
                  : 'bg-sky-50 dark:bg-sky-950/60 border-sky-400 text-sky-800 dark:text-sky-200'
            }`}
          >
            {renewalSuccessMsg || mpFeedback?.state === 'approved' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span className="font-semibold leading-snug">{renewalSuccessMsg || mpFeedback?.message}</span>
          </div>
        )}

        {/* Channel selector */}
        {isMpAvailable && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-[#040c1f] border border-slate-200 dark:border-white/10">
            <button
              type="button"
              onClick={() => {
                playChirp('click');
                setChannel('bank_wallet');
              }}
              className={`min-h-[48px] px-3 py-2 rounded-lg text-left transition-colors flex items-center gap-2.5 ${
                channel === 'bank_wallet'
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
                setChannel('mercadopago');
              }}
              className={`min-h-[48px] px-3 py-2 rounded-lg text-left transition-colors flex items-center gap-2.5 ${
                channel === 'mercadopago'
                  ? 'bg-white dark:bg-[#0f2450] text-slate-900 dark:text-white shadow-sm border border-[#009EE3]'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Zap className="w-4 h-4 text-[#009EE3] shrink-0" />
              <div className="min-w-0">
                <span className="text-xs font-bold block truncate">Mercado Pago</span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                  Saldo MP · Tarjeta · Débito auto
                </span>
              </div>
            </button>
          </div>
        )}

        {/* CHANNEL 1: BANK OR VIRTUAL WALLET */}
        {(!isMpAvailable || channel === 'bank_wallet') && (
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#050f26] border border-sky-200 dark:border-[#1e3f8f] space-y-3.5">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Landmark className="w-4 h-4 text-sky-700 dark:text-cyan-400 shrink-0" />
                <span>Pagá este mes desde tu Banco o Billetera Virtual</span>
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Sin débito automático: transferí mes a mes cuando quieras desde tu app bancaria o billetera.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {WALLET_BANK_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    playChirp('click');
                    setSelectedWalletBank(opt);
                  }}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                    selectedWalletBank === opt
                      ? 'bg-sky-600 dark:bg-cyan-400 text-white dark:text-slate-950 border-sky-600 dark:border-cyan-400'
                      : 'bg-white dark:bg-[#0b1b3d] text-slate-700 dark:text-slate-200 border-slate-300 dark:border-[#1e3f8f]'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <div className="p-3 rounded-xl bg-white dark:bg-[#0a1838] border border-slate-200 dark:border-[#1e3f8f] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold block">Alias</span>
                  <span className="text-sm font-mono font-bold text-slate-900 dark:text-white select-all break-all">
                    {alias}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyText(alias, 'alias')}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 dark:bg-cyan-400 dark:hover:bg-cyan-300 text-white dark:text-slate-950 font-bold text-xs flex items-center gap-1.5 shrink-0"
                >
                  {copiedField === 'alias' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedField === 'alias' ? 'Copiado' : 'Copiar Alias'}</span>
                </button>
              </div>

              {cbu && (
                <div className="p-3 rounded-xl bg-white dark:bg-[#0a1838] border border-slate-200 dark:border-[#1e3f8f] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold block">CBU / CVU</span>
                    <span className="text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-white select-all break-all">
                      {cbu}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyText(cbu, 'cbu')}
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#112654] text-slate-900 dark:text-cyan-200 font-bold text-xs flex items-center gap-1.5 shrink-0"
                  >
                    {copiedField === 'cbu' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedField === 'cbu' ? 'Copiado' : 'Copiar CBU'}</span>
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="p-3 rounded-xl bg-white dark:bg-[#0a1838] border border-slate-200 dark:border-[#1e3f8f]">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold block">Titular</span>
                  <span className="text-xs font-bold text-slate-900 dark:text-amber-200 block truncate">{holder}</span>
                </div>
                <div className="p-3 rounded-xl bg-white dark:bg-[#0a1838] border border-slate-200 dark:border-[#1e3f8f] flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold block">Monto</span>
                    <span className="text-sm font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      {feeFormatted}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyText(feeNumeric, 'amount')}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#112654] text-slate-800 dark:text-cyan-200 font-semibold text-xs flex items-center gap-1 shrink-0"
                  >
                    {copiedField === 'amount' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedField === 'amount' ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>
              </div>
            </div>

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
                  Seguir recibiendo recordatorio mensual por WhatsApp
                </span>
              </span>
            </label>

            <button
              type="button"
              onClick={handleSendWhatsAppRenewal}
              className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-[#25D366] hover:bg-[#20ba59] text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-md active:scale-[0.99] transition-all"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>Enviar Comprobante de Renovación por WhatsApp</span>
            </button>
          </div>
        )}

        {/* CHANNEL 2: MERCADO PAGO (ONE-TIME DEFAULT OR SUBSCRIPTION) */}
        {isMpAvailable && channel === 'mercadopago' && (
          <div className="p-4 rounded-2xl bg-sky-50/70 dark:bg-[#051835] border border-[#009EE3]/60 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  playChirp('click');
                  setMpBillingMode('one_time');
                  setMpError('');
                }}
                className={`min-h-[54px] p-3 rounded-xl border text-left transition-colors ${
                  mpBillingMode === 'one_time'
                    ? 'bg-white dark:bg-[#0a234a] border-[#009EE3] ring-1 ring-[#009EE3]/50'
                    : 'bg-white/70 dark:bg-[#040f24] border-slate-300 dark:border-white/15'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                  <CreditCard className="w-3.5 h-3.5 text-[#009EE3]" />
                  <span>Pago Único (Solo este mes)</span>
                </div>
                <span className="text-[11px] text-slate-600 dark:text-slate-300 block mt-0.5 leading-snug">
                  Saldo MP, débito o crédito sin adhesión
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  playChirp('click');
                  setMpBillingMode('subscription');
                  setMpError('');
                }}
                className={`min-h-[54px] p-3 rounded-xl border text-left transition-colors ${
                  mpBillingMode === 'subscription'
                    ? 'bg-white dark:bg-[#0a234a] border-[#009EE3] ring-1 ring-[#009EE3]/50'
                    : 'bg-white/70 dark:bg-[#040f24] border-slate-300 dark:border-white/15'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                  <RefreshCw className="w-3.5 h-3.5 text-[#009EE3]" />
                  <span>Débito Automático</span>
                </div>
                <span className="text-[11px] text-slate-600 dark:text-slate-300 block mt-0.5 leading-snug">
                  Tarjeta adherida mes a mes
                </span>
              </button>
            </div>

            {mpBillingMode === 'subscription' && (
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
            )}

            <button
              type="button"
              disabled={mpCreating}
              onClick={handleStartMercadoPagoRenewal}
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
                  <span>Pagar {feeFormatted} este mes con Mercado Pago</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowManualOpVerify((v) => !v)}
              className="min-h-[36px] text-xs text-[#007eb5] dark:text-cyan-300 hover:underline font-semibold"
            >
              {showManualOpVerify ? 'Ocultar validación manual' : '¿Ya pagaste en otra pestaña? Validar operación'}
            </button>

            {showManualOpVerify && (
              <form onSubmit={handleVerifyOperation} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  inputMode={mpBillingMode === 'subscription' ? 'text' : 'numeric'}
                  value={mpOperationId}
                  onChange={(e) =>
                    setMpOperationId(
                      mpBillingMode === 'subscription' ? e.target.value : e.target.value.replace(/\D/g, '')
                    )
                  }
                  placeholder={
                    mpBillingMode === 'subscription'
                      ? 'ID de suscripción'
                      : 'N° de operación de Mercado Pago'
                  }
                  className="flex-1 min-h-[44px] py-2 px-3 rounded-xl bg-white dark:bg-[#040f24] border border-sky-300 dark:border-cyan-500/50 text-xs font-mono text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={mpVerifyingOp}
                  className="min-h-[44px] py-2 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-60"
                >
                  {mpVerifyingOp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  <span>Validar</span>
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

        <p className="text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-1.5 leading-snug pt-1">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>El 107 / 911 y las farmacias son siempre gratuitos. Tu cuota sostiene tu ficha cifrada en la nube, tu QR HD y el soporte local.</span>
        </p>
      </div>
    </div>
  );
};
