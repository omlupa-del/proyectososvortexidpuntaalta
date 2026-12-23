import React, { useEffect, useState } from 'react';
import {
  Bell,
  Compass,
  Play,
  Plus,
  Radio,
  Sun,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { playChirp } from '../utils/callHandler';
import { Coordinates, ResolvedPlaceInfo } from '../utils/geo';
import { LiveWeatherReport } from '../utils/weatherService';
import {
  MAX_WATCHED_DESTINATIONS,
  ROUTE_RESUME_MIN_GAP_MS,
  ROUTE_SENTINEL_EVENT,
  RouteAlertLevel,
  RouteSentinelState,
  addWatchedDestination,
  disableRouteSentinel,
  enableRouteSentinelWithPermission,
  loadRouteSentinelState,
  normalizeRouteLocationKey,
  removeWatchedDestination,
  runRouteSentinelCheck,
  runRouteSentinelTest,
  stopRouteSentinelVoice,
  updateRouteSentinelState
} from '../utils/routeWeatherMonitor';

interface RouteWeatherSentinelCardProps {
  deviceCoords: Coordinates | null;
  devicePlace: ResolvedPlaceInfo | null;
  manualOrigin: { coords: Coordinates; place: ResolvedPlaceInfo } | null;
  manualWeather: LiveWeatherReport | null;
}

const LEVEL_DOT_CLASS: Record<RouteAlertLevel, string> = {
  verde: 'bg-emerald-500',
  amarilla: 'bg-amber-400',
  naranja: 'bg-orange-500',
  roja: 'bg-red-600'
};

const LEVEL_TEXT_LABEL: Record<RouteAlertLevel, string> = {
  verde: 'Verde',
  amarilla: 'Amarilla',
  naranja: 'Naranja',
  roja: 'Roja'
};

function formatCheckTime(ts: number | null): string {
  if (!ts) return '';
  try {
    return new Intl.DateTimeFormat('es-AR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

/**
 * Always-mounted headless watcher + Screen Wake Lock manager for Route Weather Sentinel.
 * Keeps checking real GPS corridor transitions even when Modo Viajero is collapsed.
 */
export const useRouteWeatherSentinel = (
  deviceCoords: Coordinates | null,
  devicePlace: ResolvedPlaceInfo | null
) => {
  const [sentinelState, setSentinelState] = useState<RouteSentinelState>(() =>
    loadRouteSentinelState()
  );
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);

  // Sync across tabs/components
  useEffect(() => {
    const onChange = (ev: Event) => {
      const detail = (ev as CustomEvent<RouteSentinelState>).detail;
      setSentinelState(detail || loadRouteSentinelState());
    };
    window.addEventListener(ROUTE_SENTINEL_EVENT, onChange);
    return () => window.removeEventListener(ROUTE_SENTINEL_EVENT, onChange);
  }, []);

  // GPS movement check (>= 12 km)
  useEffect(() => {
    if (!sentinelState.enabled || !deviceCoords) return;
    void runRouteSentinelCheck({
      coords: deviceCoords,
      placeLabel: devicePlace?.displayLabel,
      locality: devicePlace?.locality,
      province: devicePlace?.state
    });
  }, [
    sentinelState.enabled,
    deviceCoords?.lat,
    deviceCoords?.lng,
    devicePlace?.locality,
    devicePlace?.state
  ]);

  // Periodic road check (every 15 min) + wake/reconnect check
  useEffect(() => {
    if (!sentinelState.enabled) return;
    const runCheck = (minGapOverrideMs?: number) => {
      void runRouteSentinelCheck({
        coords: deviceCoords,
        placeLabel: devicePlace?.displayLabel,
        locality: devicePlace?.locality,
        province: devicePlace?.state,
        minGapOverrideMs
      });
    };

    const interval = setInterval(() => runCheck(), 2 * 60 * 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        runCheck(ROUTE_RESUME_MIN_GAP_MS);
      }
    };
    const onOnline = () => runCheck(60 * 1000);

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [
    sentinelState.enabled,
    deviceCoords?.lat,
    deviceCoords?.lng,
    devicePlace?.displayLabel,
    devicePlace?.locality,
    devicePlace?.state
  ]);

  // Screen Wake Lock API (keeps screen gently awake on highway dashboard when opted in)
  useEffect(() => {
    if (
      !sentinelState.enabled ||
      !sentinelState.keepAwake ||
      typeof navigator === 'undefined' ||
      !('wakeLock' in navigator)
    ) {
      setWakeLockActive(false);
      return;
    }

    let released = false;
    let lock: WakeLockSentinel | null = null;

    const acquire = async () => {
      if (released || document.visibilityState !== 'visible') return;
      try {
        lock = await navigator.wakeLock.request('screen');
        setWakeLockActive(true);
        lock.addEventListener('release', () => {
          if (!released) setWakeLockActive(false);
        });
      } catch {
        setWakeLockActive(false);
      }
    };

    void acquire();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void acquire();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      released = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (lock) {
        void lock.release().catch(() => {});
      }
      setWakeLockActive(false);
    };
  }, [sentinelState.enabled, sentinelState.keepAwake]);

  return { sentinelState, wakeLockActive };
};

export const RouteWeatherSentinelCard: React.FC<
  RouteWeatherSentinelCardProps & {
    sentinelState: RouteSentinelState;
    wakeLockActive: boolean;
  }
> = ({
  deviceCoords,
  devicePlace,
  manualOrigin,
  manualWeather,
  sentinelState,
  wakeLockActive
}) => {
  const [busy, setBusy] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string>('');

  const manualSlug = manualOrigin
    ? normalizeRouteLocationKey(manualOrigin.place.locality || manualOrigin.place.displayLabel)
    : '';
  const isManualWatched = Boolean(
    manualSlug && sentinelState.watchedDestinations.some((d) => d.id === manualSlug)
  );
  const manualLabel = manualOrigin
    ? manualOrigin.place.locality || manualOrigin.place.displayLabel
    : '';

  const showTempFeedback = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3600);
  };

  const handleToggleEnabled = async () => {
    playChirp('click');
    if (sentinelState.enabled) {
      disableRouteSentinel();
      showTempFeedback('Copiloto de Ruta pausado.');
      return;
    }
    setBusy(true);
    try {
      await enableRouteSentinelWithPermission();
      await runRouteSentinelCheck({
        coords: deviceCoords,
        placeLabel: devicePlace?.displayLabel,
        locality: devicePlace?.locality,
        province: devicePlace?.state,
        force: true,
        isInitialActivation: true
      });
      playChirp('success');
      showTempFeedback('¡Copiloto de Ruta activo! Te avisa al cambiar de zona o ante Alerta Roja.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleVoice = () => {
    playChirp('click');
    const next = updateRouteSentinelState((prev) => ({
      ...prev,
      voiceEnabled: !prev.voiceEnabled
    }));
    if (!next.voiceEnabled) stopRouteSentinelVoice();
    showTempFeedback(next.voiceEnabled ? 'Voz en ruta activada.' : 'Voz en ruta silenciada.');
  };

  const handleToggleWakeLock = () => {
    playChirp('click');
    const next = updateRouteSentinelState((prev) => ({
      ...prev,
      keepAwake: !prev.keepAwake
    }));
    showTempFeedback(
      next.keepAwake ? 'Pantalla activa en ruta habilitada.' : 'Pantalla en ahorro normal.'
    );
  };

  const handleWatchCurrentDestination = async () => {
    if (!manualOrigin) return;
    if (!sentinelState.enabled) {
      await enableRouteSentinelWithPermission();
    }
    playChirp('success');
    const display =
      [manualOrigin.place.locality, manualOrigin.place.state].filter(Boolean).join(', ') ||
      manualOrigin.place.displayLabel;
    addWatchedDestination({
      label: display,
      locality: manualOrigin.place.locality,
      province: manualOrigin.place.state,
      lat: manualOrigin.coords.lat,
      lng: manualOrigin.coords.lng,
      lastLevel: manualWeather?.alertLevel,
      lastPeakLevel: manualWeather?.smnOfficialStatus?.todayPeakLevel ?? manualWeather?.alertLevel,
      lastHeadline: manualWeather?.smnOfficialStatus?.headline,
      lastGustKmh: manualWeather?.windGusts ?? undefined
    });
    showTempFeedback(`Siguiendo alertas de ${manualLabel}.`);
  };

  const handleTest = async () => {
    playChirp('click');
    await runRouteSentinelTest(devicePlace?.locality || undefined, manualLabel || undefined);
    showTempFeedback('Reproduciendo aviso de prueba…');
  };

  if (!sentinelState.enabled) {
    return (
      <div className="rounded-xl border border-sky-300/80 dark:border-cyan-500/35 bg-sky-50/80 dark:bg-[#07183c]/85 p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-sky-600/15 dark:bg-cyan-500/20 text-sky-700 dark:text-cyan-300 shrink-0">
            <Radio className="w-4.5 h-4.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white leading-tight">
              Copiloto de Ruta · Avisos en viaje
            </p>
            <p className="text-[11px] text-slate-600 dark:text-sky-200/85 leading-snug mt-0.5">
              Avisa con tono, notificación y voz manos libres si cambia la alerta oficial del SMN al pasar de localidad o provincia.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {manualOrigin && !isManualWatched && sentinelState.watchedDestinations.length < MAX_WATCHED_DESTINATIONS && (
            <button
              type="button"
              onClick={handleWatchCurrentDestination}
              className="min-h-[44px] px-3.5 rounded-xl border border-amber-400 dark:border-amber-500/70 bg-amber-100/95 dark:bg-amber-950/70 text-amber-950 dark:text-amber-100 font-black text-xs inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Vigilar {manualLabel}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleToggleEnabled}
            disabled={busy}
            className="min-h-[44px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-cyan-500 dark:hover:bg-cyan-400 text-white dark:text-slate-950 font-black text-xs inline-flex items-center justify-center gap-1.5 shrink-0 transition cursor-pointer disabled:opacity-60"
          >
            <Bell className="w-4 h-4" aria-hidden="true" />
            <span>{busy ? 'Activando…' : 'Activar ruta'}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-emerald-400/70 dark:border-emerald-500/45 bg-emerald-50/75 dark:bg-[#051d2e]/85 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-black text-emerald-950 dark:text-emerald-100 leading-tight truncate">
              Copiloto de Ruta activo
              {sentinelState.lastLocationLabel ? ` · GPS: ${sentinelState.lastLocationLabel}` : ''}
            </p>
            <p className="text-[11px] text-emerald-900/80 dark:text-emerald-200/80 leading-snug">
              {sentinelState.lastAlertLevel ? (
                <>
                  <span
                    className={`inline-block w-2 h-2 rounded-full mr-1 align-middle ${LEVEL_DOT_CLASS[sentinelState.lastAlertLevel]}`}
                  />
                  GPS SMN {LEVEL_TEXT_LABEL[sentinelState.lastAlertLevel]}
                  {sentinelState.lastCheckedAt ? ` · ${formatCheckTime(sentinelState.lastCheckedAt)} hs` : ''}
                </>
              ) : (
                'Esperando señal GPS para vigilar cada localidad de tu recorrido.'
              )}
              {manualLabel &&
              sentinelState.lastLocationLabel &&
              normalizeRouteLocationKey(manualLabel) !== normalizeRouteLocationKey(sentinelState.lastLocationLabel)
                ? ` · Consultando: ${manualLabel}`
                : ''}
              {wakeLockActive ? ' · pantalla activa' : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggleEnabled}
          className="min-h-[38px] px-3 rounded-lg border border-emerald-400/70 dark:border-emerald-500/40 bg-white/80 dark:bg-slate-900/60 text-emerald-950 dark:text-emerald-100 text-[11px] font-bold hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition cursor-pointer shrink-0"
        >
          Pausar
        </button>
      </div>

      {/* Quick controls */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={handleToggleVoice}
          className={`min-h-[38px] px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
            sentinelState.voiceEnabled
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-white/75 dark:bg-slate-900/50 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600'
          }`}
          title="Leer alerta oficial en voz alta al entrar a una nueva zona"
        >
          {sentinelState.voiceEnabled ? (
            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>{sentinelState.voiceEnabled ? 'Voz en ruta' : 'Sin voz'}</span>
        </button>

        {typeof navigator !== 'undefined' && 'wakeLock' in navigator && (
          <button
            type="button"
            onClick={handleToggleWakeLock}
            className={`min-h-[38px] px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
              sentinelState.keepAwake
                ? 'bg-sky-600 text-white border-sky-600'
                : 'bg-white/75 dark:bg-slate-900/50 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600'
            }`}
            title="Evita que la pantalla se apague mientras tenés la app abierta en el tablero"
          >
            <Sun className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Pantalla activa</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleTest}
          className="min-h-[38px] px-2.5 rounded-lg border border-sky-400/70 dark:border-cyan-500/45 bg-white/80 dark:bg-slate-900/60 text-sky-900 dark:text-cyan-200 text-[11px] font-bold inline-flex items-center gap-1.5 hover:bg-sky-50 dark:hover:bg-sky-900/40 transition cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Probar aviso</span>
        </button>

        {manualOrigin && !isManualWatched && sentinelState.watchedDestinations.length < MAX_WATCHED_DESTINATIONS && (
          <button
            type="button"
            onClick={handleWatchCurrentDestination}
            className="min-h-[38px] px-2.5 rounded-lg border border-amber-400 dark:border-amber-500/60 bg-amber-100/90 dark:bg-amber-950/60 text-amber-950 dark:text-amber-100 text-[11px] font-bold inline-flex items-center gap-1 hover:bg-amber-200/80 dark:hover:bg-amber-900/60 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Vigilar {manualLabel}</span>
          </button>
        )}

        {manualOrigin && isManualWatched && (
          <span className="min-h-[38px] px-2.5 rounded-lg border border-emerald-400/70 dark:border-emerald-500/50 bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 text-[11px] font-bold inline-flex items-center gap-1">
            <Bell className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Vigilando {manualLabel}</span>
          </span>
        )}

        {manualOrigin && !isManualWatched && sentinelState.watchedDestinations.length >= MAX_WATCHED_DESTINATIONS && (
          <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
            Máx. 3 destinos vigilados (quitá uno con ×)
          </span>
        )}
      </div>

      {/* Saved destinations chips */}
      {sentinelState.watchedDestinations.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-emerald-900/75 dark:text-emerald-200/75 mr-0.5">
            <Compass className="w-3 h-3" aria-hidden="true" />
            Destinos:
          </span>
          {sentinelState.watchedDestinations.map((dest) => {
            const isRedActive = dest.lastLevel === 'roja';
            const isRedToday = !isRedActive && dest.lastPeakLevel === 'roja';
            return (
              <span
                key={dest.id}
                className={`inline-flex items-center gap-1.5 pl-2 pr-1 py-1 rounded-full text-[11px] font-semibold border ${
                  isRedActive || isRedToday
                    ? 'bg-red-600/15 dark:bg-red-950/75 border-red-500 text-red-950 dark:text-red-50'
                    : 'bg-white/85 dark:bg-slate-900/70 border-emerald-300/80 dark:border-emerald-500/35 text-slate-800 dark:text-slate-100'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isRedActive || isRedToday
                      ? 'bg-red-600 animate-pulse'
                      : dest.lastLevel
                        ? LEVEL_DOT_CLASS[dest.lastLevel]
                        : 'bg-slate-400'
                  }`}
                />
                <span className="truncate max-w-[140px]">
                  {dest.locality || dest.label}
                  {isRedActive ? ' · ROJA' : isRedToday ? ' · Roja hoy' : ''}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    playChirp('click');
                    removeWatchedDestination(dest.id);
                  }}
                  aria-label={`Dejar de vigilar ${dest.label}`}
                  className="p-0.5 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 cursor-pointer"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </span>
            );
          })}
        </div>
      )}

      {(() => {
        if (feedback) {
          return (
            <p className="text-[11px] font-semibold text-emerald-950 dark:text-emerald-100/95 leading-snug">
              {feedback}
            </p>
          );
        }
        const rawMsg = sentinelState.lastEventMessage;
        if (!rawMsg) return null;
        const gpsIsNowVerde =
          sentinelState.lastAlertLevel === 'verde' && sentinelState.lastPeakLevel !== 'roja';
        const isStaleActiveMsgForCurrentGps =
          gpsIsNowVerde &&
          Boolean(sentinelState.lastLocationLabel) &&
          rawMsg.toLowerCase().includes(sentinelState.lastLocationLabel.toLowerCase()) &&
          /activa|cambi[oó]\s+a|prevista\s+hoy/i.test(rawMsg);
        if (isStaleActiveMsgForCurrentGps) {
          return null;
        }
        const when = sentinelState.lastEventAt ? ` (${formatCheckTime(sentinelState.lastEventAt)} hs)` : '';
        return (
          <p className="text-[11px] font-semibold text-emerald-950 dark:text-emerald-100/95 leading-snug">
            Último aviso{when}: {rawMsg}
          </p>
        );
      })()}
    </div>
  );
};
