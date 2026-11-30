import { MedicalRecord, calculatePregnancyProgress } from './medicalData';

export type TriageUrgency = 'critico' | 'alto' | 'moderado';

export interface TriagePriorityItem {
  id: string;
  title: string;
  category: 'Alergia' | 'Condición Crítica' | 'Obstetricia' | 'Medicación de Riesgo' | 'Antecedente';
  urgency: TriageUrgency;
  urgencyLabel: 'CRÍTICO' | 'ALTO' | 'ATENCIÓN';
  score: number;
  guidance: string;
}

export interface SmartTriageResult {
  topPriorities: TriagePriorityItem[];
  totalDetected: number;
  hasCriticalOrHigh: boolean;
}

interface RuleMatch {
  pattern: RegExp;
  score: number;
  urgency: TriageUrgency;
  category: TriagePriorityItem['category'];
  guidance: string;
}

const CLINICAL_RULES: RuleMatch[] = [
  // Critical life-safety allergies & anaphylaxis (highest score: 95-100)
  {
    pattern: /anafilax|edema\s+de\s+glotis|shock\s+anafil/i,
    score: 100,
    urgency: 'critico',
    category: 'Alergia',
    guidance: 'Riesgo de cierre de vía aérea. Preparar adrenalina / notificar de inmediato al 107.'
  },
  {
    pattern: /alerg\w*|penicilin|amoxicilin|betalact[aá]m|sulfa|aine|ibuprofeno|aspirina|dipirona|yodo|contraste|l[aá]tex|picadura/i,
    score: 96,
    urgency: 'critico',
    category: 'Alergia',
    guidance: 'Evitar exposición o administración del fármaco/alérgeno antes de confirmar con guardia.'
  },
  // Immediate cardiac / neurological / airway / bleeding life threats (85-94)
  {
    pattern: /marcapasos|desfibrilador|dai\b/i,
    score: 94,
    urgency: 'critico',
    category: 'Condición Crítica',
    guidance: 'Dispositivo cardíaco implantado. Evitar imanes y ajustar colocación de parches DEA.'
  },
  {
    pattern: /infarto|angina|arritmia|cardiopat|insuficiencia\s+card|stent|bypass|coronar/i,
    score: 92,
    urgency: 'critico',
    category: 'Condición Crítica',
    guidance: 'Prioridad cardiovascular. Evaluar dolor torácico, pulso y derivar urgente al 107.'
  },
  {
    pattern: /epilep|convuls|crisis\s+convuls|status\s+epil/i,
    score: 91,
    urgency: 'critico',
    category: 'Condición Crítica',
    guidance: 'Proteger la cabeza, lateralizar si está inconsciente y nunca introducir objetos en boca.'
  },
  {
    pattern: /acv|stroke|isquem|hemorragia\s+cerebral|aneurisma/i,
    score: 90,
    urgency: 'critico',
    category: 'Condición Crítica',
    guidance: 'Controlar simetría facial, habla y fuerza en brazos. Tiempo crítico de traslado.'
  },
  {
    pattern: /hemofilia|anticoagul|warfarina|acenocumarol|sintrom|xarelto|eliquis|rivaroxab|apixab|heparina|clopidogrel/i,
    score: 89,
    urgency: 'critico',
    category: 'Medicación de Riesgo',
    guidance: 'Alto riesgo de hemorragia interna o externa; aplicar compresión directa prolongada.'
  },
  {
    pattern: /diabet|insulina|hipoglucemia|cetoacidosis/i,
    score: 87,
    urgency: 'critico',
    category: 'Condición Crítica',
    guidance: 'Ante confusión o desmayo sospechar hipoglucemia; informar al 107 si usa insulina.'
  },
  {
    pattern: /asma\s*(sever|grave|cr[oó]nic)?|epoc|enfisema|broncoespasmo|traqueostom/i,
    score: 86,
    urgency: 'critico',
    category: 'Condición Crítica',
    guidance: 'Priorizar vía aérea y posición semisentada; verificar si lleva broncodilatador.'
  },
  // High priority chronic & systemic conditions (70-84)
  {
    pattern: /hipertens|\bhta\b|presi[oó]n\s+alta/i,
    score: 78,
    urgency: 'alto',
    category: 'Condición Crítica',
    guidance: 'Controlar presión arterial y evitar esfuerzo físico mientras llega la ambulancia.'
  },
  {
    pattern: /renal|di[aá]lisis|insuficiencia\s+hep|cirrosis|trasplant|inmunosupr|oncol[oó]g|quimioter/i,
    score: 77,
    urgency: 'alto',
    category: 'Condición Crítica',
    guidance: 'Condición sistémica sensible a fármacos y sueros; informar en triage hospitalario.'
  },
  {
    pattern: /hipotensi[oó]n|bradicardia|s[ií]ncope|desmayo|v[eé]rtigo/i,
    score: 74,
    urgency: 'alto',
    category: 'Condición Crítica',
    guidance: 'Mantener recostado, piernas ligeramente elevadas si no hay trauma de columna.'
  },
  {
    pattern: /tiroides|hipotiroid|hipertiroid|cel[ií]ac|glaucoma|pr[oó]tesis/i,
    score: 64,
    urgency: 'moderado',
    category: 'Condición Crítica',
    guidance: 'Antecedente clínico relevante para informar al médico de guardia.'
  }
];

