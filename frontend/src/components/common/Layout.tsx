import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  AppBar, Toolbar, Typography, Container, Box, IconButton, Tooltip,
} from '@mui/material';
import { VpnKey, Settings, Shield } from '@mui/icons-material';

export function Layout() {
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <AppBar position="static" elevation={0} sx={{ backgroundColor: '#1a237e' }}>
        <Toolbar>
          <VpnKey sx={{ mr: 1.5 }} />
          <Typography variant="h6" component="div" sx={{ fontWeight: 700, flexGrow: 1 }}>
            Arcane
          </Typography>

          <Tooltip title="保险库">
            <IconButton
              color={location.pathname.startsWith('/vault') ? 'inherit' : 'default'}
              onClick={() => navigate('/vault')}
              sx={{ opacity: location.pathname.startsWith('/vault') ? 1 : 0.7 }}
            >
              <VpnKey />
            </IconButton>
          </Tooltip>

          <Tooltip title="审计日志">
            <IconButton
              color={location.pathname.startsWith('/audit') ? 'inherit' : 'default'}
              onClick={() => navigate('/audit')}
              sx={{ opacity: location.pathname.startsWith('/audit') ? 1 : 0.7 }}
            >
              <Shield />
            </IconButton>
          </Tooltip>

          <Tooltip title="设置">
            <IconButton
              color={location.pathname.startsWith('/settings') ? 'inherit' : 'default'}
              onClick={() => navigate('/settings')}
              sx={{ opacity: location.pathname.startsWith('/settings') ? 1 : 0.7 }}
            >
              <Settings />
            </IconButton>
          </Tooltip>
        </Toolbar>
      </AppBar>

      <Container
        maxWidth={false}
        sx={{
          mt: 3, mb: 4, flexGrow: 1,
          px: { xs: 2, md: 3 },
          maxWidth: 1400,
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