import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  AreaChart, Area, ResponsiveContainer
} from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '../components/ui/chart';
import {
  Brain, Zap, Target, TrendingUp, Users, Award,
  AlertTriangle, Clock, ArrowUpRight, Cpu, Gauge,
  BarChart3, RefreshCw, HeartPulse, Sparkles, AlertOctagon, HelpCircle
} from 'lucide-react';
import {
  getEffortAnalytics,
  predictETA,
  getResourceProfiles,
  recommendBestResource,
  getProjectPlanningInsights,
  getProcessBottlenecks,
  predictProjectRisks,
  getSelfHealingActions,
  getModelAccuracy,
  getExecutiveInsights
} from '../utils/learningEngine';

// ─── Animated Counter Hook ────────────────────────────────────────
function useAnimatedCounter(target, duration = 1200, decimals = 0) {
  const [value, setValue] = useState(0);
  const rafRef = useRef(null);
  const startRef = useRef(null);

  useEffect(() => {
    if (target == null || isNaN(target)) { setValue(0); return; }
    const numTarget = Number(target);
    startRef.current = performance.now();
    const animate = (now) => {
      const elapsed = now - startRef.current;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(numTarget * eased);
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(animate);
      }
    };
    rafRef.current = requestAnimationFrame(animate);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [target, duration]);

  return decimals > 0 ? value.toFixed(decimals) : Math.round(value);
}

// ─── Circular Gauge Component ─────────────────────────────────────
function CircularGauge({ value, size = 80, strokeWidth = 6, color = 'var(--accent)', label }) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.min(Math.max(value, 0), 100);
  const offset = circumference - (progress / 100) * circumference;
  const animatedVal = useAnimatedCounter(progress, 1400, 1);

  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={radius}
          fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={strokeWidth} />
        <circle cx={size / 2} cy={size / 2} r={radius}
          fill="none" stroke={color} strokeWidth={strokeWidth}
          strokeDasharray={circumference} strokeDashoffset={offset}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 1.4s cubic-bezier(0.22, 1, 0.36, 1)' }} />
      </svg>
      <div style={{
        position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center'
      }}>
        <span style={{ fontSize: size * 0.22, fontWeight: 700, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>
          {animatedVal}%
        </span>
        {label && <span style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 1 }}>{label}</span>}
      </div>
    </div>
  );
}

// ─── Pulsing Badge ────────────────────────────────────────────────
function PulsingBadge({ text, color = 'var(--success)' }) {
  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      padding: '4px 12px', borderRadius: 20,
      background: `linear-gradient(135deg, ${color}18, ${color}08)`,
      border: `1px solid ${color}40`,
    }}>
      <span style={{
        width: 7, height: 7, borderRadius: '50%', backgroundColor: color,
        boxShadow: `0 0 8px ${color}90`,
        animation: 'pulse-glow 2s ease-in-out infinite',
      }} />
      <span style={{ fontSize: 11, fontWeight: 600, color, fontFamily: 'var(--font-mono)', letterSpacing: '0.05em' }}>
        {text}
      </span>
    </div>
  );
}

// ─── Severity/Impact Badge ────────────────────────────────────────
function SeverityBadge({ level }) {
  const colors = {
    High: 'var(--danger)', Critical: 'var(--danger)',
    Medium: 'var(--warning)',
    Low: 'var(--success)',
    Excellent: '#10b981', Good: '#86BC24', Developing: '#6b7280'
  };
  const c = colors[level] || 'var(--text-muted)';
  return (
    <span style={{
      display: 'inline-block', padding: '2px 10px', borderRadius: 12, fontSize: 11,
      fontWeight: 600, backgroundColor: `${c}18`, color: c, border: `1px solid ${c}30`,
    }}>
      {level}
    </span>
  );
}

// ─── Glassmorphism Card ───────────────────────────────────────────
function GlassCard({ children, style, gradient, onClick, hover = true, ...rest }) {
  const [hovered, setHovered] = useState(false);
  return (
    <div
      onMouseEnter={() => hover && setHovered(true)}
      onMouseLeave={() => hover && setHovered(false)}
      onClick={onClick}
      style={{
        background: gradient || 'rgba(255,255,255,0.03)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        borderRadius: 14,
        border: '1px solid rgba(255,255,255,0.06)',
        padding: 20,
        transition: 'all 0.3s cubic-bezier(0.22, 1, 0.36, 1)',
        transform: hovered ? 'translateY(-2px)' : 'translateY(0)',
        boxShadow: hovered
          ? '0 20px 40px rgba(0,0,0,0.3), 0 0 0 1px rgba(255,255,255,0.08)'
          : '0 4px 16px rgba(0,0,0,0.15)',
        ...style,
      }}
      {...rest}
    >
      {children}
    </div>
  );
}

