import React, { useEffect } from 'react';
import { Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import { useApp } from './context/AppContext';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import AIAdvisorPanel from './components/AIAdvisorPanel';
import Dashboard from './pages/Dashboard';
import Analytics from './pages/Analytics';
import Projects from './pages/Projects';
import ProjectDetail from './pages/ProjectDetail';
import Tasks from './pages/Tasks';
import Resources from './pages/Resources';
import Collaboration from './pages/Collaboration';
import Dependencies from './pages/Dependencies';
import Risks from './pages/Risks';
import Escalations from './pages/Escalations';
import Notifications from './pages/Notifications';
import Budget from './pages/Budget';
import Reports from './pages/Reports';
import AuditLog from './pages/AuditLog';
import KnowledgeBase from './pages/KnowledgeBase';
import DailyPlan from './pages/DailyPlan';
import Settings from './pages/Settings';
import PMOAgentPage from './pages/PMOAgentPage';
import Login from './pages/Login';
import CalendarPage from './pages/CalendarPage';
import BoardDeck from './pages/BoardDeck';
import SilentMonitor from './pages/SilentMonitor';
import ActivityRequests from './pages/ActivityRequests';
import SetPassword from './pages/SetPassword';
import AccessRequests from './pages/AccessRequests';
import AdminLogin from './pages/AdminLogin';
import AdminLayout from './components/AdminLayout';
import WorkspaceList from './pages/WorkspaceList';
import CreateWorkspace from './pages/CreateWorkspace';
import RequestWorkspace from './pages/RequestWorkspace';
import WorkspaceDetail from './pages/WorkspaceDetail';
import WorkspaceSettings from './pages/WorkspaceSettings';
import AcceptInvite from './pages/AcceptInvite';
import { ShieldAlert } from 'lucide-react';
import { useToast } from './components/Toast';

const RouteGuard = ({ children, allowedRoles }) => {
  const { state } = useApp();
  const { currentUser } = state;
  
  if (!currentUser) return null;
  if (!allowedRoles.includes(currentUser.role)) {
    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        height: '60vh',
        border: '1px solid var(--border)',
        borderRadius: '8px',
        backgroundColor: 'var(--bg-surface)',
        padding: '32px',
        textAlign: 'center',
        margin: '20px auto',
        maxWidth: '500px'
      }}>
        <div style={{
          backgroundColor: 'var(--bg-elevated)',
          border: '1px solid var(--border)',
          color: 'var(--text-primary)',
          width: '48px',
          height: '48px',
          borderRadius: '50%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: '16px'
        }}>
          <ShieldAlert size={24} />
        </div>
        <h2 style={{ fontSize: '16px', fontWeight: 600, marginBottom: '8px', color: 'var(--text-primary)' }}>403 - Access Denied</h2>
        <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '1.5', marginBottom: '20px' }}>
          Your current role (<strong>{currentUser.role}</strong>) does not have authorization to view this resource. 
          Please contact system administrator for access privileges.
        </p>
        <button className="btn btn-primary" onClick={() => window.history.back()}>
          Go Back
        </button>
      </div>
    );
  }
  return children;
};

let lastNotifiedUserId = undefined;

