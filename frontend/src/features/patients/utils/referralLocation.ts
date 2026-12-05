import {
  MISAMIS_ORIENTAL_MUNICIPALITIES,
  FALLBACK_BARANGAYS,
} from '../hooks/useAddressLocation';
import type { PsgcItem } from '../types';

/**
 * Extended Misamis Oriental fallback barangays shared across referral selectors.
 * Mirrors the mobile app's referral barangay options and PSGC codes.
 */
export const EXTENDED_FALLBACK_BARANGAYS: Record<string, PsgcItem[]> = {
  ...FALLBACK_BARANGAYS,
  '104324000': [ // Tagoloan
    { code: '104324001', name: 'Baluarte' },
    { code: '104324002', name: 'Casinglot' },
    { code: '104324003', name: 'Gracia' },
    { code: '104324004', name: 'Mohon' },
    { code: '104324005', name: 'Natumolan' },
    { code: '104324006', name: 'Poblacion' },
    { code: '104324007', name: 'Rosario' },
    { code: '104324008', name: 'Santa Ana' },
    { code: '104324009', name: 'Santa Cruz' },
    { code: '104324010', name: 'Sugbongcogon' },
    { code: '104324011', name: 'San Francisco' },
    { code: '104324012', name: 'San Isidro' },
    { code: '104324013', name: 'Tugatog' },
    { code: '104324014', name: 'Lower Becerril' },
    { code: '104324015', name: 'Upper Becerril' },
  ],
  '104311000': [ // Jasaan
    { code: '104311001', name: 'Aplaya' },
    { code: '104311002', name: 'Bobontugan' },
    { code: '104311003', name: 'Corrales' },
    { code: '104311004', name: 'Dana-o' },
    { code: '104311005', name: 'Jampason' },
    { code: '104311006', name: 'Kimaya' },
    { code: '104311007', name: 'Lower Jasaan' },
    { code: '104311008', name: 'Luz Banzon' },
    { code: '104311009', name: 'Natubo' },
    { code: '104311010', name: 'Poblacion' },
    { code: '104311011', name: 'San Antonio' },
    { code: '104311012', name: 'San Isidro' },
    { code: '104311013', name: 'San Nicolas' },
    { code: '104311014', name: 'Solana' },
    { code: '104311015', name: 'Upper Jasaan' },
  ],
  '104302000': [ // Balingasag
    { code: '104302001', name: 'Baliwagan' },
    { code: '104302002', name: 'Binitinan' },
    { code: '104302003', name: 'Blanco' },
    { code: '104302004', name: 'Calawag' },
    { code: '104302005', name: 'Camuayan' },
    { code: '104302006', name: 'Cogon' },
    { code: '104302007', name: 'Dansuli' },
    { code: '104302008', name: 'Dumarait' },
    { code: '104302009', name: 'Hermano' },
    { code: '104302010', name: 'Kauswagan' },
    { code: '104302011', name: 'Linabu' },
    { code: '104302012', name: 'Linggangao' },
    { code: '104302013', name: 'Mambayaan' },
    { code: '104302014', name: 'Mandangoa' },
    { code: '104302015', name: 'Napaliran' },
    { code: '104302016', name: 'Poblacion' },
    { code: '104302017', name: 'San Francisco' },
    { code: '104302018', name: 'San Isidro' },
    { code: '104302019', name: 'San Juan' },
    { code: '104302020', name: 'Talusan' },
    { code: '104302021', name: 'Waterfall' },
  ],
  '104321000': [ // Opol
    { code: '104321001', name: 'Barra' },
    { code: '104321002', name: 'Bonbon' },
    { code: '104321003', name: 'Cauyonan' },
    { code: '104321004', name: 'Igpit' },
    { code: '104321005', name: 'Limonda' },
    { code: '104321006', name: 'Lower Patag' },
    { code: '104321007', name: 'Luyong Bonbon' },
    { code: '104321008', name: 'Malanang' },
    { code: '104321009', name: 'Nangcaon' },
    { code: '104321010', name: 'Patag' },
    { code: '104321011', name: 'Poblacion' },
    { code: '104321012', name: 'Taboc' },
    { code: '104321013', name: 'Upper Patag' },
  ],
  '104305000': [ // City of Cagayan De Oro
    { code: '104305001', name: 'Agusan' },
    { code: '104305002', name: 'Balulang' },
    { code: '104305003', name: 'Bayabas' },
    { code: '104305004', name: 'Bonbon' },
    { code: '104305005', name: 'Bugo' },
    { code: '104305006', name: 'Bulua' },
    { code: '104305007', name: 'Camaman-an' },
    { code: '104305008', name: 'Carmen' },
    { code: '104305009', name: 'Consolacion' },
    { code: '104305010', name: 'Cugman' },
    { code: '104305011', name: 'Gusa' },
    { code: '104305012', name: 'Iponan' },
    { code: '104305013', name: 'Kauswagan' },
    { code: '104305014', name: 'Lapasan' },
    { code: '104305015', name: 'Macabalan' },
    { code: '104305016', name: 'Macasandig' },
    { code: '104305017', name: 'Nazareth' },
    { code: '104305018', name: 'Patag' },
    { code: '104305019', name: 'Poblacion' },
    { code: '104305020', name: 'Puerto' },
    { code: '104305021', name: 'Puntod' },
    { code: '104305022', name: 'Tablon' },
  ],
};