// ─── Tab Button ───────────────────────────────────────────────────
function TabButton({ active, icon: Icon, label, onClick }) {
  return (
    <button
      onClick={onClick}
      style={{
        display: 'flex', alignItems: 'center', gap: 8, padding: '10px 18px',
        borderRadius: 10, border: 'none', cursor: 'pointer',
        fontSize: 13, fontWeight: active ? 600 : 500,
        fontFamily: 'inherit', letterSpacing: '-0.01em',
        color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
        background: active
          ? 'linear-gradient(135deg, rgba(139,92,246,0.15), rgba(59,130,246,0.1))'
          : 'transparent',
        borderBottom: active ? '2px solid var(--accent)' : '2px solid transparent',
        transition: 'all 0.25s ease',
      }}
    >
      <Icon size={16} style={{ opacity: active ? 1 : 0.6 }} />
      {label}
    </button>
  );
}

// ─── KPI Card ─────────────────────────────────────────────────────
function KPICard({ icon: Icon, label, value, suffix = '%', subtext, color = 'var(--accent)', gauge = false }) {
  const animated = useAnimatedCounter(value, 1600, 1);

  return (
    <GlassCard style={{ display: 'flex', alignItems: 'center', gap: 16, padding: 18 }}>
      {gauge ? (
        <CircularGauge value={value} size={64} color={color} />
      ) : (
        <div style={{
          width: 48, height: 48, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: `linear-gradient(135deg, ${color}22, ${color}08)`,
          border: `1px solid ${color}30`,
        }}>
          <Icon size={22} style={{ color }} />
        </div>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
          {label}
        </div>
        <div style={{ fontSize: 26, fontWeight: 700, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', lineHeight: 1.1, marginTop: 2 }}>
          {animated}{suffix}
        </div>
        {subtext && (
          <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 3 }}>{subtext}</div>
        )}
      </div>
    </GlassCard>
  );
}

// ═══════════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════════
export default function AILearningEngine() {
  const { state } = useApp();
  const { projects, tasks, users, risks, escalations, taskCompletionHistory = [] } = state;
  const [activeTab, setActiveTab] = useState('overview');

  // ─── Form state for ETA Predictor ──────────────────────────────
  const [etaForm, setEtaForm] = useState({ taskType: 'API', complexity: 'Medium', priority: 3, assigneeId: '' });

  // ─── Computed data ─────────────────────────────────────────────
  const effortAnalytics = useMemo(() => getEffortAnalytics(taskCompletionHistory), [taskCompletionHistory]);
  const resourceProfiles = useMemo(() => getResourceProfiles(taskCompletionHistory, users), [taskCompletionHistory, users]);
  const modelAccuracy = useMemo(() => getModelAccuracy(taskCompletionHistory), [taskCompletionHistory]);
  
  const executiveInsights = useMemo(
    () => getExecutiveInsights(projects, tasks, users, taskCompletionHistory, risks, escalations),
    [projects, tasks, users, taskCompletionHistory, risks, escalations]
  );
  
  const bottlenecks = useMemo(
    () => getProcessBottlenecks(taskCompletionHistory, tasks, escalations),
    [taskCompletionHistory, tasks, escalations]
  );

  // ETA Prediction (reactive to form)
  const etaPrediction = useMemo(() => {
    if (!etaForm.taskType || !etaForm.complexity) return null;
    const pseudoTask = {
      taskType: etaForm.taskType,
      complexity: etaForm.complexity,
      priority: etaForm.priority,
      assigneeId: etaForm.assigneeId || undefined,
    };
    return predictETA(pseudoTask, taskCompletionHistory, users);
  }, [etaForm, taskCompletionHistory, users]);

  // Project forecasts
  const projectForecasts = useMemo(() => {
    return projects.map(p => {
      const projectTasks = tasks.filter(t => t.projectId === p.id);
      const insights = getProjectPlanningInsights(p, projectTasks, users, taskCompletionHistory);
      const riskPrediction = predictProjectRisks(p, projectTasks, taskCompletionHistory);
      return { project: p, insights, riskPrediction };
    });
  }, [projects, tasks, users, taskCompletionHistory]);

  // Self-healing: find delayed or blocked tasks
  const selfHealingData = useMemo(() => {
    const delayedTasks = tasks.filter(t =>
      t.status === 'Blocked' || t.status === 'Delayed' ||
      (t.status === 'In Progress' && t.progress < 30)
    );
    return delayedTasks.slice(0, 12).map(t => {
      const project = projects.find(p => p.id === t.projectId);
      const healing = getSelfHealingActions(t, project, tasks, taskCompletionHistory, users);
      return { task: t, project, healing };
    });
  }, [tasks, projects, taskCompletionHistory, users]);

  // ─── Inject pulse keyframes ───────────────────────────────────
  useEffect(() => {
    const styleId = 'ai-learning-engine-keyframes';
    if (!document.getElementById(styleId)) {
      const style = document.createElement('style');
      style.id = styleId;
      style.textContent = `
        @keyframes pulse-glow {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.5; transform: scale(1.3); }
        }
        @keyframes fade-in-up {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `;
      document.head.appendChild(style);
    }
    return () => {
      const el = document.getElementById(styleId);
      if (el) el.remove();
    };
  }, []);

  const tabs = [
    { id: 'overview', label: 'Overview', icon: Brain },
    { id: 'eta', label: 'ETA Predictor', icon: Clock },
    { id: 'resources', label: 'Resource Intelligence', icon: Users },
    { id: 'forecast', label: 'Project Forecast', icon: TrendingUp },
    { id: 'process', label: 'Process Optimization', icon: RefreshCw },
    { id: 'healing', label: 'Self-Healing', icon: HeartPulse },
  ];

  return (
    <div style={{
      padding: '0 0 24px 0', display: 'flex', flexDirection: 'column', gap: 24,
      overflowY: 'auto', height: '100%', position: 'relative',
    }}>
      {/* ─── Header Banner ──────────────────────────────────────── */}
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        background: 'linear-gradient(135deg, rgba(139,92,246,0.08) 0%, rgba(134,188,36,0.06) 50%, rgba(16,185,129,0.04) 100%)',
        borderRadius: 16, padding: '20px 28px',
        border: '1px solid rgba(139,92,246,0.12)',
        backdropFilter: 'blur(20px)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{
            width: 52, height: 52, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'linear-gradient(135deg, #8b5cf6, #86BC24)',
            boxShadow: '0 8px 24px rgba(139,92,246,0.3)',
          }}>
            <Brain size={26} style={{ color: '#fff' }} />
          </div>
          <div>
            <h1 style={{
              fontSize: 22, fontWeight: 700, letterSpacing: '-0.03em',
              color: 'var(--text-primary)', margin: 0,
              background: 'linear-gradient(135deg, #c4b5fd, #93c5fd)',
              WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
            }}>
              AI Estimation & Learning Engine
            </h1>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '4px 0 0', letterSpacing: '-0.01em' }}>
              Self-improving prediction models powered by historical delivery patterns
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <PulsingBadge text="LEARNING ACTIVE" color="var(--success)" />
          <div style={{
            display: 'flex', alignItems: 'center', gap: 8, padding: '6px 14px',
            borderRadius: 20, background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.06)',
          }}>
            <Cpu size={14} style={{ color: 'var(--accent-cyan)' }} />
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>
              {modelAccuracy?.totalDataPoints || taskCompletionHistory.length} data points
            </span>
          </div>
        </div>
      </div>

      {/* ─── Tab Navigation ─────────────────────────────────────── */}
      <div style={{
        display: 'flex', gap: 4, padding: 4, borderRadius: 12,
        background: 'rgba(255,255,255,0.02)',
        border: '1px solid rgba(255,255,255,0.04)',
        overflowX: 'auto',
      }}>
        {tabs.map(tab => (
          <TabButton
            key={tab.id}
            active={activeTab === tab.id}
            icon={tab.icon}
            label={tab.label}
            onClick={() => setActiveTab(tab.id)}
          />
        ))}
      </div>

      {/* ─── Tab Content ────────────────────────────────────────── */}
      <div style={{ animation: 'fade-in-up 0.35s ease-out' }} key={activeTab}>
        {activeTab === 'overview' && (
          <OverviewTab
            modelAccuracy={modelAccuracy}
            executiveInsights={executiveInsights}
            effortAnalytics={effortAnalytics}
          />
        )}
        {activeTab === 'eta' && (
          <ETAPredictorTab
            etaForm={etaForm}
            setEtaForm={setEtaForm}
            etaPrediction={etaPrediction}
            effortAnalytics={effortAnalytics}
            users={users}
          />
        )}
        {activeTab === 'resources' && (
          <ResourceIntelligenceTab resourceProfiles={resourceProfiles} />
        )}
        {activeTab === 'forecast' && (
          <ProjectForecastTab projectForecasts={projectForecasts} />
        )}
        {activeTab === 'process' && (
          <ProcessOptimizationTab bottlenecks={bottlenecks} />
        )}
        {activeTab === 'healing' && (
          <SelfHealingTab selfHealingData={selfHealingData} />
        )}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// TAB 1: OVERVIEW