export default function App() {
  const { state } = useApp();
  const { currentUser, isLoading } = state;
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();

  // Toast welcome when logged in
  useEffect(() => {
    if (currentUser) {
      if (lastNotifiedUserId === currentUser.id) return;
      lastNotifiedUserId = currentUser.id;
      showToast(`Logged in as ${currentUser.name} (${currentUser.role})`, 'success');
      console.log('[App.jsx Debug] Logged in as:', currentUser);
    } else {
      lastNotifiedUserId = 'none';
    }
  }, [currentUser?.id]);

  const isAdminRoute = location.pathname.startsWith('/admin');
  const isAdminLogin = location.pathname === '/admin/login';
  const isAuthRoute = location.pathname === '/login' || location.pathname.startsWith('/auth');
  const hasAdminRole = currentUser && (currentUser.role === 'PMO' || currentUser.role === 'Manager' || currentUser.role === 'Leadership');

  // Redirect to login if user session is not authenticated
  useEffect(() => {
    if (isLoading) return; // Wait until initial session check completes

    if (isAdminRoute) {
      if (!isAdminLogin && !hasAdminRole) {
        navigate('/admin/login');
      } else if (isAdminLogin && hasAdminRole) {
        navigate('/admin');
      }
    } else {
      if (!currentUser && !isAuthRoute) {
        navigate('/login');
      } else if (currentUser && location.pathname === '/login') {
        navigate('/');
      }
    }
  }, [currentUser, hasAdminRole, isLoading, location.pathname, isAdminRoute, isAdminLogin, isAuthRoute, navigate]);

  // Show loading indicator while session check is processing
  if (isLoading) {
    if ((!currentUser && !isAuthRoute && !isAdminLogin) || (isAdminRoute && !hasAdminRole && !isAdminLogin)) {
      return (
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100vh',
          backgroundColor: '#09090b',
          color: '#ffffff',
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
        }}>
          <div style={{
            width: '36px',
            height: '36px',
            border: '3px solid #27272a',
            borderTop: '3px solid #fafafa',
            borderRadius: '50%',
            animation: 'spin 1s linear infinite',
            marginBottom: '16px'
          }} />
          <div style={{ fontSize: '14px', fontWeight: 600, color: '#a1a1aa' }}>Loading PMO Workspace...</div>
          <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
        </div>
      );
    }
  }

  // 1. Standalone Admin Portal Routes
  if (isAdminRoute) {
    return (
      <Routes>
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route 
          path="/admin" 
          element={
            hasAdminRole ? (
              <AdminLayout>
                <AccessRequests />
              </AdminLayout>
            ) : (
              <AdminLogin />
            )
          } 
        />
        <Route 
          path="/admin/access-requests" 
          element={
            hasAdminRole ? (
              <AdminLayout>
                <AccessRequests />
              </AdminLayout>
            ) : (
              <AdminLogin />
            )
          } 
        />
      </Routes>
    );
  }

  // 2. Standard Public Auth Routes
  if (isAuthRoute) {
    return (
      <>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/auth/verify" element={<Login mode="verify" />} />
          <Route path="/auth/reset-password" element={<Login mode="reset-password" />} />
          <Route path="/auth/set-password" element={<SetPassword />} />
        </Routes>
        <div className="version-watermark">build.sam,0.0.1</div>
      </>
    );
  }

  if (!currentUser) {
    return null; // Awaiting redirect
  }

  return (
    <div className="app-layout">
      {/* Sidebar Navigation */}
      <Sidebar />

      {/* Main content viewport */}
      <div className="main-container">
        {/* Top Header Bar */}
        <TopBar />

        {/* Dynamic Content Canvas */}
        <div className="content-area">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            
            {/* Workspace Management & Access Routes */}
            <Route path="/workspaces" element={<WorkspaceList />} />
            <Route path="/workspaces/create" element={
              <RouteGuard allowedRoles={['Manager', 'PMO']}>
                <CreateWorkspace />
              </RouteGuard>
            } />
            <Route path="/workspaces/request" element={<RequestWorkspace />} />
            <Route path="/workspaces/invites/accept" element={<AcceptInvite />} />
            <Route path="/workspaces/:workspaceId" element={<WorkspaceDetail />} />
            <Route path="/workspaces/:workspaceId/projects" element={<WorkspaceDetail />} />
            <Route path="/workspaces/:workspaceId/reports" element={<WorkspaceDetail />} />
            <Route path="/workspaces/:workspaceId/settings" element={<WorkspaceSettings />} />

            <Route path="/analytics" element={
              <RouteGuard allowedRoles={['Manager', 'PMO', 'Leadership']}>
                <Analytics />
              </RouteGuard>
            } />
            <Route path="/projects" element={<Projects />} />
            <Route path="/projects/:id" element={<ProjectDetail />} />
            <Route path="/tasks" element={
              <RouteGuard allowedRoles={['Team Member', 'Manager', 'PMO']}>
                <Tasks />
              </RouteGuard>
            } />
            <Route path="/resources" element={
              <RouteGuard allowedRoles={['Manager', 'PMO', 'Leadership']}>
                <Resources />
              </RouteGuard>
            } />
            <Route path="/collaboration" element={
              <RouteGuard allowedRoles={['Team Member', 'Manager', 'PMO', 'Leadership']}>
                <Collaboration />
              </RouteGuard>
            } />
            <Route path="/dependencies" element={
              <RouteGuard allowedRoles={['Manager', 'PMO']}>
                <Dependencies />
              </RouteGuard>
            } />
            <Route path="/risks" element={
              <RouteGuard allowedRoles={['Manager', 'PMO', 'Leadership']}>
                <Risks />
              </RouteGuard>
            } />
            <Route path="/escalations" element={
              <RouteGuard allowedRoles={['Manager', 'PMO', 'Leadership']}>
                <Escalations />
              </RouteGuard>
            } />
            <Route path="/notifications" element={<Notifications />} />
            <Route path="/budget" element={
              <RouteGuard allowedRoles={['PMO', 'Leadership']}>
                <Budget />
              </RouteGuard>
            } />
            <Route path="/reports" element={
              <RouteGuard allowedRoles={['Manager', 'PMO', 'Leadership']}>
                <Reports />
              </RouteGuard>
            } />
            <Route path="/audit-log" element={
              <RouteGuard allowedRoles={['Manager', 'PMO', 'Leadership']}>
                <AuditLog />
              </RouteGuard>
            } />
            <Route path="/knowledge-base" element={<KnowledgeBase />} />
            <Route path="/daily-plan" element={<DailyPlan />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/agent" element={<PMOAgentPage />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/board-deck" element={
              <RouteGuard allowedRoles={['Manager', 'PMO', 'Leadership']}>
                <BoardDeck />
              </RouteGuard>
            } />
            <Route path="/silent-monitor" element={<SilentMonitor />} />
            <Route path="/activity-requests" element={
              <RouteGuard allowedRoles={['Team Member', 'Manager', 'PMO', 'Leadership']}>
                <ActivityRequests />
              </RouteGuard>
            } />
          </Routes>
        </div>
      </div>

      {/* Collapsible right-hand side AI Advisor drawer */}
      <AIAdvisorPanel />

      {/* Version Watermark */}
      <div className="version-watermark">build.sam,0.0.1</div>
    </div>
  );
}
