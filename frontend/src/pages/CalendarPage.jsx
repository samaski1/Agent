import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { 
  Calendar as CalendarIcon, Video, RefreshCw, Plus, X, 
  Check, Info, User, HelpCircle, Loader2, Sparkles,
  ChevronLeft, ChevronRight, Clock, Link2
} from 'lucide-react';
import MicrosoftLoginModal from '../components/MicrosoftLoginModal';

export default function CalendarPage() {
  const { state, dispatch } = useApp();
  const { currentUser, meetings = [], integrations = { teamsConnected: false, outlookConnected: false }, lastSyncTime } = state;

  const [isSyncing, setIsSyncing] = useState(false);
  const [selectedMeeting, setSelectedMeeting] = useState(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);

  // Calendar view states
  const [viewMode, setViewMode] = useState('month'); // 'month' | 'week' | 'day'
  const [viewDate, setViewDate] = useState(new Date()); // Default to current system date

  // New meeting form states
  const [formSubject, setFormSubject] = useState('');
  const [formDate, setFormDate] = useState(new Date().toISOString().substring(0, 10));
  const [formTime, setFormTime] = useState('11:00 AM');
  const [formEndTime, setFormEndTime] = useState('12:00 PM');
  const [formPlatform, setFormPlatform] = useState('Teams');
  const [formDesc, setFormDesc] = useState('');
  const [formAttendees, setFormAttendees] = useState('');

  if (!currentUser) return null;

  const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const hours = [
    { label: '09:00 AM', value: 9 },
    { label: '10:00 AM', value: 10 },
    { label: '11:00 AM', value: 11 },
    { label: '12:00 PM', value: 12 },
    { label: '01:00 PM', value: 13 },
    { label: '02:00 PM', value: 14 },
    { label: '03:00 PM', value: 15 },
    { label: '04:00 PM', value: 16 },
    { label: '05:00 PM', value: 17 },
    { label: '06:00 PM', value: 18 }
  ];

  // Formatting date helper: YYYY-MM-DD
  const formatDateString = (d) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Parse hour from startTime string e.g. "10:00 AM" -> 10
  const getMeetingHour = (startTime) => {
    const match = startTime.match(/(\d+):(\d+)\s*(AM|PM)/i);
    if (!match) return 9;
    let h = parseInt(match[1]);
    const ampm = match[3].toUpperCase();
    if (ampm === 'PM' && h < 12) h += 12;
    if (ampm === 'AM' && h === 12) h = 0;
    return h;
  };

  // Date Navigation Handlers
  const handlePrev = () => {
    const d = new Date(viewDate);
    if (viewMode === 'month') {
      d.setMonth(viewDate.getMonth() - 1);
    } else if (viewMode === 'week') {
      d.setDate(viewDate.getDate() - 7);
    } else {
      d.setDate(viewDate.getDate() - 1);
    }
    setViewDate(d);
  };

  const handleNext = () => {
    const d = new Date(viewDate);
    if (viewMode === 'month') {
      d.setMonth(viewDate.getMonth() + 1);
    } else if (viewMode === 'week') {
      d.setDate(viewDate.getDate() + 7);
    } else {
      d.setDate(viewDate.getDate() + 1);
    }
    setViewDate(d);
  };

  const handleToday = () => {
    setViewDate(new Date()); // Align to current system date
  };

  const getHeaderLabel = () => {
    const monthName = months[viewDate.getMonth()];
    const year = viewDate.getFullYear();
    
    if (viewMode === 'day') {
      return `${monthName} ${viewDate.getDate()}, ${year}`;
    }
    
    if (viewMode === 'week') {
      const start = new Date(viewDate);
      start.setDate(viewDate.getDate() - viewDate.getDay());
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      
      if (start.getMonth() === end.getMonth()) {
        return `${monthName} ${year}`;
      } else if (start.getFullYear() === end.getFullYear()) {
        return `${months[start.getMonth()]} - ${months[end.getMonth()]} ${year}`;
      } else {
        return `${months[start.getMonth()]} ${start.getFullYear()} - ${months[end.getMonth()]} ${end.getFullYear()}`;
      }
    }
    
    return `${monthName} ${year}`;
  };

  // Grid dates generators
  const getMonthGrid = () => {
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    
    const firstDay = new Date(year, month, 1);
    const startDay = firstDay.getDay(); // Weekday index (0 = Sunday)
    
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();
    
    const grid = [];
    
    // Fill previous month days
    for (let i = startDay - 1; i >= 0; i--) {
      grid.push({
        date: new Date(year, month - 1, prevMonthDays - i),
        isCurrentMonth: false
      });
    }
    
    // Fill current month days
    for (let i = 1; i <= daysInMonth; i++) {
      grid.push({
        date: new Date(year, month, i),
        isCurrentMonth: true
      });
    }
    
    // Fill next month days to make exact 42 cells (6 weeks)
    const remaining = 42 - grid.length;
    for (let i = 1; i <= remaining; i++) {
      grid.push({
        date: new Date(year, month + 1, i),
        isCurrentMonth: false
      });
    }
    
    return grid;
  };

  const getWeekDays = () => {
    const start = new Date(viewDate);
    start.setDate(viewDate.getDate() - viewDate.getDay());
    return [0, 1, 2, 3, 4, 5, 6].map(i => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  };

  // Sync / Action Handlers
  const handleSync = () => {
    setIsSyncing(true);
    setTimeout(() => {
      dispatch({ type: 'SYNC_EXTERNAL_CALENDAR' });
      setIsSyncing(false);
    }, 1200);
  };

  const handleOpenCreateModal = (dateStr = formatDateString(viewDate)) => {
    setFormDate(dateStr);
    setIsCreateOpen(true);
  };

  const handleCreateMeeting = (e) => {
    e.preventDefault();
    if (!formSubject.trim()) return;

    const meetId = `m_${Date.now()}`;
    const generatedLink = formPlatform === 'Teams' ? `https://teams.microsoft.com/l/meetup-join/meet_${Math.random().toString(36).substr(2, 9)}` : '';

    const newMeeting = {
      id: meetId,
      subject: formSubject.trim(),
      date: formDate,
      startTime: formTime,
      endTime: formEndTime,
      platform: formPlatform,
      organizer: currentUser.name,
      attendees: [currentUser.name, ...formAttendees.split(',').map(a => a.trim()).filter(Boolean)],
      description: formDesc.trim(),
      link: generatedLink,
      synced: true,
      actionItems: []
    };

    dispatch({
      type: 'SCHEDULE_MEETING',
      payload: newMeeting
    });

    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        actionType: 'SCHEDULE_MEETING',
        entity: `Meeting (${meetId})`,
        detail: `User scheduled a ${formPlatform} meeting: "${formSubject}"`,
        ipAddress: '127.0.0.1'
      }
    });

    // Reset Form
    setFormSubject('');
    setFormDesc('');
    setFormAttendees('');
    setIsCreateOpen(false);
  };

  const handleImportActionItem = (meeting, actionItem) => {
    dispatch({
      type: 'ADD_PLAN_ITEM',
      payload: {
        id: `pi_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        userId: currentUser.id,
        title: `[${meeting.platform} Action] ${actionItem.title}`,
        priority: 'High',
        status: 'To Do'
      }
    });
  };

  const isConnected = integrations.teamsConnected || integrations.outlookConnected;
  const todayStr = new Date().toISOString().substring(0, 10); // App-wide today reference

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', height: '100%', overflowY: 'auto' }}>
      
      {/* Title & Sync control */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CalendarIcon size={18} style={{ color: 'var(--accent)' }} /> Outlook & Teams Calendar
          </h1>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>
            Synchronize calendar assets, manage corporate schedules, and join virtual Teams meetings.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          {isConnected && (
            <button className="btn btn-ghost" onClick={handleSync} disabled={isSyncing}>
              {isSyncing ? (
                <Loader2 size={12} className="spinner" style={{ animation: 'spin 1s linear infinite' }} />
              ) : (
                <RefreshCw size={12} />
              )}
              {isSyncing ? 'Syncing...' : 'Sync Calendar'}
            </button>
          )}
          <button className="btn btn-primary" onClick={() => handleOpenCreateModal()}>
            <Plus size={12} /> New Meeting
          </button>
        </div>
      </div>

      {/* Connectivity Banner */}
      {!isConnected && (
        <div className="card" style={{ 
          flexDirection: 'row', 
          justifyContent: 'space-between', 
          alignItems: 'center', 
          padding: '12px 16px', 
          backgroundColor: 'var(--accent-dim)',
          borderColor: 'rgba(59, 130, 246, 0.2)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Info size={16} style={{ color: 'var(--accent)' }} />
            <span style={{ fontSize: '12px', color: 'var(--text-primary)' }}>
              Microsoft Outlook & Teams integrations are offline. Sync your calendar to import scheduled items automatically.
            </span>
          </div>
          <button className="btn btn-primary" style={{ padding: '4px 10px', fontSize: '11px' }} onClick={() => setIsAuthOpen(true)}>
            Connect Office 365
          </button>
        </div>
      )}

      {/* Date Navigation & View Modes */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: 'var(--bg-surface)', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border)' }}>
        {/* Navigations */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button className="btn btn-ghost btn-icon" onClick={handlePrev} style={{ width: '28px', height: '28px' }}>
            <ChevronLeft size={16} />
          </button>
          <button className="btn btn-ghost" onClick={handleToday} style={{ fontSize: '12px', padding: '4px 12px' }}>
            Today
          </button>
          <button className="btn btn-ghost btn-icon" onClick={handleNext} style={{ width: '28px', height: '28px' }}>
            <ChevronRight size={16} />
          </button>
          <span style={{ fontSize: '14px', fontWeight: 650, color: 'var(--text-primary)', marginLeft: '8px' }}>
            {getHeaderLabel()}
          </span>
        </div>

        {/* View Tabs Selector */}
        <div style={{ display: 'flex', border: '1px solid var(--border)', borderRadius: '6px', overflow: 'hidden' }}>
          {['month', 'week', 'day'].map((mode) => (
            <button 
              key={mode}
              className="btn btn-ghost" 
              onClick={() => setViewMode(mode)}
              style={{ 
                borderRadius: 0, 
                border: 'none', 
                padding: '4px 14px',
                fontSize: '11.5px',
                backgroundColor: viewMode === mode ? 'var(--bg-elevated)' : 'transparent',
                color: viewMode === mode ? 'var(--text-primary)' : 'var(--text-secondary)'
              }}
            >
              {mode.charAt(0).toUpperCase() + mode.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* --------------------------------------- */}
      {/* MONTH VIEW GRID                         */}
      {/* --------------------------------------- */}
      {viewMode === 'month' && (
        <div style={{ 
          border: '1px solid var(--border)', 
          borderRadius: '8px', 
          backgroundColor: 'var(--bg-surface)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column'
        }}>
          {/* Weekday headers */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', backgroundColor: 'var(--bg-elevated)', borderBottom: '1px solid var(--border)', textAlign: 'center' }}>
            {weekdays.map((day, idx) => (
              <div key={idx} style={{ padding: '10px 4px', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>
                {day.substring(0, 3).toUpperCase()}
              </div>
            ))}
          </div>

          {/* Month grid cells */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gridAutoRows: 'minmax(110px, auto)' }}>
            {getMonthGrid().map((cell, idx) => {
              const cellDateStr = formatDateString(cell.date);
              const isToday = cellDateStr === todayStr;
              
              // Filter meetings for this day
              const dayMeetings = meetings.filter(m => m.date === cellDateStr);

              return (
                <div 
                  key={idx}
                  onClick={() => handleOpenCreateModal(cellDateStr)}
                  style={{
                    borderRight: (idx + 1) % 7 === 0 ? 'none' : '1px solid var(--border)',
                    borderBottom: idx < 35 ? '1px solid var(--border)' : 'none',
                    padding: '8px',
                    backgroundColor: cell.isCurrentMonth ? 'transparent' : 'rgba(255, 255, 255, 0.01)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px',
                    position: 'relative',
                    cursor: 'pointer'
                  }}
                  className="calendar-cell"
                >
                  {/* Date Number */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                    <span style={{ 
                      fontSize: '11.5px', 
                      fontWeight: cell.isCurrentMonth ? 600 : 400,
                      color: isToday ? '#ffffff' : cell.isCurrentMonth ? 'var(--text-primary)' : 'var(--text-muted)',
                      backgroundColor: isToday ? 'var(--accent)' : 'transparent',
                      width: isToday ? '22px' : 'auto',
                      height: isToday ? '22px' : 'auto',
                      borderRadius: isToday ? '50%' : 'none',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      {cell.date.getDate()}
                    </span>
                  </div>

                  {/* Day Meetings */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', flex: 1, overflowY: 'auto' }}>
                    {dayMeetings.map(m => (
                      <div 
                        key={m.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedMeeting(m);
                        }}
                        style={{
                          backgroundColor: m.platform === 'Teams' ? 'rgba(70, 36, 70, 0.25)' : 'rgba(0, 120, 212, 0.25)',
                          borderLeft: `2.5px solid ${m.platform === 'Teams' ? '#c8b4c8' : '#0078d4'}`,
                          borderRadius: '3px',
                          padding: '4px 6px',
                          fontSize: '9.5px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '1px',
                          boxShadow: '0 1px 2px rgba(0, 0, 0, 0.1)',
                          cursor: 'pointer'
                        }}
                      >
                        <span style={{ fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {m.subject}
                        </span>
                        <span style={{ color: 'var(--text-secondary)', fontSize: '8px' }}>
                          {m.startTime}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* --------------------------------------- */}
      {/* WEEK VIEW GRID                          */}
      {/* --------------------------------------- */}
      {viewMode === 'week' && (
        <div style={{ 
          border: '1px solid var(--border)', 
          borderRadius: '8px', 
          backgroundColor: 'var(--bg-surface)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column'
        }}>
          {/* Days Header */}
          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: '70px repeat(7, 1fr)', 
            borderBottom: '1px solid var(--border)',
            backgroundColor: 'var(--bg-elevated)',
            textAlign: 'center',
            fontWeight: 600,
            fontSize: '11px'
          }}>
            <div style={{ padding: '12px 6px', color: 'var(--text-muted)', borderRight: '1px solid var(--border)' }}>Time</div>
            {getWeekDays().map((day, idx) => {
              const dayStr = formatDateString(day);
              const isToday = dayStr === todayStr;
              return (
                <div 
                  key={idx} 
                  style={{ 
                    padding: '10px 4px', 
                    color: isToday ? 'var(--accent)' : 'var(--text-primary)', 
                    borderRight: idx < 6 ? '1px solid var(--border)' : 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px',
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isToday ? 'rgba(59, 130, 246, 0.02)' : 'transparent'
                  }}
                >
                  <span style={{ fontSize: '9px', textTransform: 'uppercase', color: 'var(--text-muted)' }}>{weekdays[idx].substring(0, 3)}</span>
                  <span style={{ 
                    fontSize: '13px', 
                    fontWeight: 700, 
                    color: isToday ? '#ffffff' : 'var(--text-primary)',
                    backgroundColor: isToday ? 'var(--accent)' : 'transparent',
                    width: isToday ? '24px' : 'auto',
                    height: isToday ? '24px' : 'auto',
                    borderRadius: isToday ? '50%' : 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    {day.getDate()}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Hour Grid Rows */}
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {hours.map((hour, hIdx) => (
              <div 
                key={hIdx} 
                style={{ 
                  display: 'grid', 
                  gridTemplateColumns: '70px repeat(7, 1fr)',
                  borderBottom: hIdx < hours.length - 1 ? '1px solid var(--border)' : 'none',
                  minHeight: '70px'
                }}
              >
                {/* Hour label */}
                <div style={{ 
                  padding: '8px', 
                  color: 'var(--text-muted)', 
                  fontSize: '9.5px', 
                  fontFamily: 'var(--font-mono)',
                  textAlign: 'right',
                  borderRight: '1px solid var(--border)',
                  backgroundColor: 'var(--bg-elevated)'
                }}>
                  {hour.label}
                </div>

                {/* Day Columns */}
                {getWeekDays().map((day, dIdx) => {
                  const dayStr = formatDateString(day);
                  const cellMeetings = meetings.filter(m => {
                    return m.date === dayStr && getMeetingHour(m.startTime) === hour.value;
                  });

                  return (
                    <div 
                      key={dIdx} 
                      onClick={() => handleOpenCreateModal(dayStr)}
                      style={{ 
                        padding: '4px', 
                        position: 'relative',
                        borderRight: dIdx < 6 ? '1px solid var(--border)' : 'none',
                        backgroundColor: dayStr === todayStr ? 'rgba(59, 130, 246, 0.01)' : 'transparent',
                        cursor: 'pointer'
                      }}
                    >
                      {cellMeetings.map(m => (
                        <div 
                          key={m.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedMeeting(m);
                          }}
                          style={{
                            backgroundColor: m.platform === 'Teams' ? 'rgba(70, 36, 70, 0.25)' : 'rgba(0, 120, 212, 0.25)',
                            borderLeft: `3px solid ${m.platform === 'Teams' ? '#c8b4c8' : '#0078d4'}`,
                            borderRadius: '4px',
                            padding: '6px 8px',
                            fontSize: '10px',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '2px',
                            height: '100%',
                            justifyContent: 'center',
                            boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
                          }}
                        >
                          <span style={{ fontWeight: 655, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {m.subject}
                          </span>
                          <span style={{ color: 'var(--text-secondary)', fontSize: '8.5px' }}>
                            {m.startTime} · {m.platform}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* --------------------------------------- */}
      {/* DAY VIEW                                */}
      {/* --------------------------------------- */}
      {viewMode === 'day' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1.8fr 1.2fr', gap: '20px' }}>
          {/* Day Schedule Grid */}
          <div style={{ 
            border: '1px solid var(--border)', 
            borderRadius: '8px', 
            backgroundColor: 'var(--bg-surface)',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column'
          }}>
            <div style={{ 
              padding: '12px 16px', 
              borderBottom: '1px solid var(--border)', 
              backgroundColor: 'var(--bg-elevated)', 
              fontSize: '12px', 
              fontWeight: 600,
              color: 'var(--text-primary)'
            }}>
              Timeline agenda for {weekdays[viewDate.getDay()]}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {hours.map((hour, idx) => {
                const dayStr = formatDateString(viewDate);
                const hourMeetings = meetings.filter(m => {
                  return m.date === dayStr && getMeetingHour(m.startTime) === hour.value;
                });

                return (
                  <div 
                    key={idx}
                    onClick={() => handleOpenCreateModal(dayStr)}
                    style={{ 
                      display: 'grid', 
                      gridTemplateColumns: '80px 1fr', 
                      borderBottom: idx < hours.length - 1 ? '1px solid var(--border)' : 'none', 
                      minHeight: '70px',
                      cursor: 'pointer'
                    }}
                  >
                    <div style={{ 
                      padding: '8px', 
                      borderRight: '1px solid var(--border)', 
                      textAlign: 'right', 
                      color: 'var(--text-muted)', 
                      fontSize: '10px', 
                      fontFamily: 'var(--font-mono)',
                      backgroundColor: 'var(--bg-elevated)'
                    }}>
                      {hour.label}
                    </div>
                    
                    <div style={{ padding: '6px', display: 'flex', flexDirection: 'column', gap: '4px', justifyContent: 'center' }}>
                      {hourMeetings.map(m => (
                        <div 
                          key={m.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedMeeting(m);
                          }}
                          style={{
                            backgroundColor: m.platform === 'Teams' ? 'rgba(70, 36, 70, 0.2)' : 'rgba(0, 120, 212, 0.2)',
                            borderLeft: `4px solid ${m.platform === 'Teams' ? '#c8b4c8' : '#0078d4'}`,
                            padding: '10px 14px',
                            borderRadius: '6px',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            boxShadow: '0 2px 8px rgba(0, 0, 0, 0.1)',
                            cursor: 'pointer'
                          }}
                        >
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            <span style={{ fontSize: '12px', fontWeight: 650, color: 'var(--text-primary)' }}>{m.subject}</span>
                            <span style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>
                              {m.startTime} - {m.endTime} · Organizer: {m.organizer}
                            </span>
                          </div>
                          <span className="badge" style={{ fontSize: '9px' }}>{m.platform}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Today Summary agenda sidebar card */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="card" style={{ gap: '14px' }}>
              <h3 className="card-title" style={{ fontSize: '13px' }}>Agenda Summary</h3>
              <p style={{ fontSize: '11.5px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                Review all details and actionable requirements for {getHeaderLabel()} below.
              </p>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', borderTop: '1px solid var(--border)', paddingTop: '14px' }}>
                {meetings.filter(m => m.date === formatDateString(viewDate)).length === 0 ? (
                  <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '11px', padding: '10px 0' }}>
                    No corporate meetings listed.
                  </div>
                ) : (
                  meetings.filter(m => m.date === formatDateString(viewDate)).map(m => (
                    <div 
                      key={m.id} 
                      onClick={() => setSelectedMeeting(m)}
                      style={{ 
                        padding: '10px', 
                        borderRadius: '6px', 
                        backgroundColor: 'var(--bg-elevated)', 
                        border: '1px solid var(--border)',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '11.5px', fontWeight: 600 }}>{m.subject}</span>
                        <span className="badge" style={{ fontSize: '8px' }}>{m.platform}</span>
                      </div>
                      <span style={{ fontSize: '9.5px', color: 'var(--text-muted)' }}>{m.startTime} - {m.endTime}</span>
                      
                      {m.link && (
                        <a 
                          href={m.link} 
                          target="_blank" 
                          rel="noreferrer" 
                          onClick={e => e.stopPropagation()}
                          className="btn btn-ghost" 
                          style={{ alignSelf: 'flex-start', padding: '2px 8px', fontSize: '9px', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}
                        >
                          <Video size={10} /> Join Call
                        </a>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --------------------------------------- */}
      {/* Meeting Details Modal                   */}
      {/* --------------------------------------- */}
      {selectedMeeting && (
        <div className="modal-overlay" onClick={() => setSelectedMeeting(null)}>
          <div className="modal" style={{ width: '480px' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <span className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CalendarIcon size={14} style={{ color: 'var(--accent)' }} /> Meeting Specifications
              </span>
              <button className="btn btn-ghost btn-icon" onClick={() => setSelectedMeeting(null)}>
                <X size={14} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <span className="badge" style={{ 
                  fontSize: '9px', 
                  color: selectedMeeting.platform === 'Teams' ? '#c8b4c8' : '#8fb2ff',
                  borderColor: selectedMeeting.platform === 'Teams' ? 'rgba(198,180,198,0.2)' : 'rgba(143,178,255,0.2)',
                  backgroundColor: selectedMeeting.platform === 'Teams' ? 'rgba(70, 36, 70, 0.2)' : 'rgba(0, 120, 212, 0.2)'
                }}>
                  {selectedMeeting.platform.toUpperCase()} EVENT
                </span>
                <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', marginTop: '8px' }}>{selectedMeeting.subject}</h3>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {selectedMeeting.date} · {selectedMeeting.startTime} - {selectedMeeting.endTime}
                </p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ fontSize: '9px', fontWeight: 600, color: 'var(--text-muted)' }}>ORGANIZER</span>
                <span style={{ fontSize: '12px', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <User size={12} /> {selectedMeeting.organizer}
                </span>
              </div>

              {selectedMeeting.attendees && selectedMeeting.attendees.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <span style={{ fontSize: '9px', fontWeight: 600, color: 'var(--text-muted)' }}>ATTENDEES ({selectedMeeting.attendees.length})</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px' }}>
                    {selectedMeeting.attendees.map((a, idx) => (
                      <span key={idx} className="badge" style={{ fontSize: '10px' }}>{a}</span>
                    ))}
                  </div>
                </div>
              )}

              {selectedMeeting.description && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <span style={{ fontSize: '9px', fontWeight: 600, color: 'var(--text-muted)' }}>AGENDA DESCRIPTION</span>
                  <p style={{ fontSize: '11.5px', color: 'var(--text-secondary)', lineHeight: '1.4' }}>{selectedMeeting.description}</p>
                </div>
              )}

              {/* Synced Action Items */}
              {selectedMeeting.actionItems && selectedMeeting.actionItems.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', borderTop: '1px solid var(--border)', paddingTop: '12px' }}>
                  <span style={{ fontSize: '9px', fontWeight: 600, color: 'var(--text-muted)' }}>SYNCED ACTION ITEMS</span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {selectedMeeting.actionItems.map(item => (
                      <div 
                        key={item.id} 
                        style={{ 
                          display: 'flex', 
                          justifyContent: 'space-between', 
                          alignItems: 'center',
                          backgroundColor: 'var(--bg-elevated)',
                          border: '1px solid var(--border)',
                          padding: '6px 10px',
                          borderRadius: '6px'
                        }}
                      >
                        <span style={{ fontSize: '11px', color: 'var(--text-primary)' }}>{item.title}</span>
                        <button 
                          className="btn btn-ghost" 
                          onClick={() => handleImportActionItem(selectedMeeting, item)}
                          style={{ padding: '2px 8px', fontSize: '9px', display: 'flex', alignItems: 'center', gap: '4px' }}
                        >
                          <Plus size={10} /> Add to Checklist
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedMeeting.platform === 'Teams' && selectedMeeting.link && (
                <div style={{ marginTop: '8px' }}>
                  <a 
                    href={selectedMeeting.link}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-primary"
                    style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '8px' }}
                  >
                    <Video size={14} /> Join Teams Call
                  </a>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setSelectedMeeting(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* New Meeting Form Modal */}
      {isCreateOpen && (
        <div className="modal-overlay" onClick={() => setIsCreateOpen(false)}>
          <div className="modal" style={{ width: '480px' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <span className="modal-title">Schedule New Appointment</span>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setIsCreateOpen(false)}>
                <X size={14} />
              </button>
            </div>

            <form onSubmit={handleCreateMeeting} style={{ display: 'flex', flexDirection: 'column', margin: 0, padding: 0, width: '100%' }}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div className="form-group">
                  <label className="form-label">Subject</label>
                  <input 
                    type="text" 
                    className="form-input" 
                    required
                    placeholder="e.g. Project standup, Board steering alignment"
                    value={formSubject}
                    onChange={e => setFormSubject(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Date</label>
                  <input 
                    type="date" 
                    className="form-input" 
                    required
                    value={formDate}
                    onChange={e => setFormDate(e.target.value)}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Start Time</label>
                    <input 
                      type="text" 
                      className="form-input" 
                      required
                      placeholder="e.g. 11:30 AM"
                      value={formTime}
                      onChange={e => setFormTime(e.target.value)}
                    />
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">End Time</label>
                    <input 
                      type="text" 
                      className="form-input" 
                      required
                      placeholder="e.g. 12:30 PM"
                      value={formEndTime}
                      onChange={e => setFormEndTime(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Collaboration Platform</label>
                  <select className="form-select" value={formPlatform} onChange={e => setFormPlatform(e.target.value)}>
                    <option value="Teams">Microsoft Teams Meetings</option>
                    <option value="Outlook">Outlook Calendar Event</option>
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Attendees (comma-separated)</label>
                  <input 
                    type="text" 
                    className="form-input" 
                    placeholder="e.g. Pratik Deshmukh, Thrishin Anchan"
                    value={formAttendees}
                    onChange={e => setFormAttendees(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Agenda Description</label>
                  <textarea 
                    className="form-textarea" 
                    placeholder="Summarize meeting topics..."
                    value={formDesc}
                    onChange={e => setFormDesc(e.target.value)}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setIsCreateOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Schedule Meeting</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* OAuth Login Simulation Modal */}
      <MicrosoftLoginModal 
        isOpen={isAuthOpen} 
        onClose={() => setIsAuthOpen(false)}
        onAccept={(platform) => dispatch({ type: 'CONNECT_INTEGRATION', payload: platform })}
        platform="both"
      />
    </div>
  );
}
