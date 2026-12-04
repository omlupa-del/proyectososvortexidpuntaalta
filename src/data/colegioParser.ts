/**
 * Shared pure-TypeScript parser for circulars and emails sent by the
 * Colegio de Farmacéuticos (used by both the React importer and Express server).
 */

export const COLEGIO_PHARMACY_ALIASES: { id: string; name: string; aliases: string[] }[] = [
  { id: 'f1', name: 'Farmacia Zandonadi', aliases: ['zandonadi', 'zandonad'] },
  { id: 'f2', name: 'Farmacia Barresi', aliases: ['barresi', 'baresi', 'murature 1147'] },
  { id: 'f3', name: 'Farmacia El Águila', aliases: ['aguila', 'el aguila', 'águila', 'el águila'] },
  { id: 'f4', name: 'Farmacia Fontanarrosa', aliases: ['fontanarrosa', 'fontanarosa', '25 de mayo 345'] },
  { id: 'f5', name: 'Farmacia De Dios', aliases: ['de dios', 'dedios', 'brown 1535'] },
  { id: 'f6', name: 'Farmacia Ausili', aliases: ['ausili', 'humberto 756'] },
  { id: 'f7', name: 'Farmacia Bussinelli', aliases: ['bussinelli', 'businelli', 'saavedra 36'] },
  { id: 'f8', name: 'Maciel Farmacia y Perfumería', aliases: ['maciel', 'tucuman', 'tucumán', 'ruta 249', 'papa francisco'] },
  { id: 'f9', name: 'Farmacia Veron', aliases: ['veron', 'verón', 'brown y rivadavia', 'brown 502'] },
  { id: 'f10', name: 'Nueva Farmacia del Puerto', aliases: ['puerto', 'farmacia del puerto', 'irigoyen 438', 'nueva farmacia del puerto'] },
  { id: 'f11', name: 'Farmacia Galeno', aliases: ['galeno', 'mitre 913'] },
  { id: 'f12', name: 'Farmacia Curie', aliases: ['curie', '25 de mayo 571'] },
  { id: 'f13', name: 'Farmacia del Barrio', aliases: ['del barrio', 'barrio', 'paso 2132', 'juan jose paso 2132'] },
  { id: 'f14', name: 'Farmacia Marqués', aliases: ['marques', 'marqués', 'roca 2411'] },
  { id: 'f15', name: 'Farmacia Argentina', aliases: ['argentina', 'colon y rivadavia', 'colón y rivadavia', 'rivadavia 199'] },
  { id: 'f16', name: 'Farmacia García', aliases: ['garcia', 'garcía', 'espora 428'] },
  { id: 'f17', name: 'Farmacia Pereyra', aliases: ['pereyra', 'pereira', '9 de julio 1262'] },
  { id: 'f18', name: 'Farmacia Palavecino', aliases: ['palavecino', 'mitre 1202'] },
  { id: 'f19', name: 'Farmacia Punta Alta', aliases: ['punta alta', 'yrigoyen 860', 'hipolito yrigoyen 860'] },
  { id: 'f20', name: 'Farmacia del León', aliases: ['del leon', 'leon', 'león', 'del león', 'humberto 445', 'humberto i 445'] }
];

const SPANISH_MONTHS: Record<string, number> = {
  enero: 1, ene: 1,
  febrero: 2, feb: 2,
  marzo: 3, mar: 3,
  abril: 4, abr: 4,
  mayo: 5, may: 5,
  junio: 6, jun: 6,
  julio: 7, jul: 7,
  agosto: 8, ago: 8,
  septiembre: 9, setiembre: 9, sep: 9, set: 9,
  octubre: 10, oct: 10,
  noviembre: 11, nov: 11,
  diciembre: 12, dic: 12
};

export function normalizeText(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function stripHtmlToStructuredText(html: string): string {
  if (!html || typeof html !== 'string') return '';
  let out = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<head[\s\S]*?<\/head>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/tr|\/li|\/h[1-6])\b[^>]*>/gi, '\n')
    .replace(/<(td|th)\b[^>]*>/gi, ' · ')
    .replace(/<[^>]+>/g, ' ');

  out = out
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&aacute;/gi, 'á')
    .replace(/&eacute;/gi, 'é')
    .replace(/&iacute;/gi, 'í')
    .replace(/&oacute;/gi, 'ó')
    .replace(/&uacute;/gi, 'ú')
    .replace(/&ntilde;/gi, 'ñ')
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n >= 32 && n < 65535 ? String.fromCharCode(n) : ' ';
    });

  return out
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, ' ').replace(/^\s*·\s*|\s*·\s*$/g, '').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, 100_000);
}

export function detectMonthYearFromEmailText(
  subject: string,
  bodyText: string,
  referenceDate: Date = new Date()
): { month: number; year: number } {
  const combined = normalizeText(`${subject || ''}\n${(bodyText || '').slice(0, 1500)}`);

  const fallbackMonth = referenceDate.getMonth() + 1;
  const fallbackYear = referenceDate.getFullYear();

  const monthNamesPattern =
    '(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)';
  const monthYearRe = new RegExp(`\\b${monthNamesPattern}\\s*(?:de\\s+|del\\s+|[/\\-.]\\s*)?(20\\d{2})?\\b`, 'i');
  const mMatch = combined.match(monthYearRe);

  let detectedMonth = fallbackMonth;
  let detectedYear = fallbackYear;

  if (mMatch) {
    const mKey = mMatch[1].toLowerCase();
    if (SPANISH_MONTHS[mKey]) {
      detectedMonth = SPANISH_MONTHS[mKey];
    }
    if (mMatch[2]) {
      const y = parseInt(mMatch[2], 10);
      if (y >= 2024 && y <= 2035) detectedYear = y;
    } else if (detectedMonth < fallbackMonth - 6) {
      // e.g. Email received in December announcing January turns
      detectedYear = fallbackYear + 1;
    }
  } else {
    const slashMatch = combined.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/);
    if (slashMatch) {
      const parsedM = parseInt(slashMatch[2], 10);
      const parsedY = parseInt(slashMatch[3], 10);
      if (parsedM >= 1 && parsedM <= 12) detectedMonth = parsedM;
      if (parsedY >= 2024 && parsedY <= 2035) detectedYear = parsedY;
    }
  }

  return { month: detectedMonth, year: detectedYear };
}

