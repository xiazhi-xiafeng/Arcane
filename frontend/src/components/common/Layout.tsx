import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  AppBar, Toolbar, Typography, Container, Box, Tabs, Tab,
} from '@mui/material';
import { VpnKey, Settings } from '@mui/icons-material';

export function Layout() {
  const navigate = useNavigate();
  const location = useLocation();

  const tabValue = location.pathname.startsWith('/settings') ? 1 : 0;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <AppBar position="static" elevation={0} sx={{ backgroundColor: '#1a237e' }}>
        <Toolbar>
          <VpnKey sx={{ mr: 1.5 }} />
          <Typography variant="h6" component="div" sx={{ fontWeight: 700 }}>
            Arcane
          </Typography>
          <Tabs
            value={tabValue}
            textColor="inherit"
            sx={{ ml: 4 }}
            TabIndicatorProps={{ sx: { backgroundColor: 'white' } }}
          >
            <Tab
              label="保险库"
              icon={<VpnKey />}
              iconPosition="start"
              onClick={() => navigate('/vault')}
              sx={{ textTransform: 'none', minHeight: 48 }}
            />
            <Tab
              label="设置"
              icon={<Settings />}
              iconPosition="start"
              onClick={() => navigate('/settings')}
              sx={{ textTransform: 'none', minHeight: 48 }}
            />
          </Tabs>
        </Toolbar>
      </AppBar>
      <Container maxWidth="lg" sx={{ mt: 4, mb: 4, flexGrow: 1 }}>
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