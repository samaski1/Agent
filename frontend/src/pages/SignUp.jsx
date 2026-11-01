import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Cpu, AlertCircle, ArrowRight } from 'lucide-react';
import { api, beginTabLogin } from '../services/api';
import { Spotlight } from '../components/ui/spotlight';
import { SparklesCore } from '../components/ui/sparkles';

const ROLE_OPTIONS = [
  { value: 'user', label: 'Team Member' },
  { value: 'manager', label: 'Delivery Mgr' },
  { value: 'pmo', label: 'PMO Lead' },
  { value: 'leadership', label: 'Executive' }
];

export default function SignUp() {
  const { state } = useApp();
  const navigate = useNavigate();
  const { currentUser } = state;

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [requestedRole, setRequestedRole] = useState('');
  const [note, setNote] = useState('');
  const [allowedDomain, setAllowedDomain] = useState(null);
  const [domainError, setDomainError] = useState(false);
  const [configRetry, setConfigRetry] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [isSubmitted, setIsSubmitted] = useState(false);

  // Signed-in users submit a role request through their authenticated account.
  useEffect(() => {
    if (currentUser) {
      const accountState = currentUser.status;
      if (accountState === 'active') {
        navigate('/');
      } else if (accountState === 'pending') {
        navigate(currentUser.requested_role && currentUser.employee_id_claim_status === 'submitted' ? '/access-pending' : '/request-access');
      } else if (accountState === 'declined') {
        navigate('/access-pending');
      }
    }
  }, [currentUser, navigate]);

  // Keep validation in sync with the backend, including when this tab was
  // opened before the sign-in configuration changed.
  useEffect(() => {
    let isMounted = true;
    const loadAllowedDomain = () => {
      api.get('/auth/config')
        .then(res => {
          if (!isMounted) return;
          if (!res?.allowedEmailDomain) throw new Error('Missing allowed email domain');
          setAllowedDomain(res.allowedEmailDomain.trim().toLowerCase());
          setDomainError(false);
        })
        .catch(() => {
          if (!isMounted) return;
          setAllowedDomain(null);
          setDomainError(true);
        });
    };
    loadAllowedDomain();
    window.addEventListener('focus', loadAllowedDomain);
    return () => {
      isMounted = false;
      window.removeEventListener('focus', loadAllowedDomain);
    };
  }, [configRetry]);

  const trimmedName = name.trim();
  const trimmedEmail = email.trim().toLowerCase();
  const isNameValid = trimmedName.length >= 2 && trimmedName.length <= 100;
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const emailParts = trimmedEmail.split('@');
  const isEmailValid = Boolean(allowedDomain) && emailRegex.test(trimmedEmail) && emailParts.length === 2 && emailParts[1] === allowedDomain;
  const isRoleValid = ['user', 'manager', 'pmo', 'leadership'].includes(requestedRole);
  const isEmployeeIdValid = /^[0-9]{1,32}$/.test(employeeId);
  const isFormValid = isNameValid && isEmailValid && isEmployeeIdValid && isRoleValid && note.length <= 300;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isFormValid || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      await api.post('/sign-up', {
        name: trimmedName,
        email: trimmedEmail,
        employee_id: employeeId,
        requested_role: requestedRole,
        note: note.trim() || undefined
      });
      setIsSubmitted(true);
    } catch (err) {
      if (err && err.status === 429) {
        setErrorMessage('Too many requests. Try again later.');
      } else {
        setErrorMessage(err?.message || 'Unable to submit your request. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMicrosoftSignIn = async () => {
    // Suggest the submitted address and ask Microsoft to let the person choose
    // the correct account, since approval is tied to that exact identity.
    const tabId = await beginTabLogin();
    window.location.assign(`/auth/microsoft?login_hint=${encodeURIComponent(trimmedEmail)}&tabId=${encodeURIComponent(tabId || '')}`);
  };

  return (
    <div style={{
      position: 'relative',
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'var(--bg-page)',
      padding: '24px',
      overflow: 'hidden',
      color: 'var(--text-primary)'
    }}>
      {/* Background Decorative Spotlight */}
      <Spotlight className="-top-40 left-0 md:left-60 md:-top-20" fill="#86bc25" />

      {/* Sparkles Particle Layer */}
      <div style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 0 }}>
        <SparklesCore
          id="tsparticles-signup"
          background="transparent"
          minSize={0.6}
          maxSize={1.4}
          particleDensity={40}
          className="w-full h-full"
          particleColor="#86bc25"
        />
      </div>

      {/* Sign-up Card */}
      <div style={{
        position: 'relative',
        zIndex: 10,
        width: '100%',
        maxWidth: '480px',
        backgroundColor: 'var(--bg-surface)',
        borderRadius: '16px',
        border: '1px solid var(--border)',
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
        padding: '36px 32px',
        display: 'flex',
        flexDirection: 'column',
        gap: '20px'
      }}>
        {/* Brand Header */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', textAlign: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Cpu size={22} style={{ color: 'var(--text-primary)' }} />
            </div>
            <span style={{ fontSize: '22px', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>
              Deloitte PMO
            </span>
          </div>

          <h1 style={{ fontSize: '20px', fontWeight: 700, margin: '8px 0 0 0', color: 'var(--text-primary)' }}>
            Request access
          </h1>

          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: '0', lineHeight: '1.45', textAlign: 'center' }}>
            An access admin approves your role after you sign in with Microsoft using the same email.
          </p>
        </div>

        {/* Feedback Banner */}
        {errorMessage && (
          <div style={{
            padding: '12px 14px',
            borderRadius: '8px',
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            color: '#ef4444',
            fontSize: '12.5px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
            <span>{errorMessage}</span>
          </div>
        )}

        {isSubmitted ? (
          /* Success View */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', textAlign: 'center', alignItems: 'center' }}>
            <div style={{
              width: '48px',
              height: '48px',
              borderRadius: '50%',
              backgroundColor: 'rgba(134, 188, 37, 0.15)',
              border: '1px solid #86bc25',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginTop: '4px'
            }}>
              <ArrowRight size={24} style={{ color: '#86bc25' }} />
            </div>

            <h2 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>
              Verify your Microsoft account
            </h2>

            <p style={{
              fontSize: '14px',
              color: 'var(--text-primary)',
              lineHeight: '1.5',
              margin: '0'
            }}>
              Continue with Microsoft using {trimmedEmail} to check your access.
              New accounts enter the approval queue after sign-in. If this account
              already has access, it opens the existing profile and creates no new request.
            </p>

            <button
              id="signup-microsoft-btn"
              type="button"
              onClick={handleMicrosoftSignIn}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '12px',
                padding: '13px 20px',
                backgroundColor: '#ffffff',
                color: '#1b1b1b',
                fontWeight: 600,
                fontSize: '14px',
                borderRadius: '8px',
                border: 'none',
                cursor: 'pointer',
                boxShadow: '0 4px 14px rgba(0, 0, 0, 0.25)',
                transition: 'all 0.2s ease'
              }}
            >
              <svg width="21" height="21" viewBox="0 0 21 21" xmlns="http://www.w3.org/2000/svg">
                <rect x="0" y="0" width="10" height="10" fill="#f25022" />
                <rect x="11" y="0" width="10" height="10" fill="#7fba00" />
                <rect x="0" y="11" width="10" height="10" fill="#00a4ef" />
                <rect x="11" y="11" width="10" height="10" fill="#ffb900" />
              </svg>
              Sign in with Microsoft
            </button>
          </div>
        ) : (
          /* Sign-up Form */
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Full Name Field */}
            <div>
              <label htmlFor="signup-name" style={{
                display: 'block',
                fontSize: '12.5px',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                marginBottom: '6px'
              }}>
                Full name <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input
                id="signup-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name"
                required
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  color: 'var(--text-primary)',
                  fontSize: '13.5px',
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
            </div>

            {/* Work Email Field */}
            <div>
              <label htmlFor="signup-email" style={{
                display: 'block',
                fontSize: '12.5px',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                marginBottom: '6px'
              }}>
                Microsoft account email <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input
                id="signup-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={allowedDomain ? `name@${allowedDomain}` : 'Checking allowed email domain...'}
                required
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  color: 'var(--text-primary)',
                  fontSize: '13.5px',
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
              {domainError ? (
                <span role="alert" style={{ display: 'block', marginTop: '6px', color: '#ef4444', fontSize: '12px' }}>
                  Could not check the allowed email domain. <button type="button" onClick={() => setConfigRetry(value => value + 1)} style={{ color: 'inherit', textDecoration: 'underline', background: 'none', border: 0, padding: 0, cursor: 'pointer' }}>Retry</button>
                </span>
              ) : allowedDomain && trimmedEmail && !isEmailValid ? (
                <span role="alert" style={{ display: 'block', marginTop: '6px', color: '#ef4444', fontSize: '12px' }}>
                  Use the same Microsoft email ending in @{allowedDomain}.
                </span>
              ) : null}
            </div>

            <div>
              <label htmlFor="signup-employee-id" style={{ display: 'block', fontSize: '12.5px', fontWeight: 600,
                color: 'var(--text-secondary)', marginBottom: '6px' }}>
                Employee ID <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input id="signup-employee-id" type="text" inputMode="numeric" autoComplete="off"
                maxLength={32} pattern="[0-9]{1,32}" required value={employeeId}
                onChange={event => setEmployeeId(event.target.value)} placeholder="Your official employee ID"
                style={{ width: '100%', padding: '10px 12px', borderRadius: '8px',
                  backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)',
                  color: 'var(--text-primary)', fontSize: '13.5px', boxSizing: 'border-box' }} />
              <p style={{ margin: '6px 0 0', color: 'var(--text-secondary)', fontSize: '11.5px' }}>
                Enter your correct employee ID. You cannot change it after submission.
              </p>
            </div>

            {/* Role Needed Dropdown (no default) */}
            <div>
              <label htmlFor="signup-role" style={{
                display: 'block',
                fontSize: '12.5px',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                marginBottom: '6px'
              }}>
                Role needed <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <select
                id="signup-role"
                value={requestedRole}
                onChange={(e) => setRequestedRole(e.target.value)}
                required
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  color: requestedRole ? 'var(--text-primary)' : 'var(--text-muted)',
                  fontSize: '13.5px',
                  outline: 'none',
                  boxSizing: 'border-box',
                  cursor: 'pointer'
                }}
              >
                <option value="" disabled>Select a role...</option>
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)' }}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Note for the Access Admin (optional, 300 char counter) */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label htmlFor="signup-note" style={{
                  fontSize: '12.5px',
                  fontWeight: 600,
                  color: 'var(--text-secondary)'
                }}>
                  Note for the access admin (optional)
                </label>
                <span style={{ fontSize: '11px', color: note.length >= 300 ? '#ef4444' : 'var(--text-muted)' }}>
                  {note.length}/300
                </span>
              </div>
              <textarea
                id="signup-note"
                value={note}
                maxLength={300}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                placeholder="Optional details for the access admin..."
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  color: 'var(--text-primary)',
                  fontSize: '13px',
                  outline: 'none',
                  resize: 'vertical',
                  boxSizing: 'border-box'
                }}
              />
            </div>

            {/* Submit Request Button */}
            <button
              id="signup-submit-btn"
              type="submit"
              disabled={!isFormValid || isSubmitting}
              style={{
                width: '100%',
                padding: '12px',
                backgroundColor: isFormValid ? '#86bc25' : 'var(--bg-elevated)',
                color: isFormValid ? '#000000' : 'var(--text-muted)',
                fontWeight: 700,
                fontSize: '13.5px',
                borderRadius: '8px',
                border: 'none',
                cursor: (isFormValid && !isSubmitting) ? 'pointer' : 'not-allowed',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                marginTop: '4px',
                opacity: isSubmitting ? 0.7 : 1,
                transition: 'all 0.15s ease'
              }}
            >
              {isSubmitting ? 'Submitting request...' : 'Submit request'}
              {!isSubmitting && <ArrowRight size={15} />}
            </button>
          </form>
        )}

        {/* Link: Already requested? Sign in with Microsoft */}
        <div style={{ textAlign: 'center', marginTop: '4px' }}>
          <Link
            to="/login"
            style={{
              fontSize: '12.5px',
              color: 'var(--text-secondary)',
              textDecoration: 'none',
              transition: 'color 0.15s ease'
            }}
            onMouseOver={(e) => e.target.style.color = '#86bc25'}
            onMouseOut={(e) => e.target.style.color = 'var(--text-secondary)'}
          >
            Already requested? Sign in with Microsoft
          </Link>
        </div>
      </div>
    </div>
  );
}
