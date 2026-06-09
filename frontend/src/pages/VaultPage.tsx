import { useState, useEffect, useCallback } from 'react';
import {
  Box, Card, CardContent, Typography, TextField, Button,
  IconButton, Dialog, DialogTitle, DialogContent, DialogActions,
  List, ListItem, ListItemButton, ListItemText, ListItemIcon,
  InputAdornment, Tooltip, Snackbar, Alert, CircularProgress,
  Menu, MenuItem, Divider,
} from '@mui/material';
import {
  Add, Search, ContentCopy, Delete, Edit, Lock,
  MoreVert, VpnKey, Logout, Refresh, Link as LinkIcon,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { vaultApi } from '../services/api';
import { useAuthStore } from '../stores/authStore';

interface VaultItemRow {
  id: string;
  title: string;
  username?: string;
  password: string;
  url?: string;
  notes?: string;
  tags: string[];
  createdAt: string;
}

export function VaultPage() {
  const [items, setItems] = useState<VaultItemRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [masterPassword, setMasterPassword] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [selectedItem, setSelectedItem] = useState<VaultItemRow | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    title: '', username: '', password: '', url: '', notes: '',
  });
  const [toast, setToast] = useState({ open: false, message: '' });
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const { logout } = useAuthStore();
  const navigate = useNavigate();

  const loadItems = useCallback(async () => {
    try {
      const { data } = await vaultApi.list({ limit: 100 });
      setItems(data.data.items || []);
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    if (unlocked) {
      setLoading(true);
      loadItems().finally(() => setLoading(false));
    }
  }, [unlocked, loadItems]);

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setToast({ open: true, message: `${label} 已复制` });
      setTimeout(() => navigator.clipboard.writeText(''), 30000);
    });
  };

  const handleViewItem = async (item: VaultItemRow) => {
    try {
      const { data } = await vaultApi.get(item.id, masterPassword);
      setSelectedItem(data.data);
      setDialogOpen(true);
    } catch {
      setToast({ open: true, message: '解密失败，主密码可能不正确' });
    }
  };

  const handleCreate = () => {
    setEditForm({ title: '', username: '', password: '', url: '', notes: '' });
    setEditDialogOpen(true);
  };

  const handleEditSave = async () => {
    try {
      await vaultApi.create({
        masterPassword,
        title: editForm.title,
        username: editForm.username || undefined,
        password: editForm.password,
        url: editForm.url || undefined,
        notes: editForm.notes || undefined,
      });
      setEditDialogOpen(false);
      setToast({ open: true, message: '密码项已添加' });
      await loadItems();
    } catch {
      setToast({ open: true, message: '添加失败' });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await vaultApi.delete(id);
      setToast({ open: true, message: '密码项已删除' });
      await loadItems();
    } catch {
      setToast({ open: true, message: '删除失败' });
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    logout();
    navigate('/login');
  };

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
              value={masterPassword}
              onChange={(e) => setMasterPassword(e.target.value)}
              autoComplete="off"
              autoFocus
              sx={{ mb: 2 }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && masterPassword) setUnlocked(true);
              }}
            />
            <Button
              fullWidth variant="contained" size="large"
              disabled={!masterPassword}
              onClick={() => setUnlocked(true)}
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
    <Box>
      {/* 顶部操作栏 */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 3 }}>
        <TextField
          placeholder="搜索密码项..."
          size="small"
          sx={{ flexGrow: 1, maxWidth: 400 }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start"><Search /></InputAdornment>
            ),
          }}
        />
        <Box sx={{ flexGrow: 1 }} />
        <Button variant="contained" startIcon={<Add />} onClick={handleCreate}
          sx={{ borderRadius: 2, textTransform: 'none' }}>
          添加密码
        </Button>
        <IconButton onClick={(e) => setAnchorEl(e.currentTarget)}>
          <MoreVert />
        </IconButton>
        <Menu anchorEl={anchorEl} open={Boolean(anchorEl)}
          onClose={() => setAnchorEl(null)}>
          <MenuItem onClick={() => { setAnchorEl(null); loadItems(); }}>
            <Refresh sx={{ mr: 1 }} /> 刷新
          </MenuItem>
          <Divider />
          <MenuItem onClick={() => { setAnchorEl(null); handleLogout(); }}>
            <Logout sx={{ mr: 1 }} /> 退出
          </MenuItem>
        </Menu>
      </Box>

      {/* 密码列表 */}
      {loading ? (
        <Box sx={{ textAlign: 'center', py: 4 }}>
          <CircularProgress />
        </Box>
      ) : items.length === 0 ? (
        <Card sx={{ borderRadius: 4, textAlign: 'center', py: 6 }}>
          <CardContent>
            <Lock sx={{ fontSize: 48, color: 'text.disabled', mb: 2 }} />
            <Typography variant="h6" color="text.secondary">
              保险库为空
            </Typography>
            <Typography variant="body2" color="text.disabled" sx={{ mb: 3 }}>
              点击"添加密码"保存你的第一个密码
            </Typography>
            <Button variant="outlined" startIcon={<Add />} onClick={handleCreate}
              sx={{ borderRadius: 2, textTransform: 'none' }}>
              添加密码
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card sx={{ borderRadius: 4 }}>
          <List disablePadding>
            {items.map((item, idx) => (
              <Box key={item.id}>
                {idx > 0 && <Divider />}
                <ListItem
                  secondaryAction={
                    <Box sx={{ display: 'flex', gap: 0.5 }}>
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
                        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                          {item.username && (
                            <Typography variant="caption">{item.username}</Typography>
                          )}
                          {item.url && (
                            <Typography variant="caption" color="text.disabled">
                              {item.url}
                            </Typography>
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
      )}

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
              <TextField label="密码" value={selectedItem.password} fullWidth type="text"
                InputProps={{
                  readOnly: true,
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton onClick={() => handleCopy(selectedItem.password, '密码')}>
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
              onChange={(e) => setEditForm({ ...editForm, password: e.target.value })} />
            <TextField label="网址" value={editForm.url}
              onChange={(e) => setEditForm({ ...editForm, url: e.target.value })} />
            <TextField label="备注" value={editForm.notes} multiline rows={2}
              onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} />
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

      {/* Toast 提示 */}
      <Snackbar open={toast.open} autoHideDuration={3000}
        onClose={() => setToast({ ...toast, open: false })}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity="success" variant="filled">{toast.message}</Alert>
      </Snackbar>
    </Box>
  );
}