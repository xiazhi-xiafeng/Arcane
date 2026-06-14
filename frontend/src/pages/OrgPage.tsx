import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box, Card, CardContent, Typography, Button, IconButton,
  Dialog, DialogTitle, DialogContent, DialogActions,
  TextField, List, ListItem, ListItemText, ListItemIcon,
  Chip, Tooltip, CircularProgress, Tab, Tabs,
  Select, MenuItem, FormControl, InputLabel,
  Avatar,
} from '@mui/material';
import {
  Add, Business, Delete, Edit, People, VpnKey,
  ArrowBack, Security,
} from '@mui/icons-material';
import { useOrgStore, type OrgData, type VaultData } from '../stores/orgStore';
import { useAuthStore } from '../stores/authStore';
import { getErrorMessage } from '../utils/error';
import { useToastStore } from '../stores/toastStore';

type TabValue = 'detail' | 'vaults';

export function OrgPage() {
  const navigate = useNavigate();
  const userId = useAuthStore((s) => s.userId);
  const {
    orgs, currentOrg, currentOrgMembers, currentOrgVaults, myVaults,
    currentVaultPermissions,
    orgsLoading, membersLoading, vaultsLoading,
    loadOrgs, loadOrgMembers, loadOrgVaults, loadMyVaults,
    loadVaultPermissions,
    createOrg, updateOrg, deleteOrg,
    addMember, updateMemberRole, removeMember,
    createVault, deleteVault,
    grantVaultPermission, revokeVaultPermission,
    setCurrentOrg, clearCurrentOrg,
  } = useOrgStore();

  const [tab, setTab] = useState<TabValue>('detail');
  const [createOrgOpen, setCreateOrgOpen] = useState(false);
  const [editOrgOpen, setEditOrgOpen] = useState(false);
  const [createVaultOpen, setCreateVaultOpen] = useState(false);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [grantPermOpen, setGrantPermOpen] = useState(false);
  const [selectedVault, setSelectedVault] = useState<VaultData | null>(null);

  // 表单状态
  const [orgForm, setOrgForm] = useState({ name: '', description: '', icon: '' });
  const [vaultForm, setVaultForm] = useState({ name: '', description: '', icon: '', orgId: '' as string | null });
  const [memberForm, setMemberForm] = useState({ userId: '', role: 'member' });
  const [permForm, setPermForm] = useState({ userId: '', permission: 'view' });

  const addToast = useToastStore((s) => s.addToast);

  const showToast = (message: string, severity: 'success' | 'error' | 'warning' | 'info' = 'success') => {
    addToast(message, severity);
  };

  const navigateToVault = (vaultId: string) => {
    navigate(`/vault?vaultId=${vaultId}`);
  };

  const refreshAll = useCallback(async () => {
    await Promise.all([loadOrgs(), loadMyVaults()]);
  }, [loadOrgs, loadMyVaults]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const handleSelectOrg = async (org: OrgData) => {
    setCurrentOrg(org);
    setTab('detail');
    await Promise.all([loadOrgMembers(org.id), loadOrgVaults(org.id)]);
  };

  const handleBack = () => {
    clearCurrentOrg();
    setSelectedVault(null);
    setTab('detail');
  };

  const handleCreateOrg = async () => {
    try {
      await createOrg(orgForm);
      setCreateOrgOpen(false);
      setOrgForm({ name: '', description: '', icon: '' });
      showToast('组织创建成功');
    } catch (err) {
      showToast(`创建失败: ${getErrorMessage(err)}`, 'error');
    }
  };

  const handleEditOrg = async () => {
    if (!currentOrg) return;
    try {
      await updateOrg(currentOrg.id, orgForm);
      setEditOrgOpen(false);
      showToast('组织更新成功');
    } catch (err) {
      showToast(`更新失败: ${getErrorMessage(err)}`, 'error');
    }
  };

  const handleDeleteOrg = async (orgId: string) => {
    if (!confirm('确定删除该组织？此操作不可恢复。')) return;
    try {
      await deleteOrg(orgId);
      handleBack();
      showToast('组织已删除');
    } catch (err) {
      showToast(`删除失败: ${getErrorMessage(err)}`, 'error');
    }
  };

  const handleAddMember = async () => {
    if (!currentOrg) return;
    try {
      await addMember(currentOrg.id, memberForm.userId, memberForm.role);
      setAddMemberOpen(false);
      setMemberForm({ userId: '', role: 'member' });
      showToast('成员添加成功');
    } catch (err) {
      showToast(`添加失败: ${getErrorMessage(err)}`, 'error');
    }
  };

  const handleRemoveMember = async (memberUserId: string) => {
    if (!currentOrg) return;
    try {
      await removeMember(currentOrg.id, memberUserId);
      showToast('成员已移除');
    } catch (err) {
      showToast(`移除失败: ${getErrorMessage(err)}`, 'error');
    }
  };

  const handleCreateVault = async () => {
    try {
      await createVault({ ...vaultForm, orgId: vaultForm.orgId || null });
      setCreateVaultOpen(false);
      setVaultForm({ name: '', description: '', icon: '', orgId: null });
      showToast('密码库创建成功');
    } catch (err) {
      showToast(`创建失败: ${getErrorMessage(err)}`, 'error');
    }
  };

  const handleDeleteVault = async (vaultId: string) => {
    if (!confirm('确定删除该密码库？')) return;
    try {
      await deleteVault(vaultId);
      if (selectedVault?.id === vaultId) setSelectedVault(null);
      showToast('密码库已删除');
    } catch (err) {
      showToast(`删除失败: ${getErrorMessage(err)}`, 'error');
    }
  };

  const handleSelectVault = async (vault: VaultData) => {
    setSelectedVault(vault);
    await loadVaultPermissions(vault.id);
  };

  const handleGrantPermission = async () => {
    if (!selectedVault) return;
    try {
      await grantVaultPermission(selectedVault.id, permForm.userId, permForm.permission);
      setGrantPermOpen(false);
      setPermForm({ userId: '', permission: 'view' });
      showToast('权限已授予');
    } catch (err) {
      showToast(`授权失败: ${getErrorMessage(err)}`, 'error');
    }
  };

  const handleRevokePermission = async (targetUserId: string) => {
    if (!selectedVault) return;
    try {
      await revokeVaultPermission(selectedVault.id, targetUserId);
      showToast('权限已撤销');
    } catch (err) {
      showToast(`撤销失败: ${getErrorMessage(err)}`, 'error');
    }
  };

  const roleLabels: Record<string, string> = { owner: '所有者', admin: '管理员', member: '成员', guest: '访客' };
  const permLabels: Record<string, string> = { manage: '管理', edit: '编辑', view: '查看', deny: '拒绝' };
  const roleColors: Record<string, 'error' | 'warning' | 'info' | 'default'> = { owner: 'error', admin: 'warning', member: 'info', guest: 'default' };
  const permColors: Record<string, 'success' | 'info' | 'warning' | 'default'> = { manage: 'success', edit: 'info', view: 'warning', deny: 'default' };

  // ─── 组织列表视图 ───
  const renderOrgList = () => (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Typography variant="h5" sx={{ fontWeight: 600 }}>我的组织</Typography>
        <Button variant="contained" startIcon={<Add />} onClick={() => setCreateOrgOpen(true)}>
          创建组织
        </Button>
      </Box>

      {orgsLoading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}><CircularProgress /></Box>
      ) : orgs.length === 0 ? (
        <Card sx={{ p: 4, textAlign: 'center' }}>
          <Business sx={{ fontSize: 48, color: 'text.disabled', mb: 1 }} />
          <Typography color="text.secondary">暂无组织，点击上方按钮创建</Typography>
        </Card>
      ) : (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2 }}>
          {orgs.map((org) => (
            <Card key={org.id} sx={{ cursor: 'pointer', transition: 'box-shadow 0.2s', '&:hover': { boxShadow: 4 } }} onClick={() => handleSelectOrg(org)}>
              <CardContent>
                <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                  <Avatar sx={{ bgcolor: 'primary.main', mr: 1.5, width: 36, height: 36 }}>
                    <Business sx={{ fontSize: 18 }} />
                  </Avatar>
                  <Box sx={{ flexGrow: 1 }}>
                    <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>{org.name}</Typography>
                    {org.description && <Typography variant="body2" color="text.secondary" noWrap>{org.description}</Typography>}
                  </Box>
                  <Chip label={roleLabels[org.currentUserRole] ?? org.currentUserRole} size="small" color={roleColors[org.currentUserRole] ?? 'default'} />
                </Box>
                <Box sx={{ display: 'flex', gap: 2, mt: 1 }}>
                  <Typography variant="caption" color="text.secondary"><People sx={{ fontSize: 14, mr: 0.5, verticalAlign: 'middle' }} />{org.memberCount} 成员</Typography>
                  <Typography variant="caption" color="text.secondary"><VpnKey sx={{ fontSize: 14, mr: 0.5, verticalAlign: 'middle' }} />{org.vaultCount} 密码库</Typography>
                </Box>
              </CardContent>
            </Card>
          ))}
        </Box>
      )}

      {/* 我的密码库 */}
      <Box sx={{ mt: 4 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
          <Typography variant="h6" sx={{ fontWeight: 600 }}>我的密码库</Typography>
          <Button variant="outlined" size="small" startIcon={<Add />} onClick={() => { setVaultForm({ ...vaultForm, orgId: null }); setCreateVaultOpen(true); }}>
            创建个人密码库
          </Button>
        </Box>
        {myVaults.length === 0 ? (
          <Typography color="text.secondary" variant="body2">暂无密码库，点击上方按钮创建个人密码库</Typography>
        ) : (
          <List>
            {myVaults.map((vault) => (
              <ListItem key={vault.id} sx={{ bgcolor: 'background.paper', borderRadius: 2, mb: 1 }}
                secondaryAction={
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <Chip label={permLabels[vault.currentUserPermission] ?? vault.currentUserPermission} size="small" color={permColors[vault.currentUserPermission] ?? 'default'} />
                    <Tooltip title="进入密码库">
                      <IconButton size="small" onClick={() => navigateToVault(vault.id)}>
                        <VpnKey fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="删除">
                      <IconButton size="small" onClick={(e) => { e.stopPropagation(); handleDeleteVault(vault.id); }}>
                        <Delete fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Box>
                }
              >
                <ListItemIcon><VpnKey /></ListItemIcon>
                <ListItemText
                  primary={vault.name}
                  secondary={vault.orgId ? '组织密码库' : '个人密码库'}
                />
              </ListItem>
            ))}
          </List>
        )}
      </Box>
    </Box>
  );

  // ─── 组织详情视图 ───
  const renderOrgDetail = () => {
    if (!currentOrg) return null;
    const isOwnerOrAdmin = currentOrg.currentUserRole === 'owner' || currentOrg.currentUserRole === 'admin';

    return (
      <Box>
        <Box sx={{ display: 'flex', alignItems: 'center', mb: 3 }}>
          <IconButton onClick={handleBack} sx={{ mr: 1 }}><ArrowBack /></IconButton>
          <Avatar sx={{ bgcolor: 'primary.main', mr: 1.5, width: 40, height: 40 }}><Business /></Avatar>
          <Box sx={{ flexGrow: 1 }}>
            <Typography variant="h5" sx={{ fontWeight: 600 }}>{currentOrg.name}</Typography>
            {currentOrg.description && <Typography variant="body2" color="text.secondary">{currentOrg.description}</Typography>}
          </Box>
          <Chip label={roleLabels[currentOrg.currentUserRole]} color={roleColors[currentOrg.currentUserRole]} sx={{ mr: 1 }} />
          {isOwnerOrAdmin && (
            <>
              <Tooltip title="编辑"><IconButton onClick={() => { setOrgForm({ name: currentOrg.name, description: currentOrg.description ?? '', icon: currentOrg.icon ?? '' }); setEditOrgOpen(true); }}><Edit /></IconButton></Tooltip>
              <Tooltip title="删除"><IconButton onClick={() => handleDeleteOrg(currentOrg.id)}><Delete /></IconButton></Tooltip>
            </>
          )}
        </Box>

        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 3 }}>
          <Tab label="成员" value="detail" icon={<People />} iconPosition="start" />
          <Tab label="密码库" value="vaults" icon={<VpnKey />} iconPosition="start" />
        </Tabs>

        {tab === 'detail' && renderMembers()}
        {tab === 'vaults' && renderOrgVaults()}
      </Box>
    );
  };

  // ─── 成员列表 ───
  const renderMembers = () => {
    const isOwnerOrAdmin = currentOrg?.currentUserRole === 'owner' || currentOrg?.currentUserRole === 'admin';

    return (
      <Box>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
          <Typography variant="subtitle1">成员列表 ({currentOrgMembers.length})</Typography>
          {isOwnerOrAdmin && (
            <Button variant="outlined" size="small" startIcon={<Add />} onClick={() => setAddMemberOpen(true)}>
              添加成员
            </Button>
          )}
        </Box>
        {membersLoading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}><CircularProgress size={24} /></Box>
        ) : (
          <List>
            {currentOrgMembers.map((member) => (
              <ListItem key={member.id} sx={{ bgcolor: 'background.paper', borderRadius: 2, mb: 1, pr: 20 }}
                secondaryAction={
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <Chip label={roleLabels[member.role] ?? member.role} size="small" color={roleColors[member.role]} />
                    {isOwnerOrAdmin && member.userId !== userId && (
                      <>
                        <FormControl size="small" sx={{ minWidth: 90 }}>
                          <InputLabel>角色</InputLabel>
                          <Select
                            value={member.role}
                            label="角色"
                            onChange={async (e) => {
                              if (!currentOrg) return;
                              try {
                                await updateMemberRole(currentOrg.id, member.userId, e.target.value);
                                showToast('角色已更新');
                              } catch (err) {
                                showToast(`更新失败: ${getErrorMessage(err)}`, 'error');
                              }
                            }}
                          >
                            <MenuItem value="admin">管理员</MenuItem>
                            <MenuItem value="member">成员</MenuItem>
                            <MenuItem value="guest">访客</MenuItem>
                          </Select>
                        </FormControl>
                        <Tooltip title="移除">
                          <IconButton edge="end" size="small" onClick={() => handleRemoveMember(member.userId)}>
                            <Delete fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </>
                    )}
                  </Box>
                }
              >
                <ListItemIcon><People /></ListItemIcon>
                <ListItemText
                  primary={<>{member.username} {member.userId === userId && <Chip label="我" size="small" sx={{ ml: 1 }} />}</>}
                  secondary={`加入时间: ${new Date(member.joinedAt).toLocaleDateString()}`}
                />
              </ListItem>
            ))}
          </List>
        )}
      </Box>
    );
  };

  // ─── 组织密码库列表 ───
  const renderOrgVaults = () => {
    const isOwnerOrAdmin = currentOrg?.currentUserRole === 'owner' || currentOrg?.currentUserRole === 'admin';

    return (
      <Box>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
          <Typography variant="subtitle1">密码库 ({currentOrgVaults.length})</Typography>
          {isOwnerOrAdmin && (
            <Button variant="outlined" size="small" startIcon={<Add />} onClick={() => { setVaultForm({ ...vaultForm, orgId: currentOrg?.id ?? null }); setCreateVaultOpen(true); }}>
              创建密码库
            </Button>
          )}
        </Box>
        {vaultsLoading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}><CircularProgress size={24} /></Box>
        ) : (
          <List>
            {currentOrgVaults.map((vault) => (
              <ListItem key={vault.id} sx={{ bgcolor: selectedVault?.id === vault.id ? 'action.selected' : 'background.paper', borderRadius: 2, mb: 1, cursor: 'pointer' }}
                onClick={() => handleSelectVault(vault)}
                secondaryAction={
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <Chip label={permLabels[vault.currentUserPermission] ?? vault.currentUserPermission} size="small" color={permColors[vault.currentUserPermission] ?? 'default'} />
                    <Tooltip title="进入密码库">
                      <IconButton size="small" onClick={(e) => { e.stopPropagation(); navigateToVault(vault.id); }}>
                        <VpnKey fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    {isOwnerOrAdmin && (
                      <Tooltip title="删除">
                        <IconButton size="small" onClick={(e) => { e.stopPropagation(); handleDeleteVault(vault.id); }}>
                          <Delete fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                  </Box>
                }
              >
                <ListItemIcon><VpnKey /></ListItemIcon>
                <ListItemText primary={vault.name} secondary={vault.description} />
              </ListItem>
            ))}
          </List>
        )}

        {/* 选中密码库的权限管理 */}
        {selectedVault && (
          <Box sx={{ mt: 3, p: 2, bgcolor: 'background.paper', borderRadius: 2 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
              <Typography variant="subtitle1">
                <Security sx={{ fontSize: 18, mr: 0.5, verticalAlign: 'middle' }} />
                权限管理 — {selectedVault.name}
              </Typography>
              {isOwnerOrAdmin && (
                <Button variant="outlined" size="small" startIcon={<Add />} onClick={() => setGrantPermOpen(true)}>
                  授权用户
                </Button>
              )}
            </Box>
            <List dense>
              {currentVaultPermissions.map((perm) => (
                <ListItem key={perm.id} sx={{ pr: 12 }}
                  secondaryAction={
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                      <Chip label={permLabels[perm.permission] ?? perm.permission} size="small" color={permColors[perm.permission]} />
                      {isOwnerOrAdmin && perm.userId !== userId && (
                        <Tooltip title="撤销权限">
                          <IconButton edge="end" size="small" onClick={() => handleRevokePermission(perm.userId)}>
                            <Delete fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      )}
                    </Box>
                  }
                >
                  <ListItemText primary={perm.username} />
                </ListItem>
              ))}
              {currentVaultPermissions.length === 0 && (
                <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>暂无授权用户</Typography>
              )}
            </List>
          </Box>
        )}
      </Box>
    );
  };

  return (
    <Box>
      {!currentOrg ? renderOrgList() : renderOrgDetail()}

      {/* 创建组织对话框 */}
      <Dialog open={createOrgOpen} onClose={() => setCreateOrgOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>创建组织</DialogTitle>
        <DialogContent>
          <TextField fullWidth label="组织名称" margin="dense" value={orgForm.name} onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })} required />
          <TextField fullWidth label="描述" margin="dense" multiline rows={2} value={orgForm.description} onChange={(e) => setOrgForm({ ...orgForm, description: e.target.value })} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateOrgOpen(false)}>取消</Button>
          <Button variant="contained" onClick={handleCreateOrg} disabled={!orgForm.name.trim()}>创建</Button>
        </DialogActions>
      </Dialog>

      {/* 编辑组织对话框 */}
      <Dialog open={editOrgOpen} onClose={() => setEditOrgOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>编辑组织</DialogTitle>
        <DialogContent>
          <TextField fullWidth label="组织名称" margin="dense" value={orgForm.name} onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })} />
          <TextField fullWidth label="描述" margin="dense" multiline rows={2} value={orgForm.description} onChange={(e) => setOrgForm({ ...orgForm, description: e.target.value })} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditOrgOpen(false)}>取消</Button>
          <Button variant="contained" onClick={handleEditOrg}>保存</Button>
        </DialogActions>
      </Dialog>

      {/* 创建密码库对话框 */}
      <Dialog open={createVaultOpen} onClose={() => setCreateVaultOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>创建密码库</DialogTitle>
        <DialogContent>
          <TextField fullWidth label="密码库名称" margin="dense" value={vaultForm.name} onChange={(e) => setVaultForm({ ...vaultForm, name: e.target.value })} required />
          <TextField fullWidth label="描述" margin="dense" multiline rows={2} value={vaultForm.description} onChange={(e) => setVaultForm({ ...vaultForm, description: e.target.value })} />
          {orgs.length > 0 && (
            <FormControl fullWidth margin="dense">
              <InputLabel>所属组织</InputLabel>
              <Select value={vaultForm.orgId ?? ''} label="所属组织" onChange={(e) => setVaultForm({ ...vaultForm, orgId: e.target.value || null })}>
                <MenuItem value="">个人密码库</MenuItem>
                {orgs.map((org) => (
                  <MenuItem key={org.id} value={org.id}>{org.name}</MenuItem>
                ))}
              </Select>
            </FormControl>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateVaultOpen(false)}>取消</Button>
          <Button variant="contained" onClick={handleCreateVault} disabled={!vaultForm.name.trim()}>创建</Button>
        </DialogActions>
      </Dialog>

      {/* 添加成员对话框 */}
      <Dialog open={addMemberOpen} onClose={() => setAddMemberOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>添加成员</DialogTitle>
        <DialogContent>
          <TextField fullWidth label="用户 ID" margin="dense" value={memberForm.userId} onChange={(e) => setMemberForm({ ...memberForm, userId: e.target.value })} required helperText="输入要添加的用户ID" />
          <FormControl fullWidth margin="dense">
            <InputLabel>角色</InputLabel>
            <Select value={memberForm.role} label="角色" onChange={(e) => setMemberForm({ ...memberForm, role: e.target.value })}>
              <MenuItem value="admin">管理员</MenuItem>
              <MenuItem value="member">成员</MenuItem>
              <MenuItem value="guest">访客</MenuItem>
            </Select>
          </FormControl>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAddMemberOpen(false)}>取消</Button>
          <Button variant="contained" onClick={handleAddMember} disabled={!memberForm.userId.trim()}>添加</Button>
        </DialogActions>
      </Dialog>

      {/* 授权用户对话框 */}
      <Dialog open={grantPermOpen} onClose={() => setGrantPermOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>授权用户访问密码库</DialogTitle>
        <DialogContent>
          <TextField fullWidth label="用户 ID" margin="dense" value={permForm.userId} onChange={(e) => setPermForm({ ...permForm, userId: e.target.value })} required />
          <FormControl fullWidth margin="dense">
            <InputLabel>权限</InputLabel>
            <Select value={permForm.permission} label="权限" onChange={(e) => setPermForm({ ...permForm, permission: e.target.value })}>
              <MenuItem value="manage">管理 (增删改查+权限管理)</MenuItem>
              <MenuItem value="edit">编辑 (增删改查)</MenuItem>
              <MenuItem value="view">查看 (只读)</MenuItem>
            </Select>
          </FormControl>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setGrantPermOpen(false)}>取消</Button>
          <Button variant="contained" onClick={handleGrantPermission} disabled={!permForm.userId.trim()}>授权</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
