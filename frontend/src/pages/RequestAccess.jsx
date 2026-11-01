import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { api, tabFetch } from '../services/api';
import { ShieldCheck, Send, LogOut } from 'lucide-react';

export default function RequestAccess() {
  const { state, dispatch } = useApp();
  const navigate = useNavigate();
  const { currentUser } = state;

  const [role, setRole] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  useEffect(() => {
    if (!currentUser) return;

    if (currentUser.status === 'active') {
      navigate('/');
    } else if (currentUser.status === 'declined') {
      navigate('/access-pending');
    } else if (currentUser.status === 'pending' && currentUser.requested_role && currentUser.employee_id_claim_status === 'submitted') {
      navigate('/access-pending');
    }
  }, [currentUser, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!role || (!currentUser.requested_employee_id && !/^[0-9]{1,32}$/.test(employeeId)) || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await api.post('/access-request', {
        requested_role: role,
        employee_id: currentUser.requested_employee_id || employeeId,
        note: note.trim() || undefined
      });

      if (res?.requested_role) {
        dispatch({
          type: 'SET_USER_DIRECT',
          payload: {
            ...currentUser,
            requested_role: res.requested_role,
            requested_employee_id: currentUser.requested_employee_id || employeeId,
            employee_id_claim_status: 'submitted'
          }
        });
        navigate('/access-pending');
      } else {
        throw new Error('Access request failed to process.');
      }
    } catch (err) {
      console.error('[RequestAccess] Submit error:', err);
      if (err.status === 409) {
        navigate('/access-pending');
      } else {
        setErrorMessage(err.message || 'Unable to submit your access request. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await tabFetch('/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Origin': window.location.origin,
          'Content-Type': 'application/json'
        }
      });
    } catch (e) {
      // Ignore errors on sign out
    }
    dispatch({ type: 'LOGOUT' });
    navigate('/login');
  };

  if (!currentUser) {
    return null;
  }

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#0c0c14',
      color: '#f4f4f5',
      padding: '24px',
      fontFamily: 'Inter, -apple-system, sans-serif'
    }}>
      <div style={{
        maxWidth: '480px',
        width: '100%',
        backgroundColor: '#151521',
        borderRadius: '12px',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        padding: '36px 32px',
        boxShadow: '0 20px 40px rgba(0,0,0,0.4)',
        textAlign: 'left'
      }}>
        {/* Header Icon */}
        <div style={{
          width: '56px',
          height: '56px',
          borderRadius: '50%',
          backgroundColor: 'rgba(134, 188, 37, 0.12)',
          border: '1px solid rgba(134, 188, 37, 0.3)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: '20px'
        }}>
          <ShieldCheck size={28} color="#86bc25" />
        </div>

        <h1 style={{
          fontSize: '22px',
          fontWeight: 700,
          color: '#ffffff',
          marginBottom: '6px'
        }}>
          Request Access
        </h1>

        <p style={{
          fontSize: '13px',
          color: '#a1a1aa',
          lineHeight: '1.5',
          marginBottom: '20px'
        }}>
          Signed in with your Microsoft account.
        </p>

        {/* Read-Only Identity Card */}
        <div style={{
          backgroundColor: 'rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(255, 255, 255, 0.06)',
          borderRadius: '8px',
          padding: '14px 16px',
          marginBottom: '24px'
        }}>
          <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#71717a', marginBottom: '4px' }}>
            Microsoft Account Profile
          </div>
          <div style={{ fontSize: '15px', fontWeight: 600, color: '#f4f4f5' }}>
            {currentUser.name}
          </div>
          <div style={{ fontSize: '13px', color: '#86bc25', marginTop: '2px', wordBreak: 'break-all' }}>
            {currentUser.email}
          </div>
        </div>

        {errorMessage && (
          <div style={{
            fontSize: '13px',
            color: '#ef4444',
            marginBottom: '16px',
            padding: '10px 14px',
            borderRadius: '6px',
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.2)'
          }}>
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div>
            <label htmlFor="request-employee-id" style={{ display: 'block', fontSize: '13px', fontWeight: 600,
              color: '#f4f4f5', marginBottom: '8px' }}>Employee ID</label>
            {currentUser.requested_employee_id ? (
              <div style={{ padding: '11px 14px', borderRadius: '8px', backgroundColor: 'rgba(255,255,255,.05)',
                color: '#fff' }}>{currentUser.requested_employee_id}</div>
            ) : (
              <input id="request-employee-id" type="text" inputMode="numeric" autoComplete="off"
                maxLength={32} pattern="[0-9]{1,32}" required value={employeeId}
                onChange={event => setEmployeeId(event.target.value)} placeholder="Your official employee ID"
                style={{ width: '100%', padding: '11px 14px', borderRadius: '8px',
                  backgroundColor: 'rgba(255,255,255,.05)', border: '1px solid rgba(255,255,255,.12)',
                  color: '#fff', boxSizing: 'border-box' }} />
            )}
            <p style={{ margin: '6px 0 0', color: '#a1a1aa', fontSize: '12px' }}>
              Enter your correct employee ID. You cannot change it after submission.
            </p>
          </div>
          {/* Role selection dropdown */}
          <div>
            <label htmlFor="role-select" style={{
              display: 'block',
              fontSize: '13px',
              fontWeight: 600,
              color: '#f4f4f5',
              marginBottom: '8px'
            }}>
              Role needed
            </label>
            <select
              id="role-select"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              style={{
                width: '100%',
                padding: '11px 14px',
                borderRadius: '8px',
                backgroundColor: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                color: '#ffffff',
                colorScheme: 'dark',
                fontSize: '14px',
                outline: 'none',
                cursor: 'pointer'
              }}
            >
              <option value="" disabled style={{ backgroundColor: '#151521', color: '#71717a' }}>
                Select a role...
              </option>
              <option value="user" style={{ backgroundColor: '#151521', color: '#f4f4f5' }}>
                Team Member
              </option>
              <option value="manager" style={{ backgroundColor: '#151521', color: '#f4f4f5' }}>
                Delivery Mgr
              </option>
              <option value="pmo" style={{ backgroundColor: '#151521', color: '#f4f4f5' }}>
                PMO Lead
              </option>
              <option value="leadership" style={{ backgroundColor: '#151521', color: '#f4f4f5' }}>
                Executive
              </option>

            </select>
          </div>

          {/* Note textarea with 300-char counter */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <label htmlFor="note-textarea" style={{
                fontSize: '13px',
                fontWeight: 600,
                color: '#f4f4f5'
              }}>
                Note for the access admin (optional)
              </label>
              <span style={{ fontSize: '11px', color: note.length >= 300 ? '#ef4444' : '#71717a' }}>
                {note.length}/300
              </span>
            </div>
            <textarea
              id="note-textarea"
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, 300))}
              maxLength={300}
              rows={4}
              placeholder="Provide any context or project justification for the access admin..."
              style={{
                width: '100%',
                padding: '11px 14px',
                borderRadius: '8px',
                backgroundColor: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                color: '#ffffff',
                fontSize: '13px',
                lineHeight: '1.5',
                outline: 'none',
                resize: 'none'
              }}
            />
          </div>

          {/* Submit button */}
          <button
            type="submit"
            id="submit-access-request-btn"
            disabled={!role || (!currentUser.requested_employee_id && !/^[0-9]{1,32}$/.test(employeeId)) || isSubmitting}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              padding: '13px 20px',
              backgroundColor: '#86bc25',
              color: '#000000',
              fontWeight: 600,
              fontSize: '14px',
              borderRadius: '8px',
              border: 'none',
              cursor: (!role || isSubmitting) ? 'not-allowed' : 'pointer',
              opacity: (!role || isSubmitting) ? 0.5 : 1,
              transition: 'all 0.2s ease'
            }}
          >
            <Send size={15} />
            {isSubmitting ? 'Submitting...' : 'Submit access request'}
          </button>

          {/* Helper caption */}
          <p style={{
            fontSize: '12px',
            color: '#71717a',
            textAlign: 'center',
            margin: 0,
            lineHeight: '1.4'
          }}>
            An access admin reviews this request. Click Check again to see the result.
          </p>

          <button
            type="button"
            onClick={handleSignOut}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              padding: '10px 16px',
              backgroundColor: 'transparent',
              color: '#a1a1aa',
              fontSize: '13px',
              borderRadius: '8px',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              cursor: 'pointer'
            }}
          >
            <LogOut size={14} />
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
