import React from 'react';
import { useApp } from '../context/AppContext';
import { downloadCSV, downloadWord, downloadPDF } from '../utils/exportUtils';
import { FileText, Download, Presentation, FileSpreadsheet } from 'lucide-react';
import { useToast } from '../components/Toast';
import { SpotlightCard } from '../components/ui/spotlight';

export default function Reports() {
  const { state } = useApp();
  const { showToast } = useToast();
  const { projects, tasks, risks, users } = state;

  const handleExportProjects = (format) => {
    const headers = ['id', 'name', 'code', 'status', 'health', 'priority', 'progress', 'budget', 'spent', 'startDate', 'endDate', 'clientName'];
    const rows = projects;
    if (format === 'csv') {
      downloadCSV('IND_Project_Health_Report', headers, rows);
      showToast('Project Health Report exported as CSV', 'success');
    } else if (format === 'word') {
      downloadWord('IND_Project_Health_Report', 'Project Deliverables Health Report', headers, rows, 'Status, budgets, deadlines, and RAG health.');
      showToast('Project Health Report exported as Word Document', 'success');
    } else if (format === 'pdf') {
      downloadPDF('Project Deliverables Health Report', headers, rows, 'Status, budgets, deadlines, and RAG health.');
      showToast('Project Health Report exported as PDF', 'success');
    }
  };

  const handleExportResources = (format) => {
    const headers = ['id', 'name', 'role', 'email', 'workload', 'available', 'department'];
    const rows = users;
    if (format === 'csv') {
      downloadCSV('IND_Resource_Utilization_Report', headers, rows);
      showToast('Resource Utilization Report exported as CSV', 'success');
    } else if (format === 'word') {
      downloadWord('IND_Resource_Utilization_Report', 'Resource Capacity & Utilization Report', headers, rows, 'Workload percentages, contact emails, and active lists.');
      showToast('Resource Utilization Report exported as Word Document', 'success');
    } else if (format === 'pdf') {
      downloadPDF('Resource Capacity & Utilization Report', headers, rows, 'Workload percentages, contact emails, and active lists.');
      showToast('Resource Utilization Report exported as PDF', 'success');
    }
  };

  const handleExportTasks = (format) => {
    const headers = ['id', 'projectId', 'title', 'status', 'priority', 'assigneeId', 'deadline', 'progress', 'estimatedHours', 'loggedHours'];
    const rows = tasks;
    if (format === 'csv') {
      downloadCSV('IND_Task_Status_Report', headers, rows);
      showToast('Task Status Report exported as CSV', 'success');
    } else if (format === 'word') {
      downloadWord('IND_Task_Status_Report', 'Task Outlay & Status Report', headers, rows, 'Completion rates, estimates vs logged hours, assignees.');
      showToast('Task Status Report exported as Word Document', 'success');
    } else if (format === 'pdf') {
      downloadPDF('Task Outlay & Status Report', headers, rows, 'Completion rates, estimates vs logged hours, assignees.');
      showToast('Task Status Report exported as PDF', 'success');
    }
  };

  const handleExportRisks = (format) => {
    const headers = ['id', 'projectId', 'title', 'category', 'probability', 'impact', 'score', 'status', 'mitigation'];
    const rows = risks;
    if (format === 'csv') {
      downloadCSV('IND_Risk_Register_Report', headers, rows);
      showToast('Risk Register Report exported as CSV', 'success');
    } else if (format === 'word') {
      downloadWord('IND_Risk_Register_Report', 'Risk Threat Register Report', headers, rows, 'Probability, impacts, severity score, mitigation plans.');
      showToast('Risk Register Report exported as Word Document', 'success');
    } else if (format === 'pdf') {
      downloadPDF('Risk Threat Register Report', headers, rows, 'Probability, impacts, severity score, mitigation plans.');
      showToast('Risk Register Report exported as PDF', 'success');
    }
  };

  const handleExportBoard = (format) => {
    const headers = ['code', 'name', 'status', 'health', 'progress', 'budget', 'spent'];
    const rows = projects;
    if (format === 'csv') {
      downloadCSV('IND_Board_Portfolio_Summary', headers, rows);
      showToast('Board summary exported as CSV', 'success');
    } else if (format === 'word') {
      downloadWord('IND_Board_Portfolio_Summary', 'IndusBank Board Portfolio Summary', headers, rows, 'High-level summary of active commercial project health, deliverables, and budgets.');
      showToast('Board summary exported as Word Document', 'success');
    } else if (format === 'pdf') {
      downloadPDF('IndusBank Board Portfolio Summary', headers, rows, 'High-level summary of active commercial project health, deliverables, and budgets.');
      showToast('Board summary exported as PDF', 'success');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div>
        <h1 style={{ fontSize: '20px', fontWeight: 700, letterSpacing: '-0.02em' }}>Export Reports</h1>
        <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '4px' }}>
          Download spreadsheets, documents, or high-fidelity print layouts of live workspace metrics.
        </p>
      </div>

      <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
        
        {/* Project Health Report Card */}
        <SpotlightCard className="card" style={{ padding: '22px', display: 'flex', flexDirection: 'column', gap: '18px', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
            <div style={{
              padding: '10px',
              borderRadius: '8px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              display: 'flex',
              color: 'var(--text-primary)',
              flexShrink: 0
            }}>
              <FileText size={18} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>Project Deliverables Report</span>
              <span style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                Status, budgets, deadlines, and RAG health.
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
            <button className="btn btn-primary" style={{ flex: 1, fontSize: '12px', padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }} onClick={() => handleExportProjects('csv')}>
              <Download size={12} /> CSV
            </button>
            <button className="btn" style={{ flex: 1, fontSize: '12px', padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} onClick={() => handleExportProjects('word')}>
              <span style={{ color: 'var(--text-primary)', fontWeight: 'bold' }}>W</span> Word
            </button>
            <button className="btn" style={{ flex: 1, fontSize: '12px', padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} onClick={() => handleExportProjects('pdf')}>
              <span style={{ color: 'var(--text-primary)', fontWeight: 'bold' }}>PDF</span> PDF
            </button>
          </div>
        </SpotlightCard>

        {/* Resource Capacity Report Card */}
        <SpotlightCard className="card" style={{ padding: '22px', display: 'flex', flexDirection: 'column', gap: '18px', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
            <div style={{
              padding: '10px',
              borderRadius: '8px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              display: 'flex',
              color: 'var(--text-primary)',
              flexShrink: 0
            }}>
              <FileText size={18} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>Resource Capacity Report</span>
              <span style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                Workload percentages, contact emails, and active lists.
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
            <button className="btn btn-primary" style={{ flex: 1, fontSize: '12px', padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }} onClick={() => handleExportResources('csv')}>
              <Download size={12} /> CSV
            </button>
            <button className="btn" style={{ flex: 1, fontSize: '12px', padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} onClick={() => handleExportResources('word')}>
              <span style={{ color: 'var(--text-primary)', fontWeight: 'bold' }}>W</span> Word
            </button>
            <button className="btn" style={{ flex: 1, fontSize: '12px', padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} onClick={() => handleExportResources('pdf')}>
              <span style={{ color: 'var(--text-primary)', fontWeight: 'bold' }}>PDF</span> PDF
            </button>
          </div>
        </SpotlightCard>

        {/* Task Audit Report Card */}
        <SpotlightCard className="card" style={{ padding: '22px', display: 'flex', flexDirection: 'column', gap: '18px', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
            <div style={{
              padding: '10px',
              borderRadius: '8px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              display: 'flex',
              color: 'var(--text-primary)',
              flexShrink: 0
            }}>
              <FileText size={18} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>Task Outlay Report</span>
              <span style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                Completion rates, estimates vs logged hours, assignees.
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
            <button className="btn btn-primary" style={{ flex: 1, fontSize: '12px', padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }} onClick={() => handleExportTasks('csv')}>
              <Download size={12} /> CSV
            </button>
            <button className="btn" style={{ flex: 1, fontSize: '12px', padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} onClick={() => handleExportTasks('word')}>
              <span style={{ color: 'var(--text-primary)', fontWeight: 'bold' }}>W</span> Word
            </button>
            <button className="btn" style={{ flex: 1, fontSize: '12px', padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} onClick={() => handleExportTasks('pdf')}>
              <span style={{ color: 'var(--text-primary)', fontWeight: 'bold' }}>PDF</span> PDF
            </button>
          </div>
        </SpotlightCard>

        {/* Risk Register Report Card */}
        <SpotlightCard className="card" style={{ padding: '22px', display: 'flex', flexDirection: 'column', gap: '18px', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
            <div style={{
              padding: '10px',
              borderRadius: '8px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              display: 'flex',
              color: 'var(--text-primary)',
              flexShrink: 0
            }}>
              <FileText size={18} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>Risk Threat Register</span>
              <span style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                Probability, impacts, severity score, mitigation plans.
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
            <button className="btn btn-primary" style={{ flex: 1, fontSize: '12px', padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }} onClick={() => handleExportRisks('csv')}>
              <Download size={12} /> CSV
            </button>
            <button className="btn" style={{ flex: 1, fontSize: '12px', padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} onClick={() => handleExportRisks('word')}>
              <span style={{ color: 'var(--text-primary)', fontWeight: 'bold' }}>W</span> Word
            </button>
            <button className="btn" style={{ flex: 1, fontSize: '12px', padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} onClick={() => handleExportRisks('pdf')}>
              <span style={{ color: 'var(--text-primary)', fontWeight: 'bold' }}>PDF</span> PDF
            </button>
          </div>
        </SpotlightCard>

      </div>
    </div>
  );
}
