import React, { useEffect, useRef, useState } from 'react';
import {
  Compass,
  MapPin,
  Phone,
  Send,
  ExternalLink,
  RefreshCw,
  QrCode,
  ShieldCheck,
  Navigation,
  ChevronDown,
  ChevronUp,
  CheckSquare,
  Square,
  AlertTriangle,
  Search,
  Loader2,
  X,
  Wind
} from 'lucide-react';
import {
  Coordinates,
  DEFAULT_PUNTA_ALTA_COORDS,
  calculateDistanceKm,
  calculateHaversineDistanceMeters,
  estimateCoordsFromPuntaAltaAddress,
  isVerifiedEmergencyCoords,
  isCoarseLocation,
  isWithinPuntaAltaArea,
  getNearbyMapSearchUrl,
  getDirectionsUrl,
  getCoordsFreshnessInfo,
  reverseGeocodeDetailedLocation,
  geocodeAnyCityOrPlace,
  fetchNearbyTravelerServices,
  fetchTravelerOverview,
  formatPharmacyDistanceBadge,
  ResolvedPlaceInfo,
  TravelerServiceCategory,
  NearbyServiceResult
} from '../utils/geo';
import {
  MedicalRecord,
  buildSosMessage,
  hasCompletePersonalFicha,
  getMissingCoreFichaFields
} from '../utils/medicalData';
import { triggerDirectCall, formatWhatsAppNumber, playChirp, openExternalUrl } from '../utils/callHandler';
import {
  getLiveWeatherReport,
  LiveWeatherReport,
  WeatherTargetLocation
} from '../utils/weatherService';
import { LocalityAlertMap } from './LocalityAlertMap';
import { WeatherAlarmStrip } from './WeatherAlarmStrip';
import { WeatherAlarmLevel } from '../utils/weatherAlarm';
import {
  RouteWeatherSentinelCard,
  useRouteWeatherSentinel
} from './RouteWeatherSentinelCard';
import {
  MAX_WATCHED_DESTINATIONS,
  addWatchedDestination,
  enableRouteSentinelWithPermission,
  normalizeRouteLocationKey,
  removeWatchedDestination
} from '../utils/routeWeatherMonitor';

const TRAVELER_STORAGE_KEY = 'vortex_traveler_mode_v1';
const TRAVELER_CHECKLIST_KEY = 'vortex_traveler_checklist_v1';

interface TravelerModeSectionProps {
  coords: Coordinates | null;
  ipFallback?: Coordinates | null;
  onRequestCoords: () => void;
  gpsStatus: string;
  medicalRecord: MedicalRecord | null;
  onOpenQrModal: () => void;
  isOperatorOrTestMode?: boolean;
  onTravelerWeatherTargetChange?: (target: WeatherTargetLocation | null) => void;
}

const NATIONAL_ROUTE_NUMBERS = [
  { id: '911', number: '911', title: 'Policía / Emergencias', subtitle: 'Red Nacional 24hs', icon: '🚓' },
  { id: '107', number: '107', title: 'SAME / Ambulancia', subtitle: 'Urgencia Médica', icon: '🚑' },
  { id: '100', number: '100', title: 'Bomberos', subtitle: 'Rescate en ruta', icon: '🚒' },
  { id: '103', number: '103', title: 'Defensa Civil', subtitle: 'Clima / Temporales', icon: '🛟' },
  { id: '106', number: '106', title: 'Prefectura Naval', subtitle: 'Emergencias Costeras', icon: '⚓' },
  { id: '149', number: '149', title: 'Asistencia Vial', subtitle: 'Ayuda en rutas arg.', icon: '🛣️' }
];

const SERVICE_CATEGORIES: Array<{
  id: TravelerServiceCategory;
  icon: string;
  label: string;
  mapsQuery: string;
  tileClasses: string;
}> = [
  {
    id: 'hospital',
    icon: '🏥',
    label: 'Hospital / Guardia',
    mapsQuery: 'hospital guardia medica emergencias',
    tileClasses:
      'bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/60 border-rose-300 dark:border-rose-500/60'
  },
  {
    id: 'pharmacy',
    icon: '💊',
    label: 'Farmacia',
    mapsQuery: 'farmacia de turno abierta',
    tileClasses:
      'bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border-emerald-300 dark:border-emerald-500/60'
  },
  {
    id: 'police',
    icon: '🚓',
    label: 'Comisaría',
    mapsQuery: 'comisaria policia',
    tileClasses:
      'bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 border-blue-300 dark:border-blue-500/60'
  },
  {
    id: 'fuel',
    icon: '⛽',
    label: 'Estación de Servicio',
    mapsQuery: 'estacion de servicio combustible',
    tileClasses:
      'bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 border-amber-300 dark:border-amber-500/60'
  }
];

const EMPTY_OVERVIEW: Record<TravelerServiceCategory, NearbyServiceResult[]> = {
  hospital: [],
  pharmacy: [],
  police: [],
  fuel: []
};

const DEFAULT_CHECKLIST = [
  { id: 'qr', label: 'Credencial QR / Llavero Vortex ID visible y offline', checked: false },
  { id: 'docs', label: 'DNI, carnet de Obra Social y seguro automotor', checked: false },
  { id: 'kit', label: 'Botiquín, balizas, chaleco refractario y matafuego', checked: false }
];

