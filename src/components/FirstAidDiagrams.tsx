import React from 'react';

export type DiagramId =
  | 'rcp-check-scene'
  | 'rcp-call-107'
  | 'rcp-breathing'
  | 'rcp-hands-chest'
  | 'rcp-swap-dea'
  | 'rcp-baby-foot'
  | 'rcp-baby-fingers'
  | 'rcp-solo-help'
  | 'heimlich-assess'
  | 'heimlich-back-blows'
  | 'heimlich-fist-place'
  | 'heimlich-j-thrust'
  | 'heimlich-unconscious'
  | 'heimlich-baby-back'
  | 'heimlich-baby-chest'
  | 'heimlich-solo-fist'
  | 'heimlich-solo-chair'
  | 'wound-gloves-lie'
  | 'wound-direct-pressure'
  | 'wound-stack-gauze'
  | 'wound-bandage'
  | 'wound-tourniquet'
  | 'seizure-cushion-clear'
  | 'seizure-timer'
  | 'seizure-recovery-pos'
  | 'seizure-calm-id';

interface FirstAidDiagramProps {
  diagramId: DiagramId;
  cprPulse?: boolean;
  cprActive?: boolean;
}

export const FirstAidDiagram: React.FC<FirstAidDiagramProps> = ({
  diagramId,
  cprPulse = false,
  cprActive = false
}) => {
  const renderScene = () => {
    switch (diagramId) {
      case 'rcp-check-scene':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: asegurar entorno y tocar hombros">
            {/* Safe perimeter ring */}
            <ellipse cx="160" cy="130" rx="125" ry="34" fill="none" stroke="#10b981" strokeWidth="2.5" strokeDasharray="6 5" opacity="0.85" />
            <text x="160" y="170" textAnchor="middle" className="fill-emerald-700 dark:fill-emerald-300 text-[10px] font-bold">
              ENTORNO SEGURO · SUPERFICIE FIRME
            </text>
            {/* Supine person silhouette */}
            <circle cx="92" cy="108" r="16" className="fill-sky-200 dark:fill-sky-900 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            <rect x="112" y="96" width="88" height="28" rx="12" className="fill-sky-100 dark:fill-sky-950 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            <rect x="200" y="102" width="58" height="18" rx="8" className="fill-sky-100 dark:fill-sky-950 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            {/* Shoulder tap arrows */}
            <circle cx="125" cy="96" r="7" fill="#ef4444" opacity="0.25" />
            <circle cx="125" cy="96" r="3.5" fill="#ef4444" />
            <path d="M125 56 L125 83" stroke="#ef4444" strokeWidth="3" strokeLinecap="round" />
            <path d="M119 77 L125 85 L131 77" fill="none" stroke="#ef4444" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            {/* Speech wave */}
            <rect x="142" y="34" width="124" height="30" rx="10" className="fill-white dark:fill-[#0a1d44] stroke-red-500" strokeWidth="2" />
            <text x="204" y="53" textAnchor="middle" className="fill-red-700 dark:fill-red-300 text-[11px] font-black">
              ¿ME ESCUCHÁS?
            </text>
          </svg>
        );

      case 'rcp-call-107':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: llamar al 107 en altavoz y pedir desfibrilador">
            {/* Phone unit */}
            <rect x="44" y="34" width="82" height="114" rx="14" className="fill-slate-900 dark:fill-[#091838] stroke-emerald-500" strokeWidth="3" />
            <rect x="52" y="48" width="66" height="82" rx="6" className="fill-emerald-950" />
            <text x="85" y="84" textAnchor="middle" fill="#34d399" fontSize="26" fontWeight="900">107</text>
            <text x="85" y="106" textAnchor="middle" fill="#ffffff" fontSize="9.5" fontWeight="700">ALTAVOZ ON</text>
            {/* Speaker waves */}
            <path d="M138 72 Q152 90 138 108" fill="none" stroke="#10b981" strokeWidth="3" strokeLinecap="round" />
            <path d="M150 60 Q168 90 150 120" fill="none" stroke="#10b981" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
            {/* AED Card */}
            <rect x="184" y="48" width="96" height="84" rx="12" className="fill-amber-50 dark:fill-amber-950/60 stroke-amber-500" strokeWidth="2.5" />
            <path d="M236 64 L222 86 L233 86 L227 104 L245 81 L234 81 Z" fill="#f59e0b" />
            <text x="232" y="121" textAnchor="middle" className="fill-amber-900 dark:fill-amber-200 text-[11px] font-black">PEDIR DEA</text>
            <text x="160" y="168" textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 text-[10px] font-bold">
              NO CORTES LA LLAMADA MIENTRAS COMPRIMÍS
            </text>
          </svg>
        );

      case 'rcp-breathing':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: comprobar respiración mirando el pecho hasta 10 segundos">
            {/* Supine torso */}
            <line x1="34" y1="138" x2="286" y2="138" stroke="#64748b" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="80" cy="116" r="18" className="fill-sky-200 dark:fill-sky-900 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            <path d="M104 102 C140 90 185 95 220 105 L220 136 L104 136 Z" className="fill-sky-100 dark:fill-sky-950 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            {/* Chest rise/fall double arrows */}
            <path d="M158 64 L158 92" stroke="#0284c7" strokeWidth="3" strokeLinecap="round" />
            <path d="M151 72 L158 62 L165 72" fill="none" stroke="#0284c7" strokeWidth="3" strokeLinecap="round" />
            <path d="M151 84 L158 94 L165 84" fill="none" stroke="#0284c7" strokeWidth="3" strokeLinecap="round" />
            {/* 10s clock indicator */}
            <circle cx="248" cy="64" r="24" className="fill-white dark:fill-[#0a1d44] stroke-red-500" strokeWidth="2.5" />
            <text x="248" y="68" textAnchor="middle" className="fill-red-600 dark:fill-red-300 text-[13px] font-black">10 s</text>
            <text x="160" y="164" textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[10.5px] font-bold">
              MIRÁ SI EL PECHO SUBE NORMAL · SI NO RESPIRA, EMPEZÁ RCP
            </text>
          </svg>
        );

      case 'rcp-hands-chest': {
        const yOffset = cprActive && cprPulse ? 5 : 0;
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: posición de manos en el centro del pecho y compresión de 5 a 6 cm">
            {/* Ground */}
            <line x1="28" y1="146" x2="292" y2="146" stroke="#64748b" strokeWidth="2.5" strokeLinecap="round" />
            {/* Head + Torso side/3qtr */}
            <circle cx="72" cy="126" r="18" className="fill-sky-200 dark:fill-sky-900 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            <path d="M96 106 L222 106 C236 106 244 118 244 130 L244 144 L96 144 Z" className="fill-sky-100 dark:fill-sky-950 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            {/* Center sternum target zone */}
            <ellipse cx="156" cy="108" rx="22" ry="8" fill="#ef4444" opacity="0.3" />
            <circle cx="156" cy="108" r="5" fill="#dc2626" />
            {/* Locked straight arms pressing down */}
            <g transform={`translate(0, ${yOffset})`}>
              <line x1="142" y1="26" x2="152" y2="96" stroke="#0f172a" className="stroke-slate-700 dark:stroke-amber-300" strokeWidth="7" strokeLinecap="round" />
              <line x1="170" y1="26" x2="160" y2="96" stroke="#0f172a" className="stroke-slate-700 dark:stroke-amber-300" strokeWidth="7" strokeLinecap="round" />
              {/* Interlocked hands heel */}
              <rect x="138" y="92" width="36" height="14" rx="7" fill="#dc2626" stroke="#ffffff" strokeWidth="1.5" />
              {/* Vertical compression arrows */}
              <path d="M196 58 L196 96" stroke="#dc2626" strokeWidth="3.5" strokeLinecap="round" />
              <path d="M189 88 L196 98 L203 88" fill="none" stroke="#dc2626" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            </g>
            <rect x="210" y="54" width="84" height="32" rx="8" className="fill-red-600" />
            <text x="252" y="69" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="900">5 – 6 cm</text>
            <text x="252" y="81" textAnchor="middle" fill="#fee2e2" fontSize="8.5" fontWeight="700">100–120 / min</text>
            <text x="160" y="168" textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[10px] font-bold">
              BRAZOS RECTOS · TALÓN DE LA MANO EN EL CENTRO DEL PECHO
            </text>
          </svg>
        );
      }

      case 'rcp-swap-dea':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: colocación de parches DEA y relevo cada 2 minutos">
            {/* Chest front silhouette */}
            <circle cx="115" cy="40" r="16" className="fill-sky-200 dark:fill-sky-900 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            <path d="M72 64 C72 58 158 58 158 64 L152 146 L78 146 Z" className="fill-sky-100 dark:fill-sky-950 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            {/* Pad 1: Upper right chest */}
            <rect x="82" y="72" width="24" height="20" rx="4" fill="#f59e0b" stroke="#ffffff" strokeWidth="1.5" />
            <text x="94" y="85" textAnchor="middle" fill="#0f172a" fontSize="9" fontWeight="900">DEA 1</text>
            {/* Pad 2: Lower left side */}
            <rect x="128" y="108" width="24" height="20" rx="4" fill="#f59e0b" stroke="#ffffff" strokeWidth="1.5" />
            <text x="140" y="121" textAnchor="middle" fill="#0f172a" fontSize="9" fontWeight="900">DEA 2</text>
            {/* Rotation badge */}
            <rect x="184" y="54" width="110" height="68" rx="12" className="fill-white dark:fill-[#0a1d44] stroke-emerald-500" strokeWidth="2" />
            <text x="239" y="82" textAnchor="middle" className="fill-emerald-700 dark:fill-emerald-300 text-[13px] font-black">RELEVO</text>
            <text x="239" y="100" textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[11px] font-bold">Cada 2 min</text>
            <text x="160" y="168" textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[10px] font-bold">
              PARCHES EN PECHO SUPERIOR DERECHO Y COSTADO IZQUIERDO
            </text>
          </svg>
        );

      case 'rcp-baby-foot':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: estimular planta del pie del bebé sin sacudirlo">
            <ellipse cx="132" cy="94" rx="74" ry="30" className="fill-sky-100 dark:fill-sky-950 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            <circle cx="62" cy="90" r="18" className="fill-sky-200 dark:fill-sky-900 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            {/* Foot target */}
            <ellipse cx="222" cy="100" rx="16" ry="10" fill="#f43f5e" opacity="0.3" stroke="#e11d48" strokeWidth="2" />
            <path d="M254 70 L232 92" stroke="#e11d48" strokeWidth="3" strokeLinecap="round" />
            <path d="M231 82 L230 94 L242 93" fill="none" stroke="#e11d48" strokeWidth="3" strokeLinecap="round" />
            <text x="160" y="156" textAnchor="middle" className="fill-red-700 dark:fill-red-300 text-[11px] font-black">
              GOLPECITOS EN LA PLANTA DEL PIE · NUNCA SACUDIR
            </text>
          </svg>
        );

      case 'rcp-baby-fingers': {
        const yOffset = cprActive && cprPulse ? 4 : 0;
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: RCP bebé con 2 dedos en el centro del pecho a 4 cm">
            <line x1="40" y1="142" x2="280" y2="142" stroke="#64748b" strokeWidth="2.5" />
            <circle cx="88" cy="118" r="19" className="fill-sky-200 dark:fill-sky-900 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            <rect x="110" y="106" width="110" height="32" rx="14" className="fill-sky-100 dark:fill-sky-950 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            {/* Two fingers */}
            <g transform={`translate(0, ${yOffset})`}>
              <line x1="152" y1="54" x2="152" y2="104" stroke="#dc2626" strokeWidth="6" strokeLinecap="round" />
              <line x1="163" y1="54" x2="163" y2="104" stroke="#dc2626" strokeWidth="6" strokeLinecap="round" />
              <circle cx="157.5" cy="108" r="7" fill="#dc2626" opacity="0.3" />
            </g>
            <rect x="206" y="48" width="84" height="34" rx="8" fill="#dc2626" />
            <text x="248" y="64" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="900">2 DEDOS</text>
            <text x="248" y="76" textAnchor="middle" fill="#fee2e2" fontSize="9" fontWeight="700">~4 cm prof.</text>
            <text x="160" y="168" textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[10px] font-bold">
              JUSTO DEBAJO DE LA LÍNEA ENTRE LOS PEZONES
            </text>
          </svg>
        );
      }

      case 'rcp-solo-help':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: pedir auxilio solo, destrabar puerta y sentarse">
            {/* Open door */}
            <rect x="48" y="34" width="56" height="106" rx="4" className="fill-emerald-100 dark:fill-emerald-950/60 stroke-emerald-600" strokeWidth="2.5" />
            <polygon points="48,34 86,44 86,130 48,140" className="fill-emerald-500/30 stroke-emerald-600" strokeWidth="2" />
            <text x="76" y="156" textAnchor="middle" className="fill-emerald-700 dark:fill-emerald-300 text-[9.5px] font-black">PUERTA ABIERTA</text>
            {/* Seated person */}
            <circle cx="168" cy="76" r="14" className="fill-sky-200 dark:fill-sky-900 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            <path d="M158 94 L178 94 L184 128 L214 128 L214 140 L166 140 L158 124 Z" className="fill-sky-100 dark:fill-sky-950 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            {/* 107 Badge */}
            <rect x="220" y="56" width="66" height="44" rx="10" fill="#dc2626" />
            <text x="253" y="84" textAnchor="middle" fill="#ffffff" fontSize="18" fontWeight="900">107</text>
          </svg>
        );

      case 'heimlich-assess':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: signo universal de asfixia con manos al cuello">
            <circle cx="105" cy="48" r="18" className="fill-amber-100 dark:fill-amber-950 stroke-amber-600" strokeWidth="2.5" />
            <path d="M68 76 C68 68 142 68 142 76 L136 144 L74 144 Z" className="fill-amber-50 dark:fill-amber-950/60 stroke-amber-600" strokeWidth="2.5" />
            {/* Hands clutching throat */}
            <circle cx="105" cy="68" r="10" fill="#ef4444" opacity="0.3" />
            <path d="M84 90 L98 68 M126 90 L112 68" stroke="#dc2626" strokeWidth="4" strokeLinecap="round" />
            {/* Decision box */}
            <rect x="166" y="42" width="126" height="44" rx="10" className="fill-red-600" />
            <text x="229" y="61" textAnchor="middle" fill="#ffffff" fontSize="10" fontWeight="900">NO HABLA / NO TOSE</text>
            <text x="229" y="76" textAnchor="middle" fill="#fee2e2" fontSize="9.5" fontWeight="700">ACTUAR DE INMEDIATO</text>

            <rect x="166" y="96" width="126" height="44" rx="10" className="fill-white dark:fill-[#0a1d44] stroke-emerald-500" strokeWidth="2" />
            <text x="229" y="115" textAnchor="middle" className="fill-emerald-700 dark:fill-emerald-300 text-[10px] font-black">SI TOSE FUERTE</text>
            <text x="229" y="129" textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 text-[9px] font-bold">Animar a seguir tosiendo</text>
          </svg>
        );

      case 'heimlich-back-blows':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: persona inclinada hacia adelante recibiendo 5 golpes entre omóplatos">
            {/* Leaning person */}
            <circle cx="114" cy="64" r="15" className="fill-amber-100 dark:fill-amber-950 stroke-amber-600" strokeWidth="2.5" />
            <path d="M126 74 L172 106 L160 144 L140 144 L144 114 L112 86 Z" className="fill-amber-50 dark:fill-amber-950/60 stroke-amber-600" strokeWidth="2.5" />
            {/* Strike arrows on upper back */}
            <circle cx="152" cy="86" r="8" fill="#ef4444" opacity="0.3" />
            <path d="M204 52 L162 82" stroke="#dc2626" strokeWidth="4" strokeLinecap="round" />
            <path d="M164 70 L160 83 L173 83" fill="none" stroke="#dc2626" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="208" y="40" width="84" height="38" rx="10" fill="#dc2626" />
            <text x="250" y="57" textAnchor="middle" fill="#ffffff" fontSize="12" fontWeight="900">5 GOLPES</text>
            <text x="250" y="70" textAnchor="middle" fill="#fee2e2" fontSize="8.5" fontWeight="700">Entre omóplatos</text>
            <text x="160" y="168" textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[10px] font-bold">
              INCLINÁ EL TORSO HACIA ADELANTE · SOSTENÉ SU PECHO
            </text>
          </svg>
        );

      case 'heimlich-fist-place':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: puño cerrado justo arriba del ombligo y debajo del esternón">
            {/* Torso front */}
            <rect x="92" y="34" width="84" height="114" rx="18" className="fill-amber-50 dark:fill-amber-950/60 stroke-amber-600" strokeWidth="2.5" />
            {/* Sternum bottom marker */}
            <path d="M122 64 L134 74 L146 64" fill="none" stroke="#64748b" strokeWidth="2.5" strokeLinecap="round" />
            {/* Navel dot */}
            <circle cx="134" cy="118" r="3.5" fill="#64748b" />
            <text x="64" y="121" textAnchor="end" className="fill-slate-600 dark:fill-slate-300 text-[9px] font-bold">OMBLIGO</text>
            {/* Fist target above navel */}
            <circle cx="134" cy="96" r="14" fill="#dc2626" />
            <text x="134" y="100" textAnchor="middle" fill="#ffffff" fontSize="10" fontWeight="900">PUÑO</text>
            <line x1="152" y1="96" x2="196" y2="96" stroke="#dc2626" strokeWidth="2" strokeDasharray="3 3" />
            <rect x="196" y="74" width="102" height="44" rx="10" className="fill-white dark:fill-[#0a1d44] stroke-red-500" strokeWidth="2" />
            <text x="247" y="93" textAnchor="middle" className="fill-red-700 dark:fill-red-300 text-[10px] font-black">PULGAR ADENTRO</text>
            <text x="247" y="108" textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 text-[9px] font-bold">Arriba del ombligo</text>
          </svg>
        );

      case 'heimlich-j-thrust':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: movimiento en forma de J hacia adentro y hacia arriba">
            {/* Side torso profile */}
            <circle cx="132" cy="40" r="15" className="fill-amber-100 dark:fill-amber-950 stroke-amber-600" strokeWidth="2.5" />
            <path d="M116 60 L150 60 L154 140 L114 140 Z" className="fill-amber-50 dark:fill-amber-950/60 stroke-amber-600" strokeWidth="2.5" />
            {/* J-curve thrust arrow */}
            <path d="M196 106 L142 106 Q130 106 130 92 L130 76" fill="none" stroke="#dc2626" strokeWidth="4.5" strokeLinecap="round" />
            <path d="M123 84 L130 73 L137 84" fill="none" stroke="#dc2626" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            {/* Callout */}
            <rect x="184" y="42" width="112" height="48" rx="10" fill="#dc2626" />
            <text x="240" y="62" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="900">ADENTRO Y ARRIBA</text>
            <text x="240" y="77" textAnchor="middle" fill="#fee2e2" fontSize="9.5" fontWeight="700">5 compresiones en &quot;J&quot;</text>
            <text x="160" y="168" textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[10px] font-bold">
              EN EMBARAZO O CORPULENCIA: COMPRIMIR EN EL PECHO
            </text>
          </svg>
        );

      case 'heimlich-unconscious':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: si pierde el conocimiento acompañar al piso e iniciar RCP">
            <line x1="34" y1="142" x2="286" y2="142" stroke="#64748b" strokeWidth="2.5" />
            <circle cx="80" cy="122" r="16" className="fill-sky-200 dark:fill-sky-900 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            <rect x="100" y="110" width="116" height="28" rx="12" className="fill-sky-100 dark:fill-sky-950 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            <path d="M158 64 L158 104" stroke="#dc2626" strokeWidth="4" strokeLinecap="round" />
            <path d="M150 96 L158 106 L166 96" fill="none" stroke="#dc2626" strokeWidth="4" strokeLinecap="round" />
            <rect x="192" y="42" width="98" height="44" rx="10" fill="#dc2626" />
            <text x="241" y="61" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="900">INICIAR RCP</text>
            <text x="241" y="76" textAnchor="middle" fill="#fee2e2" fontSize="9" fontWeight="700">Confirmar 107</text>
          </svg>
        );

      case 'heimlich-baby-back':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: bebé boca abajo sobre antebrazo con cabeza más baja">
            {/* Forearm support sloping down left */}
            <line x1="68" y1="128" x2="220" y2="96" stroke="#0284c7" strokeWidth="10" strokeLinecap="round" opacity="0.45" />
            {/* Baby face-down tilted slightly downward */}
            <circle cx="86" cy="108" r="15" className="fill-amber-100 dark:fill-amber-950 stroke-amber-600" strokeWidth="2.5" />
            <path d="M100 96 L186 78 L192 104 L104 120 Z" className="fill-amber-50 dark:fill-amber-950/60 stroke-amber-600" strokeWidth="2.5" />
            {/* 5 strikes */}
            <path d="M150 38 L142 78" stroke="#dc2626" strokeWidth="4" strokeLinecap="round" />
            <path d="M136 70 L142 80 L150 72" fill="none" stroke="#dc2626" strokeWidth="3.5" strokeLinecap="round" />
            <rect x="196" y="34" width="98" height="38" rx="10" fill="#dc2626" />
            <text x="245" y="51" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="900">5 PALMADAS</text>
            <text x="245" y="64" textAnchor="middle" fill="#fee2e2" fontSize="8.5" fontWeight="700">Cabeza más baja</text>
            <text x="160" y="166" textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[10px] font-bold">
              SOSTENÉ LA MANDÍBULA SIN PRESIONAR LA GARGANTA
            </text>
          </svg>
        );

      case 'heimlich-baby-chest':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: bebé boca arriba sobre antebrazo con 5 compresiones de 2 dedos">
            <line x1="68" y1="128" x2="220" y2="96" stroke="#0284c7" strokeWidth="10" strokeLinecap="round" opacity="0.45" />
            <circle cx="86" cy="108" r="15" className="fill-amber-100 dark:fill-amber-950 stroke-amber-600" strokeWidth="2.5" />
            <path d="M100 96 L186 78 L192 104 L104 120 Z" className="fill-amber-50 dark:fill-amber-950/60 stroke-amber-600" strokeWidth="2.5" />
            <line x1="138" y1="42" x2="142" y2="86" stroke="#dc2626" strokeWidth="5.5" strokeLinecap="round" />
            <line x1="148" y1="42" x2="152" y2="84" stroke="#dc2626" strokeWidth="5.5" strokeLinecap="round" />
            <rect x="196" y="34" width="102" height="38" rx="10" fill="#dc2626" />
            <text x="247" y="51" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="900">5 EN EL PECHO</text>
            <text x="247" y="64" textAnchor="middle" fill="#fee2e2" fontSize="8.5" fontWeight="700">Alternar 5 y 5</text>
            <text x="160" y="166" textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[10px] font-bold">
              REVISÁ LA BOCA AL GIRAR POR SI EXPULSÓ EL OBJETO
            </text>
          </svg>
        );

      case 'heimlich-solo-fist':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: auto-Heimlich con tu propio puño arriba del ombligo">
            <rect x="114" y="34" width="92" height="110" rx="18" className="fill-amber-50 dark:fill-amber-950/60 stroke-amber-600" strokeWidth="2.5" />
            <circle cx="160" cy="116" r="3.5" fill="#64748b" />
            <circle cx="160" cy="92" r="14" fill="#dc2626" />
            <path d="M160 88 L160 66" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
            <path d="M154 73 L160 64 L166 73" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
            <text x="160" y="166" textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[10px] font-bold">
              CUBRÍ TU PUÑO CON LA OTRA MANO Y PRESIONÁ ADENTRO Y ARRIBA
            </text>
          </svg>
        );

      case 'heimlich-solo-chair':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: auto-Heimlich usando el respaldo redondeado de una silla">
            {/* Chair back */}
            <path d="M110 82 L110 144 M110 110 L74 110 L74 144" fill="none" stroke="#475569" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="110" cy="82" r="7" fill="#0284c7" />
            {/* Leaning person abdomen onto chair back */}
            <circle cx="146" cy="48" r="14" className="fill-amber-100 dark:fill-amber-950 stroke-amber-600" strokeWidth="2.5" />
            <path d="M138 66 L112 86 L142 114 L152 144 L170 144 L166 102 L154 68 Z" className="fill-amber-50 dark:fill-amber-950/60 stroke-amber-600" strokeWidth="2.5" />
            <path d="M148 108 L116 86" stroke="#dc2626" strokeWidth="4" strokeLinecap="round" />
            <text x="160" y="168" textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[10px] font-bold">
              PRESIONÁ EL ABDOMEN SOBRE EL BORDE DEL RESPALDO O MESADA
            </text>
          </svg>
        );

      case 'wound-gloves-lie':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: proteger tus manos y recostar a la persona">
            <rect x="44" y="42" width="84" height="86" rx="14" className="fill-emerald-50 dark:fill-emerald-950/50 stroke-emerald-500" strokeWidth="2.5" />
            <text x="86" y="80" textAnchor="middle" className="fill-emerald-700 dark:fill-emerald-300 text-[12px] font-black">GUANTES</text>
            <text x="86" y="98" textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 text-[9.5px] font-bold">o bolsa limpia</text>

            <line x1="150" y1="132" x2="286" y2="132" stroke="#64748b" strokeWidth="2.5" />
            <circle cx="174" cy="112" r="14" className="fill-sky-200 dark:fill-sky-900 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            <path d="M192 104 L244 104 L276 86" fill="none" stroke="#0284c7" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
            <text x="160" y="164" textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[10px] font-bold">
              RECOSTAR PARA EVITAR GOLPES POR MAREO
            </text>
          </svg>
        );

      case 'wound-direct-pressure':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: presión directa y continua durante 10 minutos con gasa limpia">
            {/* Limb outline */}
            <rect x="46" y="100" width="228" height="38" rx="19" className="fill-amber-100 dark:fill-amber-950/60 stroke-amber-700" strokeWidth="2.5" />
            {/* Wound line */}
            <line x1="142" y1="104" x2="178" y2="104" stroke="#dc2626" strokeWidth="5" strokeLinecap="round" />
            {/* Clean gauze stack */}
            <rect x="132" y="82" width="56" height="22" rx="4" fill="#ffffff" stroke="#10b981" strokeWidth="2.5" />
            {/* Direct vertical pressure arrows */}
            <path d="M160 36 L160 76" stroke="#059669" strokeWidth="5" strokeLinecap="round" />
            <path d="M150 66 L160 78 L170 66" fill="none" stroke="#059669" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="206" y="34" width="84" height="34" rx="10" fill="#059669" />
            <text x="248" y="55" textAnchor="middle" fill="#ffffff" fontSize="12" fontWeight="900">10 MIN</text>
            <text x="160" y="164" textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[10px] font-bold">
              PRESIÓN FIRME Y CONTINUA SIN LEVANTAR LA GASA
            </text>
          </svg>
        );

      case 'wound-stack-gauze':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: nunca retirar la primera gasa, sumar gasa limpia encima">
            <rect x="64" y="112" width="192" height="32" rx="14" className="fill-amber-100 dark:fill-amber-950/60 stroke-amber-700" strokeWidth="2.5" />
            {/* Layer 1 */}
            <rect x="128" y="96" width="64" height="16" rx="3" fill="#fecaca" stroke="#dc2626" strokeWidth="2" />
            {/* Layer 2 */}
            <rect x="124" y="72" width="72" height="18" rx="4" fill="#ffffff" stroke="#10b981" strokeWidth="2.5" />
            <path d="M160 40 L160 66" stroke="#059669" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M153 60 L160 68 L167 60" fill="none" stroke="#059669" strokeWidth="3" strokeLinecap="round" />
            <text x="160" y="30" textAnchor="middle" className="fill-emerald-700 dark:fill-emerald-300 text-[11px] font-black">
              + SUMAR NUEVA GASA ENCIMA
            </text>
            <text x="160" y="168" textAnchor="middle" className="fill-red-700 dark:fill-red-300 text-[10px] font-black">
              NUNCA ARRANQUES LA PRIMERA TELA (PROTEGE EL COÁGULO)
            </text>
          </svg>
        );

      case 'wound-bandage':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: vendaje compresivo firme verificando temperatura y color de los dedos">
            <rect x="52" y="78" width="216" height="44" rx="20" className="fill-amber-100 dark:fill-amber-950/60 stroke-amber-700" strokeWidth="2.5" />
            {/* Diagonal elastic wrap bands */}
            <path d="M116 74 L132 126 M136 74 L152 126 M156 74 L172 126 M176 74 L192 126" stroke="#10b981" strokeWidth="10" strokeLinecap="round" opacity="0.85" />
            {/* Capillary check on fingers */}
            <circle cx="256" cy="100" r="14" fill="#10b981" opacity="0.25" stroke="#059669" strokeWidth="2" />
            <text x="160" y="54" textAnchor="middle" className="fill-emerald-700 dark:fill-emerald-300 text-[11px] font-black">
              VENDA FIRME SOBRE EL APÓSITO
            </text>
            <text x="160" y="160" textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[10px] font-bold">
              CHEQUEÁ QUE LOS DEDOS SIGAN TIBIOS Y CON COLOR NORMAL
            </text>
          </svg>
        );

      case 'wound-tourniquet':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: banda ancha 5 a 7 cm arriba de herida grave y anotar hora">
            <rect x="44" y="84" width="232" height="40" rx="18" className="fill-amber-100 dark:fill-amber-950/60 stroke-amber-700" strokeWidth="2.5" />
            {/* Severe bleed site */}
            <circle cx="204" cy="104" r="10" fill="#dc2626" />
            {/* Wide band 5-7 cm ABOVE (towards heart/left) */}
            <rect x="114" y="76" width="26" height="56" rx="5" fill="#dc2626" stroke="#ffffff" strokeWidth="2" />
            {/* Distance bracket */}
            <line x1="142" y1="62" x2="202" y2="62" stroke="#dc2626" strokeWidth="2" />
            <text x="172" y="54" textAnchor="middle" className="fill-red-700 dark:fill-red-300 text-[10.5px] font-black">5–7 cm ARRIBA</text>
            <rect x="44" y="34" width="84" height="28" rx="8" className="fill-slate-900 dark:fill-white" />
            <text x="86" y="52" textAnchor="middle" className="fill-white dark:fill-slate-900 text-[10px] font-black">ANOTAR HORA</text>
            <text x="160" y="162" textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[10px] font-bold">
              SOLO ANTE HEMORRAGIA MASIVA QUE NO FRENA · BANDA ANCHA
            </text>
          </svg>
        );

      case 'seizure-cushion-clear':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: despejar objetos y proteger cabeza con tela blanda">
            {/* Soft cushion */}
            <rect x="64" y="114" width="54" height="18" rx="8" fill="#0ea5e9" opacity="0.35" stroke="#0284c7" strokeWidth="2" />
            <circle cx="91" cy="100" r="16" className="fill-sky-200 dark:fill-sky-900 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            <rect x="114" y="94" width="112" height="32" rx="14" className="fill-sky-100 dark:fill-sky-950 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            {/* Outward clear arrows */}
            <path d="M56 76 L32 62 M248 76 L276 62" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" />
            <text x="160" y="52" textAnchor="middle" className="fill-sky-800 dark:fill-cyan-300 text-[11px] font-black">
              PROTEGER CABEZA Y DESPEJAR EL PISO
            </text>
            <text x="160" y="164" textAnchor="middle" className="fill-red-700 dark:fill-red-300 text-[10px] font-black">
              NO METAS NADA EN LA BOCA NI SUJETES SUS BRAZOS
            </text>
          </svg>
        );

      case 'seizure-timer':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: controlar duración de la convulsión y llamar al 107 si pasa 5 minutos">
            <circle cx="110" cy="88" r="40" className="fill-white dark:fill-[#0a1d44] stroke-sky-500" strokeWidth="3.5" />
            <line x1="110" y1="88" x2="110" y2="62" stroke="#0284c7" strokeWidth="3.5" strokeLinecap="round" />
            <line x1="110" y1="88" x2="134" y2="88" stroke="#dc2626" strokeWidth="3.5" strokeLinecap="round" />
            <text x="110" y="114" textAnchor="middle" className="fill-sky-700 dark:fill-cyan-300 text-[11px] font-black">5 MIN</text>

            <rect x="172" y="54" width="114" height="66" rx="12" fill="#dc2626" />
            <text x="229" y="81" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="900">&gt; 5 MIN → 107</text>
            <text x="229" y="102" textAnchor="middle" fill="#fee2e2" fontSize="9.5" fontWeight="700">O si se repite</text>
          </svg>
        );

      case 'seizure-recovery-pos':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: posición lateral de seguridad para mantener vía aérea despejada">
            <line x1="34" y1="138" x2="286" y2="138" stroke="#64748b" strokeWidth="2.5" />
            {/* Side-lying figure */}
            <circle cx="88" cy="112" r="16" className="fill-sky-200 dark:fill-sky-900 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            <path d="M108 102 L192 98 L192 130 L108 130 Z" className="fill-sky-100 dark:fill-sky-950 stroke-sky-700 dark:stroke-sky-300" strokeWidth="2.5" />
            {/* Bent knee stability */}
            <path d="M188 112 L222 94 L256 128" fill="none" stroke="#0284c7" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
            {/* Rotation curved arrow */}
            <path d="M150 56 C168 56 176 74 166 86" fill="none" stroke="#10b981" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M161 78 L166 88 L175 82" fill="none" stroke="#10b981" strokeWidth="3" strokeLinecap="round" />
            <text x="160" y="164" textAnchor="middle" className="fill-emerald-700 dark:fill-emerald-300 text-[10.5px] font-black">
              GIRAR SUAVEMENTE DE COSTADO AL CEDER EL TEMBLOR
            </text>
          </svg>
        );

      case 'seizure-calm-id':
        return (
          <svg viewBox="0 0 320 180" className="w-full h-full" role="img" aria-label="Diagrama: acompañar con calma y revisar ficha médica Vortex ID">
            <rect x="64" y="42" width="192" height="92" rx="14" className="fill-white dark:fill-[#0a1d44] stroke-sky-500" strokeWidth="2.5" />
            <rect x="82" y="60" width="38" height="38" rx="6" className="fill-sky-100 dark:fill-sky-900 stroke-sky-600" strokeWidth="2" />
            <text x="101" y="84" textAnchor="middle" className="fill-sky-800 dark:fill-cyan-300 text-[11px] font-black">QR</text>
            <line x1="134" y1="68" x2="236" y2="68" stroke="#0284c7" strokeWidth="4" strokeLinecap="round" />
            <line x1="134" y1="84" x2="220" y2="84" stroke="#64748b" strokeWidth="3" strokeLinecap="round" />
            <line x1="134" y1="100" x2="200" y2="100" stroke="#64748b" strokeWidth="3" strokeLinecap="round" />
            <text x="160" y="162" textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[10px] font-bold">
              HABLARLE CON CALMA · REVISAR FICHA MÉDICA POR ANTECEDENTES
            </text>
          </svg>
        );
    }
  };

  return (
    <div className="w-full h-44 sm:h-48 rounded-2xl bg-gradient-to-br from-slate-50 via-white to-sky-50/70 dark:from-[#040c1f] dark:via-[#071533] dark:to-[#091c40] border border-slate-200 dark:border-[#1e3f8f] p-2.5 flex items-center justify-center overflow-hidden select-none">
      {renderScene()}
    </div>
  );
};
