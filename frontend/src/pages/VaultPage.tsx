import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Box, Card, CardContent, Typography, TextField, Button,
  IconButton, Dialog, DialogTitle, DialogContent, DialogActions,
  List, ListItem, ListItemButton, ListItemText, ListItemIcon,
  InputAdornment, Tooltip, Snackbar, Alert, CircularProgress,
  Menu, MenuItem, Divider, Chip, Select, MenuItem as MuiMenuItem,
  FormControl, InputLabel,
} from '@mui/material';
import {
  Add, Search, ContentCopy, Delete, Edit, Lock,
  MoreVert, VpnKey, Logout, Refresh, Link as LinkIcon,
  ViewList, ViewModule, Settings,
  AutoAwesome, FileDownload, FileUpload, Warning,
  Visibility, VisibilityOff,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { vaultApi, exportApi } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import { useVaultStore } from '../stores/vaultStore';
import { FolderSidebar } from '../components/vault/FolderSidebar';
import { TagChips } from '../components/vault/TagChips';
import { TagInput } from '../components/vault/TagInput';
import { PasswordGenerator } from '../components/vault/PasswordGenerator';
import { PasswordStrengthIndicator } from '../components/vault/PasswordStrengthIndicator';
import { getPasswordStrength } from '../utils/passwordStrength';
import { SettingsDialog } from '../components/settings/SettingsDialog';
import { useSettingsStore } from '../stores/settingsStore';

interface VaultItemRow {
  id: string;
  title: string;
  username?: string;
  password: string;
  url?: string;
  notes?: string;
  tags: string[];
  folderId: string | null;
  expiresAt?: string | null;
  createdAt: string;
}

export function VaultPage() {
  const [items, setItems] = useState<VaultItemRow[]>([]);
  const [loading, setLoading] = useState(true);
  // masterPassword 从 authStore 内存中获取（不持久化）
  const { logout: authLogout, masterPassword: storedMasterPassword, setMasterPassword } = useAuthStore();
  const [localMasterPassword, setLocalMasterPassword] = useState('');
  const unlocked = !!storedMasterPassword;
  const masterPassword = storedMasterPassword || localMasterPassword;
  const [selectedItem, setSelectedItem] = useState<VaultItemRow | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    title: '', username: '', password: '', url: '', notes: '',
    tags: [] as string[], folderId: null as string | null, expiresAt: '' as string,
  });
  const [toast, setToast] = useState({ open: false, message: '' });
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [genAnchorEl, setGenAnchorEl] = useState<null | HTMLElement>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [expiringItems, setExpiringItems] = useState<Array<{ id: string; expiresAt: string; daysLeft: number }>>([]);
  // 跟踪哪些密码项的密码是可见的
  const [revealedItems, setRevealedItems] = useState<Set<string>>(new Set());
  const clipboardTimeout = useSettingsStore((s) => s.clipboardTimeout);
  const navigate = useNavigate();

  const {
    folders, selectedFolderId, selectedTag, searchQuery, viewMode,
    loadFolders, loadTags, setSearchQuery, setViewMode,
  } = useVaultStore();

  const refreshAll = useCallback(async () => {
    await Promise.all([loadFolders(), loadTags()]);
  }, [loadFolders, loadTags]);

  const refreshItems = useCallback(async () => {
    try {
      const params: Record<string, string> = { limit: '200' };
      if (selectedFolderId) params.folderId = selectedFolderId;
      if (selectedTag) params.tag = selectedTag;
      if (masterPassword) params.masterPassword = masterPassword;

      console.info('[VaultPage] refreshItems() | folderId=%s | tag=%s | decrypt=%s', selectedFolderId ?? '-', selectedTag ?? '-', !!masterPassword);
      const { data } = await vaultApi.list(params);
      const items = (data as { success: boolean; data: { items: VaultItemRow[] } }).data?.items ?? [];
      setItems(items);
      console.info('[VaultPage] refreshItems() 完成 | items=%d', items.length);
    } catch {
      // silent
    }
  }, [selectedFolderId, selectedTag, masterPassword]);

  const refreshExpiring = useCallback(async () => {
    try {
      const { data } = await vaultApi.getExpiring(30);
      const result = (data as { success: boolean; data: Array<{ id: string; expiresAt: string; daysLeft: number }> }).data;
      setExpiringItems(result);
      if (result.length > 0) {
        console.log('[VaultPage] 过期提醒: %d 个密码即将过期或已过期', result.length);
      }
    } catch {
      console.warn('[VaultPage] 获取过期提醒失败');
    }
  }, []);

  useEffect(() => {
    if (unlocked) {
      setLoading(true);
      Promise.all([refreshAll(), refreshItems(), refreshExpiring()]).finally(() => setLoading(false));
    }
  }, [unlocked]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (unlocked) {
      refreshItems();
    }
  }, [selectedFolderId, selectedTag, refreshItems, unlocked]);

  // 前端搜索过滤
  const filteredItems = useMemo(() => {
    if (!searchQuery.trim()) return items;
    const q = searchQuery.toLowerCase();
    return items.filter((item) =>
      item.title.toLowerCase().includes(q) ||
      (item.username?.toLowerCase().includes(q)) ||
      (item.url?.toLowerCase().includes(q)) ||
      (item.tags?.some((t) => t.toLowerCase().includes(q)))
    );
  }, [items, searchQuery]);

  const handleCopy = (text: string, label: string, itemId?: string) => {
    const timeoutMs = clipboardTimeout * 1000;
    console.log('[Clipboard] 复制 "%s", %d秒后清除', label, clipboardTimeout);
    navigator.clipboard.writeText(text).then(() => {
      console.log('[Clipboard] 剪贴板写入成功, 开始%d秒倒计时', clipboardTimeout);
      setToast({ open: true, message: `${label} 已复制` });
      // 复制密码后临时显示，超时后重新隐藏
      if (itemId && label === '密码') {
        setRevealedItems((prev) => new Set(prev).add(itemId));
        setTimeout(() => {
          setRevealedItems((prev) => {
            const next = new Set(prev);
            next.delete(itemId);
            return next;
          });
        }, timeoutMs);
      }
      setTimeout(() => {
        navigator.clipboard.writeText('').then(() => {
          console.log('[Clipboard] 剪贴板已清除 (%d秒到期)', clipboardTimeout);
        }).catch(() => {
          console.warn('[Clipboard] 剪贴板清除失败（可能已手动清除）');
        });
      }, timeoutMs);
    }).catch((err) => {
      console.error('[Clipboard] 剪贴板写入失败:', err);
    });
  };

  const toggleReveal = (itemId: string) => {
    setRevealedItems((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      return next;
    });
  };

  const handleViewItem = async (item: VaultItemRow) => {
    console.info('[VaultPage] handleViewItem() | itemId=%s', item.id);
    try {
      const { data } = await vaultApi.get(item.id, masterPassword);
      const detail = (data as { success: boolean; data: VaultItemRow }).data;
      setSelectedItem(detail);
      setDialogOpen(true);
      console.info('[VaultPage] handleViewItem() 解密成功 | itemId=%s', item.id);
    } catch (err) {
      console.error('[VaultPage] handleViewItem() 解密失败 | itemId=%s | error=%s', item.id, err);
      setToast({ open: true, message: '解密失败，主密码可能不正确' });
    }
  };

  const handleCreate = () => {
    setEditForm({
      title: '', username: '', password: '', url: '', notes: '',
      tags: [], folderId: selectedFolderId ?? null, expiresAt: '',
    });
    setEditDialogOpen(true);
  };

  const handleEditSave = async () => {
    try {
      const strength = getPasswordStrength(editForm.password);
      console.log(
        '[VaultPage] 保存密码项: title=%s, 密码长度=%d, 强度=%d(%s), folderId=%s, tags=%s',
        editForm.title,
        editForm.password.length,
        strength.score,
        strength.label,
        editForm.folderId ?? '未分类',
        editForm.tags.join(','),
      );
      await vaultApi.create({
        masterPassword,
        title: editForm.title,
        username: editForm.username || undefined,
        password: editForm.password,
        url: editForm.url || undefined,
        notes: editForm.notes || undefined,
        tags: editForm.tags.length > 0 ? editForm.tags : undefined,
        folderId: editForm.folderId,
        expiresAt: editForm.expiresAt || null,
      });
      console.info('[VaultPage] 创建密码项成功 | title=%s', editForm.title);
      setEditDialogOpen(false);
      setToast({ open: true, message: '密码项已添加' });
      await Promise.all([refreshAll(), refreshItems()]);
    } catch (err) {
      console.error('[VaultPage] 创建密码项失败 | error=%s', err);
      setToast({ open: true, message: '添加失败' });
    }
  };

  const handleDelete = async (id: string) => {
    console.info('[VaultPage] handleDelete() | itemId=%s', id);
    try {
      await vaultApi.delete(id);
      console.info('[VaultPage] 删除成功 | itemId=%s', id);
      setToast({ open: true, message: '密码项已删除' });
      await Promise.all([refreshAll(), refreshItems()]);
    } catch (err) {
      console.error('[VaultPage] 删除失败 | itemId=%s | error=%s', id, err);
      setToast({ open: true, message: '删除失败' });
    }
  };

  const handleLogout = () => {
    authLogout();
    navigate('/login');
  };

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleExport = async () => {
    setAnchorEl(null);
    try {
      console.log('[VaultPage] 开始导出数据');
      const { data } = await exportApi.export(masterPassword);
      const exportData = (data as { success: boolean; data: object }).data;

      const blob = new Blob([JSON.stringify(exportData, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `arcane-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);

      console.log('[VaultPage] 导出成功');
      setToast({ open: true, message: '数据已导出' });
    } catch (err) {
      console.error('[VaultPage] 导出失败:', err);
      setToast({ open: true, message: '导出失败，请检查主密码是否正确' });
    }
  };

  const handleImportClick = () => {
    setAnchorEl(null);
    fileInputRef.current?.click();
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      console.log('[VaultPage] 开始导入数据, 文件=%s 大小=%d', file.name, file.size);
      const text = await file.text();
      const importData = JSON.parse(text);

      const { data } = await exportApi.import(masterPassword, importData);
      const result = (data as { success: boolean; data: { foldersImported: number; itemsImported: number } }).data;

      console.log('[VaultPage] 导入完成: %d 文件夹, %d 密码项',
        result.foldersImported, result.itemsImported);
      setToast({ open: true, message: `已导入 ${result.foldersImported} 个文件夹, ${result.itemsImported} 个密码项` });

      await Promise.all([refreshAll(), refreshItems()]);
    } catch (err) {
      console.error('[VaultPage] 导入失败:', err);
      setToast({ open: true, message: '导入失败，请检查文件格式和主密码' });
    }

    // 重置 input 以便同一文件可再次选择
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // 当前选中的文件夹名称
  const currentFolderName = selectedFolderId
    ? folders.find((f) => f.id === selectedFolderId)?.name ?? '文件夹'
    : '全部密码';

  // 未解锁：需要输入主密码
  if (!unlocked) {
    return (
      <Box sx={{ maxWidth: 400, mx: 'auto', mt: 8 }}>
        <Card sx={{ borderRadius: 4 }}>
          <CardContent sx={{ p: 4, textAlign: 'center' }}>
            <VpnKey sx={{ fontSize: 48, color: 'primary.main', mb: 2 }} />
            <Typography variant="h6" gutterBottom>解锁保险库</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
              输入主密码以解密你的密码数据
            </Typography>
            <TextField
              fullWidth
              label="主密码"
              type="password"
              value={localMasterPassword}
              onChange={(e) => setLocalMasterPassword(e.target.value)}
              autoComplete="off"
              autoFocus
              sx={{ mb: 2 }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && localMasterPassword) {
                  setMasterPassword(localMasterPassword);
                }
              }}
            />
            <Button
              fullWidth variant="contained" size="large"
              disabled={!localMasterPassword}
              onClick={() => {
                setMasterPassword(localMasterPassword);
              }}
              sx={{ borderRadius: 2, textTransform: 'none' }}
            >
              解锁
            </Button>
          </CardContent>
        </Card>
      </Box>
    );
  }

  return (
    <Box sx={{ display: 'flex', gap: 3, height: '100%' }}>
      {/* 左侧文件夹侧栏 */}
      <FolderSidebar />

      {/* 右侧内容区 */}
      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        {/* 过期提醒横幅 */}
        {expiringItems.length > 0 && (
          <Alert
            severity="warning"
            icon={<Warning />}
            sx={{ mb: 2, borderRadius: 2 }}
            action={
              <Button color="inherit" size="small" onClick={refreshExpiring}>
                刷新
              </Button>
            }
          >
            <Typography variant="body2" fontWeight={600}>
              {expiringItems.length} 个密码即将过期或已过期
            </Typography>
            <Typography variant="caption" color="text.secondary">
              最近过期: {expiringItems[0].daysLeft <= 0
                ? '已过期'
                : `${expiringItems[0].daysLeft} 天后到期`}
            </Typography>
          </Alert>
        )}

        {/* 顶部操作栏 */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 2, flexWrap: 'wrap' }}>
          <Typography variant="h5" fontWeight={600} noWrap>
            {currentFolderName}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            ({filteredItems.length})
          </Typography>

          <TextField
            placeholder="搜索标题、用户名、网址..."
            size="small"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            sx={{ flexGrow: 1, maxWidth: 360 }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start"><Search /></InputAdornment>
              ),
            }}
          />

          <Box sx={{ display: 'flex', gap: 0.5 }}>
            <Tooltip title="列表视图">
              <IconButton
                size="small"
                color={viewMode === 'list' ? 'primary' : 'default'}
                onClick={() => setViewMode('list')}
              >
                <ViewList />
              </IconButton>
            </Tooltip>
            <Tooltip title="网格视图">
              <IconButton
                size="small"
                color={viewMode === 'grid' ? 'primary' : 'default'}
                onClick={() => setViewMode('grid')}
              >
                <ViewModule />
              </IconButton>
            </Tooltip>
          </Box>

          <Button variant="contained" startIcon={<Add />} onClick={handleCreate}
            sx={{ borderRadius: 2, textTransform: 'none', flexShrink: 0 }}>
            添加密码
          </Button>

          <IconButton onClick={(e) => setAnchorEl(e.currentTarget)} size="small">
            <MoreVert />
          </IconButton>
          <Menu anchorEl={anchorEl} open={Boolean(anchorEl)}
            onClose={() => setAnchorEl(null)}>
            <MenuItem onClick={() => { setAnchorEl(null); Promise.all([refreshAll(), refreshItems()]); }}>
              <Refresh sx={{ mr: 1 }} /> 刷新
            </MenuItem>
            <Divider />
            <MenuItem onClick={handleExport}>
              <FileDownload sx={{ mr: 1 }} /> 导出数据
            </MenuItem>
            <MenuItem onClick={handleImportClick}>
              <FileUpload sx={{ mr: 1 }} /> 导入数据
            </MenuItem>
            <Divider />
            <MenuItem onClick={() => { setAnchorEl(null); handleLogout(); }}>
              <Logout sx={{ mr: 1 }} /> 退出
            </MenuItem>
            <Divider />
            <MenuItem onClick={() => { setAnchorEl(null); setSettingsOpen(true); }}>
              <Settings sx={{ mr: 1 }} /> 设置
            </MenuItem>
          </Menu>
        </Box>

        {/* 标签筛选条 */}
        <TagChips />

        {/* 内容区 */}
        <Box sx={{ mt: 2 }}>
          {loading ? (
            <Box sx={{ textAlign: 'center', py: 6 }}>
              <CircularProgress />
            </Box>
          ) : filteredItems.length === 0 ? (
            <Card sx={{ borderRadius: 4, textAlign: 'center', py: 6 }}>
              <CardContent>
                <Lock sx={{ fontSize: 48, color: 'text.disabled', mb: 2 }} />
                <Typography variant="h6" color="text.secondary">
                  {searchQuery ? '没有匹配的密码项' : '保险库为空'}
                </Typography>
                <Typography variant="body2" color="text.disabled" sx={{ mb: 3 }}>
                  {searchQuery ? '尝试其他搜索词' : '点击"添加密码"保存你的第一个密码'}
                </Typography>
                {!searchQuery && (
                  <Button variant="outlined" startIcon={<Add />} onClick={handleCreate}
                    sx={{ borderRadius: 2, textTransform: 'none' }}>
                    添加密码
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : viewMode === 'list' ? (
            <Card sx={{ borderRadius: 4 }}>
              <List disablePadding>
                {filteredItems.map((item, idx) => (
                  <Box key={item.id}>
                    {idx > 0 && <Divider />}
                    <ListItem
                      secondaryAction={
                        <Box sx={{ display: 'flex', gap: 0.5 }}>
                          <Tooltip title={revealedItems.has(item.id) ? '隐藏密码' : '显示密码'}>
                            <IconButton onClick={() => toggleReveal(item.id)}>
                              {revealedItems.has(item.id) ? <VisibilityOff /> : <Visibility />}
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="复制密码">
                            <IconButton onClick={() => handleCopy(item.password, '密码', item.id)}>
                              <ContentCopy />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="查看详情">
                            <IconButton onClick={() => handleViewItem(item)}>
                              <Edit />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="删除">
                            <IconButton onClick={() => handleDelete(item.id)}>
                              <Delete />
                            </IconButton>
                          </Tooltip>
                        </Box>
                      }
                    >
                      <ListItemButton onClick={() => handleViewItem(item)} sx={{ borderRadius: 2 }}>
                        <ListItemIcon>
                          {item.url ? <LinkIcon color="primary" /> : <VpnKey color="action" />}
                        </ListItemIcon>
                        <ListItemText
                          primary={item.title}
                          secondary={
                            <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                              {item.username && (
                                <Typography variant="caption">{item.username}</Typography>
                              )}
                              <Typography variant="caption" sx={{ fontFamily: 'monospace' }}>
                                {revealedItems.has(item.id) ? item.password : '••••••••'}
                              </Typography>
                              {item.url && (
                                <Typography variant="caption" color="text.disabled" noWrap sx={{ maxWidth: 200 }}>
                                  {item.url}
                                </Typography>
                              )}
                              {item.tags.length > 0 && (
                                <Box sx={{ display: 'flex', gap: 0.5 }}>
                                  {item.tags.map((tag) => (
                                    <Chip key={tag} label={tag} size="small" variant="outlined"
                                      sx={{ height: 20, fontSize: 10 }} />
                                  ))}
                                </Box>
                              )}
                            </Box>
                          }
                        />
                      </ListItemButton>
                    </ListItem>
                  </Box>
                ))}
              </List>
            </Card>
          ) : (
            /* 网格视图 */
            <Box sx={{
              display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
              gap: 2,
            }}>
              {filteredItems.map((item) => (
                <Card key={item.id} sx={{ borderRadius: 3, cursor: 'pointer' }}
                  onClick={() => handleViewItem(item)}>
                  <CardContent sx={{ pb: 1, '&:last-child': { pb: 1 } }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                      {item.url ? <LinkIcon color="primary" fontSize="small" /> : <VpnKey color="action" fontSize="small" />}
                      <Typography variant="subtitle1" fontWeight={600} noWrap>
                        {item.title}
                      </Typography>
                    </Box>
                    {item.username && (
                      <Typography variant="body2" color="text.secondary" noWrap>
                        {item.username}
                      </Typography>
                    )}
                    {item.url && (
                      <Typography variant="caption" color="text.disabled" noWrap sx={{ display: 'block', mb: 0.5 }}>
                        {item.url}
                      </Typography>
                    )}
                    {item.tags.length > 0 && (
                      <Box sx={{ display: 'flex', gap: 0.5, mt: 1, flexWrap: 'wrap' }}>
                        {item.tags.map((tag) => (
                          <Chip key={tag} label={tag} size="small" variant="outlined"
                            sx={{ height: 20, fontSize: 10 }} />
                        ))}
                      </Box>
                    )}
                  </CardContent>
                  <Box sx={{ display: 'flex', justifyContent: 'flex-end', px: 1, pb: 1 }}>
                    <Tooltip title={revealedItems.has(item.id) ? '隐藏密码' : '显示密码'}>
                      <IconButton size="small" onClick={(e) => { e.stopPropagation(); toggleReveal(item.id); }}>
                        {revealedItems.has(item.id) ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="复制密码">
                      <IconButton size="small" onClick={(e) => { e.stopPropagation(); handleCopy(item.password, '密码', item.id); }}>
                        <ContentCopy fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="删除">
                      <IconButton size="small" onClick={(e) => { e.stopPropagation(); handleDelete(item.id); }}>
                        <Delete fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Box>
                </Card>
              ))}
            </Box>
          )}
        </Box>
      </Box>

      {/* 查看详情对话框 */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>密码详情</DialogTitle>
        <DialogContent>
          {selectedItem && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
              <TextField label="标题" value={selectedItem.title} fullWidth
                InputProps={{ readOnly: true }} />
              {selectedItem.username && (
                <TextField label="用户名" value={selectedItem.username} fullWidth
                  InputProps={{
                    readOnly: true,
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton onClick={() => handleCopy(selectedItem.username!, '用户名')}>
                          <ContentCopy />
                        </IconButton>
                      </InputAdornment>
                    ),
                  }} />
              )}
              <TextField label="密码" value={
                  selectedItem && revealedItems.has(selectedItem.id) ? selectedItem.password : '••••••••'
                } fullWidth type="text"
                InputProps={{
                  readOnly: true,
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton onClick={() => selectedItem && toggleReveal(selectedItem.id)}>
                        {selectedItem && revealedItems.has(selectedItem.id) ? <VisibilityOff /> : <Visibility />}
                      </IconButton>
                      <IconButton onClick={() => selectedItem && handleCopy(selectedItem.password, '密码', selectedItem.id)}>
                        <ContentCopy />
                      </IconButton>
                    </InputAdornment>
                  ),
                }} />
              {selectedItem.url && (
                <TextField label="网址" value={selectedItem.url} fullWidth
                  InputProps={{ readOnly: true }} />
              )}
              {selectedItem.notes && (
                <TextField label="备注" value={selectedItem.notes} fullWidth multiline
                  InputProps={{ readOnly: true }} />
              )}
              {selectedItem.tags.length > 0 && (
                <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                  {selectedItem.tags.map((tag) => (
                    <Chip key={tag} label={tag} size="small" />
                  ))}
                </Box>
              )}
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>关闭</Button>
        </DialogActions>
      </Dialog>

      {/* 添加密码对话框 */}
      <Dialog open={editDialogOpen} onClose={() => setEditDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>添加密码项</DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
            <TextField label="标题 *" value={editForm.title}
              onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} autoFocus />
            <TextField label="用户名" value={editForm.username}
              onChange={(e) => setEditForm({ ...editForm, username: e.target.value })} />
            <TextField label="密码 *" type="password" value={editForm.password}
              onChange={(e) => {
                const newPwd = e.target.value;
                console.log('[VaultPage] 密码输入变更, 长度=%d', newPwd.length);
                setEditForm({ ...editForm, password: newPwd });
              }}
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <Tooltip title="密码生成器">
                      <IconButton
                        size="small"
                        onClick={(e) => {
                    console.log('[VaultPage] 打开密码生成器');
                    setGenAnchorEl(e.currentTarget as HTMLElement);
                  }}
                      >
                        <AutoAwesome fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </InputAdornment>
                ),
              }}
            />
            {/* C1 密码强度指示器 */}
            <PasswordStrengthIndicator password={editForm.password} showScore />
            <TextField label="网址" value={editForm.url}
              onChange={(e) => setEditForm({ ...editForm, url: e.target.value })} />
            <TextField label="备注" value={editForm.notes} multiline rows={2}
              onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} />

            {/* 文件夹选择 */}
            <FormControl size="small" fullWidth>
              <InputLabel>文件夹</InputLabel>
              <Select
                value={editForm.folderId ?? ''}
                label="文件夹"
                onChange={(e) => setEditForm({ ...editForm, folderId: e.target.value || null })}
              >
                <MuiMenuItem value="">未分类</MuiMenuItem>
                {folders.map((f) => (
                  <MuiMenuItem key={f.id} value={f.id}>{f.name}</MuiMenuItem>
                ))}
              </Select>
            </FormControl>

            {/* 标签输入 */}
            <TagInput
              value={editForm.tags}
              onChange={(tags) => setEditForm({ ...editForm, tags })}
              label="标签"
            />

            {/* 过期日期 */}
            <TextField
              label="过期日期（可选）"
              type="date"
              value={editForm.expiresAt}
              onChange={(e) => {
                console.log('[VaultPage] 过期日期变更: %s', e.target.value);
                setEditForm({ ...editForm, expiresAt: e.target.value });
              }}
              InputLabelProps={{ shrink: true }}
              size="small"
              fullWidth
            />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditDialogOpen(false)}>取消</Button>
          <Button variant="contained" onClick={handleEditSave}
            disabled={!editForm.title || !editForm.password}
            sx={{ borderRadius: 2, textTransform: 'none' }}>
            保存
          </Button>
        </DialogActions>
      </Dialog>

      {/* 密码生成器 */}
      <PasswordGenerator
        open={Boolean(genAnchorEl)}
        anchorEl={genAnchorEl}
        onClose={() => setGenAnchorEl(null)}
        onFill={(pwd) => {
          console.log('[VaultPage] 密码生成器填入, 长度=%d', pwd.length);
          setEditForm({ ...editForm, password: pwd });
          setGenAnchorEl(null);
          console.log('[VaultPage] editForm.password 已更新');
        }}
      />

      {/* 设置对话框 */}
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />

      {/* 隐藏的文件上传 input（用于导入） */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        hidden
        onChange={handleImportFile}
      />

      {/* Toast 提示 */}
      <Snackbar open={toast.open} autoHideDuration={3000}
        onClose={() => setToast({ ...toast, open: false })}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity="success" variant="filled">{toast.message}</Alert>
      </Snackbar>
    </Box>
  );
}