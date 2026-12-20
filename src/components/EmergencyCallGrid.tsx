import React, { useState, useEffect } from 'react';
import {
  Phone,
  MapPin,
  Share2,
  Send,
  ExternalLink,
  RefreshCw,
  Edit3,
  X,
  Copy,
  Check,
  UserPlus,
  History,
  Trash2,
  ChevronDown,
  ChevronUp,
  Search,
  Navigation,
  Building2
} from 'lucide-react';
import {
  EMERGENCY_SERVICES,
  EmergencyContact,
  PUNTA_ALTA_HEALTH_CENTERS,
  HealthCenter
} from '../data/puntaAltaData';
import { triggerDirectCall, formatWhatsAppNumber, playChirp } from '../utils/callHandler';
import {
  getMapSearchUrl,
  getDirectionsUrl,
  Coordinates,
  isVerifiedEmergencyCoords,
  getCoordsFreshnessInfo,
  describePuntaAltaLocation,
  POPULAR_PUNTA_ALTA_SPOTS,
  fetchGeocodedLocation,
  calculateHaversineDistanceMeters,
  formatPharmacyDistanceBadge
} from '../utils/geo';
import {
  MedicalRecord,
  buildSosMessage,
  hasMedicalData,
  hasCompletePersonalFicha,
  getMissingCoreFichaFields
} from '../utils/medicalData';
import {
  AlertHistoryEntry,
  ALERT_HISTORY_CHANGED_EVENT,
  loadAlertHistory,
  addAlertHistoryEntry,
  clearAlertHistory,
  formatAlertTimestamp
} from '../utils/alertHistory';

interface EmergencyCallGridProps {
  medicalRecord: MedicalRecord | null;
  coords: Coordinates | null;
  healthOriginCoords?: Coordinates | null;
  ipFallback?: Coordinates | null;
  onRequestCoords: () => void;
  gpsStatus: string;
  onOpenMedicalForm?: () => void;
}

type HealthAreaFilter = 'all' | 'punta_alta' | 'partido';
const CAPS_COMPACT_PREVIEW_LIMIT = 4;

function normalizeHealthSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export const EmergencyCallGrid: React.FC<EmergencyCallGridProps> = ({
  medicalRecord,
  coords,
  healthOriginCoords,
  ipFallback,
  onRequestCoords,
  gpsStatus,
  onOpenMedicalForm
}) => {
  const [manualAccidentCoords, setManualAccidentCoords] = useState<Coordinates | null>(null);
  const [showCornerPicker, setShowCornerPicker] = useState<boolean>(false);
  const [cornerInput, setCornerInput] = useState<string>('');
  const [isResolvingCorner, setIsResolvingCorner] = useState<boolean>(false);
  const [cornerError, setCornerError] = useState<string>('');
  const [copiedAlert, setCopiedAlert] = useState<boolean>(false);
  const [alertHistory, setAlertHistory] = useState<AlertHistoryEntry[]>(() => loadAlertHistory());
  const [showHistoryPanel, setShowHistoryPanel] = useState<boolean>(false);
  const [showAllHistory, setShowAllHistory] = useState<boolean>(false);
  const [healthPanelOpen, setHealthPanelOpen] = useState<boolean>(false);
  const [healthAreaFilter, setHealthAreaFilter] = useState<HealthAreaFilter>('all');
  const [healthQuery, setHealthQuery] = useState<string>('');
  const [showAllCaps, setShowAllCaps] = useState<boolean>(false);
  const [expandedCapsId, setExpandedCapsId] = useState<string | null>(null);

  useEffect(() => {
    const syncHistory = () => setAlertHistory(loadAlertHistory());
    window.addEventListener(ALERT_HISTORY_CHANGED_EVENT, syncHistory);
    window.addEventListener('storage', syncHistory);
    return () => {
      window.removeEventListener(ALERT_HISTORY_CHANGED_EVENT, syncHistory);
      window.removeEventListener('storage', syncHistory);
    };
  }, []);

  const hasBasicFichaData = hasMedicalData(medicalRecord);
  const isFichaComplete = hasCompletePersonalFicha(medicalRecord);
  const missingFichaFields = getMissingCoreFichaFields(medicalRecord);

  useEffect(() => {
    if (!isFichaComplete && copiedAlert) {
      setCopiedAlert(false);
    }
  }, [isFichaComplete, copiedAlert]);

  const activeEmergencyCoords =
    manualAccidentCoords || (isVerifiedEmergencyCoords(coords) ? coords : null);
  const freshness = activeEmergencyCoords
    ? getCoordsFreshnessInfo(activeEmergencyCoords)
    : null;

  const handleApplyCorner = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = cornerInput.trim();
    if (!query) return;
    setCornerError('');
    setIsResolvingCorner(true);
    try {
      const res = await fetchGeocodedLocation(query);
      if (res) {
        playChirp('success');
        setManualAccidentCoords({ ...res.coords, source: 'manual', label: res.label });
        setShowCornerPicker(false);
        setCornerInput('');
      } else {
        setCornerError(
          'No encontramos esa calle o esquina en Punta Alta. Probá ej: "Brown 850" o "Paso y Mitre".'
        );
      }
    } finally {
      setIsResolvingCorner(false);
    }
  };

  const handleCall = (service: EmergencyContact) => {
    const dialLabel =
      service.directDial.length <= 4
        ? `${service.number} · ${service.title}`
        : service.title;
    triggerDirectCall(service.directDial, dialLabel, 'emergency');
  };

  const openWhatsAppMessage = (rawPhone?: string, contactLabel?: string) => {
    if (!isFichaComplete) return;
    const waNum = rawPhone ? formatWhatsAppNumber(rawPhone) : '';
    const message = buildSosMessage(medicalRecord, activeEmergencyCoords, ipFallback);
    const encoded = encodeURIComponent(message);
    const waUrl = waNum
      ? `https://wa.me/${waNum}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;

    const locationSummary = manualAccidentCoords?.label
      ? `Esquina: ${manualAccidentCoords.label}`
      : activeEmergencyCoords
        ? describePuntaAltaLocation(activeEmergencyCoords)
        : undefined;

    const updatedHistory = addAlertHistoryEntry({
      contactLabel:
        contactLabel || (rawPhone ? `Contacto (${rawPhone})` : 'Contacto elegido en WhatsApp'),
      contactPhone: rawPhone || undefined,
      locationSummary
    });
    setAlertHistory(updatedHistory);

    const link = document.createElement('a');
    link.href = waUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
  };

  const handleCopyAlert = async () => {
    if (!isFichaComplete) return;
    const message = buildSosMessage(medicalRecord, activeEmergencyCoords, ipFallback);
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(message);
      } else {
        const ta = document.createElement('textarea');
        ta.value = message;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      playChirp('success');
      setCopiedAlert(true);
      window.setTimeout(() => setCopiedAlert(false), 2500);
    } catch {
      openWhatsAppMessage();
    }
  };

  // Contactos personales reales cargados en la Ficha Médica (sin botones fantasma)
  const personalContacts = [
    { label: 'Familiar', phone: medicalRecord?.cfam?.trim() || '' },
    { label: 'Amigo', phone: medicalRecord?.cami?.trim() || '' },
    { label: 'Médico', phone: medicalRecord?.cmed?.trim() || '' },
    { label: 'Contacto SOS', phone: medicalRecord?.tel?.trim() || '' }
  ].filter((c) => Boolean(c.phone));

  const contactCount = personalContacts.length;
  const isSingleContact = contactCount === 1;
  const contactsContainerClass = isSingleContact
    ? 'max-w-md mx-auto w-full'
    : contactCount === 2
      ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'
      : contactCount === 3
        ? 'grid grid-cols-1 sm:grid-cols-3 gap-2.5'
        : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5';

  const activePointSummary = manualAccidentCoords
    ? `Esquina fijada: ${manualAccidentCoords.label}`
    : activeEmergencyCoords
      ? `GPS listo (${describePuntaAltaLocation(activeEmergencyCoords)})`
      : null;

  const healthReferenceOrigin: Coordinates | null =
    manualAccidentCoords ||
    activeEmergencyCoords ||
    (isVerifiedEmergencyCoords(healthOriginCoords) ? healthOriginCoords : null);

  const evaPeronCenter =
    PUNTA_ALTA_HEALTH_CENTERS.find((c) => c.id === 'hosp-eva-peron') || PUNTA_ALTA_HEALTH_CENTERS[0];

  const allCapsCenters = PUNTA_ALTA_HEALTH_CENTERS.filter((c) => c.serviceGroup === 'caps');
  const puntaAltaCapsCount = allCapsCenters.filter((c) => c.areaGroup === 'punta_alta').length;
  const partidoCapsCount = allCapsCenters.filter((c) => c.areaGroup === 'partido').length;

  const normalizedHealthQuery = normalizeHealthSearch(healthQuery);

  const filteredCapsCenters: Array<HealthCenter & { distMeters: number | null }> = allCapsCenters
    .filter((c) => (healthAreaFilter === 'all' ? true : c.areaGroup === healthAreaFilter))
    .filter((c) => {
      if (!normalizedHealthQuery) return true;
      const haystack = normalizeHealthSearch(
        [
          c.name,
          c.shortNeighborhood,
          c.address,
          c.locality,
          c.hoursSummary || '',
          ...(c.specialties || [])
        ].join(' ')
      );
      return haystack.includes(normalizedHealthQuery);
    })
    .map((c) => ({
      ...c,
      distMeters: healthReferenceOrigin
        ? Math.round(calculateHaversineDistanceMeters(healthReferenceOrigin.lat, healthReferenceOrigin.lng, c.lat, c.lng))
        : null
    }))
    .sort((a, b) => {
      if (a.distMeters !== null && b.distMeters !== null) {
        return a.distMeters - b.distMeters;
      }
      return 0;
    });

  const shouldLimitCapsPreview =
    !showAllCaps && !normalizedHealthQuery && filteredCapsCenters.length > CAPS_COMPACT_PREVIEW_LIMIT;
  const visibleCapsCenters = shouldLimitCapsPreview
    ? filteredCapsCenters.slice(0, CAPS_COMPACT_PREVIEW_LIMIT)
    : filteredCapsCenters;
  const hiddenCapsCount = filteredCapsCenters.length - visibleCapsCenters.length;

  const toggleSalasPanel = () => {
    playChirp('click');
    const nextOpen = !healthPanelOpen;
    setHealthPanelOpen(nextOpen);
    if (nextOpen && typeof document !== 'undefined') {
      window.setTimeout(() => {
        document.getElementById('red-hospital-eva-peron')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);
    }
  };

  return (
    <section
      id="emergencias"
      className="my-5 rounded-2xl bg-gradient-to-b from-rose-50 via-white to-slate-50 dark:from-[#140814] dark:via-[#0b1736] dark:to-[#07122c] border-2 border-red-400/80 dark:border-red-500/70 p-4 sm:p-5 shadow-md dark:shadow-2xl dark:shadow-red-950/40 transition-colors duration-200"
    >
      {/* Centered Title */}
      <div className="flex flex-col items-center text-center pb-3.5 border-b border-red-300/60 dark:border-red-500/30 gap-1.5">
        <div className="flex items-center justify-center gap-2.5 flex-wrap">
          <div className="w-10 h-10 rounded-full bg-red-100 dark:bg-red-600/30 border border-red-500 flex items-center justify-center text-xl shrink-0">
            🚨
          </div>
          <h2 className="text-xl sm:text-2xl font-bold font-heading tracking-wide text-slate-900 dark:text-white text-balance">
            EMERGENCIAS PUNTA ALTA
          </h2>
        </div>
        <p className="text-xs text-slate-600 dark:text-[#9db6dd]">
          Llamada directa en 1 toque · Asistencia médica, policial y rescate
        </p>
      </div>

      {/* Emergency Grid — 2-column mobile / 3-column desktop cards with centered hierarchy */}
      <div className="mt-3.5 grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
        {EMERGENCY_SERVICES.map((srv) => {
          const isShortCode = srv.number.length <= 4;
          const isCompactTitle = srv.title.length <= 15;
          return (
            <div
              key={srv.id}
              className="flex flex-col justify-between p-3 sm:p-3.5 rounded-2xl bg-white dark:bg-[#07122c]/90 border border-slate-200 dark:border-[#1e3f8f] hover:border-red-400/70 dark:hover:border-red-400/60 transition shadow-sm dark:shadow-md min-w-0"
            >
              {/* Top: Icon + Primary Service Name & Supporting Subtitle */}
              <div className="flex flex-col items-center text-center min-w-0">
                <div className="w-10 h-10 rounded-xl bg-slate-100/90 dark:bg-[#0c1c42] border border-slate-200/90 dark:border-[#24478a]/70 flex items-center justify-center text-xl leading-none shrink-0">
                  <span aria-hidden="true">{srv.icon}</span>
                </div>
                <h3
                  className={`mt-2 font-black font-heading text-slate-900 dark:text-white leading-tight break-words text-balance ${
                    isCompactTitle ? 'text-xl sm:text-[22px]' : 'text-lg sm:text-xl'
                  }`}
                >
                  {srv.title}
                </h3>
                <p className="mt-1 text-[11px] sm:text-xs text-slate-600 dark:text-[#9db6dd] leading-snug break-words">
                  {srv.subtitle}
                </p>
              </div>

              {/* Bottom pinned block: Centered confirmation number + 44px touch actions */}
              <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-white/10 flex flex-col items-center gap-2">
                <span
                  className={`block w-full text-center font-mono font-bold text-red-600 dark:text-red-400 tabular-nums tracking-tight leading-none whitespace-nowrap ${
                    isShortCode ? 'text-base sm:text-lg' : 'text-[15px] sm:text-base'
                  }`}
                >
                  {srv.number}
                </span>

                <div className="flex items-center gap-1.5 w-full">
                  <button
                    type="button"
                    onClick={() => handleCall(srv)}
                    className="flex-1 min-h-[44px] flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-green-600 hover:from-emerald-500 hover:to-green-500 text-white font-bold text-xs sm:text-sm shadow-sm dark:shadow-md dark:shadow-emerald-950/60 active:scale-95 transition whitespace-nowrap"
                  >
                    <Phone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Llamar</span>
                  </button>

                  <a
                    href={getMapSearchUrl(srv.mapQuery)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] w-11 flex items-center justify-center p-2 rounded-xl bg-sky-50 hover:bg-sky-100 dark:bg-[#0a1f55] dark:hover:bg-[#122e7a] border border-sky-400/70 dark:border-[#1e5bff]/60 text-sky-700 dark:text-[#37c8ff] hover:text-slate-950 dark:hover:text-white transition shrink-0 active:scale-95"
                    title={`Ver ${srv.title} en mapa`}
                    aria-label={`Ver ${srv.title} en mapa`}
                  >
                    <MapPin className="w-4 h-4" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Botón único centralizado para las 13 Salas Médicas (CAPS) */}
      <div className="mt-3 flex justify-center">
        <button
          type="button"
          onClick={toggleSalasPanel}
          aria-expanded={healthPanelOpen}
          aria-controls="red-hospital-eva-peron"
          className={`w-full max-w-md min-h-[46px] py-2.5 px-4 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition active:scale-[0.99] whitespace-nowrap ${
            healthPanelOpen
              ? 'bg-teal-600 border-teal-500 text-white shadow-md'
              : 'bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/60 dark:hover:bg-teal-900/80 border-teal-400/70 dark:border-teal-500/50 text-teal-800 dark:text-teal-200 shadow-xs'
          }`}
        >
          <Building2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            {healthPanelOpen
              ? 'Ocultar Salas Médicas'
              : `Salas Médicas (${allCapsCenters.length}) · Red Eva Perón`}
          </span>
          {healthPanelOpen ? (
            <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Red centralizada de Salas Médicas / CAPS (solo visible al tocar el botón) */}
      {healthPanelOpen && (
        <div
          id="red-hospital-eva-peron"
          className="mt-3 p-3.5 sm:p-4 rounded-xl bg-white dark:bg-[#07122c] border border-teal-300/80 dark:border-teal-500/45 space-y-3"
        >
          <div className="flex flex-col items-center text-center gap-1 pb-2.5 border-b border-slate-200 dark:border-white/10">
            <h3 className="text-sm sm:text-base font-black font-heading text-slate-900 dark:text-white inline-flex items-center justify-center gap-1.5">
              <Building2 className="w-4 h-4 text-teal-600 dark:text-teal-300 shrink-0" aria-hidden="true" />
              <span>Salas Médicas (CAPS) · {filteredCapsCenters.length}</span>
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-600 dark:text-[#9db6dd]">
              Atención primaria centralizada · Dependientes del Hospital Municipal Eva Perón
            </p>
          </div>

          {/* Filtro centralizado por zona + buscador */}
          <div className="flex flex-col items-center gap-2 max-w-xl mx-auto w-full">
            <div className="flex items-center justify-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0a1838] border border-slate-200 dark:border-[#1e3f8f] overflow-x-auto max-w-full">
              <button
                type="button"
                onClick={() => {
                  setHealthAreaFilter('all');
                  setShowAllCaps(false);
                }}
                className={`min-h-[40px] px-3 py-1 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 ${
                  healthAreaFilter === 'all'
                    ? 'bg-white dark:bg-[#0e265e] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Todas ({allCapsCenters.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setHealthAreaFilter('punta_alta');
                  setShowAllCaps(false);
                }}
                className={`min-h-[40px] px-3 py-1 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 ${
                  healthAreaFilter === 'punta_alta'
                    ? 'bg-white dark:bg-[#0e265e] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Punta Alta ({puntaAltaCapsCount})
              </button>
              <button
                type="button"
                onClick={() => {
                  setHealthAreaFilter('partido');
                  setShowAllCaps(false);
                }}
                className={`min-h-[40px] px-3 py-1 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 ${
                  healthAreaFilter === 'partido'
                    ? 'bg-white dark:bg-[#0e265e] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Localidades ({partidoCapsCount})
              </button>
            </div>

            <div className="relative w-full max-w-md">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={healthQuery}
                onChange={(e) => setHealthQuery(e.target.value)}
                placeholder="Buscar barrio, calle o servicio..."
                aria-label="Buscar sala médica por barrio, calle o especialidad"
                className="w-full min-h-[44px] pl-9 pr-9 py-2 rounded-xl bg-slate-50 dark:bg-[#040a1b] border border-slate-300 dark:border-[#1e4594] text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 text-center focus:outline-none focus:border-teal-500 dark:focus:border-teal-400"
              />
              {healthQuery && (
                <button
                  type="button"
                  onClick={() => setHealthQuery('')}
                  aria-label="Limpiar búsqueda de salas médicas"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center absolute right-0 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {!healthReferenceOrigin && (
            <div className="max-w-md mx-auto flex flex-col items-center text-center gap-1.5 py-2 px-3 rounded-lg bg-slate-50 dark:bg-[#0a1838]/70 border border-slate-200 dark:border-[#1e3f8f]">
              <p className="text-[11px] text-slate-600 dark:text-[#9db6dd]">
                Activá GPS para ver primero las salas más cercanas a vos
              </p>
              <button
                type="button"
                onClick={onRequestCoords}
                className="min-h-[40px] px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap"
              >
                <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Activar GPS</span>
              </button>
            </div>
          )}

          {visibleCapsCenters.length === 0 ? (
            <div className="py-5 text-center space-y-2">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                No encontramos salas médicas para "{healthQuery}".
              </p>
              <button
                type="button"
                onClick={() => {
                  setHealthQuery('');
                  setHealthAreaFilter('all');
                }}
                className="min-h-[44px] px-4 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#0a1838] dark:hover:bg-[#122e7a] text-xs font-bold text-slate-800 dark:text-white"
              >
                Mostrar todas las salas
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-3xl mx-auto w-full">
              {visibleCapsCenters.map((center) => {
                const isExpanded = expandedCapsId === center.id;
                return (
                  <article
                    key={center.id}
                    className="p-3 rounded-xl bg-slate-50/80 dark:bg-[#040a1b]/90 border border-slate-200 dark:border-[#1e3f8f] flex flex-col items-center text-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedCapsId(isExpanded ? null : center.id)}
                      aria-expanded={isExpanded}
                      className="w-full flex flex-col items-center text-center gap-0.5 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 rounded-md"
                    >
                      <h4 className="text-sm font-black font-heading text-slate-900 dark:text-white leading-snug text-balance">
                        {center.name}
                      </h4>

                      {center.distMeters !== null && (
                        <span className="text-[11px] font-mono tabular-nums font-bold text-teal-700 dark:text-teal-300">
                          {formatPharmacyDistanceBadge(center.distMeters, { includeApprox: true })}
                        </span>
                      )}

                      <p className="text-xs text-slate-700 dark:text-slate-200 font-medium leading-snug">
                        {center.address}
                        {center.locality !== 'Punta Alta' ? ` · ${center.locality}` : ''}
                      </p>

                      {center.hoursSummary && (
                        <p className="text-[11px] text-slate-500 dark:text-[#9db6dd] leading-snug">
                          {center.hoursSummary}
                        </p>
                      )}

                      {(center.specialties?.length || center.notes) && (
                        <span className="mt-0.5 text-[11px] font-semibold text-teal-700 dark:text-teal-300 inline-flex items-center gap-1">
                          <span>{isExpanded ? 'Ocultar detalles' : 'Ver especialidades'}</span>
                          {isExpanded ? (
                            <ChevronUp className="w-3 h-3 shrink-0" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-3 h-3 shrink-0" aria-hidden="true" />
                          )}
                        </span>
                      )}
                    </button>

                    {isExpanded && (
                      <div className="w-full pt-1.5 border-t border-slate-200/80 dark:border-white/10 text-[11px] text-slate-600 dark:text-slate-300 space-y-1 text-center">
                        {center.specialties && center.specialties.length > 0 && (
                          <p className="font-semibold text-teal-800 dark:text-teal-300">
                            {center.specialties.join(' · ')}
                          </p>
                        )}
                        {center.notes && (
                          <p className="text-slate-500 dark:text-slate-400">{center.notes}</p>
                        )}
                      </div>
                    )}

                    {/* Botones centrados de acción rápida >= 44px */}
                    <div className="w-full pt-2 border-t border-slate-200/80 dark:border-white/10 flex items-center justify-center gap-2">
                      {center.directDial ? (
                        <button
                          type="button"
                          onClick={() => triggerDirectCall(center.directDial!, center.name, 'emergency')}
                          className="flex-1 min-h-[44px] py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition active:scale-95 whitespace-nowrap"
                        >
                          <Phone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span className="tabular-nums">{center.phoneDisplay}</span>
                        </button>
                      ) : (
                        <span className="flex-1 text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                          Presencial / Hosp. Eva Perón
                        </span>
                      )}

                      <a
                        href={getDirectionsUrl(
                          {
                            name: center.name,
                            address: center.address,
                            lat: center.lat,
                            lng: center.lng,
                            travelMode: center.areaGroup === 'partido' ? 'driving' : undefined
                          },
                          healthReferenceOrigin
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 min-h-[44px] py-2 px-3 rounded-xl bg-sky-50 hover:bg-sky-100 dark:bg-[#0a1f55] dark:hover:bg-[#122e7a] border border-sky-400/70 dark:border-[#1e5bff]/60 text-sky-800 dark:text-[#37c8ff] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                      >
                        <Navigation className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Cómo llegar</span>
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {filteredCapsCenters.length > CAPS_COMPACT_PREVIEW_LIMIT && !normalizedHealthQuery && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setShowAllCaps((prev) => !prev)}
                className="w-full max-w-md min-h-[44px] py-2 px-4 rounded-xl bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/50 dark:hover:bg-teal-900/70 border border-teal-300/70 dark:border-teal-500/40 text-teal-800 dark:text-teal-200 text-xs font-bold flex items-center justify-center gap-1.5 transition"
              >
                {showAllCaps ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {healthReferenceOrigin
                        ? `Ver solo las ${CAPS_COMPACT_PREVIEW_LIMIT} más cercanas`
                        : `Mostrar menos (${CAPS_COMPACT_PREVIEW_LIMIT})`}
                    </span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Ver las {hiddenCapsCount} salas restantes ({filteredCapsCenters.length} en total)</span>
                  </>
                )}
              </button>
            </div>
          )}

          <div className="pt-2.5 border-t border-slate-200 dark:border-white/10 flex flex-col items-center text-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            {evaPeronCenter?.secondaryDirectDial && (
              <button
                type="button"
                onClick={() =>
                  triggerDirectCall(
                    evaPeronCenter.secondaryDirectDial!,
                    `${evaPeronCenter.name} · Conmutador`,
                    'emergency'
                  )
                }
                className="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#0a1838] dark:hover:bg-[#122e7a] font-mono tabular-nums font-bold text-teal-700 dark:text-teal-300 transition whitespace-nowrap"
              >
                Conmutador Hospital Eva Perón: {evaPeronCenter.secondaryPhoneDisplay}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                playChirp('click');
                setHealthPanelOpen(false);
              }}
              className="min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 inline-flex items-center justify-center gap-1 transition whitespace-nowrap"
            >
              <ChevronUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Cerrar Salas Médicas</span>
            </button>
          </div>
        </div>
      )}

      {/* BLOQUE UNIFICADO: Ubicación del aviso + Contactos personales de auxilio */}
      <div className="mt-3.5 p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-[#07122c] border border-sky-300/80 dark:border-[#1e5bff]/50 space-y-3.5 shadow-xs">
        {/* Cabecera de ubicación humana (sin coordenadas técnicas crudas) */}
        <div className="flex flex-col items-center text-center gap-2">
          <div className="max-w-xl space-y-0.5">
            <h3 className="text-sm sm:text-base font-black font-heading text-slate-900 dark:text-white inline-flex items-center justify-center gap-1.5">
              <Send className="w-4 h-4 text-sky-600 dark:text-[#37c8ff] shrink-0" aria-hidden="true" />
              <span>Avisar con tu ubicación y ficha</span>
            </h3>

            {manualAccidentCoords ? (
              <p className="text-xs font-semibold text-sky-700 dark:text-cyan-300">
                Esquina fijada: {manualAccidentCoords.label}
                {activeEmergencyCoords && (
                  <>
                    {' · '}
                    <a
                      href={`https://www.google.com/maps?q=${activeEmergencyCoords.lat},${activeEmergencyCoords.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline hover:opacity-80 inline-flex items-center gap-0.5"
                    >
                      <span>Ver mapa</span>
                      <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                    </a>
                  </>
                )}
              </p>
            ) : activeEmergencyCoords ? (
              <p
                className={`text-xs font-semibold ${
                  freshness?.isStale
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {freshness?.isStale ? 'Última ubicación conocida' : 'Ubicación lista'} ·{' '}
                {describePuntaAltaLocation(activeEmergencyCoords)}
                {' · '}
                <a
                  href={`https://www.google.com/maps?q=${activeEmergencyCoords.lat},${activeEmergencyCoords.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:opacity-80 inline-flex items-center gap-0.5"
                >
                  <span>Ver mapa</span>
                  <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                </a>
              </p>
            ) : (
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                {gpsStatus || 'Sin señal GPS — activá GPS o indicá tu esquina antes de avisar'}
              </p>
            )}
          </div>

          <div className="flex items-center justify-center gap-2 flex-wrap">
            {manualAccidentCoords ? (
              <button
                type="button"
                onClick={() => {
                  setManualAccidentCoords(null);
                  onRequestCoords();
                }}
                className="min-h-[44px] py-2 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs text-white font-bold inline-flex items-center gap-1.5 transition whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Volver a GPS</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onRequestCoords}
                className="min-h-[44px] py-2 px-3.5 rounded-xl bg-sky-50 hover:bg-sky-100 dark:bg-[#0a1f55] dark:hover:bg-[#122e7a] border border-sky-400/70 dark:border-[#37c8ff]/60 text-xs text-sky-700 dark:text-[#37c8ff] hover:text-slate-950 dark:hover:text-white font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{activeEmergencyCoords ? 'Actualizar GPS' : 'Activar GPS'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setShowCornerPicker((v) => !v);
                setCornerError('');
              }}
              className="min-h-[44px] py-2 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#0a1838] dark:hover:bg-[#122e7a] border border-slate-300 dark:border-[#1e3f8f] text-xs text-slate-800 dark:text-cyan-200 font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap"
              title="Indicar esquina exacta si el GPS está bloqueado o estás en vía pública"
            >
              {showCornerPicker ? (
                <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Edit3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{showCornerPicker ? 'Cerrar' : 'Marcar esquina'}</span>
            </button>
          </div>
        </div>

        {showCornerPicker && (
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#040a1b] border border-sky-400/60 dark:border-cyan-400/50 space-y-2 text-xs animate-fade-in max-w-xl mx-auto">
            <p className="text-[11px] font-bold text-sky-700 dark:text-cyan-300 text-center">
              ¿En qué calle o esquina estás?
            </p>
            <form onSubmit={handleApplyCorner} className="flex gap-2">
              <input
                type="text"
                value={cornerInput}
                onChange={(e) => {
                  setCornerInput(e.target.value);
                  if (cornerError) setCornerError('');
                }}
                placeholder="Ej: Brown y Paso, Espora 428, Ruta 249..."
                className="flex-1 min-h-[44px] py-1.5 px-2.5 rounded-lg bg-white dark:bg-[#071330] border border-slate-300 dark:border-[#1e4594] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-gray-500 text-xs focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
              />
              <button
                type="submit"
                disabled={isResolvingCorner}
                className="min-h-[44px] py-1.5 px-3.5 rounded-lg bg-sky-600 dark:bg-cyan-500 hover:bg-sky-500 dark:hover:bg-cyan-400 disabled:opacity-60 text-white dark:text-black font-bold text-xs shrink-0 whitespace-nowrap"
              >
                {isResolvingCorner ? 'Buscando…' : 'Fijar punto'}
              </button>
            </form>
            {cornerError && (
              <p className="text-[11px] text-red-600 dark:text-red-300 font-semibold text-center">
                {cornerError}
              </p>
            )}
            <div className="flex flex-wrap justify-center gap-1.5 pt-0.5">
              {POPULAR_PUNTA_ALTA_SPOTS.slice(0, 6).map((spot) => (
                <button
                  key={spot.id}
                  type="button"
                  onClick={() => {
                    playChirp('click');
                    setManualAccidentCoords({
                      ...spot.coords,
                      source: 'manual',
                      label: spot.label
                    });
                    setShowCornerPicker(false);
                  }}
                  className="px-2.5 py-1.5 rounded-md bg-white hover:bg-sky-50 dark:bg-[#0a1838] dark:hover:bg-[#122e7a] border border-slate-300 dark:border-[#1e3f8f] text-[11px] text-slate-700 dark:text-gray-200 transition"
                >
                  {spot.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Contactos personales de auxilio integrados */}
        <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2.5">
          {personalContacts.length > 0 ? (
            <div className={contactsContainerClass}>
              {personalContacts.map((c, idx) => (
                <div
                  key={`${c.label}-${idx}`}
                  className={`p-3 rounded-xl bg-slate-50/90 dark:bg-[#040a1b] border border-slate-200 dark:border-[#1e3f8f] flex flex-col items-center text-center justify-between gap-2 ${
                    isSingleContact ? 'shadow-sm' : ''
                  }`}
                >
                  <div className="min-w-0 w-full space-y-0.5">
                    <span className="inline-block text-[10px] font-mono font-bold uppercase tracking-wider text-sky-700 dark:text-cyan-300">
                      {c.label}
                    </span>
                    <div className="text-base sm:text-lg font-black font-mono tabular-nums text-slate-900 dark:text-white tracking-tight truncate">
                      {c.phone}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 w-full">
                    <button
                      type="button"
                      onClick={() => triggerDirectCall(c.phone, `Contacto: ${c.label}`, 'contact')}
                      className="min-h-[44px] py-1.5 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center justify-center gap-1 active:scale-95 shadow-xs whitespace-nowrap"
                    >
                      <Phone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Llamar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openWhatsAppMessage(c.phone, c.label)}
                      disabled={!isFichaComplete}
                      aria-disabled={!isFichaComplete}
                      className={`min-h-[44px] py-1.5 px-2.5 rounded-lg border text-xs font-bold transition flex items-center justify-center gap-1 whitespace-nowrap ${
                        !isFichaComplete
                          ? 'bg-slate-100 dark:bg-[#060f26] border-slate-200 dark:border-[#162b63] text-slate-400 dark:text-slate-500 cursor-not-allowed opacity-70'
                          : 'bg-emerald-50 dark:bg-emerald-950/80 border-emerald-500/75 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900 active:scale-95'
                      }`}
                      title={
                        !isFichaComplete
                          ? `Completá tu Ficha Médica (${missingFichaFields.join(', ')}) para avisar por WhatsApp`
                          : activePointSummary
                            ? `Enviar aviso por WhatsApp con ${activePointSummary}`
                            : 'Enviar aviso por WhatsApp'
                      }
                    >
                      <Send className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>WhatsApp</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="max-w-md mx-auto flex flex-col items-center text-center gap-2 py-1">
              <p className="text-xs text-slate-700 dark:text-slate-200">
                {hasBasicFichaData
                  ? 'Agregá al menos un contacto de emergencia en tu Ficha Médica para activar los avisos por WhatsApp.'
                  : 'Completá tu Ficha Médica (tus datos y contactos) para activar tus avisos de auxilio por WhatsApp.'}
              </p>
              {onOpenMedicalForm && (
                <button
                  type="button"
                  onClick={onOpenMedicalForm}
                  className="min-h-[44px] py-2 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition active:scale-95 whitespace-nowrap"
                >
                  <UserPlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{hasBasicFichaData ? 'Cargar mis contactos' : 'Completar ficha y contactos'}</span>
                </button>
              )}
            </div>
          )}

          {/* Envío libre / copia rápida */}
          <div className="max-w-xl mx-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => openWhatsAppMessage()}
              disabled={!isFichaComplete}
              aria-disabled={!isFichaComplete}
              title={
                !isFichaComplete
                  ? `Completá tu Ficha Médica (${missingFichaFields.join(', ')}) para elegir contacto en WhatsApp`
                  : 'Elegir cualquier contacto en WhatsApp para enviar alerta y ubicación'
              }
              className={`min-h-[44px] py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                !isFichaComplete
                  ? 'bg-slate-100/70 dark:bg-[#060f26] border-slate-200 dark:border-[#162b63] text-slate-400 dark:text-slate-500 cursor-not-allowed opacity-70'
                  : 'bg-sky-50 hover:bg-sky-100 dark:bg-[#0a1f55] dark:hover:bg-[#122e7a] border-sky-500/70 dark:border-[#1e5bff] text-sky-800 dark:text-white active:scale-95'
              }`}
            >
              <Share2
                className={`w-3.5 h-3.5 shrink-0 ${
                  isFichaComplete ? 'text-sky-600 dark:text-[#37c8ff]' : 'text-slate-400 dark:text-slate-500'
                }`}
                aria-hidden="true"
              />
              <span>Elegir otro contacto en WhatsApp</span>
            </button>

            <button
              type="button"
              onClick={handleCopyAlert}
              disabled={!isFichaComplete}
              aria-disabled={!isFichaComplete}
              title={
                !isFichaComplete
                  ? `Completá tu Ficha Médica (${missingFichaFields.join(', ')}) para activar Copiar alerta y mapa`
                  : 'Copiar alerta médica y enlace de mapa'
              }
              className={`min-h-[44px] py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                !isFichaComplete
                  ? 'bg-slate-100/70 dark:bg-[#060f26] border-slate-200 dark:border-[#162b63] text-slate-400 dark:text-slate-500 cursor-not-allowed opacity-70'
                  : copiedAlert
                    ? 'bg-emerald-600 border-emerald-500 text-white active:scale-95'
                    : 'bg-slate-100 hover:bg-slate-200 dark:bg-[#0a1838] dark:hover:bg-[#122e7a] border-slate-300 dark:border-[#1e3f8f] text-slate-800 dark:text-slate-100 active:scale-95'
              }`}
            >
              {copiedAlert ? (
                <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{copiedAlert ? 'Alerta y mapa copiados' : 'Copiar alerta y mapa'}</span>
            </button>
          </div>

          {!isFichaComplete && (
            <p className="text-[11px] text-amber-700 dark:text-amber-300 text-center">
              Activá estos envíos completando tu Ficha Médica (faltan: {missingFichaFields.join(', ')}).
            </p>
          )}
        </div>
      </div>

      {/* HISTORIAL DE ALERTAS (Plegado por defecto para no recargar el celular) */}
      <div className="mt-3 rounded-xl bg-white dark:bg-[#07122c] border border-slate-200 dark:border-[#1e3f8f]">
        <button
          type="button"
          onClick={() => {
            playChirp('click');
            setShowHistoryPanel((prev) => !prev);
          }}
          aria-expanded={showHistoryPanel}
          className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-2 text-left rounded-xl hover:bg-slate-50 dark:hover:bg-white/5 transition"
        >
          <div className="flex items-center gap-2 min-w-0">
            <History className="w-4 h-4 text-sky-700 dark:text-[#37c8ff] shrink-0" aria-hidden="true" />
            <span className="text-xs sm:text-sm font-bold font-heading text-slate-900 dark:text-white truncate">
              Historial de alertas enviadas
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-[#9db6dd] whitespace-nowrap">
              · {alertHistory.length}
            </span>
          </div>
          {showHistoryPanel ? (
            <ChevronUp className="w-4 h-4 text-slate-500 dark:text-slate-300 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-300 shrink-0" aria-hidden="true" />
          )}
        </button>

        {showHistoryPanel && (
          <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-200 dark:border-white/10 space-y-2">
            {alertHistory.length === 0 ? (
              <p className="text-xs text-slate-600 dark:text-[#9db6dd] text-center py-1">
                Todavía no enviaste alertas con tu ubicación por WhatsApp desde este dispositivo.
              </p>
            ) : (
              <div className="space-y-1.5">
                <ul className="divide-y divide-slate-100 dark:divide-white/10">
                  {(showAllHistory ? alertHistory : alertHistory.slice(0, 5)).map((item) => (
                    <li
                      key={item.id}
                      className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                    >
                      <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {item.contactLabel}
                        </span>
                        {item.contactPhone && (
                          <span className="font-mono tabular-nums text-slate-600 dark:text-[#9db6dd]">
                            · {item.contactPhone}
                          </span>
                        )}
                        {item.locationSummary && (
                          <span className="text-slate-600 dark:text-slate-300 truncate max-w-xs">
                            · {item.locationSummary}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#9db6dd] whitespace-nowrap shrink-0">
                        {formatAlertTimestamp(item.sentAt)}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="flex items-center justify-between gap-2 pt-1">
                  {alertHistory.length > 5 ? (
                    <button
                      type="button"
                      onClick={() => setShowAllHistory((prev) => !prev)}
                      className="min-h-[40px] text-xs font-semibold text-sky-700 dark:text-[#37c8ff] hover:underline"
                    >
                      {showAllHistory ? 'Mostrar menos' : `Ver historial completo (${alertHistory.length})`}
                    </button>
                  ) : (
                    <span />
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      playChirp('click');
                      clearAlertHistory();
                      setAlertHistory([]);
                      setShowAllHistory(false);
                    }}
                    className="min-h-[40px] px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-300 transition flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Limpiar</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
