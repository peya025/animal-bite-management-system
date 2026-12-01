import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import VaccinesOutlinedIcon from '@mui/icons-material/VaccinesOutlined';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import api from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationContext';
import { ROUTES } from '../config/routes';
import './ClinicalAlertHeaderPill.css';

interface HeaderClinicalAlertSummary {
  rig_pending_total: number;
  rig_pending_urgent_48h: number;
  animal_died: number;
  animal_sick: number;
  overdue_episodes: number;
  overdue_critical_3d_plus: number;
  unassessed_over_48h: number;
  day14_observation_due: number;
  vial_readiness_status: 'shortfall' | 'tight' | 'expiring' | 'ok';
  vial_readiness_headline: string;
  usable_arv_vials: number;
  projected_stockout_date: string | null;
  out_of_stock_count?: number;
  out_of_stock_vaccines?: string[];
  barangay_clusters_count: number;
  barangay_clusters: string[];
  updated_at: string;
}

interface PillAlertItem {
  key: string;
  severity: 'critical' | 'warning';
  title: string;
  detail: string;
  badge: string;
  route: string;
}

const SNOOZE_KEY = 'abtc_clinical_alert_pill_snooze_v1';
const SNOOZE_DURATION_MS = 60 * 60 * 1000; // 1 hour

interface SnoozeState {
  until: number;
  criticalCountAtSnooze: number;
  totalCountAtSnooze: number;
}

