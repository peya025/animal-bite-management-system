import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Box, Button, Chip, Dialog, LinearProgress, Typography } from '@mui/material';
import {
  CalendarMonthOutlined,
  ChevronLeftOutlined,
  ChevronRightOutlined,
  CloseOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  PrintOutlined,
  SlideshowOutlined,
  VerifiedUserOutlined,
} from '@mui/icons-material';
import type { DashboardData, ReportActionItem } from '../types/biteCasesSummary.types';
import {
  formatPct,
  formatYearMonthLabel,
  getCalendarMonthBounds,
  getCalendarWeekBounds,
  getCurrentYearMonth,
  getMondayOfIsoWeek,
  shiftIsoDate,
  shiftYearMonth,
} from '../types/biteCasesSummary.types';

interface BiteCasesPresentationDialogProps {
  open: boolean;
  onClose: () => void;
  data: DashboardData;
  actions: ReportActionItem[];
  loading?: boolean;
  periodLabel: string;
  periodDisplayTitle?: string;
  isPartialPeriod?: boolean;
  activeRange: string;
  reportMonth: string;
  reportWeek: string;
  onSelectMonth: (yearMonth: string) => void;
  onSelectWeek: (weekStart: string) => void;
  onSelectRange: (range: string) => void;
  cutoffDate: string;
  onPrintPack: () => void;
}

const SLIDE_ITEMS = [
  { key: 'overview', short: 'Situation Overview', title: 'Situation Overview & Headline Indicators' },
  { key: 'exposure', short: 'Exposure Profile', title: 'Exposure Profile — Categories, Animal Source & Demographics' },
  { key: 'geography', short: 'Geographic Distribution', title: 'Geographic Distribution by Place of Exposure' },
  { key: 'treatment', short: 'Treatment & Follow-up', title: 'Treatment Initiation, Biologics & Cohort Completion' },
  { key: 'workload', short: 'Workload & Quality', title: 'Service Workload, Patient Journey & Data Completeness' },
  { key: 'actions', short: 'Action Plan', title: 'Program Findings & Tracked Action Register' },
] as const;

type DeckCadence = 'monthly' | 'weekly' | 'quarterly' | 'all' | 'custom';

function resolveCadence(range: string): DeckCadence {
  if (range === 'specific_month' || range === 'this_month' || range === 'last_month') return 'monthly';
  if (range === 'specific_week' || range === 'this_week' || range === 'last_week') return 'weekly';
  if (range === 'last_completed_quarter') return 'quarterly';
  if (range === 'all') return 'all';
  return 'custom';
}

