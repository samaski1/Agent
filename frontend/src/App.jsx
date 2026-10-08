import { useEffect, useEffectEvent, useRef, lazy, Suspense } from 'react';
import { Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import { useApp } from './context/AppContext';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import AIAdvisorPanel from './components/AIAdvisorPanel';
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Analytics = lazy(() => import('./pages/Analytics'));
const Projects = lazy(() => import('./pages/Projects'));
const ProjectDetail = lazy(() => import('./pages/ProjectDetail'));
const Tasks = lazy(() => import('./pages/Tasks'));
const Resources = lazy(() => import('./pages/Resources'));
const Collaboration = lazy(() => import('./pages/Collaboration'));
const Dependencies = lazy(() => import('./pages/Dependencies'));
const Risks = lazy(() => import('./pages/Risks'));
const Escalations = lazy(() => import('./pages/Escalations'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Budget = lazy(() => import('./pages/Budget'));
const Reports = lazy(() => import('./pages/Reports'));
const AuditLog = lazy(() => import('./pages/AuditLog'));
const KnowledgeBase = lazy(() => import('./pages/KnowledgeBase'));
const DailyPlan = lazy(() => import('./pages/DailyPlan'));
const Settings = lazy(() => import('./pages/Settings'));
const PMOAgentPage = lazy(() => import('./pages/PMOAgentPage'));
import Login from './pages/Login';
const CalendarPage = lazy(() => import('./pages/CalendarPage'));
const BoardDeck = lazy(() => import('./pages/BoardDeck'));
const SilentMonitor = lazy(() => import('./pages/SilentMonitor'));
const ActivityRequests = lazy(() => import('./pages/ActivityRequests'));
const SetPassword = lazy(() => import('./pages/SetPassword'));
const AccessRequests = lazy(() => import('./pages/AccessRequests'));
const AdminLogin = lazy(() => import('./pages/AdminLogin'));
import AdminLayout from './components/AdminLayout';
const WorkspaceList = lazy(() => import('./pages/WorkspaceList'));
const CreateWorkspace = lazy(() => import('./pages/CreateWorkspace'));
const RequestWorkspace = lazy(() => import('./pages/RequestWorkspace'));
const WorkspaceDetail = lazy(() => import('./pages/WorkspaceDetail'));
const WorkspaceSettings = lazy(() => import('./pages/WorkspaceSettings'));
const AcceptInvite = lazy(() => import('./pages/AcceptInvite'));
import { ShieldAlert } from 'lucide-react';
const PMOActionInbox = lazy(() => import('./pages/PMOActionInbox'));
const Planning = lazy(() => import('./pages/Planning'));
const RAIDRegister = lazy(() => import('./pages/RAIDRegister'));
const ChangeControl = lazy(() => import('./pages/ChangeControl'));
import { WorkflowErrorToast } from './components/pmo/PmoUI';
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

function AppContent() {
  const { state, dispatch } = useApp();
  const { currentUser, isLoading } = state;
  const navigate = useNavigate();
  const location = useLocation();
  const loadedRoute = useRef(location.pathname);
  const loadPage = useEffectEvent(() => { if (state.currentUser) void dispatch({ type: 'LOAD_PAGE_DATA' }); });
  useEffect(() => {
    if (loadedRoute.current === location.pathname) return;
    loadedRoute.current = location.pathname;
    loadPage();
  }, [location.pathname]);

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
  }, [currentUser, showToast]);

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
      <WorkflowErrorToast />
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
            <Route path="/pmo-actions" element={<PMOActionInbox />} />
            <Route path="/planning" element={<RouteGuard allowedRoles={['Manager', 'PMO', 'Leadership']}><Planning /></RouteGuard>} />
            <Route path="/raid" element={<RouteGuard allowedRoles={['Manager', 'PMO', 'Leadership']}><RAIDRegister /></RouteGuard>} />
            <Route path="/governance" element={<RouteGuard allowedRoles={['Manager', 'PMO', 'Leadership']}><ChangeControl /></RouteGuard>} />
            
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
              <RouteGuard allowedRoles={['PMO', 'Leadership', 'Manager']}>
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

export default function App() { return <Suspense fallback={<div role="status" style={{ padding: 24 }}>Loading workspace…</div>}><AppContent /></Suspense>; }
