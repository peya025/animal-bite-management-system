import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Button, Chip, Typography } from '@mui/material';
import {
  CheckCircleOutlined,
  ChevronRightOutlined,
  ErrorOutlineOutlined,
  EventBusyOutlined,
  HealthAndSafetyOutlined,
  LocationOffOutlined,
  PetsOutlined,
  ScheduleOutlined,
  VaccinesOutlined,
  WarningAmberOutlined,
} from '@mui/icons-material';
import { ROUTES } from '../../../shared/config/routes';
import type { ClinicalAlertsSummary } from '../types/biteCasesSummary.types';

interface ClinicalRiskAlertsStripProps {
  alerts?: ClinicalAlertsSummary;
  onDrillDownFilter: (next: {
    status?: string;
    severity?: string;
    animal_condition?: string;
    search?: string;
    range?: string;
  }) => void;
  onJumpToOverdue: () => void;
  onNotify: (msg: string) => void;
}

type TriageAlertItem = {
  key: string;
  severity: 'critical' | 'warning';
  icon: ReactNode;
  title: string;
  count: number;
  unit: string;
  detail: string;
  actionLabel: string;
  onClick: () => void;
};

export function ClinicalRiskAlertsStrip({
  alerts,
  onDrillDownFilter,
  onJumpToOverdue,
}: ClinicalRiskAlertsStripProps) {
  const navigate = useNavigate();
  if (!alerts) return null;

  const rigTotal = alerts.rig_pending.total;
  const rigUrgent = alerts.rig_pending.urgent_within_48h;
  const overdueTotal = alerts.overdue_pep.overdue_episodes;
  const overdueCritical = alerts.overdue_pep.critical_3d_plus;
  const animalDied = alerts.high_risk_animals.died;
  const animalSick = alerts.high_risk_animals.sick;
  const animalTotal = alerts.high_risk_animals.total;
  const unassessedOver48h = alerts.workflow_pending.unassessed_over_48h;
  const catMissing = alerts.workflow_pending.assessed_category_missing;
  const unknownLocWarn = alerts.data_completeness.unknown_location_warning;
  const unknownLocCount = alerts.data_completeness.unknown_location_count;
  const unknownLocPct = alerts.data_completeness.unknown_location_pct;
  const vialReadiness = alerts.vial_readiness;

  const triageCards: TriageAlertItem[] = [];

  if (rigTotal > 0) {
    triageCards.push({
      key: 'rig_pending',
      severity: 'critical',
      icon: <HealthAndSafetyOutlined aria-hidden="true" sx={{ fontSize: 17 }} />,
      title: 'RIG Pending (Category III)',
      count: rigTotal,
      unit: rigTotal === 1 ? 'case' : 'cases',
      detail:
        rigUrgent > 0
          ? `${rigUrgent} within critical 48h window · no verified RIG recorded`
          : 'No verified ERIG/HRIG administration recorded yet',
      actionLabel: 'Review RIG cases',
      onClick: () => onDrillDownFilter({ status: 'rig_pending' }),
    });
  }

  if (overdueTotal > 0) {
    triageCards.push({
      key: 'overdue_pep',
      severity: overdueCritical > 0 ? 'critical' : 'warning',
      icon: <EventBusyOutlined aria-hidden="true" sx={{ fontSize: 17 }} />,
      title: 'Overdue PEP Follow-Ups',
      count: overdueTotal,
      unit: overdueTotal === 1 ? 'episode' : 'episodes',
      detail:
        overdueCritical > 0
          ? `${overdueCritical} overdue ≥ 3 days · ${alerts.overdue_pep.outstanding_dose_slots} missed dose slot(s)`
          : `${alerts.overdue_pep.overdue_patients} patient(s) 1–2 days past scheduled dose`,
      actionLabel: 'Open recall list',
      onClick: onJumpToOverdue,
    });
  }

  if (animalTotal > 0) {
    triageCards.push({
      key: 'high_risk_animals',
      severity: animalDied > 0 ? 'critical' : 'warning',
      icon: <PetsOutlined aria-hidden="true" sx={{ fontSize: 17 }} />,
      title: animalDied > 0 ? 'Biting Animal Died / Sick' : 'Biting Animal Reported Sick',
      count: animalTotal,
      unit: animalTotal === 1 ? 'episode' : 'episodes',
      detail:
        animalDied > 0 && animalSick > 0
          ? `${animalDied} dead · ${animalSick} sick — verify full PEP & RIG`
          : animalDied > 0
            ? `${animalDied} dead/died — verify mandatory full PEP & RIG`
            : `${animalSick} sick — monitor and verify PEP adherence`,
      actionLabel: 'Inspect episodes',
      onClick: () => onDrillDownFilter({ animal_condition: animalDied > 0 ? 'died' : 'sick' }),
    });
  }

  if (vialReadiness && vialReadiness.status !== 'ok') {
    const isShortfall = vialReadiness.status === 'shortfall';
    const isRigShortfall = vialReadiness.rig_status === 'shortfall';
    const displayCount = isRigShortfall ? vialReadiness.usable_rig_vials : vialReadiness.usable_arv_vials;
    const displayUnit = isRigShortfall
      ? displayCount === 1
        ? 'RIG vial'
        : 'RIG vials'
      : displayCount === 1
        ? 'ARV vial'
        : 'ARV vials';

    triageCards.push({
      key: 'vial_readiness',
      severity: isShortfall ? 'critical' : 'warning',
      icon: <VaccinesOutlined aria-hidden="true" sx={{ fontSize: 17 }} />,
      title: isRigShortfall
        ? 'RIG Vial Shortfall'
        : isShortfall
          ? '7-Day ARV Vial Shortfall'
          : vialReadiness.status === 'tight'
            ? '7-Day Follow-Up Stock Tight'
            : 'ARV Batch Expiry Watch',
      count: displayCount,
      unit: displayUnit,
      detail: vialReadiness.headline,
      actionLabel: 'Open supply forecast',
      onClick: () => navigate(`${ROUTES.INVENTORY.LIST}?tab=forecast`),
    });
  }

  if (unassessedOver48h > 0) {
    triageCards.push({
      key: 'unassessed_over_48h',
      severity: 'warning',
      icon: <ScheduleOutlined aria-hidden="true" sx={{ fontSize: 17 }} />,
      title: 'Unassessed > 48 Hours (Form 1)',
      count: unassessedOver48h,
      unit: unassessedOver48h === 1 ? 'case' : 'cases',
      detail: 'Registered >48h ago without finalized doctor assessment; verify RIG/PEP need',
      actionLabel: 'Review pending',
      onClick: () => onDrillDownFilter({ status: 'unassessed_over_48h' }),
    });
  }

  if (catMissing > 0) {
    triageCards.push({
      key: 'assessed_category_missing',
      severity: 'warning',
      icon: <WarningAmberOutlined aria-hidden="true" sx={{ fontSize: 17 }} />,
      title: 'Assessed Without WHO Category',
      count: catMissing,
      unit: catMissing === 1 ? 'chart' : 'charts',
      detail: 'Finalized Form 2 chart missing Category I–III; required for DOH reporting & RIG check',
      actionLabel: 'Fix charts',
      onClick: () => onDrillDownFilter({ severity: 'assessed_category_missing' }),
    });
  }

  const criticalAlerts = triageCards.filter((item) => item.severity === 'critical');
  const warningAlerts = triageCards.filter((item) => item.severity === 'warning');
  const hasAnyAlert = triageCards.length > 0 || unknownLocWarn;

  if (!hasAnyAlert) {
    return (
      <Box
        component="section"
        aria-label="Clinical risk alerts status"
        sx={{
          border: '1px solid var(--bc-success-border)',
          borderRadius: '12px',
          px: 2,
          py: 1.35,
          bgcolor: 'var(--bc-success-bg)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.5,
          flexWrap: 'wrap',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <CheckCircleOutlined aria-hidden="true" sx={{ fontSize: 18, color: 'var(--bc-green-strong)' }} />
          <Typography sx={{ fontSize: 13, fontWeight: 700, color: 'var(--bc-green-strong)' }}>
            All clinical safety checks clear
          </Typography>
          <Typography sx={{ fontSize: 12.5, color: 'var(--bc-text-2)' }}>
            No pending clinical care items in this summary.
            {vialReadiness
              ? ` Next 7d supply covered (${vialReadiness.usable_arv_vials} ARV vials for ${vialReadiness.next_7d_committed_followups} scheduled follow-ups).`
              : ''}
          </Typography>
        </Box>
        {vialReadiness && (
          <Button
            size="small"
            variant="text"
            endIcon={<ChevronRightOutlined aria-hidden="true" sx={{ fontSize: 16 }} />}
            onClick={() => navigate(`${ROUTES.INVENTORY.LIST}?tab=forecast`)}
            sx={{
              textTransform: 'none',
              fontSize: 12,
              fontWeight: 700,
              color: 'var(--bc-green-strong)',
              px: 1,
            }}
          >
            View 14d vial forecast
          </Button>
        )}
      </Box>
    );
  }

  // Tiering: Critical alerts occupy the primary card tier.
  // Warning alerts render in compact secondary watch rows when critical alerts exist (preventing orphaned cards),
  // or promote to the primary card tier when there are no critical alerts.
  const primaryCards = criticalAlerts.length > 0 ? criticalAlerts : warningAlerts;
  const secondaryWatchItems = criticalAlerts.length > 0 ? warningAlerts : [];
  const totalWatchCount = secondaryWatchItems.length + (unknownLocWarn ? 1 : 0);

  return (
    <section aria-label="Clinical risk alerts and priority triage" className="bc-triage-shell">
      {/* Clean Header Bar with Severity Breakdown */}
      <div className="bc-triage-header">
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <Box
            aria-hidden="true"
            sx={{
              width: 28,
              height: 28,
              borderRadius: '8px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              bgcolor: criticalAlerts.length > 0 ? 'var(--bc-danger-bg-subtle)' : 'var(--bc-amber-bg)',
              color: criticalAlerts.length > 0 ? 'var(--bc-red)' : 'var(--bc-amber-strong)',
            }}
          >
            {criticalAlerts.length > 0 ? (
              <ErrorOutlineOutlined sx={{ fontSize: 17 }} />
            ) : (
              <WarningAmberOutlined sx={{ fontSize: 17 }} />
            )}
          </Box>

          <Typography component="h3" sx={{ fontSize: 14.5, fontWeight: 800, color: 'var(--bc-text)' }}>
            Clinical Risk Alerts &amp; Priority Triage
          </Typography>

          {criticalAlerts.length > 0 && (
            <Chip
              size="small"
              label={`${criticalAlerts.length} Critical`}
              sx={{
                height: 20,
                fontSize: 11,
                fontWeight: 600,
                borderRadius: '6px',
                bgcolor: 'var(--bc-danger-bg-subtle)',
                color: 'var(--bc-red)',
                border: 'none',
              }}
            />
          )}

          {(warningAlerts.length > 0 || unknownLocWarn) && (
            <Chip
              size="small"
              label={`${warningAlerts.length + (unknownLocWarn ? 1 : 0)} Watch`}
              sx={{
                height: 20,
                fontSize: 11,
                fontWeight: 600,
                borderRadius: '6px',
                bgcolor: 'var(--bc-amber-bg)',
                color: 'var(--bc-amber-strong)',
                border: 'none',
              }}
            />
          )}
        </Box>

        <Typography sx={{ fontSize: 12, color: 'var(--bc-text-secondary)' }}>
          Select an alert to open affected cases immediately
        </Typography>
      </div>

      {/* Tiered Triage Body */}
      <div className="bc-triage-body">
        {/* Tier 1: Primary Cards (Immediate Clinical Action or Promoted Warnings) */}
        {primaryCards.length > 0 && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            <div className="bc-triage-tier-label">
              <span
                className={`bc-triage-dot ${
                  criticalAlerts.length > 0 ? 'bc-triage-dot--critical' : 'bc-triage-dot--warning'
                }`}
                aria-hidden="true"
              />
              <span>
                {criticalAlerts.length > 0 ? 'Immediate Clinical Action' : 'Workflow Attention Needed'}
              </span>
            </div>

            <div className="bc-triage-grid">
              {primaryCards.map((card) => {
                const isCritical = card.severity === 'critical';
                return (
                  <article key={card.key} className="bc-triage-card-wrap">
                    <button
                      type="button"
                      onClick={card.onClick}
                      className={`bc-triage-card ${
                        isCritical ? 'bc-triage-card--critical' : 'bc-triage-card--warning'
                      }`}
                    >
                      <div className="bc-triage-card-head">
                        <div className="bc-triage-card-metric">
                          <span
                            className={`bc-triage-card-count ${
                              isCritical ? 'bc-triage-card-count--critical' : 'bc-triage-card-count--warning'
                            }`}
                          >
                            {card.count}
                          </span>
                          <span className="bc-triage-card-unit">{card.unit}</span>
                        </div>
                        <span
                          className={`bc-triage-icon-badge ${
                            isCritical ? 'bc-triage-icon-badge--critical' : 'bc-triage-icon-badge--warning'
                          }`}
                        >
                          {card.icon}
                        </span>
                      </div>

                      <div className="bc-triage-card-body">
                        <h4 className="bc-triage-card-title">{card.title}</h4>
                        <p className="bc-triage-card-detail">{card.detail}</p>
                      </div>

                      <div className="bc-triage-card-footer">
                        <span className="bc-triage-card-cta">
                          <span>{card.actionLabel}</span>
                          <ChevronRightOutlined aria-hidden="true" sx={{ fontSize: 15 }} />
                        </span>
                      </div>
                    </button>
                  </article>
                );
              })}
            </div>
          </Box>
        )}

        {/* Tier 2: Secondary Workflow Watch & Data Completeness (Compact Full-Width Rows) */}
        {totalWatchCount > 0 && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            <div className="bc-triage-tier-label">
              <span className="bc-triage-dot bc-triage-dot--warning" aria-hidden="true" />
              <span>Workflow &amp; Data Watch</span>
            </div>

            <div className="bc-triage-watch-list">
              {secondaryWatchItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={item.onClick}
                  className="bc-triage-watch-row"
                >
                  <div className="bc-triage-watch-left">
                    <span className="bc-triage-icon-badge bc-triage-icon-badge--warning">{item.icon}</span>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontSize: 13, fontWeight: 700, color: 'var(--bc-text)', lineHeight: 1.25 }}>
                        {item.title}
                      </Typography>
                      <Typography sx={{ fontSize: 12, color: 'var(--bc-text-secondary)', lineHeight: 1.35 }}>
                        {item.detail}
                      </Typography>
                    </Box>
                  </div>
                  <div className="bc-triage-watch-right">
                    <span className="bc-triage-watch-count">
                      {item.count} {item.unit}
                    </span>
                    <span className="bc-triage-watch-cta">
                      <span>{item.actionLabel}</span>
                      <ChevronRightOutlined aria-hidden="true" sx={{ fontSize: 15 }} />
                    </span>
                  </div>
                </button>
              ))}

              {unknownLocWarn && (
                <button
                  type="button"
                  onClick={() => onDrillDownFilter({ search: 'not recorded' })}
                  className="bc-triage-watch-row"
                >
                  <div className="bc-triage-watch-left">
                    <span className="bc-triage-icon-badge bc-triage-icon-badge--warning">
                      <LocationOffOutlined aria-hidden="true" sx={{ fontSize: 17 }} />
                    </span>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontSize: 13, fontWeight: 700, color: 'var(--bc-text)', lineHeight: 1.25 }}>
                        Missing Exposure Location (Data Completeness)
                      </Typography>
                      <Typography sx={{ fontSize: 12, color: 'var(--bc-text-secondary)', lineHeight: 1.35 }}>
                        {unknownLocCount} episode{unknownLocCount === 1 ? '' : 's'} ({unknownLocPct}%) have no place of incident recorded and are excluded from barangay surge alerts.
                      </Typography>
                    </Box>
                  </div>
                  <div className="bc-triage-watch-right">
                    <span className="bc-triage-watch-count">
                      {unknownLocCount} unmapped ({unknownLocPct}%)
                    </span>
                    <span className="bc-triage-watch-cta">
                      <span>Review records</span>
                      <ChevronRightOutlined aria-hidden="true" sx={{ fontSize: 15 }} />
                    </span>
                  </div>
                </button>
              )}
            </div>
          </Box>
        )}
      </div>
    </section>
  );
}
