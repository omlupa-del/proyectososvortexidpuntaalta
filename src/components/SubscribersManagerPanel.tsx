import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  UserPlus,
  Search,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  MessageCircle,
  Pencil,
  Trash2,
  Check,
  X,
  DatabaseBackup,
  ShieldCheck,
  Gift,
  QrCode,
  Printer,
  Share2,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Send
} from 'lucide-react';
import {
  SubscriberData,
  SubscriberPaymentStatus,
  SubscriberPlanType,
  SubscriberPaymentMethod,
  loadSubscribers,
  saveSubscriberRecord,
  deleteSubscriberRecord,
  importSubscribersFromLinkedKeychains,
  buildSubscriberWhatsAppUrl,
  buildSubscriberSelfRegistrationWhatsAppUrl,
  exportSubscribersCsv,
  isSubscriberOverdue,
  isSubscriberBonified,
  isDateExpiredOnly,
  getTodayIsoDate,
  addOneMonthIsoDate,
  addMonthsIsoDate
} from '../utils/subscribersService';
import { SystemConfig, formatCurrency } from '../utils/systemConfig';
import { playChirp } from '../utils/callHandler';
import { generateCorrelativeUrl } from '../utils/medicalData';
import { generateVortexQrDataUrl } from '../utils/vortexQrGenerator';
import { safeDownloadPng } from '../utils/safePngDownload';
import { KeychainBatchSheetModal } from './KeychainBatchSheetModal';

interface SubscribersManagerPanelProps {
  systemConfig: SystemConfig;
  adminPin: string;
  activationCodeInput: string;
  isAdmin: boolean;
  onSignInGoogle: () => void;
  onCountsChange?: (total: number, overdue: number) => void;
}

type SubscriberFilterTab = 'all' | 'al_dia' | 'bonificado' | 'adeuda' | 'prueba' | 'baja';

interface SubscriberFormState {
  id: string;
  fullName: string;
  dni: string;
  phone: string;
  altPhone: string;
  address: string;
  neighborhood: string;
  keychainId: string;
  paymentStatus: SubscriberPaymentStatus;
  planType: SubscriberPlanType;
  monthlyFee: number;
  lastPaymentAmount: number;
  lastPaymentDate: string;
  nextDueDate: string;
  paymentMethod: SubscriberPaymentMethod;
  payerAliasOrName: string;
  activationCodeDelivered: boolean;
  notes: string;
  createdAt: string;
}

function createEmptyForm(defaultFee: number): SubscriberFormState {
  const today = getTodayIsoDate();
  return {
    id: '',
    fullName: '',
    dni: '',
    phone: '',
    altPhone: '',
    address: '',
    neighborhood: '',
    keychainId: '',
    paymentStatus: 'al_dia',
    planType: 'individual',
    monthlyFee: defaultFee,
    lastPaymentAmount: defaultFee,
    lastPaymentDate: today,
    nextDueDate: addOneMonthIsoDate(today),
    paymentMethod: 'mercadopago',
    payerAliasOrName: '',
    activationCodeDelivered: false,
    notes: '',
    createdAt: ''
  };
}

function getPaymentStatusMeta(sub: SubscriberData): {
  glyph: string;
  label: string;
  textClass: string;
} {
  if (sub.paymentStatus === 'adeuda') {
    return { glyph: '✖', label: 'Adeuda', textClass: 'text-rose-700 dark:text-rose-400' };
  }
  if (isDateExpiredOnly(sub)) {
    return { glyph: '▲', label: 'Vencido', textClass: 'text-amber-700 dark:text-amber-400' };
  }
  if (sub.paymentStatus === 'al_dia' && isSubscriberBonified(sub)) {
    return { glyph: '★', label: 'Bonificado', textClass: 'text-violet-700 dark:text-violet-300' };
  }
  if (sub.paymentStatus === 'al_dia') {
    return { glyph: '●', label: 'Al Día', textClass: 'text-emerald-700 dark:text-emerald-400' };
  }
  if (sub.paymentStatus === 'prueba') {
    return { glyph: '◌', label: 'Prueba', textClass: 'text-sky-700 dark:text-cyan-400' };
  }
  return { glyph: '—', label: 'Baja', textClass: 'text-slate-600 dark:text-slate-400' };
}

function formatCorrelativeKeyId(num: number): string {
  const safe = Math.max(1, Math.min(999999, Math.floor(num)));
  return String(safe).padStart(4, '0');
}

function loadQrImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function renderSubscriberKeychainCardDataUrl(
  keyId: string,
  fullName: string,
  rawQrDataUrl: string
): Promise<string> {
  const W = 600;
  const H = 780;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return rawQrDataUrl;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.setLineDash([10, 8]);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(18, 18, W - 36, H - 36, 28);
  ctx.stroke();
  ctx.restore();

  // Top emergency brand header
  ctx.fillStyle = '#071430';
  ctx.beginPath();
  ctx.roundRect(30, 30, W - 60, 82, [20, 20, 8, 8]);
  ctx.fill();

  ctx.fillStyle = '#ff3b4e';
  ctx.beginPath();
  ctx.arc(68, 71, 11, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 32px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('VORTEX ID · SOS', W / 2 + 10, 82);

  // Embedded HD QR
  const qrImg = await loadQrImage(rawQrDataUrl);
  const qrSize = 440;
  const qrX = Math.round((W - qrSize) / 2);
  const qrY = 132;
  if (qrImg) {
    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
  }

  // Correlative ID
  ctx.fillStyle = '#071430';
  ctx.font = '900 58px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`#${keyId}`, W / 2, 640);

  // Subscriber full name caption
  const cleanName = (fullName || '').trim().slice(0, 34);
  if (cleanName) {
    ctx.fillStyle = '#0369a1';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(cleanName, W / 2, 686);
  }

  ctx.fillStyle = '#475569';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('ESCANEAR ANTE EMERGENCIA MÉDICA', W / 2, 728);

  return canvas.toDataURL('image/png');
}

interface QrPreviewState {
  subscriberName: string;
  keychainId: string;
  cardUrl: string;
  rawQrUrl: string;
  fileName: string;
  rawFileName: string;
  notice: string;
}

export const SubscribersManagerPanel: React.FC<SubscribersManagerPanelProps> = ({
  systemConfig,
  adminPin,
  activationCodeInput,
  isAdmin,
  onSignInGoogle,
  onCountsChange
}) => {
  const [subscribers, setSubscribers] = useState<SubscriberData[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [cloudSynced, setCloudSynced] = useState<boolean>(false);
  const [filterTab, setFilterTab] = useState<SubscriberFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [showExtraFields, setShowExtraFields] = useState<boolean>(false);
  const [lastSavedSub, setLastSavedSub] = useState<SubscriberData | null>(null);
  const [formState, setFormState] = useState<SubscriberFormState>(() =>
    createEmptyForm(systemConfig.monthlyFee)
  );
  const [saving, setSaving] = useState<boolean>(false);
  const [importing, setImporting] = useState<boolean>(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(
    null
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [bonifyTargetId, setBonifyTargetId] = useState<string | null>(null);
  const [isBatchSheetOpen, setIsBatchSheetOpen] = useState<boolean>(false);
  const [qrBusySubId, setQrBusySubId] = useState<string | null>(null);
  const [qrPreviewItem, setQrPreviewItem] = useState<QrPreviewState | null>(null);
  const formSectionRef = useRef<HTMLDivElement>(null);
  const onCountsChangeRef = useRef(onCountsChange);
  onCountsChangeRef.current = onCountsChange;

  const showBanner = (type: 'ok' | 'warn' | 'err', text: string, keepSavedAction = false) => {
    if (!keepSavedAction) {
      setLastSavedSub(null);
    }
    setFeedbackMsg({ type, text });
    setTimeout(() => {
      setFeedbackMsg((prev) => {
        if (prev?.text === text) {
          if (keepSavedAction) setLastSavedSub(null);
          return null;
        }
        return prev;
      });
    }, keepSavedAction ? 14000 : 5000);
  };

  const fetchRoster = useCallback(async () => {
    setLoading(true);
    try {
      const res = await loadSubscribers(adminPin);
      let currentList = res.subscribers;
      setSubscribers(currentList);
      setCloudSynced(res.cloudSynced);

      // Carga automática de titulares registrados en la app (llaveros y cuentas Google)
      const syncRes = await importSubscribersFromLinkedKeychains(
        currentList,
        systemConfig.monthlyFee,
        adminPin,
        systemConfig.isMembershipRequired
      );
      if (syncRes.importedCount > 0) {
        currentList = syncRes.subscribers;
        setSubscribers(currentList);
        showBanner(
          'ok',
          `Se cargaron automáticamente ${syncRes.importedCount} titular${syncRes.importedCount === 1 ? '' : 'es'} desde registros de la aplicación.`
        );
      }
    } finally {
      setLoading(false);
    }
  }, [adminPin, systemConfig.monthlyFee, systemConfig.isMembershipRequired]);

  useEffect(() => {
    fetchRoster();
  }, [fetchRoster, isAdmin]);

  const metrics = useMemo(() => {
    let alDiaCount = 0;
    let bonifiedCount = 0;
    let overdueCount = 0;
    let trialOrOffCount = 0;
    let collectedMonthly = 0;
    let pendingDebt = 0;

    for (const s of subscribers) {
      if (isSubscriberOverdue(s)) {
        overdueCount++;
        pendingDebt += Number(s.monthlyFee) || 0;
      } else if (s.paymentStatus === 'al_dia') {
        alDiaCount++;
        if (isSubscriberBonified(s)) {
          bonifiedCount++;
        }
        collectedMonthly += Number(s.monthlyFee) || 0;
      } else {
        trialOrOffCount++;
      }
    }

    return {
      total: subscribers.length,
      alDiaCount,
      bonifiedCount,
      overdueCount,
      trialOrOffCount,
      collectedMonthly,
      pendingDebt
    };
  }, [subscribers]);

  useEffect(() => {
    onCountsChangeRef.current?.(metrics.total, metrics.overdueCount);
  }, [metrics.total, metrics.overdueCount]);

  const filteredSubscribers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return subscribers.filter((sub) => {
      if (filterTab === 'al_dia' && (sub.paymentStatus !== 'al_dia' || isSubscriberOverdue(sub))) {
        return false;
      }
      if (
        filterTab === 'bonificado' &&
        (!isSubscriberBonified(sub) || sub.paymentStatus !== 'al_dia' || isSubscriberOverdue(sub))
      ) {
        return false;
      }
      if (filterTab === 'adeuda' && !isSubscriberOverdue(sub)) {
        return false;
      }
      if (filterTab === 'prueba' && sub.paymentStatus !== 'prueba') {
        return false;
      }
      if (filterTab === 'baja' && sub.paymentStatus !== 'baja') {
        return false;
      }
      if (q) {
        const hay = `${sub.fullName} ${sub.dni || ''} ${sub.phone} ${sub.address || ''} ${sub.neighborhood || ''} ${sub.keychainId || ''} ${sub.payerAliasOrName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [subscribers, filterTab, searchQuery]);

  const { assignedKeychainIds, nextFreeKeychainNumber } = useMemo(() => {
    const ids: string[] = [];
    const usedNums = new Set<number>();
    let maxNum = 0;

    for (const s of subscribers) {
      const clean = (s.keychainId || '').trim().toUpperCase().replace(/^#/, '');
      if (!clean) continue;
      ids.push(clean);
      if (/^\d{1,6}$/.test(clean)) {
        const parsed = parseInt(clean, 10);
        if (parsed > 0 && parsed < 900000) {
          usedNums.add(parsed);
          if (parsed > maxNum) maxNum = parsed;
        }
      }
    }

    let nextNum = maxNum + 1;
    while (usedNums.has(nextNum)) {
      nextNum++;
    }

    return {
      assignedKeychainIds: ids,
      nextFreeKeychainNumber: Math.max(1, nextNum)
    };
  }, [subscribers]);

  const handleOpenNew = () => {
    playChirp('click');
    setFormState(createEmptyForm(systemConfig.monthlyFee));
    setShowExtraFields(false);
    setIsFormOpen(true);
    setTimeout(() => {
      formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 40);
  };

  const handleOpenNewBonified = () => {
    playChirp('click');
    const today = getTodayIsoDate();
    setFormState({
      ...createEmptyForm(systemConfig.monthlyFee),
      paymentStatus: 'al_dia',
      paymentMethod: 'bonificado',
      monthlyFee: 0,
      lastPaymentAmount: 0,
      lastPaymentDate: today,
      nextDueDate: addMonthsIsoDate(today, 12),
      notes: 'Suscripción 100% bonificada'
    });
    setShowExtraFields(false);
    setIsFormOpen(true);
    setTimeout(() => {
      formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 40);
  };

  const handleOpenEdit = (sub: SubscriberData) => {
    playChirp('click');
    setFormState({
      id: sub.id,
      fullName: sub.fullName,
      dni: sub.dni || '',
      phone: sub.phone,
      altPhone: sub.altPhone || '',
      address: sub.address || '',
      neighborhood: sub.neighborhood || '',
      keychainId: sub.keychainId || '',
      paymentStatus: sub.paymentStatus,
      planType: sub.planType || 'individual',
      monthlyFee: sub.monthlyFee,
      lastPaymentAmount: sub.lastPaymentAmount ?? sub.monthlyFee,
      lastPaymentDate: sub.lastPaymentDate || '',
      nextDueDate: sub.nextDueDate || '',
      paymentMethod: sub.paymentMethod || 'mercadopago',
      payerAliasOrName: sub.payerAliasOrName || '',
      activationCodeDelivered: Boolean(sub.activationCodeDelivered),
      notes: sub.notes || '',
      createdAt: sub.createdAt
    });
    setShowExtraFields(true);
    setIsFormOpen(true);
    setTimeout(() => {
      formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 40);
  };

  const handleSaveForm = async () => {
    if (!formState.fullName.trim() || !formState.phone.trim()) {
      showBanner('err', 'Nombre completo y número de celular son obligatorios.');
      return;
    }

    setSaving(true);
    playChirp('click');
    try {
      const now = new Date().toISOString();
      const payload: SubscriberData = {
        id: formState.id || `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        fullName: formState.fullName.trim(),
        dni: formState.dni.trim(),
        phone: formState.phone.trim(),
        altPhone: formState.altPhone.trim(),
        address: formState.address.trim(),
        neighborhood: formState.neighborhood.trim(),
        keychainId: formState.keychainId.trim().toUpperCase().replace(/^#/, ''),
        paymentStatus: formState.paymentStatus,
        planType: formState.planType,
        monthlyFee: Number(formState.monthlyFee) || 0,
        lastPaymentAmount: Number(formState.lastPaymentAmount) || 0,
        lastPaymentDate: formState.lastPaymentDate,
        nextDueDate: formState.nextDueDate,
        paymentMethod: formState.paymentMethod,
        payerAliasOrName: formState.payerAliasOrName.trim(),
        activationCodeDelivered: formState.activationCodeDelivered,
        notes: formState.notes.trim(),
        createdAt: formState.createdAt || now,
        updatedAt: now
      };

      const res = await saveSubscriberRecord(payload, adminPin);
      setSubscribers((prev) => {
        const exists = prev.some((s) => s.id === res.subscriber.id);
        return exists
          ? prev.map((s) => (s.id === res.subscriber.id ? res.subscriber : s))
          : [res.subscriber, ...prev];
      });
      setCloudSynced(res.syncedToCloud);
      setIsFormOpen(false);
      setLastSavedSub(res.subscriber);
      playChirp('success');
      showBanner(
        res.syncedToCloud ? 'ok' : 'warn',
        res.syncedToCloud
          ? `${res.subscriber.fullName} guardado en la nube. Ya podés enviarle el link para que complete su ficha médica.`
          : `${res.subscriber.fullName} guardado localmente. Podés enviarle el link de carga por WhatsApp.`,
        true
      );
    } finally {
      setSaving(false);
    }
  };

  const handleQuickMarkPaid = async (sub: SubscriberData) => {
    playChirp('click');
    const today = getTodayIsoDate();
    const baseNext =
      sub.nextDueDate && sub.nextDueDate >= today ? sub.nextDueDate : today;
    const feeToCharge = sub.monthlyFee > 0 ? sub.monthlyFee : systemConfig.monthlyFee;
    const updated: SubscriberData = {
      ...sub,
      paymentStatus: 'al_dia',
      paymentMethod: sub.paymentMethod === 'bonificado' ? 'mercadopago' : (sub.paymentMethod || 'mercadopago'),
      monthlyFee: feeToCharge,
      lastPaymentDate: today,
      lastPaymentAmount: feeToCharge,
      nextDueDate: addOneMonthIsoDate(baseNext),
      updatedAt: new Date().toISOString()
    };
    const res = await saveSubscriberRecord(updated, adminPin);
    setSubscribers((prev) => prev.map((s) => (s.id === res.subscriber.id ? res.subscriber : s)));
    setCloudSynced(res.syncedToCloud);
    setBonifyTargetId(null);
    playChirp('success');
    showBanner(
      'ok',
      `Pago registrado para ${sub.fullName}. Próximo vencimiento: ${res.subscriber.nextDueDate}.`
    );
  };

  const handleQuickBonify = async (sub: SubscriberData, months: number) => {
    playChirp('click');
    const today = getTodayIsoDate();
    const baseNext =
      sub.nextDueDate && sub.nextDueDate >= today ? sub.nextDueDate : today;
    const nextDue = addMonthsIsoDate(baseNext, months);
    const periodLabel = months === 12 ? '1 año' : `${months} ${months === 1 ? 'mes' : 'meses'}`;
    const cleanedPrevNotes = (sub.notes || '')
      .replace(/\s*·?\s*Bonificado \([^)]+\) el \d{4}-\d{2}-\d{2}/g, '')
      .trim();
    const bonifyTag = `Bonificado (${periodLabel}) el ${today}`;
    const nextNotes = cleanedPrevNotes ? `${cleanedPrevNotes} · ${bonifyTag}` : bonifyTag;

    const updated: SubscriberData = {
      ...sub,
      paymentStatus: 'al_dia',
      paymentMethod: 'bonificado',
      monthlyFee: 0,
      lastPaymentAmount: 0,
      lastPaymentDate: today,
      nextDueDate: nextDue,
      notes: nextNotes.slice(0, 500),
      updatedAt: new Date().toISOString()
    };
    const res = await saveSubscriberRecord(updated, adminPin);
    setSubscribers((prev) => prev.map((s) => (s.id === res.subscriber.id ? res.subscriber : s)));
    setCloudSynced(res.syncedToCloud);
    setBonifyTargetId(null);
    playChirp('success');
    showBanner(
      'ok',
      `${sub.fullName} bonificado ($0) por ${periodLabel}. Vigente hasta ${res.subscriber.nextDueDate}. Ya podés enviarle el Código de Alta por WhatsApp.`
    );
  };

  const handleQuickMarkDebt = async (sub: SubscriberData) => {
    playChirp('click');
    const updated: SubscriberData = {
      ...sub,
      paymentStatus: 'adeuda',
      updatedAt: new Date().toISOString()
    };
    const res = await saveSubscriberRecord(updated, adminPin);
    setSubscribers((prev) => prev.map((s) => (s.id === res.subscriber.id ? res.subscriber : s)));
    setCloudSynced(res.syncedToCloud);
    setBonifyTargetId(null);
    showBanner('warn', `${sub.fullName} marcado como ADEUDA.`);
  };

  const handleDeleteSubscriber = async (subscriberId: string) => {
    playChirp('click');
    await deleteSubscriberRecord(subscriberId, adminPin);
    setSubscribers((prev) => prev.filter((s) => s.id !== subscriberId));
    setConfirmDeleteId(null);
    showBanner('ok', 'Suscriptor eliminado del padrón.');
  };

  const handleImportFromKeychains = async () => {
    setImporting(true);
    playChirp('click');
    try {
      const res = await importSubscribersFromLinkedKeychains(
        subscribers,
        systemConfig.monthlyFee,
        adminPin,
        systemConfig.isMembershipRequired
      );
      setSubscribers(res.subscribers);
      if (res.importedCount > 0) {
        playChirp('success');
        showBanner(
          'ok',
          `Se sincronizaron ${res.importedCount} titular${res.importedCount === 1 ? '' : 'es'} nuevos desde la aplicación.`
        );
      } else {
        showBanner('warn', 'Padrón actualizado: no hay registros nuevos en la nube o servidor.');
      }
    } finally {
      setImporting(false);
    }
  };

  const handleExportCsv = () => {
    playChirp('click');
    const csv = exportSubscribersCsv(filteredSubscribers);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vortex_suscriptores_${getTodayIsoDate()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSubscriberQrAction = async (sub: SubscriberData) => {
    if (qrBusySubId) return;
    setQrBusySubId(sub.id);
    playChirp('click');

    try {
      let targetKeyId = (sub.keychainId || '').trim().toUpperCase().replace(/^#/, '');
      let wasAutoAssigned = false;

      if (!targetKeyId) {
        targetKeyId = formatCorrelativeKeyId(nextFreeKeychainNumber);
        const updatedSub: SubscriberData = {
          ...sub,
          keychainId: targetKeyId,
          updatedAt: new Date().toISOString()
        };
        const saved = await saveSubscriberRecord(updatedSub, adminPin);
        setSubscribers((prev) =>
          prev.map((item) => (item.id === saved.subscriber.id ? saved.subscriber : item))
        );
        setCloudSynced(saved.syncedToCloud);
        wasAutoAssigned = true;
      }

      const targetUrl = generateCorrelativeUrl(targetKeyId);
      const rawQrUrl = await generateVortexQrDataUrl(targetUrl, {
        width: 900,
        margin: 3,
        errorCorrectionLevel: 'H'
      });
      const cardUrl = await renderSubscriberKeychainCardDataUrl(
        targetKeyId,
        sub.fullName,
        rawQrUrl
      );

      const safeSlug = (sub.fullName || 'suscriptor')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 24);

      const fileName = `llavero_vortex_${targetKeyId}_${safeSlug || 'titular'}.png`;
      const rawFileName = `qr_puro_vortex_${targetKeyId}.png`;

      const res = await safeDownloadPng(cardUrl, fileName, {
        shareTitle: `Llavero Vortex ID #${targetKeyId}`,
        shareText: `QR del llavero #${targetKeyId} · ${sub.fullName}`
      });

      const notice = wasAutoAssigned
        ? `✔ Se asignó el llavero #${targetKeyId} a ${sub.fullName} y se generó su sticker QR.`
        : res.isInIframe
          ? `✔ Sticker del llavero #${targetKeyId} listo. Si la vista previa bloquea la descarga automática, tocá "Guardar Sticker" abajo.`
          : `✔ Sticker del llavero #${targetKeyId} descargado (${fileName}).`;

      setQrPreviewItem({
        subscriberName: sub.fullName,
        keychainId: targetKeyId,
        cardUrl: res.previewUrl || cardUrl,
        rawQrUrl,
        fileName,
        rawFileName,
        notice
      });

      playChirp('success');
      showBanner('ok', notice);
    } catch {
      showBanner('err', 'No se pudo generar el QR de este suscriptor. Intentá nuevamente.');
    } finally {
      setQrBusySubId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Google Admin Cloud Sync Reminder if not connected */}
      {!isAdmin && (
        <div className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0B111E] border border-amber-300 dark:border-amber-500/40 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-amber-700 dark:text-amber-300">
            Conectá Google Admin (omlupa@gmail.com) para sincronizar automáticamente los registros de Netlify y guardar cobranzas en la nube.
          </span>
          <button
            type="button"
            onClick={onSignInGoogle}
            className="px-3 py-1.5 rounded-lg bg-white text-slate-950 font-semibold text-xs hover:bg-slate-200 transition shrink-0"
          >
            Conectar Google Admin
          </button>
        </div>
      )}

      {/* Action & Filter Toolbar + Inline Alta Form First */}
      <section className="rounded-xl bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1C2A45] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Base de Datos de Suscriptores y Cobranzas
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Alta directa, carga automática desde la app, pagos, vencimientos, dirección, celular y llavero QR
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                playChirp('click');
                setIsBatchSheetOpen(true);
              }}
              title="Generar hoja A4 lista para imprimir con hasta 20 llaveros correlativos"
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-sky-50 dark:bg-cyan-500/15 hover:bg-sky-100 dark:hover:bg-cyan-500/25 border border-sky-400/60 dark:border-cyan-400/50 text-xs font-semibold text-sky-800 dark:text-cyan-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5 text-sky-700 dark:text-cyan-300" />
              <span>Plancha QR</span>
            </button>

            <button
              type="button"
              onClick={handleImportFromKeychains}
              disabled={importing}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#0E1627] hover:bg-slate-100 dark:hover:bg-[#15223B] border border-slate-200 dark:border-[#1C2A45] text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <DatabaseBackup className="w-3.5 h-3.5 text-sky-700 dark:text-cyan-400" />
              <span>{importing ? 'Sincronizando…' : 'Sincronizar App'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredSubscribers.length === 0}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#0E1627] hover:bg-slate-100 dark:hover:bg-[#15223B] border border-slate-200 dark:border-[#1C2A45] text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>Exportar CSV</span>
            </button>

            <button
              type="button"
              onClick={handleOpenNewBonified}
              title="Dar de alta un suscriptor con suscripción 100% bonificada ($0)"
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-violet-100 dark:bg-violet-500/15 hover:bg-violet-200 dark:hover:bg-violet-500/25 border border-violet-400/50 text-xs font-semibold text-violet-800 dark:text-violet-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Gift className="w-3.5 h-3.5 text-violet-700 dark:text-violet-300" />
              <span>Alta Bonificada</span>
            </button>

            <button
              type="button"
              onClick={handleOpenNew}
              className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Nuevo Suscriptor</span>
            </button>
          </div>
        </div>

        {/* Feedback Banner */}
        {feedbackMsg && (
          <div
            className={`px-4 py-2.5 text-xs border-b border-slate-200 dark:border-[#1C2A45] flex flex-wrap items-center justify-between gap-2 ${
              feedbackMsg.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                : feedbackMsg.type === 'warn'
                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                  : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
            }`}
          >
            <span className="flex-1 min-w-[200px]">{feedbackMsg.text}</span>
            <div className="flex items-center gap-2">
              {lastSavedSub && (
                <a
                  href={buildSubscriberSelfRegistrationWhatsAppUrl(
                    lastSavedSub,
                    systemConfig,
                    activationCodeInput
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => playChirp('click')}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[11px] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Send className="w-3 h-3" />
                  <span>Enviar link Auto-Carga por WhatsApp</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  setFeedbackMsg(null);
                  setLastSavedSub(null);
                }}
                className="text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white"
                aria-label="Cerrar aviso"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Quick Per-Subscriber QR Sticker Preview */}
        {qrPreviewItem && (
          <div className="p-4 bg-sky-50/80 dark:bg-[#081226] border-b border-cyan-500/50 flex flex-col sm:flex-row items-center gap-4">
            <img
              src={qrPreviewItem.cardUrl}
              alt={`Llavero #${qrPreviewItem.keychainId}`}
              className="w-36 h-44 object-contain rounded-xl bg-white border border-slate-200 dark:border-cyan-500/40 shadow-sm shrink-0"
            />
            <div className="flex-1 space-y-2 text-center sm:text-left">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-mono font-bold text-sky-700 dark:text-cyan-300 uppercase">
                    Llavero #{qrPreviewItem.keychainId} listo para armar
                  </span>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    {qrPreviewItem.subscriberName}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setQrPreviewItem(null)}
                  className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  aria-label="Cerrar vista previa del QR"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">{qrPreviewItem.notice}</p>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => safeDownloadPng(qrPreviewItem.cardUrl, qrPreviewItem.fileName)}
                  className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Guardar Sticker (#{qrPreviewItem.keychainId} + Nombre)</span>
                </button>
                <button
                  type="button"
                  onClick={() => safeDownloadPng(qrPreviewItem.rawQrUrl, qrPreviewItem.rawFileName)}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#0B111E] border border-slate-300 dark:border-[#1C2A45] text-slate-800 dark:text-slate-200 font-semibold text-xs inline-flex items-center gap-1.5"
                >
                  <QrCode className="w-3.5 h-3.5 text-sky-700 dark:text-cyan-300" />
                  <span>Solo QR HD</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    safeDownloadPng(qrPreviewItem.cardUrl, qrPreviewItem.fileName, {
                      preferShare: true,
                      shareTitle: `Llavero Vortex ID #${qrPreviewItem.keychainId}`,
                      shareText: `Sticker QR de ${qrPreviewItem.subscriberName}`
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#0B111E] border border-cyan-500/40 text-sky-800 dark:text-cyan-200 font-semibold text-xs inline-flex items-center gap-1.5"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Compartir / Fotos</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Inline Add / Edit Drawer Panel (Quick 4-field Mode + optional expandable details) */}
        {isFormOpen && (
          <div ref={formSectionRef} className="p-4 bg-slate-50 dark:bg-[#070B14] border-b border-slate-200 dark:border-[#1C2A45] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-sky-700 dark:text-cyan-300">
                  {formState.id
                    ? `Editar Suscriptor · ${formState.fullName}`
                    : 'Alta Rápida de Suscriptor (4 campos)'}
                </h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  {showExtraFields
                    ? 'Completá los datos que necesites y guardá.'
                    : 'Cargá solo Nombre, Celular, Llavero y Estado en 15 segundos. Después podés enviarle el link para que el vecino cargue su ficha médica.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="text-xs text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white flex items-center gap-1"
              >
                <X className="w-4 h-4" />
                <span>Cancelar</span>
              </button>
            </div>

            {/* 4 Essential Fields (Always Visible) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                  1. Nombre y Apellido *
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={formState.fullName}
                  onChange={(e) => setFormState((p) => ({ ...p, fullName: e.target.value }))}
                  placeholder="Ej: María Laura Fernández"
                  className="w-full py-2 px-3 rounded-lg bg-white dark:bg-[#05080F] border border-slate-300 dark:border-[#1C2A45] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                  2. Nro. de Celular *
                </label>
                <input
                  type="tel"
                  maxLength={40}
                  value={formState.phone}
                  onChange={(e) => setFormState((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="Ej: 2932456789"
                  className="w-full py-2 px-3 rounded-lg bg-white dark:bg-[#05080F] border border-slate-300 dark:border-[#1C2A45] font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-slate-700 dark:text-slate-300 font-medium">3. N° Llavero QR</label>
                  <button
                    type="button"
                    onClick={() => {
                      playChirp('click');
                      setFormState((p) => ({
                        ...p,
                        keychainId: formatCorrelativeKeyId(nextFreeKeychainNumber)
                      }));
                    }}
                    className="text-[11px] font-semibold text-sky-700 dark:text-cyan-300 hover:underline inline-flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Sugerir #{formatCorrelativeKeyId(nextFreeKeychainNumber)}</span>
                  </button>
                </div>
                <input
                  type="text"
                  maxLength={32}
                  value={formState.keychainId}
                  onChange={(e) =>
                    setFormState((p) => ({
                      ...p,
                      keychainId: e.target.value.toUpperCase().replace(/^#/, '')
                    }))
                  }
                  placeholder={`Ej: ${formatCorrelativeKeyId(nextFreeKeychainNumber)}`}
                  className="w-full py-2 px-3 rounded-lg bg-white dark:bg-[#05080F] border border-slate-300 dark:border-[#1C2A45] font-mono text-sky-700 dark:text-cyan-300 uppercase focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                  4. Condición / Pago
                </label>
                <select
                  value={
                    formState.paymentMethod === 'bonificado'
                      ? 'bonificado'
                      : formState.paymentStatus
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    const today = getTodayIsoDate();
                    setFormState((p) => {
                      if (val === 'bonificado') {
                        return {
                          ...p,
                          paymentStatus: 'al_dia',
                          paymentMethod: 'bonificado',
                          monthlyFee: 0,
                          lastPaymentAmount: 0,
                          lastPaymentDate: p.lastPaymentDate || today,
                          nextDueDate: addMonthsIsoDate(today, 12)
                        };
                      }
                      const nextStatus = val as SubscriberPaymentStatus;
                      const restoredFee = p.monthlyFee === 0 ? systemConfig.monthlyFee : p.monthlyFee;
                      return {
                        ...p,
                        paymentStatus: nextStatus,
                        paymentMethod: p.paymentMethod === 'bonificado' ? 'mercadopago' : p.paymentMethod,
                        monthlyFee: restoredFee,
                        lastPaymentAmount:
                          p.lastPaymentAmount === 0 ? restoredFee : p.lastPaymentAmount
                      };
                    });
                  }}
                  className="w-full py-2 px-3 rounded-lg bg-white dark:bg-[#05080F] border border-slate-300 dark:border-[#1C2A45] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                >
                  <option value="al_dia">Al Día (Pagó {formatCurrency(systemConfig.monthlyFee)})</option>
                  <option value="bonificado">Bonificado ($0 sin cargo)</option>
                  <option value="prueba">En Prueba (Sin Cargo)</option>
                  <option value="adeuda">Adeuda</option>
                  <option value="baja">Baja / Suspendido</option>
                </select>
              </div>
            </div>

            {/* Expandable Optional Details Toggle */}
            <div>
              <button
                type="button"
                onClick={() => setShowExtraFields((prev) => !prev)}
                className="text-xs font-semibold text-sky-700 dark:text-cyan-300 hover:underline inline-flex items-center gap-1.5"
              >
                {showExtraFields ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" />
                    <span>Ocultar datos opcionales</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    <span>+ Más datos opcionales (DNI, domicilio, barrio, plan, fechas de cobro, alias y notas)</span>
                  </>
                )}
              </button>
            </div>

            {showExtraFields && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs pt-2 border-t border-slate-200 dark:border-[#1C2A45]">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">DNI</label>
                  <input
                    type="text"
                    maxLength={24}
                    value={formState.dni}
                    onChange={(e) => setFormState((p) => ({ ...p, dni: e.target.value }))}
                    placeholder="Ej: 32.450.112"
                    className="w-full py-2 px-3 rounded-lg bg-white dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">Dirección (Calle y Altura)</label>
                  <input
                    type="text"
                    maxLength={200}
                    value={formState.address}
                    onChange={(e) => setFormState((p) => ({ ...p, address: e.target.value }))}
                    placeholder="Ej: Bernardo de Irigoyen 620, Punta Alta"
                    className="w-full py-2 px-3 rounded-lg bg-white dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">Barrio / Zona</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={formState.neighborhood}
                    onChange={(e) => setFormState((p) => ({ ...p, neighborhood: e.target.value }))}
                    placeholder="Ej: Centro, Villa Mora, Ciudad Atlántida"
                    className="w-full py-2 px-3 rounded-lg bg-white dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">Tipo de Plan</label>
                  <select
                    value={formState.planType}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        planType: e.target.value as SubscriberPlanType
                      }))
                    }
                    className="w-full py-2 px-3 rounded-lg bg-white dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                  >
                    <option value="individual">Individual</option>
                    <option value="familiar">Grupo Familiar</option>
                    <option value="comercio">Comercio / Sponsor</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">
                    Cuota Mensual ($ ARS){formState.paymentMethod === 'bonificado' && formState.monthlyFee === 0 ? ' · Bonificado' : ''}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={100}
                    value={formState.monthlyFee}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, monthlyFee: Number(e.target.value) || 0 }))
                    }
                    className="w-full py-2 px-3 rounded-lg bg-white dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] font-mono tabular-nums text-amber-700 dark:text-amber-300 focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">Medio de Pago</label>
                  <select
                    value={formState.paymentMethod}
                    onChange={(e) => {
                      const nextMethod = e.target.value as SubscriberPaymentMethod;
                      setFormState((p) => {
                        if (nextMethod === 'bonificado') {
                          return {
                            ...p,
                            paymentMethod: nextMethod,
                            paymentStatus: 'al_dia',
                            monthlyFee: 0,
                            lastPaymentAmount: 0
                          };
                        }
                        const restoredFee = p.monthlyFee === 0 ? systemConfig.monthlyFee : p.monthlyFee;
                        return {
                          ...p,
                          paymentMethod: nextMethod,
                          monthlyFee: restoredFee,
                          lastPaymentAmount: p.lastPaymentAmount === 0 ? restoredFee : p.lastPaymentAmount
                        };
                      });
                    }}
                    className="w-full py-2 px-3 rounded-lg bg-white dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                  >
                    <option value="mercadopago">Mercado Pago / Alias</option>
                    <option value="transferencia">Transferencia CBU/CVU</option>
                    <option value="efectivo">Efectivo</option>
                    <option value="bonificado">Bonificado ($0 sin cargo)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">Fecha Último Pago</label>
                  <input
                    type="date"
                    value={formState.lastPaymentDate}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, lastPaymentDate: e.target.value }))
                    }
                    className="w-full py-2 px-3 rounded-lg bg-white dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">Próximo Vencimiento</label>
                  <input
                    type="date"
                    value={formState.nextDueDate}
                    onChange={(e) => setFormState((p) => ({ ...p, nextDueDate: e.target.value }))}
                    className="w-full py-2 px-3 rounded-lg bg-white dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">Titular Transferencia / MP</label>
                  <input
                    type="text"
                    maxLength={120}
                    value={formState.payerAliasOrName}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, payerAliasOrName: e.target.value }))
                    }
                    placeholder="Si paga otra persona (ej: cónyuge)"
                    className="w-full py-2 px-3 rounded-lg bg-white dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">Tel. Alternativo / Familiar</label>
                  <input
                    type="tel"
                    maxLength={40}
                    value={formState.altPhone}
                    onChange={(e) => setFormState((p) => ({ ...p, altPhone: e.target.value }))}
                    placeholder="Ej: 2932419988"
                    className="w-full py-2 px-3 rounded-lg bg-white dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">Observaciones Internas</label>
                  <input
                    type="text"
                    maxLength={500}
                    value={formState.notes}
                    onChange={(e) => setFormState((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="Ej: Paga del 1 al 10, llavero entregado en mano…"
                    className="w-full py-2 px-3 rounded-lg bg-white dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                  />
                </div>

                <div className="flex items-end pb-1">
                  <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={formState.activationCodeDelivered}
                      onChange={(e) =>
                        setFormState((p) => ({ ...p, activationCodeDelivered: e.target.checked }))
                      }
                      className="accent-cyan-400 rounded"
                    />
                    <span>Código de Alta entregado</span>
                  </label>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-[#1C2A45]">
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="px-3.5 py-2 rounded-lg bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveForm}
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{saving ? 'Guardando…' : 'Guardar Suscriptor'}</span>
              </button>
            </div>
          </div>
        )}

        {/* KPI Metrics Strip (1px hairline border grid, tabular numerals) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-slate-200 dark:border-[#1C2A45] divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-[#1C2A45] bg-white dark:bg-[#080D18]">
          <div className="p-3">
            <span className="text-[11px] text-slate-600 dark:text-slate-400 block">Padrón Total</span>
            <div className="flex items-baseline justify-between gap-2 mt-0.5">
              <span className="text-lg font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                {metrics.total}
              </span>
              <span className="text-[11px] text-slate-500 font-mono">suscriptores</span>
            </div>
          </div>

          <div className="p-3">
            <span className="text-[11px] text-slate-600 dark:text-slate-400 block">Al Día / Bonificados</span>
            <div className="flex items-baseline justify-between gap-2 mt-0.5">
              <span className="text-lg font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                {metrics.alDiaCount}
                {metrics.bonifiedCount > 0 && (
                  <span className="ml-1.5 text-[11px] font-medium text-violet-700 dark:text-violet-300">
                    ({metrics.bonifiedCount} bonif.)
                  </span>
                )}
              </span>
              <span className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                {formatCurrency(metrics.collectedMonthly)}
              </span>
            </div>
          </div>

          <div className="p-3">
            <span className="text-[11px] text-slate-600 dark:text-slate-400 block">Adeudan / Vencidos</span>
            <div className="flex items-baseline justify-between gap-2 mt-0.5">
              <span className="text-lg font-mono tabular-nums font-bold text-rose-700 dark:text-rose-400">
                {metrics.overdueCount}
              </span>
              <span className="text-xs font-mono tabular-nums text-rose-700 dark:text-rose-300">
                {formatCurrency(metrics.pendingDebt)}
              </span>
            </div>
          </div>

          <div className="p-3">
            <span className="text-[11px] text-slate-600 dark:text-slate-400 block">Prueba / Baja</span>
            <div className="flex items-baseline justify-between gap-2 mt-0.5">
              <span className="text-lg font-mono tabular-nums font-bold text-sky-700 dark:text-cyan-300">
                {metrics.trialOrOffCount}
              </span>
              <span className="text-[11px] text-slate-500 font-mono">
                {cloudSynced ? '● Nube OK' : '▲ Local'}
              </span>
            </div>
          </div>
        </div>

        {/* Segmented Filters & Search */}
        <div className="px-4 py-2.5 bg-white dark:bg-[#080D18] border-b border-slate-200 dark:border-[#1C2A45] flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] rounded-lg overflow-x-auto">
            {[
              { id: 'all' as SubscriberFilterTab, label: `Todos (${metrics.total})` },
              { id: 'al_dia' as SubscriberFilterTab, label: `Al Día (${metrics.alDiaCount})` },
              { id: 'bonificado' as SubscriberFilterTab, label: `Bonificados (${metrics.bonifiedCount})` },
              { id: 'adeuda' as SubscriberFilterTab, label: `Adeudan (${metrics.overdueCount})` },
              { id: 'prueba' as SubscriberFilterTab, label: 'Prueba' },
              { id: 'baja' as SubscriberFilterTab, label: 'Baja' }
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filterTab === tab.id
                    ? 'bg-sky-100 dark:bg-cyan-500/20 text-sky-800 dark:text-cyan-200'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 md:w-64">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar nombre, DNI, cel, dirección…"
                className="w-full py-1.5 pl-8 pr-3 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-xs text-slate-900 dark:text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
              />
            </div>
            <button
              type="button"
              onClick={fetchRoster}
              disabled={loading}
              title="Recargar padrón"
              className="p-1.5 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* High-Density Data Table */}
        <div className="overflow-x-auto bg-slate-50 dark:bg-[#05080F]">
          {loading ? (
            <div className="p-6 space-y-2.5">
              {[1, 2, 3].map((row) => (
                <div
                  key={row}
                  className="h-11 rounded-lg bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] animate-pulse"
                />
              ))}
            </div>
          ) : filteredSubscribers.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {subscribers.length === 0
                  ? 'Todavía no hay suscriptores cargados en la base de datos.'
                  : 'Ningún suscriptor coincide con el filtro o búsqueda actual.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={handleOpenNew}
                  className="px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Cargar Primer Suscriptor</span>
                </button>
                {subscribers.length === 0 && (
                  <button
                    type="button"
                    onClick={handleImportFromKeychains}
                    className="px-3.5 py-2 rounded-lg bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white font-medium text-xs inline-flex items-center gap-1.5"
                  >
                    <DatabaseBackup className="w-3.5 h-3.5 text-sky-700 dark:text-cyan-400" />
                    <span>Sincronizar registros de la App</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#1C2A45] bg-white dark:bg-[#080D18] text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  <th className="py-2.5 px-3">Titular / Llavero</th>
                  <th className="py-2.5 px-3">Celular y Dirección</th>
                  <th className="py-2.5 px-3">Estado y Vencimiento</th>
                  <th className="py-2.5 px-3 text-right">Cuota</th>
                  <th className="py-2.5 px-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#131C30]">
                {filteredSubscribers.map((sub) => {
                  const statusMeta = getPaymentStatusMeta(sub);
                  const overdue = isSubscriberOverdue(sub);
                  const waUrl = buildSubscriberWhatsAppUrl(
                    sub,
                    systemConfig,
                    activationCodeInput
                  );
                  const selfLoadWaUrl = buildSubscriberSelfRegistrationWhatsAppUrl(
                    sub,
                    systemConfig,
                    activationCodeInput
                  );
                  const isDeleting = confirmDeleteId === sub.id;

                  return (
                    <tr key={sub.id} className="hover:bg-slate-100 dark:hover:bg-[#0A101E] transition-colors align-top">
                      <td className="py-2.5 px-3 min-w-[170px]">
                        <div className="font-semibold text-slate-900 dark:text-white">{sub.fullName}</div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-2">
                          {sub.keychainId && (
                            <span className="text-sky-700 dark:text-cyan-300">#{sub.keychainId}</span>
                          )}
                          {sub.dni && <span>DNI {sub.dni}</span>}
                          {sub.activationCodeDelivered && (
                            <span className="text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-0.5">
                              <ShieldCheck className="w-3 h-3" /> Alta OK
                            </span>
                          )}
                        </div>
                        {sub.notes && (
                          <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                            {sub.notes}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 min-w-[180px]">
                        <div className="font-mono tabular-nums text-slate-700 dark:text-slate-200">{sub.phone}</div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400">
                          {sub.address || 'Sin dirección'}
                          {sub.neighborhood ? ` · ${sub.neighborhood}` : ''}
                        </div>
                        {(sub.payerAliasOrName || (sub.notes || '').includes('SUB#')) && (
                          <div
                            className={`text-[11px] ${
                              (sub.payerAliasOrName || '').startsWith('Débito Automático') ||
                              (sub.notes || '').includes('SUB#')
                                ? 'text-sky-700 dark:text-cyan-300 font-semibold'
                                : 'text-slate-500'
                            }`}
                          >
                            {(sub.payerAliasOrName || '').startsWith('Débito Automático')
                              ? `🔄 ${sub.payerAliasOrName}`
                              : (sub.notes || '').includes('SUB#')
                                ? `🔄 Débito Automático MP${sub.payerAliasOrName ? ` · ${sub.payerAliasOrName}` : ''}`
                                : `Transf.: ${sub.payerAliasOrName}`}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 min-w-[155px] font-mono tabular-nums">
                        <div className={`font-semibold ${statusMeta.textClass}`}>
                          {statusMeta.glyph} {statusMeta.label}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                          {sub.nextDueDate ? `Vence: ${sub.nextDueDate}` : 'Sin vencimiento'}
                        </div>
                        {sub.lastPaymentDate && (
                          <div className="text-[11px] text-slate-500">
                            Últ. pago: {sub.lastPaymentDate}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {isSubscriberBonified(sub) && sub.monthlyFee === 0 ? (
                          <div className="font-semibold text-violet-700 dark:text-violet-300">
                            $ 0 · Bonif.
                          </div>
                        ) : (
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {formatCurrency(sub.monthlyFee)}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-500 capitalize">
                          {sub.planType || 'individual'}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {isDeleting ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="text-[11px] text-rose-700 dark:text-rose-300">¿Borrar?</span>
                            <button
                              type="button"
                              onClick={() => handleDeleteSubscriber(sub.id)}
                              className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold"
                            >
                              Sí
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded bg-white dark:bg-[#0E1627] border border-slate-200 dark:border-[#1C2A45] text-slate-700 dark:text-slate-300 text-[11px]"
                            >
                              No
                            </button>
                          </div>
                        ) : bonifyTargetId === sub.id ? (
                          <div className="inline-flex items-center justify-end gap-1">
                            <span className="text-[11px] font-medium text-violet-700 dark:text-violet-300 mr-0.5">
                              Bonificar:
                            </span>
                            <button
                              type="button"
                              onClick={() => handleQuickBonify(sub, 1)}
                              className="px-2 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-semibold"
                            >
                              1 mes
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickBonify(sub, 3)}
                              className="px-2 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-semibold"
                            >
                              3 meses
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickBonify(sub, 12)}
                              className="px-2 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-semibold"
                            >
                              1 año
                            </button>
                            <button
                              type="button"
                              onClick={() => setBonifyTargetId(null)}
                              title="Cancelar"
                              className="p-1 rounded bg-white dark:bg-[#0E1627] border border-slate-200 dark:border-[#1C2A45] text-slate-600 dark:text-slate-300"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              disabled={qrBusySubId === sub.id}
                              onClick={() => handleSubscriberQrAction(sub)}
                              title={
                                sub.keychainId
                                  ? `Descargar sticker QR del llavero #${sub.keychainId}`
                                  : `Asignar automáticamente el próximo #ID libre (#${formatCorrelativeKeyId(nextFreeKeychainNumber)}) y bajar su QR`
                              }
                              className="px-2 py-1 rounded-md bg-sky-100 dark:bg-cyan-500/15 hover:bg-sky-200 dark:hover:bg-cyan-500/25 border border-sky-400/50 text-sky-800 dark:text-cyan-200 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                            >
                              <QrCode className="w-3 h-3" />
                              <span>
                                {qrBusySubId === sub.id
                                  ? 'Generando…'
                                  : sub.keychainId
                                    ? `QR #${sub.keychainId}`
                                    : 'Asignar QR'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleQuickMarkPaid(sub)}
                              title="Registrar pago de hoy (+1 mes)"
                              className="px-2 py-1 rounded-md bg-emerald-100 dark:bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium inline-flex items-center gap-1 transition-colors"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Pagó</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                playChirp('click');
                                setBonifyTargetId(sub.id);
                              }}
                              title="Bonificar suscripción sin cargo ($0)"
                              className="px-2 py-1 rounded-md bg-violet-100 dark:bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/40 text-violet-700 dark:text-violet-300 text-[11px] font-medium inline-flex items-center gap-1 transition-colors"
                            >
                              <Gift className="w-3 h-3" />
                              <span>Bonificar</span>
                            </button>

                            {!overdue && sub.paymentStatus !== 'baja' && (
                              <button
                                type="button"
                                onClick={() => handleQuickMarkDebt(sub)}
                                title="Marcar como adeuda"
                                className="p-1.5 rounded-md bg-white dark:bg-[#0E1627] hover:bg-rose-100 dark:hover:bg-rose-950/60 border border-slate-200 dark:border-[#1C2A45] text-amber-700 dark:text-amber-300 hover:text-rose-800 dark:hover:text-rose-300 transition-colors"
                              >
                                <AlertTriangle className="w-3.5 h-3.5" />
                              </button>
                            )}

                            <a
                              href={selfLoadWaUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => playChirp('click')}
                              title="Enviar link directo por WhatsApp para que cargue su ficha médica"
                              className="px-2 py-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-800 dark:text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                            >
                              <Send className="w-3 h-3" />
                              <span>Link</span>
                            </a>

                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => playChirp('click')}
                              title={
                                overdue
                                  ? 'Enviar recordatorio de cuota por WhatsApp'
                                  : 'Enviar confirmación / Código de Alta por WhatsApp'
                              }
                              className="p-1.5 rounded-md bg-white dark:bg-[#0E1627] hover:bg-emerald-100 dark:hover:bg-emerald-950/60 border border-slate-200 dark:border-[#1C2A45] text-emerald-700 dark:text-emerald-400 transition-colors"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>

                            <button
                              type="button"
                              onClick={() => handleOpenEdit(sub)}
                              title="Editar suscriptor"
                              className="p-1.5 rounded-md bg-white dark:bg-[#0E1627] hover:bg-slate-100 dark:hover:bg-[#15223B] border border-slate-200 dark:border-[#1C2A45] text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(sub.id)}
                              title="Eliminar suscriptor"
                              className="p-1.5 rounded-md bg-white dark:bg-[#0E1627] hover:bg-rose-100 dark:hover:bg-rose-950/60 border border-slate-200 dark:border-[#1C2A45] text-slate-600 dark:text-slate-400 hover:text-rose-400 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <KeychainBatchSheetModal
        isOpen={isBatchSheetOpen}
        onClose={() => setIsBatchSheetOpen(false)}
        suggestedStartNumber={nextFreeKeychainNumber}
        existingAssignedIds={assignedKeychainIds}
      />
    </div>
  );
};
