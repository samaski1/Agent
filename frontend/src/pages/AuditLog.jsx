import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Database, Search } from 'lucide-react';
import { SpotlightCard } from '../components/ui/spotlight';
import { ShimmerButton } from '../components/ui/shimmer-button';

export default function AuditLog() {
  const { state } = useApp();
  const { auditLog = [], users = [] } = state;
  const [search, setSearch] = useState('');
  const [visibleCount, setVisibleCount] = useState(15);

  const getUserName = (uId) => {
    if (uId === 'system' || uId === 'AI Agent') return 'System Agent';
    return users.find(u => u.id === uId)?.name || uId;
  };

  const filtered = auditLog.filter(log => {
    const actionVal = (log.actionType || log.action || '').toLowerCase();
    const entityVal = (log.entity || log.targetEntity || '').toLowerCase();
    const detailVal = (log.detail || log.details || '').toLowerCase();

    const matchedSearch = 
      actionVal.includes(search.toLowerCase()) ||
      entityVal.includes(search.toLowerCase()) ||
      detailVal.includes(search.toLowerCase());
    return matchedSearch;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div>
        <h1 style={{ fontSize: '20px', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>Audit Ledger</h1>
        <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '4px' }}>Immutable ledger tracking user authentication, database modifications, and webhook ingestions.</p>
      </div>

      {/* Search Filter */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        backgroundColor: 'var(--bg-elevated)',
        border: '1px solid var(--border)',
        borderRadius: '6px',
        padding: '8px 14px',
        width: '340px'
      }}>
        <Search size={14} className="text-secondary" />
        <input 
          type="text"
          className="topbar-search-input"
          placeholder="Filter audits (e.g. login, task updates)..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ fontSize: '12px' }}
        />
      </div>

      {/* Audit table with SpotlightCard */}
      <SpotlightCard className="table-container" style={{ borderRadius: '12px', border: '1px solid var(--border)' }}>
        <table className="table" style={{ width: '100%' }}>
          <thead>
            <tr>
              <th style={{ fontSize: '11.5px' }}>Timestamp</th>
              <th style={{ fontSize: '11.5px' }}>Actor</th>
              <th style={{ fontSize: '11.5px' }}>Action Type</th>
              <th style={{ fontSize: '11.5px' }}>Mutated Node</th>
              <th style={{ fontSize: '11.5px' }}>Detail</th>
              <th style={{ fontSize: '11.5px' }}>Client IP</th>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(0, visibleCount).map((log, idx) => (
              <tr key={log.id || idx}>
                <td style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                  {new Date(log.timestamp).toLocaleString('en-IN')}
                </td>
                <td style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '12.5px' }}>{getUserName(log.userId)}</td>
                <td>
                  <span className="badge" style={{ fontSize: '9px', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)' }}>
                    {log.actionType || log.action || 'MUTATION'}
                  </span>
                </td>
                <td style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-primary)' }}>{log.entity || log.targetEntity || 'System'}</td>
                <td style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>{log.detail || log.details || 'No action context provided.'}</td>
                <td style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)' }}>{log.ipAddress || '192.168.10.22'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </SpotlightCard>

      {filtered.length > visibleCount && (
        <ShimmerButton 
          onClick={() => setVisibleCount(visibleCount + 15)}
          className="self-center px-4 py-1.5 text-xs font-medium"
        >
          Show older entries
        </ShimmerButton>
      )}
    </div>
  );
}
