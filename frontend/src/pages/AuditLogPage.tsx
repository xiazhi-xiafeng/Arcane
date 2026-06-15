import { useState, useEffect, useCallback } from 'react';
import {
  Box, Card, CardContent, Typography, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, Chip,
  Pagination, CircularProgress, Tooltip, Alert,
} from '@mui/material';
import { Shield } from '@mui/icons-material';
import { auditApi } from '../services/api';
import { getErrorMessage } from '../utils/error';

interface AuditLogEntry {
  id: string;
  action: string;
  actionLabel: string;
  resourceType: string | null;
  resourceId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

const ACTION_CONFIG: Record<string, { color: 'default' | 'primary' | 'success' | 'warning' | 'error' | 'info' }> = {
  REGISTER: { color: 'success' },
  LOGIN: { color: 'info' },
  LOGIN_FAILED: { color: 'error' },
  LOGOUT: { color: 'default' },
  '2FA_ENABLE': { color: 'success' },
  '2FA_DISABLE': { color: 'error' },
  '2FA_LOGIN': { color: 'info' },
  CREATE_ITEM: { color: 'success' },
  UPDATE_ITEM: { color: 'primary' },
  DELETE_ITEM: { color: 'warning' },
  BATCH_DELETE: { color: 'error' },
  BATCH_MOVE: { color: 'info' },
  BATCH_ADD_TAGS: { color: 'info' },
  BATCH_REMOVE_TAGS: { color: 'info' },
  BATCH_MOVE_VAULT: { color: 'info' },
  BATCH_RESTORE: { color: 'success' },
  EXPORT: { color: 'info' },
  IMPORT: { color: 'info' },
};

function getActionConfig(action: string) {
  return ACTION_CONFIG[action] ?? { color: 'default' as const };
}

export function AuditLogPage() {
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const limit = 20;

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await auditApi.list({ page, limit });
      const result = (data as { success: boolean; data: { entries: AuditLogEntry[]; total: number } }).data;
      setEntries(result.entries);
      setTotal(result.total);
    } catch (err) {
      console.error('[AuditLogPage] 审计日志查询失败:', getErrorMessage(err));
      setPageError(`加载审计日志失败: ${getErrorMessage(err)}`);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const totalPages = Math.ceil(total / limit);

  const formatDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleString('zh-CN');
    } catch {
      return iso;
    }
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 3 }}>
        <Shield color="primary" />
        <Typography variant="h5" fontWeight={600}>
          安全审计日志
        </Typography>
        <Typography variant="body2" color="text.secondary">
          (共 {total} 条记录)
        </Typography>
      </Box>

      {pageError && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setPageError('')}>{pageError}</Alert>
      )}

      {loading ? (
        <Box sx={{ textAlign: 'center', py: 6 }}>
          <CircularProgress />
        </Box>
      ) : entries.length === 0 ? (
        <Card sx={{ borderRadius: 4, textAlign: 'center', py: 6 }}>
          <CardContent>
            <Shield sx={{ fontSize: 48, color: 'text.disabled', mb: 2 }} />
            <Typography variant="h6" color="text.secondary">
              暂无审计日志
            </Typography>
          </CardContent>
        </Card>
      ) : (
        <>
          <TableContainer component={Card} sx={{ borderRadius: 3 }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 600 }}>时间</TableCell>
                  <TableCell sx={{ fontWeight: 600 }}>操作</TableCell>
                  <TableCell sx={{ fontWeight: 600 }}>资源类型</TableCell>
                  <TableCell sx={{ fontWeight: 600 }}>IP 地址</TableCell>
                  <TableCell sx={{ fontWeight: 600 }}>客户端</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {entries.map((entry) => {
                  const config = getActionConfig(entry.action);
                  return (
                    <TableRow key={entry.id} hover>
                      <TableCell>
                        <Typography variant="caption" sx={{ whiteSpace: 'nowrap' }}>
                          {formatDate(entry.createdAt)}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={entry.actionLabel || entry.action}
                          color={config.color}
                          size="small"
                          variant="outlined"
                          sx={{ height: 24, fontSize: 12 }}
                        />
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption">
                          {entry.resourceType ?? '-'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption" sx={{ fontFamily: 'monospace' }}>
                          {entry.ipAddress ?? '-'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Tooltip title={entry.userAgent ?? ''} arrow>
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{
                              maxWidth: 200,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              display: 'block',
                            }}
                          >
                            {entry.userAgent ? entry.userAgent.substring(0, 50) + '...' : '-'}
                          </Typography>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>

          {totalPages > 1 && (
            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
              <Pagination
                count={totalPages}
                page={page}
                onChange={(_, p) => setPage(p)}
                color="primary"
                shape="rounded"
              />
            </Box>
          )}
        </>
      )}
    </Box>
  );
}
