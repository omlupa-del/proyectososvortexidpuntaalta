import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  HeartPulse,
  Wind,
  Bandage,
  Activity,
  PhoneCall,
  Volume2,
  VolumeX,
  Play,
  Square,
  RotateCcw,
  CheckCircle2,
  Circle,
  AlertTriangle,
  ShieldAlert,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  Clock,
  Stethoscope
} from 'lucide-react';
import { triggerDirectCall, playChirp } from '../utils/callHandler';
import { speakNaturalSpanish, stopVoiceAssistant } from '../utils/voiceAssistant';
import { FirstAidDiagram, DiagramId } from './FirstAidDiagrams';

type ProcedureId = 'rcp' | 'heimlich' | 'heridas' | 'convulsiones';
type AgeProfile = 'adulto' | 'bebe' | 'solo';

interface FirstAidStep {
  title: string;
  action: string;
  tip?: string;
  critical?: boolean;
  diagramId: DiagramId;
}

interface ProcedureDefinition {
  id: ProcedureId;
  shortLabel: string;
  title: string;
  subtitle: string;
  badge: string;
  accent: 'red' | 'amber' | 'emerald' | 'sky';
  whenToUse: string;
  neverDo: string[];
  hasProfiles?: boolean;
  stepsByProfile: Record<AgeProfile, FirstAidStep[]>;
}

