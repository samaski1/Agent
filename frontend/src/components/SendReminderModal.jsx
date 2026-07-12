import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import {
  X, Send, Bell, Users, User, AlertTriangle, Calendar,
  ChevronDown, CheckSquare, Zap, Info
} from 'lucide-react';

const PRIORITY_OPTIONS = ['Low', 'Medium', 'High', 'Critical'];

const QUICK_TEMPLATES = [
  {
    label: 'Pending Tasks Reminder',
    message: 'Please review and complete your pending tasks. Ensure all work items are updated with latest progress before end of day.',
  },
  {
    label: 'Deadline Approaching',
    message: 'This is a reminder that the project deadline is approaching. Please prioritize your pending deliverables and flag any blockers immediately.',
  },
  {
    label: 'Status Update Required',
    message: 'Kindly update your task statuses on the board. Management requires an accurate view of current progress for the weekly review.',
  },
  {
    label: 'Blocked Tasks Action',
    message: 'There are blocked tasks in your queue requiring immediate attention. Please investigate and escalate blockers so the team can proceed.',
  },
];

export default function SendReminderModal({ onClose }) {
  const { state, dispatch } = useApp();
  const { currentUser, users, tasks, projects } = state;

  // Only managers can use this
  if (!currentUser || currentUser.role !== 'Manager') return null;

  // Determine the manager's team members from their projects
  const managerProjects = useMemo(() => {
    return (state.projects || []).filter(p => p.managerId === currentUser.id);
  }, [state.projects, currentUser.id]);

  const teamMemberIds = useMemo(() => {
    const ids = new Set();
    managerProjects.forEach(p => {
      (p.teamIds || []).forEach(id => {
        if (id !== currentUser.id) ids.add(id);
      });
    });
    return ids;
  }, [managerProjects, currentUser.id]);

  const teamMembers = useMemo(() => {
    return users.filter(u => teamMemberIds.has(u.id));
  }, [users, teamMemberIds]);

  // Form state
  const [selectedMembers, setSelectedMembers] = useState(new Set(teamMembers.map(u => u.id)));
  const [message, setMessage] = useState('');
  const [priority, setPriority] = useState('Medium');
  const [includeDueDate, setIncludeDueDate] = useState(false);
  const [dueDate, setDueDate] = useState('');
  const [sent, setSent] = useState(false);

  const toggleMember = (id) => {
    setSelectedMembers(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => setSelectedMembers(new Set(teamMembers.map(u => u.id)));
  const clearAll = () => setSelectedMembers(new Set());

  const applyTemplate = (tmpl) => setMessage(tmpl.message);

  // Count pending tasks for a user
  const getPendingCount = (userId) => {
    return tasks.filter(t =>
      t.assigneeId === userId &&
      !['Completed', 'Closed'].includes(t.status)
    ).length;
  };

  const handleSend = () => {
    if (!message.trim() || selectedMembers.size === 0) return;

    const recipients = [...selectedMembers];
    const timestamp = new Date().toISOString();

    let finalMessage = message.trim();
    if (includeDueDate && dueDate) {
      finalMessage += ` — Due: ${new Date(dueDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`;
    }

    // Dispatch one notification per selected recipient
    recipients.forEach(recipientId => {
      const recipient = users.find(u => u.id === recipientId);
      dispatch({
        type: 'ADD_NOTIFICATION',
        payload: {
          id: `reminder_${Date.now()}_${recipientId}`,
          type: 'reminder',
          title: `📌 Reminder from ${currentUser.name}`,
          message: finalMessage,
          priority,
          read: false,
          timestamp,
          recipientId,
          senderId: currentUser.id,
          senderName: currentUser.name,
          navigateTo: '/daily-plan',
        }
      });
    });

    // Audit log entry
    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        action: 'SEND_REMINDER',
        details: `Manager ${currentUser.name} sent a reminder to ${recipients.length} team member(s): "${message.trim().substring(0, 80)}${message.length > 80 ? '...' : ''}"`,
        targetEntity: 'Notification',
      }
    });

    // Activity feed
    dispatch({
      type: 'ADD_ACTIVITY',
      payload: {
        id: `act_reminder_${Date.now()}`,
        type: 'reminder',
        user: currentUser.name,
        action: `sent a reminder to ${recipients.length} team member(s)`,
        timestamp,
        priority,
      }
    });

    setSent(true);
    setTimeout(() => onClose(), 1800);
  };

  const priorityColors = {
    Low: { bg: 'rgba(56,193,114,0.1)', color: '#38c172', border: 'rgba(56,193,114,0.3)' },
    Medium: { bg: 'rgba(246,194,62,0.1)', color: '#f6c23e', border: 'rgba(246,194,62,0.3)' },
    High: { bg: 'rgba(255,140,0,0.1)', color: '#ff8c00', border: 'rgba(255,140,0,0.3)' },
    Critical: { bg: 'rgba(248,81,73,0.1)', color: '#f85149', border: 'rgba(248,81,73,0.3)' },
  };

  const pColor = priorityColors[priority];
  const canSend = message.trim().length > 0 && selectedMembers.size > 0;

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 1000,
      backgroundColor: 'rgba(0,0,0,0.65)',
      backdropFilter: 'blur(6px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '20px'
    }}>
      <div style={{
        backgroundColor: 'var(--bg-elevated)',
        border: '1px solid var(--border)',
        borderRadius: '12px',
        width: '100%',
        maxWidth: '620px',
        maxHeight: '90vh',
        overflowY: 'auto',
        boxShadow: '0 24px 64px rgba(0,0,0,0.5)',
      }}>
        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '20px 24px 16px',
          borderBottom: '1px solid var(--border)',
          position: 'sticky', top: 0, backgroundColor: 'var(--bg-elevated)', zIndex: 2
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              width: '34px', height: '34px', borderRadius: '8px',
              backgroundColor: 'rgba(99,102,241,0.15)',
              border: '1px solid rgba(99,102,241,0.3)',
              display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}>
              <Bell size={16} style={{ color: '#818cf8' }} />
            </div>
            <div>
              <h2 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
                Send Reminder
              </h2>
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px' }}>
                Notify team about pending tasks
              </p>
            </div>
          </div>
          <button className="btn btn-ghost btn-icon" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {sent ? (
          <div style={{ padding: '48px 24px', textAlign: 'center' }}>
            <div style={{
              width: '56px', height: '56px', borderRadius: '50%',
              backgroundColor: 'rgba(56,193,114,0.15)',
              border: '1px solid rgba(56,193,114,0.3)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 16px'
            }}>
              <Send size={22} style={{ color: '#38c172' }} />
            </div>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
              Reminder Sent!
            </h3>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
              Notification delivered to {selectedMembers.size} team member{selectedMembers.size !== 1 ? 's' : ''} and recorded in audit log.
            </p>
          </div>
        ) : (
          <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>

            {/* Quick Templates */}
            <div>
              <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: '8px' }}>
                Quick Templates
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {QUICK_TEMPLATES.map((tmpl, i) => (
                  <button
                    key={i}
                    onClick={() => applyTemplate(tmpl)}
                    style={{
                      fontSize: '10px', padding: '4px 10px', borderRadius: '4px',
                      border: '1px solid var(--border)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                    onMouseEnter={e => {
                      e.target.style.borderColor = 'var(--accent)';
                      e.target.style.color = 'var(--text-primary)';
                    }}
                    onMouseLeave={e => {
                      e.target.style.borderColor = 'var(--border)';
                      e.target.style.color = 'var(--text-secondary)';
                    }}
                  >
                    {tmpl.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Message */}
            <div>
              <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: '8px' }}>
                Message <span style={{ color: 'var(--danger)' }}>*</span>
              </label>
              <textarea
                value={message}
                onChange={e => setMessage(e.target.value)}
                placeholder="Write your reminder message here..."
                rows={4}
                style={{
                  width: '100%', padding: '10px 12px', borderRadius: '6px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)', fontSize: '12px',
                  resize: 'vertical', fontFamily: 'inherit',
                  lineHeight: 1.6, outline: 'none',
                  boxSizing: 'border-box'
                }}
                onFocus={e => e.target.style.borderColor = 'var(--accent)'}
                onBlur={e => e.target.style.borderColor = 'var(--border)'}
              />
              <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px', textAlign: 'right' }}>
                {message.length}/500 characters
              </div>
            </div>

            {/* Priority + Due Date row */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              {/* Priority */}
              <div>
                <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: '8px' }}>
                  Priority
                </label>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {PRIORITY_OPTIONS.map(p => (
                    <button
                      key={p}
                      onClick={() => setPriority(p)}
                      style={{
                        fontSize: '10px', padding: '4px 10px', borderRadius: '4px',
                        border: `1px solid ${priority === p ? priorityColors[p].border : 'var(--border)'}`,
                        backgroundColor: priority === p ? priorityColors[p].bg : 'var(--bg-surface)',
                        color: priority === p ? priorityColors[p].color : 'var(--text-muted)',
                        cursor: 'pointer', fontWeight: priority === p ? 600 : 400,
                        transition: 'all 0.15s ease',
                      }}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional Due Date */}
              <div>
                <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: '8px' }}>
                  Include Due Date
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                  <button
                    onClick={() => setIncludeDueDate(!includeDueDate)}
                    style={{
                      width: '32px', height: '18px', borderRadius: '9px',
                      border: 'none', cursor: 'pointer',
                      backgroundColor: includeDueDate ? 'var(--accent)' : 'var(--bg-page)',
                      position: 'relative', transition: 'background 0.2s',
                      outline: '1px solid var(--border)'
                    }}
                  >
                    <span style={{
                      position: 'absolute', top: '2px',
                      left: includeDueDate ? '16px' : '2px',
                      width: '14px', height: '14px',
                      borderRadius: '50%', backgroundColor: 'white',
                      transition: 'left 0.2s',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
                    }} />
                  </button>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                    {includeDueDate ? 'On' : 'Off'}
                  </span>
                </div>
                {includeDueDate && (
                  <input
                    type="date"
                    value={dueDate}
                    onChange={e => setDueDate(e.target.value)}
                    style={{
                      padding: '6px 10px', borderRadius: '6px',
                      border: '1px solid var(--border)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)', fontSize: '11px',
                      outline: 'none', width: '100%', boxSizing: 'border-box'
                    }}
                  />
                )}
              </div>
            </div>

            {/* Recipients */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                  Recipients ({selectedMembers.size} of {teamMembers.length} selected)
                </label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    onClick={selectAll}
                    style={{ fontSize: '10px', color: 'var(--accent)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                  >
                    Select All
                  </button>
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>·</span>
                  <button
                    onClick={clearAll}
                    style={{ fontSize: '10px', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                  >
                    Clear
                  </button>
                </div>
              </div>

              {teamMembers.length === 0 ? (
                <div style={{
                  padding: '16px', textAlign: 'center',
                  color: 'var(--text-muted)', fontSize: '12px',
                  border: '1px dashed var(--border)', borderRadius: '6px'
                }}>
                  <Info size={14} style={{ marginBottom: '6px', opacity: 0.5 }} />
                  <div>No team members found under your managed projects.</div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {teamMembers.map(member => {
                    const isSelected = selectedMembers.has(member.id);
                    const pending = getPendingCount(member.id);
                    return (
                      <div
                        key={member.id}
                        onClick={() => toggleMember(member.id)}
                        style={{
                          display: 'flex', alignItems: 'center', gap: '12px',
                          padding: '10px 14px', borderRadius: '8px', cursor: 'pointer',
                          border: `1px solid ${isSelected ? 'rgba(99,102,241,0.4)' : 'var(--border)'}`,
                          backgroundColor: isSelected ? 'rgba(99,102,241,0.07)' : 'var(--bg-surface)',
                          transition: 'all 0.15s ease',
                          userSelect: 'none',
                        }}
                      >
                        {/* Checkbox */}
                        <div style={{
                          width: '16px', height: '16px', borderRadius: '4px', flexShrink: 0,
                          border: `2px solid ${isSelected ? '#818cf8' : 'var(--border)'}`,
                          backgroundColor: isSelected ? '#818cf8' : 'transparent',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          transition: 'all 0.15s ease'
                        }}>
                          {isSelected && (
                            <svg width="9" height="7" viewBox="0 0 9 7" fill="none">
                              <path d="M1 3.5L3.5 6L8 1" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          )}
                        </div>

                        {/* Avatar */}
                        <div style={{
                          width: '30px', height: '30px', borderRadius: '6px', flexShrink: 0,
                          backgroundColor: 'var(--bg-page)', border: '1px solid var(--border)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: '10px', fontWeight: 700, color: 'var(--text-secondary)',
                          fontFamily: 'var(--font-mono)'
                        }}>
                          {member.avatar}
                        </div>

                        {/* Info */}
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: '12px', fontWeight: 600, color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
                            {member.name}
                          </div>
                          <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                            {member.department} · {member.role}
                          </div>
                        </div>

                        {/* Pending tasks badge */}
                        {pending > 0 && (
                          <div style={{
                            fontSize: '9px', fontWeight: 700,
                            padding: '2px 7px', borderRadius: '10px',
                            backgroundColor: 'rgba(246,194,62,0.15)',
                            color: '#f6c23e',
                            border: '1px solid rgba(246,194,62,0.3)',
                            fontFamily: 'var(--font-mono)',
                            flexShrink: 0,
                          }}>
                            {pending} pending
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Info banner */}
            <div style={{
              display: 'flex', gap: '8px', padding: '10px 12px', borderRadius: '6px',
              backgroundColor: 'rgba(99,102,241,0.08)',
              border: '1px solid rgba(99,102,241,0.2)',
            }}>
              <Info size={13} style={{ color: '#818cf8', flexShrink: 0, marginTop: '1px' }} />
              <p style={{ fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
                Reminders will appear in real-time in each recipient's notification feed and will be recorded in the audit log for compliance tracking.
              </p>
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', paddingTop: '4px' }}>
              <button className="btn" onClick={onClose} style={{ fontSize: '12px' }}>
                Cancel
              </button>
              <button
                onClick={handleSend}
                disabled={!canSend}
                style={{
                  display: 'flex', alignItems: 'center', gap: '7px',
                  padding: '8px 18px', borderRadius: '6px', border: 'none',
                  backgroundColor: canSend ? '#818cf8' : 'var(--bg-page)',
                  color: canSend ? 'white' : 'var(--text-muted)',
                  fontSize: '12px', fontWeight: 600,
                  cursor: canSend ? 'pointer' : 'not-allowed',
                  transition: 'all 0.15s ease',
                  fontFamily: 'inherit',
                }}
              >
                <Send size={13} />
                Send to {selectedMembers.size} member{selectedMembers.size !== 1 ? 's' : ''}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
