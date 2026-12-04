import { useState, useEffect } from 'react';
import {
  Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent,
  DialogTitle, Divider, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, Typography,
} from '@mui/material';
import { History as HistoryIcon } from '@mui/icons-material';
import api from '../../../../services/api';
import type { InventoryItem } from '../../types';

interface Transaction {
  transaction_id: number;
  inventory_id: number;
  staff_id: number;
  transaction_type: string;
  quantity: number;
  balanced?: number | null;
  reference_id?: string | null;
  transaction_date: string;
  remarks: string | null;
  staff?: { name: string };
}

interface TransactionHistoryDialogProps {
  open: boolean;
  item: InventoryItem | null;
  onClose: () => void;
}

const TX_COLOR: Record<string, 'success' | 'error' | 'warning' | 'info'> = {
  received: 'success',
  adjusted: 'info',
  used: 'info',
  expired: 'warning',
  disposed: 'error',
};

export default function TransactionHistoryDialog({
  open,
  item,
  onClose,
}: TransactionHistoryDialogProps) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !item) return;

    const timer = window.setTimeout(() => {
      setLoading(true);
      api
        .get(`/inventory/${item.inventory_id}/transactions`)
        .then((res) => setTransactions(res.data.transactions ?? []))
        .catch(() => setTransactions([]))
        .finally(() => setLoading(false));
    }, 0);

    return () => window.clearTimeout(timer);
  }, [open, item]);

  const dosesPerVial = item?.doses_per_vial && item.doses_per_vial > 1 ? item.doses_per_vial : null;

  return (
    <Dialog open={open} onClose={onClose} maxWidth="lg" fullWidth>
      <DialogTitle sx={{ fontWeight: 700, pb: 1.25 }}>
        Batch Transaction History
        {item && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {item.vaccine_type} — Batch {item.batch_number}
            {dosesPerVial
              ? ` · ${dosesPerVial} doses/vial (sealed vial deducted once when opened; shared doses tracked under Inventory Transaction)`
              : ''}
          </Typography>
        )}
      </DialogTitle>
      <Divider />
      <DialogContent sx={{ p: 0 }}>
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
            <CircularProgress />
          </Box>
        ) : transactions.length === 0 ? (
          <Box sx={{ textAlign: 'center', py: 6, color: 'text.secondary' }}>
            <HistoryIcon sx={{ fontSize: 48, mb: 1, opacity: 0.3 }} />
            <Typography>No transactions recorded yet</Typography>
          </Box>
        ) : (
          <TableContainer sx={{ maxHeight: 480 }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  {[
                    { label: 'Date', align: 'left' as const },
                    { label: 'Type', align: 'left' as const },
                    { label: 'Vial / Ref', align: 'left' as const },
                    { label: 'Sealed Vials', align: 'right' as const },
                    { label: 'Balance', align: 'right' as const },
                    { label: 'Staff', align: 'left' as const },
                    { label: 'Remarks', align: 'left' as const },
                  ].map((col) => (
                    <TableCell
                      key={col.label}
                      sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
                      align={col.align}
                    >
                      {col.label}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {transactions.map((tx) => {
                  const qty = Number(tx.quantity ?? 0);
                  const isOutflow = ['expired', 'disposed', 'used'].includes(tx.transaction_type) || qty < 0;
                  const absQty = Math.abs(qty);
                  const unitWord = absQty === 1 ? 'vial' : 'vials';
                  const refText = tx.reference_id ? String(tx.reference_id).trim() : '';
                  const isVialCode = /^V-\d+$/i.test(refText);

                  return (
                    <TableRow key={tx.transaction_id} hover>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        {new Date(tx.transaction_date).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={
                            tx.transaction_type.charAt(0).toUpperCase() +
                            tx.transaction_type.slice(1)
                          }
                          color={TX_COLOR[tx.transaction_type] ?? 'default'}
                          size="small"
                          variant="outlined"
                        />
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        {refText ? (
                          isVialCode ? (
                            <Chip
                              label={refText}
                              size="small"
                              sx={{ fontWeight: 700, fontSize: 11, height: 22 }}
                            />
                          ) : (
                            <Typography variant="body2" sx={{ fontFamily: 'monospace', fontSize: 12 }}>
                              #{refText}
                            </Typography>
                          )
                        ) : (
                          '—'
                        )}
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                        {absQty === 0 ? (
                          <Box>
                            <Typography
                              sx={{
                                fontWeight: 600,
                                fontSize: 13,
                                color: 'text.secondary',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              0 vials
                            </Typography>
                            {tx.transaction_type === 'disposed' && (
                              <Typography sx={{ fontSize: 10.5, color: 'text.secondary' }}>
                                portion disposal
                              </Typography>
                            )}
                          </Box>
                        ) : (
                          <Typography
                            sx={{
                              fontWeight: 700,
                              fontSize: 13,
                              color: isOutflow ? 'error.main' : 'success.main',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {isOutflow ? '−' : '+'}
                            {absQty} {unitWord}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                        {tx.balanced !== null && tx.balanced !== undefined
                          ? `${tx.balanced} ${tx.balanced === 1 ? 'vial' : 'vials'}`
                          : '—'}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{tx.staff?.name ?? '—'}</TableCell>
                      <TableCell sx={{ minWidth: 240, maxWidth: 380 }}>
                        <Typography variant="body2" sx={{ whiteSpace: 'normal', lineHeight: 1.4 }}>
                          {tx.remarks || '—'}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}