// ═══════════════════════════════════════════════════════════════════
function OverviewTab({ modelAccuracy, executiveInsights, effortAnalytics }) {
  const accuracy = modelAccuracy?.currentAccuracy ?? 0;
  const estimationAcc = executiveInsights?.avgEstimationAccuracy ?? effortAnalytics?.overallAccuracy ?? 0;
  const successRate = executiveInsights?.projectSuccessRate ?? 0;
  const forecastAcc = executiveInsights?.forecastAccuracy ?? 0;

  // sparkline chart data
  const trendData = useMemo(() => {
    const trend = executiveInsights?.planningAccuracyTrend || modelAccuracy?.accuracyTrend || [];
    return trend.map((val, i) => ({ period: `W${i + 1}`, accuracy: val }));
  }, [executiveInsights, modelAccuracy]);

  const trendConfig = {
    accuracy: { label: 'Planning Accuracy', color: 'var(--accent)' }
  };

  // Delay by department chart data
  const delayDeptData = useMemo(() => {
    const raw = executiveInsights?.avgDelayByDepartment || {};
    return Object.entries(raw).map(([dept, days]) => ({ department: dept, avgDelay: Number(days) || 0 }));
  }, [executiveInsights]);

  const delayDeptConfig = {
    avgDelay: { label: 'Avg Delay (days)', color: 'var(--warning)' }
  };

  // Learning curve data
  const learningCurveData = useMemo(() => {
    const trend = modelAccuracy?.accuracyTrend || [];
    return trend.map((val, i) => ({ period: `Period ${i + 1}`, accuracy: val }));
  }, [modelAccuracy]);

  const learningConfig = {
    accuracy: { label: 'Model Accuracy', color: '#8b5cf6' }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* 4 KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 16 }}>
        <KPICard icon={Gauge} label="Model Accuracy" value={accuracy} color="#8b5cf6" gauge />
        <KPICard icon={Target} label="Estimation Accuracy" value={estimationAcc} color="var(--accent-cyan)" subtext="Predicted vs actual hours" />
        <KPICard icon={Award} label="Project Success Rate" value={successRate} color="var(--success)" subtext="On-time delivery rate" />
        <KPICard icon={Activity} label="Forecast Accuracy" value={forecastAcc} color="var(--info)" subtext="Completion date predictions" />
      </div>

      {/* Executive Insights Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
        {/* Projects at Risk */}
        <GlassCard>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <AlertTriangle size={18} style={{ color: 'var(--danger)' }} />
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>Projects at Risk</span>
          </div>
          <div style={{ fontSize: 36, fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--danger)', lineHeight: 1 }}>
            {executiveInsights?.projectsAtRisk ?? 0}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
            Require immediate intervention
          </div>
        </GlassCard>

        {/* Resource Utilization */}
        <GlassCard>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <Users size={18} style={{ color: 'var(--accent-cyan)' }} />
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>Resource Utilization</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
            <span style={{ fontSize: 36, fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--text-primary)', lineHeight: 1 }}>
              {executiveInsights?.resourceUtilization ?? 0}
            </span>
            <span style={{ fontSize: 14, color: 'var(--text-muted)' }}>%</span>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
            Overall workforce capacity usage
          </div>
        </GlassCard>

        {/* Most Efficient Team */}
        <GlassCard>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <Award size={18} style={{ color: 'var(--success)' }} />
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>Most Efficient Team</span>
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--success)', lineHeight: 1.2 }}>
            {executiveInsights?.mostEfficientTeam || 'N/A'}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
            Highest on-time delivery ratio
          </div>
        </GlassCard>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(450px, 1fr))', gap: 16 }}>
        {/* Planning Accuracy Trend */}
        <GlassCard>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
            <TrendingUp size={18} style={{ color: 'var(--accent)' }} />
            <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>Planning Accuracy Trend</span>
          </div>
          {trendData.length > 1 ? (
            <ChartContainer config={trendConfig} style={{ width: '100%', height: 150 }}>
              <AreaChart data={trendData} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <Area type="monotone" dataKey="accuracy" stroke="var(--accent)" fill="url(#trendFill)" strokeWidth={2} dot={false} />
                <ChartTooltip content={<ChartTooltipContent />} />
              </AreaChart>
            </ChartContainer>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 150, color: 'var(--text-muted)', fontSize: 12 }}>
              Insufficient data for trend
            </div>
          )}
        </GlassCard>

        {/* Avg Delay by Department */}
        <GlassCard>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
            <BarChart3 size={18} style={{ color: 'var(--warning)' }} />
            <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>Delay by Department (Days)</span>
          </div>
          {delayDeptData.length > 0 ? (
            <ChartContainer config={delayDeptConfig} style={{ width: '100%', height: 150 }}>
              <BarChart data={delayDeptData} layout="vertical" margin={{ top: 0, right: 10, bottom: 0, left: 10 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="department" width={90} tick={{ fill: 'var(--text-secondary)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Bar dataKey="avgDelay" fill="var(--warning)" radius={[0, 4, 4, 0]} barSize={14} />
                <ChartTooltip content={<ChartTooltipContent />} />
              </BarChart>
            </ChartContainer>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 150, color: 'var(--text-muted)', fontSize: 12 }}>
              No delay data available
            </div>
          )}
        </GlassCard>
      </div>

      {/* Model Learning Curve */}
      <GlassCard>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 36, height: 36, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: 'linear-gradient(135deg, #8b5cf620, #86bc2410)',
              border: '1px solid rgba(139,92,246,0.2)',
            }}>
              <Brain size={18} style={{ color: '#8b5cf6' }} />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>Model Learning Curve</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Accuracy improvement over training periods</div>
            </div>
          </div>
          {modelAccuracy?.lastRetrained && (
            <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <RefreshCw size={12} /> Last retrained: {modelAccuracy.lastRetrained}
            </div>
          )}
        </div>
        {learningCurveData.length > 1 ? (
          <ChartContainer config={learningConfig} style={{ width: '100%', height: 200 }}>
            <AreaChart data={learningCurveData} margin={{ top: 8, right: 16, bottom: 8, left: 16 }}>
              <defs>
                <linearGradient id="learningGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#8b5cf6" stopOpacity={0.25} />
                  <stop offset="100%" stopColor="#8b5cf6" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="rgba(255,255,255,0.04)" strokeDasharray="3 3" />
              <XAxis dataKey="period" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} domain={[0, 100]} />
              <Area type="monotone" dataKey="accuracy" stroke="#8b5cf6" fill="url(#learningGrad)" strokeWidth={2.5} dot={{ fill: '#8b5cf6', r: 3, strokeWidth: 0 }} activeDot={{ r: 5, fill: '#8b5cf6', stroke: '#fff', strokeWidth: 2 }} />
              <ChartTooltip content={<ChartTooltipContent />} />
            </AreaChart>
          </ChartContainer>
        ) : (
          <div style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            height: 200, gap: 12, color: 'var(--text-muted)',
          }}>
            <Brain size={32} style={{ opacity: 0.3 }} />
            <span style={{ fontSize: 13 }}>Complete more tasks to generate learning curve data</span>
          </div>
        )}
      </GlassCard>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// TAB 2: ETA PREDICTOR
