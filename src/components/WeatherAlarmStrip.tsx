import React, { useEffect, useState } from 'react';
import { Bell, BellOff, MessageSquareWarning, Siren, Volume2, VolumeX, Check } from 'lucide-react';
import { playChirp } from '../utils/callHandler';
import { getPushPermissionState } from '../utils/pushNotifications';
import {
  WEATHER_ALARM_PREF_EVENT,
  WeatherAlarmLevel,
  getWeatherAlarmLabel,
  hasPlayedWeatherAlarmForKey,
  hasSentWeatherNoticeForKey,
  isWeatherAlarmEnabled,
  markWeatherAlarmPlayedForKey,
  markWeatherNoticeSentForKey,
  playWeatherAlarm,
  sendWeatherPhoneNotification,
  setWeatherAlarmEnabled,
  stopWeatherAlarm
} from '../utils/weatherAlarm';

interface WeatherAlarmStripProps {
  level: WeatherAlarmLevel;
  locationLabel: string;
  alertTitle?: string;
  alertDetail?: string;
  isLive?: boolean;
  isTraveler?: boolean;
  isOfficialSmn?: boolean;
  scopeKey: string;
}

function normalizeLocationKey(label: string): string {
  const firstPart = (label || '').split(',')[0].split('·')[0];
  return firstPart
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export const WeatherAlarmStrip: React.FC<WeatherAlarmStripProps> = ({
  level,
  locationLabel,
  alertTitle,
  alertDetail,
  isLive = true,
  isTraveler = false,
  isOfficialSmn = true
}) => {
  const [alarmEnabled, setAlarmEnabled] = useState<boolean>(() => isWeatherAlarmEnabled());
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [needsTap, setNeedsTap] = useState<boolean>(false);
  const [noticeFeedback, setNoticeFeedback] = useState<string>('');
  const [sendingNotice, setSendingNotice] = useState<boolean>(false);

  const isRed = level === 'roja';
  const isOrange = level === 'naranja';
  const alertKey = `${normalizeLocationKey(locationLabel) || 'zona'}|${level}`;

  // Sync mute/unmute preference between WeatherAlertCard and TravelerModeSection
  useEffect(() => {
    const onPrefChange = (ev: Event) => {
      const detail = (ev as CustomEvent<boolean>).detail;
      if (typeof detail === 'boolean') {
        setAlarmEnabled(detail);
        if (!detail) {
          setNeedsTap(false);
          setIsPlaying(false);
        }
      }
    };
    window.addEventListener(WEATHER_ALARM_PREF_EVENT, onPrefChange);
    return () => {
      window.removeEventListener(WEATHER_ALARM_PREF_EVENT, onPrefChange);
    };
  }, []);

  // Auto-trigger acoustic alarm + optional local phone notification once per city+level
  // Only auto-fires for official SMN CAP alerts so local heat advisories never cause alarm fatigue
  useEffect(() => {
    if (!isLive || !isOfficialSmn) {
      setNeedsTap(false);
      return;
    }
    if (!alarmEnabled) {
      setNeedsTap(false);
      return;
    }

    // Deliver local phone notification automatically once per session if permission is already granted
    if (getPushPermissionState() === 'granted' && !hasSentWeatherNoticeForKey(alertKey)) {
      markWeatherNoticeSentForKey(alertKey);
      void sendWeatherPhoneNotification({
        level,
        locationLabel,
        alertTitle,
        alertDetail,
        isTraveler,
        askPermissionIfNeeded: false
      });
    }

    if (hasPlayedWeatherAlarmForKey(alertKey)) return;

    const started = playWeatherAlarm(level, {
      onStart: () => {
        setIsPlaying(true);
        setNeedsTap(false);
        markWeatherAlarmPlayedForKey(alertKey);
      },
      onEnd: () => setIsPlaying(false)
    });

    if (!started) {
      setNeedsTap(true);
      const unlockOnGesture = () => {
        if (!isWeatherAlarmEnabled() || hasPlayedWeatherAlarmForKey(alertKey)) {
          window.removeEventListener('pointerdown', unlockOnGesture);
          return;
        }
        playWeatherAlarm(level, {
          onStart: () => {
            setIsPlaying(true);
            setNeedsTap(false);
            markWeatherAlarmPlayedForKey(alertKey);
          },
          onEnd: () => setIsPlaying(false)
        });
        window.removeEventListener('pointerdown', unlockOnGesture);
      };
      window.addEventListener('pointerdown', unlockOnGesture, { once: true, passive: true });
      return () => {
        window.removeEventListener('pointerdown', unlockOnGesture);
      };
    }
  }, [alertKey, locationLabel, level, isLive, isOfficialSmn, alarmEnabled, alertTitle, alertDetail, isTraveler]);

  useEffect(() => {
    if (!noticeFeedback) return;
    const t = setTimeout(() => setNoticeFeedback(''), 4200);
    return () => clearTimeout(t);
  }, [noticeFeedback]);

  const handleToggleEnabled = () => {
    const next = !alarmEnabled;
    setAlarmEnabled(next);
    setWeatherAlarmEnabled(next);
    if (!next) {
      stopWeatherAlarm();
      setIsPlaying(false);
      setNeedsTap(false);
    } else {
      playChirp('click');
    }
  };

  const handlePlayOrStop = () => {
    if (isPlaying) {
      stopWeatherAlarm();
      setIsPlaying(false);
      return;
    }
    setNeedsTap(false);
    playWeatherAlarm(level, {
      onStart: () => {
        setIsPlaying(true);
        markWeatherAlarmPlayedForKey(alertKey);
      },
      onEnd: () => setIsPlaying(false)
    });
  };

  const handleSendPhoneNotice = async () => {
    playChirp('click');
    setSendingNotice(true);
    setNoticeFeedback('');
    try {
      const res = await sendWeatherPhoneNotification({
        level,
        locationLabel,
        alertTitle,
        alertDetail,
        isTraveler,
        askPermissionIfNeeded: true
      });
      if (res.deliveredNative) {
        markWeatherNoticeSentForKey(alertKey);
        setNoticeFeedback('Aviso enviado a tu celular');
      } else if (res.permissionState === 'denied') {
        setNoticeFeedback('Habilitá notificaciones en ajustes del navegador');
      } else if (res.permissionState === 'unsupported') {
        setNoticeFeedback('Este navegador no admite avisos nativos');
      } else {
        setNoticeFeedback('Permiso de notificaciones pendiente');
      }
    } finally {
      setSendingNotice(false);
    }
  };

  return (
    <div
      className={`mt-3 rounded-2xl border-2 p-3 sm:p-3.5 space-y-2.5 shadow-sm ${
        isRed
          ? 'bg-red-600/15 dark:bg-red-950/75 border-red-500 text-red-950 dark:text-red-50'
          : isOrange
            ? 'bg-orange-500/15 dark:bg-orange-950/70 border-orange-500 text-orange-950 dark:text-orange-50'
            : 'bg-yellow-400/20 dark:bg-yellow-950/65 border-yellow-500 text-amber-950 dark:text-yellow-50'
      }`}
    >
      <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 text-center sm:text-left">
          <span
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              isRed
                ? 'bg-red-600 text-white'
                : isOrange
                  ? 'bg-orange-500 text-slate-950'
                  : 'bg-yellow-400 text-slate-950'
            } ${isPlaying || needsTap ? 'animate-pulse' : ''}`}
          >
            <Siren className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-black leading-tight">
              {isPlaying
                ? `Sonando ${getWeatherAlarmLabel(level)}`
                : needsTap && alarmEnabled
                  ? `Tocá para escuchar ${getWeatherAlarmLabel(level)}`
                  : getWeatherAlarmLabel(level)}
            </p>
            <p className="text-[11px] opacity-85 leading-snug">
              {!isOfficialSmn
                ? 'Aviso preventivo local (sin alerta oficial SMN vigente). No suena automático.'
                : alarmEnabled
                  ? 'Sirena, vibración y aviso al celular ante alertas oficiales SMN.'
                  : 'Alarma automática silenciada. Podés activarla cuando quieras.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-center">
          <button
            type="button"
            onClick={handlePlayOrStop}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer whitespace-nowrap ${
              isPlaying
                ? 'bg-slate-900 hover:bg-slate-800 text-white dark:bg-white dark:text-slate-950'
                : isRed
                  ? 'bg-red-600 hover:bg-red-500 text-white'
                  : isOrange
                    ? 'bg-orange-500 hover:bg-orange-400 text-slate-950'
                    : 'bg-yellow-400 hover:bg-yellow-300 text-slate-950'
            }`}
          >
            {isPlaying ? (
              <>
                <VolumeX className="w-4 h-4 shrink-0" />
                <span>Detener</span>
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
            onClick={handleSendPhoneNotice}
            disabled={sendingNotice}
            className="min-h-[44px] px-3 py-2 rounded-xl bg-white/90 dark:bg-black/45 hover:bg-white dark:hover:bg-black/65 border border-current/30 text-xs font-bold inline-flex items-center gap-1.5 transition active:scale-95 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            title="Enviar notificación de alerta a este celular"
          >
            <MessageSquareWarning className="w-3.5 h-3.5 shrink-0" />
            <span>{sendingNotice ? 'Enviando…' : 'Aviso al celular'}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleEnabled}
            aria-pressed={alarmEnabled}
            className="min-h-[44px] px-2.5 py-2 rounded-xl bg-white/80 dark:bg-black/40 hover:bg-white dark:hover:bg-black/60 border border-current/25 text-xs font-bold inline-flex items-center gap-1 transition active:scale-95 cursor-pointer whitespace-nowrap"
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

      {noticeFeedback && (
        <p className="text-[11px] font-bold text-center sm:text-left inline-flex items-center gap-1.5 pt-0.5">
          {noticeFeedback.includes('enviado') && <Check className="w-3.5 h-3.5 shrink-0" />}
          <span>{noticeFeedback}</span>
        </p>
      )}
    </div>
  );
};