function parseTravelerSearchIntent(raw: string): {
  category: TravelerServiceCategory | null;
  remainingLocality: string;
} {
  const normalized = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const patterns: Array<{ cat: TravelerServiceCategory; regex: RegExp }> = [
    {
      cat: 'fuel',
      regex: /\b(estaciones? de servicio|estacion de servicio|combustible|nafta|gasoil|gnc|ypf|shell|axion|puma energy|puma|axion energy)\b/g
    },
    {
      cat: 'hospital',
      regex: /\b(hospitales?|guardia medica|guardia|clinicas?|sanatorios?|salas? medicas?|centro de salud)\b/g
    },
    {
      cat: 'pharmacy',
      regex: /\b(farmacias?|botica)\b/g
    },
    {
      cat: 'police',
      regex: /\b(comisarias?|policias?|destacamentos?)\b/g
    }
  ];

  let matchedCategory: TravelerServiceCategory | null = null;
  let cleaned = normalized;

  for (const { cat, regex } of patterns) {
    if (regex.test(cleaned)) {
      matchedCategory = cat;
      cleaned = cleaned.replace(regex, ' ');
      break;
    }
  }

  if (!matchedCategory) {
    return { category: null, remainingLocality: raw.trim() };
  }

  const remainingLocality = cleaned
    .replace(/\b(en|cerca de|cerca|de|la|el|las|los|mas cercana|mas cercano|por|aca)\b/g, ' ')
    .replace(/[,·-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return { category: matchedCategory, remainingLocality };
}

export const TravelerModeSection: React.FC<TravelerModeSectionProps> = ({
  coords,
  ipFallback,
  onRequestCoords,
  gpsStatus,
  medicalRecord,
  onOpenQrModal,
  onTravelerWeatherTargetChange
}) => {
  // Only accept device coords that are genuinely accurate (reject coarse >1500m ISP/IP guesses automatically)
  const accurateDeviceCoords =
    coords && isVerifiedEmergencyCoords(coords) && !isCoarseLocation(coords) ? coords : null;
  const coarseHintCoords =
    coords && isCoarseLocation(coords) ? coords : ipFallback && isCoarseLocation(ipFallback) ? ipFallback : null;

  const isOutsidePuntaAlta = Boolean(
    accurateDeviceCoords && !isWithinPuntaAltaArea(accurateDeviceCoords)
  );

  const [manualEnabled, setManualEnabled] = useState<boolean>(false);
  const [dismissedAutoExpand, setDismissedAutoExpand] = useState<boolean>(false);
  const [customCityQuery, setCustomCityQuery] = useState<string>('');
  const [manualOrigin, setManualOrigin] = useState<{
    coords: Coordinates;
    place: ResolvedPlaceInfo;
  } | null>(null);
  const [isLocatingCity, setIsLocatingCity] = useState<boolean>(false);
  const [citySearchError, setCitySearchError] = useState<string>('');
  const cityInputRef = useRef<HTMLInputElement>(null);

  const [resolvedPlace, setResolvedPlace] = useState<ResolvedPlaceInfo | null>(null);
  const [coarseResolvedPlace, setCoarseResolvedPlace] = useState<ResolvedPlaceInfo | null>(null);

  const [overviewServices, setOverviewServices] =
    useState<Record<TravelerServiceCategory, NearbyServiceResult[]>>(EMPTY_OVERVIEW);
  const [isLoadingOverview, setIsLoadingOverview] = useState<boolean>(false);
  const [overviewDone, setOverviewDone] = useState<boolean>(false);

  const [selectedCategory, setSelectedCategory] = useState<TravelerServiceCategory | null>(null);
  const [showTravelerCaps, setShowTravelerCaps] = useState<boolean>(false);
  const [nearbyServices, setNearbyServices] = useState<NearbyServiceResult[]>([]);
  const [isSearchingServices, setIsSearchingServices] = useState<boolean>(false);
  const [serviceSearchDone, setServiceSearchDone] = useState<boolean>(false);
  const [travelerWeather, setTravelerWeather] = useState<LiveWeatherReport | null>(null);
  const [loadingTravelerWeather, setLoadingTravelerWeather] = useState<boolean>(false);

  const [showChecklist, setShowChecklist] = useState<boolean>(false);
  const [checklist, setChecklist] = useState<Array<{ id: string; label: string; checked: boolean }>>(() => {
    try {
      const raw = localStorage.getItem(TRAVELER_CHECKLIST_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_CHECKLIST;
  });

  const isExpanded = manualEnabled || (isOutsidePuntaAlta && !dismissedAutoExpand);
  const hasRecord = hasCompletePersonalFicha(medicalRecord);
  const missingFichaFields = getMissingCoreFichaFields(medicalRecord);

  // Active reference coordinate: real GPS governs user's real location; manualOrigin is only a consulted destination or offline fallback
  const activeCoords = manualOrigin?.coords || accurateDeviceCoords;
  const activePlace = manualOrigin?.place || resolvedPlace;
  const { sentinelState, wakeLockActive } = useRouteWeatherSentinel(
    accurateDeviceCoords,
    resolvedPlace
  );
  const freshness = !manualOrigin && accurateDeviceCoords ? getCoordsFreshnessInfo(accurateDeviceCoords) : null;
  const remoteGapKm =
    manualOrigin && accurateDeviceCoords
      ? Math.round(
          calculateDistanceKm(
            accurateDeviceCoords.lat,
            accurateDeviceCoords.lng,
            manualOrigin.coords.lat,
            manualOrigin.coords.lng
          )
        )
      : 0;
  const isConsultingRemoteCity = Boolean(manualOrigin && accurateDeviceCoords && remoteGapKm >= 2);
  const realGpsPlaceLabel =
    resolvedPlace?.locality ||
    (accurateDeviceCoords && isWithinPuntaAltaArea(accurateDeviceCoords) ? 'Punta Alta' : 'tu ubicación actual');

  const getRealDistanceMeters = (item: NearbyServiceResult): number => {
    const refCoords = manualOrigin?.coords || accurateDeviceCoords;
    if (refCoords) {
      return calculateHaversineDistanceMeters(
        refCoords.lat,
        refCoords.lng,
        item.lat,
        item.lng
      );
    }
    return item.distMeters;
  };

  // Reset manual destination automatically when user clears the input and refreshes real GPS anywhere in the app
  useEffect(() => {
    const handleRealGpsUpdated = () => {
      if (!customCityQuery.trim()) {
        setManualOrigin(null);
        setCitySearchError('');
        onTravelerWeatherTargetChange?.(null);
      }
    };
    window.addEventListener('vortex_real_gps_updated', handleRealGpsUpdated);
    return () => window.removeEventListener('vortex_real_gps_updated', handleRealGpsUpdated);
  }, [customCityQuery, onTravelerWeatherTargetChange]);

  // Resolve city/province for coarse hint so desktop/indoor users can optionally use it in 1 click
  useEffect(() => {
    if (!isExpanded || !coarseHintCoords || accurateDeviceCoords || manualOrigin) {
      setCoarseResolvedPlace(null);
      return;
    }
    let active = true;
    reverseGeocodeDetailedLocation(coarseHintCoords).then((info) => {
      if (active) setCoarseResolvedPlace(info);
    });
    return () => {
      active = false;
    };
  }, [isExpanded, coarseHintCoords?.lat, coarseHintCoords?.lng, Boolean(accurateDeviceCoords), Boolean(manualOrigin)]);

  // Keep GPS resolvedPlace updated when accurateDeviceCoords changes (even while exploring another city)
  useEffect(() => {
    if (!isExpanded || !accurateDeviceCoords) {
      if (!accurateDeviceCoords) setResolvedPlace(null);
      return;
    }
    if (isWithinPuntaAltaArea(accurateDeviceCoords)) {
      setResolvedPlace({
        displayLabel: 'Punta Alta, Buenos Aires',
        searchLocality: 'Punta Alta, Buenos Aires, Argentina',
        locality: 'Punta Alta',
        state: 'Buenos Aires',
        road: ''
      });
      return;
    }
    let active = true;
    reverseGeocodeDetailedLocation(accurateDeviceCoords).then((info) => {
      if (active && info) setResolvedPlace(info);
    });
    return () => {
      active = false;
    };
  }, [isExpanded, accurateDeviceCoords?.lat, accurateDeviceCoords?.lng]);

  // Automatically resolve locality/province AND load all 4 service categories whenever activeCoords updates
  useEffect(() => {
    if (!isExpanded || !activeCoords) {
      setOverviewServices(EMPTY_OVERVIEW);
      setOverviewDone(false);
      return;
    }

    let active = true;
    setIsLoadingOverview(true);
    setOverviewDone(false);

    fetchTravelerOverview(activeCoords)
      .then((res) => {
        if (!active) return;
        if (!manualOrigin && res.place) {
          setResolvedPlace(res.place);
        }
        setOverviewServices(res.services);
        setOverviewDone(true);
      })
      .finally(() => {
        if (active) setIsLoadingOverview(false);
      });

    return () => {
      active = false;
    };
  }, [isExpanded, Boolean(manualOrigin), activeCoords?.lat, activeCoords?.lng]);

  // Sync live SMN weather & alerts for the active traveler GPS or chosen city
  useEffect(() => {
    if (!activeCoords) {
      setTravelerWeather(null);
      setLoadingTravelerWeather(false);
      onTravelerWeatherTargetChange?.(null);
      return;
    }

    const labelStr = activePlace
      ? [activePlace.locality, activePlace.state].filter(Boolean).join(', ') || activePlace.displayLabel
      : undefined;

    const target: WeatherTargetLocation = {
      lat: activeCoords.lat,
      lng: activeCoords.lng,
      label: labelStr,
      locality: activePlace?.locality,
      province: activePlace?.state,
      source: manualOrigin ? 'traveler' : 'gps'
    };

    // Main top weather card always stays locked to real GPS when GPS is available;
    // only forward manual destination if user has no GPS signal at all.
    if (accurateDeviceCoords) {
      onTravelerWeatherTargetChange?.(null);
    } else if (!isWithinPuntaAltaArea(activeCoords)) {
      onTravelerWeatherTargetChange?.(target);
    } else {
      onTravelerWeatherTargetChange?.(null);
    }

    if (!isExpanded) return;

    let active = true;
    setTravelerWeather(null);
    setLoadingTravelerWeather(true);
    getLiveWeatherReport(false, target)
      .then((res) => {
        if (active) setTravelerWeather(res);
      })
      .finally(() => {
        if (active) setLoadingTravelerWeather(false);
      });

    return () => {
      active = false;
    };
  }, [
    isExpanded,
    activeCoords?.lat,
    activeCoords?.lng,
    activePlace?.displayLabel,
    activePlace?.locality,
    activePlace?.state,
    Boolean(manualOrigin),
    isOutsidePuntaAlta
  ]);

  // Keep expanded category list synced with overview or refresh if missing
  useEffect(() => {
    if (!isExpanded || !selectedCategory || !activeCoords) {
      setNearbyServices([]);
      setServiceSearchDone(false);
      return;
    }

    const fromOverview = overviewServices[selectedCategory];
    if (overviewDone) {
      if (fromOverview && fromOverview.length > 0) {
        setNearbyServices(fromOverview);
        setServiceSearchDone(true);
        setIsSearchingServices(false);
        return;
      }
    }

    if (isLoadingOverview) {
      setIsSearchingServices(true);
      return;
    }

    let active = true;
    setIsSearchingServices(true);
    setServiceSearchDone(false);
    fetchNearbyTravelerServices(selectedCategory, activeCoords)
      .then((results) => {
        if (active) {
          setNearbyServices(results);
          setServiceSearchDone(true);
        }
      })
      .finally(() => {
        if (active) setIsSearchingServices(false);
      });
    return () => {
      active = false;
    };
  }, [isExpanded, selectedCategory, activeCoords?.lat, activeCoords?.lng, overviewDone, isLoadingOverview, overviewServices]);

  const handleToggleTravelerMode = () => {
    playChirp('click');
    const next = !isExpanded;
    setManualEnabled(next);
    if (!next && isOutsidePuntaAlta) {
      setDismissedAutoExpand(true);
    } else if (next) {
      setDismissedAutoExpand(false);
    }
    try {
      localStorage.setItem(TRAVELER_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // ignore
    }
  };

  const activatePuntaAltaHomeOrigin = (targetCategory?: TravelerServiceCategory | null) => {
    const puntaAltaPlace: ResolvedPlaceInfo = {
      displayLabel: 'Punta Alta, Buenos Aires',
      searchLocality: 'Punta Alta, Buenos Aires, Argentina',
      locality: 'Punta Alta',
      state: 'Buenos Aires',
      road: ''
    };
    setManualOrigin({
      coords: {
        ...DEFAULT_PUNTA_ALTA_COORDS,
        source: 'manual',
        timestamp: Date.now(),
        label: 'Punta Alta, Buenos Aires'
      },
      place: puntaAltaPlace
    });
    setSelectedCategory(targetCategory || selectedCategory || 'fuel');
  };

  const savedDomicilioCoords = medicalRecord?.domicilio
    ? estimateCoordsFromPuntaAltaAddress(medicalRecord.domicilio)
    : null;

  const activateSavedDomicilioOrigin = (targetCategory?: TravelerServiceCategory | null) => {
    if (!savedDomicilioCoords || !medicalRecord?.domicilio) return;
    const domText = medicalRecord.domicilio.trim();
    const domPlace: ResolvedPlaceInfo = {
      displayLabel: `${domText} · Punta Alta, Buenos Aires`,
      searchLocality: 'Punta Alta, Buenos Aires, Argentina',
      locality: 'Punta Alta',
      state: 'Buenos Aires',
      road: domText
    };
    setManualOrigin({
      coords: {
        ...savedDomicilioCoords,
        source: 'manual',
        timestamp: Date.now(),
        label: domText
      },
      place: domPlace
    });
    setSelectedCategory(targetCategory || selectedCategory || 'pharmacy');
  };

  const handleManualCitySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = customCityQuery.trim();
    if (!q) return;

    playChirp('click');
    setCitySearchError('');

    const intent = parseTravelerSearchIntent(q);
    if (intent.category) {
      setSelectedCategory(intent.category);

      // User typed ONLY a service (e.g. "estación de servicio" or "farmacia") without a city:
      // search right from their active GPS/domicilio or anchor on Punta Alta.
      if (intent.remainingLocality.length < 3) {
        if (activeCoords) {
          playChirp('success');
          return;
        }
        if (savedDomicilioCoords) {
          playChirp('success');
          activateSavedDomicilioOrigin(intent.category);
          return;
        }
        if (coarseHintCoords) {
          playChirp('success');
          handleUseCoarseArea();
          return;
        }
        playChirp('success');
        activatePuntaAltaHomeOrigin(intent.category);
        return;
      }
    }

    const localityToSearch = intent.category ? intent.remainingLocality : q;
    const normLocSearch = localityToSearch
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
    const explicitlyTargetsPuntaAlta = /\b(punta alta|coronel rosales|cnel rosales|pehuen|puerto belgrano|villa del mar|ciudad atlantida|nueva bahia blanca|albatros|villa maio|villa laura)\b/.test(
      normLocSearch
    );
    const mentionsAnyOtherProvince = /\b(entre rios|santa fe|cordoba|mendoza|salta|jujuy|tucuman|catamarca|la rioja|san juan|san luis|la pampa|neuquen|rio negro|chubut|santa cruz|tierra del fuego|formosa|chaco|corrientes|misiones|santiago del estero|caba|capital federal|malvinas|puerto argentino|bs as|bsas|pba|tdf)\b/.test(
      normLocSearch
    );
    const isBuenosAiresCityQuery =
      !explicitlyTargetsPuntaAlta &&
      (/\bbuenos aires\b/.test(normLocSearch) || /,/.test(localityToSearch)) &&
      !/\b\d{1,5}\b/.test(normLocSearch.replace(/\b(9 de julio|25 de mayo|3 de febrero|12 de octubre|11 de septiembre|1 de mayo)\b/g, ''));
    const isSingleLocalCityWord = /^(rivadavia|mitre|colon|roca|paso|brown|urquiza|pellegrini|alem|saavedra|espora|belgrano|9 de julio|25 de mayo|irigoyen|yrigoyen|tucuman|sarmiento)$/.test(
      normLocSearch
    );
    const isLikelyLocalStreet =
      explicitlyTargetsPuntaAlta ||
      (!mentionsAnyOtherProvince &&
        !isBuenosAiresCityQuery &&
        !isSingleLocalCityWord &&
        (/\b\d{1,5}\b/.test(normLocSearch) || /\b(y|esq|esquina)\b/.test(normLocSearch)));

    const cleanedStreetCandidate = localityToSearch
      .replace(/,?\s*punta alta.*$/i, '')
      .replace(/,?\s*buenos aires.*$/i, '')
      .trim();
    const localStreetCoords = isLikelyLocalStreet
      ? estimateCoordsFromPuntaAltaAddress(cleanedStreetCandidate)
      : null;

    if (localStreetCoords) {
      playChirp('success');
      const localPlace: ResolvedPlaceInfo = {
        displayLabel: `${cleanedStreetCandidate} · Punta Alta, Buenos Aires`,
        searchLocality: 'Punta Alta, Buenos Aires, Argentina',
        locality: 'Punta Alta',
        state: 'Buenos Aires',
        road: cleanedStreetCandidate
      };
      setManualOrigin({
        coords: {
          ...localStreetCoords,
          source: 'manual',
          timestamp: Date.now(),
          label: cleanedStreetCandidate
        },
        place: localPlace
      });
      if (intent.category) {
        setSelectedCategory(intent.category);
      } else if (!selectedCategory) {
        setSelectedCategory('pharmacy');
      }
      return;
    }

    setIsLocatingCity(true);
    try {
      const hit = await geocodeAnyCityOrPlace(localityToSearch);
      if (hit) {
        playChirp('success');
        setManualOrigin(hit);
        if (intent.category) {
          setSelectedCategory(intent.category);
        } else if (!selectedCategory) {
          setSelectedCategory('hospital');
        }
      } else {
        setCitySearchError('No pudimos ubicar esa localidad. Probá con nombre y provincia (ej: "Punta Alta" o "Villa Carlos Paz, Córdoba").');
      }
    } finally {
      setIsLocatingCity(false);
    }
  };

  const handleUseCoarseArea = () => {
    if (!coarseHintCoords) return;
    playChirp('click');
    const fallbackLabel =
      coarseResolvedPlace?.displayLabel ||
      coarseHintCoords.label ||
      `${coarseHintCoords.lat.toFixed(3)}, ${coarseHintCoords.lng.toFixed(3)}`;
    const fallbackLocality =
      coarseResolvedPlace?.locality || coarseHintCoords.label || 'Tu zona actual';
    const fallbackPlace: ResolvedPlaceInfo = coarseResolvedPlace || {
      displayLabel: fallbackLabel,
      searchLocality: `${fallbackLocality}, Argentina`,
      locality: fallbackLocality,
      state: '',
      road: ''
    };
    setManualOrigin({
      coords: { ...coarseHintCoords, source: 'manual', timestamp: Date.now(), label: fallbackLabel },
      place: fallbackPlace
    });
    if (!selectedCategory) setSelectedCategory('hospital');
  };

  const handleClearManualOrigin = () => {
    playChirp('click');
    setManualOrigin(null);
    setCustomCityQuery('');
    setCitySearchError('');
    onTravelerWeatherTargetChange?.(null);
    if (!accurateDeviceCoords) {
      setTravelerWeather(null);
      setNearbyServices([]);
      setOverviewServices(EMPTY_OVERVIEW);
      setOverviewDone(false);
    }
  };

  const handleSelectCategory = (catId: TravelerServiceCategory) => {
    playChirp('click');
    if (selectedCategory === catId) {
      setSelectedCategory(null);
      setNearbyServices([]);
      setServiceSearchDone(false);
      return;
    }
    setSelectedCategory(catId);
  };

  const toggleChecklistItem = (id: string) => {
    playChirp('click');
    setChecklist((prev) => {
      const next = prev.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item));
      try {
        localStorage.setItem(TRAVELER_CHECKLIST_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const buildAnchoredMapsLink = (mapsQuery: string): string => {
    if (activeCoords && !manualOrigin) {
      return `https://www.google.com/maps/search/${encodeURIComponent(mapsQuery)}/@${activeCoords.lat.toFixed(6)},${activeCoords.lng.toFixed(6)},15z`;
    }
    const typedCity = customCityQuery.trim();
    const localityContext =
      activePlace?.searchLocality ||
      (activePlace?.locality ? [activePlace.locality, activePlace.state, 'Argentina'].filter(Boolean).join(', ') : '') ||
      (typedCity ? `${typedCity}, Argentina` : null);
    if (activeCoords) {
      return getNearbyMapSearchUrl(mapsQuery, activeCoords, localityContext || null);
    }
    if (localityContext) {
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${mapsQuery} cerca de ${localityContext}`)}`;
    }
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`;
  };

  const handleWhatsAppCheckIn = (mode: 'checkin' | 'sos', target: 'Familiar' | 'Amigo' | 'Cualquiera') => {
    if (!hasRecord) return;
    playChirp(mode === 'sos' ? 'emergency' : 'click');
    const rawNum =
      target === 'Familiar'
        ? medicalRecord?.cfam
        : target === 'Amigo'
          ? medicalRecord?.cami
          : '';
    const waNum = rawNum ? formatWhatsAppNumber(rawNum) : '';

    const sosOrRealCoords = accurateDeviceCoords || activeCoords;
    let text = '';
    if (mode === 'sos') {
      text = buildSosMessage(medicalRecord, sosOrRealCoords, coarseHintCoords);
    } else {
      const travelerName = medicalRecord?.nombre ? ` (${medicalRecord.nombre})` : '';
      const placeNote = accurateDeviceCoords
        ? resolvedPlace?.displayLabel || realGpsPlaceLabel
        : activePlace?.displayLabel || customCityQuery.trim() || 'en ruta';
      const lines = [
        `🧭 *AVISO DE VIAJE · VORTEX ID${travelerName}*`,
        `✅ Te comparto mi ubicación actual (${placeNote}):`
      ];
      if (sosOrRealCoords) {
        lines.push(`https://www.google.com/maps?q=${sosOrRealCoords.lat},${sosOrRealCoords.lng}`);
      } else {
        lines.push('📍 GPS exacto sin señal en este momento (aviso enviado desde la app).');
      }
      const now = new Date();
      lines.push(`🕒 ${now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })} hs`);
      text = lines.join('\n');
    }

    const url = waNum
      ? `https://wa.me/${waNum}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    openExternalUrl(url);
  };

  const completedChecklistCount = checklist.filter((c) => c.checked).length;
  const activeCategoryMeta = SERVICE_CATEGORIES.find((c) => c.id === selectedCategory) || null;
  const locationHeadline = activePlace
    ? [activePlace.locality, activePlace.state].filter(Boolean).join(', ') || activePlace.displayLabel
    : '';
  const coarseCityLabel =
    coarseResolvedPlace?.locality || coarseHintCoords?.label || '';

  return (
    <section
      id="modo-viajero"
      aria-label="Modo Viajero y Asistencia en Todo el País"
      className={`my-5 rounded-2xl border transition-all shadow-xl overflow-hidden ${
        isExpanded
          ? 'bg-gradient-to-b from-white dark:from-[#071936] via-sky-50/70 dark:via-[#07132c] to-slate-50 dark:to-[#050b1f] border-2 border-sky-300 dark:border-cyan-400/80 shadow-cyan-950/40'
          : 'bg-slate-50 dark:bg-[#060d20] border-slate-200 dark:border-[#1a3366] hover:border-sky-500 dark:hover:border-cyan-400/60'
      }`}
    >
      {/* Featured Illustrated Header / Toggle Banner (Sharp 16:9 coastal SUV + animated rotating lighthouse) */}
      <div className="bg-[#060d20]">
        <button
          type="button"
          onClick={handleToggleTravelerMode}
          aria-label={isExpanded ? 'Ocultar Modo Viajero' : 'Activar Modo Viajero'}
          className="relative block w-full aspect-[16/9] overflow-hidden bg-gradient-to-br from-[#071936] via-[#0b264e] to-[#040c1f] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-300 cursor-pointer"
        >
          <img
            src="/assets/modo_viajero_banner.jpg?v=3"
            alt="Vehículo en ruta costera al atardecer con un faro encendido guiando el camino"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover select-none pointer-events-none"
          />

          {/* Live Rotating Golden Lighthouse Beams (anchored to exact lantern room coordinates: 53.10%, 16.70%) */}
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-0 overflow-hidden"
          >
            {/* Rightward beam sweeping across the twilight ocean */}
            <div
              className="animate-lighthouse-beam-right absolute left-[53.10%] top-[16.70%] w-[52%] h-[28%]"
              style={{
                background:
                  'conic-gradient(from 80deg at 0% 50%, rgba(254,243,199,0) 0deg, rgba(253,224,71,0.38) 8deg, rgba(254,249,195,0.68) 10deg, rgba(253,224,71,0.32) 12deg, rgba(254,243,199,0) 20deg)',
                filter: 'blur(2.5px)',
                mixBlendMode: 'screen',
                maskImage: 'linear-gradient(to right, rgba(0,0,0,1) 0%, rgba(0,0,0,0.65) 45%, rgba(0,0,0,0) 100%)',
                WebkitMaskImage: 'linear-gradient(to right, rgba(0,0,0,1) 0%, rgba(0,0,0,0.65) 45%, rgba(0,0,0,0) 100%)'
              }}
            />

            {/* Leftward opposing beam sweeping across the coastal hills */}
            <div
              className="animate-lighthouse-beam-left absolute left-[53.10%] top-[16.70%] w-[52%] h-[28%]"
              style={{
                background:
                  'conic-gradient(from 80deg at 0% 50%, rgba(254,243,199,0) 0deg, rgba(253,224,71,0.34) 8deg, rgba(254,249,195,0.58) 10deg, rgba(253,224,71,0.28) 12deg, rgba(254,243,199,0) 20deg)',
                filter: 'blur(2.5px)',
                mixBlendMode: 'screen',
                maskImage: 'linear-gradient(to right, rgba(0,0,0,1) 0%, rgba(0,0,0,0.65) 45%, rgba(0,0,0,0) 100%)',
                WebkitMaskImage: 'linear-gradient(to right, rgba(0,0,0,1) 0%, rgba(0,0,0,0.65) 45%, rgba(0,0,0,0) 100%)'
              }}
            />

            {/* Warm golden Fresnel lantern core flare */}
            <div
              className="animate-lighthouse-core absolute left-[53.10%] top-[16.70%] w-[11%] aspect-square rounded-full"
              style={{
                background:
                  'radial-gradient(circle, rgba(255,252,225,0.95) 0%, rgba(253,224,71,0.62) 24%, rgba(251,191,36,0.22) 52%, rgba(251,191,36,0) 76%)',
                mixBlendMode: 'screen'
              }}
            />
          </div>

          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#060d20] to-transparent pointer-events-none"
          />
        </button>

        <div className="px-5 sm:px-7 pt-3 pb-5 sm:pb-6 flex flex-col items-center text-center gap-2.5 bg-[#060d20]">
          <button
            type="button"
            onClick={handleToggleTravelerMode}
            className="flex flex-col items-center text-center gap-1.5 w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 rounded-xl"
          >
            <div className="flex items-center justify-center gap-1.5 text-xs font-semibold tracking-wide text-amber-300">
              <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Rutas y ciudades de toda Argentina</span>
            </div>

            <h2 className="text-xl sm:text-2xl md:text-[1.75rem] font-extrabold font-heading tracking-wide text-white text-balance leading-tight">
              Modo Viajero · Asistencia en todo el país
            </h2>

            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed max-w-xl">
              Guardias médicas, farmacias, comisarías y combustible con tu GPS real donde estés.
            </p>

            {(isOutsidePuntaAlta || isExpanded) && (
              <p className="text-xs sm:text-sm font-bold text-emerald-300 mt-1 leading-snug">
                {manualOrigin
                  ? isConsultingRemoteCity
                    ? (
                      <>
                        Tu GPS real está en {realGpsPlaceLabel} · Consultando {locationHeadline || manualOrigin.place.displayLabel}{' '}
                        <span className="text-amber-300 font-black whitespace-nowrap">
                          (a ~{remoteGapKm} km)
                        </span>
                      </>
                    )
                    : `Ubicación ingresada: ${locationHeadline || manualOrigin.place.displayLabel}`
                  : locationHeadline
                    ? `GPS real activo en: ${locationHeadline}`
                    : isOutsidePuntaAlta
                      ? 'En viaje · GPS real activo en todo el país'
                      : 'Cobertura nacional según tu GPS'}
              </p>
            )}
          </button>

          <button
            type="button"
            onClick={handleToggleTravelerMode}
            className={`mt-1 min-h-[48px] px-6 py-2.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer ${
              isExpanded
                ? 'bg-white/15 hover:bg-white/25 border border-cyan-300/75 text-white shadow-md'
                : 'bg-cyan-400 hover:bg-cyan-300 text-slate-950 shadow-[0_6px_24px_rgba(55,200,255,0.28)]'
            }`}
            aria-expanded={isExpanded}
          >
            <span>{isExpanded ? 'Ocultar Modo Viajero' : 'Activar Modo Viajero'}</span>
            {isExpanded ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
          </button>
        </div>
      </div>

      {/* Expanded Traveler Workspace */}
      {isExpanded && (
        <div className="px-4 pb-4 pt-2 border-t border-sky-300 dark:border-cyan-500/30 space-y-4 animate-fade-in">
          {/* 1. Live Location & Destination Search */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#050b1f] border border-slate-300 dark:border-[#1e3f8f] space-y-2.5">
            <div className="flex flex-col items-center text-center gap-2">
              <div className="w-full flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center">
                <span className="text-[11px] font-bold text-sky-700 dark:text-cyan-300 shrink-0">
                  {manualOrigin
                    ? isConsultingRemoteCity
                      ? 'Destino consultado:'
                      : 'Ubicación ingresada:'
                    : 'Tu GPS físico en vivo:'}
                </span>
                {manualOrigin ? (
                  <p className="text-xs font-semibold text-sky-800 dark:text-cyan-200 flex flex-wrap items-center justify-center gap-x-1.5">
                    <span>{manualOrigin.place.displayLabel}</span>
                    <span className="font-mono tabular-nums text-[11px]">
                      · {manualOrigin.coords.lat.toFixed(4)}, {manualOrigin.coords.lng.toFixed(4)}
                    </span>
                  </p>
                ) : accurateDeviceCoords ? (
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex flex-wrap items-center justify-center gap-x-1.5">
                    <span>{activePlace?.displayLabel || 'Detectando ciudad y provincia…'}</span>
                    <span className="font-mono tabular-nums text-[11px] text-sky-800 dark:text-cyan-200">
                      · {accurateDeviceCoords.lat.toFixed(4)}, {accurateDeviceCoords.lng.toFixed(4)}
                    </span>
                    <span className="text-[11px]">
                      {freshness?.accuracyMeters ? `(±${freshness.accuracyMeters}m` : '('}
                      {freshness?.ageLabel ? ` · ${freshness.ageLabel})` : ')'}
                    </span>
                  </p>
                ) : coarseHintCoords ? (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 inline-flex items-center justify-center gap-1.5 leading-snug">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      <span>
                        Señal aproximada de red
                        {typeof coarseHintCoords.accuracy === 'number'
                          ? ` (±${Math.max(1, Math.round(coarseHintCoords.accuracy / 1000))} km)`
                          : ''}
                        {coarseCityLabel ? ` cerca de ${coarseCityLabel}` : ''}. Activá el GPS o elegí tu ciudad.
                      </span>
                    </p>
                    {coarseCityLabel && (
                      <button
                        type="button"
                        onClick={handleUseCoarseArea}
                        className="min-h-[36px] px-3 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/70 dark:hover:bg-amber-900/70 border border-amber-400/60 text-amber-900 dark:text-amber-200 text-xs font-bold transition"
                      >
                        Buscar cerca de {coarseCityLabel}
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                    {gpsStatus || 'Activá el GPS o escribí la ciudad o provincia donde estás.'}
                  </p>
                )}
              </div>

              {isConsultingRemoteCity && manualOrigin && (
                <div className="w-full p-3.5 sm:p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border-2 border-amber-400 dark:border-amber-400/80 text-amber-950 dark:text-amber-50 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
                  <div className="space-y-1">
                    <strong className="text-sm sm:text-base font-black leading-snug block text-amber-950 dark:text-amber-100">
                      Distancia total desde {realGpsPlaceLabel}:{' '}
                      <span className="text-amber-700 dark:text-amber-300 tabular-nums whitespace-nowrap">
                        ~{remoteGapKm} km
                      </span>{' '}
                      hasta {manualOrigin.place.locality || manualOrigin.place.displayLabel}
                    </strong>
                    <span className="text-xs sm:text-sm text-amber-900 dark:text-amber-50/90 leading-relaxed block">
                      Abajo ves la distancia desde el centro de{' '}
                      <strong>{manualOrigin.place.locality || manualOrigin.place.displayLabel}</strong> para comparar fácil. Al tocar{' '}
                      <strong>Ir</strong>, Google Maps traza la ruta desde tu GPS real.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearManualOrigin}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black shrink-0 shadow-sm transition active:scale-95 cursor-pointer"
                  >
                    Buscar cerca de mi GPS
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-1.5 shrink-0">
                {manualOrigin && (
                  <button
                    type="button"
                    onClick={handleClearManualOrigin}
                    className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-[#0d1d45] dark:hover:bg-[#152d68] text-slate-800 dark:text-slate-200 text-xs font-bold flex items-center gap-1 transition"
                    title="Volver a usar el GPS del teléfono"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>{accurateDeviceCoords ? 'Volver a mi GPS real' : 'Quitar ciudad fijada'}</span>
                  </button>
                )}
                {activeCoords && (
                  <a
                    href={`https://www.google.com/maps?q=${activeCoords.lat},${activeCoords.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-900/70 hover:bg-emerald-100 dark:hover:bg-emerald-800 border border-emerald-300 dark:border-emerald-500/60 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-1 transition"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>{manualOrigin ? 'Ver punto elegido' : 'Mi GPS en Maps'}</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    playChirp('click');
                    setManualOrigin(null);
                    setCustomCityQuery('');
                    setCitySearchError('');
                    onTravelerWeatherTargetChange?.(null);
                    onRequestCoords();
                  }}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-sky-50 dark:bg-[#0a1f55] hover:bg-sky-100 dark:hover:bg-[#122e7a] border border-[#37c8ff]/60 text-sky-700 dark:text-[#37c8ff] text-xs font-bold flex items-center gap-1 transition"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>{accurateDeviceCoords ? 'Actualizar GPS' : 'Activar GPS'}</span>
                </button>
              </div>
            </div>

            {activeCoords && (loadingTravelerWeather || travelerWeather) && (
              <div
                className={`rounded-2xl border-2 p-3 sm:p-4 ${
                  travelerWeather?.alertLevel === 'roja'
                    ? 'bg-red-50/90 dark:bg-red-950/40 border-red-500 text-red-900 dark:text-red-100'
                    : travelerWeather?.alertLevel === 'naranja'
                      ? 'bg-orange-50/90 dark:bg-orange-950/40 border-orange-500 text-orange-900 dark:text-orange-100'
                      : travelerWeather?.alertLevel === 'amarilla'
                        ? 'bg-amber-50/90 dark:bg-amber-950/35 border-yellow-500 text-amber-950 dark:text-amber-100'
                        : 'bg-emerald-50/80 dark:bg-emerald-950/35 border-emerald-400 dark:border-emerald-500/60 text-emerald-950 dark:text-emerald-100'
                }`}
              >
                {loadingTravelerWeather && !travelerWeather ? (
                  <div className="py-3 flex items-center justify-center gap-2 text-xs font-semibold">
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>Consultando radar y alerta SMN en destino…</span>
                  </div>
                ) : travelerWeather ? (
                  <div className="grid grid-cols-1 md:grid-cols-[1fr_1.1fr] gap-3 sm:gap-4 items-center">
                    <div className="flex flex-col items-center md:items-start text-center md:text-left gap-2">
                      <span className="text-sm sm:text-base font-black tracking-tight">
                        {(() => {
                          const isOfficialSmnMatch = Boolean(
                            travelerWeather.smnOfficialStatus?.matched &&
                              (travelerWeather.smnOfficialStatus.level === travelerWeather.alertLevel ||
                                travelerWeather.smnOfficialStatus.todayPeakLevel === travelerWeather.alertLevel)
                          );
                          const isExtremeTemp = /temperaturas\s+extremas/i.test(
                            travelerWeather.smnOfficialStatus?.sourceFeed || ''
                          );
                          const tempSuffix = isExtremeTemp
                            ? /fr[ií]o/i.test(travelerWeather.smnOfficialStatus?.headline || '')
                              ? ' · Frío Extremo'
                              : ' · Calor Extremo'
                            : '';
                          if (travelerWeather.alertLevel === 'roja') {
                            return isOfficialSmnMatch ? `Alerta Roja SMN${tempSuffix}` : 'Aviso Local · Nivel Rojo';
                          }
                          if (travelerWeather.alertLevel === 'naranja') {
                            return isOfficialSmnMatch ? `Alerta Naranja SMN${tempSuffix}` : 'Aviso Local · Nivel Naranja';
                          }
                          if (travelerWeather.alertLevel === 'amarilla') {
                            return isOfficialSmnMatch ? `Alerta Amarilla SMN${tempSuffix}` : 'Aviso Local · Nivel Amarillo';
                          }
                          return 'Alerta Verde SMN';
                        })()}
                      </span>

                      <p className="text-xs sm:text-sm font-bold leading-snug text-slate-800 dark:text-slate-100">
                        {([activePlace?.locality, activePlace?.state].filter(Boolean).join(', ')) ||
                          (travelerWeather.locationLabel && travelerWeather.locationLabel !== 'Ubicación en viaje'
                            ? travelerWeather.locationLabel
                            : '') ||
                          locationHeadline ||
                          'Zona actual'}
                      </p>

                      <p className="text-xs font-semibold leading-relaxed text-slate-700 dark:text-slate-200 tabular-nums">
                        {travelerWeather.temperature !== null ? `${travelerWeather.temperature}°C` : '—'}
                        {' · '}
                        {travelerWeather.conditionText}
                        {travelerWeather.windSpeed !== null ? ` · Viento ${travelerWeather.windSpeed} km/h` : ''}
                        {travelerWeather.windGusts !== null ? ` (ráf. ${travelerWeather.windGusts})` : ''}
                      </p>

                      {(travelerWeather.smnCheckedAt || travelerWeather.stationObservedAt) && (
                        <p className="text-[11px] font-medium leading-snug text-slate-600 dark:text-slate-300/90 tabular-nums">
                          {travelerWeather.smnCheckedAt ? `SMN verificado ${travelerWeather.smnCheckedAt} hs` : ''}
                          {travelerWeather.smnOfficialStatus?.matched && travelerWeather.smnIssuedAt
                            ? ` (emitido ${travelerWeather.smnIssuedAt} hs)`
                            : ''}
                          {travelerWeather.smnCheckedAt && travelerWeather.stationObservedAt ? ' · ' : ''}
                          {travelerWeather.stationObservedAt ? (
                            <>
                              Estación {travelerWeather.stationObservedAt} hs
                              {typeof travelerWeather.stationAgeMinutes === 'number' &&
                                travelerWeather.stationAgeMinutes > 75 && (
                                  <span className="text-amber-700 dark:text-amber-300 font-bold">
                                    {' '}
                                    (&gt;1 h, alertas al día)
                                  </span>
                                )}
                            </>
                          ) : null}
                        </p>
                      )}

                      {travelerWeather.alertLevel !== 'verde' &&
                        travelerWeather.smnOfficialStatus?.feedReachable &&
                        !travelerWeather.smnOfficialStatus?.matched && (
                          <p className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 leading-snug">
                            Mapa oficial SMN: Verde (aviso preventivo por sensor/calor local)
                          </p>
                        )}

                      {travelerWeather.smnOfficialStatus?.todayPeakLevel &&
                        travelerWeather.smnOfficialStatus.todayPeakLevel !== travelerWeather.alertLevel && (
                          <p className="text-[11px] font-black text-red-700 dark:text-red-300">
                            Mapa SMN Hoy:{' '}
                            {travelerWeather.smnOfficialStatus.todayPeakLevel === 'roja'
                              ? 'Roja'
                              : travelerWeather.smnOfficialStatus.todayPeakLevel === 'naranja'
                                ? 'Naranja'
                                : 'Amarilla'}
                          </p>
                        )}

                      {travelerWeather.smnOfficialStatus?.upcomingNote && (
                        <p className="text-[11px] font-bold">
                          {travelerWeather.smnOfficialStatus.upcomingNote}
                        </p>
                      )}

                      {travelerWeather.smnOfficialStatus?.matched && travelerWeather.smnOfficialStatus.headline && (
                        <p className="text-[11px] font-semibold underline decoration-dotted leading-snug">
                          {travelerWeather.smnOfficialStatus.headline}
                        </p>
                      )}

                      {travelerWeather.smnOfficialStatus?.matched &&
                        /corto\s+plazo/i.test(travelerWeather.smnOfficialStatus.sourceFeed || '') && (
                          <p className="text-[11px] font-semibold leading-snug bg-white/60 dark:bg-black/30 border border-current/20 rounded-lg px-2 py-1">
                            Aviso a Muy Corto Plazo SMN (radar, dura 1–3 hs): no cambia el color del mapa diario general.
                          </p>
                        )}

                      <div className="mt-1 flex flex-wrap items-center justify-center md:justify-start gap-2">
                        <button
                          type="button"
                          disabled={loadingTravelerWeather}
                          onClick={() => {
                            if (!activeCoords) return;
                            playChirp('click');
                            const labelStr = activePlace
                              ? [activePlace.locality, activePlace.state].filter(Boolean).join(', ') || activePlace.displayLabel
                              : undefined;
                            setLoadingTravelerWeather(true);
                            getLiveWeatherReport(true, {
                              lat: activeCoords.lat,
                              lng: activeCoords.lng,
                              label: labelStr,
                              locality: activePlace?.locality,
                              province: activePlace?.state,
                              source: manualOrigin ? 'traveler' : 'gps'
                            })
                              .then((res) => setTravelerWeather(res))
                              .finally(() => setLoadingTravelerWeather(false));
                          }}
                          className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/85 dark:bg-black/35 border border-current/25 text-xs font-bold hover:opacity-85 disabled:opacity-50 transition active:scale-95"
                          title="Recargar radar y alerta oficial del SMN en vivo"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${loadingTravelerWeather ? 'animate-spin' : ''}`} />
                          <span>Actualizar SMN</span>
                        </button>

                        {manualOrigin && (() => {
                          const watchLabel =
                            manualOrigin.place.locality || manualOrigin.place.displayLabel;
                          const watchSlug = normalizeRouteLocationKey(watchLabel);
                          const alreadyWatched = sentinelState.watchedDestinations.some(
                            (d) => d.id === watchSlug
                          );
                          const atLimit =
                            !alreadyWatched &&
                            sentinelState.watchedDestinations.length >= MAX_WATCHED_DESTINATIONS;
                          return (
                            <button
                              type="button"
                              disabled={atLimit}
                              onClick={async () => {
                                if (alreadyWatched) {
                                  playChirp('click');
                                  removeWatchedDestination(watchSlug);
                                  return;
                                }
                                if (!sentinelState.enabled) {
                                  await enableRouteSentinelWithPermission();
                                }
                                playChirp('success');
                                const display =
                                  [manualOrigin.place.locality, manualOrigin.place.state]
                                    .filter(Boolean)
                                    .join(', ') || manualOrigin.place.displayLabel;
                                addWatchedDestination({
                                  label: display,
                                  locality: manualOrigin.place.locality,
                                  province: manualOrigin.place.state,
                                  lat: manualOrigin.coords.lat,
                                  lng: manualOrigin.coords.lng,
                                  lastLevel: travelerWeather.alertLevel,
                                  lastPeakLevel:
                                    travelerWeather.smnOfficialStatus?.todayPeakLevel ??
                                    travelerWeather.alertLevel,
                                  lastHeadline: travelerWeather.smnOfficialStatus?.headline,
                                  lastGustKmh: travelerWeather.windGusts ?? undefined
                                });
                              }}
                              className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-black transition active:scale-95 cursor-pointer disabled:opacity-60 ${
                                alreadyWatched
                                  ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                                  : 'bg-amber-400 text-slate-950 border-amber-500 hover:bg-amber-300'
                              }`}
                              title={
                                alreadyWatched
                                  ? `Dejar de vigilar alertas de ${watchLabel}`
                                  : atLimit
                                    ? 'Máximo 3 destinos vigilados'
                                    : `Recibir avisos automáticos si cambia la alerta SMN en ${watchLabel}`
                              }
                            >
                              <span>
                                {alreadyWatched
                                  ? `✓ Vigilando ${watchLabel}`
                                  : atLimit
                                    ? 'Máx. 3 destinos'
                                    : `🔔 Vigilar ${watchLabel}`}
                              </span>
                            </button>
                          );
                        })()}
                      </div>
                    </div>

                    <LocalityAlertMap
                      lat={travelerWeather.targetLat ?? activeCoords.lat}
                      lon={travelerWeather.targetLon ?? activeCoords.lng}
                      localityName={
                        activePlace?.locality ||
                        travelerWeather.locationLabel ||
                        locationHeadline ||
                        'Zona actual'
                      }
                      provinceName={activePlace?.state || travelerWeather.provinceLabel}
                      alertLevel={travelerWeather.alertLevel}
                      todayPeakLevel={travelerWeather.smnOfficialStatus?.todayPeakLevel ?? null}
                      smnUrl={travelerWeather.smnUrl}
                      isLive={travelerWeather.isLive}
                    />
                  </div>
                ) : null}

                {travelerWeather && !loadingTravelerWeather && travelerWeather.windGustAdvisory?.active && (
                  <div
                    className={`mt-3 rounded-2xl border-2 p-3 flex items-start gap-2.5 text-left shadow-sm ${
                      travelerWeather.windGustAdvisory.tier === 'extremo'
                        ? 'bg-red-600/15 dark:bg-red-950/75 border-red-500 text-red-950 dark:text-red-50'
                        : travelerWeather.windGustAdvisory.tier === 'fuerte'
                          ? 'bg-orange-500/15 dark:bg-orange-950/70 border-orange-500 text-orange-950 dark:text-orange-50'
                          : 'bg-sky-500/15 dark:bg-sky-950/70 border-sky-500 text-sky-950 dark:text-sky-50'
                    }`}
                    role="status"
                  >
                    <Wind className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-black leading-tight">
                        {travelerWeather.windGustAdvisory.title}
                      </p>
                      <p className="text-[11px] opacity-90 leading-snug mt-0.5">
                        {travelerWeather.windGustAdvisory.detail}
                      </p>
                    </div>
                  </div>
                )}

                {travelerWeather &&
                  !loadingTravelerWeather &&
                  travelerWeather.smnOfficialStatus?.extremeTempAlert && (() => {
                    const ext = travelerWeather.smnOfficialStatus!.extremeTempAlert!;
                    const extRed = ext.level === 'roja';
                    const extOrange = ext.level === 'naranja';
                    return (
                      <div
                        className={`mt-3 rounded-2xl border-2 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left shadow-sm ${
                          extRed
                            ? 'bg-red-600/15 dark:bg-red-950/80 border-red-500 text-red-950 dark:text-red-50'
                            : extOrange
                              ? 'bg-orange-500/15 dark:bg-orange-950/75 border-orange-500 text-orange-950 dark:text-orange-50'
                              : 'bg-amber-400/20 dark:bg-amber-950/65 border-amber-500 text-amber-950 dark:text-amber-50'
                        }`}
                        role="status"
                      >
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-black leading-tight">
                            SMN Temperaturas Extremas (mapa aparte) · {ext.headline}
                          </p>
                          <p className="text-[11px] opacity-90 leading-snug mt-0.5">
                            {ext.detail}
                          </p>
                        </div>
                        <a
                          href={ext.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white/85 dark:bg-black/40 border border-current/25 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 hover:opacity-85 transition whitespace-nowrap self-start sm:self-center"
                        >
                          <span>Mapa {ext.type === 'frio' ? 'Frío' : 'Calor'} SMN</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </div>
                    );
                  })()}

                {travelerWeather && !loadingTravelerWeather && travelerWeather.alertLevel !== 'verde' && (
                  <WeatherAlarmStrip
                    key={`${(travelerWeather.targetLat ?? activeCoords.lat).toFixed(2)},${(travelerWeather.targetLon ?? activeCoords.lng).toFixed(2)}|${travelerWeather.alertLevel}`}
                    level={travelerWeather.alertLevel as WeatherAlarmLevel}
                    locationLabel={
                      activePlace?.locality ||
                      travelerWeather.locationLabel ||
                      locationHeadline ||
                      'Zona actual'
                    }
                    lat={travelerWeather.targetLat ?? activeCoords.lat}
                    lon={travelerWeather.targetLon ?? activeCoords.lng}
                    alertTitle={travelerWeather.alertTitle}
                    alertDetail={
                      travelerWeather.smnOfficialStatus?.headline || travelerWeather.alertDetail
                    }
                    isLive={travelerWeather.isLive}
                    isTraveler={true}
                    isOfficialSmn={Boolean(
                      travelerWeather.smnOfficialStatus?.matched &&
                        (travelerWeather.smnOfficialStatus.level === travelerWeather.alertLevel ||
                          travelerWeather.smnOfficialStatus.todayPeakLevel === travelerWeather.alertLevel)
                    )}
                    disableAutoTrigger={Boolean(manualOrigin)}
                    scopeKey="traveler-mode"
                  />
                )}
              </div>
            )}

            <RouteWeatherSentinelCard
              deviceCoords={accurateDeviceCoords}
              devicePlace={resolvedPlace}
              manualOrigin={manualOrigin}
              manualWeather={manualOrigin ? travelerWeather : null}
              sentinelState={sentinelState}
              wakeLockActive={wakeLockActive}
            />

            <form onSubmit={handleManualCitySubmit} className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <MapPin className="w-4 h-4 text-sky-700 dark:text-cyan-400 shrink-0 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={cityInputRef}
                  type="text"
                  value={customCityQuery}
                  onChange={(e) => {
                    setCustomCityQuery(e.target.value);
                    if (citySearchError) setCitySearchError('');
                  }}
                  placeholder="Consultar otra localidad o ruta (ej: Bahía Blanca o Villa Carlos Paz, Córdoba)"
                  className="min-h-[44px] w-full py-1.5 pl-8 pr-11 rounded-lg bg-white dark:bg-[#071330] border border-slate-300 dark:border-[#1e4594] text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-gray-400 focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
                />
                {(customCityQuery || manualOrigin) && (
                  <button
                    type="button"
                    onClick={() => {
                      handleClearManualOrigin();
                      cityInputRef.current?.focus();
                    }}
                    aria-label="Borrar localidad y volver a mi GPS"
                    title="Borrar localidad y volver a tu GPS real"
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10 transition active:scale-95 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={isLocatingCity || !customCityQuery.trim()}
                className="min-h-[44px] px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 transition active:scale-95 whitespace-nowrap"
              >
                {isLocatingCity ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>{isLocatingCity ? 'Ubicando…' : 'Consultar'}</span>
              </button>
            </form>

            {!accurateDeviceCoords && savedDomicilioCoords && medicalRecord?.domicilio && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  disabled={isLocatingCity}
                  onClick={() => {
                    playChirp('success');
                    activateSavedDomicilioOrigin(selectedCategory || 'pharmacy');
                  }}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 border border-emerald-400/70 text-emerald-900 dark:text-emerald-200 text-xs font-bold transition active:scale-95"
                >
                  Usar mi domicilio guardado ({medicalRecord.domicilio})
                </button>
              </div>
            )}

            {citySearchError && (
              <p className="text-[11px] font-semibold text-red-700 dark:text-red-400">
                {citySearchError}
              </p>
            )}
          </div>

          {/* 2. Automatic Nearby Services Radar (Hospital, Pharmacy, Police, Fuel anywhere in the country) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-sky-700 dark:text-cyan-300 flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5" />
                <span>
                  {manualOrigin
                    ? `Servicios reales en ${activePlace?.locality || locationHeadline || 'destino consultado'}${accurateDeviceCoords ? ` (medidos desde tu GPS real)` : ''}`
                    : locationHeadline
                      ? `Servicios cercanos a tu GPS real (${locationHeadline})`
                      : activeCoords
                        ? 'Servicios cercanos a tu GPS real'
                        : 'Servicios cercanos (activá tu GPS para ver distancias reales)'}
                </span>
              </span>
              {isLoadingOverview && activeCoords && (
                <span className="text-[11px] text-sky-700 dark:text-cyan-300 flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Escaneando zona…</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {SERVICE_CATEGORIES.map((cat) => {
                const isSelected = selectedCategory === cat.id;
                const items = overviewServices[cat.id] || [];
                const topHit = items[0];
                const topDistMeters = topHit ? getRealDistanceMeters(topHit) : 0;

                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleSelectCategory(cat.id)}
                    aria-pressed={isSelected}
                    className={`min-h-[72px] p-3 rounded-xl border text-left text-slate-900 dark:text-white flex items-center justify-between gap-2.5 transition active:scale-[0.98] ${
                      cat.tileClasses
                    } ${isSelected ? 'ring-2 ring-sky-500 dark:ring-cyan-400 shadow-md' : ''}`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="text-xl shrink-0 mt-0.5">{cat.icon}</span>
                      <div className="min-w-0">
                        <span className="text-xs font-black block leading-tight">{cat.label}</span>
                        {!activeCoords ? (
                          <span className="text-[11px] text-slate-600 dark:text-[#9db6dd] block mt-0.5">
                            Esperando GPS…
                          </span>
                        ) : isLoadingOverview && !overviewDone ? (
                          <span className="text-[11px] text-slate-600 dark:text-[#9db6dd] block mt-0.5">
                            Buscando el más cercano…
                          </span>
                        ) : topHit ? (
                          <span className="text-[11px] text-slate-700 dark:text-slate-200 block truncate mt-0.5">
                            <strong className="font-bold">{topHit.name}</strong>
                            {topHit.distMeters > 5000 && topHit.locality ? ` (${topHit.locality})` : ''} ·{' '}
                            <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-300 font-bold">
                              {formatPharmacyDistanceBadge(topDistMeters)}
                              {manualOrigin ? ' del centro' : ''}
                            </span>
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-600 dark:text-[#9db6dd] block mt-0.5">
                            Tocá para buscar en Maps
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-sky-700 dark:text-cyan-300 shrink-0">
                      {isSelected ? 'Ocultar' : topHit ? `${items.length} ver` : 'Abrir'}
                    </span>
                  </button>
                );
              })}
            </div>

            {activeCategoryMeta && (
              <div className="p-3 rounded-xl bg-white dark:bg-[#050b1f] border border-sky-300 dark:border-[#1e4594] space-y-2.5 animate-fade-in">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span>{activeCategoryMeta.icon}</span>
                    <span>
                      {activeCategoryMeta.label}{' '}
                      {activePlace?.locality ? `en ${activePlace.locality}` : 'más cercanos'}
                    </span>
                  </span>
                  {activeCoords && (
                    <a
                      href={buildAnchoredMapsLink(activeCategoryMeta.mapsQuery)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-sky-700 dark:text-cyan-300 hover:underline flex items-center gap-1 shrink-0"
                    >
                      <span>Abrir todo en Google Maps</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                {!activeCoords ? (
                  <div className="space-y-2">
                    <p className="text-xs text-amber-700 dark:text-amber-300 leading-snug">
                      Activá el <strong>GPS</strong> del teléfono (o escribí arriba tu localidad si estás sin señal) para listar {activeCategoryMeta.label.toLowerCase()} cercanos con distancia real.
                    </p>
                    {savedDomicilioCoords && (
                      <button
                        type="button"
                        onClick={() => {
                          playChirp('success');
                          activateSavedDomicilioOrigin(activeCategoryMeta.id);
                        }}
                        className="min-h-[44px] px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition active:scale-95"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>Buscar {activeCategoryMeta.label.toLowerCase()} desde mi domicilio</span>
                      </button>
                    )}
                  </div>
                ) : isSearchingServices ? (
                  <div className="py-3 flex items-center justify-center gap-2 text-xs text-sky-700 dark:text-cyan-300">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Buscando {activeCategoryMeta.label.toLowerCase()} cercanos…</span>
                  </div>
                ) : nearbyServices.length > 0 ? (
                  <div className="space-y-3">
                    {activeCoords &&
                      !isWithinPuntaAltaArea(activeCoords) &&
                      !nearbyServices.some(
                        (s) => calculateHaversineDistanceMeters(activeCoords.lat, activeCoords.lng, s.lat, s.lng) <= 5000
                      ) && (
                        <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-500/40 text-amber-950 dark:text-amber-100 text-[11px] leading-snug flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <span>
                            En el mapa abierto (OpenStreetMap) no hay {activeCategoryMeta.label.toLowerCase()} cargadas dentro de{' '}
                            <strong>{activePlace?.locality || 'esta localidad'}</strong>. Abajo figuran las más cercanas en localidades vecinas; para ver todas las locales en vivo:
                          </span>
                          <a
                            href={buildAnchoredMapsLink(activeCategoryMeta.mapsQuery)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 transition active:scale-95"
                          >
                            <span>Buscar en {activePlace?.locality || 'Google Maps'}</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      )}
                    {(() => {
                      const renderServiceRow = (item: NearbyServiceResult) => {
                        const realMeters = getRealDistanceMeters(item);
                        const routeOrigin = accurateDeviceCoords || activeCoords;
                        return (
                          <div
                            key={item.id}
                            className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#081534] border border-slate-200 dark:border-[#1b3675] flex items-center justify-between gap-2.5"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-xs font-black text-slate-900 dark:text-white truncate">
                                  {item.name}
                                </span>
                                <span className="text-[11px] font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-300">
                                  {formatPharmacyDistanceBadge(realMeters)}
                                  {manualOrigin
                                    ? ` del centro (${activePlace?.locality || 'destino'})`
                                    : ''}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-600 dark:text-[#9db6dd] truncate mt-0.5">
                                {item.address}
                                {item.locality && !item.address.toLowerCase().includes(item.locality.toLowerCase())
                                  ? ` · ${item.locality}`
                                  : ''}
                              </p>
                            </div>

                            <a
                              href={getDirectionsUrl(
                                {
                                  name: item.name,
                                  address: item.address,
                                  lat: item.lat,
                                  lng: item.lng,
                                  travelMode: selectedCategory === 'fuel' ? 'driving' : undefined
                                },
                                routeOrigin
                              )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[40px] px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1 shrink-0 transition active:scale-95"
                          >
                            <Navigation className="w-3 h-3" />
                            <span>Ir</span>
                          </a>
                        </div>
                        );
                      };

                      const hasHealthGroups =
                        selectedCategory === 'hospital' &&
                        nearbyServices.some((s) => s.serviceGroup === 'caps');

                      if (hasHealthGroups) {
                        const guardias = nearbyServices.filter((s) => s.serviceGroup !== 'caps');
                        const caps = nearbyServices.filter((s) => s.serviceGroup === 'caps');
                        return (
                          <>
                            {guardias.length > 0 && (
                              <div className="space-y-1.5">
                                <span className="text-[11px] font-extrabold uppercase tracking-wide text-rose-700 dark:text-rose-300 block">
                                  Hospitales con Guardia 24 hs
                                </span>
                                <div className="space-y-1.5">{guardias.map(renderServiceRow)}</div>
                              </div>
                            )}
                            {caps.length > 0 && (
                              <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-[#1b3675]">
                                <button
                                  type="button"
                                  onClick={() => {
                                    playChirp('click');
                                    setShowTravelerCaps((prev) => !prev);
                                  }}
                                  aria-expanded={showTravelerCaps}
                                  className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-sky-50 dark:bg-[#0a1c42] hover:bg-sky-100 dark:hover:bg-[#10285a] border border-sky-300/80 dark:border-cyan-500/40 text-sky-900 dark:text-cyan-200 text-[11px] font-extrabold uppercase tracking-wide flex items-center justify-between gap-2 transition"
                                >
                                  <span>
                                    {showTravelerCaps
                                      ? `Ocultar Salas Médicas / CAPS (${caps.length})`
                                      : `Ver Salas Médicas / CAPS (${caps.length}) · Red Eva Perón`}
                                  </span>
                                  {showTravelerCaps ? (
                                    <ChevronUp className="w-4 h-4 shrink-0" />
                                  ) : (
                                    <ChevronDown className="w-4 h-4 shrink-0" />
                                  )}
                                </button>
                                {showTravelerCaps && (
                                  <div className="space-y-1.5 pt-1">{caps.map(renderServiceRow)}</div>
                                )}
                              </div>
                            )}
                          </>
                        );
                      }

                      return <div className="space-y-2">{nearbyServices.map(renderServiceRow)}</div>;
                    })()}
                    {selectedCategory === 'pharmacy' && activeCoords && !isWithinPuntaAltaArea(activeCoords) && (
                      <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-slate-200 dark:border-[#1b3675]">
                        <span className="text-[11px] text-slate-600 dark:text-[#9db6dd] leading-snug">
                          En otras ciudades consulta el mapa nacional en vivo. Para ver horarios o cuáles están de turno ahora:
                        </span>
                        <a
                          href={buildAnchoredMapsLink(activeCategoryMeta.mapsQuery)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 transition active:scale-95"
                        >
                          <span>Ver abiertas y de turno en Maps</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    )}
                  </div>
                ) : serviceSearchDone ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600 dark:text-[#9db6dd]">
                    <span>No encontramos registros directos en el mapa local para esa categoría dentro de 55 km.</span>
                    <a
                      href={buildAnchoredMapsLink(activeCategoryMeta.mapsQuery)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
                    >
                      <span>Ver en Google Maps</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                ) : null}
              </div>
            )}
          </div>

          {/* 3. National & Highway Emergency Direct Dial */}
          <div className="space-y-2">
            <span className="text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5" />
              <span>Emergencias Nacionales, Ruta y Costa (1 toque)</span>
            </span>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {NATIONAL_ROUTE_NUMBERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => triggerDirectCall(item.number, item.title, 'emergency')}
                  className="min-h-[52px] p-2.5 rounded-xl bg-white dark:bg-[#07122c] hover:bg-sky-100 dark:hover:bg-[#10234f] border border-slate-300 dark:border-[#1e3f8f] hover:border-emerald-500 dark:hover:border-emerald-400/70 text-left flex items-center justify-between gap-2 transition active:scale-95"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm">{item.icon}</span>
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">{item.title}</span>
                    </div>
                    <span className="text-[10px] text-slate-600 dark:text-[#9db6dd] block truncate">{item.subtitle}</span>
                  </div>
                  <span className="text-sm font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
                    {item.number}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* 4. Traveler Check-in & Route SOS via WhatsApp */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#050b1f] border border-emerald-300 dark:border-emerald-500/40 space-y-2.5">
            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 block">
              Avisar ubicación en viaje por WhatsApp
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!hasRecord}
                aria-disabled={!hasRecord}
                onClick={() => handleWhatsAppCheckIn('checkin', medicalRecord?.cfam ? 'Familiar' : 'Cualquiera')}
                title={
                  !hasRecord
                    ? `Completá tu Ficha Médica (${missingFichaFields.join(', ')}) para avisar por WhatsApp`
                    : 'Enviar ubicación actual por WhatsApp'
                }
                className={`min-h-[44px] py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition ${
                  !hasRecord
                    ? 'bg-slate-200 dark:bg-[#07122c] border border-slate-300 dark:border-[#1e3f8f] text-slate-400 dark:text-slate-500 cursor-not-allowed opacity-70'
                    : 'bg-emerald-700 hover:bg-emerald-600 text-white shadow active:scale-95'
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>Avisar «Estoy bien en viaje» + GPS</span>
              </button>

              <button
                type="button"
                disabled={!hasRecord}
                aria-disabled={!hasRecord}
                onClick={() => handleWhatsAppCheckIn('sos', medicalRecord?.cfam ? 'Familiar' : 'Cualquiera')}
                title={
                  !hasRecord
                    ? `Completá tu Ficha Médica (${missingFichaFields.join(', ')}) para activar SOS en Ruta`
                    : 'Enviar SOS con ficha médica y GPS por WhatsApp'
                }
                className={`min-h-[44px] py-2.5 px-3 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition ${
                  !hasRecord
                    ? 'bg-slate-200 dark:bg-[#07122c] border border-slate-300 dark:border-[#1e3f8f] text-slate-400 dark:text-slate-500 cursor-not-allowed opacity-70'
                    : 'bg-red-600 hover:bg-red-500 text-white shadow active:scale-95'
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>SOS en Ruta + Ficha Médica</span>
              </button>
            </div>

            {!hasRecord && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                Completá todos tus datos personales en la Ficha Médica para activar los avisos por WhatsApp (faltan: {missingFichaFields.join(', ')}).
              </p>
            )}
          </div>

          {/* 5. Offline Credential QR & Road Safety Checklist */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={!hasRecord}
              aria-disabled={!hasRecord}
              onClick={() => {
                if (!hasRecord) return;
                onOpenQrModal();
              }}
              title={
                !hasRecord
                  ? 'Completá tu Ficha Médica para activar tu Credencial QR Offline'
                  : 'Abrir Credencial QR Offline'
              }
              className={`min-h-[44px] py-2 px-3 rounded-xl border font-bold text-xs flex items-center justify-center gap-1.5 transition ${
                !hasRecord
                  ? 'bg-slate-100 dark:bg-[#07122c] border-slate-200 dark:border-[#1e3f8f] text-slate-400 dark:text-slate-500 cursor-not-allowed opacity-70'
                  : 'bg-sky-50 dark:bg-[#0a1f55] hover:bg-sky-100 dark:hover:bg-[#122e7a] border-sky-300 dark:border-cyan-400/60 text-sky-800 dark:text-cyan-200 active:scale-95'
              }`}
            >
              <QrCode className="w-4 h-4" />
              <span>
                {hasRecord
                  ? 'Credencial QR lista (funciona sin señal)'
                  : 'Credencial QR (requiere ficha completa)'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowChecklist((v) => !v)}
              className="min-h-[44px] py-2 px-3 rounded-xl bg-white dark:bg-[#071330] hover:bg-sky-100 dark:hover:bg-[#0c2050] border border-slate-300 dark:border-[#1e3f8f] text-slate-600 dark:text-[#9db6dd] hover:text-slate-950 dark:hover:text-white font-bold text-xs flex items-center justify-center gap-1.5 transition"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>Checklist de ruta ({completedChecklistCount}/{checklist.length})</span>
            </button>
          </div>

          {showChecklist && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#040919] border border-slate-300 dark:border-[#1e3f8f] space-y-2 animate-fade-in">
              {checklist.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleChecklistItem(item.id)}
                  className="w-full flex items-center gap-2.5 text-left text-xs text-slate-700 dark:text-gray-200 hover:text-slate-950 dark:hover:text-white py-1"
                >
                  {item.checked ? (
                    <CheckSquare className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-500 dark:text-gray-500 shrink-0" />
                  )}
                  <span className={item.checked ? 'line-through text-emerald-700 dark:text-emerald-300/80' : ''}>
                    {item.label}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
