import { styled } from '@mui/material/styles';

export const BiteMapRoot = styled('div')(({ theme }) => {
  const isDark = theme.palette.mode === 'dark';

  return {
    position: 'relative',
    zIndex: 1,
    isolation: 'isolate',
    width: '100%',
    height: '600px',
    borderRadius: theme.shape.borderRadius,
    overflow: 'hidden',
    boxShadow: theme.shadows[2],

    '& .leaflet-container': {
      fontFamily: theme.typography.fontFamily,
    },

    '& .leaflet-popup-content': {
      margin: 0,
      padding: theme.spacing(2),
    },

    '& .leaflet-popup-content-wrapper': {
      borderRadius: theme.shape.borderRadius,
    },

    '& .leaflet-tooltip.bite-cluster-tooltip': {
      background: isDark ? '#111827' : '#ffffff',
      border: isDark ? '1px solid rgba(16, 185, 129, 0.28)' : '1px solid #e2e8f0',
      borderRadius: '12px',
      boxShadow: isDark
        ? '0 12px 28px rgba(0, 0, 0, 0.45), 0 2px 6px rgba(0, 0, 0, 0.25)'
        : '0 10px 25px rgba(15, 23, 42, 0.14), 0 2px 6px rgba(15, 23, 42, 0.06)',
      color: isDark ? '#f1f5f9' : '#0f172a',
      padding: 0,
      minWidth: '215px',
      fontFamily: theme.typography.fontFamily,
      pointerEvents: 'none',
    },

    '& .leaflet-tooltip-top.bite-cluster-tooltip::before': {
      borderTopColor: isDark ? '#111827' : '#ffffff',
    },

    '& .leaflet-tooltip-bottom.bite-cluster-tooltip::before': {
      borderBottomColor: isDark ? '#111827' : '#ffffff',
    },

    '& .bite-cluster-tooltip__card': {
      padding: '10px 12px',
    },

    '& .bite-cluster-tooltip__header': {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '10px',
      marginBottom: '8px',
    },

    '& .bite-cluster-tooltip__title': {
      fontSize: '12.5px',
      fontWeight: 700,
      color: isDark ? '#f8fafc' : '#0f172a',
      letterSpacing: '-0.01em',
    },

    '& .bite-cluster-tooltip__badge': {
      fontSize: '11px',
      fontWeight: 600,
      padding: '2px 8px',
      borderRadius: '999px',
      background: isDark ? 'rgba(16, 185, 129, 0.16)' : '#f1f5f9',
      color: isDark ? '#6ee7b7' : '#334155',
      whiteSpace: 'nowrap',
    },

    '& .bite-cluster-tooltip__list': {
      display: 'flex',
      flexDirection: 'column',
      gap: '5px',
    },

    '& .bite-cluster-tooltip__row': {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '10px',
      fontSize: '12px',
      color: isDark ? '#cbd5e1' : '#475569',
    },

    '& .bite-cluster-tooltip__label': {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '6px',
    },

    '& .bite-cluster-tooltip__dot': {
      width: '8px',
      height: '8px',
      borderRadius: '50%',
      flexShrink: 0,
    },

    '& .bite-cluster-tooltip__count': {
      fontSize: '11.5px',
      fontWeight: 700,
      padding: '1px 7px',
      borderRadius: '999px',
      minWidth: '20px',
      textAlign: 'center',
    },

    '& .bite-cluster-tooltip__footer': {
      marginTop: '8px',
      paddingTop: '7px',
      borderTop: isDark ? '1px solid rgba(148, 163, 184, 0.18)' : '1px solid #f1f5f9',
      fontSize: '11px',
      fontWeight: 500,
      color: isDark ? '#34d399' : '#059669',
      display: 'flex',
      alignItems: 'center',
      gap: '5px',
    },
  };
});