// ═══════════════════════════════════════════════════════════════════
function ETAPredictorTab({ etaForm, setEtaForm, etaPrediction, effortAnalytics, users }) {
  const taskTypes = ['API', 'Frontend', 'Backend', 'Testing', 'Design', 'Database', 'DevOps', 'Documentation'];
  const complexities = ['Low', 'Medium', 'High'];

  // Effort by task type chart data
  const effortByTypeData = useMemo(() => {
    if (!effortAnalytics?.byTaskType) return [];
    return Object.entries(effortAnalytics.byTaskType).map(([type, data]) => ({
      type,
      estimated: Number((data.avgEstimated || 0).toFixed(1)),
      actual: Number((data.avgActual || 0).toFixed(1)),
    }));
  }, [effortAnalytics]);

  const effortConfig = {
    estimated: { label: 'Avg Estimated', color: 'var(--accent)' },
    actual: { label: 'Avg Actual', color: 'var(--accent-cyan)' },
  };

  const formComplete = etaForm.taskType && etaForm.complexity;

  const selectStyle = {
    width: '100%', padding: '10px 14px', borderRadius: 10,
    border: '1px solid rgba(255,255,255,0.08)',
    background: 'rgba(255,255,255,0.04)', color: 'var(--text-primary)',
    fontSize: 13, fontFamily: 'inherit', outline: 'none',
    transition: 'border-color 0.2s',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 24 }}>
        {/* Form */}
        <GlassCard gradient="linear-gradient(135deg, rgba(139,92,246,0.05), rgba(59,130,246,0.03))">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
            <Zap size={20} style={{ color: 'var(--accent)' }} />
            <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)' }}>Predict Task Duration</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>Task Type</label>
              <select
                style={selectStyle}
                value={etaForm.taskType}
                onChange={e => setEtaForm(f => ({ ...f, taskType: e.target.value }))}
              >
                <option value="">Select task type...</option>
                {taskTypes.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>Complexity</label>
              <select
                style={selectStyle}
                value={etaForm.complexity}
                onChange={e => setEtaForm(f => ({ ...f, complexity: e.target.value }))}
              >
                <option value="">Select complexity...</option>
                {complexities.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>Priority (1-5)</label>
              <select
                style={selectStyle}
                value={etaForm.priority}
                onChange={e => setEtaForm(f => ({ ...f, priority: Number(e.target.value) }))}
              >
                {[1, 2, 3, 4, 5].map(p => <option key={p} value={p}>P{p} {p === 1 ? '(Critical)' : p === 5 ? '(Low)' : ''}</option>)}
              </select>
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>Assignee (Optional)</label>
              <select
                style={selectStyle}
                value={etaForm.assigneeId}
                onChange={e => setEtaForm(f => ({ ...f, assigneeId: e.target.value }))}
              >
                <option value="">Auto-select best resource</option>
                {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </div>
          </div>
        </GlassCard>

        {/* Prediction Result */}
        <GlassCard gradient={formComplete
          ? 'linear-gradient(135deg, rgba(16,185,129,0.06), rgba(59,130,246,0.04))'
          : undefined
        }>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
            <Target size={20} style={{ color: 'var(--accent-cyan)' }} />
            <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)' }}>AI Prediction</span>
          </div>

          {etaPrediction ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20, padding: '16px 0' }}>
              {/* Big predicted hours */}
              <div style={{ textAlign: 'center' }}>
                <div style={{
                  fontSize: 56, fontWeight: 800, fontFamily: 'var(--font-mono)',
                  background: 'linear-gradient(135deg, #8b5cf6, #06b6d4)',
                  WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
                  lineHeight: 1,
                }}>
                  {etaPrediction.predictedHours}
                </div>
                <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 4 }}>predicted hours</div>
              </div>

              {/* Confidence gauge */}
              <CircularGauge
                value={etaPrediction.confidence}
                size={100}
                strokeWidth={8}
                color={etaPrediction.confidence >= 80 ? 'var(--success)' : etaPrediction.confidence >= 60 ? 'var(--warning)' : 'var(--danger)'}
                label="Confidence"
              />

              {/* Metadata */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%' }}>
                <div style={{
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  padding: '10px 14px', borderRadius: 10, background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(255,255,255,0.04)'
                }}>
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Based On</span>
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>
                    {etaPrediction.basedOn} completed tasks
                  </span>
                </div>
                <div style={{
                  padding: '10px 14px', borderRadius: 10, background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(255,255,255,0.04)', fontSize: 12, lineHeight: 1.4,
                  color: 'var(--text-secondary)'
                }}>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: 2 }}>Adjustment Logic:</div>
                  {etaPrediction.adjustmentReason}
                </div>
              </div>
            </div>
          ) : (
            <div style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              height: '80%', gap: 12, color: 'var(--text-muted)',
            }}>
              <HelpCircle size={32} style={{ opacity: 0.3 }} />
              <span style={{ fontSize: 13 }}>Fill out the form to generate a prediction</span>
            </div>
          )}
        </GlassCard>
      </div>

      {/* Historical effort by task type */}
      <GlassCard>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <BarChart3 size={18} style={{ color: 'var(--accent)' }} />
          <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>Avg Effort By Task Type (Hours)</span>
        </div>
        {effortByTypeData.length > 0 ? (
          <ChartContainer config={effortConfig} style={{ width: '100%', height: 220 }}>
            <BarChart data={effortByTypeData} margin={{ top: 8, right: 16, bottom: 8, left: 16 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.04)" strokeDasharray="3 3" />
              <XAxis dataKey="type" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
              <Bar dataKey="estimated" fill="var(--accent)" radius={[4, 4, 0, 0]} barSize={16} />
              <Bar dataKey="actual" fill="var(--accent-cyan)" radius={[4, 4, 0, 0]} barSize={16} />
              <ChartTooltip content={<ChartTooltipContent />} />
            </BarChart>
          </ChartContainer>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 220, color: 'var(--text-muted)', fontSize: 12 }}>
            No historical records loaded
          </div>
        )}
      </GlassCard>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// TAB 3: RESOURCE INTELLIGENCE
