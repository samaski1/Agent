import { Component, useEffect, useEffectEvent, useRef, lazy, Suspense } from 'react';
import { Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import { useApp } from './context/AppContext';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import NotificationLiveAlerts from './components/NotificationLiveAlerts';
import FullPageLoader from './components/FullPageLoader';
import AIAdvisorPanel from './components/AIAdvisorPanel';
const Dashboard = lazy(() => import('./pages/Dashboard'));
const LeadershipBriefing = lazy(() => import('./pages/LeadershipBriefing'));
const PMOOperationalDashboard = lazy(() => import('./pages/PMOOperationalDashboard'));
const PMOOperationalAnalytics = lazy(() => import('./pages/PMOOperationalAnalytics'));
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
const Expenses = lazy(() => import('./pages/Expenses'));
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
const AccessPending = lazy(() => import('./pages/AccessPending'));
const AccessDeclined = lazy(() => import('./pages/AccessDeclined'));
const RequestAccess = lazy(() => import('./pages/RequestAccess'));
const SignUp = lazy(() => import('./pages/SignUp'));
const AdminLogin = lazy(() => import('./pages/AdminLogin'));
const AccountRequests = lazy(() => import('./pages/AccountRequests'));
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
import AdminLayout from './components/AdminLayout';

class AppErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('[App] Page render failed:', error, info.componentStack);
    const isChunkFailure = /Failed to fetch dynamically imported module|Importing a module script failed|Outdated Optimize Dep/i.test(String(error?.message || error));
    if (!isChunkFailure) return;

    // Vite can invalidate an optimized dependency while a tab is open. One reload
    // obtains the new module URLs; a repeated failure stays on the recovery screen.
    try {
      const key = `pmo-chunk-retry:${window.location.pathname}`;
      const lastRetry = Number(sessionStorage.getItem(key) || 0);
      if (Date.now() - lastRetry > 30000) {
        sessionStorage.setItem(key, String(Date.now()));
        window.location.reload();
      }
    } catch {
      // The recovery button still works if session storage is unavailable.
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--bg-page)', color: 'var(--text-primary)', padding: 24 }}>
        <div style={{ textAlign: 'center' }}>
          <h1 style={{ fontSize: 20, marginBottom: 12 }}>This page couldn’t load.</h1>
          <button className="btn btn-primary" onClick={() => window.location.reload()}>Reload page</button>
        </div>
      </div>
    );
  }
}