export interface ResolvedReferralLocation {
  municipalityCode: string;
  barangayName: string;
}

export interface ResolveReferralLocationOptions {
  explicitMunicipality?: string | null;
  explicitBarangay?: string | null;
  hintTexts?: Array<string | null | undefined>;
}

const MOBILE_MUNICIPALITY_CODE_MAP: Record<string, string> = {
  tagoloan: '104324000',
  cdo: '104305000',
  balingasag: '104302000',
  jasaan: '104311000',
  opol: '104321000',
  claveria: '104306000',
  villanueva: '104326000',
  other: 'other',
};

const MUNICIPALITY_ALIASES: Array<{ code: string; aliases: string[] }> = [
  ...MISAMIS_ORIENTAL_MUNICIPALITIES.map((m) => {
    const base = normalizeLocationText(m.name);
    const withoutCityOf = base.replace(/^city of\s+/, '');
    const aliases = new Set<string>([base, withoutCityOf]);
    if (m.code === '104305000') {
      aliases.add('cagayan de oro city');
      aliases.add('cagayan de oro');
      aliases.add('cdo');
    } else if (m.code === '104307000') {
      aliases.add('el salvador city');
      aliases.add('el salvador');
    } else if (m.code === '104308000') {
      aliases.add('gingoog city');
      aliases.add('gingoog');
    }
    return {
      code: m.code,
      aliases: Array.from(aliases).filter(Boolean).sort((a, b) => b.length - a.length),
    };
  }),
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeLocationText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\bsta\.?\s+/g, 'santa ')
    .replace(/\bsto\.?\s+/g, 'santo ')
    .replace(/\bbrgy\.?\s+/g, 'barangay ')
    .replace(/[().,/\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findMatchingBarangayOption(
  barangays: PsgcItem[],
  targetName: string
): PsgcItem | undefined {
  const trimmed = targetName.trim();
  if (!trimmed) return undefined;

  const exact = barangays.find((b) => b.name === trimmed);
  if (exact) return exact;

  const normalizedTarget = normalizeLocationText(trimmed).replace(/^barangay\s+/, '');
  return barangays.find((b) => {
    const normalizedOption = normalizeLocationText(b.name).replace(/^barangay\s+/, '');
    return normalizedOption === normalizedTarget;
  });
}

/**
 * Returns true if the given barangay name exists in more than one Misamis Oriental
 * municipality in the known fallback map (e.g., Poblacion, Bonbon, Patag, San Isidro),
 * or collides with a municipality name (e.g., Sugbongcogon).
 */
export function isAmbiguousBarangayName(barangayName: string): boolean {
  const normalized = normalizeLocationText(barangayName).replace(/^barangay\s+/, '');
  if (!normalized) return false;

  if (MUNICIPALITY_ALIASES.some((m) => m.aliases.includes(normalized))) {
    return true;
  }

  let matchCount = 0;
  for (const list of Object.values(EXTENDED_FALLBACK_BARANGAYS)) {
    if (list.some((item) => normalizeLocationText(item.name) === normalized)) {
      matchCount += 1;
      if (matchCount > 1) return true;
    }
  }
  return false;
}

/**
 * Formats a suggested BHS facility name, appending the municipality name when the
 * barangay name is ambiguous across multiple municipalities so stored records can
 * always be cleanly re-resolved back into the cascading dropdowns.
 */
export function formatSuggestedReferralFacility(
  barangayName: string,
  municipalityCode: string,
  baseSuggestion: string
): string {
  if (!baseSuggestion || !municipalityCode || municipalityCode === 'other') {
    return baseSuggestion;
  }
  if (!isAmbiguousBarangayName(barangayName)) {
    return baseSuggestion;
  }
  const mun = MISAMIS_ORIENTAL_MUNICIPALITIES.find((m) => m.code === municipalityCode);
  if (!mun) return baseSuggestion;
  return `${baseSuggestion}, ${mun.name}`;
}

function matchMunicipalityCodeInText(text?: string | null): string {
  if (!text) return '';
  const raw = text.trim();
  if (!raw) return '';

  const lower = raw.toLowerCase();
  if (MOBILE_MUNICIPALITY_CODE_MAP[lower]) {
    return MOBILE_MUNICIPALITY_CODE_MAP[lower];
  }

  const directCode = MISAMIS_ORIENTAL_MUNICIPALITIES.find((m) => m.code === raw);
  if (directCode) return directCode.code;

  const normalized = normalizeLocationText(raw);
  if (!normalized) return '';

  // Sort all alias pairs by length descending so multi-word cities match first
  const allAliases: Array<{ code: string; alias: string }> = [];
  for (const entry of MUNICIPALITY_ALIASES) {
    for (const alias of entry.aliases) {
      allAliases.push({ code: entry.code, alias });
    }
  }
  allAliases.sort((a, b) => b.alias.length - a.alias.length);

  for (const { code, alias } of allAliases) {
    const pattern = new RegExp(`(?:^|\\s|-)${escapeRegExp(alias)}(?:$|\\s|-)`, 'i');
    if (pattern.test(normalized)) {
      return code;
    }
  }

  return '';
}

function isOtherFacilityPlaceholder(facilityName: string): boolean {
  const normalized = normalizeLocationText(facilityName);
  return (
    normalized === 'other' ||
    normalized === 'other facility' ||
    normalized === 'other facility specify' ||
    normalized === 'other medical facility' ||
    normalized === 'other health facility' ||
    normalized.includes('outside misamis oriental') ||
    normalized.includes('outside misor')
  );
}

function isBarangayHealthFacilityName(facilityName: string): boolean {
  const normalized = normalizeLocationText(facilityName);
  return (
    /\bbarangay\s+health\s+(station|center|centre)\b/.test(normalized) ||
    /\bbarangay\b.*\b(health\s+(station|center|centre)|bhs)\b/.test(normalized) ||
    /\bbhs\b/.test(normalized)
  );
}

function extractBarangayCandidate(facilityName: string): string {
  let cleaned = facilityName.trim();
  if (!cleaned) return '';

  // Remove parenthetical suffixes like (BHS), (RHU), (Tagoloan)
  cleaned = cleaned.replace(/\([^)]*\)/g, ' ');

  // If formatted like "Poblacion Barangay Health Station, Jasaan" or "... - Jasaan",
  // take the facility portion before a comma or spaced dash.
  const segment = cleaned.split(/\s*,\s*|\s+-\s+/)[0] || cleaned;
  cleaned = segment.trim();

  // Strip common facility suffixes
  cleaned = cleaned
    .replace(
      /\s+(?:barangay\s+health\s+station|barangay\s+health\s+center|barangay\s+health\s+centre|health\s+station|health\s+center|health\s+centre|rural\s+health\s+unit|city\s+health\s+office|bhs|rhu|cho)$/i,
      ''
    )
    .replace(/^(?:barangay|brgy\.?)\s+/i, '')
    .trim();

  return cleaned;
}

/**
 * Resolves a stored/mobile referral facility string (e.g. "Cugman Barangay Health Station"
 * or "Barangay Cugman Health Station (BHS)") back into the cascading
 * City/Municipality code and Barangay name used by the check-in and referral forms.
 */
export function resolveReferralLocation(
  facilityName?: string | null,
  options: ResolveReferralLocationOptions = {}
): ResolvedReferralLocation {
  const rawFacility = (facilityName || '').trim();
  const explicitMun = matchMunicipalityCodeInText(options.explicitMunicipality);
  const explicitBrgy = (options.explicitBarangay || '').trim();

  if (explicitMun) {
    if (explicitMun === 'other') {
      return { municipalityCode: 'other', barangayName: '' };
    }
    const fallbackList = EXTENDED_FALLBACK_BARANGAYS[explicitMun] || [];
    const matched = explicitBrgy ? findMatchingBarangayOption(fallbackList, explicitBrgy) : undefined;
    return {
      municipalityCode: explicitMun,
      barangayName: matched?.name || explicitBrgy,
    };
  }

  if (!rawFacility) {
    return { municipalityCode: '', barangayName: '' };
  }

  if (isOtherFacilityPlaceholder(rawFacility)) {
    return { municipalityCode: 'other', barangayName: '' };
  }

  const normalizedFacility = normalizeLocationText(rawFacility);
  const isBhs = isBarangayHealthFacilityName(rawFacility);
  const candidateCore = extractBarangayCandidate(rawFacility);
  const normalizedCandidate = normalizeLocationText(candidateCore);

  // Detect any municipality mentioned directly in the facility string.
  // Special case: "Sugbongcogon" is both a municipality and a Tagoloan barangay.
  let municipalityInFacility = matchMunicipalityCodeInText(rawFacility);
  if (
    municipalityInFacility === '104323000' &&
    isBhs &&
    normalizedCandidate === 'sugbongcogon'
  ) {
    municipalityInFacility = '';
  }

  // If the facility is municipality-level (e.g. "Sugbongcogon Rural Health Unit",
  // "Tagoloan Health Center") rather than a Barangay Health Station and its core name
  // directly matches a MisOr municipality, resolve to that municipality with no barangay.
  if (municipalityInFacility && municipalityInFacility !== 'other' && !isBhs && normalizedCandidate) {
    const munEntry = MUNICIPALITY_ALIASES.find((m) => m.code === municipalityInFacility);
    if (munEntry?.aliases.includes(normalizedCandidate)) {
      return { municipalityCode: municipalityInFacility, barangayName: '' };
    }
  }

  // Collect all candidate (municipalityCode, barangayName) matches from known barangays.
  const exactMatches: Array<{ municipalityCode: string; barangayName: string }> = [];
  const partialMatches: Array<{ municipalityCode: string; barangayName: string }> = [];

  for (const [munCode, list] of Object.entries(EXTENDED_FALLBACK_BARANGAYS)) {
    for (const item of list) {
      const normalizedItem = normalizeLocationText(item.name);
      if (!normalizedItem) continue;

      if (normalizedCandidate && normalizedItem === normalizedCandidate) {
        exactMatches.push({ municipalityCode: munCode, barangayName: item.name });
        continue;
      }

      // Check if candidate includes municipality prefix/suffix, e.g. "Jasaan Poblacion" or "Poblacion Jasaan"
      if (normalizedCandidate && municipalityInFacility === munCode) {
        const munEntry = MUNICIPALITY_ALIASES.find((m) => m.code === munCode);
        const strippedMun = (munEntry?.aliases || []).reduce((acc, alias) => {
          return acc.replace(new RegExp(`(?:^|\\s)${escapeRegExp(alias)}(?:$|\\s)`, 'gi'), ' ').trim();
        }, normalizedCandidate);
        if (strippedMun && strippedMun === normalizedItem) {
          exactMatches.push({ municipalityCode: munCode, barangayName: item.name });
          continue;
        }
      }

      // Fallback word-boundary match inside the facility text (skip short/ambiguous if facility is purely an RHU)
      if (isBhs) {
        const pattern = new RegExp(`(?:^|\\s|-)${escapeRegExp(normalizedItem)}(?:$|\\s|-)`, 'i');
        if (pattern.test(normalizedFacility)) {
          partialMatches.push({ municipalityCode: munCode, barangayName: item.name });
        }
      }
    }
  }

  const matches = exactMatches.length > 0 ? exactMatches : partialMatches;

  if (matches.length === 1) {
    return matches[0];
  }

  if (matches.length > 1) {
    // 1. Disambiguate using a municipality mentioned in the facility string itself
    if (municipalityInFacility) {
      const byFacilityMun = matches.find((m) => m.municipalityCode === municipalityInFacility);
      if (byFacilityMun) return byFacilityMun;
    }

    // 2. Disambiguate using contextual hints (e.g. intake.bite_place, patient.address)
    for (const hint of options.hintTexts || []) {
      const hintMun = matchMunicipalityCodeInText(hint);
      if (hintMun && hintMun !== 'other') {
        const byHint = matches.find((m) => m.municipalityCode === hintMun);
        if (byHint) return byHint;
      }
    }

    // Still ambiguous across multiple MisOr municipalities; avoid guessing the wrong one.
    return { municipalityCode: '', barangayName: '' };
  }

  // No known barangay matched: check if the facility directly names a MisOr municipality
  // (e.g., "Tagoloan Rural Health Unit", "Jasaan Health Center").
  if (municipalityInFacility && municipalityInFacility !== 'other') {
    return { municipalityCode: municipalityInFacility, barangayName: '' };
  }

  // If it looks like a BHS for a MisOr municipality whose barangays aren't in the static
  // fallback map (e.g. Alubijid, Medina, Manticao), check if a hint text mentions both the
  // municipality and the barangay name.
  if (isBhs && normalizedCandidate) {
    for (const hint of options.hintTexts || []) {
      const hintMun = matchMunicipalityCodeInText(hint);
      if (hintMun && hintMun !== 'other') {
        const normalizedHint = normalizeLocationText(hint || '');
        const pattern = new RegExp(`(?:^|\\s|-)${escapeRegExp(normalizedCandidate)}(?:$|\\s|-)`, 'i');
        if (pattern.test(normalizedHint)) {
          return { municipalityCode: hintMun, barangayName: candidateCore };
        }
      }
    }
  }

  // Non-empty custom facility outside the known MisOr barangay/municipality lists
  return { municipalityCode: 'other', barangayName: '' };
}
