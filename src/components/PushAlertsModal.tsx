import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Bell,
  BellRing,
  AlertTriangle,
  Pill,
  Ambulance,
  CloudRain,
  CheckCircle2,
  Phone,
  Volume2,
  MapPin,
  Trash2,
  Radio,
  Clock,
  ShieldAlert,
  ExternalLink
} from 'lucide-react';
import {
  getPushPermissionState,
  requestPushPermission,
  getPushPreferences,
  savePushPreferences,
  getPushHistory,
  triggerPushNotification,
  sanitizePushAlerts,
  deletePushAlert,
  clearPushHistory,
  PushAlert,
  PushPreferences
} from '../utils/pushNotifications';
import {
  PUNTA_ALTA_PHARMACIES,
  Pharmacy,
  DutyShiftInfo,
  getDutyPharmaciesForDate,
  syncDutyScheduleFromServer
} from '../data/puntaAltaData';
import { getLiveWeatherReport, LiveWeatherReport } from '../utils/weatherService';
import { playChirp, triggerDirectCall } from '../utils/callHandler';

interface PushAlertsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPharmacySection?: () => void;
}

type HistoryFilter = 'all' | 'emergency' | 'pharmacy' | 'weather';

function formatAlertTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const timeStr = d.toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  if (sameDay) return `Hoy ${timeStr} hs`;
  const dateStr = d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
  return `${dateStr} · ${timeStr} hs`;
}

function normalizeDialNumber(raw: string): string {
  return raw.replace(/[^\d+]/g, '');
}

