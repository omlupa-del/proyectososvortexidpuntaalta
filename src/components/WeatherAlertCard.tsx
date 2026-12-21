/**
 * @module WEATHER_CORE (ENCAPSULATED / PROTECTED)
 * Isolated UI card for live weather & SMN alerts across Punta Alta and any
 * traveling location in Argentina. Do NOT modify during unrelated changes.
 */
import React, { useState, useEffect } from 'react';
import {
  Wind,
  AlertTriangle,
  ExternalLink,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Sun,
  Cloud,
  Thermometer,
  Phone,
  Flame,
  Droplets,
  AlertOctagon,
  Siren,
  MapPin,
  Volume2,
  VolumeX,
  Bell,
  BellOff
} from 'lucide-react';
import {
  getLiveWeatherReport,
  LiveWeatherReport,
  WeatherTargetLocation
} from '../utils/weatherService';
import {
  Coordinates,
  isVerifiedEmergencyCoords,
  isCoarseLocation,
  isWithinPuntaAltaArea
} from '../utils/geo';
import { triggerDirectCall, playChirp } from '../utils/callHandler';
import { LocalityAlertMap } from './LocalityAlertMap';
import {
  WeatherAlarmLevel,
  isWeatherAlarmEnabled,
  setWeatherAlarmEnabled,
  hasPlayedWeatherAlarmForKey,
  markWeatherAlarmPlayedForKey,
  playWeatherAlarm,
  stopWeatherAlarm,
  getWeatherAlarmLabel
} from '../utils/weatherAlarm';

interface WeatherAlertCardProps {
  deviceCoords?: Coordinates | null;
  travelerTarget?: WeatherTargetLocation | null;
  onClearTravelerTarget?: () => void;
}

