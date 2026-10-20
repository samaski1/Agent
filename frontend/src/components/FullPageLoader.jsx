import './FullPageLoader.css';

export default function FullPageLoader({ theme = 'dark', progress = null }) {
  const percentage = Number.isFinite(progress) ? Math.min(100, Math.max(0, Math.round(progress))) : null;

  return (
    <div className={`pmo-boot-screen${theme === 'light' ? ' pmo-boot-screen--light' : ''}`} role="status" aria-live="polite" aria-label="Preparing your PMO workspace">
      <div className="pmo-boot-shell">
        <header className="pmo-boot-top">
          <div className="pmo-boot-brand">
            <span className="pmo-boot-mark" aria-hidden="true"><i /><i /><i /><i /></span>
            <span>PMO <strong>Workspace</strong></span>
          </div>
          <span className="pmo-boot-top-label">PORTFOLIO GOVERNANCE</span>
        </header>

        <main className="pmo-boot-main">
          <div className="pmo-boot-intro">
            <span className="pmo-boot-eyebrow"><span aria-hidden="true" /> YOUR WORKSPACE</span>
            <h1>Bringing your work into focus<span>.</span></h1>
            <p>Preparing your projects, tasks and latest updates.</p>
          </div>

          <div className="pmo-boot-preview" aria-hidden="true">
            <div className="pmo-boot-preview-top">
              <span className="pmo-boot-preview-title" />
              <span className="pmo-boot-preview-pill" />
            </div>
            <div className="pmo-boot-preview-metrics">
              <div><span /><strong /><small /></div>
              <div><span /><strong /><small /></div>
              <div><span /><strong /><small /></div>
            </div>
            <div className="pmo-boot-preview-list">
              <div><span className="pmo-boot-preview-check" /><span className="pmo-boot-preview-line" /><span className="pmo-boot-preview-end" /></div>
              <div><span className="pmo-boot-preview-check" /><span className="pmo-boot-preview-line pmo-boot-preview-line--short" /><span className="pmo-boot-preview-end" /></div>
              <div><span className="pmo-boot-preview-check" /><span className="pmo-boot-preview-line" /><span className="pmo-boot-preview-end" /></div>
            </div>
          </div>

          <div className="pmo-boot-progress">
            <div className="pmo-boot-progress-heading">
              <div className="pmo-boot-progress-label"><span className="pmo-boot-progress-dot" aria-hidden="true" /> Preparing your workspace</div>
              {percentage !== null && <span className="pmo-boot-progress-percent" aria-hidden="true">{percentage}<small>%</small></span>}
            </div>
            <div
              className={`pmo-boot-progress-track${percentage !== null ? ' pmo-boot-progress-track--determinate' : ''}`}
              role="progressbar"
              aria-label="Loading workspace"
              aria-valuemin={percentage !== null ? 0 : undefined}
              aria-valuemax={percentage !== null ? 100 : undefined}
              aria-valuenow={percentage !== null ? percentage : undefined}
            ><span style={percentage !== null ? { width: `${percentage}%` } : undefined} /></div>
          </div>
        </main>

        <footer className="pmo-boot-footer"><span>PMO WORKSPACE</span><span>Projects · People · Progress</span></footer>
      </div>
    </div>
  );
}
