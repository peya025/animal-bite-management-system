import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, CircularProgress, Drawer, IconButton, Typography } from '@mui/material';
import { Close as CloseIcon, ExpandMore as ExpandMoreIcon } from '@mui/icons-material';
import api from '../../services/api';
import { Icon } from '../ui/Icon';
import type { NotificationRecord } from '../NotificationButton';
import {
  organizeNotifications,
  PRIORITY_META,
  TIME_BUCKET_LABELS,
  type NotificationPriority,
  type NotificationTimeBucket,
  type OrganizedNotification,
} from '../../utils/notificationOrganizer';

const DRAWER_PAGE_SIZE = 10;

type DrawerFilter = 'all' | 'unread' | NotificationPriority;

interface NotificationDrawerProps {
  open: boolean;
  unreadCount: number;
  onClose: () => void;
  onSelectNotification: (item: NotificationRecord) => void;
  onMarkAllAsRead: () => Promise<void>;
}

export default function NotificationDrawer({
  open,
  unreadCount,
  onClose,
  onSelectNotification,
  onMarkAllAsRead,
}: NotificationDrawerProps) {
  const [filter, setFilter] = useState<DrawerFilter>('all');
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [collapsedBuckets, setCollapsedBuckets] = useState<Record<string, boolean>>({});
  const reqSeqRef = useRef(0);

  const loadPage = useCallback(async (targetPage: number, append: boolean) => {
    const seq = ++reqSeqRef.current;
    if (append) setLoadingMore(true);
    else setLoading(true);

    try {
      const res = await api.get('/notifications', {
        params: { per_page: DRAWER_PAGE_SIZE, page: targetPage },
      });
      if (seq !== reqSeqRef.current) return;

      const fetched: NotificationRecord[] = res.data?.notifications || [];
      setItems((prev) => {
        if (!append) return fetched;
        const existing = new Set(prev.map((n) => n.id));
        return [...prev, ...fetched.filter((n) => !existing.has(n.id))];
      });
      setPage(targetPage);
      setHasMore(Boolean(res.data?.has_more));
      setTotal(Number(res.data?.total ?? fetched.length));
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      console.warn('Failed to load paginated notifications:', err);
    } finally {
      if (seq === reqSeqRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!open) {
      reqSeqRef.current += 1;
      return;
    }
    setFilter('all');
    setCollapsedBuckets({});
    void loadPage(1, false);
  }, [open, loadPage]);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (loading || loadingMore || !hasMore) return;
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 80) {
      void loadPage(page + 1, true);
    }
  };

  const handleMarkAll = async () => {
    await onMarkAllAsRead();
    setItems((prev) => prev.map((n) => ({ ...n, is_unread: false, is_read: true })));
  };

  const handleClickItem = (item: OrganizedNotification) => {
    setItems((prev) =>
      prev.map((n) => (n.id === item.id ? { ...n, is_unread: false, is_read: true } : n))
    );
    onSelectNotification(item);
    onClose();
  };

  const organized = useMemo(() => {
    const filtered = items.filter((n) => {
      if (filter === 'unread') return n.is_unread;
      return true;
    });

    const result = organizeNotifications(filtered, { pinCritical: filter === 'all' || filter === 'unread' });

    if (filter === 'critical' || filter === 'action_needed' || filter === 'info') {
      return {
        pinnedCritical: result.pinnedCritical.filter((n) => n.priority === filter),
        buckets: {
          today: result.buckets.today.filter((n) => n.priority === filter),
          yesterday: result.buckets.yesterday.filter((n) => n.priority === filter),
          earlier: result.buckets.earlier.filter((n) => n.priority === filter),
        },
      };
    }
    return result;
  }, [items, filter]);

  const totalVisible =
    organized.pinnedCritical.length +
    organized.buckets.today.length +
    organized.buckets.yesterday.length +
    organized.buckets.earlier.length;

  const toggleBucket = (key: string) => {
    setCollapsedBuckets((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const renderRow = (n: OrganizedNotification) => {
    const meta = PRIORITY_META[n.priority];
    return (
      <div
        key={n.id}
        role="button"
        tabIndex={0}
        onClick={() => handleClickItem(n)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleClickItem(n);
          }
        }}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '4px',
          padding: '10px 12px',
          borderRadius: '10px',
          border: '1px solid #e2e8f0',
          borderLeft: `4px solid ${meta.accentColor}`,
          background: n.is_unread ? '#ffffff' : '#f8fafc',
          opacity: n.is_unread ? 1 : 0.82,
          cursor: 'pointer',
          transition: 'background 0.15s ease',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <span style={{ fontSize: '13px', fontWeight: n.is_unread ? 700 : 600, color: '#0f172a' }}>
            {n.title}
          </span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
            {n.groupedCount > 1 && (
              <span
                style={{
                  fontSize: '10px',
                  fontWeight: 700,
                  padding: '1px 6px',
                  borderRadius: '999px',
                  background: '#e2e8f0',
                  color: '#334155',
                }}
              >
                ×{n.groupedCount}
              </span>
            )}
            <span
              style={{
                fontSize: '10px',
                fontWeight: 700,
                padding: '1px 7px',
                borderRadius: '999px',
                background: meta.badgeBg,
                color: meta.badgeText,
                border: `1px solid ${meta.badgeBorder}`,
              }}
            >
              {meta.label}
            </span>
          </div>
        </div>
        <div style={{ fontSize: '12px', color: '#475569', lineHeight: 1.45 }}>
          {n.message}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '2px' }}>
          <span style={{ fontSize: '11px', color: '#94a3b8' }}>{n.time_ago}</span>
          <span style={{ fontSize: '11px', fontWeight: 600, color: '#059669' }}>View details →</span>
        </div>
      </div>
    );
  };

  const filterOptions: Array<{ key: DrawerFilter; label: string }> = [
    { key: 'all', label: 'All' },
    { key: 'unread', label: `Unread (${unreadCount})` },
    { key: 'critical', label: 'Critical' },
    { key: 'action_needed', label: 'Action Needed' },
    { key: 'info', label: 'Info' },
  ];

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      slotProps={{
        paper: {
          sx: {
            width: { xs: '100%', sm: 440 },
            display: 'flex',
            flexDirection: 'column',
            bgcolor: '#f8fafc',
          },
        },
      }}
    >
      {/* Header */}
      <Box
        sx={{
          px: 2.5,
          py: 2,
          bgcolor: '#ffffff',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Icon name="notification" size={18} />
          <Typography sx={{ fontWeight: 700, fontSize: '15px', color: '#0f172a' }}>
            All Notifications
          </Typography>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 600,
              padding: '1px 8px',
              borderRadius: '999px',
              background: '#ecfdf5',
              color: '#059669',
            }}
          >
            {total}
          </span>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAll}
              style={{
                background: 'none',
                border: 'none',
                color: '#059669',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Mark all read
            </button>
          )}
          <IconButton size="small" onClick={onClose} aria-label="Close notifications drawer">
            <CloseIcon fontSize="small" />
          </IconButton>
        </Box>
      </Box>

      {/* Filter Pills */}
      <Box
        sx={{
          px: 2,
          py: 1.25,
          bgcolor: '#ffffff',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 0.75,
        }}
      >
        {filterOptions.map((opt) => {
          const active = filter === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => setFilter(opt.key)}
              style={{
                padding: '4px 10px',
                borderRadius: '999px',
                fontSize: '11.5px',
                fontWeight: active ? 700 : 600,
                border: `1px solid ${active ? '#059669' : '#e2e8f0'}`,
                background: active ? '#10b981' : '#ffffff',
                color: active ? '#ffffff' : '#475569',
                cursor: 'pointer',
              }}
            >
              {opt.label}
            </button>
          );
        })}
      </Box>

      {/* Scrollable Paginated Body (10 per scroll) */}
      <Box
        onScroll={handleScroll}
        sx={{
          flex: 1,
          overflowY: 'auto',
          p: 2,
          display: 'flex',
          flexDirection: 'column',
          gap: 1.5,
        }}
      >
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
            <CircularProgress size={26} sx={{ color: '#10b981' }} />
          </Box>
        ) : totalVisible === 0 ? (
          <Box sx={{ textAlign: 'center', py: 6, color: '#64748b' }}>
            <Typography sx={{ fontSize: '13.5px', fontWeight: 600 }}>No notifications found</Typography>
            <Typography sx={{ fontSize: '12px', mt: 0.5 }}>
              You&apos;re all caught up for this filter.
            </Typography>
          </Box>
        ) : (
          <>
            {/* Pinned Critical Section */}
            {organized.pinnedCritical.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => toggleBucket('pinned_critical')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    border: 'none',
                    background: 'transparent',
                    padding: '2px 4px',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ fontSize: '11px', fontWeight: 700, color: '#b91c1c', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Critical Alerts · Pinned ({organized.pinnedCritical.length})
                  </span>
                  <ExpandMoreIcon
                    sx={{
                      fontSize: 16,
                      color: '#b91c1c',
                      transform: collapsedBuckets['pinned_critical'] ? 'rotate(0deg)' : 'rotate(180deg)',
                      transition: 'transform 0.15s',
                    }}
                  />
                </button>
                {!collapsedBuckets['pinned_critical'] && organized.pinnedCritical.map(renderRow)}
              </div>
            )}

            {/* Time Buckets: Today, Yesterday, Earlier */}
            {(['today', 'yesterday', 'earlier'] as NotificationTimeBucket[]).map((bucket) => {
              const list = organized.buckets[bucket];
              if (list.length === 0) return null;
              const isCollapsed = Boolean(collapsedBuckets[bucket]);
              return (
                <div key={bucket} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => toggleBucket(bucket)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      border: 'none',
                      background: 'transparent',
                      padding: '2px 4px',
                      cursor: 'pointer',
                    }}
                  >
                    <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      {TIME_BUCKET_LABELS[bucket]} ({list.length})
                    </span>
                    <ExpandMoreIcon
                      sx={{
                        fontSize: 16,
                        color: '#94a3b8',
                        transform: isCollapsed ? 'rotate(0deg)' : 'rotate(180deg)',
                        transition: 'transform 0.15s',
                      }}
                    />
                  </button>
                  {!isCollapsed && list.map(renderRow)}
                </div>
              );
            })}

            {loadingMore && (
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, py: 1.5 }}>
                <CircularProgress size={16} sx={{ color: '#10b981' }} />
                <Typography sx={{ fontSize: '12px', color: '#64748b' }}>Loading next 10…</Typography>
              </Box>
            )}

            {!loadingMore && hasMore && (
              <Typography sx={{ textAlign: 'center', fontSize: '11.5px', color: '#94a3b8', py: 0.5 }}>
                Scroll down for more notifications
              </Typography>
            )}
          </>
        )}
      </Box>
    </Drawer>
  );
}