// ═══════════════════════════════════════════════════════════════════
function ResourceIntelligenceTab({ resourceProfiles }) {
  const taskTypes = ['API', 'Frontend', 'Backend', 'Testing', 'Design', 'Database', 'DevOps', 'Documentation'];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 16 }}>
        {resourceProfiles.map(p => (
          <GlassCard key={p.userId} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Header info */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{
                width: 44, height: 44, borderRadius: '50%', background: 'linear-gradient(135deg, var(--accent), var(--accent-cyan))',
                display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, color: '#fff', fontSize: 15
              }}>
                {p.avatar}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>{p.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{p.department}</div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Estimation Acc.</span>
                <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--accent-cyan)', fontFamily: 'var(--font-mono)' }}>{p.avgAccuracy}%</span>
              </div>
            </div>

            {/* Performance Stats */}
            <div style={{
              display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10,
              padding: '10px 14px', borderRadius: 10, background: 'rgba(255,255,255,0.02)',
              border: '1px solid rgba(255,255,255,0.04)'
            }}>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>COMPLETED TASKS</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', marginTop: 2, fontFamily: 'var(--font-mono)' }}>
                  {p.totalCompleted}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>VELOCITY FACTOR</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: p.avgVelocity >= 1.0 ? 'var(--success)' : 'var(--warning)', marginTop: 2, fontFamily: 'var(--font-mono)' }}>
                  {p.avgVelocity}x
                </div>
              </div>
            </div>

            {/* Strengths Heatmap */}
            <div>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Skills Heatmap Strengths
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {taskTypes.map(type => {
                  const strength = p.strengths[type] || 'Developing';
                  let badgeBg = 'rgba(255,255,255,0.04)';
                  let badgeText = 'var(--text-secondary)';
                  let borderCol = 'rgba(255,255,255,0.06)';

                  if (strength === 'Excellent') {
                    badgeBg = 'rgba(16,185,129,0.12)';
                    badgeText = '#10b981';
                    borderCol = 'rgba(16,185,129,0.2)';
                  } else if (strength === 'Good') {
                    badgeBg = 'rgba(134,188,36,0.12)';
                    badgeText = '#86BC24';
                    borderCol = 'rgba(134,188,36,0.2)';
                  } else if (strength === 'Medium') {
                    badgeBg = 'rgba(245,158,11,0.12)';
                    badgeText = '#f59e0b';
                    borderCol = 'rgba(245,158,11,0.2)';
                  }

                  return (
                    <span key={type} style={{
                      fontSize: 10, fontWeight: 600, padding: '3px 8px', borderRadius: 6,
                      background: badgeBg, color: badgeText, border: `1px solid ${borderCol}`
                    }}>
                      {type}
                    </span>
                  );
                })}
              </div>
            </div>
          </GlassCard>
        ))}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// TAB 4: PROJECT FORECAST
