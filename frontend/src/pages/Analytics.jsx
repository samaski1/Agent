import React, { useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { getPortfolioMetrics } from '../utils/aiEngine';
import { getProcessBottlenecks } from '../utils/learningEngine';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, 
  PieChart, Pie, Cell, AreaChart, Area, Label
} from 'recharts';
import { 
  ChartContainer, ChartTooltip, ChartTooltipContent 
} from '../components/ui/chart';
import { 
  DollarSign, Users, Award, 
  Activity, Sparkles
} from 'lucide-react';

export default function Analytics() {
  const { state } = useApp();
  const { projects, users, tasks, risks, escalations, budgetData, taskCompletionHistory = [] } = state;

  // Compute portfolio-wide metrics
  const metrics = useMemo(() => {
    return getPortfolioMetrics(projects, tasks, risks, escalations, users);
  }, [projects, tasks, risks, escalations, users]);

  // Compute totals
  const totalAllocatedLakhs = useMemo(() => {
    return Object.values(budgetData).reduce((sum, item) => sum + (item.total || 0), 0) / 100000;
  }, [budgetData]);

  const totalSpentLakhs = useMemo(() => {
    return Object.values(budgetData).reduce((sum, item) => sum + (item.spent || 0), 0) / 100000;
  }, [budgetData]);

  // AI Learning Engine - Process Bottlenecks
  const bottlenecks = useMemo(() => {
    return getProcessBottlenecks(taskCompletionHistory, tasks, escalations);
  }, [taskCompletionHistory, tasks, escalations]);

  // 1. Budget vs Spend Data
  const budgetSpendData = useMemo(() => {
    return projects.map(p => {
      const bData = budgetData[p.id] || { total: p.budget, spent: p.spent };
      return {
        name: p.code,
        budget: Math.round(bData.total / 100000),
        spent: Math.round(bData.spent / 100000),
      };
    });
  }, [projects, budgetData]);

  const budgetConfig = {
    budget: {
      label: "Budget (L)",
      color: "var(--accent)"
    },
    spent: {
      label: "Spent (L)",
      color: "var(--info)"
    }
  };

  // 2. Resource Load Capacity Data
  const resourceLoadData = useMemo(() => {
    return users
      .filter(u => u.role !== 'Leadership')
      .map(u => ({
        name: u.name,
        workload: u.workload,
      }))
      .sort((a, b) => b.workload - a.workload);
  }, [users]);

  const workloadConfig = {
    workload: {
      label: "Workload Capacity (%)",
      color: "var(--accent)"
    }
  };

  const getWorkloadColor = (val) => {
    if (val < 60) return "var(--success)";
    if (val <= 85) return "var(--warning)";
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

  // 4. Burn Velocity Area Data (Last 6 Months in Lakhs)
  const burnVelocityData = [
    { month: "Jan", burn: 28 },
    { month: "Feb", burn: 36 },
    { month: "Mar", burn: 45 },
    { month: "Apr", burn: 52 },
    { month: "May", burn: 58 },
    { month: "Jun", burn: 59 }
  ];

  const burnConfig = {
    burn: {
      label: "Burn Velocity (L/M)",
      color: "var(--accent)"
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', overflowY: 'auto', height: '100%', paddingBottom: '24px' }}>
      {/* Page Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--text-primary)', marginBottom: '4px' }}>
            Portfolio Intelligence & Analytics
          </h1>
          <p style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
            Real-time delivery forecasting, resource allocation thresholds, and budget execution metrics.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', backgroundColor: 'var(--bg-elevated)', padding: '6px 12px', borderRadius: '20px', border: '1px solid var(--border)' }}>
          <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--success)', display: 'inline-block' }}></span>
          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>LIVE METRICS</span>
        </div>
      </div>

      {/* Top Level KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
        {/* KPI 1: Budget */}
        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '16px' }}>
          <div style={{ backgroundColor: 'var(--accent-dim)', color: 'var(--accent)', padding: '10px', borderRadius: '8px' }}>
            <DollarSign size={20} />
          </div>
          <div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Allocated Capital</div>
            <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '2px' }}>
              ₹{totalAllocatedLakhs.toFixed(1)}L
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
              Across {projects.length} commercial programs
            </div>
          </div>
        </div>

        {/* KPI 2: Spent */}
        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '16px' }}>
          <div style={{ backgroundColor: 'var(--info-dim)', color: 'var(--info)', padding: '10px', borderRadius: '8px' }}>
            <Activity size={20} />
          </div>
          <div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Actual Expenditure</div>
            <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '2px' }}>
              ₹{totalSpentLakhs.toFixed(1)}L
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
              {metrics.budgetPct}% total budget utilization
            </div>
          </div>
        </div>

        {/* KPI 3: Overloaded */}
        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '16px' }}>
          <div style={{ backgroundColor: 'var(--danger-dim)', color: 'var(--danger)', padding: '10px', borderRadius: '8px' }}>
            <Users size={20} />
          </div>
          <div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Overloaded Resources</div>
            <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '2px' }}>
              {metrics.overloaded}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
              Exceeding 85% safe utilization limit
            </div>
          </div>
        </div>

        {/* KPI 4: Health */}
        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '16px' }}>
          <div style={{ backgroundColor: 'var(--success-dim)', color: 'var(--success)', padding: '10px', borderRadius: '8px' }}>
            <Award size={20} />
          </div>
          <div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Overall Health Index</div>
            <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '2px' }}>
              {metrics.avgHealth}%
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
              Weighted delivery execution score
            </div>
          </div>
        </div>
      </div>

      {/* Main Charts Dashboard */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(450px, 1fr))', gap: '20px' }}>
        
        {/* Chart 1: Budget vs Spend */}
        <div className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <h2 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>Budget Execution by Program</h2>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Allocated funds vs actual spend in INR Lakhs</p>
          </div>
          <div style={{ height: '240px', width: '100%' }}>
            <ChartContainer id="budget-chart" config={budgetConfig}>
              <BarChart data={budgetSpendData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" />
                <YAxis unit="L" />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar dataKey="budget" fill="var(--accent)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="spent" fill="var(--info)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ChartContainer>
          </div>
        </div>

        {/* Chart 2: Resource Workload */}
        <div className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <h2 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>Team Workload & Bandwidth</h2>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Current allocation metrics against safety thresholds</p>
          </div>
          <div style={{ height: '240px', width: '100%' }}>
            <ChartContainer id="workload-chart" config={workloadConfig}>
              <BarChart data={resourceLoadData} layout="vertical" margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} unit="%" />
                <YAxis dataKey="name" type="category" width={90} tick={{ fontSize: 11 }} />
                <ChartTooltip content={<ChartTooltipContent hideIndicator={true} />} />
                <Bar dataKey="workload" radius={[0, 4, 4, 0]}>
                  {resourceLoadData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={getWorkloadColor(entry.workload)} />
                  ))}
                </Bar>
              </BarChart>
            </ChartContainer>
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '16px', fontSize: '11px', color: 'var(--text-secondary)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--success)' }}></span>
              <span>Safe (&lt;60%)</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--warning)' }}></span>
              <span>Warning (60%-85%)</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--danger)' }}></span>
              <span>Overloaded (&gt;85%)</span>
            </div>
          </div>
        </div>

        {/* Chart 3: Portfolio Health */}
        <div className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <h2 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>Portfolio Delivery Health</h2>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Breakdown of initiative statuses</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around', height: '240px' }}>
            <div style={{ height: '100%', width: '60%' }}>
              <ChartContainer id="health-chart" config={healthConfig}>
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
          </div>
        </div>

        {/* Chart 4: Burn Velocity */}
        <div className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <h2 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>Portfolio Burn Velocity</h2>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Aggregated capital burn projections over the last 6 months</p>
          </div>
          <div style={{ height: '240px', width: '100%' }}>
            <ChartContainer id="burn-chart" config={burnConfig}>
              <AreaChart data={burnVelocityData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorBurn" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--accent)" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="var(--accent)" stopOpacity={0.01}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" />
                <YAxis unit="L" />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Area type="monotone" dataKey="burn" stroke="var(--accent)" strokeWidth={2} fillOpacity={1} fill="url(#colorBurn)" />
              </AreaChart>
            </ChartContainer>
          </div>
        </div>
      </div>

      {/* AI Process Bottlenecks & Optimization Panel */}
      <div className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px', border: '1px solid rgba(139, 92, 246, 0.22)', backgroundColor: 'rgba(139, 92, 246, 0.03)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Sparkles size={16} style={{ color: 'var(--accent)' }} />
          <h2 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>AI Process Optimization & Bottleneck Scan</h2>
        </div>
        <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '-8px' }}>
          Continuous analysis of workflow states to isolate operational delays and approval blocks.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
          {bottlenecks.map((b, idx) => (
            <div key={idx} style={{
              padding: '12px 16px', borderRadius: '10px',
              backgroundColor: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid rgba(255, 255, 255, 0.04)',
              display: 'flex', flexDirection: 'column', gap: '8px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>{b.process}</span>
                <span style={{
                  fontSize: '9px', fontWeight: 600, padding: '2px 8px', borderRadius: '10px',
                  backgroundColor: b.severity === 'Critical' ? 'rgba(239, 68, 68, 0.12)' : b.severity === 'High' ? 'rgba(239, 68, 68, 0.12)' : 'rgba(245, 158, 11, 0.12)',
                  color: b.severity === 'Critical' || b.severity === 'High' ? 'var(--danger)' : 'var(--warning)',
                  border: b.severity === 'Critical' || b.severity === 'High' ? '1px solid rgba(239, 68, 68, 0.2)' : '1px solid rgba(245, 158, 11, 0.2)'
                }}>
                  {b.severity}
                </span>
              </div>
              <div style={{ display: 'flex', gap: '6px', alignItems: 'baseline' }}>
                <span style={{ fontSize: '18px', fontWeight: 700, color: 'var(--warning)', fontFamily: 'var(--font-mono)' }}>{b.avgWaitDays} days</span>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>avg turnaround (impacts {b.impactedProjects} projects)</span>
              </div>
              <div style={{
                fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.4,
                padding: '6px 10px', borderRadius: '6px', backgroundColor: 'rgba(255, 255, 255, 0.01)',
                border: '1px solid rgba(255, 255, 255, 0.03)'
              }}>
                <strong>Mitigation Strategy:</strong> {b.recommendation}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