export const PushAlertsModal: React.FC<PushAlertsModalProps> = ({
  isOpen,
  onClose,
  onOpenPharmacySection
}) => {
  const [permission, setPermission] = useState<'granted' | 'denied' | 'default' | 'unsupported'>('default');
  const [prefs, setPrefs] = useState<PushPreferences>(getPushPreferences());
  const [alerts, setAlerts] = useState<PushAlert[]>([]);
  const [testingType, setTestingType] = useState<'emergency' | 'pharmacy' | 'weather' | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'success' | 'info' | 'error' } | null>(null);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');

  const [dutyInfo, setDutyInfo] = useState<DutyShiftInfo>(() => getDutyPharmaciesForDate(new Date()));
  const [weatherReport, setWeatherReport] = useState<LiveWeatherReport | null>(null);
  const [loadingCivicContext, setLoadingCivicContext] = useState<boolean>(false);

  const feedbackTimerRef = useRef<number | null>(null);

  const showFeedback = (text: string, tone: 'success' | 'info' | 'error' = 'success') => {
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    setFeedback({ text, tone });
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
      feedbackTimerRef.current = null;
    }, 4500);
  };

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    setPermission(getPushPermissionState());
    setPrefs(getPushPreferences());
    setAlerts(getPushHistory());
    setDutyInfo(getDutyPharmaciesForDate(new Date()));
    setLoadingCivicContext(true);

    // Sync latest official pharmacy schedule + live Punta Alta weather + server alert history
    Promise.allSettled([
      syncDutyScheduleFromServer().then(() => {
        if (!cancelled) {
          setDutyInfo(getDutyPharmaciesForDate(new Date()));
        }
      }),
      getLiveWeatherReport(false).then((report) => {
        if (!cancelled) {
          setWeatherReport(report);
        }
      }),
      fetch('/api/push/history')
        .then((res) => {
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          return res.ok && ct.includes('application/json') ? res.json() : null;
        })
        .then((data) => {
          if (!cancelled && data && Array.isArray(data.alerts) && data.alerts.length > 0) {
            setAlerts((prev) => sanitizePushAlerts([...data.alerts, ...prev]).slice(0, 40));
          }
        })
    ]).finally(() => {
      if (!cancelled) {
        setLoadingCivicContext(false);
      }
    });

    const handleDutyUpdate = () => {
      setDutyInfo(getDutyPharmaciesForDate(new Date()));
    };
    window.addEventListener('vortex_duty_schedule_updated', handleDutyUpdate);

    return () => {
      cancelled = true;
      window.removeEventListener('vortex_duty_schedule_updated', handleDutyUpdate);
    };
  }, [isOpen]);

  const activeDutyPharmacies = useMemo<Pharmacy[]>(() => {
    return dutyInfo.pharmacyIds
      .map((id) => PUNTA_ALTA_PHARMACIES.find((p) => p.id === id))
      .filter((p): p is Pharmacy => Boolean(p));
  }, [dutyInfo]);

  const activeChannelsCount = useMemo(() => {
    return [
      prefs.emergencyAlerts,
      prefs.pharmacyAlerts,
      prefs.weatherAlerts,
      prefs.serviceAlerts
    ].filter(Boolean).length;
  }, [prefs]);

  const filteredAlerts = useMemo(() => {
    if (historyFilter === 'all') return alerts;
    return alerts.filter((a) => a.type === historyFilter);
  }, [alerts, historyFilter]);

  if (!isOpen) return null;

  const handleRequestPermission = async () => {
    playChirp('click');
    const granted = await requestPushPermission();
    const nextState = getPushPermissionState();
    setPermission(nextState);

    if (granted) {
      playChirp('success');
      const dutyNames = activeDutyPharmacies.map((p) => `${p.name} (${p.address})`).join(' · ');
      await triggerPushNotification({
        type: 'general',
        title: '🔔 Alertas Ciudadanas Activadas · Punta Alta',
        body: dutyNames
          ? `Notificaciones listas. Farmacias de turno hoy: ${dutyNames}.`
          : 'Notificaciones habilitadas para emergencias, farmacias de turno y alertas SMN.',
        localOnly: true
      });
      setAlerts(getPushHistory());
      showFeedback('Notificaciones activadas en este dispositivo.', 'success');
    } else if (nextState === 'denied') {
      showFeedback(
        'El navegador tiene el permiso bloqueado. Seguí la guía de abajo para habilitarlo.',
        'error'
      );
    } else {
      showFeedback('No se confirmó el permiso de notificaciones.', 'info');
    }
  };

  const handleTogglePref = (key: keyof PushPreferences) => {
    playChirp('click');
    const updated = { ...prefs, [key]: !prefs[key] };
    setPrefs(updated);
    savePushPreferences(updated);
  };

  const handleSendTestAlert = async (type: 'emergency' | 'pharmacy' | 'weather') => {
    if (testingType !== null) return;
    setTestingType(type);
    playChirp('click');

    try {
      let result: PushAlert;

      if (type === 'emergency') {
        result = await triggerPushNotification({
          type: 'emergency',
          title: '🚨 SIMULACRO SOS · VORTEX ID PUNTA ALTA',
          body: 'Prueba de alerta de auxilio ciudadano. Ante una urgencia real llamá al SAME 107 o al 911.',
          urgent: true,
          localOnly: true
        });
      } else if (type === 'pharmacy') {
        const freshDuty = getDutyPharmaciesForDate(new Date());
        setDutyInfo(freshDuty);
        const pharmaciesNow = freshDuty.pharmacyIds
          .map((id) => PUNTA_ALTA_PHARMACIES.find((p) => p.id === id))
          .filter((p): p is Pharmacy => Boolean(p));

        const summary =
          pharmaciesNow.length > 0
            ? pharmaciesNow.map((p) => `${p.name} (${p.address})`).join(' y ')
            : 'Consultá la guardia 24hs actualizada en la sección Farmacias';

        result = await triggerPushNotification({
          type: 'pharmacy',
          title: '💊 Farmacia de Turno Hoy · Punta Alta',
          body: `${freshDuty.activeWindow}: ${summary}.`,
          urgent: false,
          localOnly: true
        });
      } else {
        const liveWeather = weatherReport || (await getLiveWeatherReport(false));
        setWeatherReport(liveWeather);

        const tempPart =
          liveWeather.temperature !== null ? `${Math.round(liveWeather.temperature)}°C` : 'Sin lectura';
        const windPart =
          liveWeather.windSpeed !== null
            ? `viento ${Math.round(liveWeather.windSpeed)} km/h ${liveWeather.windDirectionText || ''}`.trim()
            : 'viento s/d';

        const isAlertActive = liveWeather.alertLevel !== 'verde';
        const title = isAlertActive
          ? `⚠️ ${liveWeather.alertTitle} · Punta Alta`
          : `🌤️ Reporte Climático En Vivo · Punta Alta`;
        const body = isAlertActive
          ? `${tempPart}, ${liveWeather.conditionText}, ${windPart}. ${liveWeather.alertDetail}`
          : `Situación normal (Nivel Verde): ${tempPart}, ${liveWeather.conditionText}, ${windPart}. Sin alertas SMN vigentes.`;

        result = await triggerPushNotification({
          type: 'weather',
          title,
          body,
          urgent: liveWeather.alertLevel === 'naranja' || liveWeather.alertLevel === 'roja',
          localOnly: true
        });
      }

      playChirp('success');
      setAlerts(getPushHistory());

      if (result.deliveredNative) {
        showFeedback('Aviso enviado a la barra de notificaciones de tu dispositivo.', 'success');
      } else {
        showFeedback(
          'Aviso registrado en el historial. Activá los permisos arriba para recibirlo también fuera de la app.',
          'info'
        );
      }
    } catch {
      showFeedback('No se pudo emitir la notificación de prueba.', 'error');
    } finally {
      setTestingType(null);
    }
  };

  const handleDismissAlert = (id: string) => {
    playChirp('click');
    setAlerts(deletePushAlert(id));
  };

  const handleClearAllAlerts = () => {
    playChirp('click');
    setAlerts(clearPushHistory());
    showFeedback('Historial de alertas limpiado.', 'info');
  };

  const handleNavigateToPharmacies = () => {
    playChirp('click');
    onClose();
    if (onOpenPharmacySection) {
      setTimeout(() => onOpenPharmacySection(), 120);
    }
  };

  const weatherBadgeClasses =
    weatherReport?.alertLevel === 'roja'
      ? 'bg-red-100 dark:bg-red-950/70 text-red-800 dark:text-red-200 border-red-400 dark:border-red-500'
      : weatherReport?.alertLevel === 'naranja'
      ? 'bg-orange-100 dark:bg-orange-950/70 text-orange-800 dark:text-orange-200 border-orange-400 dark:border-orange-500'
      : weatherReport?.alertLevel === 'amarilla'
      ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-200 border-amber-400 dark:border-amber-500'
      : 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200 border-emerald-400 dark:border-emerald-500';

  const weatherLevelLabel =
    weatherReport?.alertLevel === 'roja'
      ? 'Alerta Roja'
      : weatherReport?.alertLevel === 'naranja'
      ? 'Alerta Naranja'
      : weatherReport?.alertLevel === 'amarilla'
      ? 'Alerta Amarilla'
      : 'Sin Alerta (Verde)';

  const countByType = {
    all: alerts.length,
    emergency: alerts.filter((a) => a.type === 'emergency').length,
    pharmacy: alerts.filter((a) => a.type === 'pharmacy').length,
    weather: alerts.filter((a) => a.type === 'weather').length
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/75 dark:bg-black/85 backdrop-blur-md animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="push-modal-title"
    >
      <div className="w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden bg-gradient-to-b from-white dark:from-[#0a1f55] via-sky-50/70 dark:via-[#071536] to-slate-50 dark:to-[#050b1f] border-2 border-sky-500 dark:border-[#37c8ff] rounded-3xl shadow-2xl shadow-blue-950/90 text-slate-900 dark:text-white">
        {/* Sticky Header */}
        <div className="flex items-start justify-between gap-3 px-4 sm:px-6 pt-4 sm:pt-5 pb-3.5 border-b border-slate-200 dark:border-[#1e3f8f]/70 bg-white/85 dark:bg-[#08173d]/90 backdrop-blur-sm shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="p-2.5 rounded-2xl bg-gradient-to-tr from-blue-600 to-[#37c8ff] text-white shadow-lg shadow-blue-900/40 shrink-0">
              <BellRing className="w-5 h-5 sm:w-6 sm:h-6" />
            </span>
            <div className="min-w-0">
              <h2
                id="push-modal-title"
                className="text-lg sm:text-xl font-black font-heading tracking-wide text-slate-900 dark:text-white leading-tight"
              >
                CENTRO DE ALERTAS CIUDADANAS
              </h2>
              <p className="text-[11px] sm:text-xs text-sky-700 dark:text-[#37c8ff] font-bold uppercase tracking-wider flex items-center gap-1.5 mt-0.5">
                <Radio className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span className="truncate">Punta Alta · Coronel Rosales 24hs</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-slate-200/80 dark:hover:bg-white/10 text-slate-700 dark:text-gray-300 hover:text-slate-950 dark:hover:text-white transition shrink-0"
            aria-label="Cerrar panel de alertas"
          >
            <X className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
          {feedback && (
            <div
              className={`p-3 rounded-2xl border text-xs font-bold flex items-center gap-2 animate-fade-in ${
                feedback.tone === 'error'
                  ? 'bg-red-50 dark:bg-red-950/70 border-red-400 text-red-700 dark:text-red-200'
                  : feedback.tone === 'info'
                  ? 'bg-sky-50 dark:bg-sky-950/70 border-sky-400 text-sky-800 dark:text-sky-200'
                  : 'bg-emerald-50 dark:bg-emerald-950/80 border-emerald-400 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {feedback.tone === 'error' ? (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* LIVE CIVIC SNAPSHOT: Real Duty Pharmacies + Real Weather */}
          <div className="rounded-2xl bg-white dark:bg-[#07122c] border border-sky-300 dark:border-[#1e5bff]/70 p-3.5 sm:p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-sky-700 dark:text-[#37c8ff] flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>Servicio Oficial En Vivo Ahora</span>
              </span>
              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                {loadingCivicContext ? 'Actualizando…' : dutyInfo.activeWindow}
              </span>
            </div>

            {/* Real Active Duty Pharmacies */}
            <div className="rounded-xl bg-sky-50/70 dark:bg-[#050e24] border border-sky-200 dark:border-cyan-500/30 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                  <Pill className="w-4 h-4 text-sky-600 dark:text-cyan-400 shrink-0" />
                  <span>Farmacias de Turno Hoy (24hs)</span>
                </div>
                {onOpenPharmacySection && (
                  <button
                    type="button"
                    onClick={handleNavigateToPharmacies}
                    className="text-[11px] font-bold text-sky-700 dark:text-cyan-300 hover:underline flex items-center gap-1 shrink-0"
                  >
                    <span>Ver mapa y todas</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                )}
              </div>

              {activeDutyPharmacies.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {activeDutyPharmacies.map((pharmacy) => {
                    const primaryPhone = pharmacy.phones[0];
                    return (
                      <div
                        key={pharmacy.id}
                        className="p-2.5 rounded-xl bg-white dark:bg-[#0a193d] border border-slate-200 dark:border-[#1e3f8f] flex flex-col justify-between gap-1.5"
                      >
                        <div>
                          <div className="text-xs font-extrabold text-slate-900 dark:text-white leading-snug">
                            {pharmacy.name}
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3 h-3 text-sky-600 dark:text-cyan-400 shrink-0" />
                            <span className="truncate">{pharmacy.address}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 pt-1">
                          {primaryPhone && (
                            <button
                              type="button"
                              onClick={() => triggerDirectCall(normalizeDialNumber(primaryPhone))}
                              className="flex-1 py-1 px-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-300 dark:border-emerald-600/60 text-emerald-800 dark:text-emerald-200 text-[11px] font-bold flex items-center justify-center gap-1 transition"
                            >
                              <Phone className="w-3 h-3 shrink-0" />
                              <span className="truncate">{primaryPhone}</span>
                            </button>
                          )}
                          <a
                            href={`https://www.google.com/maps/dir/?api=1&destination=${pharmacy.lat},${pharmacy.lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="py-1 px-2 rounded-lg bg-sky-100 dark:bg-[#102965] hover:bg-sky-200 dark:hover:bg-[#173988] text-sky-800 dark:text-cyan-200 text-[11px] font-bold transition shrink-0"
                          >
                            Mapa
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Verificando grilla oficial de turnos del Colegio de Farmacéuticos…
                </p>
              )}
            </div>

            {/* Real Live Weather Status */}
            <div className="rounded-xl bg-slate-50 dark:bg-[#050e24] border border-slate-200 dark:border-[#1e3f8f]/80 p-2.5 sm:px-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CloudRain className="w-4 h-4 text-amber-500 shrink-0" />
                <div className="text-xs min-w-0">
                  <span className="font-bold text-slate-900 dark:text-white">
                    {weatherReport?.temperature !== null && weatherReport?.temperature !== undefined
                      ? `${Math.round(weatherReport.temperature)}°C · ${weatherReport.conditionText}`
                      : 'Clima Punta Alta'}
                  </span>
                  {weatherReport?.windSpeed !== null && weatherReport?.windSpeed !== undefined && (
                    <span className="block text-[11px] text-slate-600 dark:text-slate-300">
                      Viento {Math.round(weatherReport.windSpeed)} km/h ({weatherReport.windDirectionText})
                    </span>
                  )}
                </div>
              </div>
              <span className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold shrink-0 ${weatherBadgeClasses}`}>
                {weatherReport ? weatherLevelLabel : 'Consultando SMN…'}
              </span>
            </div>
          </div>

          {/* Permission Status Box */}
          <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-[#07122c] border border-blue-300 dark:border-[#1e5bff]/70 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-gray-200">
                Notificaciones en este Dispositivo
              </span>
              {permission === 'granted' ? (
                <span className="px-2.5 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950 border border-emerald-400 dark:border-emerald-500 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Activadas</span>
                </span>
              ) : permission === 'denied' ? (
                <span className="px-2.5 py-0.5 rounded-lg bg-red-50 dark:bg-red-950 border border-red-400 dark:border-red-500 text-red-700 dark:text-red-300 text-xs font-bold flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Bloqueadas</span>
                </span>
              ) : permission === 'unsupported' ? (
                <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 text-xs font-bold">
                  Requiere App Instalada
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950 border border-amber-400 dark:border-amber-500 text-amber-700 dark:text-amber-300 text-xs font-bold flex items-center gap-1">
                  <Bell className="w-3.5 h-3.5" />
                  <span>Pendiente</span>
                </span>
              )}
            </div>

            <p className="text-xs text-slate-600 dark:text-[#9db6dd] leading-relaxed">
              Recibí avisos inmediatos sobre <strong>urgencias médicas</strong>, <strong>farmacias de turno reales</strong> que entran de guardia a las 08:30 hs y <strong>alertas meteorológicas oficiales</strong> en Coronel Rosales.
            </p>

            {permission === 'default' && (
              <button
                type="button"
                onClick={handleRequestPermission}
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-[#1e5bff] hover:opacity-95 text-white font-black text-xs sm:text-sm tracking-wide shadow-md shadow-blue-900/40 active:scale-95 transition flex items-center justify-center gap-2"
              >
                <BellRing className="w-4 h-4" />
                <span>Activar Notificaciones Push Ahora</span>
              </button>
            )}

            {permission === 'denied' && (
              <div className="p-2.5 rounded-xl bg-red-50/80 dark:bg-red-950/40 border border-red-300 dark:border-red-500/50 text-[11px] text-red-800 dark:text-red-200 leading-snug">
                <strong>Cómo desbloquear:</strong> tocá el ícono del candado o configuración junto a la dirección web arriba, elegí <em>Permisos → Notificaciones → Permitir</em> y recargá la página.
              </div>
            )}

            {permission === 'unsupported' && (
              <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-300 dark:border-sky-600/50 text-[11px] text-sky-800 dark:text-sky-200 leading-snug">
                En iPhone/iPad (Safari), tocá <strong>Compartir → Agregar a pantalla de inicio</strong> para habilitar notificaciones nativas en tu celular.
              </div>
            )}
          </div>

          {/* 4 Citizen Alert Channels */}
          <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 dark:bg-[#050b1f] border border-slate-300 dark:border-[#1e3f8f] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-sky-700 dark:text-[#37c8ff]">
                Canales de Suscripción
              </h3>
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                {activeChannelsCount}/4 activos
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-[#07122c] border border-red-300 dark:border-red-500/30 cursor-pointer">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="p-1.5 rounded-lg bg-red-100 dark:bg-red-600/30 text-red-500 border border-red-400/70 shrink-0">
                    <Ambulance className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <strong className="text-slate-900 dark:text-white block font-bold truncate">Emergencias SOS</strong>
                    <span className="text-[11px] text-slate-600 dark:text-gray-400 block truncate">SAME 107 · 911</span>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.emergencyAlerts}
                  onChange={() => handleTogglePref('emergencyAlerts')}
                  className="w-4 h-4 accent-red-500 rounded cursor-pointer shrink-0"
                />
              </label>

              <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-[#07122c] border border-sky-300 dark:border-cyan-500/30 cursor-pointer">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="p-1.5 rounded-lg bg-sky-100 dark:bg-cyan-600/30 text-sky-600 dark:text-cyan-400 border border-cyan-500/70 shrink-0">
                    <Pill className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <strong className="text-slate-900 dark:text-white block font-bold truncate">Farmacias de Turno</strong>
                    <span className="text-[11px] text-slate-600 dark:text-gray-400 block truncate">Cambio diario 08:30 hs</span>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.pharmacyAlerts}
                  onChange={() => handleTogglePref('pharmacyAlerts')}
                  className="w-4 h-4 accent-cyan-500 rounded cursor-pointer shrink-0"
                />
              </label>

              <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-[#07122c] border border-amber-300 dark:border-amber-500/30 cursor-pointer">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="p-1.5 rounded-lg bg-amber-100 dark:bg-amber-600/30 text-amber-600 dark:text-amber-400 border border-amber-500/70 shrink-0">
                    <CloudRain className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <strong className="text-slate-900 dark:text-white block font-bold truncate">Alertas Clima SMN</strong>
                    <span className="text-[11px] text-slate-600 dark:text-gray-400 block truncate">Viento y sudestada</span>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.weatherAlerts}
                  onChange={() => handleTogglePref('weatherAlerts')}
                  className="w-4 h-4 accent-amber-500 rounded cursor-pointer shrink-0"
                />
              </label>

              <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-[#07122c] border border-indigo-300 dark:border-indigo-500/30 cursor-pointer">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="p-1.5 rounded-lg bg-indigo-100 dark:bg-indigo-600/30 text-indigo-600 dark:text-indigo-300 border border-indigo-500/70 shrink-0">
                    <ShieldAlert className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <strong className="text-slate-900 dark:text-white block font-bold truncate">Defensa Civil</strong>
                    <span className="text-[11px] text-slate-600 dark:text-gray-400 block truncate">Avisos y servicios</span>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.serviceAlerts}
                  onChange={() => handleTogglePref('serviceAlerts')}
                  className="w-4 h-4 accent-indigo-500 rounded cursor-pointer shrink-0"
                />
              </label>
            </div>
          </div>

          {/* Live Test Buttons using REAL Data */}
          <div className="p-3.5 rounded-2xl bg-gradient-to-r from-white dark:from-[#0d2a6e] to-slate-50 dark:to-[#0a1838] border border-sky-400/70 dark:border-[#37c8ff]/60 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black uppercase text-slate-900 dark:text-white flex items-center gap-1.5">
                <Volume2 className="w-4 h-4 text-sky-700 dark:text-[#37c8ff]" />
                <span>Probar Aviso Real en tu Celular</span>
              </span>
              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-300">
                Solo en este dispositivo
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                disabled={testingType !== null}
                onClick={() => handleSendTestAlert('pharmacy')}
                className="py-2.5 px-3 rounded-xl bg-sky-50 dark:bg-[#0b1d46] hover:bg-sky-100 dark:hover:bg-[#122e7a] disabled:opacity-60 border border-sky-400 dark:border-cyan-400 text-sky-800 dark:text-cyan-200 font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition"
              >
                <Pill className="w-3.5 h-3.5 shrink-0" />
                <span>{testingType === 'pharmacy' ? 'Enviando…' : 'Probar Turno Hoy'}</span>
              </button>

              <button
                type="button"
                disabled={testingType !== null}
                onClick={() => handleSendTestAlert('weather')}
                className="py-2.5 px-3 rounded-xl bg-amber-50 dark:bg-amber-950/80 hover:bg-amber-100 dark:hover:bg-amber-900 disabled:opacity-60 border border-amber-400 text-amber-800 dark:text-amber-200 font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition"
              >
                <CloudRain className="w-3.5 h-3.5 shrink-0" />
                <span>{testingType === 'weather' ? 'Enviando…' : 'Probar Clima Real'}</span>
              </button>

              <button
                type="button"
                disabled={testingType !== null}
                onClick={() => handleSendTestAlert('emergency')}
                className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-red-600 to-rose-700 hover:opacity-95 disabled:opacity-60 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition"
              >
                <Ambulance className="w-3.5 h-3.5 shrink-0" />
                <span>{testingType === 'emergency' ? 'Enviando…' : 'Simulacro SOS'}</span>
              </button>
            </div>
          </div>

          {/* Filterable Alert History */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-[#9db6dd]">
                Historial Reciente ({filteredAlerts.length})
              </h4>

              {alerts.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearAllAlerts}
                  className="text-[11px] font-bold text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 flex items-center gap-1 transition"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Limpiar historial</span>
                </button>
              )}
            </div>

            {/* Category Filter Tabs */}
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `Todas (${countByType.all})` },
                  { id: 'pharmacy', label: `Farmacias (${countByType.pharmacy})` },
                  { id: 'weather', label: `Clima (${countByType.weather})` },
                  { id: 'emergency', label: `SOS (${countByType.emergency})` }
                ] as { id: HistoryFilter; label: string }[]
              ).map((tab) => {
                const active = historyFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      playChirp('click');
                      setHistoryFilter(tab.id);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                      active
                        ? 'bg-sky-600 text-white border-sky-600 dark:bg-[#1e5bff] dark:border-[#37c8ff]'
                        : 'bg-white dark:bg-[#07122c] text-slate-600 dark:text-slate-300 border-slate-300 dark:border-[#1e3f8f] hover:border-sky-400'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {filteredAlerts.length === 0 ? (
                <p className="text-xs text-slate-600 dark:text-gray-400 text-center py-4 bg-white/60 dark:bg-[#07122c]/60 rounded-2xl border border-dashed border-slate-300 dark:border-[#1e3f8f]">
                  No hay avisos registrados en esta categoría.
                </p>
              ) : (
                filteredAlerts.map((item) => {
                  const typeIcon =
                    item.type === 'emergency' ? (
                      <Ambulance className="w-4 h-4 text-red-600 dark:text-red-400" />
                    ) : item.type === 'pharmacy' ? (
                      <Pill className="w-4 h-4 text-sky-600 dark:text-cyan-400" />
                    ) : item.type === 'weather' ? (
                      <CloudRain className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    ) : (
                      <Bell className="w-4 h-4 text-indigo-600 dark:text-indigo-300" />
                    );

                  const cardStyle =
                    item.type === 'emergency'
                      ? 'bg-red-50/90 dark:bg-red-950/40 border-red-300 dark:border-red-500/70'
                      : item.type === 'pharmacy'
                      ? 'bg-sky-50/90 dark:bg-cyan-950/40 border-sky-300 dark:border-cyan-500/70'
                      : item.type === 'weather'
                      ? 'bg-amber-50/90 dark:bg-amber-950/35 border-amber-300 dark:border-amber-500/70'
                      : 'bg-white dark:bg-[#07122c] border-slate-300 dark:border-[#1e3f8f]';

                  return (
                    <div
                      key={item.id}
                      className={`p-3 rounded-2xl border flex items-start gap-2.5 text-xs ${cardStyle}`}
                    >
                      <span className="p-1.5 rounded-lg bg-white/80 dark:bg-black/30 shrink-0 mt-0.5">
                        {typeIcon}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <strong className="font-bold text-slate-900 dark:text-white leading-snug">
                            {item.title}
                          </strong>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[10px] text-slate-600 dark:text-gray-400 font-mono whitespace-nowrap">
                              {formatAlertTimestamp(item.timestamp)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDismissAlert(item.id)}
                              className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 text-slate-500 dark:text-slate-400"
                              aria-label="Eliminar aviso del historial"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <p className="text-[11px] leading-snug mt-1 text-slate-700 dark:text-gray-200">
                          {item.body}
                        </p>

                        {/* Quick civic actions per alert type */}
                        <div className="flex flex-wrap items-center gap-2 mt-2">
                          {item.type === 'pharmacy' && onOpenPharmacySection && (
                            <button
                              type="button"
                              onClick={handleNavigateToPharmacies}
                              className="text-[11px] font-bold text-sky-700 dark:text-cyan-300 hover:underline flex items-center gap-1"
                            >
                              <Pill className="w-3 h-3" />
                              <span>Ver farmacias de turno</span>
                            </button>
                          )}
                          {item.type === 'emergency' && (
                            <button
                              type="button"
                              onClick={() => triggerDirectCall('107')}
                              className="text-[11px] font-bold text-red-700 dark:text-red-300 hover:underline flex items-center gap-1"
                            >
                              <Phone className="w-3 h-3" />
                              <span>Llamar SAME 107</span>
                            </button>
                          )}
                          {item.type === 'weather' && (
                            <button
                              type="button"
                              onClick={() => triggerDirectCall('103')}
                              className="text-[11px] font-bold text-amber-800 dark:text-amber-300 hover:underline flex items-center gap-1"
                            >
                              <Phone className="w-3 h-3" />
                              <span>Defensa Civil 103</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-[#1e3f8f]/70 bg-white/85 dark:bg-[#08173d]/90 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-slate-100 dark:bg-[#0a1838] hover:bg-sky-100 dark:hover:bg-[#122e7a] border border-slate-300 dark:border-gray-600 text-slate-900 dark:text-white font-bold text-xs active:scale-95 transition"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