export const WeatherAlertCard: React.FC<WeatherAlertCardProps> = ({
  deviceCoords = null,
  travelerTarget = null,
  onClearTravelerTarget
}) => {
  const [report, setReport] = useState<LiveWeatherReport | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [expanded, setExpanded] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [preferHomePuntaAlta, setPreferHomePuntaAlta] = useState<boolean>(false);
  const [alarmEnabled, setAlarmEnabled] = useState<boolean>(() => isWeatherAlarmEnabled());
  const [alarmPlayingLevel, setAlarmPlayingLevel] = useState<WeatherAlarmLevel | null>(null);
  const [alarmNeedsTap, setAlarmNeedsTap] = useState<boolean>(false);

  const accurateOutsideCoords =
    deviceCoords &&
    isVerifiedEmergencyCoords(deviceCoords) &&
    !isCoarseLocation(deviceCoords) &&
    !isWithinPuntaAltaArea(deviceCoords)
      ? deviceCoords
      : null;

  const detectedTravelTarget: WeatherTargetLocation | null = travelerTarget
    ? travelerTarget
    : accurateOutsideCoords
      ? {
          lat: accurateOutsideCoords.lat,
          lng: accurateOutsideCoords.lng,
          label: accurateOutsideCoords.label || undefined,
          source: 'gps'
        }
      : null;

  const activeTarget: WeatherTargetLocation | null = preferHomePuntaAlta ? null : detectedTravelTarget;
  const targetKey = activeTarget
    ? `${activeTarget.lat.toFixed(2)},${activeTarget.lng.toFixed(2)},${activeTarget.label || ''}`
    : 'punta-alta';

  // Reset manual Punta Alta override automatically whenever user chooses a new destination in Modo Viajero
  useEffect(() => {
    if (travelerTarget) {
      setPreferHomePuntaAlta(false);
    }
  }, [travelerTarget?.lat, travelerTarget?.lng, travelerTarget?.label]);

  const loadData = async (force = false) => {
    if (force) setRefreshing(true);
    try {
      const data = await getLiveWeatherReport(force, activeTarget);
      setReport(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData(false);

    const handleCustomUpdate = () => {
      loadData(true);
    };

    window.addEventListener('vortex_weather_updated', handleCustomUpdate);

    // Auto-refresh every 10 minutes
    const interval = setInterval(() => {
      loadData(true);
    }, 10 * 60 * 1000);

    return () => {
      window.removeEventListener('vortex_weather_updated', handleCustomUpdate);
      clearInterval(interval);
    };
  }, [targetKey]);

  const handleManualRefresh = () => {
    playChirp('click');
    loadData(true);
  };

  const handleToggleExpanded = () => {
    playChirp('click');
    setExpanded((prev) => !prev);
  };

  const handleSwitchScope = () => {
    playChirp('click');
    if (!preferHomePuntaAlta && travelerTarget && !accurateOutsideCoords && onClearTravelerTarget) {
      onClearTravelerTarget();
      return;
    }
    setPreferHomePuntaAlta((prev) => !prev);
  };

  // Stop any active siren on unmount
  useEffect(() => {
    return () => {
      stopWeatherAlarm();
    };
  }, []);

  // Automatically sound the alarm once per session when an active Yellow/Orange/Red alert is loaded
  useEffect(() => {
    if (!report || !report.isLive) return;
    const lvl = report.alertLevel;
    if (lvl === 'verde') {
      setAlarmNeedsTap(false);
      return;
    }
    if (!alarmEnabled) {
      setAlarmNeedsTap(false);
      return;
    }

    const alertKey = `${report.locationLabel || 'punta-alta'}|${lvl}`;
    if (hasPlayedWeatherAlarmForKey(alertKey)) return;

    const started = playWeatherAlarm(lvl, {
      onStart: () => {
        setAlarmPlayingLevel(lvl);
        setAlarmNeedsTap(false);
        markWeatherAlarmPlayedForKey(alertKey);
      },
      onEnd: () => {
        setAlarmPlayingLevel(null);
      }
    });

    if (!started) {
      setAlarmNeedsTap(true);
      // Try again seamlessly on the subscriber's very first tap anywhere on screen
      const unlockOnGesture = () => {
        if (!isWeatherAlarmEnabled() || hasPlayedWeatherAlarmForKey(alertKey)) {
          window.removeEventListener('pointerdown', unlockOnGesture);
          return;
        }
        playWeatherAlarm(lvl, {
          onStart: () => {
            setAlarmPlayingLevel(lvl);
            setAlarmNeedsTap(false);
            markWeatherAlarmPlayedForKey(alertKey);
          },
          onEnd: () => setAlarmPlayingLevel(null)
        });
        window.removeEventListener('pointerdown', unlockOnGesture);
      };
      window.addEventListener('pointerdown', unlockOnGesture, { once: true, passive: true });
      return () => {
        window.removeEventListener('pointerdown', unlockOnGesture);
      };
    }
  }, [report?.alertLevel, report?.locationLabel, report?.isLive, alarmEnabled]);

  const handleToggleAlarmEnabled = () => {
    const next = !alarmEnabled;
    setAlarmEnabled(next);
    setWeatherAlarmEnabled(next);
    if (!next) {
      stopWeatherAlarm();
      setAlarmPlayingLevel(null);
      setAlarmNeedsTap(false);
    } else {
      playChirp('click');
    }
  };

  const handlePlayOrStopAlarm = (level: WeatherAlarmLevel) => {
    if (alarmPlayingLevel) {
      stopWeatherAlarm();
      setAlarmPlayingLevel(null);
      return;
    }
    setAlarmNeedsTap(false);
    playWeatherAlarm(level, {
      onStart: () => {
        setAlarmPlayingLevel(level);
        if (report?.isLive && report.alertLevel === level) {
          markWeatherAlarmPlayedForKey(`${report.locationLabel || 'punta-alta'}|${level}`);
        }
      },
      onEnd: () => setAlarmPlayingLevel(null)
    });
  };

  if (!report && loading) {
    return (
      <div className="my-5 rounded-3xl border border-sky-300 dark:border-cyan-500/30 bg-white dark:bg-[#071738] p-6 text-sm text-slate-600 dark:text-[#9db6dd] flex items-center justify-center gap-2.5 shadow-sm">
        <RefreshCw className="w-4 h-4 text-sky-600 dark:text-cyan-400 animate-spin" />
        <span>
          Consultando estación meteorológica en vivo
          {activeTarget?.label ? ` para ${activeTarget.label}` : ' para Punta Alta'}...
        </span>
      </div>
    );
  }

  const currentReport: LiveWeatherReport = report || {
    temperature: null,
    apparentTemperature: null,
    humidity: null,
    windSpeed: null,
    windGusts: null,
    windDirection: 0,
    windDirectionText: '—',
    precipitation: 0,
    precipitationProbability: null,
    pressureHpa: null,
    weatherCode: 0,
    conditionText: 'Sin conexión con estación meteorológica',
    isDay: true,
    alertLevel: 'verde',
    alertTitle: 'SIN CONEXIÓN METEOROLÓGICA EN VIVO',
    alertDetail: 'No se pudo obtener una lectura real desde la estación meteorológica en este momento.',
    recommendations: [
      'Presioná "Actualizar" para reintentar la conexión con el SMN.',
      'Verificá el mapa oficial del SMN en smn.gob.ar/alertas.'
    ],
    lastUpdated: 'Sin señal',
    locationLabel: activeTarget?.label || 'Punta Alta',
    isTravelingLocation: Boolean(activeTarget),
    isLive: false,
    source: 'Estación sin respuesta temporal',
    smnUrl: 'https://www.smn.gob.ar/alertas',
    defensaCivilPhone: '103',
    bomberosPhone: '100'
  };

  const displayPlace = currentReport.locationLabel || 'Punta Alta';
  const isTravelingView = Boolean(currentReport.isTravelingLocation);
  const hasVerifiedHomeGps = Boolean(
    deviceCoords &&
      isVerifiedEmergencyCoords(deviceCoords) &&
      !isCoarseLocation(deviceCoords) &&
      isWithinPuntaAltaArea(deviceCoords) &&
      !isTravelingView
  );

  const isGreen = currentReport.alertLevel === 'verde';
  const isYellow = currentReport.alertLevel === 'amarilla';
  const isOrange = currentReport.alertLevel === 'naranja';
  const isRed = currentReport.alertLevel === 'roja';

  const statusLabel =
    currentReport.alertLevel === 'verde'
      ? 'Alerta Verde · Estable'
      : currentReport.alertLevel === 'amarilla'
        ? 'Alerta Amarilla'
        : currentReport.alertLevel === 'naranja'
          ? 'Alerta Naranja'
          : 'Alerta Roja';

  const alertTextColorClass = isRed
    ? 'text-red-700 dark:text-red-400'
    : isOrange
      ? 'text-orange-700 dark:text-orange-400'
      : isYellow
        ? 'text-amber-700 dark:text-yellow-300'
        : 'text-emerald-700 dark:text-emerald-400';

  return (
    <section
      aria-label={`Meteorología en vivo ${displayPlace}`}
      className={`my-5 w-full rounded-3xl overflow-hidden border-2 transition-colors shadow-md dark:shadow-xl ${
        isRed
          ? 'border-red-500 bg-gradient-to-b from-red-50 via-rose-50 to-white dark:from-[#2c0505] dark:via-[#1a0505] dark:to-[#070b1a] dark:shadow-red-950/80'
          : isOrange
            ? 'border-orange-500 bg-gradient-to-b from-orange-50 via-amber-50 to-white dark:from-[#291304] dark:via-[#1a0c02] dark:to-[#07122c] dark:shadow-orange-950/70'
            : isYellow
              ? 'border-yellow-500/80 bg-gradient-to-b from-yellow-50 via-amber-50/70 to-white dark:from-[#241c05] dark:via-[#141003] dark:to-[#07122c] dark:shadow-yellow-950/60'
              : 'border-emerald-400/80 dark:border-emerald-500/55 bg-gradient-to-b from-emerald-50/70 via-white to-white dark:from-[#06221b] dark:via-[#071738] dark:to-[#07122c] dark:shadow-emerald-950/40'
      } p-4 sm:p-6 text-slate-900 dark:text-white`}
    >
      {/* Hero Alert Header + Integrated Color-Coded Locality Map */}
      <div className="max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-[1.02fr_1fr] gap-4 lg:gap-6 items-center">
        <div className="relative flex flex-col items-center lg:items-start text-center lg:text-left gap-2">
          <div className="w-full flex items-center justify-center lg:justify-between gap-2">
            <div
              className={`relative w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center shrink-0 border-2 shadow-md ${
                isRed
                  ? 'bg-red-600 dark:bg-red-600 border-red-300 text-white'
                  : isOrange
                    ? 'bg-orange-500 dark:bg-orange-500 border-orange-200 text-slate-950'
                    : isYellow
                      ? 'bg-amber-400 dark:bg-amber-400 border-amber-200 text-slate-950'
                      : 'bg-emerald-100 dark:bg-emerald-950/80 border-emerald-500 text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {isRed ? (
                <Siren className="w-6 h-6 sm:w-7 sm:h-7 relative z-10" />
              ) : isOrange ? (
                <Flame className="w-6 h-6 sm:w-7 sm:h-7 relative z-10" />
              ) : isYellow ? (
                <AlertTriangle className="w-6 h-6 sm:w-7 sm:h-7 relative z-10" />
              ) : (
                <ShieldCheck className="w-6 h-6 sm:w-7 sm:h-7 relative z-10" />
              )}
            </div>

            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100/90 dark:bg-white/10 hover:bg-slate-200/80 dark:hover:bg-white/15 border border-slate-200 dark:border-white/15 text-sky-700 dark:text-cyan-300 hover:text-slate-950 dark:hover:text-white text-xs font-bold inline-flex items-center gap-1.5 transition disabled:opacity-50"
              title="Actualizar datos en vivo ahora"
              aria-label="Actualizar datos meteorológicos"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Actualizar</span>
            </button>
          </div>

          <div className="space-y-1.5 w-full">
            <div className="flex items-center justify-center lg:justify-start gap-2 flex-wrap">
            <h2 className="text-sm sm:text-base font-black uppercase tracking-wider text-sky-800 dark:text-cyan-300">
              Meteorología en Vivo · {displayPlace}
            </h2>
            {!isGreen && (
              <button
                type="button"
                onClick={handleToggleExpanded}
                aria-expanded={expanded}
                aria-controls="weather-event-details"
                aria-label={`${expanded ? 'Ocultar' : 'Ver'} explicación del evento climático: ${statusLabel}`}
                title={expanded ? 'Ocultar explicación del evento' : 'Pulsá para ver la explicación del evento climático'}
                className={`relative inline-flex items-center justify-center w-8 h-8 rounded-xl shrink-0 border shadow-sm cursor-pointer transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 ${
                  isRed
                    ? 'bg-red-600 border-red-400 text-white animate-weather-vibrate'
                    : isOrange
                      ? 'bg-orange-500 border-orange-300 text-slate-950 animate-weather-vibrate'
                      : 'bg-amber-400 border-amber-300 text-slate-950 animate-weather-vibrate'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 rounded-xl animate-weather-beacon ${
                    isRed
                      ? 'bg-red-500/65'
                      : isOrange
                        ? 'bg-orange-400/60'
                        : 'bg-amber-400/55'
                  }`}
                />
                {isRed ? (
                  <AlertOctagon className="w-4 h-4 relative z-10" />
                ) : (
                  <AlertTriangle className="w-4 h-4 relative z-10" />
                )}
              </button>
            )}
            <span aria-hidden="true" className="text-slate-400 dark:text-slate-500 text-xs font-bold">·</span>
            <span
              className={`text-xs font-bold ${
                isRed
                  ? 'text-red-700 dark:text-red-300 font-black'
                  : isOrange
                    ? 'text-orange-700 dark:text-orange-300 font-black'
                    : isYellow
                      ? 'text-amber-700 dark:text-amber-300 font-black'
                      : 'text-emerald-700 dark:text-emerald-300 font-bold'
              }`}
            >
              {statusLabel}
            </span>
            {currentReport.isLive && currentReport.lastUpdated && (
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                · {currentReport.stationId ? `${currentReport.stationId} ` : ''}{currentReport.lastUpdated} hs
              </span>
            )}
          </div>

          {detectedTravelTarget && (
            <div className="flex items-center justify-center lg:justify-start pt-0.5">
              <button
                type="button"
                onClick={handleSwitchScope}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-100/90 dark:bg-cyan-500/15 hover:bg-sky-200/80 dark:hover:bg-cyan-500/25 border border-sky-300 dark:border-cyan-400/40 text-[11px] font-bold text-sky-900 dark:text-cyan-200 transition"
              >
                <MapPin className="w-3 h-3 shrink-0" />
                <span>
                  {preferHomePuntaAlta
                    ? `Viendo Punta Alta · Volver a ${detectedTravelTarget.label || 'ubicación de viaje'}`
                    : `${detectedTravelTarget.source === 'gps' ? 'GPS en viaje activo' : 'Destino Modo Viajero'} · Ver Punta Alta`}
                </span>
              </button>
            </div>
          )}

          <h3 className={`text-lg sm:text-2xl font-black font-heading leading-tight text-balance ${alertTextColorClass}`}>
            {currentReport.alertTitle}
          </h3>
          {currentReport.smnOfficialStatus?.matched && currentReport.smnOfficialStatus.headline && (
            <p className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 text-balance">
              {currentReport.smnOfficialStatus.headline}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-2 gap-y-1 text-[11px] font-semibold text-slate-600 dark:text-[#9db6dd]">
            {hasVerifiedHomeGps && (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-bold">
                <MapPin className="w-3 h-3 shrink-0" />
                <span>GPS en Punta Alta</span>
              </span>
            )}
            {currentReport.smnOfficialStatus?.feedReachable && (
              <span>
                {hasVerifiedHomeGps ? '· ' : ''}
                {currentReport.smnOfficialStatus.matched
                  ? currentReport.smnOfficialStatus.isScheduledLaterToday
                    ? 'Aviso SMN previsto para hoy'
                    : 'Mapa SMN vigente ahora'
                  : 'Sin alertas SMN vigentes para tu zona'}
              </span>
            )}
            {currentReport.smnOfficialStatus?.todayPeakLevel &&
              currentReport.smnOfficialStatus.todayPeakLevel !== currentReport.alertLevel && (
                <span className="font-black text-red-700 dark:text-red-300">
                  · Mapa SMN Hoy:{' '}
                  {currentReport.smnOfficialStatus.todayPeakLevel === 'roja'
                    ? '🔴 Roja'
                    : currentReport.smnOfficialStatus.todayPeakLevel === 'naranja'
                      ? '🟠 Naranja'
                      : '🟡 Amarilla'}
                </span>
              )}
            {currentReport.smnOfficialStatus?.upcomingNote && (
              <span className="font-bold text-amber-800 dark:text-amber-300">
                · {currentReport.smnOfficialStatus.upcomingNote}
              </span>
            )}
          </div>
          </div>
        </div>

        <LocalityAlertMap
          lat={currentReport.targetLat ?? activeTarget?.lat ?? null}
          lon={currentReport.targetLon ?? activeTarget?.lng ?? null}
          localityName={displayPlace}
          provinceName={currentReport.provinceLabel || activeTarget?.province}
          alertLevel={currentReport.alertLevel}
          todayPeakLevel={currentReport.smnOfficialStatus?.todayPeakLevel ?? null}
          smnUrl={currentReport.smnUrl}
          isLive={currentReport.isLive}
          onInspectDetails={handleToggleExpanded}
        />
      </div>

      {/* Active Alert Acoustic Alarm / Siren Control Bar (shown only during Amarilla, Naranja, or Roja alerts) */}
      {!isGreen && (
        <div
          className={`mt-4 max-w-4xl mx-auto rounded-2xl border-2 p-3 sm:p-3.5 flex flex-col sm:flex-row items-center justify-between gap-2.5 shadow-sm ${
            isRed
              ? 'bg-red-600/15 dark:bg-red-950/75 border-red-500 text-red-950 dark:text-red-50'
              : isOrange
                ? 'bg-orange-500/15 dark:bg-orange-950/70 border-orange-500 text-orange-950 dark:text-orange-50'
                : 'bg-yellow-400/20 dark:bg-yellow-950/65 border-yellow-500 text-amber-950 dark:text-yellow-50'
          }`}
        >
          <div className="flex items-center gap-2.5 text-center sm:text-left">
            <span
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isRed
                  ? 'bg-red-600 text-white'
                  : isOrange
                    ? 'bg-orange-500 text-slate-950'
                    : 'bg-yellow-400 text-slate-950'
              } ${alarmPlayingLevel || alarmNeedsTap ? 'animate-pulse' : ''}`}
            >
              <Siren className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-black leading-tight">
                {alarmPlayingLevel
                  ? `Sonando ${getWeatherAlarmLabel(alarmPlayingLevel)}`
                  : alarmNeedsTap && alarmEnabled
                    ? `Tocá para escuchar ${getWeatherAlarmLabel(currentReport.alertLevel as WeatherAlarmLevel)}`
                    : getWeatherAlarmLabel(currentReport.alertLevel as WeatherAlarmLevel)}
              </p>
              <p className="text-[11px] opacity-85 leading-snug">
                {alarmEnabled
                  ? 'Aviso automático con sirena y vibración ante alertas activas.'
                  : 'Alarma sonora silenciada. Activala para recibir avisos audibles.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap justify-center">
            <button
              type="button"
              onClick={() => handlePlayOrStopAlarm(currentReport.alertLevel as WeatherAlarmLevel)}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer whitespace-nowrap ${
                alarmPlayingLevel
                  ? 'bg-slate-900 hover:bg-slate-800 text-white dark:bg-white dark:text-slate-950'
                  : isRed
                    ? 'bg-red-600 hover:bg-red-500 text-white'
                    : isOrange
                      ? 'bg-orange-500 hover:bg-orange-400 text-slate-950'
                      : 'bg-yellow-400 hover:bg-yellow-300 text-slate-950'
              }`}
            >
              {alarmPlayingLevel ? (
                <>
                  <VolumeX className="w-4 h-4 shrink-0" />
                  <span>Detener alarma</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4 shrink-0" />
                  <span>{isRed ? 'Activar sirena' : 'Escuchar alarma'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleAlarmEnabled}
              aria-pressed={alarmEnabled}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-white/80 dark:bg-black/40 hover:bg-white dark:hover:bg-black/60 border border-current/25 text-xs font-bold inline-flex items-center gap-1.5 transition active:scale-95 cursor-pointer whitespace-nowrap"
              title={alarmEnabled ? 'Silenciar alarmas automáticas de clima' : 'Activar alarmas automáticas de clima'}
            >
              {alarmEnabled ? (
                <>
                  <Bell className="w-3.5 h-3.5 shrink-0" />
                  <span>Auto: Sí</span>
                </>
              ) : (
                <>
                  <BellOff className="w-3.5 h-3.5 shrink-0" />
                  <span>Auto: No</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Compact Mobile-First Centered 4-Tile Atmospheric Telemetry Grid */}
      <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 max-w-4xl mx-auto">
        {/* Temperature */}
        <div className="p-2.5 sm:p-3.5 rounded-xl bg-slate-100/85 dark:bg-black/35 border border-slate-200 dark:border-white/10 flex flex-col items-center justify-center text-center gap-1 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-sky-500/15 dark:bg-cyan-500/20 text-sky-700 dark:text-cyan-300 flex items-center justify-center">
            <Thermometer className="w-4 h-4" />
          </div>
          <span className="text-[10px] text-slate-600 dark:text-slate-300 font-bold uppercase tracking-wide leading-none">
            Temperatura
          </span>
          <span className="text-lg sm:text-2xl font-black font-heading tabular-nums text-slate-900 dark:text-white leading-tight">
            {currentReport.temperature !== null ? `${currentReport.temperature}°C` : '—°C'}
          </span>
          <span className="text-[11px] text-sky-700 dark:text-cyan-300 font-semibold tabular-nums leading-tight">
            ST {currentReport.apparentTemperature !== null ? `${currentReport.apparentTemperature}°C` : '—'}
          </span>
        </div>

        {/* Wind & Gusts (Linear columns) */}
        <div className="px-2 py-2.5 sm:p-3.5 rounded-xl bg-slate-100/85 dark:bg-black/35 border border-slate-200 dark:border-white/10 flex flex-col items-center justify-center text-center gap-1 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 flex items-center justify-center">
            <Wind className="w-4 h-4" />
          </div>
          <div className="w-full grid grid-cols-2 divide-x divide-slate-200 dark:divide-white/10 pt-0.5">
            <div className="pr-1.5 flex flex-col items-center min-w-0">
              <span className="text-[9px] sm:text-[10px] text-slate-600 dark:text-slate-300 font-bold uppercase tracking-wide leading-none">
                Viento
              </span>
              <span className="mt-1 text-base sm:text-xl font-black font-heading tabular-nums text-slate-900 dark:text-white leading-tight whitespace-nowrap">
                {currentReport.windSpeed !== null ? (
                  <>
                    {currentReport.windSpeed} <span className="text-[10px] sm:text-xs font-bold">km/h</span>
                  </>
                ) : (
                  '—'
                )}
              </span>
            </div>
            <div className="pl-1.5 flex flex-col items-center min-w-0">
              <span className="text-[9px] sm:text-[10px] text-slate-600 dark:text-slate-300 font-bold uppercase tracking-wide leading-none">
                Ráfagas
              </span>
              <span className="mt-1 text-base sm:text-xl font-black font-heading tabular-nums text-amber-700 dark:text-amber-300 leading-tight whitespace-nowrap">
                {currentReport.windGusts !== null ? (
                  <>
                    {currentReport.windGusts} <span className="text-[10px] sm:text-xs font-bold">km/h</span>
                  </>
                ) : (
                  '—'
                )}
              </span>
            </div>
          </div>
          <span className="text-[10px] sm:text-[11px] text-slate-600 dark:text-slate-300 font-semibold leading-tight break-words w-full">
            {currentReport.windSpeed !== null ? `Dir. ${currentReport.windDirectionText}` : 'Sin dato de viento'}
          </span>
        </div>

        {/* Condition */}
        <div className="p-2.5 sm:p-3.5 rounded-xl bg-slate-100/85 dark:bg-black/35 border border-slate-200 dark:border-white/10 flex flex-col items-center justify-center text-center gap-1 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-yellow-500/20 text-amber-600 dark:text-yellow-300 flex items-center justify-center">
            {currentReport.isDay ? <Sun className="w-4 h-4" /> : <Cloud className="w-4 h-4" />}
          </div>
          <span className="text-[10px] text-slate-600 dark:text-slate-300 font-bold uppercase tracking-wide leading-none">
            Estado Actual
          </span>
          <span className={`text-xs sm:text-sm font-extrabold leading-tight break-words text-balance w-full ${alertTextColorClass}`}>
            {currentReport.conditionText}
          </span>
        </div>

        {/* Humidity, Rain & Pressure (Linear columns) */}
        <div className="px-2 py-2.5 sm:p-3.5 rounded-xl bg-slate-100/85 dark:bg-black/35 border border-slate-200 dark:border-white/10 flex flex-col items-center justify-center text-center gap-1 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
            <Droplets className="w-4 h-4" />
          </div>
          <div className="w-full grid grid-cols-3 divide-x divide-slate-200 dark:divide-white/10 pt-0.5">
            <div className="px-0.5 flex flex-col items-center min-w-0">
              <span className="text-[8.5px] sm:text-[9.5px] text-slate-600 dark:text-slate-300 font-bold uppercase tracking-tight leading-none truncate max-w-full">
                Humedad
              </span>
              <span className="mt-1 text-sm sm:text-lg font-black font-heading tabular-nums text-slate-900 dark:text-white leading-tight whitespace-nowrap">
                {currentReport.humidity !== null ? `${currentReport.humidity}%` : '—'}
              </span>
            </div>
            <div className="px-0.5 flex flex-col items-center min-w-0">
              <span className="text-[8.5px] sm:text-[9.5px] text-slate-600 dark:text-slate-300 font-bold uppercase tracking-tight leading-none truncate max-w-full">
                Lluvia
              </span>
              <span className="mt-1 text-sm sm:text-lg font-black font-heading tabular-nums text-blue-700 dark:text-blue-300 leading-tight whitespace-nowrap">
                {typeof currentReport.precipitationProbability === 'number'
                  ? `${currentReport.precipitationProbability}%`
                  : `${currentReport.precipitation}mm`}
              </span>
            </div>
            <div className="px-0.5 flex flex-col items-center min-w-0">
              <span className="text-[8.5px] sm:text-[9.5px] text-slate-600 dark:text-slate-300 font-bold uppercase tracking-tight leading-none truncate max-w-full">
                Presión
              </span>
              <span className="mt-1 text-sm sm:text-lg font-black font-heading tabular-nums text-slate-900 dark:text-white leading-tight whitespace-nowrap">
                {currentReport.pressureHpa !== null && currentReport.pressureHpa !== undefined
                  ? currentReport.pressureHpa
                  : '—'}
              </span>
              {currentReport.pressureHpa !== null && currentReport.pressureHpa !== undefined && (
                <span className="text-[9px] text-slate-500 dark:text-slate-400 font-bold leading-none">
                  hPa
                </span>
              )}
            </div>
          </div>
          {currentReport.precipitation > 0 && (
            <span className="text-[10px] text-blue-700 dark:text-blue-300 font-semibold tabular-nums leading-tight">
              Acumulado: {currentReport.precipitation} mm
            </span>
          )}
        </div>
      </div>

      {!currentReport.isLive && (
        <div className="mt-3 max-w-xl mx-auto px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-500/50 text-[11px] text-amber-900 dark:text-amber-200 text-center font-semibold">
          ⚠️ {currentReport.source}. Tocá <strong>Actualizar</strong> para volver a consultar la estación oficial.
        </div>
      )}

      {/* Centered Expand / Collapse Toggle Button (Always collapsed by default) */}
      <div className="mt-4 flex justify-center">
        <button
          type="button"
          onClick={handleToggleExpanded}
          aria-expanded={expanded}
          aria-controls="weather-event-details"
          className="min-h-[44px] py-2.5 px-5 rounded-xl bg-sky-100 hover:bg-sky-200/80 dark:bg-[#0d2454] dark:hover:bg-[#133273] border border-sky-300 dark:border-cyan-400/50 text-sky-900 dark:text-cyan-200 text-xs sm:text-sm font-black inline-flex items-center justify-center gap-2 shadow-xs transition active:scale-95 whitespace-nowrap"
        >
          <span>{expanded ? 'Ocultar información detallada' : 'Desplegar más información'}</span>
          {expanded ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
        </button>
      </div>

      {/* Hidden-by-default Secondary Weather Info, Recommendations, Emergency Calls & SMN Link */}
      {expanded && (
        <div
          id="weather-event-details"
          className="mt-5 pt-5 border-t border-slate-200 dark:border-white/15 max-w-4xl mx-auto space-y-4 animate-fade-in"
        >
          <div
            className={`p-3.5 sm:p-4 rounded-2xl border text-center max-w-2xl mx-auto space-y-1 ${
              isRed
                ? 'bg-red-100/70 dark:bg-red-950/40 border-red-300 dark:border-red-500/40'
                : isOrange
                  ? 'bg-orange-100/70 dark:bg-orange-950/40 border-orange-300 dark:border-orange-500/40'
                  : isYellow
                    ? 'bg-amber-100/70 dark:bg-amber-950/40 border-amber-300 dark:border-amber-500/40'
                    : 'bg-slate-50 dark:bg-black/25 border-slate-200 dark:border-white/10'
            }`}
          >
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 block">
              {isGreen ? 'Resumen del estado actual' : 'Explicación del evento climático'}
            </span>
            <p className="text-sm text-slate-800 dark:text-[#cfe1fa] leading-relaxed">
              {currentReport.alertDetail}
            </p>
          </div>

          {/* Emergency Immediate Action Buttons when Yellow, Orange, or Red Alert */}
          {!isGreen && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl mx-auto">
              <button
                type="button"
                onClick={() =>
                  triggerDirectCall(
                    '103',
                    isTravelingView ? 'Defensa Civil (103)' : 'Defensa Civil Punta Alta',
                    'emergency'
                  )
                }
                className="min-h-[44px] py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md active:scale-95 transition whitespace-nowrap"
              >
                <Phone className="w-4 h-4 shrink-0" />
                <span>Llamar a Defensa Civil (103)</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  triggerDirectCall(
                    '100',
                    isTravelingView ? 'Bomberos (100)' : 'Bomberos Voluntarios Punta Alta',
                    'emergency'
                  )
                }
                className="min-h-[44px] py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md active:scale-95 transition whitespace-nowrap"
              >
                <Phone className="w-4 h-4 shrink-0" />
                <span>Llamar a Bomberos (100)</span>
              </button>
            </div>
          )}

          {/* Preventive Measures */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-black/30 border border-slate-200 dark:border-white/10 space-y-2">
            <span className="text-xs font-black uppercase tracking-wider text-sky-700 dark:text-cyan-300 block text-center">
              Medidas preventivas oficiales para {isTravelingView ? displayPlace : 'Coronel Rosales'}
            </span>
            <ul className="space-y-1.5 pl-5 list-disc text-xs sm:text-sm text-slate-700 dark:text-gray-200 max-w-2xl mx-auto">
              {currentReport.recommendations.map((rec, i) => (
                <li key={i} className="leading-snug">{rec}</li>
              ))}
            </ul>
          </div>

          {/* Acoustic Alert Alarm Settings & Tone Test Panel */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-black/30 border border-slate-200 dark:border-white/10 space-y-3">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-left">
              <div>
                <span className="text-xs font-black uppercase tracking-wider text-sky-700 dark:text-cyan-300 block">
                  Alarma y sirena meteorológica
                </span>
                <p className="text-xs text-slate-600 dark:text-[#9db6dd]">
                  Suena automáticamente (una vez por alerta) si hay Alerta Amarilla, Naranja o Roja en tu zona.
                </p>
              </div>
              <button
                type="button"
                onClick={handleToggleAlarmEnabled}
                aria-pressed={alarmEnabled}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition active:scale-95 shrink-0 cursor-pointer whitespace-nowrap ${
                  alarmEnabled
                    ? 'bg-emerald-100 dark:bg-emerald-500/20 border-emerald-400 text-emerald-800 dark:text-emerald-200'
                    : 'bg-slate-200 dark:bg-white/10 border-slate-300 dark:border-white/20 text-slate-700 dark:text-slate-300'
                }`}
              >
                {alarmEnabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
                <span>{alarmEnabled ? 'Alarma automática activada' : 'Alarma automática silenciada'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(['amarilla', 'naranja', 'roja'] as WeatherAlarmLevel[]).map((lvl) => {
                const isThisPlaying = alarmPlayingLevel === lvl;
                const label =
                  lvl === 'amarilla'
                    ? 'Probar Amarilla'
                    : lvl === 'naranja'
                      ? 'Probar Naranja'
                      : 'Probar Sirena Roja';
                const styleClass =
                  lvl === 'roja'
                    ? 'bg-red-50 hover:bg-red-100 dark:bg-red-950/60 dark:hover:bg-red-900/70 border-red-400/70 text-red-800 dark:text-red-200'
                    : lvl === 'naranja'
                      ? 'bg-orange-50 hover:bg-orange-100 dark:bg-orange-950/60 dark:hover:bg-orange-900/70 border-orange-400/70 text-orange-800 dark:text-orange-200'
                      : 'bg-yellow-50 hover:bg-yellow-100 dark:bg-yellow-950/50 dark:hover:bg-yellow-900/60 border-yellow-500/70 text-amber-900 dark:text-yellow-200';
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => handlePlayOrStopAlarm(lvl)}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer whitespace-nowrap ${styleClass}`}
                  >
                    {isThisPlaying ? (
                      <>
                        <VolumeX className="w-3.5 h-3.5 shrink-0" />
                        <span>Detener tono</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{label}</span>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Source & Link to SMN */}
          <div className="pt-2 flex flex-wrap items-center justify-center sm:justify-between gap-2 text-xs text-center">
            <span className="text-slate-600 dark:text-[#9db6dd]">
              {currentReport.source} · {currentReport.lastUpdated}
              {currentReport.smnOfficialStatus?.feedReachable
                ? currentReport.smnOfficialStatus.matched
                  ? ` · SMN CAP/ACP activo`
                  : ` · Contrastado con feed oficial SMN`
                : ''}
            </span>

            <a
              href={currentReport.smnUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sky-700 dark:text-cyan-300 hover:text-slate-950 dark:hover:text-white font-bold transition whitespace-nowrap"
            >
              <span>Consultar Mapa Oficial SMN en vivo</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      )}
    </section>
  );
};
