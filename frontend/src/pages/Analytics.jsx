import { formatRupees } from '../utils/currency.js';
import { useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { getPortfolioMetrics } from '../utils/aiEngine';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, 
  PieChart, Pie, Cell, Label
} from 'recharts';
import { 
  ChartContainer, ChartTooltip, ChartTooltipContent 
} from '../components/ui/chart';
import { 
  IndianRupee, Users, Award,
  Activity, Sparkles
} from 'lucide-react';
import { SpotlightCard } from '../components/ui/spotlight';

const money = value => {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.max(0, amount) : 0;
};

const isOpen = status => !['Resolved', 'Closed', 'Completed'].includes(status);

function isOverdue(task) {
  if (task.status === 'Completed') return false;
  const deadline = task.due_date || task.deadline;
  if (!deadline) return false;
  const date = new Date(deadline);
  if (Number.isNaN(date.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return date < today;
}

function observedBottlenecks(tasks, escalations) {
  const blocked = tasks.filter(task => task.status === 'Blocked');
  const overdue = tasks.filter(isOverdue);
  const openEscalations = escalations.filter(item => isOpen(item.status));
  return [
    { process: 'Blocked tasks', items: blocked, unit: 'tasks', severity: 'High', recommendation: 'Review the blocker and assign a resolution owner.' },
    { process: 'Overdue tasks', items: overdue, unit: 'tasks', severity: 'High', recommendation: 'Agree a recovery date with the project owner.' },
    { process: 'Open escalations', items: openEscalations, unit: 'escalations', severity: 'Critical', recommendation: 'Review the escalation owner and next action.' }
  ].filter(item => item.items.length > 0).map(item => ({
    ...item,
    count: item.items.length,
    impactedProjects: new Set(item.items.map(record => record.projectId).filter(Boolean)).size
  }));
}


export default function Analytics() {
  const { state } = useApp();
  const { projects, users, tasks, risks, escalations, budgetData } = state;

  // Compute portfolio-wide metrics
  const metrics = useMemo(() => {
    return getPortfolioMetrics(projects, tasks, risks, escalations, users);
  }, [projects, tasks, risks, escalations, users]);

  const projectFinancials = useMemo(() => projects.map(project => {
    const allocation = budgetData?.[project.id];
    return {
      name: project.code || project.name,
      total: money(allocation?.total ?? project.budget),
      spent: money(allocation?.spent ?? project.spent),
      monthlyBurn: money(allocation?.monthlyBurn)
    };
  }), [projects, budgetData]);

  const totalAllocated = projectFinancials.reduce((sum, item) => sum + item.total, 0);
  const totalSpent = projectFinancials.reduce((sum, item) => sum + item.spent, 0);
  const budgetPct = totalAllocated > 0 ? Math.round(totalSpent / totalAllocated * 100) : 0;

  const bottlenecks = useMemo(() => observedBottlenecks(tasks, escalations), [tasks, escalations]);

  // Budget vs spend, in lakhs for the chart only.
  const budgetSpendData = projectFinancials.map(item => ({
    name: item.name,
    budget: item.total / 100000,
    spent: item.spent / 100000
  }));

  const budgetConfig = {
    budget: {
      label: "Budget (L)",
      color: "var(--brand-primary)"
    },
    spent: {
      label: "Spent (L)",
      color: "#a3e635"
    }
  };

  // 2. Resource Load Capacity Data
  const resourceLoadData = useMemo(() => {
    return users
      .filter(u => u.role !== 'leadership' && u.workload !== null && u.workload !== undefined && Number.isFinite(Number(u.workload)))
      .map(u => ({
        name: u.name,
        workload: Number(u.workload),
      }))
      .sort((a, b) => b.workload - a.workload);
  }, [users]);
  const overloadedCount = resourceLoadData.filter(item => item.workload >= 85).length;

  const workloadConfig = {
    workload: {
      label: "Workload Capacity (%)",
      color: "var(--brand-primary)"
    }
  };

  const getWorkloadColor = (val) => {
    if (val < 60) return "var(--success)";
    if (val < 85) return "var(--warning)";
    return "var(--danger)";
  };

  // 3. Portfolio Health Donut Data
  const healthData = useMemo(() => {
    const counts = projects.reduce((acc, p) => {
      acc[p.health] = (acc[p.health] || 0) + 1;
      return acc;
    }, {});
    
    return [
      { name: "On Track", value: counts["On Track"] || 0, color: "var(--success)" },
      { name: "At Risk", value: counts["At Risk"] || 0, color: "var(--warning)" },
      { name: "Delayed", value: counts["Delayed"] || 0, color: "var(--danger)" }
    ].filter(item => item.value > 0);
  }, [projects]);

  const healthConfig = {
    "On Track": { label: "On Track", color: "var(--success)" },
    "At Risk": { label: "At Risk", color: "var(--warning)" },
    "Delayed": { label: "Delayed", color: "var(--danger)" }
  };

  // Monthly burn is the recorded plan for each project, not historical spend.
  const burnPlanData = projectFinancials
    .filter(item => item.monthlyBurn > 0)
    .map(item => ({ name: item.name, burn: item.monthlyBurn / 100000 }));

  const burnConfig = {
    burn: {
      label: "Monthly Burn Plan (L)",
      color: "var(--brand-primary)"
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', paddingBottom: '48px' }}>
      {/* Page Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--text-primary)', marginBottom: '4px' }}>
            Portfolio Intelligence & Analytics
          </h1>
          <p style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
            Current project budgets, team workload, delivery health and open blockers.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', backgroundColor: 'var(--bg-elevated)', padding: '6px 12px', borderRadius: '20px', border: '1px solid var(--border)' }}>
          <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--success)', display: 'inline-block' }}></span>
          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>CURRENT DATA</span>
        </div>
      </div>

      {/* Top Level KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
        {/* KPI 1: Budget */}
        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Allocated Capital</span>
            <IndianRupee size={16} style={{ color: 'var(--brand-primary)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value">{formatRupees(totalAllocated, { unit: 'lakh' })}</span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              across {projects.length} projects
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: '100%', background: 'var(--brand-primary)' }} />
          </div>
        </SpotlightCard>

        {/* KPI 2: Spent */}
        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Actual Expenditure</span>
            <Activity size={16} style={{ color: budgetPct > 90 ? 'var(--danger)' : 'var(--brand-primary)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: budgetPct > 90 ? 'var(--danger)' : 'inherit' }}>
              {formatRupees(totalSpent, { unit: 'lakh' })}
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {budgetPct}% utilized
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ 
              width: `${Math.min(100, budgetPct)}%`,
              background: budgetPct > 90 ? 'var(--danger)' : 'var(--brand-primary)'
            }} />
          </div>
        </SpotlightCard>

        {/* KPI 3: Overloaded */}
        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Overloaded Resources</span>
            <Users size={16} style={{ color: overloadedCount > 0 ? 'var(--danger)' : 'var(--text-muted)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: overloadedCount > 0 ? 'var(--danger)' : 'inherit' }}>
              {overloadedCount}
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {resourceLoadData.length === 0 ? 'no workload data' : overloadedCount > 0 ? '≥85% workload' : 'all nominal'}
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ 
              width: `${resourceLoadData.length > 0 ? Math.min(100, Math.round((overloadedCount / resourceLoadData.length) * 100)) : 0}%`,
              background: overloadedCount > 0 ? 'var(--danger)' : 'var(--success)'
            }} />
          </div>
        </SpotlightCard>

        {/* KPI 4: Health */}
        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Overall Health Index</span>
            <Award size={16} style={{ color: metrics.avgHealth >= 75 ? 'var(--success)' : 'var(--warning)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: metrics.avgHealth >= 75 ? 'var(--success)' : 'var(--warning)' }}>
              {metrics.avgHealth}%
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              average delivery score
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ 
              width: `${Math.min(100, metrics.avgHealth)}%`, 
              background: metrics.avgHealth >= 75 ? 'var(--success)' : 'var(--warning)' 
            }} />
          </div>
        </SpotlightCard>
      </div>

      {/* Main Charts Dashboard */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(450px, 1fr))', gap: '20px' }}>
        
        {/* Chart 1: Budget vs Spend */}
        <SpotlightCard className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <h2 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>Budget Execution by Project</h2>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Allocated funds vs actual spend in ₹ lakh</p>
          </div>
          <div style={{ height: '240px', width: '100%' }}>
            {budgetSpendData.length === 0 ? (
              <div style={{ height: '100%', display: 'grid', placeItems: 'center', color: 'var(--text-muted)' }}>No projects are available in this workspace.</div>
            ) : (
              <ChartContainer id="budget-chart" config={budgetConfig} style={{ width: '100%', height: '100%' }} className="aspect-auto h-full w-full">
              <BarChart data={budgetSpendData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" />
                <YAxis tickFormatter={value => formatRupees(value * 100000, { unit: 'lakh', decimals: 0 })} width={90} />
                <ChartTooltip content={<ChartTooltipContent formatter={(value, name) => <><span>{name === 'budget' ? 'Allocated' : name === 'spent' ? 'Spent' : 'Burn'}</span><strong>{formatRupees(value * 100000, { unit: 'lakh' })}</strong></>} />} />
                <Bar dataKey="budget" fill="var(--brand-primary)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="spent" fill="#a3e635" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
              </ChartContainer>
            )}
          </div>
        </SpotlightCard>

        {/* Chart 2: Resource Workload */}
        <SpotlightCard className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <h2 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>Team Workload & Bandwidth</h2>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Current allocation metrics against safety thresholds</p>
          </div>
          <div style={{ height: '240px', width: '100%' }}>
            {resourceLoadData.length === 0 ? (
              <div style={{ height: '100%', display: 'grid', placeItems: 'center', color: 'var(--text-muted)' }}>No workload data is available for this workspace.</div>
            ) : (
              <ChartContainer id="workload-chart" config={workloadConfig} style={{ width: '100%', height: '100%' }} className="aspect-auto h-full w-full">
              <BarChart data={resourceLoadData} layout="vertical" margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} unit="%" />
                <YAxis dataKey="name" type="category" width={90} tick={{ fontSize: 11 }} />
                <ChartTooltip content={<ChartTooltipContent hideIndicator={true} />} />
                <Bar dataKey="workload" radius={[0, 4, 4, 0]} isAnimationActive={false}>
                  {resourceLoadData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={getWorkloadColor(entry.workload)} />
                  ))}
                </Bar>
              </BarChart>
              </ChartContainer>
            )}
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '16px', fontSize: '11px', color: 'var(--text-secondary)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--success)' }}></span>
              <span>Safe (&lt;60%)</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--warning)' }}></span>
              <span>Warning (60%-84%)</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--danger)' }}></span>
              <span>Overloaded (≥85%)</span>
            </div>
          </div>
        </SpotlightCard>

        {/* Chart 3: Portfolio Health */}
        <SpotlightCard className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <h2 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>Portfolio Delivery Health</h2>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Breakdown of recorded project health</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around', height: '240px' }}>
            {healthData.length === 0 ? (
              <div style={{ color: 'var(--text-muted)' }}>No project health data is available in this workspace.</div>
            ) : (<>
            <div style={{ height: '100%', width: '60%' }}>
              <ChartContainer id="health-chart" config={healthConfig} style={{ width: '100%', height: '100%' }} className="aspect-auto h-full w-full">
                <PieChart>
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Pie
                    data={healthData}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={85}
                    paddingAngle={3}
                    dataKey="value"
                    isAnimationActive={false}
                  >
                    {healthData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                    <Label
                      content={({ viewBox }) => {
                        const { cx, cy } = viewBox || {};
                        return (
                          <g>
                            <text
                              x={cx}
                              y={cy - 5}
                              textAnchor="middle"
                              dominantBaseline="middle"
                              fill="var(--text-primary)"
                              style={{ fontSize: '24px', fontWeight: 800, fontFamily: 'var(--font-sans)' }}
                            >
                              {projects.length}
                            </text>
                            <text
                              x={cx}
                              y={cy + 15}
                              textAnchor="middle"
                              dominantBaseline="middle"
                              fill="var(--text-muted)"
                              style={{ fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', fontFamily: 'var(--font-sans)', letterSpacing: '0.05em' }}
                            >
                              TOTAL
                            </text>
                          </g>
                        );
                      }}
                    />
                  </Pie>
                </PieChart>
              </ChartContainer>
            </div>
            
            {/* Legend / Breakdown List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', minWidth: '120px' }}>
              {healthData.map((item, index) => (
                <div key={index} style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: item.color }}></span>
                    <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>{item.name}</span>
                  </div>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '16px' }}>
                    {item.value} {item.value === 1 ? 'Project' : 'Projects'} ({Math.round((item.value / projects.length) * 100)}%)
                  </span>
                </div>
              ))}
            </div>
            </>)}
          </div>
        </SpotlightCard>

        {/* Chart 4: Recorded monthly burn plans */}
        <SpotlightCard className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <h2 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>Monthly Burn Plan by Project</h2>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Recorded monthly budget plans in ₹ lakh</p>
          </div>
          <div style={{ height: '240px', width: '100%' }}>
            {burnPlanData.length === 0 ? (
              <div style={{ height: '100%', display: 'grid', placeItems: 'center', color: 'var(--text-muted)' }}>No monthly burn plans have been recorded.</div>
            ) : (
              <ChartContainer id="burn-chart" config={burnConfig} style={{ width: '100%', height: '100%' }} className="aspect-auto h-full w-full">
                <BarChart data={burnPlanData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" />
                  <YAxis tickFormatter={value => formatRupees(value * 100000, { unit: 'lakh', decimals: 0 })} width={90} />
                  <ChartTooltip content={<ChartTooltipContent formatter={value => formatRupees(value * 100000, { unit: 'lakh' })} />} />
                  <Bar dataKey="burn" fill="var(--brand-primary)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ChartContainer>
            )}
          </div>
        </SpotlightCard>
      </div>

      {/* Observed delivery bottlenecks */}
      <SpotlightCard className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Sparkles size={16} style={{ color: 'var(--brand-primary)' }} />
          <h2 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>Delivery Bottlenecks</h2>
        </div>
        <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '-8px' }}>
          Current blocked tasks, overdue tasks and open escalations in this workspace.
        </p>

        {(!bottlenecks || bottlenecks.length === 0) ? (
          <div style={{
            padding: '24px',
            textAlign: 'center',
            color: 'var(--text-muted)',
            fontSize: '13px',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-elevated)',
            border: '1px dashed var(--border)'
          }}>
            No blocked or overdue tasks or open escalations were found.
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
            {bottlenecks.map((b, idx) => {
              const isCrit = b.severity === 'Critical';
              const isHigh = b.severity === 'High';
              const isMed = b.severity === 'Medium';
              const badgeColor = isCrit ? 'var(--danger)' : isHigh ? 'var(--warning)' : isMed ? 'var(--info)' : 'var(--text-secondary)';
              const badgeBg = isCrit ? 'var(--danger-dim)' : isHigh ? 'var(--warning-dim)' : 'var(--bg-card)';
              const badgeBorder = isCrit ? 'var(--danger-border)' : isHigh ? 'var(--warning-border)' : 'var(--border)';

              return (
                <div key={idx} style={{
                  padding: '14px 18px', borderRadius: '10px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  display: 'flex', flexDirection: 'column', gap: '10px'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>{b.process}</span>
                    <span style={{
                      fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '10px',
                      backgroundColor: badgeBg,
                      color: badgeColor,
                      border: `1px solid ${badgeBorder}`
                    }}>
                      {b.severity}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'baseline' }}>
                    <span style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>{b.count} {b.unit}</span>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>across {b.impactedProjects} projects</span>
                  </div>
                  <div style={{
                    fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.4,
                    padding: '8px 12px', borderRadius: '6px', backgroundColor: 'var(--bg-card)',
                    border: '1px solid var(--border)'
                  }}>
                    <strong style={{ color: 'var(--brand-primary)' }}>Next action:</strong> {b.recommendation}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SpotlightCard>
    </div>
  );
}
