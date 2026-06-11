import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  AppBar, Toolbar, Typography, Container, Box, IconButton, Tooltip,
  Button, Chip,
} from '@mui/material';
import { VpnKey, Settings, Shield, Logout, Person, Business } from '@mui/icons-material';
import { useAuthStore } from '../../stores/authStore';

export function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const logout = useAuthStore((s) => s.logout);
  const username = useAuthStore((s) => s.username);
  const role = useAuthStore((s) => s.role);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const navItems = [
    { path: '/vault', label: '保险库', icon: <VpnKey /> },
    { path: '/org', label: '组织', icon: <Business /> },
    { path: '/audit', label: '审计日志', icon: <Shield /> },
    { path: '/settings', label: '设置', icon: <Settings /> },
  ];

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <AppBar position="static" elevation={1} sx={{ backgroundColor: '#1a237e' }}>
        <Toolbar>
          <VpnKey sx={{ mr: 1.5 }} />
          <Typography variant="h6" component="div" sx={{ fontWeight: 700 }}>
            Arcane
          </Typography>

          {/* 当前用户 */}
          <Box sx={{ display: 'flex', alignItems: 'center', ml: 2, mr: 'auto' }}>
            <Person sx={{ fontSize: 18, mr: 0.5, opacity: 0.8 }} />
            <Typography variant="body2" sx={{ opacity: 0.9 }}>
              {username}
            </Typography>
            {role === 'admin' && (
              <Chip label="管理员" size="small" sx={{ ml: 1, height: 20, fontSize: 11, bgcolor: 'rgba(255,255,255,0.2)', color: 'white' }} />
            )}
          </Box>

          {navItems.map((item) => {
            const isActive = location.pathname.startsWith(item.path);
            return (
              <Button
                key={item.path}
                startIcon={item.icon}
                onClick={() => navigate(item.path)}
                sx={{
                  color: 'white',
                  mx: 0.5,
                  px: 1.5,
                  borderRadius: 2,
                  textTransform: 'none',
                  backgroundColor: isActive ? 'rgba(255,255,255,0.2)' : 'transparent',
                  fontWeight: isActive ? 600 : 400,
                  '&:hover': {
                    backgroundColor: isActive ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.1)',
                  },
                }}
              >
                {item.label}
              </Button>
            );
          })}

          <Tooltip title="退出登录">
            <IconButton
              onClick={handleLogout}
              sx={{
                ml: 1,
                color: 'rgba(255,255,255,0.8)',
                '&:hover': { color: 'white', backgroundColor: 'rgba(255,255,255,0.1)' },
              }}
            >
              <Logout />
            </IconButton>
          </Tooltip>
        </Toolbar>
      </AppBar>

      <Container
        maxWidth="lg"
        sx={{
          mt: 3, mb: 4, flexGrow: 1,
          px: { xs: 2, md: 3 },
        }}
      >
        <Outlet />
      </Container>

      <Box
        component="footer"
        sx={{
          py: 2, textAlign: 'center',
          borderTop: 1, borderColor: 'divider',
          backgroundColor: 'background.paper',
        }}
      >
        <Typography variant="caption" color="text.secondary">
          Arcane Password Manager — 你的密码，只有你知道
        </Typography>
      </Box>
    </Box>
  );
}