import { useState } from 'react';
import { Activity, ArrowUpRight, ClipboardList, Download, FileBarChart2, FileText, FolderKanban, ShieldAlert, UsersRound } from 'lucide-react';
import WeeklyStatusReports from '../components/pmo/WeeklyStatusReports';
import { useApp } from '../context/AppContext';
import { downloadCSV, downloadWord, downloadPDF } from '../utils/exportUtils';
import { useToast } from '../components/Toast';
import './Reports.css';

export default function Reports() {
  const { state } = useApp();
  const { showToast } = useToast();
  const [view, setView] = useState('status');

  const reports = [
    {
      key: 'projects', icon: FolderKanban, category: 'Delivery', title: 'Project deliverables',
      description: 'Status, deadlines, and RAG health across projects.',
      filename: 'IND_Project_Health_Report', documentTitle: 'Project Deliverables Health Report',
      exportDescription: 'Status, deadlines, and RAG health.', toastTitle: 'Project Health Report',
      headers: ['id', 'name', 'code', 'status', 'health', 'priority', 'progress', 'startDate', 'endDate', 'clientName'],
      rows: state.projects || []
    },
    {
      key: 'resources', icon: UsersRound, category: 'Capacity', title: 'Resource capacity',
      description: 'Workload, availability, and team contact details.',
      filename: 'IND_Resource_Utilization_Report', documentTitle: 'Resource Capacity & Utilization Report',
      exportDescription: 'Workload percentages, contact emails, and active lists.', toastTitle: 'Resource Utilization Report',
      headers: ['id', 'name', 'role', 'email', 'workload', 'available', 'department'],
      rows: state.users || []
    },
    {
      key: 'tasks', icon: ClipboardList, category: 'Execution', title: 'Task outlay',
      description: 'Task status, progress, assignees, and recorded effort.',
      filename: 'IND_Task_Status_Report', documentTitle: 'Task Outlay & Status Report',
      exportDescription: 'Completion rates, estimates vs logged hours, assignees.', toastTitle: 'Task Status Report',
      headers: ['id', 'projectId', 'title', 'status', 'priority', 'assigneeId', 'deadline', 'progress', 'estimatedHours', 'loggedHours'],
      rows: state.tasks || []
    },
    {
      key: 'risks', icon: ShieldAlert, category: 'Governance', title: 'Risk register',
      description: 'Severity, probability, impact, and mitigation plans.',
      filename: 'IND_Risk_Register_Report', documentTitle: 'Risk Threat Register Report',
      exportDescription: 'Probability, impacts, severity score, mitigation plans.', toastTitle: 'Risk Register Report',
      headers: ['id', 'projectId', 'title', 'category', 'probability', 'impact', 'score', 'status', 'mitigation'],
      rows: state.risks || []
    }
  ];

  const exportReport = (report, format) => {
    if (!report.rows.length) return;
    if (format === 'csv') downloadCSV(report.filename, report.headers, report.rows);
    if (format === 'word') downloadWord(report.filename, report.documentTitle, report.headers, report.rows, report.exportDescription);
    if (format === 'pdf') downloadPDF(report.documentTitle, report.headers, report.rows, report.exportDescription);
    showToast(`${report.toastTitle} exported as ${format === 'word' ? 'Word Document' : format.toUpperCase()}`, 'success');
  };

  return <main className="reports-page">
    <header className="reports-hero pmo-no-print">
      <div className="reports-hero-copy">
        <span className="reports-eyebrow"><Activity size={13} aria-hidden="true" /> PMO / REPORTING</span>
        <h1>Reports & status packs</h1>
        <p>Review saved delivery snapshots and download the records behind your PMO decisions.</p>
      </div>
      <div className="reports-hero-mark" aria-hidden="true"><FileBarChart2 size={38} strokeWidth={1.35} /></div>
    </header>

    <nav className="reports-view-tabs pmo-no-print" aria-label="Report views">
      <button type="button" className={view === 'status' ? 'active' : ''} aria-pressed={view === 'status'} onClick={() => setView('status')}><FileText size={16} /> Weekly status packs <ArrowUpRight size={14} className="reports-tab-arrow" /></button>
      <button type="button" className={view === 'exports' ? 'active' : ''} aria-pressed={view === 'exports'} onClick={() => setView('exports')}><Download size={16} /> Export library <span className="reports-tab-count">4</span></button>
    </nav>

    <WeeklyStatusReports hidden={view !== 'status'} />
    {view === 'exports' && <section className="reports-library pmo-no-print">
      <div className="reports-section-head">
        <div><span className="reports-eyebrow">DOWNLOAD CENTER</span><h2>Choose a report</h2><p>Export the latest records in the format you need.</p></div>
        <span className="reports-library-count">{reports.length} report types</span>
      </div>
      <div className="reports-library-grid">
        {reports.map(report => {
          const Icon = report.icon;
          return <article className="reports-export-card" key={report.key}>
            <div className="reports-export-card-head"><span className="reports-export-icon"><Icon size={19} strokeWidth={1.8} aria-hidden="true" /></span><span className="reports-export-category">{report.category}</span></div>
            <div className="reports-export-copy"><h3>{report.title}</h3><p>{report.description}</p></div>
            <div className="reports-export-bottom"><span><strong>{report.rows.length}</strong> {report.rows.length === 1 ? 'record' : 'records'} available</span><div className="reports-export-actions" aria-label={`Download ${report.title}`}><button type="button" disabled={!report.rows.length} onClick={() => exportReport(report, 'csv')} aria-label={`Download ${report.title} as CSV`}>CSV</button><button type="button" disabled={!report.rows.length} onClick={() => exportReport(report, 'word')} aria-label={`Download ${report.title} as Word`}>Word</button><button type="button" disabled={!report.rows.length} onClick={() => exportReport(report, 'pdf')} aria-label={`Download ${report.title} as PDF`}>PDF</button></div></div>
          </article>;
        })}
      </div>
      <p className="reports-library-note">Downloads reflect the records currently available to your account. Weekly status packs are saved snapshots.</p>
    </section>}
  </main>;
}
