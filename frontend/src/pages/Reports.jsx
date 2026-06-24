import React from 'react';
import { useApp } from '../context/AppContext';
import { downloadCSV } from '../utils/exportUtils';
import { FileText, Download, Sparkles, TrendingUp } from 'lucide-react';
import { useToast } from '../components/Toast';

export default function Reports() {
  const { state } = useApp();
  const { showToast } = useToast();
  const { projects, tasks, risks, users } = state;

  const handleExportProjects = () => {
    const headers = ['id', 'name', 'code', 'status', 'health', 'priority', 'progress', 'budget', 'spent', 'startDate', 'endDate', 'clientName'];
    const rows = projects;
    downloadCSV('IND_Project_Health_Report', headers, rows);
    showToast('Project Health Report exported successfully', 'success');
  };

  const handleExportResources = () => {
    const headers = ['id', 'name', 'role', 'email', 'workload', 'available', 'department'];
    const rows = users;
    downloadCSV('IND_Resource_Utilization_Report', headers, rows);
    showToast('Resource Utilization Report exported successfully', 'success');
  };

  const handleExportTasks = () => {
    const headers = ['id', 'projectId', 'title', 'status', 'priority', 'assigneeId', 'deadline', 'progress', 'estimatedHours', 'loggedHours'];
    const rows = tasks;
    downloadCSV('IND_Task_Status_Report', headers, rows);
    showToast('Task Status Report exported successfully', 'success');
  };

  const handleExportRisks = () => {
    const headers = ['id', 'projectId', 'title', 'category', 'probability', 'impact', 'score', 'status', 'mitigation'];
    const rows = risks;
    downloadCSV('IND_Risk_Register_Report', headers, rows);
    showToast('Risk Register Report exported successfully', 'success');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div>
        <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em' }}>Export Reports</h1>
        <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>Download CSV spreadsheets of live workspace metrics.</p>
      </div>

      <div className="grid-2">
        
        {/* Project Health Report Card */}
        <div className="card" style={{ padding: '20px', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              padding: '8px',
              borderRadius: '6px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              display: 'flex'
            }}>
              <FileText size={16} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: '13px', fontWeight: 600 }}>Project Deliverables Report</span>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Status, budgets, deadlines, and RAG health.</span>
            </div>
          </div>
          <button className="btn btn-primary" onClick={handleExportProjects}>
            <Download size={12} /> Export CSV
          </button>
        </div>

        {/* Resource Load Report Card */}
        <div className="card" style={{ padding: '20px', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              padding: '8px',
              borderRadius: '6px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              display: 'flex'
            }}>
              <FileText size={16} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: '13px', fontWeight: 600 }}>Resource Capacity Report</span>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Workload percentages, contact emails, and active lists.</span>
            </div>
          </div>
          <button className="btn btn-primary" onClick={handleExportResources}>
            <Download size={12} /> Export CSV
          </button>
        </div>

        {/* Task Audit Report Card */}
        <div className="card" style={{ padding: '20px', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              padding: '8px',
              borderRadius: '6px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              display: 'flex'
            }}>
              <FileText size={16} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: '13px', fontWeight: 600 }}>Task Outlay Report</span>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Completion rates, estimates vs logged hours, assignees.</span>
            </div>
          </div>
          <button className="btn btn-primary" onClick={handleExportTasks}>
            <Download size={12} /> Export CSV
          </button>
        </div>

        {/* Risk Register Report Card */}
        <div className="card" style={{ padding: '20px', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              padding: '8px',
              borderRadius: '6px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              display: 'flex'
            }}>
              <FileText size={16} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: '13px', fontWeight: 600 }}>Risk Threat Register</span>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Probability, impacts, severity score, mitigation plans.</span>
            </div>
          </div>
          <button className="btn btn-primary" onClick={handleExportRisks}>
            <Download size={12} /> Export CSV
          </button>
        </div>

      </div>
    </div>
  );
}