const PROCEDURES: ProcedureDefinition[] = [
  {
    id: 'rcp',
    shortLabel: 'RCP',
    title: 'RCP · Reanimación Cardiopulmonar',
    subtitle: 'Solo con las manos (100 a 120 compresiones por minuto)',
    badge: 'Riesgo Vital',
    accent: 'red',
    whenToUse: 'La persona no responde al hablarle ni al sacudirle los hombros, y no respira o solo jadea.',
    neverDo: [
      'No interrumpas las compresiones más de 10 segundos.',
      'No dobles los codos ni apoyes los dedos sobre las costillas (presioná solo con el talón de la mano).',
      'No le des agua ni comida si empieza a despertar.'
    ],
    hasProfiles: true,
    stepsByProfile: {
      adulto: [
        {
          title: 'Asegurá el lugar y verificá si responde',
          action: 'Mirá que no haya cables, tránsito o fuego. Tocá fuerte los hombros y preguntá en voz alta: "¿Me escuchás? ¿Estás bien?".',
          tip: 'Si está boca abajo, girala con cuidado boca arriba sobre una superficie firme (el piso).',
          critical: true,
          diagramId: 'rcp-check-scene'
        },
        {
          title: 'Pedí ayuda y llamá al 107 en altavoz',
          action: 'Señalá a alguien cercano: "Llamá al 107 y traé un desfibrilador (DEA)". Si estás solo, tocá "107 Ambulancia" acá arriba y poné el teléfono en altavoz al lado.',
          tip: 'No cortes la llamada: el operador del 107 puede guiarte mientras seguís las maniobras.',
          diagramId: 'rcp-call-107'
        },
        {
          title: 'Comprobá la respiración (máximo 10 segundos)',
          action: 'Mirá si el pecho sube y baja con normalidad. Si no respira o solo hace boqueos esporádicos, asumí paro cardíaco y empezá RCP de inmediato.',
          critical: true,
          diagramId: 'rcp-breathing'
        },
        {
          title: 'Comprimí fuerte y rápido en el centro del pecho',
          action: 'Colocá el talón de una mano en el centro del pecho (entre las tetillas) y la otra mano encima entrelazando los dedos. Brazos rectos y hombros arriba de tus manos: hundí el pecho de 5 a 6 cm y dejá que vuelva a subir por completo.',
          tip: 'Activá el metrónomo a 110 BPM acá arriba para mantener el ritmo exacto sin cansarte de golpe.',
          critical: true,
          diagramId: 'rcp-hands-chest'
        },
        {
          title: 'Continuá sin parar hasta el arribo del 107',
          action: 'Si hay otra persona capacitada, túrnense cada 2 minutos (~200 compresiones) en menos de 5 segundos para mantener la fuerza. Si llega un DEA, encendelo y seguí sus instrucciones de voz.',
          tip: 'Si la persona respira normal y se mueve, colocala de costado (posición lateral) hasta que llegue la ambulancia.',
          diagramId: 'rcp-swap-dea'
        }
      ],
      bebe: [
        {
          title: 'Verificá respuesta del bebé (menor de 1 año)',
          action: 'Hablale fuerte y dale golpecitos suaves en la planta del pie. Nunca sacudas a un bebé.',
          critical: true,
          diagramId: 'rcp-baby-foot'
        },
        {
          title: 'Activá el 107 en altavoz inmediatamente',
          action: 'Llamá al 107 con el celular en altavoz o pedí a alguien que llame mientras comenzás la maniobra.',
          diagramId: 'rcp-call-107'
        },
        {
          title: 'Chequeá si respira por hasta 10 segundos',
          action: 'Observá el pecho y abdomen. Si no respira normalmente, iniciá compresiones suaves pero firmes sobre una superficie rígida.',
          diagramId: 'rcp-breathing'
        },
        {
          title: 'Compresiones con 2 dedos en el centro del pecho',
          action: 'Ubicá 2 dedos (índice y mayor) justo debajo de la línea imaginaria entre los pezones. Hundí unos 4 cm al ritmo de 110 compresiones por minuto, dejando que el pecho se expanda por completo.',
          tip: 'Si sabés dar ventilaciones de rescate, alterná 30 compresiones por 2 insuflaciones suaves cubriendo boca y nariz.',
          critical: true,
          diagramId: 'rcp-baby-fingers'
        },
        {
          title: 'Mantené el ritmo hasta que llegue el equipo médico',
          action: 'No detengas las compresiones hasta que el bebé muestre signos claros de vida o tome el control el personal del 107.',
          diagramId: 'rcp-swap-dea'
        }
      ],
      solo: [
        {
          title: 'RCP requiere un tercero; pedí auxilio ya',
          action: 'Si sentís dolor opresivo en el pecho, sudor frío o mareo intenso, sentate o acostate en el suelo, llamá al 107, destrabá la puerta de entrada y avisá a un vecino o familiar.',
          diagramId: 'rcp-solo-help'
        }
      ]
    }
  },
  {
    id: 'heimlich',
    shortLabel: 'Heimlich',
    title: 'Atragantamiento · Maniobra de Heimlich',
    subtitle: 'Desobstrucción urgente de la vía aérea por cuerpo extraño',
    badge: 'Asfixia',
    accent: 'amber',
    whenToUse: 'La persona se lleva las manos al cuello, no puede hablar, toser con fuerza ni emitir sonidos, o se pone morada.',
    neverDo: [
      'No le des golpes ni maniobras si todavía puede toser con fuerza: solo animala a seguir tosiendo.',
      'No metas los dedos a ciegas en la garganta porque podés empujar el objeto más adentro.',
      'No le ofrezcas agua ni miga de pan.'
    ],
    hasProfiles: true,
    stepsByProfile: {
      adulto: [
        {
          title: 'Preguntá "¿Te estás ahogando?"',
          action: 'Si logra toser fuerte o hablar, NO golpees la espalda: pedile que siga tosiendo. Si asiente, no emite sonido y se agarra el cuello, actuá ya y pedí que llamen al 107.',
          critical: true,
          diagramId: 'heimlich-assess'
        },
        {
          title: '5 golpes firmes entre los omóplatos',
          action: 'Colocate al costado y un poco atrás. Sostené su pecho con una mano, inclinalo hacia adelante y aplicá hasta 5 golpes secos con el talón de la otra mano entre ambos omóplatos.',
          tip: 'Mirale la boca después de cada golpe por si expulsó el objeto.',
          diagramId: 'heimlich-back-blows'
        },
        {
          title: 'Prepará la postura de Heimlich por detrás',
          action: 'Parate detrás de la persona y rodeale la cintura con tus brazos. Cerrá un puño con el pulgar hacia adentro y apoyalo justo arriba del ombligo (debajo del hueso del esternón).',
          critical: true,
          diagramId: 'heimlich-fist-place'
        },
        {
          title: '5 compresiones abdominales en "J" hacia adentro y arriba',
          action: 'Agarrá tu puño con la otra mano y presioná fuerte hacia adentro y hacia arriba como dibujando una letra "J". Repetí ciclos de 5 golpes de espalda + 5 compresiones hasta que expulse el objeto.',
          tip: 'En embarazadas o personas muy corpulentas, aplicá las compresiones en el centro del pecho en lugar del abdomen.',
          critical: true,
          diagramId: 'heimlich-j-thrust'
        },
        {
          title: 'Si se desmaya: al piso e iniciá RCP',
          action: 'Acompañalo al suelo protegiendo su cabeza, confirmá que alguien llamó al 107 y comenzá compresiones torácicas de RCP de inmediato (mirando la boca antes de ventilar si ves el objeto suelto).',
          diagramId: 'heimlich-unconscious'
        }
      ],
      bebe: [
        {
          title: 'Confirmá obstrucción grave en el bebé',
          action: 'Si el bebé no llora, no tose fuerte y cambia de color en labios o cara, pedí que llamen al 107 mientras actuás.',
          critical: true,
          diagramId: 'heimlich-assess'
        },
        {
          title: '5 palmadas en la espalda boca abajo',
          action: 'Apoyá al bebé boca abajo sobre tu antebrazo (su cabeza más baja que el torso), sosteniendo su mandíbula con tus dedos sin apretar la garganta. Da 5 palmadas firmes entre los omóplatos.',
          critical: true,
          diagramId: 'heimlich-baby-back'
        },
        {
          title: '5 compresiones en el pecho boca arriba',
          action: 'Girá al bebé boca arriba sosteniendo cabeza y cuello sobre el otro antebrazo (cabeza hacia abajo). Presioná 5 veces con 2 dedos en el centro del pecho, entre los pezones.',
          critical: true,
          diagramId: 'heimlich-baby-chest'
        },
        {
          title: 'Alterná 5 y 5 hasta que expulse el objeto',
          action: 'Repetí los 5 golpes dorsales y 5 compresiones torácicas. Si deja de responder, iniciá RCP pediátrica y revisá visualmente la boca antes de soplar.',
          diagramId: 'heimlich-unconscious'
        }
      ],
      solo: [
        {
          title: 'Auto-Heimlich si estás solo y te ahogás',
          action: 'Cerrá un puño arriba de tu ombligo y cubrilo con la otra mano para presionar hacia adentro y arriba.',
          critical: true,
          diagramId: 'heimlich-solo-fist'
        },
        {
          title: 'Usá el respaldo de una silla firme',
          action: 'Apoyá tu abdomen superior (justo arriba del ombligo) contra el borde redondeado del respaldo de una silla o mesada y dejate caer con fuerza hacia adelante y arriba hasta liberar la vía aérea.',
          diagramId: 'heimlich-solo-chair'
        }
      ]
    }
  },
  {
    id: 'heridas',
    shortLabel: 'Heridas',
    title: 'Heridas, Hemorragias y Vendaje',
    subtitle: 'Control rápido de sangrado y vendaje compresivo seguro',
    badge: 'Sangrado',
    accent: 'emerald',
    whenToUse: 'Corte profundo, herida sangrante abundante o traumatismo abierto mientras esperás al móvil del 107.',
    neverDo: [
      'NUNCA retires la primera gasa o tela si se empapó de sangre (rompés el coágulo que se está formando).',
      'No coloques café, algodón suelto, pasta dental, alcohol puro ni pomadas dentro de una herida abierta.',
      'No retires objetos clavados grandes (cuchillos, vidrios profundos): inmovilizalos alrededor sin sacarlos.'
    ],
    hasProfiles: false,
    stepsByProfile: {
      adulto: [
        {
          title: 'Protección básica y calma',
          action: 'Si tenés guantes descartables o una bolsa limpia para cubrir tus manos, usalos. Recostá a la persona para evitar que se golpee si se marea al ver sangre.',
          diagramId: 'wound-gloves-lie'
        },
        {
          title: 'Presión directa firme y continua (sin soltar)',
          action: 'Cubrí la herida con gasas estériles o una remera/toalla limpia doblada y presioná con ambas manos de forma constante durante al menos 10 minutos sin levantar para mirar.',
          tip: 'Podés usar el cronómetro de presión de 10 minutos que está acá arriba.',
          critical: true,
          diagramId: 'wound-direct-pressure'
        },
        {
          title: 'Si la gasa se empapa: sumá otra encima',
          action: 'Jamás arranques la tela pegada a la herida. Apoyá nuevas gasas o paños limpios directamente encima y seguí presionando con firmeza.',
          critical: true,
          diagramId: 'wound-stack-gauze'
        },
        {
          title: 'Vendaje compresivo firme',
          action: 'Cuando disminuya el sangrado o necesites liberar las manos, envolvé con una venda elástica o tira de tela firme sobre los apósitos. Comprobá que los dedos sigan tibios y con color normal (si se ponen fríos o morados, aflojá un poco el vendaje).',
          diagramId: 'wound-bandage'
        },
        {
          title: 'Solo en hemorragia masiva que no frena (extremidades)',
          action: 'Si la sangre sale a borbotones en un brazo o pierna y no cede con presión directa, colocá una banda ancha (nunca alambre ni soga fina) 5–7 cm arriba de la herida, ajustá hasta frenar el sangrado y anotá la hora exacta para el médico del 107.',
          critical: true,
          diagramId: 'wound-tourniquet'
        }
      ],
      bebe: [],
      solo: []
    }
  },
  {
    id: 'convulsiones',
    shortLabel: 'Convulsiones',
    title: 'Convulsiones y Desmayo Súbito',
    subtitle: 'Cómo cuidar a la persona sin lastimarla hasta que ceda la crisis',
    badge: 'Neurológico',
    accent: 'sky',
    whenToUse: 'Movimientos bruscos involuntarios, rigidez corporal, pérdida brusca de conciencia o caída al piso.',
    neverDo: [
      'NUNCA intentes abrirle la boca ni metas dedos, lápices, cucharas o pañuelos entre los dientes.',
      'No sujetes ni inmovilices con fuerza sus brazos o piernas durante la sacudida.',
      'No le des agua ni medicamentos por boca hasta que esté totalmente lúcida.'
    ],
    hasProfiles: false,
    stepsByProfile: {
      adulto: [
        {
          title: 'Despejá el entorno y protegé su cabeza',
          action: 'Corré sillas, mesas y objetos duros. Colocá algo blando (una campera doblada o almohadón) debajo de su cabeza y aflojale corbatas o cuellos apretados.',
          critical: true,
          diagramId: 'seizure-cushion-clear'
        },
        {
          title: 'Controlá el tiempo y llamá al 107 si supera 5 minutos',
          action: 'Mirá la hora de inicio. Llamá al 107 de inmediato si dura más de 5 minutos, si se repite otra crisis seguida, si está embarazada, tiene diabetes o se golpeó la cabeza.',
          diagramId: 'seizure-timer'
        },
        {
          title: 'Posición lateral de seguridad al terminar los temblores',
          action: 'Apenas cedan los movimientos, girala suavemente de costado (posición lateral) para que la saliva o un eventual vómito salgan hacia afuera y pueda respirar libremente.',
          critical: true,
          diagramId: 'seizure-recovery-pos'
        },
        {
          title: 'Acompañá hasta que recupere la orientación',
          action: 'Al despertar puede estar confundida o somnolienta. Hablale con calma, decile dónde está y revisá su Ficha Médica Vortex ID por epilepsia o medicación habitual.',
          diagramId: 'seizure-calm-id'
        }
      ],
      bebe: [],
      solo: []
    }
  }
];

