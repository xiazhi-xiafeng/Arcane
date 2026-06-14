import { useState, useMemo } from 'react';
import {
  Box, List, ListItemButton, ListItemIcon, ListItemText,
  Typography, IconButton, Dialog, DialogTitle, DialogContent,
  DialogActions, TextField, Button, Tooltip, Collapse,
  CircularProgress, Divider,
} from '@mui/material';
import {
  Folder, FolderOpen, Add, Delete, Edit,
  Inventory2, KeyboardArrowDown, KeyboardArrowRight,
} from '@mui/icons-material';
import { useVaultStore, type FolderData } from '../../stores/vaultStore';

interface FolderSidebarProps {
  totalCount?: number;
  /** 当前密码库 ID。undefined=个人视图（显示 vaultId 为 null 的文件夹），string=组织密码库（显示对应 vaultId 的文件夹） */
  currentVaultId?: string | null;
}

export function FolderSidebar({ totalCount, currentVaultId }: FolderSidebarProps) {
  const {
    folders, selectedFolderId, foldersLoading,
    setSelectedFolder, createFolder, updateFolder, deleteFolder,
  } = useVaultStore();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<FolderData | null>(null);
  const [folderName, setFolderName] = useState('');
  const [expanded, setExpanded] = useState(true);

  // 根据 currentVaultId 过滤文件夹
  // undefined=显示全部，null=个人文件夹（vaultId 为 null），string=指定密码库的文件夹
  const visibleFolders = useMemo(() => {
    if (currentVaultId === undefined) return folders;
    if (currentVaultId === null) return folders.filter((f) => !f.vaultId);
    return folders.filter((f) => f.vaultId === currentVaultId);
  }, [folders, currentVaultId]);

  const handleOpenCreate = () => {
    setEditingFolder(null);
    setFolderName('');
    setDialogOpen(true);
  };

  const handleOpenEdit = (folder: FolderData) => {
    setEditingFolder(folder);
    setFolderName(folder.name);
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!folderName.trim()) return;
    if (editingFolder) {
      await updateFolder(editingFolder.id, { name: folderName.trim() });
    } else {
      await createFolder(folderName.trim(), currentVaultId ?? undefined);
    }
    setDialogOpen(false);
  };

  const handleDelete = async (id: string) => {
    if (confirm('确定删除此文件夹？文件夹内的密码项将变为未分类。')) {
      await deleteFolder(id);
    }
  };

  const totalItems = totalCount ?? folders.reduce((sum, f) => sum + f.itemCount, 0);

  return (
    <Box sx={{ width: '100%', flexShrink: 0 }}>
      {/* 文件夹标题栏 */}
      <Box sx={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        px: 1, py: 1.5,
      }}>
        <Box
          sx={{ display: 'flex', alignItems: 'center', gap: 0.5, cursor: 'pointer' }}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <KeyboardArrowDown fontSize="small" /> : <KeyboardArrowRight fontSize="small" />}
          <Typography variant="subtitle2" fontWeight={600} color="text.secondary">
            文件夹
          </Typography>
        </Box>
        <Tooltip title="新建文件夹">
          <IconButton size="small" onClick={handleOpenCreate}>
            <Add fontSize="small" />
          </IconButton>
        </Tooltip>
      </Box>

      <Collapse in={expanded}>
        {foldersLoading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}>
            <CircularProgress size={20} />
          </Box>
        ) : (
          <List dense disablePadding>
            {/* 全部密码 */}
            <ListItemButton
              selected={selectedFolderId === null}
              onClick={() => setSelectedFolder(null)}
              sx={{ borderRadius: 2, mx: 0.5, mb: 0.5 }}
            >
              <ListItemIcon sx={{ minWidth: 36 }}>
                <Inventory2 fontSize="small" color={selectedFolderId === null ? 'primary' : 'action'} />
              </ListItemIcon>
              <ListItemText
                primary="全部密码"
                secondary={`${totalItems} 项`}
                primaryTypographyProps={{ fontSize: 14 }}
                secondaryTypographyProps={{ fontSize: 11 }}
              />
            </ListItemButton>

            <Divider sx={{ mx: 1, mb: 0.5 }} />

            {/* 文件夹列表 */}
            {visibleFolders.map((folder) => (
              <ListItemButton
                key={folder.id}
                selected={selectedFolderId === folder.id}
                onClick={() => setSelectedFolder(folder.id)}
                sx={{
                  borderRadius: 2, mx: 0.5, mb: 0.5,
                  '& .folder-actions': { opacity: 0 },
                  '&:hover .folder-actions': { opacity: 1 },
                }}
              >
                <ListItemIcon sx={{ minWidth: 36 }}>
                  {selectedFolderId === folder.id ? (
                    <FolderOpen fontSize="small" sx={{ color: folder.color }} />
                  ) : (
                    <Folder fontSize="small" sx={{ color: folder.color }} />
                  )}
                </ListItemIcon>
                <ListItemText
                  primary={folder.name}
                  secondary={`${folder.itemCount} 项`}
                  primaryTypographyProps={{ fontSize: 14, noWrap: true }}
                  secondaryTypographyProps={{ fontSize: 11 }}
                />
                <Box className="folder-actions" sx={{ display: 'flex' }}>
                  <IconButton size="small" onClick={(e) => { e.stopPropagation(); handleOpenEdit(folder); }}>
                    <Edit sx={{ fontSize: 14 }} />
                  </IconButton>
                  <IconButton size="small" onClick={(e) => { e.stopPropagation(); handleDelete(folder.id); }}>
                    <Delete sx={{ fontSize: 14 }} />
                  </IconButton>
                </Box>
              </ListItemButton>
            ))}
          </List>
        )}
      </Collapse>

      {/* 创建/编辑文件夹对话框 */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>{editingFolder ? '重命名文件夹' : '新建文件夹'}</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            label="文件夹名称"
            value={folderName}
            onChange={(e) => setFolderName(e.target.value)}
            sx={{ mt: 1 }}
            onKeyDown={(e) => { if (e.key === 'Enter') handleSave(); }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>取消</Button>
          <Button variant="contained" onClick={handleSave} disabled={!folderName.trim()}
            sx={{ borderRadius: 2, textTransform: 'none' }}>
            保存
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