const RouteGuard = ({ children, allowedRoles }) => {
  const { state } = useApp();
  const { currentUser } = state;
  
  if (!currentUser) return null;
  const normalizedAllowed = allowedRoles.map(r => r.toLowerCase() === 'team member' ? 'user' : r.toLowerCase());
  const currentRole = String(currentUser.role || '').toLowerCase();
  const normalizedCurrent = currentRole === 'team member' ? 'user' : currentRole;

  if (!normalizedAllowed.includes(normalizedCurrent) && !allowedRoles.includes(currentUser.role)) {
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
const taskEmailReturnKey = 'pmo-task-email-return';

function taskEmailReturnPath(pathname, search) {
  if (pathname !== '/tasks') return null;
  const params = new URLSearchParams(search);
  const taskId = params.get('taskId');
  const workspaceId = params.get('workspaceId');
  if (!taskId || !workspaceId || taskId.length > 256 || workspaceId.length > 256) return null;
  return `/tasks?taskId=${encodeURIComponent(taskId)}&workspaceId=${encodeURIComponent(workspaceId)}`;
}

function AppContent() {
  const { state, dispatch } = useApp();
  const { currentUser, isLoading } = state;
  const navigate = useNavigate();
  const location = useLocation();
  const loadedRoute = useRef(location.pathname);
  const initialRoute = useRef(location.pathname);
  const adminExitInProgress = useRef(false);
  const loadPage = useEffectEvent(path => { if (state.currentUser) void dispatch({ type: 'LOAD_ROUTE_DATA', payload: path }); });
  useEffect(() => {
    if (loadedRoute.current === location.pathname) return;
    loadedRoute.current = location.pathname;
    loadPage(location.pathname);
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

  const isStatusRoute = location.pathname === '/access-pending' || location.pathname === '/access-declined' || location.pathname === '/request-access';
  const isAdminLoginRoute = location.pathname === '/admin/login';
  const isAdminRoute = location.pathname.startsWith('/admin');
  const isAuthRoute = location.pathname === '/login' || location.pathname === '/sign-up' || location.pathname.startsWith('/auth') || isStatusRoute || isAdminLoginRoute;

  // Redirect to login or access status if user session requires
  useEffect(() => {
    if (isLoading) return; // Wait until initial session check completes

    if (currentUser) {
      if (currentUser.status === 'pending' || currentUser.status === 'declined') {
        const destination = currentUser.status === 'pending' && (!currentUser.requested_role || currentUser.employee_id_claim_status !== 'submitted')
          ? '/request-access'
          : '/access-pending';
        if (location.pathname !== destination) {
          navigate(destination);
        }
        return;
      }
      if (currentUser.status === 'active') {
        if (currentUser.role === 'access_admin') {
          if (!isAdminRoute) {
            if (initialRoute.current.startsWith('/admin')) {
              window.location.reload();
              return;
            }
            if (!adminExitInProgress.current) {
              adminExitInProgress.current = true;
              void dispatch({ type: 'LOGOUT' }).finally(() => {
                navigate('/login', { replace: true });
                adminExitInProgress.current = false;
              });
            }
          } else if (location.pathname !== '/admin/account-requests') {
            navigate('/admin/account-requests', { replace: true });
          }
        } else {
          if (location.pathname === '/' || location.pathname === '/login') {
            let emailTaskPath = null;
            try {
              emailTaskPath = sessionStorage.getItem(taskEmailReturnKey);
              if (emailTaskPath) sessionStorage.removeItem(taskEmailReturnKey);
            } catch { /* Sign-in still works when session storage is unavailable. */ }
            if (emailTaskPath?.startsWith('/tasks?') && taskEmailReturnPath('/tasks', emailTaskPath.slice('/tasks'.length)) === emailTaskPath) {
              navigate(emailTaskPath, { replace: true });
              return;
            }
          }
          if (isAdminRoute && !isAdminLoginRoute) {
            navigate('/admin/login', { replace: true });
            return;
          }
          if (isStatusRoute || location.pathname === '/login' || location.pathname === '/sign-up') {
            navigate('/');
          }
        }
        return;
      }
    }

    if (!currentUser && !isAuthRoute) {
      const emailTaskPath = taskEmailReturnPath(location.pathname, location.search);
      if (emailTaskPath) {
        try { sessionStorage.setItem(taskEmailReturnKey, emailTaskPath); } catch { /* Continue to login. */ }
      }
      navigate(isAdminRoute ? '/admin/login' : '/login');
    } else if (currentUser && (location.pathname === '/login' || location.pathname === '/sign-up')) {
      navigate(currentUser.role === 'access_admin' ? '/admin/account-requests' : '/');
    }
  }, [currentUser, dispatch, isLoading, location.pathname, location.search, isAdminLoginRoute, isAdminRoute, isAuthRoute, isStatusRoute, navigate]);


  // Show loading indicator while session check is processing
  if (isLoading) {
    if (!currentUser && !isAuthRoute) {
      return <FullPageLoader theme={state.theme} />;
    }
  }

  // 1. Access State & Public Auth Routes
  if (location.pathname === '/request-access') {
    return (
      <Suspense fallback={<div />}>
        <RequestAccess />
      </Suspense>
    );
  }
  if (location.pathname === '/access-pending') {
    return (
      <Suspense fallback={<div />}>
        <AccessPending />
      </Suspense>
    );
  }
  if (location.pathname === '/access-declined') {
    return (
      <Suspense fallback={<div />}>
        <AccessDeclined />
      </Suspense>
    );
  }

  if (location.pathname === '/sign-up') {
    return (
      <Suspense fallback={<div />}>
        <SignUp />
      </Suspense>
    );
  }

  if (isAdminLoginRoute && currentUser?.role !== 'access_admin') {
    return (
      <Suspense fallback={<div />}>
        <AdminLogin />
      </Suspense>
    );
  }

  // A verified admin may still be on the login URL while the redirect settles.
  // Render the portal immediately so a successful sign-in never looks stuck.
  if (isAdminRoute && currentUser?.role === 'access_admin') {
    return (
      <AdminLayout>
        <Suspense fallback={<div />}>
          <AccountRequests />
        </Suspense>
      </AdminLayout>
    );
  }

  if (isAuthRoute) {
    return (
      <>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/sign-up" element={<SignUp />} />
        </Routes>
        <div className="version-watermark">build.sam,0.0.1</div>
      </>
    );
  }


  if (!currentUser) {
    return null; // Awaiting redirect
  }

  if (currentUser.role === 'access_admin') {
    return (
      <AdminLayout>
        <Suspense fallback={<div />}>
          <AccountRequests />
        </Suspense>
      </AdminLayout>
    );
  }

  return (
    <div className="app-layout">
      <WorkflowErrorToast />
      <NotificationLiveAlerts />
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
            <Route path="/leadership/decisions" element={<RouteGuard allowedRoles={['Leadership']}><LeadershipBriefing decisionsOnly /></RouteGuard>} />
            <Route path="/dashboard/pmo" element={<RouteGuard allowedRoles={['PMO']}><PMOOperationalDashboard /></RouteGuard>} />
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
              <RouteGuard allowedRoles={['Manager', 'Leadership', 'PMO']}>
                {String(currentUser.role).toLowerCase() === 'pmo' ? <PMOOperationalAnalytics /> : <Analytics />}
              </RouteGuard>
            } />
            <Route path="/projects" element={<Projects />} />
            <Route path="/projects/:id" element={<ProjectDetail />} />
            <Route path="/tasks" element={
              <RouteGuard allowedRoles={['Team Member', 'Manager', 'PMO', 'Leadership']}>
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
            <Route path="/expenses" element={<Expenses />} />
            <Route path="/budget" element={
              <RouteGuard allowedRoles={['Leadership', 'Manager']}>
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

export default function App() { return <AppErrorBoundary><Suspense fallback={<FullPageLoader />}><AppContent /></Suspense></AppErrorBoundary>; }