export function isColegioPharmacyEmail(
  sender: string,
  subject: string,
  bodyText: string,
  customFilter?: string
): boolean {
  const normFilter = normalizeText(customFilter || '');
  const normHeader = normalizeText(`${sender || ''} ${subject || ''}`);
  const normBody = normalizeText((bodyText || '').slice(0, 12000));
  const combined = `${normHeader}\n${normBody}`;

  if (normFilter) {
    const tokens = normFilter
      .split(/[,;|]/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 3);
    if (tokens.some((tok) => normHeader.includes(tok))) {
      return true;
    }
  }

  const headerSignals = [
    'colegio de farmaceutic',
    'colegio farmaceutic',
    'farmacias de turno',
    'turnos de farmacia',
    'cronograma de turnos',
    'turnero',
    'filial rosales',
    'coronel rosales'
  ];
  if (headerSignals.some((sig) => normHeader.includes(sig))) {
    return true;
  }

  // Fallback heuristic: body mentions duty/turnos AND recognizes >= 3 local pharmacies
  const hasDutyCue =
    combined.includes('turno') ||
    combined.includes('guardia') ||
    combined.includes('08:30') ||
    combined.includes('colegio de farmaceutic');

  if (!hasDutyCue) return false;

  let matchedPharmacies = 0;
  for (const ph of COLEGIO_PHARMACY_ALIASES) {
    if (ph.aliases.some((alias) => combined.includes(normalizeText(alias)))) {
      matchedPharmacies += 1;
      if (matchedPharmacies >= 3) return true;
    }
  }

  return false;
}

/**
 * Parses raw text, tabular data, or circular sent by the Colegio de Farmacéuticos
 * and converts it into a dateKey -> pharmacyIds dictionary.
 */
export function parseColegioDutyRoster(
  rawText: string,
  defaultYear: number = 2026,
  defaultMonth: number = 11
): {
  schedule: Record<string, string[]>;
  matchedCount: number;
  unrecognizedLines: string[];
} {
  const schedule: Record<string, string[]> = {};
  const unrecognizedLines: string[] = [];
  const lines = rawText.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.length < 3) continue;

    const norm = normalizeText(line);

    if (
      norm.includes('colegio de farmaceutico') ||
      norm.includes('coronel rosales') ||
      norm.includes('horario de atencion') ||
      norm.includes('guardia de 08:30') ||
      norm.includes('dias de turno')
    ) {
      continue;
    }

    let detectedDay: number | null = null;
    let detectedMonth: number = defaultMonth;

    const dateRegex1 = /\b(\d{1,2})\s*[\/-]\s*(\d{1,2})(?:\s*[\/-]\s*(\d{2,4}))?\b/;
    const dateRegex2 = /\b(?:dia|día|fecha)?\s*(\d{1,2})\b/i;
    const dateRegex3 = /\b(\d{1,2})\s*(?:de\s+)?(enero|ene|febrero|feb|marzo|mar|abril|abr|mayo|may|junio|jun|julio|jul|agosto|ago|septiembre|setiembre|sep|set|octubre|oct|noviembre|nov|diciembre|dic)\b/i;

    const match3 = norm.match(dateRegex3);
    const match1 = line.match(dateRegex1);
    const match2 = line.match(dateRegex2);

    if (match3) {
      detectedDay = parseInt(match3[1], 10);
      if (SPANISH_MONTHS[match3[2].toLowerCase()]) {
        detectedMonth = SPANISH_MONTHS[match3[2].toLowerCase()];
      }
    } else if (match1) {
      detectedDay = parseInt(match1[1], 10);
      const parsedM = parseInt(match1[2], 10);
      if (parsedM >= 1 && parsedM <= 12) {
        detectedMonth = parsedM;
      }
    } else if (match2) {
      detectedDay = parseInt(match2[1], 10);
    }

    if (!detectedDay || detectedDay < 1 || detectedDay > 31) {
      const prefixMatch = line.match(/^(\d{1,2})[\s.:\-)\t]/);
      if (prefixMatch) {
        detectedDay = parseInt(prefixMatch[1], 10);
      }
    }

    if (!detectedDay || detectedDay < 1 || detectedDay > 31) {
      unrecognizedLines.push(line);
      continue;
    }

    const targetMonthStr = String(detectedMonth).padStart(2, '0');
    const dayStr = String(detectedDay).padStart(2, '0');
    const dateKey = `${defaultYear}-${targetMonthStr}-${dayStr}`;

    const foundIds: string[] = [];

    for (const ph of COLEGIO_PHARMACY_ALIASES) {
      for (const alias of ph.aliases) {
        const normAlias = normalizeText(alias);
        const regex = new RegExp(`\\b${normAlias}\\b`, 'i');
        if (regex.test(norm) || norm.includes(normAlias)) {
          if (!foundIds.includes(ph.id)) {
            foundIds.push(ph.id);
          }
          break;
        }
      }
    }

    if (foundIds.length > 0) {
      schedule[dateKey] = foundIds;
    } else {
      unrecognizedLines.push(line);
    }
  }

  return {
    schedule,
    matchedCount: Object.keys(schedule).length,
    unrecognizedLines
  };
}