export const BiteCasesPresentationDialog: React.FC<BiteCasesPresentationDialogProps> = ({
  open,
  onClose,
  data,
  actions,
  loading = false,
  periodLabel,
  periodDisplayTitle,
  isPartialPeriod = false,
  activeRange,
  reportMonth,
  reportWeek,
  onSelectMonth,
  onSelectWeek,
  onSelectRange,
  cutoffDate,
  onPrintPack,
}) => {
  const [slideIdx, setSlideIdx] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [statusAnnouncement, setStatusAnnouncement] = useState('');
  const uid = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const hasNativeFocusGroup = useMemo(
    () => typeof HTMLElement !== 'undefined' && 'focusGroup' in HTMLElement.prototype,
    []
  );

  const currentYearMonth = getCurrentYearMonth();
  const currentWeekMonday = getMondayOfIsoWeek();
  const cadence = resolveCadence(activeRange);

  const effectiveMonth = useMemo(() => {
    if (activeRange === 'this_month') return currentYearMonth;
    if (activeRange === 'last_month') return shiftYearMonth(currentYearMonth, -1);
    return reportMonth || currentYearMonth;
  }, [activeRange, reportMonth, currentYearMonth]);

  const effectiveWeekStart = useMemo(() => {
    if (activeRange === 'this_week') return currentWeekMonday;
    if (activeRange === 'last_week') return shiftIsoDate(currentWeekMonday, -7);
    return reportWeek || currentWeekMonday;
  }, [activeRange, reportWeek, currentWeekMonday]);

  const monthBounds = useMemo(() => getCalendarMonthBounds(effectiveMonth), [effectiveMonth]);
  const weekBounds = useMemo(() => getCalendarWeekBounds(effectiveWeekStart), [effectiveWeekStart]);

  const canStepMonthForward = effectiveMonth < currentYearMonth;
  const canStepWeekForward = effectiveWeekStart < currentWeekMonday;

  const selectSlide = (nextIndex: number) => {
    const clamped = Math.max(0, Math.min(SLIDE_ITEMS.length - 1, nextIndex));
    setSlideIdx(clamped);
    tabRefs.current[clamped]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || target?.closest('[role="tablist"]')) {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSlideIdx((prev) => {
          const next = Math.min(SLIDE_ITEMS.length - 1, prev + 1);
          tabRefs.current[next]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          return next;
        });
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSlideIdx((prev) => {
          const next = Math.max(0, prev - 1);
          tabRefs.current[next]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          return next;
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let next: number | null = null;
    if (e.key === 'ArrowRight') next = (idx + 1) % SLIDE_ITEMS.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + SLIDE_ITEMS.length) % SLIDE_ITEMS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = SLIDE_ITEMS.length - 1;
    if (next !== null) {
      e.preventDefault();
      selectSlide(next);
      tabRefs.current[next]?.focus();
    }
  };

  const handleCadenceChange = (nextCadence: DeckCadence) => {
    if (nextCadence === 'monthly') {
      onSelectMonth(effectiveMonth);
      setStatusAnnouncement(`Showing monthly presentation for ${formatYearMonthLabel(effectiveMonth)}`);
    } else if (nextCadence === 'weekly') {
      onSelectWeek(effectiveWeekStart);
      setStatusAnnouncement(`Showing weekly presentation for ${weekBounds.label}`);
    } else if (nextCadence === 'quarterly') {
      onSelectRange('last_completed_quarter');
      setStatusAnnouncement('Showing last completed quarter presentation');
    } else if (nextCadence === 'all') {
      onSelectRange('all');
      setStatusAnnouncement('Showing all recorded dates');
    }
  };

  const handleStepMonth = (delta: number) => {
    if (delta > 0 && !canStepMonthForward) return;
    const nextYm = shiftYearMonth(effectiveMonth, delta);
    if (nextYm > currentYearMonth) return;
    onSelectMonth(nextYm);
    setStatusAnnouncement(`Showing ${formatYearMonthLabel(nextYm)}`);
  };

  const handleMonthInputChange = (nextYm: string) => {
    if (!nextYm) return;
    const clamped = nextYm > currentYearMonth ? currentYearMonth : nextYm;
    onSelectMonth(clamped);
    setStatusAnnouncement(`Showing ${formatYearMonthLabel(clamped)}`);
  };

  const handleStepWeek = (deltaWeeks: number) => {
    if (deltaWeeks > 0 && !canStepWeekForward) return;
    const nextWeek = shiftIsoDate(effectiveWeekStart, deltaWeeks * 7);
    if (nextWeek > currentWeekMonday) return;
    onSelectWeek(nextWeek);
    setStatusAnnouncement(`Showing week of ${getCalendarWeekBounds(nextWeek).label}`);
  };

  const doh = data.doh_summary;
  const pep = doh?.pep_and_biologics;
  const cats = doh?.categories;
  const demo = doh?.demographics;
  const animals = doh?.animals;
  const stageMatrix = doh?.stage_matrix || [];
  const cohortRows = doh?.cohort_by_category?.rows || [];
  const locations = data.locations || [];

  const recordedTotal = pep?.recorded_exposures ?? data.summary.total_cases ?? 0;
  const assessedTotal = pep?.finalized_assessments ?? 0;
  const awaitingAssessment = pep?.awaiting_assessment ?? data.summary.awaiting_assessment ?? 0;
  const pepPrescribed = pep?.pep_prescribed ?? data.summary.pep_prescribed ?? 0;
  const givenPep = pep?.given_pep ?? data.summary.verified_vaccine_initiation ?? 0;
  const givenRig = pep?.given_rig ?? 0;
  const erigTotal = pep?.erig ?? 0;
  const hrigTotal = pep?.hrig ?? 0;
  const noAdminRecorded = pep?.no_administration_recorded ?? data.summary.no_administration_recorded ?? 0;
  const matureCourses = doh?.completion_and_outcomes?.matured_courses ?? 0;
  const completedMature = doh?.completion_and_outcomes?.completed_total ?? data.summary.completed ?? 0;
  const d0CompletionRate = doh?.reconciliation_bridge?.form_3_quarterly_cohort?.d0_completion_rate_pct;
  const completionPct =
    d0CompletionRate !== null && d0CompletionRate !== undefined
      ? `${d0CompletionRate}%`
      : formatPct(completedMature, matureCourses);
  const completionRateNum =
    d0CompletionRate !== null && d0CompletionRate !== undefined
      ? Number(d0CompletionRate)
      : matureCourses > 0
        ? (completedMature / matureCourses) * 100
        : null;
  const completionColor =
    completionRateNum === null
      ? 'var(--bc-text-secondary)'
      : completionRateNum < 50
        ? 'var(--bc-red)'
        : completionRateNum < 80
          ? 'var(--bc-amber-strong)'
          : 'var(--bc-green-strong)';

  const pepStartRateNum = pepPrescribed > 0 ? Math.min(100, (givenPep / pepPrescribed) * 100) : 0;

  const periodStatusBadge = useMemo(() => {
    if (cadence === 'monthly') {
      return monthBounds.isPartialPeriod
        ? { text: 'Month-to-date', tone: 'amber' as const }
        : { text: 'Completed Month', tone: 'green' as const };
    }
    if (cadence === 'weekly') {
      return weekBounds.isPartialPeriod
        ? { text: 'Week-to-date', tone: 'amber' as const }
        : { text: 'Completed Week', tone: 'green' as const };
    }
    if (cadence === 'quarterly') {
      return { text: 'Completed Quarter', tone: 'green' as const };
    }
    if (cadence === 'all') {
      return { text: 'Cumulative', tone: 'neutral' as const };
    }
    return isPartialPeriod
      ? { text: 'In Progress', tone: 'amber' as const }
      : { text: 'Closed Range', tone: 'green' as const };
  }, [cadence, monthBounds.isPartialPeriod, weekBounds.isPartialPeriod, isPartialPeriod]);

  const headlineScopeLabel =
    cadence === 'monthly'
      ? monthBounds.label
      : cadence === 'weekly'
        ? `Week of ${weekBounds.label}`
        : periodDisplayTitle || periodLabel;

  const activeSlide = SLIDE_ITEMS[slideIdx];
  const activeTabId = `${uid}-tab-${activeSlide.key}`;
  const isEmptyPeriod = !loading && recordedTotal === 0;

  const renderEmptyPeriodCard = () => (
    <Box
      sx={{
        p: 4,
        borderRadius: '14px',
        border: '1px dashed var(--bc-border-strong)',
        bgcolor: 'var(--bc-surface)',
        textAlign: 'center',
        maxWidth: 520,
        mx: 'auto',
        my: 3,
      }}
    >
      <CalendarMonthOutlined sx={{ fontSize: 34, color: 'var(--bc-text-muted)', mb: 1 }} />
      <Typography sx={{ fontSize: 16, fontWeight: 700, color: 'var(--bc-text)', mb: 0.75 }}>
        No recorded bite exposures for {headlineScopeLabel}
      </Typography>
      <Typography sx={{ fontSize: 13, color: 'var(--bc-text-secondary)', mb: 2.25, lineHeight: 1.55 }}>
        There are no exposure episodes logged within <strong>{periodLabel}</strong>. Choose another reporting period from the header or jump to the previous period below.
      </Typography>
      <Box sx={{ display: 'flex', justifyContent: 'center', gap: 1, flexWrap: 'wrap' }}>
        {cadence === 'monthly' && (
          <Button
            size="small"
            variant="outlined"
            onClick={() => handleStepMonth(-1)}
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '8px' }}
          >
            View {formatYearMonthLabel(shiftYearMonth(effectiveMonth, -1))}
          </Button>
        )}
        {cadence === 'weekly' && (
          <Button
            size="small"
            variant="outlined"
            onClick={() => handleStepWeek(-1)}
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '8px' }}
          >
            Previous Week
          </Button>
        )}
        {cadence !== 'all' && (
          <Button
            size="small"
            variant="contained"
            onClick={() => handleCadenceChange('all')}
            sx={{
              textTransform: 'none',
              fontWeight: 700,
              borderRadius: '8px',
              bgcolor: 'var(--bc-green-strong)',
            }}
          >
            View All Recorded Dates
          </Button>
        )}
      </Box>
    </Box>
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="lg"
      fullWidth
      fullScreen={isFullscreen}
      aria-labelledby={`${uid}-title`}
      slotProps={{
        paper: {
          sx: {
            borderRadius: isFullscreen ? 0 : '16px',
            minHeight: isFullscreen ? '100vh' : '660px',
            maxHeight: isFullscreen ? '100vh' : '92vh',
            display: 'flex',
            flexDirection: 'column',
            bgcolor: 'var(--bc-surface-2)',
            border: isFullscreen ? 'none' : '1px solid var(--bc-border)',
            boxShadow: '0 24px 56px -16px rgba(15, 23, 42, 0.28)',
            overflow: 'hidden',
          },
        },
      }}
    >
      <span role="status" className="sr-only">
        {statusAnnouncement}
      </span>

      {/* Top Presentation Header */}
      <Box
        sx={{
          px: { xs: 2, md: 3 },
          py: 1.75,
          borderBottom: '1px solid var(--bc-border)',
          bgcolor: 'var(--bc-surface)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
          flexWrap: 'wrap',
        }}
      >
        {/* Title & Scope Metadata */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }}>
          <Box
            aria-hidden="true"
            sx={{
              width: 38,
              height: 38,
              borderRadius: '10px',
              bgcolor: 'var(--bc-success-bg)',
              color: 'var(--bc-green-strong)',
              border: '1px solid var(--bc-success-border)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <SlideshowOutlined sx={{ fontSize: 20 }} />
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              <Typography
                id={`${uid}-title`}
                component="h2"
                sx={{ fontSize: 16.5, fontWeight: 800, color: 'var(--bc-text)', lineHeight: 1.2 }}
              >
                Bite Cases Review Deck
              </Typography>
              <Chip
                size="small"
                label={periodStatusBadge.text}
                sx={{
                  height: 21,
                  fontSize: 11,
                  fontWeight: 700,
                  bgcolor:
                    periodStatusBadge.tone === 'green'
                      ? 'var(--bc-success-bg)'
                      : periodStatusBadge.tone === 'amber'
                        ? 'var(--bc-amber-bg)'
                        : 'var(--bc-surface-3)',
                  color:
                    periodStatusBadge.tone === 'green'
                      ? 'var(--bc-green-strong)'
                      : periodStatusBadge.tone === 'amber'
                        ? 'var(--bc-amber-strong)'
                        : 'var(--bc-text-secondary)',
                  border: `1px solid ${
                    periodStatusBadge.tone === 'green'
                      ? 'var(--bc-success-border)'
                      : periodStatusBadge.tone === 'amber'
                        ? 'var(--bc-amber-border)'
                        : 'var(--bc-border)'
                  }`,
                }}
              />
              {data.snapshot && (
                <Chip
                  size="small"
                  icon={<VerifiedUserOutlined sx={{ fontSize: 13 }} />}
                  label={`${data.snapshot.snapshot_code}`}
                  sx={{
                    height: 21,
                    fontSize: 11,
                    fontWeight: 700,
                    bgcolor: 'var(--bc-info-bg)',
                    color: 'var(--bc-info-text)',
                    border: '1px solid var(--bc-info-border)',
                  }}
                />
              )}
            </Box>
            <Typography
              sx={{
                fontSize: 12,
                color: 'var(--bc-text-secondary)',
                fontWeight: 500,
                mt: 0.3,
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                flexWrap: 'wrap',
              }}
            >
              <span>
                <strong style={{ color: 'var(--bc-text)' }}>{periodLabel}</strong>
              </span>
              <span aria-hidden="true">•</span>
              <span>Cutoff {cutoffDate}</span>
              <span aria-hidden="true">•</span>
              <span>De-identified</span>
            </Typography>
          </Box>
        </Box>

        {/* Period Picker & Deck Action Toolbar */}
        <div
          role="toolbar"
          aria-label="Reporting period and presentation controls"
          className="bc-deck-toolbar"
        >
          <div role="group" aria-label="Reporting period" className="bc-deck-period-pill">
            <select
              aria-label="Reporting cadence"
              className="bc-deck-cadence-select"
              value={cadence}
              onChange={(e) => handleCadenceChange(e.target.value as DeckCadence)}
            >
              <option value="monthly">Monthly</option>
              <option value="weekly">Weekly</option>
              <option value="quarterly">Last Quarter</option>
              <option value="all">All Dates</option>
              {cadence === 'custom' && <option value="custom">Custom</option>}
            </select>

            <span className="bc-deck-period-divider" aria-hidden="true" />

            {cadence === 'monthly' && (
              <>
                <button
                  type="button"
                  className="bc-deck-step-btn"
                  aria-label="Previous reporting month"
                  title="Previous month"
                  onClick={() => handleStepMonth(-1)}
                >
                  <ChevronLeftOutlined aria-hidden="true" sx={{ fontSize: 18 }} />
                </button>
                <input
                  type="month"
                  aria-label="Reporting month"
                  className="bc-deck-month-input"
                  value={effectiveMonth}
                  max={currentYearMonth}
                  onChange={(e) => handleMonthInputChange(e.target.value)}
                />
                <button
                  type="button"
                  className="bc-deck-step-btn"
                  aria-label="Next reporting month"
                  title={canStepMonthForward ? 'Next month' : 'Already on current month'}
                  aria-disabled={!canStepMonthForward}
                  onClick={() => handleStepMonth(1)}
                >
                  <ChevronRightOutlined aria-hidden="true" sx={{ fontSize: 18 }} />
                </button>
              </>
            )}

            {cadence === 'weekly' && (
              <>
                <button
                  type="button"
                  className="bc-deck-step-btn"
                  aria-label="Previous reporting week"
                  title="Previous week"
                  onClick={() => handleStepWeek(-1)}
                >
                  <ChevronLeftOutlined aria-hidden="true" sx={{ fontSize: 18 }} />
                </button>
                <span className="bc-deck-week-label">{weekBounds.label}</span>
                <button
                  type="button"
                  className="bc-deck-step-btn"
                  aria-label="Next reporting week"
                  title={canStepWeekForward ? 'Next week' : 'Already on current week'}
                  aria-disabled={!canStepWeekForward}
                  onClick={() => handleStepWeek(1)}
                >
                  <ChevronRightOutlined aria-hidden="true" sx={{ fontSize: 18 }} />
                </button>
              </>
            )}

            {cadence !== 'monthly' && cadence !== 'weekly' && (
              <button
                type="button"
                className="bc-deck-quick-month-btn"
                onClick={() => handleCadenceChange('monthly')}
              >
                <CalendarMonthOutlined aria-hidden="true" sx={{ fontSize: 15 }} />
                Pick Month
              </button>
            )}
          </div>

          <span role="separator" aria-orientation="vertical" className="bc-deck-toolbar-sep" />

          <div role="group" aria-label="Deck actions" className="bc-deck-toolbar-group">
            <Button
              size="small"
              variant="outlined"
              startIcon={<PrintOutlined aria-hidden="true" sx={{ fontSize: 15 }} />}
              onClick={onPrintPack}
              sx={{
                textTransform: 'none',
                fontWeight: 700,
                fontSize: 12.5,
                borderRadius: '8px',
                minHeight: 34,
                px: 1.5,
                borderColor: 'var(--bc-border-strong)',
                color: 'var(--bc-text)',
                '&:hover': {
                  borderColor: 'var(--bc-green-strong)',
                  bgcolor: 'var(--bc-surface-2)',
                },
              }}
            >
              Print A4
            </Button>

            <button
              type="button"
              className="bc-deck-icon-btn"
              aria-label="Fullscreen"
              aria-pressed={isFullscreen}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              onClick={() => setIsFullscreen((prev) => !prev)}
            >
              {isFullscreen ? (
                <FullscreenExitOutlined aria-hidden="true" sx={{ fontSize: 18 }} />
              ) : (
                <FullscreenOutlined aria-hidden="true" sx={{ fontSize: 18 }} />
              )}
            </button>

            <button
              type="button"
              className="bc-deck-icon-btn"
              aria-label="Close presentation deck"
              title="Close"
              onClick={onClose}
            >
              <CloseOutlined aria-hidden="true" sx={{ fontSize: 18 }} />
            </button>
          </div>
        </div>
      </Box>

      {/* Non-blocking Loading Indicator during Month / Period Switch */}
      <Box sx={{ height: 3, bgcolor: 'var(--bc-surface)', position: 'relative' }}>
        {loading && (
          <LinearProgress
            aria-label="Updating presentation period"
            sx={{
              height: 3,
              bgcolor: 'var(--bc-surface-3)',
              '& .MuiLinearProgress-bar': { bgcolor: 'var(--bc-green-strong)' },
            }}
          />
        )}
      </Box>

      {/* Accessible Single-Row Slide Tablist */}
      <div
        role="tablist"
        aria-label="Presentation slides"
        className="bc-deck-tablist"
        {...({ focusgroup: 'tablist nomemory' } as Record<string, string>)}
      >
        {SLIDE_ITEMS.map((item, idx) => {
          const active = idx === slideIdx;
          const tabId = `${uid}-tab-${item.key}`;
          return (
            <button
              key={item.key}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={tabId}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={hasNativeFocusGroup ? undefined : active ? 0 : -1}
              className="bc-deck-tab"
              onClick={() => selectSlide(idx)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              {...(active ? ({ focusgroupstart: '' } as Record<string, string>) : {})}
            >
              <span className="bc-deck-tab-num" aria-hidden="true">
                {idx + 1}
              </span>
              <span>{item.short}</span>
            </button>
          );
        })}
      </div>

      {/* Main Slide Canvas */}
      <Box
        role="tabpanel"
        aria-labelledby={activeTabId}
        tabIndex={0}
        sx={{
          p: { xs: 2.25, md: 3.5 },
          flex: 1,
          overflowY: 'auto',
          opacity: loading ? 0.58 : 1,
          transition: 'opacity 0.15s ease',
        }}
      >
        {/* Slide Header Eyebrow + Title */}
        <Box sx={{ mb: 2.5 }}>
          <Typography
            sx={{
              fontSize: 11.5,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
              color: 'var(--bc-green-strong)',
              mb: 0.4,
            }}
          >
            Slide {slideIdx + 1} of {SLIDE_ITEMS.length} · {headlineScopeLabel}
          </Typography>
          <Typography
            component="h3"
            sx={{ fontSize: { xs: 19, md: 22 }, fontWeight: 800, color: 'var(--bc-text)', lineHeight: 1.25 }}
          >
            {activeSlide.title}
          </Typography>
        </Box>

        {/* SLIDE 1: SITUATION OVERVIEW */}
        {slideIdx === 0 &&
          (isEmptyPeriod ? (
            renderEmptyPeriodCard()
          ) : (
            <Box>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' },
                  gap: 2,
                  mb: 2.5,
                }}
              >
                {/* KPI 1 */}
                <Box
                  sx={{
                    p: 2.25,
                    borderRadius: '14px',
                    border: '1px solid var(--bc-border)',
                    borderTop: '3px solid var(--bc-text-secondary)',
                    bgcolor: 'var(--bc-surface)',
                    boxShadow: 'var(--bc-card-shadow)',
                  }}
                >
                  <Typography
                    sx={{ fontSize: 11.5, fontWeight: 700, color: 'var(--bc-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}
                  >
                    Recorded Exposures
                  </Typography>
                  <Typography
                    sx={{ fontSize: 36, fontWeight: 800, color: 'var(--bc-text)', my: 0.5, lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' }}
                  >
                    {recordedTotal}
                  </Typography>
                  <Typography sx={{ fontSize: 12.5, color: 'var(--bc-text-secondary)' }}>
                    Assessed <strong style={{ color: 'var(--bc-text)' }}>{assessedTotal}</strong> ·{' '}
                    <strong style={{ color: awaitingAssessment > 0 ? 'var(--bc-amber-strong)' : 'var(--bc-text)' }}>
                      {awaitingAssessment}
                    </strong>{' '}
                    awaiting
                  </Typography>
                </Box>

                {/* KPI 2 */}
                <Box
                  sx={{
                    p: 2.25,
                    borderRadius: '14px',
                    border: '1px solid var(--bc-border)',
                    borderTop: '3px solid var(--bc-red)',
                    bgcolor: 'var(--bc-surface)',
                    boxShadow: 'var(--bc-card-shadow)',
                  }}
                >
                  <Typography
                    sx={{ fontSize: 11.5, fontWeight: 700, color: 'var(--bc-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}
                  >
                    Category III Severe
                  </Typography>
                  <Typography
                    sx={{ fontSize: 36, fontWeight: 800, color: 'var(--bc-red)', my: 0.5, lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' }}
                  >
                    {cats?.III ?? 0}
                  </Typography>
                  <Typography sx={{ fontSize: 12.5, color: 'var(--bc-text-secondary)' }}>
                    <strong style={{ color: 'var(--bc-text)' }}>{formatPct(cats?.III ?? 0, cats?.categorized_total ?? 0)}</strong> of{' '}
                    {cats?.categorized_total ?? 0} assessed
                  </Typography>
                </Box>

                {/* KPI 3 */}
                <Box
                  sx={{
                    p: 2.25,
                    borderRadius: '14px',
                    border: '1px solid var(--bc-border)',
                    borderTop: '3px solid var(--bc-green-strong)',
                    bgcolor: 'var(--bc-surface)',
                    boxShadow: 'var(--bc-card-shadow)',
                  }}
                >
                  <Typography
                    sx={{ fontSize: 11.5, fontWeight: 700, color: 'var(--bc-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}
                  >
                    PEP Started
                  </Typography>
                  <Typography
                    sx={{ fontSize: 36, fontWeight: 800, color: 'var(--bc-green-strong)', my: 0.5, lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' }}
                  >
                    {givenPep}
                  </Typography>
                  <Box sx={{ height: 5, borderRadius: 99, bgcolor: 'var(--bc-track)', overflow: 'hidden', mb: 0.8 }}>
                    <Box sx={{ height: '100%', width: `${pepStartRateNum}%`, bgcolor: 'var(--bc-green-strong)', borderRadius: 99 }} />
                  </Box>
                  <Typography sx={{ fontSize: 12.5, color: 'var(--bc-text-secondary)' }}>
                    Of <strong style={{ color: 'var(--bc-text)' }}>{pepPrescribed}</strong> prescribed ·{' '}
                    <strong style={{ color: noAdminRecorded > 0 ? 'var(--bc-amber-strong)' : 'var(--bc-text)' }}>
                      {noAdminRecorded}
                    </strong>{' '}
                    not started
                  </Typography>
                </Box>

                {/* KPI 4 */}
                <Box
                  sx={{
                    p: 2.25,
                    borderRadius: '14px',
                    border: '1px solid var(--bc-border)',
                    borderTop: `3px solid ${completionColor}`,
                    bgcolor: 'var(--bc-surface)',
                    boxShadow: 'var(--bc-card-shadow)',
                  }}
                >
                  <Typography
                    sx={{ fontSize: 11.5, fontWeight: 700, color: 'var(--bc-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}
                  >
                    PEP Completion (Mature)
                  </Typography>
                  <Typography
                    sx={{ fontSize: 36, fontWeight: 800, color: completionColor, my: 0.5, lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' }}
                  >
                    {completionPct}
                  </Typography>
                  <Box sx={{ height: 5, borderRadius: 99, bgcolor: 'var(--bc-track)', overflow: 'hidden', mb: 0.8 }}>
                    <Box
                      sx={{
                        height: '100%',
                        width: `${completionRateNum !== null ? Math.min(100, Math.max(0, completionRateNum)) : 0}%`,
                        bgcolor: completionColor,
                        borderRadius: 99,
                      }}
                    />
                  </Box>
                  <Typography sx={{ fontSize: 12.5, color: 'var(--bc-text-secondary)' }}>
                    <strong style={{ color: 'var(--bc-text)' }}>{completedMature}</strong> of{' '}
                    <strong style={{ color: 'var(--bc-text)' }}>{matureCourses}</strong> mature courses
                  </Typography>
                </Box>
              </Box>

              {/* Narrative Callout */}
              <Box
                sx={{
                  p: 2.5,
                  borderRadius: '14px',
                  border: '1px solid var(--bc-border)',
                  borderLeft: '4px solid var(--bc-green-strong)',
                  bgcolor: 'var(--bc-surface)',
                  boxShadow: 'var(--bc-card-shadow)',
                }}
              >
                <Typography
                  sx={{
                    fontSize: 11.5,
                    fontWeight: 800,
                    color: 'var(--bc-green-strong)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    mb: 0.75,
                  }}
                >
                  Meeting Narrative Statement
                </Typography>
                <Typography sx={{ fontSize: 15.5, fontWeight: 500, color: 'var(--bc-text)', lineHeight: 1.65 }}>
                  “{doh?.meeting_narrative || `Of ${recordedTotal} recorded exposure episodes, ${assessedTotal} had a completed doctor assessment and ${awaitingAssessment} were awaiting assessment.`}”
                </Typography>
              </Box>

              {isPartialPeriod && cadence !== 'all' && (
                <Box
                  sx={{
                    mt: 1.75,
                    px: 2,
                    py: 1.25,
                    borderRadius: '10px',
                    border: '1px solid var(--bc-amber-border)',
                    bgcolor: 'var(--bc-amber-bg)',
                    color: 'var(--bc-amber-strong)',
                    fontSize: 12.5,
                    fontWeight: 600,
                  }}
                >
                  In-progress period ({periodLabel}): recent PEP courses started within this period may still be immature for final completion scoring.
                </Box>
              )}
            </Box>
          ))}

        {/* SLIDE 2: EXPOSURE PROFILE */}
        {slideIdx === 1 &&
          (isEmptyPeriod ? (
            renderEmptyPeriodCard()
          ) : (
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2.25 }}>
              {/* WHO Categories Card */}
              <Box
                sx={{
                  p: 2.5,
                  borderRadius: '14px',
                  border: '1px solid var(--bc-border)',
                  bgcolor: 'var(--bc-surface)',
                  boxShadow: 'var(--bc-card-shadow)',
                }}
              >
                <Typography sx={{ fontSize: 14.5, fontWeight: 800, color: 'var(--bc-text)', mb: 2 }}>
                  WHO Exposure Categories
                </Typography>
                {[
                  { label: 'Category I', sub: 'No Risk / Touching', count: cats?.I ?? 0, den: cats?.categorized_total ?? 0, color: 'var(--bc-green)' },
                  { label: 'Category II', sub: 'Minor Scratches / Abrasions', count: cats?.II ?? 0, den: cats?.categorized_total ?? 0, color: 'var(--bc-amber)' },
                  { label: 'Category III', sub: 'Transdermal / Mucous Membrane', count: cats?.III ?? 0, den: cats?.categorized_total ?? 0, color: 'var(--bc-red)' },
                  { label: 'Not Yet Assessed', sub: 'Pending Form 2 Evaluation', count: cats?.not_yet_assessed ?? awaitingAssessment, den: recordedTotal, color: 'var(--bc-text-muted)' },
                ].map((item) => {
                  const pctWidth = item.den > 0 ? Math.min(100, (item.count / item.den) * 100) : 0;
                  return (
                    <Box key={item.label} sx={{ mb: 2, '&:last-child': { mb: 0 } }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 1, mb: 0.6 }}>
                        <Box>
                          <Typography component="span" sx={{ fontSize: 13.5, fontWeight: 700, color: 'var(--bc-text)' }}>
                            {item.label}
                          </Typography>
                          <Typography component="span" sx={{ fontSize: 12, color: 'var(--bc-text-secondary)', ml: 0.75 }}>
                            {item.sub}
                          </Typography>
                        </Box>
                        <Typography sx={{ fontSize: 13.5, fontWeight: 800, color: 'var(--bc-text)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                          {item.count}{' '}
                          <span style={{ fontWeight: 600, color: 'var(--bc-text-secondary)' }}>
                            ({formatPct(item.count, item.den)})
                          </span>
                        </Typography>
                      </Box>
                      <Box sx={{ height: 9, borderRadius: 99, bgcolor: 'var(--bc-track)', overflow: 'hidden' }}>
                        <Box sx={{ height: '100%', width: `${pctWidth}%`, bgcolor: item.color, borderRadius: 99 }} />
                      </Box>
                    </Box>
                  );
                })}
              </Box>

              {/* Biting Animal & Demographics Card */}
              <Box
                sx={{
                  p: 2.5,
                  borderRadius: '14px',
                  border: '1px solid var(--bc-border)',
                  bgcolor: 'var(--bc-surface)',
                  boxShadow: 'var(--bc-card-shadow)',
                }}
              >
                <Typography sx={{ fontSize: 14.5, fontWeight: 800, color: 'var(--bc-text)', mb: 2 }}>
                  Animal Source &amp; Patient Demographics (N = {recordedTotal})
                </Typography>
                <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
                  <Box sx={{ p: 1.75, borderRadius: '10px', bgcolor: 'var(--bc-surface-2)', border: '1px solid var(--bc-border)' }}>
                    <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: 'var(--bc-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                      Species
                    </Typography>
                    <Typography sx={{ fontSize: 18, fontWeight: 800, color: 'var(--bc-text)', mt: 0.4, fontVariantNumeric: 'tabular-nums' }}>
                      {animals?.dog ?? 0} Dogs · {animals?.cat ?? 0} Cats
                    </Typography>
                    <Typography sx={{ fontSize: 12, color: 'var(--bc-text-secondary)', mt: 0.35 }}>
                      Other: {animals?.other ?? 0} · Unknown: {animals?.unknown ?? 0}
                    </Typography>
                  </Box>

                  <Box sx={{ p: 1.75, borderRadius: '10px', bgcolor: 'var(--bc-surface-2)', border: '1px solid var(--bc-border)' }}>
                    <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: 'var(--bc-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                      Ownership
                    </Typography>
                    <Typography sx={{ fontSize: 18, fontWeight: 800, color: 'var(--bc-text)', mt: 0.4, fontVariantNumeric: 'tabular-nums' }}>
                      {animals?.stray ?? 0} Stray · {animals?.owned ?? 0} Owned
                    </Typography>
                    <Typography sx={{ fontSize: 12, color: 'var(--bc-text-secondary)', mt: 0.35 }}>
                      Unknown: {animals?.ownership_unknown ?? animals?.animal_status_unknown ?? 0} · Unrecorded: {animals?.ownership_not_recorded ?? 0}
                    </Typography>
                  </Box>

                  <Box
                    sx={{
                      p: 1.75,
                      borderRadius: '10px',
                      bgcolor:
                        (animals?.condition_sick ?? 0) + (animals?.condition_died ?? 0) > 0
                          ? 'var(--bc-danger-bg-subtle)'
                          : 'var(--bc-surface-2)',
                      border: `1px solid ${
                        (animals?.condition_sick ?? 0) + (animals?.condition_died ?? 0) > 0
                          ? 'var(--bc-danger-border)'
                          : 'var(--bc-border)'
                      }`,
                      gridColumn: '1 / -1',
                    }}
                  >
                    <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: 'var(--bc-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                      Animal Condition at Observation
                    </Typography>
                    <Typography sx={{ fontSize: 17.5, fontWeight: 800, color: 'var(--bc-text)', mt: 0.4, fontVariantNumeric: 'tabular-nums' }}>
                      {animals?.condition_healthy ?? 0} Healthy ·{' '}
                      <span style={{ color: (animals?.condition_sick ?? 0) > 0 ? 'var(--bc-amber-strong)' : 'inherit' }}>
                        {animals?.condition_sick ?? 0} Sick
                      </span>{' '}
                      ·{' '}
                      <span style={{ color: (animals?.condition_died ?? 0) > 0 ? 'var(--bc-red)' : 'inherit' }}>
                        {animals?.condition_died ?? 0} Dead
                      </span>
                    </Typography>
                    <Typography sx={{ fontSize: 12, color: 'var(--bc-text-secondary)', mt: 0.35 }}>
                      Unknown: {animals?.condition_unknown ?? 0} · Not recorded: {animals?.condition_not_recorded ?? 0}
                    </Typography>
                  </Box>

                  <Box sx={{ p: 1.75, borderRadius: '10px', bgcolor: 'var(--bc-surface-2)', border: '1px solid var(--bc-border)' }}>
                    <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: 'var(--bc-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                      Age Group
                    </Typography>
                    <Typography sx={{ fontSize: 18, fontWeight: 800, color: 'var(--bc-text)', mt: 0.4, fontVariantNumeric: 'tabular-nums' }}>
                      {demo?.age_below_15 ?? 0} Children (&lt;15y)
                    </Typography>
                    <Typography sx={{ fontSize: 12, color: 'var(--bc-text-secondary)', mt: 0.35 }}>
                      Adults (&ge;15y): {demo?.age_15_above ?? 0} · Unknown: {demo?.age_unknown ?? 0}
                    </Typography>
                  </Box>

                  <Box sx={{ p: 1.75, borderRadius: '10px', bgcolor: 'var(--bc-surface-2)', border: '1px solid var(--bc-border)' }}>
                    <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: 'var(--bc-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                      Sex Distribution
                    </Typography>
                    <Typography sx={{ fontSize: 18, fontWeight: 800, color: 'var(--bc-text)', mt: 0.4, fontVariantNumeric: 'tabular-nums' }}>
                      {demo?.male ?? 0} Male · {demo?.female ?? 0} Female
                    </Typography>
                    <Typography sx={{ fontSize: 12, color: 'var(--bc-text-secondary)', mt: 0.35 }}>
                      Not recorded: {demo?.unknown_sex ?? 0}
                    </Typography>
                  </Box>
                </Box>
              </Box>
            </Box>
          ))}

        {/* SLIDE 3: GEOGRAPHIC DISTRIBUTION */}
        {slideIdx === 2 &&
          (isEmptyPeriod || locations.length === 0 ? (
            renderEmptyPeriodCard()
          ) : (
            <Box>
              <div
                tabIndex={0}
                role="region"
                aria-label="Geographic distribution by place of exposure"
                className="bc-deck-table-wrap"
              >
                <table className="bc-deck-table">
                  <thead>
                    <tr>
                      <th scope="col">Barangay</th>
                      <th scope="col">Scope</th>
                      <th scope="col" className="bc-num">Recorded Cases</th>
                      <th scope="col" className="bc-num">Cat III Severe</th>
                      <th scope="col" className="bc-num">Given PEP</th>
                      <th scope="col" className="bc-num">No Admin Recorded</th>
                    </tr>
                  </thead>
                  <tbody>
                    {locations.slice(0, 12).map((loc) => {
                      const suppressed = Boolean(loc.is_small_cell_suppressed);
                      const scopeText =
                        loc.geography_scope === 'service_area'
                          ? 'Service Area'
                          : loc.geography_scope === 'outside_jurisdiction'
                            ? 'Outside'
                            : 'Unmapped';
                      return (
                        <tr key={loc.location}>
                          <th scope="row">{loc.normalized_barangay || loc.location}</th>
                          <td data-label="Scope">
                            <Chip
                              size="small"
                              label={scopeText}
                              sx={{
                                height: 22,
                                fontSize: 11,
                                fontWeight: 700,
                                bgcolor:
                                  loc.geography_scope === 'service_area'
                                    ? 'var(--bc-success-bg)'
                                    : 'var(--bc-surface-3)',
                                color:
                                  loc.geography_scope === 'service_area'
                                    ? 'var(--bc-green-strong)'
                                    : 'var(--bc-text-secondary)',
                              }}
                            />
                          </td>
                          <td data-label="Recorded Cases" className="bc-num" style={{ fontWeight: 800 }}>
                            {suppressed ? loc.display_total_cases || '<5' : loc.total_cases}
                          </td>
                          <td
                            data-label="Cat III Severe"
                            className="bc-num"
                            style={{
                              fontWeight: !suppressed && loc.cat_3 > 0 ? 700 : 500,
                              color: !suppressed && loc.cat_3 > 0 ? 'var(--bc-red)' : 'var(--bc-text)',
                            }}
                          >
                            {suppressed ? '<5' : loc.cat_3}
                          </td>
                          <td data-label="Given PEP" className="bc-num">
                            {suppressed ? '<5' : loc.given_pep ?? 0}
                          </td>
                          <td
                            data-label="No Admin Recorded"
                            className="bc-num"
                            style={{
                              fontWeight: !suppressed && (loc.no_administration_recorded ?? 0) > 0 ? 700 : 500,
                              color:
                                !suppressed && (loc.no_administration_recorded ?? 0) > 0
                                  ? 'var(--bc-amber-strong)'
                                  : 'var(--bc-text-secondary)',
                            }}
                          >
                            {suppressed ? '<5' : loc.no_administration_recorded ?? 0}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {locations.length > 12 && (
                <Typography sx={{ fontSize: 12, color: 'var(--bc-text-secondary)', mt: 1 }}>
                  Showing top 12 of {locations.length} recorded barangays. Print A4 Pack for the complete breakdown.
                </Typography>
              )}
            </Box>
          ))}

        {/* SLIDE 4: TREATMENT & FOLLOW-UP */}
        {slideIdx === 3 &&
          (isEmptyPeriod ? (
            renderEmptyPeriodCard()
          ) : (
            <Box>
              {/* Biologics Summary Strip */}
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' },
                  gap: 1.5,
                  mb: 2.25,
                }}
              >
                {[
                  { label: 'PEP Prescribed', value: pepPrescribed, sub: 'Eligible episodes' },
                  { label: 'PEP Initiated', value: givenPep, sub: `${formatPct(givenPep, pepPrescribed)} initiation` },
                  { label: 'RIG Administered', value: givenRig, sub: `${erigTotal} ERIG · ${hrigTotal} HRIG` },
                  { label: 'Completed Mature', value: completedMature, sub: `Of ${matureCourses} mature` },
                ].map((stat) => (
                  <Box
                    key={stat.label}
                    sx={{
                      p: 1.75,
                      borderRadius: '12px',
                      border: '1px solid var(--bc-border)',
                      bgcolor: 'var(--bc-surface)',
                    }}
                  >
                    <Typography sx={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--bc-text-secondary)', letterSpacing: '0.04em' }}>
                      {stat.label}
                    </Typography>
                    <Typography sx={{ fontSize: 24, fontWeight: 800, color: 'var(--bc-text)', mt: 0.25, fontVariantNumeric: 'tabular-nums' }}>
                      {stat.value}
                    </Typography>
                    <Typography sx={{ fontSize: 12, color: 'var(--bc-text-secondary)' }}>{stat.sub}</Typography>
                  </Box>
                ))}
              </Box>

              <div
                tabIndex={0}
                role="region"
                aria-label="Treatment initiation, biologics, and cohort completion by category"
                className="bc-deck-table-wrap"
              >
                <table className="bc-deck-table">
                  <thead>
                    <tr>
                      <th scope="col">Category</th>
                      <th scope="col" className="bc-num">Assessed Cases</th>
                      <th scope="col" className="bc-num">Given PEP</th>
                      <th scope="col" className="bc-num">Completed (Mature)</th>
                      <th scope="col" className="bc-num">Given RIG (ERIG / HRIG)</th>
                      <th scope="col" className="bc-num">No Admin Recorded</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cohortRows.map((row) => (
                      <tr key={row.category}>
                        <th scope="row">Category {row.category}</th>
                        <td data-label="Assessed Cases" className="bc-num" style={{ fontWeight: 700 }}>
                          {row.cases}
                        </td>
                        <td data-label="Given PEP" className="bc-num" style={{ fontWeight: 700 }}>
                          {row.given_pep}
                        </td>
                        <td data-label="Completed (Mature)" className="bc-num" style={{ fontWeight: 700 }}>
                          {row.completed}
                        </td>
                        <td data-label="Given RIG" className="bc-num">
                          <strong>{row.given_rig}</strong> ({row.erig} ERIG / {row.hrig} HRIG)
                        </td>
                        <td
                          data-label="No Admin Recorded"
                          className="bc-num"
                          style={{
                            fontWeight: 700,
                            color: row.no_administration_recorded > 0 ? 'var(--bc-amber-strong)' : 'var(--bc-text-secondary)',
                          }}
                        >
                          {row.no_administration_recorded}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Box>
          ))}

        {/* SLIDE 5: SERVICE WORKLOAD & QUALITY */}
        {slideIdx === 4 &&
          (isEmptyPeriod ? (
            renderEmptyPeriodCard()
          ) : (
            <Box>
              <div
                tabIndex={0}
                role="region"
                aria-label="Patient journey stages and data completeness"
                className="bc-deck-table-wrap"
              >
                <table className="bc-deck-table">
                  <thead>
                    <tr>
                      <th scope="col">Patient’s Last Completed Stage</th>
                      <th scope="col" className="bc-num">Episodes</th>
                      <th scope="col" className="bc-num">Share</th>
                      <th scope="col">How Missing Information Is Shown</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stageMatrix.map((row) => {
                      const sharePct = recordedTotal > 0 ? Math.min(100, (row.count / recordedTotal) * 100) : 0;
                      return (
                        <tr key={row.stage_key}>
                          <th scope="row">{row.stage}</th>
                          <td data-label="Episodes" className="bc-num" style={{ fontWeight: 800 }}>
                            {row.count}
                          </td>
                          <td data-label="Share" className="bc-num" style={{ minWidth: 110 }}>
                            <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
                              <Box sx={{ width: 52, height: 6, borderRadius: 99, bgcolor: 'var(--bc-track)', overflow: 'hidden' }}>
                                <Box sx={{ width: `${sharePct}%`, height: '100%', bgcolor: 'var(--bc-green-strong)', borderRadius: 99 }} />
                              </Box>
                              <span style={{ fontSize: 12.5, color: 'var(--bc-text-secondary)', fontWeight: 600 }}>
                                {formatPct(row.count, recordedTotal)}
                              </span>
                            </Box>
                          </td>
                          <td data-label="Missing Info Display" style={{ fontSize: 12.5, color: 'var(--bc-text-secondary)' }}>
                            {row.missing_info_display}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Box>
          ))}

        {/* SLIDE 6: ACTION PLAN & REVIEW */}
        {slideIdx === 5 && (
          <Box>
            {(data.insights || []).length > 0 && (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, mb: 3 }}>
                {(data.insights || []).map((insight) => {
                  const overdueEp = doh?.completion_and_outcomes?.overdue_episodes ?? 0;
                  const isCritical =
                    insight.finding_key === 'severity_completion_and_followup' &&
                    (overdueEp > 0 || (matureCourses > 0 && completedMature === 0));
                  const isWarning =
                    !isCritical &&
                    ((insight.finding_key === 'exposure_and_assessment_coverage' && awaitingAssessment > 0) ||
                      (insight.finding_key === 'pep_initiation_and_pending_admin' && noAdminRecorded > 0));
                  const accentColor = isCritical
                    ? 'var(--bc-red)'
                    : isWarning
                      ? 'var(--bc-amber)'
                      : 'var(--bc-green-strong)';
                  const pillBg = isCritical
                    ? 'var(--bc-danger-bg-subtle)'
                    : isWarning
                      ? 'var(--bc-amber-bg)'
                      : 'var(--bc-success-bg)';
                  const pillColor = isCritical
                    ? 'var(--bc-red-strong)'
                    : isWarning
                      ? 'var(--bc-amber-strong)'
                      : 'var(--bc-green-strong)';
                  const pillBorder = isCritical
                    ? 'var(--bc-danger-border)'
                    : isWarning
                      ? 'var(--bc-amber-border)'
                      : 'var(--bc-success-border)';
                  const cleanMetric = (insight.supporting_metric || '')
                    .replace(/\s*\|\s*(Period|Cutoff|Rule):[^|]*/gi, '')
                    .trim();

                  return (
                    <Box
                      key={insight.finding_key}
                      sx={{
                        px: 2.25,
                        py: 1.75,
                        borderRadius: '12px',
                        border: '1px solid var(--bc-border)',
                        borderLeft: `4px solid ${accentColor}`,
                        bgcolor: 'var(--bc-surface)',
                        boxShadow: 'var(--bc-card-shadow)',
                      }}
                    >
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 0.6 }}>
                        <Typography sx={{ fontSize: 14, fontWeight: 800, color: 'var(--bc-text)' }}>
                          {insight.title}
                        </Typography>
                        {cleanMetric && (
                          <Chip
                            size="small"
                            label={cleanMetric}
                            sx={{
                              fontWeight: 700,
                              fontSize: 11.5,
                              bgcolor: pillBg,
                              color: pillColor,
                              border: `1px solid ${pillBorder}`,
                              height: 24,
                            }}
                          />
                        )}
                      </Box>
                      <Typography sx={{ fontSize: 13, color: 'var(--bc-text)', lineHeight: 1.55, mb: 0.5 }}>
                        {insight.statement}
                      </Typography>
                      <Typography sx={{ fontSize: 12.5, color: 'var(--bc-text-secondary)', lineHeight: 1.45 }}>
                        <strong style={{ color: accentColor }}>Recommended Review:</strong> {insight.recommended_review}
                      </Typography>
                    </Box>
                  );
                })}
              </Box>
            )}

            <Typography sx={{ fontSize: 14, fontWeight: 800, color: 'var(--bc-text)', mb: 1.25 }}>
              Tracked Action Register ({actions.length})
            </Typography>
            {actions.length === 0 ? (
              <Box
                sx={{
                  p: 2.5,
                  borderRadius: '12px',
                  border: '1px dashed var(--bc-border-strong)',
                  bgcolor: 'var(--bc-surface)',
                  color: 'var(--bc-text-secondary)',
                  fontSize: 13,
                }}
              >
                No action items recorded yet for this clinic.
              </Box>
            ) : (
              <div
                tabIndex={0}
                role="region"
                aria-label="Tracked action register"
                className="bc-deck-table-wrap"
              >
                <table className="bc-deck-table">
                  <thead>
                    <tr>
                      <th scope="col">Observed Pattern</th>
                      <th scope="col">Proposed Action</th>
                      <th scope="col">Owner &amp; Due</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {actions.map((act) => (
                      <tr key={act.action_id}>
                        <th scope="row" style={{ fontWeight: 600 }}>
                          {act.observed_pattern}
                        </th>
                        <td data-label="Proposed Action" style={{ fontWeight: 700 }}>
                          {act.proposed_action}
                        </td>
                        <td data-label="Owner & Due" style={{ fontSize: 12.5, color: 'var(--bc-text-secondary)' }}>
                          {act.owner_name || 'Unassigned'} {act.due_date ? `• ${act.due_date}` : ''}
                        </td>
                        <td data-label="Status">
                          <Chip
                            size="small"
                            label={act.status.replace('_', ' ')}
                            sx={{
                              height: 22,
                              fontSize: 11,
                              fontWeight: 700,
                              textTransform: 'uppercase',
                              bgcolor:
                                act.status === 'completed'
                                  ? 'var(--bc-success-bg)'
                                  : act.status === 'in_progress'
                                    ? 'var(--bc-info-bg)'
                                    : 'var(--bc-surface-3)',
                              color:
                                act.status === 'completed'
                                  ? 'var(--bc-green-strong)'
                                  : act.status === 'in_progress'
                                    ? 'var(--bc-info-text)'
                                    : 'var(--bc-text-secondary)',
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Box>
        )}
      </Box>

      {/* Clean Bottom Slide Navigation Bar */}
      <Box
        sx={{
          px: { xs: 2, md: 3 },
          py: 1.5,
          borderTop: '1px solid var(--bc-border)',
          bgcolor: 'var(--bc-surface)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
          flexWrap: 'wrap',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: 'var(--bc-text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
            Slide {slideIdx + 1} / {SLIDE_ITEMS.length}
          </Typography>
          <Box sx={{ display: { xs: 'none', sm: 'inline-flex' }, alignItems: 'center', gap: 0.75 }}>
            {SLIDE_ITEMS.map((item, idx) => (
              <button
                key={item.key}
                type="button"
                aria-label={`Go to slide ${idx + 1}: ${item.short}`}
                onClick={() => selectSlide(idx)}
                style={{
                  width: idx === slideIdx ? 20 : 7,
                  height: 7,
                  borderRadius: 99,
                  border: 0,
                  padding: 0,
                  cursor: 'pointer',
                  backgroundColor: idx === slideIdx ? 'var(--bc-green-strong)' : 'var(--bc-border-strong)',
                  transition: 'width 0.16s ease, background-color 0.16s ease',
                }}
              />
            ))}
          </Box>
          <Typography sx={{ display: { xs: 'none', md: 'inline' }, fontSize: 12, color: 'var(--bc-text-muted)' }}>
            Use ← / → keys to navigate
          </Typography>
        </Box>

        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button
            size="small"
            variant="outlined"
            startIcon={<ChevronLeftOutlined aria-hidden="true" sx={{ fontSize: 16 }} />}
            disabled={slideIdx === 0}
            onClick={() => selectSlide(slideIdx - 1)}
            sx={{
              textTransform: 'none',
              fontWeight: 700,
              borderRadius: '8px',
              borderColor: 'var(--bc-border-strong)',
              color: 'var(--bc-text)',
            }}
          >
            Previous
          </Button>
          <Button
            size="small"
            variant="contained"
            endIcon={<ChevronRightOutlined aria-hidden="true" sx={{ fontSize: 16 }} />}
            disabled={slideIdx === SLIDE_ITEMS.length - 1}
            onClick={() => selectSlide(slideIdx + 1)}
            sx={{
              textTransform: 'none',
              fontWeight: 700,
              borderRadius: '8px',
              bgcolor: 'var(--bc-green-strong)',
              '&:hover': { bgcolor: 'var(--bc-green)' },
            }}
          >
            Next Slide
          </Button>
        </Box>
      </Box>
    </Dialog>
  );
};
