import { Routes, Route, Navigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useAuthStore } from './stores/authStore';
import { authApi } from './services/api';
import { Layout } from './components/common/Layout';
import { GlobalToast } from './components/common/GlobalToast';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { TwoFactorPage } from './pages/TwoFactorPage';
import { VaultPage } from './pages/VaultPage';
import { OrgPage } from './pages/OrgPage';
import { SettingsPage } from './pages/SettingsPage';
import { AuditLogPage } from './pages/AuditLogPage';
import { CircularProgress, Box } from '@mui/material';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, username, role, setUsername, setRole, setUserId, logout } = useAuthStore();
  const [loading, setLoading] = useState(isAuthenticated && (!username || !role));

  useEffect(() => {
    if (isAuthenticated && (!username || !role)) {
      authApi.getMe()
        .then(({ data }) => {
          const user = (data as { success: boolean; data: { id: string; username: string; role: string } }).data;
          setUserId(user.id);
          setUsername(user.username);
          setRole(user.role);
        })
        .catch(() => {
          // token 无效，登出
          logout();
        })
        .finally(() => setLoading(false));
    }
  }, [isAuthenticated, username, role, setUserId, setUsername, setRole, logout]);

  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <CircularProgress />
      </Box>
    );
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <>
      <GlobalToast />
      <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/2fa" element={<TwoFactorPage />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/vault" replace />} />
        <Route path="vault" element={<VaultPage />} />
        <Route path="org" element={<OrgPage />} />
        <Route path="audit" element={<AuditLogPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
    </Routes>
    </>
  );
}
