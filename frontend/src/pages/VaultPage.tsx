import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Box, Card, CardContent, Typography, TextField, Button,
  IconButton, Dialog, DialogTitle, DialogContent, DialogActions,
  List, ListItem, ListItemButton, ListItemText, ListItemIcon,
  InputAdornment, Tooltip, Alert, CircularProgress,
  Menu, MenuItem, Divider, Chip, Select, MenuItem as MuiMenuItem,
  FormControl, InputLabel, Checkbox, Fade, AppBar, Toolbar,
} from '@mui/material';
import {
  Add, Search, ContentCopy, Delete, Edit, Lock,
  MoreVert, VpnKey, Logout, Refresh, Link as LinkIcon,
  ViewList, ViewModule, Settings,
  AutoAwesome, FileDownload, FileUpload, Warning,
  Visibility, VisibilityOff, Folder, Label, Close,
  CheckCircle, RadioButtonUnchecked,
} from '@mui/icons-material';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { vaultApi, exportApi, twoFactorApi, authApi } from '../services/api';
import { getErrorMessage } from '../utils/error';
import * as XLSX from 'xlsx';
import { useAuthStore } from '../stores/authStore';
import { useVaultStore } from '../stores/vaultStore';
import { useToastStore } from '../stores/toastStore';
import { useOrgStore } from '../stores/orgStore';
import { FolderSidebar } from '../components/vault/FolderSidebar';
import { TagChips } from '../components/vault/TagChips';
import { TagInput } from '../components/vault/TagInput';
import { PasswordGenerator } from '../components/vault/PasswordGenerator';
import { PasswordStrengthIndicator } from '../components/vault/PasswordStrengthIndicator';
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
  vaultId: string | null;
  expiresAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export function VaultPage() {
  const [items, setItems] = useState<VaultItemRow[]>([]);
  // 未按文件夹/标签过滤时的总数，用于侧边栏"全部密码"计数
  const [totalItemCount, setTotalItemCount] = useState(0);
  const [loading, setLoading] = useState(true);
  // masterPassword 仅从 authStore 内存中获取（不持久化，刷新后需重新输入）
  const { logout: authLogout, masterPassword, setMasterPassword } = useAuthStore();
  const unlocked = !!masterPassword;
  const [unlockInput, setUnlockInput] = useState('');
  const [unlockLoading, setUnlockLoading] = useState(false);
  const [unlockError, setUnlockError] = useState('');
  const [selectedItem, setSelectedItem] = useState<VaultItemRow | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<VaultItemRow | null>(null);
  const [editForm, setEditForm] = useState({
    title: '', username: '', password: '', url: '', notes: '',
    tags: [] as string[], folderId: null as string | null, expiresAt: '' as string,
    vaultId: null as string | null,
  });
  const addToast = useToastStore((s) => s.addToast);
  const { myVaults, loadMyVaults } = useOrgStore();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const vaultIdFromUrl = searchParams.get('vaultId');
  const [selectedVaultId, setSelectedVaultId] = useState<string | null>(() => vaultIdFromUrl);
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [genAnchorEl, setGenAnchorEl] = useState<null | HTMLElement>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // 多选状态
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  // 批量操作对话框
  const [batchMoveDialogOpen, setBatchMoveDialogOpen] = useState(false);
  const [batchMoveFolderId, setBatchMoveFolderId] = useState<string | null>(null);
  const [batchMoveVaultDialogOpen, setBatchMoveVaultDialogOpen] = useState(false);
  const [batchMoveVaultId, setBatchMoveVaultId] = useState<string | null>(null);
  const [batchTagDialogOpen, setBatchTagDialogOpen] = useState(false);
  const [batchTagAction, setBatchTagAction] = useState<'add' | 'remove'>('add');
  const [batchTagInput, setBatchTagInput] = useState<string[]>([]);
  const [batchLoading, setBatchLoading] = useState(false);

  const [expiringItems, setExpiringItems] = useState<Array<{ id: string; expiresAt: string; daysLeft: number }>>([]);
  // 跟踪哪些密码项的密码是可见的，以及对应的自动隐藏定时器
  const [revealedItems, setRevealedItems] = useState<Set<string>>(new Set());
  const revealTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const clipboardTimeout = useSettingsStore((s) => s.clipboardTimeout);

  const {
    folders, selectedFolderId, selectedTag, searchQuery, viewMode,
    loadFolders, loadTags, setSearchQuery, setViewMode,
  } = useVaultStore();

  const refreshAll = useCallback(async (vaultId?: string | null) => {
    await Promise.all([loadFolders(vaultId), loadTags()]);
  }, [loadFolders, loadTags]);

  const refreshItems = useCallback(async () => {
    try {
      const params: Record<string, string> = { limit: '200' };
      if (selectedFolderId) params.folderId = selectedFolderId;
      if (selectedTag) params.tag = selectedTag;
      if (selectedVaultId) params.vaultId = selectedVaultId;
      if (masterPassword) params.masterPassword = masterPassword;

      console.info('[VaultPage] refreshItems() | folderId=%s | tag=%s | vaultId=%s | decrypt=%s', selectedFolderId ?? '-', selectedTag ?? '-', selectedVaultId ?? '-', !!masterPassword);
      const { data } = await vaultApi.list(params);
      const items = (data as { success: boolean; data: { items: VaultItemRow[] } }).data?.items ?? [];
      setItems(items);
      // 未按文件夹/标签过滤时，缓存总数
      if (!selectedFolderId && !selectedTag) {
        setTotalItemCount(items.length);
        console.info('[VaultPage] totalItemCount 已更新 | count=%d', items.length);
      } else {
        console.info('[VaultPage] 跳过 totalItemCount 更新（有过滤条件） | folderId=%s | tag=%s | items=%d', selectedFolderId ?? '-', selectedTag ?? '-', items.length);
      }
      console.info('[VaultPage] refreshItems() 完成 | items=%d | totalItemCount=%d', items.length, !selectedFolderId && !selectedTag ? items.length : -1);
    } catch (err) {
      console.error('[VaultPage] refreshItems 失败:', getErrorMessage(err));
      addToast(`加载密码项失败: ${getErrorMessage(err)}`, 'error');
    }
  }, [selectedFolderId, selectedTag, selectedVaultId, masterPassword]);

  const refreshExpiring = useCallback(async () => {
    try {
      const { data } = await vaultApi.getExpiring(30);
      const result = (data as { success: boolean; data: Array<{ id: string; expiresAt: string; daysLeft: number }> }).data;
      setExpiringItems(result);
      if (result.length > 0) {
        console.log('[VaultPage] 过期提醒: %d 个密码即将过期或已过期', result.length);
      }
    } catch (err) {
      console.warn('[VaultPage] 获取过期提醒失败:', getErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    if (unlocked) {
      setLoading(true);
      Promise.all([refreshAll(null), refreshItems(), refreshExpiring()]).finally(() => setLoading(false));
    }
  }, [unlocked]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (unlocked) {
      loadMyVaults().catch(() => {});
    }
  }, [unlocked, loadMyVaults]);

  // 切换密码库时重新加载文件夹
  useEffect(() => {
    if (unlocked) {
      const vaultIdForFolders = selectedVaultId || null;
      loadFolders(vaultIdForFolders);
    }
  }, [selectedVaultId, unlocked, loadFolders]);

  // 切换过滤条件时刷新密码项
  useEffect(() => {
    if (unlocked) {
      refreshItems();
    }
  }, [selectedFolderId, selectedTag, selectedVaultId, refreshItems, unlocked]);

  // 当前视图中密码项使用的 folderId 集合
  // undefined = 个人视图（显示全部文件夹），Set = 组织密码库视图（只显示匹配的文件夹）
  // 传递给 FolderSidebar 的 vaultId：null=个人视图，string=组织密码库
  const currentVaultId = selectedVaultId || null;

  // 前端搜索和标签过滤
  const filteredItems = useMemo(() => {
    let result = items;
    // 标签筛选（大小写不敏感，与搜索逻辑一致）
    if (selectedTag) {
      const tagLower = selectedTag.toLowerCase();
      result = result.filter((item) => item.tags?.some((t) => t.toLowerCase() === tagLower));
    }
    // 搜索过滤
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter((item) =>
        item.title.toLowerCase().includes(q) ||
        (item.username?.toLowerCase().includes(q)) ||
        (item.url?.toLowerCase().includes(q)) ||
        (item.tags?.some((t) => t.toLowerCase().includes(q)))
      );
    }
    return result;
  }, [items, searchQuery, selectedTag]);

  const handleCopy = (text: string, label: string) => {
    const timeoutMs = clipboardTimeout * 1000;
    const isPassword = label === '密码';
    navigator.clipboard.writeText(text).then(() => {
      addToast(isPassword
        ? `${label} 已复制，${clipboardTimeout}秒后自动清除剪贴板`
        : `${label} 已复制`);
      setTimeout(() => {
        navigator.clipboard.writeText('').catch(() => {});
        if (navigator.clipboard.write) {
          try {
            const emptyBlob = new Blob([''], { type: 'text/plain' });
            navigator.clipboard.write([new ClipboardItem({ 'text/plain': emptyBlob })]).catch(() => {});
          } catch { /* ClipboardItem 不可用 */ }
        }
        if (isPassword) {
          addToast('剪贴板已自动清除');
        }
      }, timeoutMs);
    }).catch((err) => {
      console.error('[Clipboard] 剪贴板写入失败:', err);
    });
  };

  /** 安排密码在超时后自动隐藏，并显示提示 */
  const scheduleHideReveal = (itemId: string) => {
    const timeoutMs = clipboardTimeout * 1000;
    // 清除已有的定时器
    const existing = revealTimers.current.get(itemId);
    if (existing) clearTimeout(existing);
    // 先设为可见
    setRevealedItems((prev) => new Set(prev).add(itemId));
    // 设置自动隐藏定时器
    const timer = setTimeout(() => {
      setRevealedItems((prev) => {
        const next = new Set(prev);
        next.delete(itemId);
        return next;
      });
      revealTimers.current.delete(itemId);
      addToast(`密码已自动隐藏（${clipboardTimeout}秒超时）`);
    }, timeoutMs);
    revealTimers.current.set(itemId, timer);
  };

  const toggleReveal = (itemId: string) => {
    const isCurrentlyRevealed = revealedItems.has(itemId);
    if (isCurrentlyRevealed) {
      // 手动隐藏
      setRevealedItems((prev) => {
        const next = new Set(prev);
        next.delete(itemId);
        return next;
      });
      const existing = revealTimers.current.get(itemId);
      if (existing) {
        clearTimeout(existing);
        revealTimers.current.delete(itemId);
      }
    } else {
      // 显示密码，并安排自动隐藏
      scheduleHideReveal(itemId);
      addToast(`密码已显示，${clipboardTimeout}秒后自动隐藏`);
    }
  };

  const handleViewItem = async (item: VaultItemRow) => {
    console.info('[VaultPage] handleViewItem() | itemId=%s', item.id);
    try {
      const { data } = await vaultApi.get(item.id, masterPassword!);
      const detail = (data as { success: boolean; data: VaultItemRow }).data;
      setSelectedItem(detail);
      setDialogOpen(true);
      console.info('[VaultPage] handleViewItem() 解密成功 | itemId=%s', item.id);
    } catch (err) {
      console.error('[VaultPage] handleViewItem() 解密失败 | itemId=%s | error=%s', item.id, getErrorMessage(err));
      addToast(`解密失败: ${getErrorMessage(err)}`, 'error');
    }
  };

  const handleCreate = () => {
    setEditingItem(null);
    setEditForm({
      title: '', username: '', password: '', url: '', notes: '',
      tags: [], folderId: selectedFolderId ?? null, expiresAt: '',
      vaultId: selectedVaultId,
    });
    setEditDialogOpen(true);
  };

  const handleEdit = (item: VaultItemRow) => {
    setEditingItem(item);
    setEditForm({
      title: item.title,
      username: item.username || '',
      password: item.password,
      url: item.url || '',
      notes: item.notes || '',
      tags: item.tags || [],
      folderId: item.folderId,
      vaultId: item.vaultId,
      expiresAt: item.expiresAt || '',
    });
    setDialogOpen(false);
    setEditDialogOpen(true);
  };

  const handleEditSave = async () => {
    try {
      console.info('[VaultPage] handleEditSave() | mode=%s | title=%s | tags=%s | vaultId=%s',
        editingItem ? 'update' : 'create', editForm.title, JSON.stringify(editForm.tags), editForm.vaultId ?? 'personal');
      if (editingItem) {
        // 编辑模式：调用 update API
        await vaultApi.update(editingItem.id, {
          masterPassword: masterPassword!,
          title: editForm.title,
          username: editForm.username || undefined,
          password: editForm.password,
          url: editForm.url || undefined,
          notes: editForm.notes || undefined,
          tags: editForm.tags.length > 0 ? editForm.tags : undefined,
          folderId: editForm.folderId,
          vaultId: editForm.vaultId,
        });
        addToast('密码项已更新');
      } else {
        // 创建模式：调用 create API
        await vaultApi.create({
          masterPassword: masterPassword!,
          title: editForm.title,
          username: editForm.username || undefined,
          password: editForm.password,
          url: editForm.url || undefined,
          notes: editForm.notes || undefined,
          tags: editForm.tags.length > 0 ? editForm.tags : undefined,
          folderId: editForm.folderId,
          vaultId: editForm.vaultId,
          expiresAt: editForm.expiresAt || null,
        });
        addToast('密码项已添加');
      }
      setEditDialogOpen(false);
      setEditingItem(null);
      await Promise.all([refreshAll(selectedVaultId), refreshItems()]);
    } catch (err) {
      console.error('[VaultPage] 保存失败 | error=%s', getErrorMessage(err));
      addToast(`${editingItem ? '更新' : '添加'}失败: ${getErrorMessage(err)}`, 'error');
    }
  };

  const handleDelete = async (id: string) => {
    console.info('[VaultPage] handleDelete() | itemId=%s', id);
    try {
      await vaultApi.delete(id);
      console.info('[VaultPage] 删除成功 | itemId=%s', id);
      addToast('密码项已删除');
      await Promise.all([refreshAll(selectedVaultId), refreshItems()]);
    } catch (err) {
      console.error('[VaultPage] 删除失败 | itemId=%s | error=%s', id, getErrorMessage(err));
      addToast(`删除失败: ${getErrorMessage(err)}`, 'error');
    }
  };

  // ─── 多选操作 ───

  const toggleMultiSelect = () => {
    setMultiSelectMode((prev) => !prev);
    setSelectedIds(new Set());
  };

  const toggleSelectItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredItems.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredItems.map((item) => item.id)));
    }
  };

  const exitMultiSelect = () => {
    setMultiSelectMode(false);
    setSelectedIds(new Set());
  };

  const handleBatchDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`确定删除选中的 ${selectedIds.size} 个密码项？此操作不可恢复。`)) return;
    setBatchLoading(true);
    try {
      const { data } = await vaultApi.batchDelete([...selectedIds]);
      const result = (data as { success: boolean; data: { deleted: number; failed: number; errors: string[] } }).data;
      addToast(`已删除 ${result.deleted} 个密码项${result.failed > 0 ? `，${result.failed} 个失败` : ''}`);
      exitMultiSelect();
      await Promise.all([refreshAll(selectedVaultId), refreshItems()]);
    } catch (err) {
      addToast(`批量删除失败: ${getErrorMessage(err)}`, 'error');
    } finally {
      setBatchLoading(false);
    }
  };

  const handleBatchMove = async () => {
    if (selectedIds.size === 0) return;
    setBatchLoading(true);
    try {
      const { data } = await vaultApi.batchMoveToFolder([...selectedIds], batchMoveFolderId);
      const result = (data as { success: boolean; data: { moved: number; failed: number; errors: string[] } }).data;
      addToast(`已移动 ${result.moved} 个密码项${result.failed > 0 ? `，${result.failed} 个失败` : ''}`);
      setBatchMoveDialogOpen(false);
      setBatchMoveFolderId(null);
      exitMultiSelect();
      await Promise.all([refreshAll(selectedVaultId), refreshItems()]);
    } catch (err) {
      addToast(`批量移动失败: ${getErrorMessage(err)}`, 'error');
    } finally {
      setBatchLoading(false);
    }
  };

  const handleBatchTags = async () => {
    if (selectedIds.size === 0 || batchTagInput.length === 0) return;
    setBatchLoading(true);
    try {
      const api = batchTagAction === 'add' ? vaultApi.batchAddTags : vaultApi.batchRemoveTags;
      const { data } = await api([...selectedIds], batchTagInput);
      const result = (data as { success: boolean; data: { updated: number; failed: number; errors: string[] } }).data;
      const actionText = batchTagAction === 'add' ? '添加' : '移除';
      addToast(`已${actionText}标签 ${result.updated} 个密码项${result.failed > 0 ? `，${result.failed} 个失败` : ''}`);
      setBatchTagDialogOpen(false);
      setBatchTagInput([]);
      exitMultiSelect();
      await Promise.all([refreshAll(selectedVaultId), refreshItems()]);
    } catch (err) {
      addToast(`批量标签操作失败: ${getErrorMessage(err)}`, 'error');
    } finally {
      setBatchLoading(false);
    }
  };

  const handleBatchMoveToVault = async () => {
    if (selectedIds.size === 0 || !masterPassword) return;
    setBatchLoading(true);
    try {
      const { data } = await vaultApi.batchMoveToVault([...selectedIds], batchMoveVaultId, masterPassword);
      const result = (data as { success: boolean; data: { moved: number; failed: number; errors: string[] } }).data;
      addToast(`已移动 ${result.moved} 个密码项到密码库${result.failed > 0 ? `，${result.failed} 个失败` : ''}`);
      setBatchMoveVaultDialogOpen(false);
      setBatchMoveVaultId(null);
      exitMultiSelect();
      await Promise.all([refreshAll(selectedVaultId), refreshItems()]);
    } catch (err) {
      addToast(`批量移动到密码库失败: ${getErrorMessage(err)}`, 'error');
    } finally {
      setBatchLoading(false);
    }
  };

  const handleBatchRestore = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`确定恢复选中的 ${selectedIds.size} 个密码项？`)) return;
    setBatchLoading(true);
    try {
      const { data } = await vaultApi.batchRestore([...selectedIds]);
      const result = (data as { success: boolean; data: { restored: number; failed: number; errors: string[] } }).data;
      addToast(`已恢复 ${result.restored} 个密码项${result.failed > 0 ? `，${result.failed} 个失败` : ''}`);
      exitMultiSelect();
      await Promise.all([refreshAll(selectedVaultId), refreshItems()]);
    } catch (err) {
      addToast(`批量恢复失败: ${getErrorMessage(err)}`, 'error');
    } finally {
      setBatchLoading(false);
    }
  };

  /** 解锁保险库 - 先服务端验证主密码 */
  const handleUnlock = async () => {
    if (!unlockInput) return;
    setUnlockLoading(true);
    setUnlockError('');
    console.log('[VaultPage] 开始验证主密码');
    try {
      const { data, status } = await authApi.verifyMasterPassword(unlockInput);
      console.log('[VaultPage] 验证响应:', { status, success: (data as { success: boolean }).success });
      const result = (data as { success: boolean; data: { valid: boolean } }).data;
      if (result.valid) {
        console.log('[VaultPage] 主密码验证通过，解锁保险库');
        setMasterPassword(unlockInput);
      } else {
        console.warn('[VaultPage] 主密码验证失败：密码不正确');
        setUnlockError('主密码不正确');
      }
    } catch (err) {
      console.error('[VaultPage] 主密码验证请求失败:', getErrorMessage(err));
      setUnlockError(getErrorMessage(err));
    } finally {
      setUnlockLoading(false);
    }
  };

  const handleLogout = () => {
    authLogout();
    navigate('/login');
  };

  const fileInputRef = useRef<HTMLInputElement>(null);

  // 导出格式选择状态
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<'json' | 'xlsx'>('json');
  const [exportPlaintext, setExportPlaintext] = useState(false);
  const [export2faCode, setExport2faCode] = useState('');
  const [export2faVerified, setExport2faVerified] = useState(false);
  const [export2faStatus, setExport2faStatus] = useState<{ enabled: boolean } | null>(null);

  /** 打开导出对话框 */
  const handleExportClick = async () => {
    setAnchorEl(null);
    setExportPlaintext(false);
    setExport2faCode('');
    setExport2faVerified(false);
    setExportFormat('json');
    // 检查 2FA 状态
    try {
      const { data } = await twoFactorApi.getStatus();
      const status = (data as { success: boolean; data: { enabled: boolean; hasBackupCodes: boolean } }).data;
      setExport2faStatus(status);
    } catch (err) {
      console.warn('[VaultPage] 获取2FA状态失败:', getErrorMessage(err));
      setExport2faStatus(null);
    }
    setExportDialogOpen(true);
  };

  /** 验证 2FA 以允许明文导出 */
  const handleExport2faVerify = async () => {
    try {
      await twoFactorApi.verify(export2faCode);
      setExport2faVerified(true);
      addToast('2FA 验证通过，可以明文导出');
    } catch (err) {
      addToast(`2FA 验证失败: ${getErrorMessage(err)}`, 'error');
    }
  };

  /** 执行导出 */
  const handleExportConfirm = async () => {
    try {
      console.log('[VaultPage] 开始导出数据, format=%s, plaintext=%s, vaultId=%s', exportFormat, exportPlaintext, selectedVaultId ?? '个人');
      const { data } = await exportApi.export(masterPassword!, selectedVaultId || undefined, exportFormat === 'xlsx' ? true : exportPlaintext);
      const exportData = (data as { success: boolean; data: object }).data;

      if (exportFormat === 'xlsx') {
        // Excel 格式导出
        const ed = exportData as {
          version?: number;
          encrypted?: boolean;
          folders?: Array<{ name: string }>;
          items?: Array<{ title: string; username?: string; password: string; url?: string; notes?: string; tags?: string[]; folderName?: string | null }>;
        };

        // 如果需要明文导出但 2FA 未验证，拒绝
        if (exportPlaintext && !export2faVerified) {
          addToast('明文导出需要先通过 2FA 验证', 'warning');
          return;
        }

        // 解密数据用于 Excel（如果是加密格式）
        const rows: string[][] = [];
        if (ed.items) {
          for (const item of ed.items) {
            rows.push([
              item.title,
              item.username ?? '',
              item.password,
              item.url ?? '',
              item.notes ?? '',
              item.tags?.join(',') ?? '',
              item.folderName ?? '',
            ]);
          }
        }

        const headers = ['标题', '用户名', '密码', '网址', '备注', '标签', '文件夹'];
        const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
        ws['!cols'] = [
          { wch: 20 }, { wch: 25 }, { wch: 20 }, { wch: 30 }, { wch: 20 }, { wch: 18 }, { wch: 15 },
        ];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, '密码项');
        XLSX.writeFile(wb, `arcane-export-${new Date().toISOString().slice(0, 10)}.xlsx`);
      } else {
        // JSON 格式导出
        const blob = new Blob([JSON.stringify(exportData, null, 2)], {
          type: 'application/json',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `arcane-export-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
      }

      console.log('[VaultPage] 导出成功');
      setExportDialogOpen(false);
      addToast(exportPlaintext ? '数据已明文导出，请妥善保管！' : '数据已加密导出');
    } catch (err) {
      console.error('[VaultPage] 导出失败:', getErrorMessage(err));
      addToast(`导出失败: ${getErrorMessage(err)}`, 'error');
    }
  };

  const handleImportClick = () => {
    setAnchorEl(null);
    fileInputRef.current?.click();
  };

  /** 下载 Excel 导入模板 */
  const handleDownloadTemplate = () => {
    setAnchorEl(null);
    const headers = ['标题', '用户名', '密码', '网址', '备注', '标签(逗号分隔)', '文件夹'];
    const example = ['GitHub', 'user@example.com', 'MyP@ssw0rd', 'https://github.com', '工作账号', '工作,开发', '开发工具'];
    const ws = XLSX.utils.aoa_to_sheet([headers, example]);
    // 设置列宽
    ws['!cols'] = [
      { wch: 20 }, { wch: 25 }, { wch: 20 }, { wch: 30 }, { wch: 20 }, { wch: 18 }, { wch: 15 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '密码项');
    XLSX.writeFile(wb, 'arcane-import-template.xlsx');
    addToast('模板已下载，请按格式填写后导入');
  };

  /** 解析 Excel 文件为导入数据 */
  const parseExcelFile = (text: ArrayBuffer): { folders: Set<string>; items: Array<{ title: string; username?: string; password: string; url?: string; notes?: string; tags?: string[]; folderName?: string | null }> } => {
    const wb = XLSX.read(text, { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, string>>(ws);

    const folderSet = new Set<string>();
    const items: Array<{ title: string; username?: string; password: string; url?: string; notes?: string; tags?: string[]; folderName?: string | null }> = [];

    for (const row of rows) {
      const title = row['标题']?.trim();
      const password = row['密码']?.trim();
      if (!title || !password) continue;

      const folderName = row['文件夹']?.trim() || null;
      if (folderName) folderSet.add(folderName);

      items.push({
        title,
        username: row['用户名']?.trim() || undefined,
        password,
        url: row['网址']?.trim() || undefined,
        notes: row['备注']?.trim() || undefined,
        tags: row['标签(逗号分隔)']?.split(/[,，]/).map((t) => t.trim()).filter(Boolean) || undefined,
        folderName,
      });
    }

    return { folders: folderSet, items };
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      console.log('[VaultPage] 开始导入数据, 文件=%s 大小=%d', file.name, file.size);
      let importData: object;

      if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) {
        // Excel 格式导入
        const buffer = await file.arrayBuffer();
        const parsed = parseExcelFile(buffer);
        importData = {
          version: 1,
          folders: Array.from(parsed.folders).map((name) => ({ name })),
          items: parsed.items,
        };
      } else {
        // JSON 格式导入
        const text = await file.text();
        importData = JSON.parse(text);
      }

      const { data } = await exportApi.import(masterPassword!, importData, selectedVaultId || undefined);
      const result = (data as { success: boolean; data: { foldersImported: number; itemsImported: number; itemsUpdated: number; itemsSkipped: number } }).data;

      console.log('[VaultPage] 导入完成: %d 文件夹, %d 新增, %d 更新, %d 跳过',
        result.foldersImported, result.itemsImported, result.itemsUpdated, result.itemsSkipped);
      const parts: string[] = [];
      if (result.foldersImported > 0) parts.push(`${result.foldersImported} 个文件夹`);
      if (result.itemsImported > 0) parts.push(`${result.itemsImported} 个新增密码`);
      if (result.itemsUpdated > 0) parts.push(`${result.itemsUpdated} 个已更新`);
      if (result.itemsSkipped > 0) parts.push(`${result.itemsSkipped} 个跳过`);
      addToast(parts.length > 0 ? `导入完成：${parts.join('，')}` : '没有需要导入的数据');

      await Promise.all([refreshAll(selectedVaultId), refreshItems()]);
    } catch (err) {
      console.error('[VaultPage] 导入失败:', getErrorMessage(err));
      const msg = getErrorMessage(err);
      if (msg.includes('ORG_EXPORT_CANNOT_IMPORT_TO_PERSONAL') || msg.includes('组织密码库导出的数据不能导入到个人密码库')) {
        addToast('组织密码库导出的数据不能导入到个人密码库，请切换到对应的组织密码库后导入', 'error');
      } else {
        addToast(`导入失败: ${msg}`, 'error');
      }
    }

    // 重置 input 以便同一文件可再次选择
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // 当前选中的名称
  const currentFolderName = selectedFolderId
    ? folders.find((f) => f.id === selectedFolderId)?.name ?? '文件夹'
    : selectedVaultId
      ? myVaults.find((v) => v.id === selectedVaultId)?.name ?? '密码库'
      : '个人密码';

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
              value={unlockInput}
              onChange={(e) => { setUnlockInput(e.target.value); setUnlockError(''); }}
              autoComplete="off"
              autoFocus
              sx={{ mb: 2 }}
              error={!!unlockError}
              helperText={unlockError}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && unlockInput && !unlockLoading) {
                  handleUnlock();
                }
              }}
            />
            <Button
              fullWidth variant="contained" size="large"
              disabled={!unlockInput || unlockLoading}
              onClick={handleUnlock}
              sx={{ borderRadius: 2, textTransform: 'none' }}
            >
              {unlockLoading ? <CircularProgress size={24} color="inherit" /> : '解锁'}
            </Button>
          </CardContent>
        </Card>
      </Box>
    );
  }

  return (
    <Box sx={{ display: 'flex', gap: 3, height: '100%' }}>
      {/* 左侧栏：密码库选择 + 文件夹 */}
      <Box sx={{ width: 240, flexShrink: 0 }}>
        {/* 密码库选择器 */}
        <Box sx={{ mb: 2 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, px: 1, py: 1.5 }}>
            <VpnKey fontSize="small" sx={{ color: 'text.secondary' }} />
            <Typography variant="subtitle2" fontWeight={600} color="text.secondary">
              密码库
            </Typography>
          </Box>
          <List dense disablePadding>
            {/* 个人密码 */}
            <ListItemButton
              selected={selectedVaultId === null}
              onClick={() => setSelectedVaultId(null)}
              sx={{ borderRadius: 2, mx: 0.5, mb: 0.5 }}
            >
              <ListItemIcon sx={{ minWidth: 36 }}>
                <VpnKey fontSize="small" color={selectedVaultId === null ? 'primary' : 'action'} />
              </ListItemIcon>
              <ListItemText
                primary="个人密码"
                primaryTypographyProps={{ fontSize: 14 }}
              />
            </ListItemButton>
            {/* 组织密码库分组 */}
            {(() => {
              const orgVaults = myVaults.filter((v) => v.orgId);
              const personalVaults = myVaults.filter((v) => !v.orgId);
              return (
                <>
                  {personalVaults.length > 0 && (
                    <Box sx={{ mt: 1 }}>
                      <Typography variant="caption" color="text.secondary" sx={{ px: 2 }}>个人密码库</Typography>
                      {personalVaults.map((vault) => (
                        <ListItemButton
                          key={vault.id}
                          selected={selectedVaultId === vault.id}
                          onClick={() => setSelectedVaultId(vault.id)}
                          sx={{ borderRadius: 2, mx: 0.5, mb: 0.5 }}
                        >
                          <ListItemIcon sx={{ minWidth: 36 }}>
                            <VpnKey fontSize="small" color={selectedVaultId === vault.id ? 'primary' : 'action'} />
                          </ListItemIcon>
                          <ListItemText
                            primary={vault.name}
                            primaryTypographyProps={{ fontSize: 14, noWrap: true }}
                          />
                        </ListItemButton>
                      ))}
                    </Box>
                  )}
                  {orgVaults.length > 0 && (
                    <Box sx={{ mt: 1 }}>
                      <Typography variant="caption" color="text.secondary" sx={{ px: 2 }}>组织密码库</Typography>
                      {orgVaults.map((vault) => (
                        <ListItemButton
                          key={vault.id}
                          selected={selectedVaultId === vault.id}
                          onClick={() => setSelectedVaultId(vault.id)}
                          sx={{ borderRadius: 2, mx: 0.5, mb: 0.5 }}
                        >
                          <ListItemIcon sx={{ minWidth: 36 }}>
                            <VpnKey fontSize="small" color={selectedVaultId === vault.id ? 'primary' : 'action'} />
                          </ListItemIcon>
                          <ListItemText
                            primary={vault.name}
                            primaryTypographyProps={{ fontSize: 14, noWrap: true }}
                          />
                        </ListItemButton>
                      ))}
                    </Box>
                  )}
                </>
              );
            })()}
          </List>
        </Box>
        <FolderSidebar totalCount={totalItemCount} currentVaultId={currentVaultId} />
      </Box>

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

          <Tooltip title={multiSelectMode ? '退出多选' : '多选模式'}>
            <IconButton
              size="small"
              color={multiSelectMode ? 'primary' : 'default'}
              onClick={toggleMultiSelect}
            >
              {multiSelectMode ? <Close /> : <CheckCircle />}
            </IconButton>
          </Tooltip>

          <IconButton onClick={(e) => setAnchorEl(e.currentTarget)} size="small">
            <MoreVert />
          </IconButton>
          <Menu anchorEl={anchorEl} open={Boolean(anchorEl)}
            onClose={() => setAnchorEl(null)}>
            <MenuItem onClick={() => { setAnchorEl(null); Promise.all([refreshAll(selectedVaultId), refreshItems()]); }}>
              <Refresh sx={{ mr: 1 }} /> 刷新
            </MenuItem>
            <Divider />
            <MenuItem onClick={handleExportClick}>
              <FileDownload sx={{ mr: 1 }} /> 导出数据
            </MenuItem>
            <MenuItem onClick={handleImportClick}>
              <FileUpload sx={{ mr: 1 }} /> 导入数据
            </MenuItem>
            <MenuItem onClick={handleDownloadTemplate}>
              <FileDownload sx={{ mr: 1 }} /> 下载导入模板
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

        {/* 多选操作工具栏 */}
        {multiSelectMode && (
          <Fade in={multiSelectMode}>
            <Box sx={{
              display: 'flex', alignItems: 'center', gap: 1, mt: 1, mb: 1,
              p: 1.5, borderRadius: 2, bgcolor: 'primary.main', color: 'primary.contrastText',
            }}>
              <Checkbox
                checked={selectedIds.size === filteredItems.length && filteredItems.length > 0}
                indeterminate={selectedIds.size > 0 && selectedIds.size < filteredItems.length}
                onChange={toggleSelectAll}
                sx={{ color: 'primary.contrastText', '&.Mui-checked': { color: 'primary.contrastText' } }}
              />
              <Typography variant="body2" sx={{ fontWeight: 600, mr: 1 }}>
                已选 {selectedIds.size} / {filteredItems.length} 项
              </Typography>
              <Button
                size="small" variant="outlined" startIcon={<Folder />}
                disabled={selectedIds.size === 0}
                onClick={() => { setBatchMoveFolderId(null); setBatchMoveDialogOpen(true); }}
                sx={{ color: 'primary.contrastText', borderColor: 'primary.contrastText', '&:hover': { borderColor: 'primary.contrastText', bgcolor: 'rgba(255,255,255,0.1)' } }}
              >
                文件夹
              </Button>
              <Button
                size="small" variant="outlined" startIcon={<VpnKey />}
                disabled={selectedIds.size === 0}
                onClick={() => { setBatchMoveVaultId(null); setBatchMoveVaultDialogOpen(true); }}
                sx={{ color: 'primary.contrastText', borderColor: 'primary.contrastText', '&:hover': { borderColor: 'primary.contrastText', bgcolor: 'rgba(255,255,255,0.1)' } }}
              >
                密码库
              </Button>
              <Button
                size="small" variant="outlined" startIcon={<Label />}
                disabled={selectedIds.size === 0}
                onClick={() => { setBatchTagAction('add'); setBatchTagInput([]); setBatchTagDialogOpen(true); }}
                sx={{ color: 'primary.contrastText', borderColor: 'primary.contrastText', '&:hover': { borderColor: 'primary.contrastText', bgcolor: 'rgba(255,255,255,0.1)' } }}
              >
                加标签
              </Button>
              <Button
                size="small" variant="outlined" startIcon={<Label />}
                disabled={selectedIds.size === 0}
                onClick={() => { setBatchTagAction('remove'); setBatchTagInput([]); setBatchTagDialogOpen(true); }}
                sx={{ color: 'primary.contrastText', borderColor: 'primary.contrastText', '&:hover': { borderColor: 'primary.contrastText', bgcolor: 'rgba(255,255,255,0.1)' } }}
              >
                去标签
              </Button>
              <Button
                size="small" variant="outlined" startIcon={<AutoAwesome />}
                disabled={selectedIds.size === 0 || batchLoading}
                onClick={handleBatchRestore}
                sx={{ color: 'primary.contrastText', borderColor: 'primary.contrastText', '&:hover': { borderColor: 'primary.contrastText', bgcolor: 'rgba(255,255,255,0.1)' } }}
              >
                恢复
              </Button>
              <Button
                size="small" variant="outlined" startIcon={<Delete />}
                disabled={selectedIds.size === 0 || batchLoading}
                onClick={handleBatchDelete}
                sx={{ color: 'error.contrastText', borderColor: 'error.main', '&:hover': { borderColor: 'error.main', bgcolor: 'rgba(255,255,255,0.1)' } }}
              >
                删除
              </Button>
              <Box sx={{ flexGrow: 1 }} />
              <Button size="small" onClick={exitMultiSelect}
                sx={{ color: 'primary.contrastText' }}>
                取消
              </Button>
            </Box>
          </Fade>
        )}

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
                          {!multiSelectMode && (
                            <>
                              <Tooltip title={revealedItems.has(item.id) ? '隐藏密码' : '显示密码'}>
                                <IconButton onClick={() => toggleReveal(item.id)}>
                                  {revealedItems.has(item.id) ? <VisibilityOff /> : <Visibility />}
                                </IconButton>
                              </Tooltip>
                              <Tooltip title="复制密码">
                                <IconButton onClick={() => handleCopy(item.password, '密码')}>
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
                            </>
                          )}
                        </Box>
                      }
                    >
                      {multiSelectMode && (
                        <Checkbox
                          checked={selectedIds.has(item.id)}
                          onChange={() => toggleSelectItem(item.id)}
                          onClick={(e) => e.stopPropagation()}
                        />
                      )}
                      <ListItemButton
                        onClick={() => multiSelectMode ? toggleSelectItem(item.id) : handleViewItem(item)}
                        sx={{ borderRadius: 2 }}
                      >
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
                <Card key={item.id}
                  sx={{
                    borderRadius: 3, cursor: 'pointer',
                    border: multiSelectMode && selectedIds.has(item.id) ? '2px solid' : '2px solid transparent',
                    borderColor: multiSelectMode && selectedIds.has(item.id) ? 'primary.main' : 'transparent',
                  }}
                  onClick={() => multiSelectMode ? toggleSelectItem(item.id) : handleViewItem(item)}>
                  <CardContent sx={{ pb: 1, '&:last-child': { pb: 1 } }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                      {multiSelectMode && (
                        <Checkbox
                          checked={selectedIds.has(item.id)}
                          onChange={() => toggleSelectItem(item.id)}
                          onClick={(e) => e.stopPropagation()}
                          size="small"
                        />
                      )}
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
                  {!multiSelectMode && (
                    <Box sx={{ display: 'flex', justifyContent: 'flex-end', px: 1, pb: 1 }}>
                      <Tooltip title={revealedItems.has(item.id) ? '隐藏密码' : '显示密码'}>
                        <IconButton size="small" onClick={(e) => { e.stopPropagation(); toggleReveal(item.id); }}>
                          {revealedItems.has(item.id) ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="复制密码">
                        <IconButton size="small" onClick={(e) => { e.stopPropagation(); handleCopy(item.password, '密码'); }}>
                          <ContentCopy fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="删除">
                        <IconButton size="small" onClick={(e) => { e.stopPropagation(); handleDelete(item.id); }}>
                          <Delete fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Box>
                  )}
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
                      <IconButton onClick={() => selectedItem && handleCopy(selectedItem.password, '密码')}>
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
          {selectedItem && (
            <>
              <Button startIcon={<Edit />} onClick={() => handleEdit(selectedItem)}
                sx={{ textTransform: 'none' }}>
                编辑
              </Button>
            </>
          )}
          <Button onClick={() => setDialogOpen(false)} sx={{ ml: 'auto' }}>关闭</Button>
        </DialogActions>
      </Dialog>

      {/* 添加/编辑密码对话框 */}
      <Dialog open={editDialogOpen} onClose={() => { setEditDialogOpen(false); setEditingItem(null); }} maxWidth="sm" fullWidth>
        <DialogTitle>{editingItem ? '编辑密码项' : '添加密码项'}</DialogTitle>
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
                {folders
                  .filter((f) => selectedVaultId ? f.vaultId === selectedVaultId : !f.vaultId)
                  .map((f) => (
                    <MuiMenuItem key={f.id} value={f.id}>{f.name}</MuiMenuItem>
                  ))}
              </Select>
            </FormControl>

            {/* 标签输入 */}
            <TagInput
              value={editForm.tags}
              onChange={(tags) => {
                console.info('[VaultPage] 标签变更: %s', JSON.stringify(tags));
                setEditForm({ ...editForm, tags });
              }}
              label="标签"
            />

            {/* 密码库选择 */}
            {myVaults.length > 0 && (
              <FormControl size="small" fullWidth>
                <InputLabel>密码库</InputLabel>
                <Select
                  value={editForm.vaultId ?? ''}
                  label="密码库"
                  onChange={(e) => setEditForm({ ...editForm, vaultId: e.target.value || null })}
                >
                  <MuiMenuItem value="">个人（默认）</MuiMenuItem>
                  {myVaults.map((v) => (
                    <MuiMenuItem key={v.id} value={v.id}>{v.name}</MuiMenuItem>
                  ))}
                </Select>
              </FormControl>
            )}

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
        accept=".json,.xlsx,.xls"
        hidden
        onChange={handleImportFile}
      />

      {/* 导出对话框 */}
      <Dialog open={exportDialogOpen} onClose={() => setExportDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>导出数据</DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 1 }}>
            {/* 格式选择 */}
            <Typography variant="subtitle2" sx={{ mb: 1 }}>导出格式</Typography>
            <Box sx={{ display: 'flex', gap: 2, mb: 3 }}>
              <Button
                variant={exportFormat === 'json' ? 'contained' : 'outlined'}
                onClick={() => setExportFormat('json')}
                sx={{ textTransform: 'none' }}
              >
                JSON（加密）
              </Button>
              <Button
                variant={exportFormat === 'xlsx' ? 'contained' : 'outlined'}
                onClick={() => setExportFormat('xlsx')}
                sx={{ textTransform: 'none' }}
              >
                Excel
              </Button>
            </Box>

            {exportFormat === 'json' && (
              <Alert severity="info" sx={{ mb: 2 }}>
                JSON 格式导出的数据是加密的，需要主密码才能导入恢复。
              </Alert>
            )}

            {exportFormat === 'xlsx' && (
              <>
                <Alert severity="info" sx={{ mb: 2 }}>
                  Excel 格式始终以明文导出密码，请妥善保管导出文件。
                </Alert>
                {export2faStatus?.enabled ? (
                  <>
                    {!export2faVerified ? (
                      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                        <TextField
                          label="2FA 验证码"
                          value={export2faCode}
                          onChange={(e) => setExport2faCode(e.target.value)}
                          size="small"
                          sx={{ width: 150 }}
                          inputProps={{ maxLength: 6 }}
                        />
                        <Button
                          variant="contained"
                          onClick={handleExport2faVerify}
                          disabled={export2faCode.length !== 6}
                          sx={{ textTransform: 'none' }}
                        >
                          验证
                        </Button>
                      </Box>
                    ) : (
                      <Alert severity="success">2FA 验证已通过，可以导出。</Alert>
                    )}
                  </>
                ) : (
                  <Alert severity="error">
                    Excel 导出需要启用双因素认证 (2FA)。请先在设置页面启用 2FA。
                  </Alert>
                )}
              </>
            )}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setExportDialogOpen(false)} sx={{ textTransform: 'none' }}>取消</Button>
          <Button
            variant="contained"
            onClick={handleExportConfirm}
            disabled={exportFormat === 'xlsx' && !export2faVerified}
            sx={{ textTransform: 'none' }}
          >
            导出
          </Button>
        </DialogActions>
      </Dialog>

      {/* 批量移动到文件夹对话框 */}
      <Dialog open={batchMoveDialogOpen} onClose={() => setBatchMoveDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>移动到文件夹</DialogTitle>
        <DialogContent>
          <FormControl size="small" fullWidth sx={{ mt: 1 }}>
            <InputLabel>目标文件夹</InputLabel>
            <Select
              value={batchMoveFolderId ?? ''}
              label="目标文件夹"
              onChange={(e) => setBatchMoveFolderId(e.target.value || null)}
            >
              <MuiMenuItem value="">未分类</MuiMenuItem>
              {folders
                .filter((f) => selectedVaultId ? f.vaultId === selectedVaultId : !f.vaultId)
                .map((f) => (
                  <MuiMenuItem key={f.id} value={f.id}>{f.name}</MuiMenuItem>
                ))}
            </Select>
          </FormControl>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            将把选中的 {selectedIds.size} 个密码项移动到此文件夹
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setBatchMoveDialogOpen(false)}>取消</Button>
          <Button variant="contained" onClick={handleBatchMove} disabled={batchLoading}>
            移动
          </Button>
        </DialogActions>
      </Dialog>

      {/* 批量移动到密码库对话框 */}
      <Dialog open={batchMoveVaultDialogOpen} onClose={() => setBatchMoveVaultDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>移动到密码库</DialogTitle>
        <DialogContent>
          <Alert severity="warning" sx={{ mb: 2 }}>
            移动到不同密码库需要重新加密数据，请确保主密码正确。
          </Alert>
          <FormControl size="small" fullWidth sx={{ mt: 1 }}>
            <InputLabel>目标密码库</InputLabel>
            <Select
              value={batchMoveVaultId ?? ''}
              label="目标密码库"
              onChange={(e) => setBatchMoveVaultId(e.target.value || null)}
            >
              <MuiMenuItem value="">个人密码库</MuiMenuItem>
              {myVaults.map((v) => (
                <MuiMenuItem key={v.id} value={v.id}>{v.name}</MuiMenuItem>
              ))}
            </Select>
          </FormControl>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            将把选中的 {selectedIds.size} 个密码项移动到此密码库
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setBatchMoveVaultDialogOpen(false)}>取消</Button>
          <Button variant="contained" onClick={handleBatchMoveToVault} disabled={batchLoading}>
            移动
          </Button>
        </DialogActions>
      </Dialog>

      {/* 批量标签操作对话框 */}
      <Dialog open={batchTagDialogOpen} onClose={() => setBatchTagDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>{batchTagAction === 'add' ? '添加标签' : '移除标签'}</DialogTitle>
        <DialogContent>
          <TagInput
            value={batchTagInput}
            onChange={setBatchTagInput}
            label={batchTagAction === 'add' ? '要添加的标签' : '要移除的标签'}
          />
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            将对选中的 {selectedIds.size} 个密码项{batchTagAction === 'add' ? '添加' : '移除'}以上标签
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setBatchTagDialogOpen(false)}>取消</Button>
          <Button variant="contained" onClick={handleBatchTags} disabled={batchLoading || batchTagInput.length === 0}>
            {batchTagAction === 'add' ? '添加' : '移除'}
          </Button>
        </DialogActions>
      </Dialog>

    </Box>
  );
}