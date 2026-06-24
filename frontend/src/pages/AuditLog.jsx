import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Database, Search } from 'lucide-react';

export default function AuditLog() {
  const { state } = useApp();
  const { auditLog, users } = state;
  const [search, setSearch] = useState('');
  const [visibleCount, setVisibleCount] = useState(15);

  const getUserName = (uId) => {
    if (uId === 'system') return 'System Agent';
    return users.find(u => u.id === uId)?.name || uId;
  };

  const filtered = auditLog.filter(log => {
    const matchedSearch = 
      log.actionType.toLowerCase().includes(search.toLowerCase()) ||
      log.entity.toLowerCase().includes(search.toLowerCase()) ||
      log.detail.toLowerCase().includes(search.toLowerCase());
    return matchedSearch;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div>
        <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em' }}>Audit Ledger</h1>
        <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>Immutable ledger tracking user authentication and database modifications.</p>
      </div>

      {/* Search Filter */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        background: 'transparent',
        border: '1px solid var(--border)',
        borderRadius: '6px',
        padding: '6px 12px',
        width: '320px'
      }}>
        <Search size={13} className="text-secondary" />
        <input 
          type="text"
          className="topbar-search-input"
          placeholder="Filter audits (e.g. login, task updates)..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ fontSize: '11px' }}
        />
      </div>

      {/* Audit table */}
      <div className="table-container">
        <table className="table">
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Actor</th>
              <th>Action Type</th>
              <th>Mutated Node</th>
              <th>Detail</th>
              <th>Client IP</th>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(0, visibleCount).map(log => (
              <tr key={log.id}>
                <td style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', whiteSpace: 'nowrap' }}>
                  {new Date(log.timestamp).toLocaleString()}
                </td>
                <td style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{getUserName(log.userId)}</td>
                <td>
                  <span className="badge" style={{ fontSize: '9px', fontFamily: 'var(--font-mono)' }}>
                    {log.actionType}
                  </span>
                </td>
                <td style={{ fontFamily: 'var(--font-mono)', fontSize: '11px' }}>{log.entity}</td>
                <td style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>{log.detail}</td>
                <td style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text-muted)' }}>{log.ipAddress}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {filtered.length > visibleCount && (
        <button 
          className="btn" 
          onClick={() => setVisibleCount(visibleCount + 15)}
          style={{ alignSelf: 'center', fontSize: '11px' }}
        >
          Show older entries
        </button>
      )}
    </div>
  );
}
