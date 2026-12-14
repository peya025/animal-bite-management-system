export interface ParsedVaccineBarcode {
  /** Normalized raw scanned/typed value */
  raw: string;
  /** True when the input was parsed as a GS1 DataMatrix / GS1-128 string */
  isGs1: boolean;
  /** Product barcode / GTIN (14-digit GTIN from GS1 (01), or raw 1D barcode) */
  productCode: string;
  /** Parsed batch/lot number from GS1 (10) if present */
  batchNumber?: string;
  /** Parsed expiration date in YYYY-MM-DD format from GS1 (17) if present */
  expirationDate?: string;
  /** Parsed serial number from GS1 (21) if present */
  serialNumber?: string;
}

const GS_CHAR = '\u001D';

/**
 * Convert GS1 YYMMDD date into ISO YYYY-MM-DD.
 * Per GS1 spec, day "00" means the last day of the given month.
 */
function parseGs1Date(yymmdd: string): string | undefined {
  if (!/^\d{6}$/.test(yymmdd)) return undefined;
  const yy = Number(yymmdd.slice(0, 2));
  const mm = Number(yymmdd.slice(2, 4));
  const dd = Number(yymmdd.slice(4, 6));

  if (mm < 1 || mm > 12) return undefined;
  const year = 2000 + yy;
  const lastDayOfMonth = new Date(year, mm, 0).getDate();
  const day = dd === 0 ? lastDayOfMonth : dd;
  if (day < 1 || day > lastDayOfMonth) return undefined;

  return `${year}-${String(mm).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Parse human-readable GS1 strings such as "(01)03582910075219(17)271231(10)U1A23"
 */
function parseParenthesizedGs1(cleaned: string): ParsedVaccineBarcode | null {
  const tokenRegex = /\((\d{2,4})\)([^()]+)/g;
  const found: Record<string, string> = {};
  let match: RegExpExecArray | null = tokenRegex.exec(cleaned);
  while (match) {
    found[match[1]] = match[2].trim();
    match = tokenRegex.exec(cleaned);
  }

  if (!found['01'] && !found['10'] && !found['17']) {
    return null;
  }

  const gtin = found['01']?.replace(/\D/g, '') ?? '';
  return {
    raw: cleaned,
    isGs1: true,
    productCode: gtin || cleaned,
    batchNumber: found['10'] || undefined,
    expirationDate: found['17'] ? parseGs1Date(found['17']) : undefined,
    serialNumber: found['21'] || undefined,
  };
}

/**
 * Parse raw FNC1 / GS1-128 / GS1 DataMatrix strings emitted by scanners:
 * e.g. "]d201035829100752191727123110U1A23\x1d21ABC123"
 */
function parseRawGs1(rawInput: string): ParsedVaccineBarcode | null {
  // Strip optional AIM symbology identifier prefixes (]d2, ]C1, ]e0, ]Q3)
  const stripped = rawInput.replace(/^\](?:d2|C1|e0|Q3)/i, '');
  if (!stripped.startsWith('01') || stripped.length < 18) {
    return null;
  }

  const gtin = stripped.slice(2, 16);
  if (!/^\d{14}$/.test(gtin)) {
    return null;
  }

  let cursor = 16;
  let expirationDate: string | undefined;
  let batchNumber: string | undefined;
  let serialNumber: string | undefined;

  while (cursor < stripped.length) {
    // Skip any group separator characters
    while (cursor < stripped.length && stripped[cursor] === GS_CHAR) {
      cursor += 1;
    }
    if (cursor >= stripped.length) break;

    const ai = stripped.slice(cursor, cursor + 2);
    if (ai === '17' && cursor + 8 <= stripped.length) {
      expirationDate = parseGs1Date(stripped.slice(cursor + 2, cursor + 8));
      cursor += 8;
    } else if (ai === '11' && cursor + 8 <= stripped.length) {
      // Production date (skip 6 digits)
      cursor += 8;
    } else if (ai === '10') {
      const nextGs = stripped.indexOf(GS_CHAR, cursor + 2);
      const end = nextGs === -1 ? stripped.length : nextGs;
      batchNumber = stripped.slice(cursor + 2, end).trim() || undefined;
      cursor = end + 1;
    } else if (ai === '21') {
      const nextGs = stripped.indexOf(GS_CHAR, cursor + 2);
      const end = nextGs === -1 ? stripped.length : nextGs;
      serialNumber = stripped.slice(cursor + 2, end).trim() || undefined;
      cursor = end + 1;
    } else {
      // Unrecognized AI — stop cleanly instead of misparsing
      break;
    }
  }

  return {
    raw: rawInput.trim(),
    isGs1: true,
    productCode: gtin,
    batchNumber,
    expirationDate,
    serialNumber,
  };
}

/**
 * Parse a scanned or typed vaccine barcode string.
 * Supports 1D product barcodes (EAN-13, UPC-A, Code 128) and 2D GS1 DataMatrix/GS1-128.
 */
export function parseVaccineBarcode(input: string): ParsedVaccineBarcode {
  const trimmed = input.trim();
  if (!trimmed) {
    return { raw: '', isGs1: false, productCode: '' };
  }

  if (trimmed.includes('(') && trimmed.includes(')')) {
    const parenParsed = parseParenthesizedGs1(trimmed);
    if (parenParsed) return parenParsed;
  }

  const rawGs1 = parseRawGs1(trimmed);
  if (rawGs1) return rawGs1;

  // Plain 1D barcode / batch code / vial code
  const cleaned = trimmed.replace(/^\](?:d2|C1|e0|Q3)/i, '').trim();
  return {
    raw: cleaned,
    isGs1: false,
    productCode: cleaned,
  };
}

/**
 * Compare two product codes, accounting for EAN-13 <-> zero-padded GTIN-14 equivalence.
 */
export function productCodesMatch(a?: string | null, b?: string | null): boolean {
  const left = (a ?? '').trim();
  const right = (b ?? '').trim();
  if (!left || !right) return false;
  if (left.toLowerCase() === right.toLowerCase()) return true;

  const normalizeGtin = (val: string) => (/^\d{13}$/.test(val) ? `0${val}` : val);
  return normalizeGtin(left) === normalizeGtin(right);
}
