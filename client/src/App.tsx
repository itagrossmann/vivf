import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppLayout } from './components/AppLayout';
import { InviteAcceptPage, LoginPage } from './pages/AuthPages';
import { DashboardPage } from './pages/DashboardPage';
import { MeetingsPage } from './pages/MeetingsPage';
import { MeetingDetailPage } from './pages/MeetingDetailPage';
import { UsersPage } from './pages/UsersPage';
import { SettingsPage } from './pages/SettingsPage';
import { PublicSitePage } from './pages/PublicSitePage';
import { WebsiteCmsPage } from './pages/WebsiteCmsPage';
import { ChatPage } from './pages/ChatPage';
import type { PermissionId } from './types';

const LegacySiteRedirect: React.FC = () => {
  const { search } = useLocation();
  return <Navigate to={`/${search}`} replace />;
};

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#F6F7F5] flex items-center justify-center text-sm text-slate-500">
        Laddar Digitalt Styrelserum...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

const PermissionGate: React.FC<{
  permission: PermissionId;
  children: React.ReactNode;
}> = ({ permission, children }) => {
  const { hasPermission } = useAuth();
  if (!hasPermission(permission)) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center max-w-lg mx-auto mt-10">
        <h2 className="font-display font-bold text-lg text-slate-900">Åtkomst nekad</h2>
        <p className="text-sm text-slate-600 mt-2">
          Din nuvarande roll saknar behörighet för att visa denna sida. Kontakta föreningens
          administratör om du behöver utökad åtkomst.
        </p>
      </div>
    );
  }
  return <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<PublicSitePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<Navigate to="/login" replace />} />
          <Route path="/invite/:token" element={<InviteAcceptPage />} />
          <Route path="/forening/:slug" element={<LegacySiteRedirect />} />

          <Route
            path="/app"
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="chat" element={<ChatPage />} />
            <Route
              path="meetings"
              element={
                <PermissionGate permission="meetings:view">
                  <MeetingsPage />
                </PermissionGate>
              }
            />
            <Route
              path="meetings/:id"
              element={
                <PermissionGate permission="meetings:view">
                  <MeetingDetailPage />
                </PermissionGate>
              }
            />
            <Route path="documents" element={<Navigate to="/app/meetings" replace />} />
            <Route
              path="users"
              element={
                <PermissionGate permission="users:view">
                  <UsersPage />
                </PermissionGate>
              }
            />
            <Route
              path="submissions"
              element={
                <PermissionGate permission="website:manage">
                  <WebsiteCmsPage mode="submissions" />
                </PermissionGate>
              }
            />
            <Route
              path="website"
              element={
                <PermissionGate permission="website:manage">
                  <WebsiteCmsPage mode="cms" />
                </PermissionGate>
              }
            />
            <Route
              path="settings"
              element={
                <PermissionGate permission="org:manage">
                  <SettingsPage />
                </PermissionGate>
              }
            />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
};

export default App;

