import { useState } from 'react';
import { ChevronDown, ClipboardList, Download, FolderKanban, ShieldAlert, UsersRound } from 'lucide-react';
import WeeklyStatusReports from '../components/pmo/WeeklyStatusReports';
import OutlookActionInbox from '../components/pmo/OutlookActionInbox';
import { useApp } from '../context/AppContext';
import { downloadCSV, downloadWord, downloadPDF } from '../utils/exportUtils';
import { reportExportRows } from './reportExportRows';
import { useToast } from '../components/Toast';
import './Reports.css';

export default function Reports() {
  const { state } = useApp();
  const { showToast } = useToast();
  const [view, setView] = useState('status');
  const exportRows = reportExportRows(state);

  const reports = [
    {
      key: 'projects', icon: FolderKanban, title: 'Project health',
      description: 'Status, deadlines, and delivery health',
      filename: 'IND_Project_Health_Report', documentTitle: 'Project Deliverables Health Report',
      headers: ['id', 'name', 'code', 'status', 'health', 'priority', 'progress', 'startDate', 'endDate', 'clientName'],
      rows: exportRows.projects
    },
    {
      key: 'resources', icon: UsersRound, title: 'Resource capacity',
      description: 'Workload and availability by team member',
      filename: 'IND_Resource_Utilization_Report', documentTitle: 'Resource Capacity & Utilization Report',
      headers: ['id', 'name', 'role', 'email', 'workload', 'available', 'department'],
      rows: exportRows.resources
    },
    {
      key: 'tasks', icon: ClipboardList, title: 'Task status',
      description: 'Progress, assignees, deadlines, and effort',
      filename: 'IND_Task_Status_Report', documentTitle: 'Task Outlay & Status Report',
      headers: ['id', 'projectId', 'title', 'status', 'priority', 'assigneeId', 'deadline', 'progress', 'estimatedHours', 'loggedHours'],
      rows: exportRows.tasks
    },
    {
      key: 'risks', icon: ShieldAlert, title: 'Risk register',
      description: 'Severity, status, and mitigation',
      filename: 'IND_Risk_Register_Report', documentTitle: 'Risk Threat Register Report',
      headers: ['id', 'projectId', 'title', 'category', 'probability', 'impact', 'score', 'status', 'mitigation'],
      rows: exportRows.risks
    }
  ];

  const exportReport = (report, format) => {
    if (!report.rows.length) return;
    if (format === 'csv') downloadCSV(report.filename, report.headers, report.rows);
    if (format === 'word') downloadWord(report.filename, report.documentTitle, report.headers, report.rows, report.description);
    if (format === 'pdf') downloadPDF(report.documentTitle, report.headers, report.rows, report.description);
    showToast(`${report.title} exported as ${format === 'word' ? 'Word' : format.toUpperCase()}`, 'success');
  };

  return <main className="reports-page">
    <header className="reports-header pmo-no-print"><h1>Reports</h1><p>Weekly delivery snapshots and data downloads.</p></header>

    <nav className="reports-tabs pmo-no-print" aria-label="Report views">
      <button type="button" className={view === 'status' ? 'active' : ''} aria-current={view === 'status' ? 'page' : undefined} onClick={() => setView('status')}>Weekly status</button>
      <button type="button" className={view === 'exports' ? 'active' : ''} aria-current={view === 'exports' ? 'page' : undefined} onClick={() => setView('exports')}>Data exports</button>
      {String(state.currentUser?.role).toLowerCase() === 'pmo' && <button type="button" className={view === 'outlook' ? 'active' : ''} aria-current={view === 'outlook' ? 'page' : undefined} onClick={() => setView('outlook')}>Outlook actions</button>}
    </nav>

    {view === 'status' && <WeeklyStatusReports compact />}
    {view === 'outlook' && String(state.currentUser?.role).toLowerCase() === 'pmo' && <OutlookActionInbox />}
    {view === 'exports' && <section className="reports-library pmo-no-print" aria-label="Data exports">
      <div className="reports-library-list">
        {reports.map(report => {
          const Icon = report.icon;
          return <article className="reports-export-row" key={report.key}>
            <span className="reports-export-icon"><Icon size={18} aria-hidden="true" /></span>
            <div className="reports-export-copy"><h3>{report.title}</h3><p>{report.rows.length} {report.rows.length === 1 ? 'record' : 'records'} · {report.description}</p></div>
            <details className="reports-export-menu">
              <summary aria-label={`Download ${report.title}`}><Download size={15} aria-hidden="true" />Download<ChevronDown size={14} aria-hidden="true" /></summary>
              <div className="reports-export-options">{['csv', 'word', 'pdf'].map(format => <button key={format} type="button" disabled={!report.rows.length} onClick={() => exportReport(report, format)} aria-label={`Download ${report.title} as ${format.toUpperCase()}`}>{format === 'word' ? 'Word' : format.toUpperCase()}</button>)}</div>
            </details>
          </article>;
        })}
      </div>
    </section>}
  </main>;
}