// ═══════════════════════════════════════════════════════════════════
function ProjectForecastTab({ projectForecasts }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {projectForecasts.map(item => {
        const p = item.project;
        const insights = item.insights;
        const risk = item.riskPrediction;
        
        let pColor = 'var(--success)';
        if (insights.completionProbability < 50) pColor = 'var(--danger)';
        else if (insights.completionProbability < 70) pColor = 'var(--warning)';

        return (
          <GlassCard key={p.id} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-cyan)', fontFamily: 'var(--font-mono)' }}>{p.code}</span>
                  <SeverityBadge level={p.priority} />
                </div>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', margin: '4px 0 0' }}>{p.name}</h3>
              </div>
              <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>COMPLETION PROBABILITY</div>
                  <div style={{ fontSize: 24, fontWeight: 800, color: pColor, fontFamily: 'var(--font-mono)', marginTop: 2 }}>
                    {insights.completionProbability}%
                  </div>
                </div>
                <CircularGauge value={insights.completionProbability} size={56} color={pColor} />
              </div>
            </div>

            {/* Metrics */}
            <div style={{
              display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12,
              padding: '12px 18px', borderRadius: 10, background: 'rgba(255,255,255,0.02)',
              border: '1px solid rgba(255,255,255,0.04)'
            }}>
              <div>
                <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>CURRENT PROGRESS</span>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', marginTop: 2 }}>
                  {p.progress}%
                </div>
              </div>
              <div>
                <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>RISK LEVEL</span>
                <div style={{ marginTop: 4 }}>
                  <SeverityBadge level={insights.riskLevel} />
                </div>
              </div>
              <div>
                <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>ESTIMATED DATE</span>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', marginTop: 2 }}>
                  {insights.estimatedCompletionDate}
                </div>
              </div>
              <div>
                <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>DELAY PROBABILITY</span>
                <div style={{ fontSize: 15, fontWeight: 700, color: risk.delayProbability > 60 ? 'var(--danger)' : 'var(--success)', fontFamily: 'var(--font-mono)', marginTop: 2 }}>
                  {risk.delayProbability}%
                </div>
              </div>
            </div>

            {/* Forecast Risk Factors & Recommendations */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
              {/* Risks */}
              <div>
                <h4 style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <AlertTriangle size={13} style={{ color: 'var(--warning)' }} />
                  Early Warning Signals
                </h4>
                <ul style={{ paddingLeft: 16, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {risk.reasons.map((r, idx) => (
                    <li key={idx} style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.4 }}>{r}</li>
                  ))}
                </ul>
              </div>

              {/* Recommendations */}
              <div>
                <h4 style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Sparkles size={13} style={{ color: 'var(--accent)' }} />
                  AI Optimization Strategy
                </h4>
                <ul style={{ paddingLeft: 16, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {insights.recommendations.map((rec, idx) => (
                    <li key={idx} style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.4 }}>{rec}</li>
                  ))}
                </ul>
              </div>
            </div>
          </GlassCard>
        );
      })}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// TAB 5: PROCESS OPTIMIZATION
// ═══════════════════════════════════════════════════════════════════
function ProcessOptimizationTab({ bottlenecks }) {
  // Wait times chart data
  const chartData = useMemo(() => {
    return bottlenecks.map(b => ({
      process: b.process,
      waitDays: b.avgWaitDays
    }));
  }, [bottlenecks]);

  const chartConfig = {
    waitDays: { label: 'Avg Wait Days', color: 'var(--warning)' }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 16 }}>
        {/* Table/Cards */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {bottlenecks.map((b, idx) => (
            <GlassCard key={idx} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <h4 style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>{b.process}</h4>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Impacts {b.impactedProjects} active projects</span>
                </div>
                <SeverityBadge level={b.severity} />
              </div>
              <div style={{ display: 'flex', gap: 12, alignItems: 'baseline' }}>
                <span style={{ fontSize: 22, fontWeight: 700, color: 'var(--warning)', fontFamily: 'var(--font-mono)' }}>
                  {b.avgWaitDays}
                </span>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>days average wait</span>
              </div>
              <div style={{
                fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.4,
                padding: '8px 12px', borderRadius: 8, background: 'rgba(255,255,255,0.02)',
                border: '1px solid rgba(255,255,255,0.04)', display: 'flex', gap: 6
              }}>
                <Lightbulb size={14} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 1 }} />
                <span>{b.recommendation}</span>
              </div>
            </GlassCard>
          ))}
        </div>

        {/* Bottleneck Chart */}
        <GlassCard style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <BarChart3 size={18} style={{ color: 'var(--warning)' }} />
            <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>Average Wait Duration (Days)</span>
          </div>
          {chartData.length > 0 ? (
            <div style={{ flex: 1, minHeight: 250, display: 'flex', alignItems: 'center' }}>
              <ChartContainer config={chartConfig} style={{ width: '100%', height: 260 }}>
                <BarChart data={chartData} layout="vertical" margin={{ top: 8, right: 10, bottom: 8, left: 10 }}>
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="process" width={110} tick={{ fill: 'var(--text-secondary)', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Bar dataKey="waitDays" fill="var(--warning)" radius={[0, 4, 4, 0]} barSize={16} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                </BarChart>
              </ChartContainer>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--text-muted)' }}>
              No bottleneck data loaded
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// TAB 6: SELF-HEALING
// ═══════════════════════════════════════════════════════════════════
function SelfHealingTab({ selfHealingData }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {selfHealingData.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {selfHealingData.map((item, idx) => (
            <GlassCard key={idx} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Header info */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-cyan)', fontFamily: 'var(--font-mono)' }}>
                      {item.project?.code || 'IND'}
                    </span>
                    <SeverityBadge level={item.task.priority} />
                    <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>Task ID: {item.task.id}</span>
                  </div>
                  <h4 style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', margin: '4px 0 0' }}>{item.task.title}</h4>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--danger)' }}>
                  <AlertOctagon size={16} />
                  <span style={{ fontSize: 12, fontWeight: 600 }}>{item.healing.detected}</span>
                </div>
              </div>

              {/* Corrective actions list */}
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Self-Healing Corrective Recommendations
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {item.healing.actions.map((act, actIdx) => (
                    <div key={actIdx} style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      padding: '10px 14px', borderRadius: 8, background: 'rgba(255,255,255,0.02)',
                      border: '1px solid rgba(255,255,255,0.04)', flexWrap: 'wrap', gap: 12
                    }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flex: 1, minWidth: 0 }}>
                        <span style={{
                          width: 18, height: 18, borderRadius: '50%', backgroundColor: 'rgba(139,92,246,0.15)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10,
                          fontWeight: 700, color: 'var(--accent)', flexShrink: 0
                        }}>
                          {actIdx + 1}
                        </span>
                        <span style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.4 }}>{act.action}</span>
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>IMPACT</span>
                          <SeverityBadge level={act.impact} />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>EFFORT</span>
                          <span style={{
                            display: 'inline-block', padding: '2px 8px', borderRadius: 8, fontSize: 10,
                            fontWeight: 600, backgroundColor: 'rgba(255,255,255,0.06)', color: 'var(--text-secondary)'
                          }}>
                            {act.effort}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </GlassCard>
          ))}
        </div>
      ) : (
        <GlassCard style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: 250, gap: 12 }}>
          <HeartPulse size={36} style={{ color: 'var(--success)', opacity: 0.3 }} />
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>No delayed or blocked tasks currently require healing. Excellent pipeline velocity!</span>
        </GlassCard>
      )}
    </div>
  );
}