function splitClinicalClauses(rawText?: string): string[] {
  if (!rawText || !rawText.trim()) return [];
  const primaryParts = rawText
    .split(/[\n,;·•|/]+|\s+\+\s+/g)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  const result: string[] = [];
  for (const part of primaryParts) {
    // Only split on " y " when both sides look like separate clinical conditions (>4 chars)
    const ySplit = part.split(/\s+y\s+/i);
    if (ySplit.length === 2 && ySplit[0].trim().length > 4 && ySplit[1].trim().length > 4 && !/tipo|factor|grado/i.test(part)) {
      result.push(ySplit[0].trim(), ySplit[1].trim());
    } else {
      result.push(part);
    }
  }
  return result;
}

function formatUrgencyLabel(urgency: TriageUrgency): TriagePriorityItem['urgencyLabel'] {
  switch (urgency) {
    case 'critico':
      return 'CRÍTICO';
    case 'alto':
      return 'ALTO';
    default:
      return 'ATENCIÓN';
  }
}

function classifyClause(
  text: string,
  source: 'enf' | 'med' | 'history'
): TriagePriorityItem {
  for (const rule of CLINICAL_RULES) {
    if (rule.pattern.test(text)) {
      const category =
        source === 'med' && rule.category === 'Condición Crítica'
          ? 'Medicación de Riesgo'
          : rule.category;
      return {
        id: `${source}-${text.toLowerCase().slice(0, 28)}`,
        title: text,
        category,
        urgency: rule.urgency,
        urgencyLabel: formatUrgencyLabel(rule.urgency),
        score: rule.score,
        guidance: rule.guidance
      };
    }
  }

  // Default fallback when user entered a condition/allergy or medication not matching specific keywords
  if (source === 'enf') {
    const looksLikeAllergy = /alerg|intoleranc|reacci[oó]n/i.test(text);
    return {
      id: `enf-${text.toLowerCase().slice(0, 28)}`,
      title: text,
      category: looksLikeAllergy ? 'Alergia' : 'Condición Crítica',
      urgency: looksLikeAllergy ? 'critico' : 'alto',
      urgencyLabel: looksLikeAllergy ? 'CRÍTICO' : 'ALTO',
      score: looksLikeAllergy ? 93 : 68,
      guidance: looksLikeAllergy
        ? 'Verificar compatibilidad farmacológica antes de administrar medicación.'
        : 'Comunicar este antecedente al personal del 107 o guardia médica.'
    };
  }

  if (source === 'med') {
    return {
      id: `med-${text.toLowerCase().slice(0, 28)}`,
      title: `Medicación: ${text}`,
      category: 'Medicación de Riesgo',
      urgency: 'moderado',
      urgencyLabel: 'ATENCIÓN',
      score: 52,
      guidance: 'Considerar posibles interacciones medicamentosas en la atención de urgencia.'
    };
  }

  return {
    id: `hist-${text.toLowerCase().slice(0, 28)}`,
    title: text,
    category: 'Antecedente',
    urgency: 'moderado',
    urgencyLabel: 'ATENCIÓN',
    score: 48,
    guidance: 'Antecedente quirúrgico o clínico registrado en la ficha del titular.'
  };
}

/**
 * Deterministically analyzes the saved emergency MedicalRecord and extracts
 * the top 3 highest-urgency medical conditions, allergies, or obstetric flags first.
 */
export function analyzeSmartTriage(record: MedicalRecord | null | undefined): SmartTriageResult {
  if (!record) {
    return { topPriorities: [], totalDetected: 0, hasCriticalOrHigh: false };
  }

  const candidates: TriagePriorityItem[] = [];

  // 1. Allergies & pre-existing conditions (record.enf)
  for (const clause of splitClinicalClauses(record.enf)) {
    candidates.push(classifyClause(clause, 'enf'));
  }

  // 2. Active pregnancy alert
  const pregnancy = calculatePregnancyProgress(record);
  if (pregnancy) {
    const isThirdTrimester = pregnancy.trimester === 3;
    candidates.push({
      id: 'pregnancy-active',
      title: `Embarazo en curso · ${pregnancy.monthLabel}`,
      category: 'Obstetricia',
      urgency: isThirdTrimester ? 'critico' : 'alto',
      urgencyLabel: isThirdTrimester ? 'CRÍTICO' : 'ALTO',
      score: isThirdTrimester ? 91 : 82,
      guidance: isThirdTrimester
        ? 'Prioridad obstétrica (3° trimestre). Lateralizar sobre lado izquierdo y evitar fármacos contraindicados.'
        : 'Informar edad gestacional antes de radiografías o administración de medicamentos.'
    });
  }

  // 3. Habitual medications (elevated if high-risk like insulin/anticoagulants)
  for (const medClause of splitClinicalClauses(record.med)) {
    candidates.push(classifyClause(medClause, 'med'));
  }

  // 4. Unprotected / visible surgical or hospitalization highlights
  if (!record.historialClinicoProtected) {
    for (const surg of splitClinicalClauses(record.cirugiasPrevias)) {
      candidates.push(classifyClause(surg, 'history'));
    }
    for (const hosp of splitClinicalClauses(record.internacionesPrevias)) {
      candidates.push(classifyClause(hosp, 'history'));
    }
  }

  // Deduplicate by normalized text while preserving highest score
  const uniqueMap = new Map<string, TriagePriorityItem>();
  for (const item of candidates) {
    const key = item.title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/^medicacion:\s*/i, '')
      .trim();
    const existing = uniqueMap.get(key);
    if (!existing || item.score > existing.score) {
      uniqueMap.set(key, item);
    }
  }

  const sorted = Array.from(uniqueMap.values()).sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.title.localeCompare(b.title);
  });

  const topPriorities = sorted.slice(0, 3);
  return {
    topPriorities,
    totalDetected: sorted.length,
    hasCriticalOrHigh: topPriorities.some((p) => p.urgency === 'critico' || p.urgency === 'alto')
  };
}