function readSnoozeState(): SnoozeState | null {
  try {
    const raw = localStorage.getItem(SNOOZE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SnoozeState;
    if (typeof parsed.until === 'number' && parsed.until > Date.now()) {
      return parsed;
    }
    localStorage.removeItem(SNOOZE_KEY);
    return null;
  } catch {
    return null;
  }
}

export default function ClinicalAlertHeaderPill() {
  const { user } = useAuth();
  const { notifications } = useNotifications();
  const navigate = useNavigate();
  const location = useLocation();

  const role: string = user?.role ?? '';
  const isAllowedRole = ['admin', 'developer', 'registration', 'triage', 'doctor', 'treatment', 'nurse'].includes(role);
  const isDoctor = role === 'triage' || role === 'doctor';
  const isNurse = role === 'treatment' || role === 'nurse';
  const isAdmin = role === 'admin' || role === 'developer';
  const isRegistration = role === 'registration';
  const canOpenInventory = isAdmin || isNurse;
  const isOnBiteCasesPage = location.pathname.startsWith(ROUTES.BITE_CASES.LIST);

  const [summary, setSummary] = useState<HeaderClinicalAlertSummary | null>(null);
  const [snooze, setSnooze] = useState<SnoozeState | null>(() => readSnoozeState());

  // Separate hover / pinned state for the two compact header icons
  const [stockHoverOpen, setStockHoverOpen] = useState(false);
  const [clinicalHoverOpen, setClinicalHoverOpen] = useState(false);
  const [clinicalPinned, setClinicalPinned] = useState(false);

  const stockWrapRef = useRef<HTMLDivElement>(null);
  const clinicalWrapRef = useRef<HTMLDivElement>(null);
  const stockTimerRef = useRef<number | null>(null);
  const clinicalTimerRef = useRef<number | null>(null);

  const fetchSummary = useCallback(async () => {
    if (!isAllowedRole || !user) return;
    try {
      const res = await api.get<HeaderClinicalAlertSummary>('/cases/clinical-alerts/summary');
      if (res.data) {
        setSummary(res.data);
      }
    } catch {
      // Silent failure — never disrupt active clinical work
    }
  }, [isAllowedRole, user]);

  useEffect(() => {
    if (!isAllowedRole) return;
    const initial = window.setTimeout(() => {
      void fetchSummary();
    }, 0);
    const interval = window.setInterval(() => {
      if (!document.hidden) void fetchSummary();
    }, 60_000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, [isAllowedRole, fetchSummary]);

  // Refresh immediately when a live clinical safety or inventory notification arrives over Echo/Reverb
  const latestSafetyNotifId = useMemo(() => {
    const match = notifications.find((n) =>
      ['rig_pending', 'animal_risk', 'vial_shortfall_7d', 'high_risk_area', 'inventory_out_of_stock', 'inventory_low_stock'].includes(n.type)
    );
    return match?.id ?? 0;
  }, [notifications]);

  useEffect(() => {
    if (latestSafetyNotifId > 0 && isAllowedRole) {
      const timer = window.setTimeout(() => {
        void fetchSummary();
      }, 150);
      return () => window.clearTimeout(timer);
    }
  }, [latestSafetyNotifId, isAllowedRole, fetchSummary]);

  // Close pinned clinical popover on outside click or Escape
  useEffect(() => {
    if (!clinicalPinned) return;
    const handleOutside = (e: MouseEvent) => {
      if (clinicalWrapRef.current && !clinicalWrapRef.current.contains(e.target as Node)) {
        setClinicalPinned(false);
        setClinicalHoverOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setClinicalPinned(false);
        setClinicalHoverOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [clinicalPinned]);

  useEffect(() => {
    return () => {
      if (stockTimerRef.current) window.clearTimeout(stockTimerRef.current);
      if (clinicalTimerRef.current) window.clearTimeout(clinicalTimerRef.current);
    };
  }, []);

  // Dedicated Vaccine & Stock alert items (injection icon beside Clinical Alerts)
  const stockItems = useMemo<PillAlertItem[]>(() => {
    if (!summary || !isAllowedRole) return [];
    const list: PillAlertItem[] = [];
    const outOfStockVaccines = summary.out_of_stock_vaccines ?? [];

    if ((isAdmin || isNurse || isDoctor) && outOfStockVaccines.length > 0) {
      outOfStockVaccines.forEach((vaccine) => {
        list.push({
          key: `oos-${vaccine}`,
          severity: 'critical',
          title: `${vaccine} — Out of Stock`,
          detail: '0 usable vials available in clinic inventory',
          badge: '0 vials',
          route: canOpenInventory ? ROUTES.INVENTORY.LIST : '',
        });
      });
    }

    if (summary.vial_readiness_status === 'shortfall' && (isNurse || isAdmin || isRegistration)) {
      list.push({
        key: 'vial_shortfall',
        severity: 'critical',
        title: '7-Day Follow-Up Vial Shortfall',
        detail: summary.vial_readiness_headline || `${summary.usable_arv_vials} usable ARV vials`,
        badge: summary.projected_stockout_date ? summary.projected_stockout_date.slice(5) : `${summary.usable_arv_vials}v`,
        route: canOpenInventory ? `${ROUTES.INVENTORY.LIST}?tab=forecast` : '',
      });
    }

    return list;
  }, [summary, isAllowedRole, isAdmin, isNurse, isDoctor, isRegistration, canOpenInventory]);

  const showStockIcon = stockItems.length > 0;

  // Clinical safety alert items (patient / case alerts only — vaccine & stock alerts live in the injection icon)
  const clinicalItems = useMemo<PillAlertItem[]>(() => {
    if (!summary || !isAllowedRole) return [];
    const list: PillAlertItem[] = [];

    if (summary.rig_pending_total > 0 && (isDoctor || isNurse || isAdmin || isRegistration)) {
      list.push({
        key: 'rig_pending',
        severity: 'critical',
        title: 'RIG Pending (Category III)',
        detail:
          summary.rig_pending_urgent_48h > 0
            ? `${summary.rig_pending_urgent_48h} within 48h window · no verified RIG recorded`
            : 'Category III / indicated episodes awaiting RIG administration',
        badge: `${summary.rig_pending_total}`,
        route: `${ROUTES.BITE_CASES.LIST}?tab=cases&status=rig_pending`,
      });
    }

    if ((summary.animal_died > 0 || summary.animal_sick > 0) && (isDoctor || isNurse || isAdmin || isRegistration)) {
      const total = summary.animal_died + summary.animal_sick;
      list.push({
        key: 'animal_risk',
        severity: summary.animal_died > 0 ? 'critical' : 'warning',
        title: summary.animal_died > 0 ? 'Biting Animal Died / Sick' : 'Biting Animal Reported Sick',
        detail:
          summary.animal_died > 0
            ? `${summary.animal_died} died${summary.animal_sick > 0 ? ` · ${summary.animal_sick} sick` : ''} — verify full PEP & RIG`
            : `${summary.animal_sick} sick — verify PEP adherence`,
        badge: `${total}`,
        route: `${ROUTES.BITE_CASES.LIST}?tab=cases&animal_condition=${summary.animal_died > 0 ? 'died' : 'sick'}`,
      });
    }

    if (summary.overdue_critical_3d_plus > 0 && (isNurse || isAdmin || isRegistration)) {
      list.push({
        key: 'overdue_pep',
        severity: 'critical',
        title: 'Severely Overdue PEP (≥ 3 Days)',
        detail: `${summary.overdue_critical_3d_plus} episode(s) ≥3d past scheduled follow-up dose`,
        badge: `${summary.overdue_critical_3d_plus}`,
        route: `${ROUTES.BITE_CASES.LIST}?tab=treatment`,
      });
    }

    if (summary.barangay_clusters_count > 0 && (isAdmin || isRegistration)) {
      list.push({
        key: 'barangay_cluster',
        severity: 'critical',
        title: '7-Day Barangay Bite Cluster',
        detail: summary.barangay_clusters.slice(0, 2).join(', '),
        badge: `${summary.barangay_clusters_count}`,
        route: `${ROUTES.BITE_CASES.LIST}?range=week`,
      });
    }

    if (summary.unassessed_over_48h > 0 && (isDoctor || isAdmin || isRegistration)) {
      list.push({
        key: 'unassessed_48h',
        severity: 'warning',
        title: 'Unassessed > 48 Hours (Form 1)',
        detail: `${summary.unassessed_over_48h} patient(s) awaiting doctor assessment >48h`,
        badge: `${summary.unassessed_over_48h}`,
        route: `${ROUTES.BITE_CASES.LIST}?tab=cases&status=unassessed_over_48h`,
      });
    }

    if (summary.day14_observation_due > 0 && (isDoctor || isNurse)) {
      list.push({
        key: 'day14_due',
        severity: 'warning',
        title: 'Day-14 Animal Observation Due',
        detail: `${summary.day14_observation_due} owned pet(s) at Days 14–21 need status check`,
        badge: `${summary.day14_observation_due}`,
        route: `${ROUTES.BITE_CASES.LIST}?tab=cases&animal_status=owned&animal_condition=unknown`,
      });
    }

    return list;
  }, [summary, isAllowedRole, isDoctor, isNurse, isAdmin, isRegistration]);

  const criticalCount = useMemo(
    () => clinicalItems.filter((i) => i.severity === 'critical').length,
    [clinicalItems],
  );

  // Auto-wake if a new critical alert arrives or alert count increases while snoozed
  const isSnoozed = useMemo(() => {
    if (!snooze || snooze.until <= Date.now()) return false;
    if (criticalCount > snooze.criticalCountAtSnooze || clinicalItems.length > snooze.totalCountAtSnooze) {
      return false;
    }
    return true;
  }, [snooze, criticalCount, clinicalItems.length]);

  useEffect(() => {
    if (snooze && !isSnoozed) {
      try {
        localStorage.removeItem(SNOOZE_KEY);
      } catch {
        // Ignore storage errors
      }
      setSnooze(null);
    }
  }, [snooze, isSnoozed]);

  const showClinicalIcon = isAllowedRole && !isOnBiteCasesPage && clinicalItems.length > 0;

  if (!showStockIcon && !showClinicalIcon) {
    return null;
  }

  const hasCriticalClinical = criticalCount > 0;
  const isClinicalOpen = clinicalPinned || clinicalHoverOpen;

  const openStockHover = () => {
    if (stockTimerRef.current) window.clearTimeout(stockTimerRef.current);
    setStockHoverOpen(true);
  };

  const closeStockHoverDelayed = () => {
    if (stockTimerRef.current) window.clearTimeout(stockTimerRef.current);
    stockTimerRef.current = window.setTimeout(() => setStockHoverOpen(false), 140);
  };

  const openClinicalHover = () => {
    if (clinicalTimerRef.current) window.clearTimeout(clinicalTimerRef.current);
    setClinicalHoverOpen(true);
  };

  const closeClinicalHoverDelayed = () => {
    if (clinicalTimerRef.current) window.clearTimeout(clinicalTimerRef.current);
    clinicalTimerRef.current = window.setTimeout(() => setClinicalHoverOpen(false), 140);
  };

  const handleNavigate = (route: string) => {
    setStockHoverOpen(false);
    setClinicalHoverOpen(false);
    setClinicalPinned(false);
    navigate(route);
  };

  const handleSnooze = () => {
    const next: SnoozeState = {
      until: Date.now() + SNOOZE_DURATION_MS,
      criticalCountAtSnooze: criticalCount,
      totalCountAtSnooze: clinicalItems.length,
    };
    try {
      localStorage.setItem(SNOOZE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
    setSnooze(next);
    setClinicalPinned(false);
    setClinicalHoverOpen(false);
  };

  const handleWake = () => {
    try {
      localStorage.removeItem(SNOOZE_KEY);
    } catch {
      // Ignore storage errors
    }
    setSnooze(null);
  };

  return (
    <div className="header-alerts-cluster">
      {/* 1. Vaccine & Stock Alerts Compact Icon + Hover Preview (Click → Inventory) */}
      {showStockIcon && (
        <div
          ref={stockWrapRef}
          className="header-alert-icon-wrap"
          onMouseEnter={openStockHover}
          onMouseLeave={closeStockHoverDelayed}
        >
          <button
            type="button"
            className="header-alert-icon-btn"
            aria-label={`Vaccine and stock alerts (${stockItems.length})`}
            aria-expanded={stockHoverOpen}
            onFocus={openStockHover}
            onBlur={closeStockHoverDelayed}
            onClick={() => {
              if (canOpenInventory) {
                handleNavigate(ROUTES.INVENTORY.LIST);
              } else {
                setStockHoverOpen((v) => !v);
              }
            }}
          >
            <VaccinesOutlinedIcon sx={{ fontSize: 19 }} />
            <span className="header-alert-count-badge" aria-hidden="true">
              {stockItems.length > 99 ? '99+' : stockItems.length}
            </span>
          </button>

          {stockHoverOpen && (
            <div className="header-alert-preview" role="region" aria-label="Vaccine and stock alerts">
              <div className="clinical-alert-popover-header">
                <span className="clinical-alert-popover-title">
                  Vaccine &amp; Stock Alerts ({stockItems.length})
                </span>
              </div>

              <div className="clinical-alert-popover-list">
                {stockItems.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={`clinical-alert-item-btn ${!item.route ? 'clinical-alert-item-btn--static' : ''}`}
                    onClick={() => {
                      if (item.route) handleNavigate(item.route);
                    }}
                  >
                    <div>
                      <div className="clinical-alert-item-title">{item.title}</div>
                      <div className="clinical-alert-item-detail">{item.detail}</div>
                    </div>
                    <span className="clinical-alert-item-badge clinical-alert-item-badge--critical">
                      {item.badge}
                    </span>
                  </button>
                ))}
              </div>

              <div className="clinical-alert-popover-footer">
                {canOpenInventory ? (
                  <button
                    type="button"
                    className="clinical-alert-footer-btn clinical-alert-footer-btn--primary"
                    style={{ marginLeft: 'auto' }}
                    onClick={() => handleNavigate(ROUTES.INVENTORY.LIST)}
                  >
                    Open Vaccine Inventory →
                  </button>
                ) : (
                  <span style={{ fontSize: 11.5, color: 'var(--text-secondary, #64748b)' }}>
                    Inform Admin / Nurse to restock
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. Clinical Safety Alerts Compact Icon + Hover Preview (Click → Pin / Navigate) */}
      {showClinicalIcon && (
        <div
          ref={clinicalWrapRef}
          className="header-alert-icon-wrap"
          onMouseEnter={openClinicalHover}
          onMouseLeave={closeClinicalHoverDelayed}
        >
          <button
            type="button"
            className={`header-alert-icon-btn ${
              !hasCriticalClinical ? 'header-alert-icon-btn--warning' : ''
            } ${isSnoozed ? 'header-alert-icon-btn--snoozed' : ''}`}
            aria-label={`${clinicalItems.length} clinical safety alerts`}
            aria-expanded={isClinicalOpen}
            onClick={() => setClinicalPinned((v) => !v)}
          >
            <WarningAmberRoundedIcon sx={{ fontSize: 20 }} />
            <span
              className={`header-alert-count-badge ${
                !hasCriticalClinical ? 'header-alert-count-badge--warning' : ''
              }`}
              aria-hidden="true"
            >
              {clinicalItems.length > 99 ? '99+' : clinicalItems.length}
            </span>
          </button>

          {isClinicalOpen && (
            <div className="header-alert-preview" role="region" aria-label="Clinical safety alerts">
              <div className="clinical-alert-popover-header">
                <span className="clinical-alert-popover-title">
                  Clinical Safety Alerts ({clinicalItems.length})
                </span>
                {isSnoozed && (
                  <button
                    type="button"
                    className="clinical-alert-footer-btn clinical-alert-footer-btn--primary"
                    onClick={handleWake}
                  >
                    Unmute
                  </button>
                )}
              </div>

              <div className="clinical-alert-popover-list">
                {clinicalItems.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className="clinical-alert-item-btn"
                    onClick={() => handleNavigate(item.route)}
                  >
                    <div>
                      <div className="clinical-alert-item-title">{item.title}</div>
                      <div className="clinical-alert-item-detail">{item.detail}</div>
                    </div>
                    <span
                      className={`clinical-alert-item-badge ${
                        item.severity === 'critical'
                          ? 'clinical-alert-item-badge--critical'
                          : 'clinical-alert-item-badge--warning'
                      }`}
                    >
                      {item.badge}
                    </span>
                  </button>
                ))}
              </div>

              <div className="clinical-alert-popover-footer">
                <button
                  type="button"
                  className="clinical-alert-footer-btn clinical-alert-footer-btn--muted"
                  onClick={handleSnooze}
                >
                  Mute 1h
                </button>
                <button
                  type="button"
                  className="clinical-alert-footer-btn clinical-alert-footer-btn--primary"
                  onClick={() => handleNavigate(ROUTES.BITE_CASES.LIST)}
                >
                  Open Bite Cases →
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
