export interface ProphylaxisOrders {
  tetanus_category?: string;
  tetanus_vaccine: string;
  tetanus_passive: string;
  rig: string;
  tetanus_history: string;
  tetanus_last_dose: string;
  rig_weight_kg: string;
  rig_dose_iu?: string;
  rig_indication: string;
  notes: string;
}

export const EMPTY_PROPHYLAXIS_ORDERS: ProphylaxisOrders = {
  tetanus_category: '', tetanus_vaccine: '', tetanus_passive: '', rig: '', tetanus_history: '',
  tetanus_last_dose: '', rig_weight_kg: '', rig_dose_iu: '', rig_indication: '', notes: '',
};

export function getTetanusCategoryFromOrders(orders?: Partial<ProphylaxisOrders> | null): string {
  if (!orders) return '';
  if (orders.tetanus_category !== undefined && orders.tetanus_category !== null && orders.tetanus_category !== '') {
    return orders.tetanus_category;
  }
  const hasAts = Boolean(orders.tetanus_passive && orders.tetanus_passive !== 'none');
  const hasTt = Boolean(orders.tetanus_vaccine && orders.tetanus_vaccine !== 'none');
  const isAtsNone = orders.tetanus_passive === 'none';
  const isTtNone = orders.tetanus_vaccine === 'none';

  if (hasAts && hasTt) return 'ats_tt';
  if (isAtsNone && isTtNone) return 'not_indicated';
  if (hasAts || (isTtNone && orders.tetanus_passive !== undefined && !isAtsNone)) return 'ats';
  if (hasTt || (isAtsNone && orders.tetanus_vaccine !== undefined && !isTtNone)) return 'tt';

  return '';
}

export function normalizeProphylaxisOrders(value?: Partial<ProphylaxisOrders> | null): ProphylaxisOrders {
  const normalized = Object.fromEntries(Object.keys(EMPTY_PROPHYLAXIS_ORDERS).map(key =>
    [key, String(value?.[key as keyof ProphylaxisOrders] ?? '')])) as unknown as ProphylaxisOrders;
  if (!normalized.tetanus_category) {
    normalized.tetanus_category = getTetanusCategoryFromOrders(value);
  }
  return normalized;
}

export const PROPHYLAXIS_GROUPS = ['tetanus_passive', 'tetanus_vaccine', 'rig'] as const;
export type ProphylaxisGroup = typeof PROPHYLAXIS_GROUPS[number];

export const PROPHYLAXIS_LABELS: Record<ProphylaxisGroup, string> = {
  tetanus_passive: 'Anti-Tetanus Serum (ATS)',
  tetanus_vaccine: 'Tetanus vaccine (TT)',
  rig: 'Rabies immunoglobulin (RIG)',
};

export const PROPHYLAXIS_PRODUCTS: Record<ProphylaxisGroup, string[]> = {
  tetanus_vaccine: ['TT'], tetanus_passive: ['ATS'], rig: ['ERIG'],
};

export interface ProphylaxisStockBatch {
  inventory_id: number;
  vaccine_type: string;
  batch_number: string;
  expiration_date: string;
  current_quantity: number;
}

export type ProphylaxisStock = Record<string, ProphylaxisStockBatch[]>;

export interface ProphylaxisPresetSpec {
  vial_volume_ml: number | null;
  iu_per_ml: number | null;
}

export interface ProphylaxisStockResponse {
  stock: ProphylaxisStock;
  tetanus_brands?: string[];
  ats_brands?: string[];
  rig_brands?: string[];
  preset_specs?: Record<string, ProphylaxisPresetSpec>;
}

export function isProphylaxisInventoryName(name: string): boolean {
  return /(?:^|[^a-z])(?:TT|Td|Tdap|DTaP|ATS|ERIG|HRIG|RIG)(?:$|[^a-z])|tetan|toxoid|tetav|tetax|anti[- ]?tetanus|serum|equine rabies|rabies immunoglobulin|immune globulin/i.test(name);
}

export interface ProphylaxisAdministration {
  medication: string;
  status?: 'administered' | 'not_administered';
  not_administered_reason?: string;
  date: string;
  inventory_id: string;
  inventory_units_used: string;
  route: string;
  injection_site: string;
  dosage_ml: string;
  dose_iu: string;
}