interface FirstAidSectionProps {
  compact?: boolean;
  defaultExpanded?: boolean;
}

export const FirstAidSection: React.FC<FirstAidSectionProps> = ({
  compact = false,
  defaultExpanded = false
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(defaultExpanded);
  const [activeId, setActiveId] = useState<ProcedureId>('rcp');
  const [ageProfile, setAgeProfile] = useState<AgeProfile>('adulto');
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [completedSteps, setCompletedSteps] = useState<Record<string, boolean>>({});
  const [isSpeakingGuide, setIsSpeakingGuide] = useState<boolean>(false);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  // Interactive 110 BPM CPR Metronome State
  const [cprActive, setCprActive] = useState<boolean>(false);
  const [cprPulse, setCprPulse] = useState<boolean>(false);
  const [cprCount, setCprCount] = useState<number>(0);
  const [cprElapsedSec, setCprElapsedSec] = useState<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const metronomeTimerRef = useRef<number | null>(null);
  const cprSecondsTimerRef = useRef<number | null>(null);

  // Interactive 10-Minute Direct Pressure Timer State (for Wounds)
  const [pressureRunning, setPressureRunning] = useState<boolean>(false);
  const [pressureSecondsLeft, setPressureSecondsLeft] = useState<number>(600);
  const pressureTimerRef = useRef<number | null>(null);

  const activeProcedure = useMemo(
    () => PROCEDURES.find((p) => p.id === activeId) || PROCEDURES[0],
    [activeId]
  );

  const effectiveProfile: AgeProfile = activeProcedure.hasProfiles
    ? activeProcedure.stepsByProfile[ageProfile]?.length > 0
      ? ageProfile
      : 'adulto'
    : 'adulto';

  const currentSteps = activeProcedure.stepsByProfile[effectiveProfile] || [];
  const safeStepIdx = Math.min(stepIndex, Math.max(0, currentSteps.length - 1));
  const currentStep = currentSteps[safeStepIdx];

  useEffect(() => {
    const onVoiceState = (ev: Event) => {
      const detail = (ev as CustomEvent<{ active: boolean; sourceId?: string | null }>).detail;
      if (!detail?.active || detail?.sourceId !== 'first_aid') {
        setIsSpeakingGuide(false);
      }
    };
    window.addEventListener('vortex_voice_state', onVoiceState);
    return () => window.removeEventListener('vortex_voice_state', onVoiceState);
  }, []);

  // Cleanup timers and audio context on unmount
  useEffect(() => {
    return () => {
      if (metronomeTimerRef.current) window.clearInterval(metronomeTimerRef.current);
      if (cprSecondsTimerRef.current) window.clearInterval(cprSecondsTimerRef.current);
      if (pressureTimerRef.current) window.clearInterval(pressureTimerRef.current);
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  const playMetronomeBeat = (isAccent: boolean) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(isAccent ? 980 : 720, now);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.07);
    } catch {
      // ignore audio restrictions
    }
  };

  const stopCprMetronome = () => {
    if (metronomeTimerRef.current) {
      window.clearInterval(metronomeTimerRef.current);
      metronomeTimerRef.current = null;
    }
    if (cprSecondsTimerRef.current) {
      window.clearInterval(cprSecondsTimerRef.current);
      cprSecondsTimerRef.current = null;
    }
    setCprActive(false);
    setCprPulse(false);
  };

  const toggleCprMetronome = () => {
    if (cprActive) {
      stopCprMetronome();
      return;
    }

    setCprActive(true);
    setCprCount(1);
    setCprElapsedSec(0);
    setCprPulse(true);
    playMetronomeBeat(true);
    window.setTimeout(() => setCprPulse(false), 160);

    // 110 BPM => ~545ms interval
    let beatNum = 1;
    metronomeTimerRef.current = window.setInterval(() => {
      beatNum += 1;
      setCprCount(beatNum);
      setCprPulse(true);
      playMetronomeBeat(beatNum % 30 === 1);
      window.setTimeout(() => setCprPulse(false), 160);
    }, 545);

    cprSecondsTimerRef.current = window.setInterval(() => {
      setCprElapsedSec((s) => s + 1);
    }, 1000);
  };

  const togglePressureTimer = () => {
    playChirp('click');
    if (pressureRunning) {
      if (pressureTimerRef.current) {
        window.clearInterval(pressureTimerRef.current);
        pressureTimerRef.current = null;
      }
      setPressureRunning(false);
      return;
    }
    setPressureRunning(true);
    pressureTimerRef.current = window.setInterval(() => {
      setPressureSecondsLeft((prev) => {
        if (prev <= 1) {
          if (pressureTimerRef.current) {
            window.clearInterval(pressureTimerRef.current);
            pressureTimerRef.current = null;
          }
          setPressureRunning(false);
          playChirp('success');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const resetPressureTimer = () => {
    if (pressureTimerRef.current) {
      window.clearInterval(pressureTimerRef.current);
      pressureTimerRef.current = null;
    }
    setPressureRunning(false);
    setPressureSecondsLeft(600);
  };

  const formatTimer = (totalSec: number) => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const handleSelectProcedure = (id: ProcedureId) => {
    playChirp('click');
    setActiveId(id);
    setStepIndex(0);
    if (id !== 'rcp' && cprActive) {
      stopCprMetronome();
    }
    if (isSpeakingGuide) {
      stopVoiceAssistant();
      setIsSpeakingGuide(false);
    }
    if (!isExpanded) setIsExpanded(true);
  };

  const handleToggleSpeakStep = () => {
    if (isSpeakingGuide) {
      stopVoiceAssistant();
      setIsSpeakingGuide(false);
      return;
    }
    if (!currentStep) return;
    const ensureEndPunctuation = (part: string) => {
      const cleaned = part.trim();
      if (!cleaned) return '';
      return /[.!?]$/.test(cleaned) ? cleaned : `${cleaned}.`;
    };
    const parts = [
      ensureEndPunctuation(activeProcedure.title),
      `Paso ${safeStepIdx + 1} de ${currentSteps.length}.`,
      ensureEndPunctuation(currentStep.title),
      ensureEndPunctuation(currentStep.action),
      currentStep.tip ? ensureEndPunctuation(`Consejo: ${currentStep.tip}`) : ''
    ].filter(Boolean);
    speakNaturalSpanish(
      parts.join(' '),
      0.92,
      () => setIsSpeakingGuide(true),
      () => setIsSpeakingGuide(false),
      () => setIsSpeakingGuide(false),
      'first_aid'
    );
  };

  const toggleStepDone = (idx: number) => {
    playChirp('click');
    const key = `${activeId}-${effectiveProfile}-${idx}`;
    setCompletedSteps((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const goPrevStep = () => {
    if (safeStepIdx === 0) return;
    playChirp('click');
    setStepIndex((i) => Math.max(0, i - 1));
  };

  const goNextStep = () => {
    playChirp('click');
    if (safeStepIdx < currentSteps.length - 1) {
      setStepIndex((i) => i + 1);
    } else {
      setStepIndex(0);
    }
  };

  const handleCarouselTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleCarouselTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartXRef.current === null || touchStartYRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const endY = e.changedTouches[0]?.clientY ?? touchStartYRef.current;
    const dx = endX - touchStartXRef.current;
    const dy = endY - touchStartYRef.current;
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    // Only trigger slide change on deliberate horizontal swipe
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0 && safeStepIdx < currentSteps.length - 1) {
        playChirp('click');
        setStepIndex(safeStepIdx + 1);
      } else if (dx > 0 && safeStepIdx > 0) {
        playChirp('click');
        setStepIndex(safeStepIdx - 1);
      }
    }
  };

  const getTabIcon = (id: ProcedureId) => {
    switch (id) {
      case 'rcp':
        return <HeartPulse className="w-4 h-4 shrink-0" />;
      case 'heimlich':
        return <Wind className="w-4 h-4 shrink-0" />;
      case 'heridas':
        return <Bandage className="w-4 h-4 shrink-0" />;
      case 'convulsiones':
        return <Activity className="w-4 h-4 shrink-0" />;
    }
  };

  return (
    <section
      id="primeros-auxilios"
      aria-label="Guía interactiva de primeros auxilios mientras llega la ambulancia"
      className={`${
        compact ? 'my-3' : 'my-5'
      } relative rounded-3xl bg-white dark:bg-[#060f23] border-2 border-red-400/80 dark:border-red-500/60 shadow-lg dark:shadow-2xl overflow-hidden transition-colors duration-200 scroll-mt-20`}
    >
      {/* Centered High-Visibility Top Header */}
      <div className="p-4 sm:p-5 bg-gradient-to-b from-rose-50 via-white to-sky-50/40 dark:from-[#1b0811] dark:via-[#0b1633] dark:to-[#07132c] border-b border-rose-200 dark:border-red-500/35 flex flex-col items-center text-center gap-3">
        <div className="flex flex-col items-center gap-2 max-w-2xl">
          <div className="flex items-center justify-center gap-2.5 flex-wrap">
            <div className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center shadow-md shrink-0">
              <Stethoscope className="w-5 h-5" />
            </div>
            <h2 className="text-xl sm:text-2xl font-black font-heading text-slate-900 dark:text-white tracking-wide uppercase text-balance leading-tight">
              Primeros Auxilios de Emergencia
            </h2>
          </div>

          <p className="text-xs sm:text-sm text-slate-600 dark:text-[#9db6dd] leading-snug">
            <span className="font-bold text-red-700 dark:text-red-300">Mientras llega el 107</span>
            <span aria-hidden="true"> · </span>
            <span>Guía interactiva paso a paso para cualquier persona sin formación médica (RCP, Heimlich, Heridas)</span>
          </p>
        </div>

        <div className="flex items-center justify-center gap-2 flex-wrap w-full">
          <button
            type="button"
            onClick={() => triggerDirectCall('107', '107 Emergencias Médicas', 'emergency')}
            className="min-h-[42px] py-2 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-black inline-flex items-center justify-center gap-1.5 shadow active:scale-95 transition"
          >
            <PhoneCall className="w-4 h-4 shrink-0" />
            <span>107 Ambulancia</span>
          </button>
          <button
            type="button"
            onClick={() => triggerDirectCall('911', '911 Policía', 'emergency')}
            className="min-h-[42px] py-2 px-3.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs sm:text-sm font-black inline-flex items-center justify-center gap-1.5 shadow active:scale-95 transition"
          >
            <PhoneCall className="w-4 h-4 shrink-0" />
            <span>911 Policía</span>
          </button>
          <button
            type="button"
            onClick={() => {
              playChirp('click');
              setIsExpanded((v) => !v);
            }}
            aria-expanded={isExpanded}
            className="min-h-[42px] py-2 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#0a1a3d] dark:hover:bg-[#122a63] border border-slate-300 dark:border-[#24478a] text-slate-800 dark:text-cyan-200 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition active:scale-95"
          >
            <span>{isExpanded ? 'Ocultar guía' : 'Abrir guía'}</span>
            {isExpanded ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
          </button>
        </div>
      </div>

      {/* Quick Procedure Selector Tabs (Always visible so responder can jump in 1 tap even if folded) */}
      <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-[#050d24] border-b border-slate-200 dark:border-[#162d59] grid grid-cols-2 sm:grid-cols-4 gap-2">
        {PROCEDURES.map((proc) => {
          const selected = proc.id === activeId && isExpanded;
          return (
            <button
              key={proc.id}
              type="button"
              onClick={() => handleSelectProcedure(proc.id)}
              aria-pressed={selected}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-left transition active:scale-[0.98] flex items-center gap-2 ${
                selected
                  ? proc.accent === 'red'
                    ? 'bg-red-600 border-red-400 text-white shadow-md'
                    : proc.accent === 'amber'
                      ? 'bg-amber-500 border-amber-300 text-slate-950 shadow-md'
                      : proc.accent === 'emerald'
                        ? 'bg-emerald-600 border-emerald-400 text-white shadow-md'
                        : 'bg-sky-600 border-sky-400 text-white shadow-md'
                  : 'bg-white dark:bg-[#08132c] hover:bg-sky-50 dark:hover:bg-[#0f224d] border-slate-200 dark:border-[#1c3b73] text-slate-800 dark:text-white'
              }`}
            >
              <span
                className={
                  selected
                    ? 'text-current'
                    : proc.accent === 'red'
                      ? 'text-red-600 dark:text-red-400'
                      : proc.accent === 'amber'
                        ? 'text-amber-600 dark:text-amber-300'
                        : proc.accent === 'emerald'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-sky-600 dark:text-cyan-300'
                }
              >
                {getTabIcon(proc.id)}
              </span>
              <div className="min-w-0">
                <span className="block text-xs font-black leading-tight truncate">{proc.shortLabel}</span>
                <span
                  className={`block text-[10px] truncate ${
                    selected
                      ? proc.accent === 'amber'
                        ? 'text-slate-900/80 font-bold'
                        : 'text-white/90'
                      : 'text-slate-500 dark:text-[#9db6dd]'
                  }`}
                >
                  {proc.badge}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Expanded Interactive Procedure Body */}
      {isExpanded && (
        <div className="p-3.5 sm:p-5 space-y-4 animate-fade-in">
          {/* Active Procedure Intro + Voice Toggle */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <h3 className="text-base sm:text-lg font-black font-heading text-slate-900 dark:text-white">
                {activeProcedure.title}
              </h3>
              <p className="text-xs text-slate-600 dark:text-[#9db6dd]">{activeProcedure.subtitle}</p>
            </div>

            <button
              type="button"
              onClick={handleToggleSpeakStep}
              className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition active:scale-95 shrink-0 ${
                isSpeakingGuide
                  ? 'bg-red-600 border-red-400 text-white shadow'
                  : 'bg-sky-50 hover:bg-sky-100 dark:bg-[#0a1f55] dark:hover:bg-[#122e7a] border-sky-300 dark:border-cyan-400/60 text-sky-800 dark:text-cyan-200'
              }`}
            >
              {isSpeakingGuide ? (
                <>
                  <VolumeX className="w-4 h-4 shrink-0" />
                  <span>Detener voz</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4 shrink-0" />
                  <span>Escuchar paso en voz alta</span>
                </>
              )}
            </button>
          </div>

          {/* When to use banner */}
          <div className="p-3 rounded-2xl bg-sky-50 dark:bg-[#071536] border border-sky-200 dark:border-[#1e3f8f] text-xs text-slate-800 dark:text-[#cfe0ff] leading-snug">
            <strong className="text-sky-800 dark:text-cyan-300 uppercase tracking-wider text-[10px] block mb-0.5">
              ¿Cuándo aplicar esta maniobra?
            </strong>
            {activeProcedure.whenToUse}
          </div>

          {/* Age / Situation Profile Selector (for RCP & Heimlich) */}
          {activeProcedure.hasProfiles && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-bold text-slate-600 dark:text-[#9db6dd] uppercase tracking-wider">
                Persona asistida:
              </span>
              {(['adulto', 'bebe', 'solo'] as AgeProfile[]).map((prof) => {
                if ((activeProcedure.stepsByProfile[prof] || []).length === 0) return null;
                const label =
                  prof === 'adulto'
                    ? 'Adulto o Niño (+1 año)'
                    : prof === 'bebe'
                      ? 'Bebé (-1 año)'
                      : 'Estoy solo (Auto-auxilio)';
                const active = effectiveProfile === prof;
                return (
                  <button
                    key={prof}
                    type="button"
                    onClick={() => {
                      playChirp('click');
                      setAgeProfile(prof);
                      setStepIndex(0);
                    }}
                    className={`py-1.5 px-3 rounded-lg text-xs font-bold border transition ${
                      active
                        ? 'bg-slate-900 dark:bg-cyan-400 text-white dark:text-slate-950 border-slate-900 dark:border-cyan-300 shadow'
                        : 'bg-slate-100 dark:bg-[#08132c] border-slate-300 dark:border-[#1e3f8f] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#10234f]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Special Interactive Tool 1: Live 110 BPM CPR Metronome */}
          {activeId === 'rcp' && (
            <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-[#1b0811] border-2 border-red-400 dark:border-red-500/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`w-12 h-12 rounded-2xl border-2 flex items-center justify-center transition-transform duration-100 shrink-0 ${
                    cprActive
                      ? cprPulse
                        ? 'scale-115 bg-red-600 border-white text-white shadow-lg shadow-red-600/50'
                        : 'scale-95 bg-red-100 dark:bg-red-950 border-red-500 text-red-700 dark:text-red-300'
                      : 'bg-white dark:bg-[#08132c] border-red-300 dark:border-red-500/50 text-red-600 dark:text-red-400'
                  }`}
                >
                  <HeartPulse className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white uppercase tracking-wide">
                      Metrónomo RCP · 110 BPM
                    </span>
                    {cprActive && (
                      <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-mono font-black tabular-nums">
                        {cprCount} comp. · {formatTimer(cprElapsedSec)}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-700 dark:text-rose-200/90 leading-snug">
                    Seguí cada pulso sonoro y visual hundiendo 5 cm en el centro del pecho sin parar.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={toggleCprMetronome}
                className={`py-2.5 px-4 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition shrink-0 ${
                  cprActive
                    ? 'bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-950'
                    : 'bg-red-600 hover:bg-red-500 text-white'
                }`}
              >
                {cprActive ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Detener ritmo</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Iniciar ritmo RCP</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* Special Interactive Tool 2: 10-Minute Direct Wound Pressure Timer */}
          {activeId === 'heridas' && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-[#061f18] border border-emerald-400 dark:border-emerald-500/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                      Reloj de Presión Directa (10 min)
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-white dark:bg-black/40 border border-emerald-400 text-emerald-800 dark:text-emerald-300 font-mono text-xs font-black tabular-nums">
                      {formatTimer(pressureSecondsLeft)}
                    </span>
                  </div>
                  <p className="text-[11px] text-emerald-900 dark:text-emerald-200/90 leading-snug">
                    Mantené la presión firme sin levantar la gasa hasta completar el tiempo o que llegue la ambulancia.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={togglePressureTimer}
                  className={`py-2 px-3.5 rounded-xl font-black text-xs flex items-center gap-1.5 shadow active:scale-95 transition ${
                    pressureRunning
                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  }`}
                >
                  {pressureRunning ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                  <span>{pressureRunning ? 'Pausar' : 'Iniciar reloj'}</span>
                </button>
                <button
                  type="button"
                  onClick={resetPressureTimer}
                  className="p-2 rounded-xl bg-white dark:bg-[#07122c] border border-slate-300 dark:border-[#1e3f8f] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#0d2252] transition"
                  title="Reiniciar cronómetro a 10:00"
                  aria-label="Reiniciar cronómetro de presión"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Visual Step-by-Step Interactive Carousel Header + Stepper */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-700 dark:text-[#b4ccf0]">
                Carrusel visual interactivo · Deslizá o usá las flechas
              </span>
              <span className="font-mono font-bold tabular-nums text-slate-600 dark:text-[#9db6dd]">
                {safeStepIdx + 1} / {currentSteps.length}
              </span>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {currentSteps.map((_, idx) => {
                const isCurrent = idx === safeStepIdx;
                const done = Boolean(completedSteps[`${activeId}-${effectiveProfile}-${idx}`]);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      playChirp('click');
                      setStepIndex(idx);
                    }}
                    className={`flex-1 min-w-[68px] min-h-[40px] py-2 px-2 rounded-xl border text-center transition flex items-center justify-center gap-1 whitespace-nowrap ${
                      isCurrent
                        ? 'bg-sky-100 dark:bg-[#0d2454] border-sky-600 dark:border-[#37c8ff] text-slate-900 dark:text-white shadow-sm'
                        : done
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400/70 text-emerald-800 dark:text-emerald-200'
                          : 'bg-slate-50 dark:bg-[#050b1f] border-slate-200 dark:border-[#1a3366] text-slate-600 dark:text-[#9db6dd]'
                    }`}
                  >
                    <span className="text-[11px] font-mono font-bold tabular-nums">
                      Paso {idx + 1} {done ? '✓' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive Sliding Carousel Viewport */}
          <div
            role="region"
            aria-roledescription="carousel"
            aria-label={`Pasos visuales de ${activeProcedure.title}`}
            tabIndex={0}
            onTouchStart={handleCarouselTouchStart}
            onTouchEnd={handleCarouselTouchEnd}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                goNextStep();
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                goPrevStep();
              }
            }}
            className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-[#1e3f8f] bg-slate-50/70 dark:bg-[#050e24] focus-visible:outline-2 focus-visible:outline-sky-500 touch-pan-y"
          >
            {/* Floating Left/Right Slide Arrows on Viewport Edges */}
            {currentSteps.length > 1 && (
              <>
                <button
                  type="button"
                  disabled={safeStepIdx === 0}
                  onClick={goPrevStep}
                  aria-label="Paso anterior del carrusel"
                  className="hidden sm:flex absolute left-2 top-24 z-10 w-11 h-11 rounded-full bg-white/95 dark:bg-[#0a1a3d]/95 border border-slate-300 dark:border-[#24478a] text-slate-900 dark:text-white items-center justify-center shadow-md hover:bg-sky-50 dark:hover:bg-[#122a63] disabled:opacity-30 transition"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={goNextStep}
                  aria-label={safeStepIdx < currentSteps.length - 1 ? 'Siguiente paso del carrusel' : 'Volver al paso 1'}
                  className="hidden sm:flex absolute right-2 top-24 z-10 w-11 h-11 rounded-full bg-white/95 dark:bg-[#0a1a3d]/95 border border-slate-300 dark:border-[#24478a] text-slate-900 dark:text-white items-center justify-center shadow-md hover:bg-sky-50 dark:hover:bg-[#122a63] transition"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}

            {/* Sliding Track */}
            <div
              className="flex transition-transform duration-300 ease-out"
              style={{ transform: `translateX(-${safeStepIdx * 100}%)` }}
            >
              {currentSteps.map((step, idx) => {
                const slideDone = Boolean(completedSteps[`${activeId}-${effectiveProfile}-${idx}`]);
                return (
                  <div
                    key={`${activeId}-${effectiveProfile}-${idx}`}
                    aria-hidden={idx !== safeStepIdx}
                    className="w-full shrink-0 p-3.5 sm:p-5 sm:px-14"
                  >
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                      {/* Visual Diagram Panel */}
                      <div className="lg:col-span-5 flex flex-col justify-between gap-2">
                        <FirstAidDiagram
                          diagramId={step.diagramId}
                          cprActive={cprActive}
                          cprPulse={cprPulse}
                        />
                        <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-[#9db6dd] px-1">
                          <span className="font-mono font-bold tabular-nums">
                            Ilustración paso {idx + 1} de {currentSteps.length}
                          </span>
                          {step.critical && (
                            <span className="font-bold text-red-700 dark:text-red-300">
                              Acción prioritaria
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Step Action Content */}
                      <div className="lg:col-span-7 flex flex-col justify-between gap-3">
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-xs font-mono font-bold tabular-nums text-sky-700 dark:text-cyan-300">
                              Paso {idx + 1} de {currentSteps.length}
                            </span>

                            <button
                              type="button"
                              onClick={() => toggleStepDone(idx)}
                              className={`min-h-[40px] py-1.5 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${
                                slideDone
                                  ? 'bg-emerald-600 border-emerald-400 text-white'
                                  : 'bg-white dark:bg-[#08132c] border-slate-300 dark:border-[#24478a] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#10234f]'
                              }`}
                            >
                              {slideDone ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <Circle className="w-4 h-4 shrink-0" />}
                              <span>{slideDone ? 'Hecho' : 'Marcar hecho'}</span>
                            </button>
                          </div>

                          <h4 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-snug text-balance">
                            {step.title}
                          </h4>

                          <p className="text-sm text-slate-800 dark:text-[#eaf3ff] leading-relaxed font-medium">
                            {step.action}
                          </p>

                          {step.tip && (
                            <div className="p-3 rounded-xl bg-white dark:bg-[#071536] border border-sky-200 dark:border-cyan-500/35 text-xs text-sky-900 dark:text-cyan-200 leading-snug">
                              <strong>Consejo práctico:</strong> {step.tip}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Bottom Carousel Dots + Large Thumb-Zone Navigation */}
            <div className="px-3.5 sm:px-5 py-3 bg-white dark:bg-[#07132e] border-t border-slate-200 dark:border-[#1a3366] flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={safeStepIdx === 0}
                onClick={goPrevStep}
                className="min-h-[44px] py-2 px-3.5 rounded-xl bg-slate-100 dark:bg-[#08132c] border border-slate-300 dark:border-[#24478a] text-slate-800 dark:text-white font-bold text-xs flex items-center gap-1 disabled:opacity-40 transition active:scale-95 whitespace-nowrap"
              >
                <ChevronLeft className="w-4 h-4 shrink-0" />
                <span>Anterior</span>
              </button>

              {/* Carousel Indicator Dots */}
              <div className="flex items-center gap-1.5" role="tablist" aria-label="Diapositivas del procedimiento">
                {currentSteps.map((_, idx) => {
                  const activeDot = idx === safeStepIdx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      role="tab"
                      aria-selected={activeDot}
                      aria-label={`Ir al paso ${idx + 1}`}
                      onClick={() => {
                        playChirp('click');
                        setStepIndex(idx);
                      }}
                      className={`h-2.5 rounded-full transition-all ${
                        activeDot
                          ? 'w-6 bg-blue-600 dark:bg-cyan-400'
                          : 'w-2.5 bg-slate-300 dark:bg-[#24478a] hover:bg-slate-400'
                      }`}
                    />
                  );
                })}
              </div>

              <button
                type="button"
                onClick={goNextStep}
                className="min-h-[44px] py-2 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-[#1e5bff] hover:brightness-110 text-white font-black text-xs flex items-center gap-1 shadow transition active:scale-95 whitespace-nowrap"
              >
                <span>
                  {safeStepIdx < currentSteps.length - 1 ? 'Siguiente paso' : 'Volver al Paso 1'}
                </span>
                <ChevronRight className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </div>

          {/* Qué NO hacer Safety Box */}
          <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-500/50 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-800 dark:text-amber-300">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Qué NO hacer (errores frecuentes)</span>
            </div>
            <ul className="space-y-1 text-xs text-amber-950 dark:text-amber-100/90">
              {activeProcedure.neverDo.map((rule, i) => (
                <li key={i} className="flex items-start gap-1.5 leading-snug">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
};
