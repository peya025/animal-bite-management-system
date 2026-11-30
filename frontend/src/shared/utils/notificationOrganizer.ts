import type { NotificationRecord } from '../components/NotificationButton';

export type NotificationPriority = 'critical' | 'action_needed' | 'info';
export type NotificationTimeBucket = 'today' | 'yesterday' | 'earlier';

export interface OrganizedNotification extends NotificationRecord {
  priority: NotificationPriority;
  timeBucket: NotificationTimeBucket;
  groupedCount: number;
}

export interface PriorityMeta {
  label: string;
  accentColor: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
}

export const PRIORITY_META: Record<NotificationPriority, PriorityMeta> = {
  critical: {
    label: 'Critical',
    accentColor: '#dc2626',
    badgeBg: '#fef2f2',
    badgeText: '#b91c1c',
    badgeBorder: '#fecaca',
  },
  action_needed: {
    label: 'Action Needed',
    accentColor: '#d97706',
    badgeBg: '#fffbeb',
    badgeText: '#b45309',
    badgeBorder: '#fde68a',
  },
  info: {
    label: 'Info',
    accentColor: '#10b981',
    badgeBg: '#ecfdf5',
    badgeText: '#047857',
    badgeBorder: '#a7f3d0',
  },
};

export const TIME_BUCKET_LABELS: Record<NotificationTimeBucket, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  earlier: 'Earlier',
};

const CRITICAL_TYPES = new Set([
  'rig_pending',
  'animal_risk',
  'high_risk_area',
  'vaccination_overdue',
  'overdue_vaccination',
  'out_of_stock',
  'stock_expired',
  'vial_shortfall_7d',
]);

const ACTION_NEEDED_TYPES = new Set([
  'queue_event',
  'queue_registered',
  'queue_called',
  'followup_due_today',
  'low_stock',
  'near_expiry',
  'open_vial_expiring',
  'online_intake_pending',
  'reassessment_requested',
]);

export function resolveNotificationPriority(n: NotificationRecord): NotificationPriority {
  if (n.priority === 'critical' || n.priority === 'action_needed' || n.priority === 'info') {
    return n.priority;
  }

  const type = (n.type || '').toLowerCase();
  const category = (n.category || '').toLowerCase();

  if (CRITICAL_TYPES.has(type) || ['clinical_safety', 'overdue', 'high_risk'].includes(category)) {
    return 'critical';
  }
  if (ACTION_NEEDED_TYPES.has(type) || ['queue', 'expiry', 'followup'].includes(category)) {
    return 'action_needed';
  }
  return 'info';
}

export function resolveTimeBucket(createdAt: string | null | undefined, now: Date = new Date()): NotificationTimeBucket {
  if (!createdAt) return 'earlier';
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) return 'earlier';

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const ts = parsed.getTime();

  if (ts >= startOfToday) return 'today';
  if (ts >= startOfYesterday) return 'yesterday';
  return 'earlier';
}

function buildDedupeKey(n: NotificationRecord): string {
  const type = (n.type || n.category || 'general').toLowerCase();
  const data = n.data || {};

  // Collapse repeated alerts targeting the same entity/product/patient
  if (type === 'low_stock' || type === 'out_of_stock' || type === 'near_expiry' || type === 'stock_expired') {
    const target = data.inventory_id || data.batch_number || data.vaccine_type || n.title;
    return `${type}:${String(target).toLowerCase()}`;
  }
  if (type === 'queue_event' || type === 'queue_registered' || type === 'queue_called') {
    const target = data.queue_id || `${data.patient_id || ''}:${data.queue_date || ''}`;
    if (target) return `${type}:${target}`;
  }
  if (type === 'rig_pending' || type === 'vaccination_overdue' || type === 'overdue_vaccination') {
    const target = data.patient_id || data.bite_id || n.title;
    return `${type}:${String(target).toLowerCase()}`;
  }

  return `id:${n.id}`;
}

export function deduplicateNotifications(list: NotificationRecord[]): OrganizedNotification[] {
  const sorted = [...list].sort((a, b) => {
    const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
    const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
    if (timeB !== timeA) return timeB - timeA;
    return (b.id || 0) - (a.id || 0);
  });

  const map = new Map<string, OrganizedNotification>();
  const now = new Date();

  for (const item of sorted) {
    const key = buildDedupeKey(item);
    const existing = map.get(key);
    if (existing) {
      existing.groupedCount += 1;
      if (item.is_unread) {
        existing.is_unread = true;
      }
      continue;
    }

    map.set(key, {
      ...item,
      priority: resolveNotificationPriority(item),
      timeBucket: resolveTimeBucket(item.created_at, now),
      groupedCount: 1,
    });
  }

  return Array.from(map.values());
}

export interface OrganizedNotificationResult {
  pinnedCritical: OrganizedNotification[];
  buckets: Record<NotificationTimeBucket, OrganizedNotification[]>;
}

export function organizeNotifications(
  list: NotificationRecord[],
  options?: { pinCritical?: boolean }
): OrganizedNotificationResult {
  const pinCritical = options?.pinCritical ?? true;
  const deduped = deduplicateNotifications(list);

  const pinnedCritical: OrganizedNotification[] = [];
  const buckets: Record<NotificationTimeBucket, OrganizedNotification[]> = {
    today: [],
    yesterday: [],
    earlier: [],
  };

  for (const item of deduped) {
    if (pinCritical && item.priority === 'critical' && (item.is_unread || item.is_active)) {
      pinnedCritical.push(item);
    } else {
      buckets[item.timeBucket].push(item);
    }
  }

  return { pinnedCritical, buckets };
}
