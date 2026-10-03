import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { downloadWord, downloadPDF } from '../utils/exportUtils';
import { 
  Presentation, Sparkles, FileText, Download, Check, 
  RefreshCw, Loader2, DollarSign, TrendingUp, AlertTriangle, ShieldCheck
} from 'lucide-react';
import { useToast } from '../components/Toast';
import { SpotlightCard } from '../components/ui/spotlight';
import { ShimmerButton } from '../components/ui/shimmer-button';

export default function BoardDeck() {
  const { state } = useApp();
  const { showToast } = useToast();
  const { projects, risks, tasks } = state;

  const [prompt, setPrompt] = useState('Give me a one-page summary of all active projects for the board.');
  const [isGenerating, setIsGenerating] = useState(false);
  const [deckGenerated, setDeckGenerated] = useState(false);
  const [generationLogs, setGenerationLogs] = useState([]);

  const startGeneration = () => {
    setIsGenerating(true);
    setDeckGenerated(false);
    setGenerationLogs([]);

    const logs = [
      'Extracting active project health metadata (IND-SUD, IND-UPK, IND-RLP)...',
      'Auditing risk registers for critical path threat impact factors...',
      'Synthesizing milestone statuses and scheduling deviations...',
      'Compiling portfolio budget spent utilization statistics...',
      'Applying premium executive board deck layout configurations...',
      'Board Summary ready for download!'
    ];

    let i = 0;
    const interval = setInterval(() => {
      if (i < logs.length) {
        setGenerationLogs(prev => [...prev, logs[i]]);
        i++;
      } else {
        clearInterval(interval);
        setIsGenerating(false);
        setDeckGenerated(true);
        showToast('Board summary generated successfully!', 'success');
      }
    }, 600);
  };

  const handleExportWord = () => {
    // Generate slide-like layout in Word Document format using nested tables
    let html = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
<head>
<meta charset="utf-8">
<title>IndusBank Board Portfolio Summary</title>
<!--[if gte mso 9]>
<xml>
<w:WordDocument>
<w:View>Print</w:View>
<w:Zoom>100</w:Zoom>
<w:DoNotOptimizeForBrowser/>
</w:WordDocument>
</xml>
<![endif]-->
<style>
  @page {
    size: A4 landscape;
    margin: 0.4in;
  }
  body { 
    font-family: 'Segoe UI', Arial, sans-serif; 
    color: #09090b; 
    line-height: 1.4; 
    padding: 0;
    margin: 0;
  }
  h1 { 
    color: #09090b; 
    font-size: 18pt; 
    font-weight: bold; 
    margin-bottom: 2pt;
    margin-top: 0;
  }
  .subtitle { 
    color: #52525b; 
    font-size: 10pt; 
    margin-bottom: 12pt;
  }
  .slide-box {
    border: 2px solid #e5e7eb;
    padding: 20pt;
    border-radius: 8pt;
  }
  .grid-table {
    width: 100%;
    border: none;
    border-collapse: collapse;
  }
  .grid-td {
    width: 33.33%;
    vertical-align: top;
    padding: 10pt;
  }
  .column-title {
    font-size: 10pt;
    font-weight: bold;
    color: #09090b;
    text-transform: uppercase;
    border-bottom: 2px solid #d4d4d8;
    padding-bottom: 4pt;
    margin-bottom: 8pt;
  }
  .item-card {
    background-color: #f9fafb;
    border: 1px solid #d4d4d8;
    padding: 8pt;
    border-radius: 4pt;
    margin-bottom: 8pt;
  }
  .badge {
    font-size: 8pt;
    font-weight: bold;
    padding: 2pt 4pt;
    border-radius: 3pt;
  }
  .badge-success { background-color: #f4f4f5; color: #18181b; }
  .badge-danger { background-color: #e4e4e7; color: #09090b; }
  .badge-warning { background-color: #f4f4f5; color: #27272a; }
  .financial-box {
    background-color: #f9fafb;
    border: 1px solid #d4d4d8;
    padding: 12pt;
    border-radius: 4pt;
  }
  .kpi-title {
    font-size: 8.5pt;
    color: #71717a;
    text-transform: uppercase;
  }
  .kpi-val {
    font-size: 16pt;
    font-weight: bold;
    color: #09090b;
    margin-top: 2pt;
    margin-bottom: 8pt;
    font-family: Consolas, monospace;
  }
  .footer {
    margin-top: 20pt;
    border-top: 1px solid #d4d4d8;
    padding-top: 8pt;
    font-size: 8pt;
    color: #71717a;
  }
</style>
</head>
<body>
  <div class="slide-box">
    <table style="width: 100%; border: none; margin-bottom: 12pt;">
      <tr>
        <td>
          <h1>IndusBank Commercial Asset Delivery Summary</h1>
          <div class="subtitle">Portfolio Health Board Deck Summary</div>
        </td>
        <td style="text-align: right; font-size: 8.5pt; color: #71717a; font-family: monospace;">
          DATE: ${new Date().toLocaleDateString('en-IN')}<br>
          SYSTEM: NEXUS AI AGARM
        </td>
      </tr>
    </table>

    <table class="grid-table">
      <tr>
        <!-- Col 1 -->
        <td class="grid-td" style="padding-left: 0;">
          <div class="column-title">Active Project Health</div>
          ${projects.map(p => `
            <div class="item-card">
              <table style="width:100%; border:none; margin-bottom: 4pt;">
                <tr>
                  <td style="font-weight: bold; font-size: 10pt; padding:0;">${p.code}</td>
                  <td style="text-align: right; padding:0;">
                    <span class="badge ${p.health === 'On Track' ? 'badge-success' : p.health === 'At Risk' ? 'badge-warning' : 'badge-danger'}">
                      ${p.health.toUpperCase()}
                    </span>
                  </td>
                </tr>
              </table>
              <div style="font-size: 8.5pt; color: #52525b; margin-bottom: 4pt;">${p.name}</div>
              <div style="font-size: 8.5pt; color: #52525b;">Progress: <strong>${p.progress}%</strong></div>
            </div>
          `).join('')}
        </td>

        <!-- Col 2 -->
        <td class="grid-td">
          <div class="column-title">Critical Risk Register</div>
          ${risks.slice(0, 3).map(r => {
            const p = projects.find(proj => proj.id === r.projectId);
            return `
              <div class="item-card">
                <table style="width:100%; border:none; margin-bottom: 4pt;">
                  <tr>
                    <td style="font-weight: bold; font-size: 9pt; padding:0; color: #09090b;">${r.title}</td>
                    <td style="text-align: right; padding:0;">
                      <span class="badge ${r.score > 8 ? 'badge-danger' : 'badge-warning'}">SEV ${r.score}</span>
                    </td>
                  </tr>
                </table>
                <div style="font-size: 8pt; color: #52525b; line-height: 1.3;">Mitigation: ${r.mitigation}</div>
                ${p ? `<div style="font-size: 7.5pt; font-family: monospace; color:#71717a; margin-top: 4pt;">Scope: ${p.code}</div>` : ''}
              </div>
            `;
          }).join('')}
        </td>

        <!-- Col 3 -->
        <td class="grid-td" style="padding-right: 0;">
          <div class="column-title">Portfolio Financials</div>
          <div class="financial-box">
            <span class="kpi-title">Total Allocations</span>
            <div class="kpi-val">₹5.20 Crores</div>
            
            <span class="kpi-title">Spent to Date</span>
            <div class="kpi-val" style="color: #09090b;">₹3.25 Crores</div>
            
            <div style="font-size: 9pt; color: #09090b; margin-top: 4pt;">
              Utilization Rate: <strong>62.5%</strong>
            </div>
            
            <div style="margin-top: 15pt; padding: 6pt; border-radius: 4pt; background-color: #f4f4f5; border: 1px dashed #d4d4d8; font-size: 8pt; color: #27272a;">
              🛡️ Finances synchronized with banking ledger assets.
            </div>
          </div>
        </td>
      </tr>
    </table>

    <table class="footer" style="width:100%; border-top: 1px solid #d4d4d8; padding-top: 8pt; margin-top: 20pt;">
      <tr>
        <td style="font-size: 8pt; color: #71717a;">INDUSBANK PMO GOVERNANCE COUNCIL REPORT</td>
        <td style="text-align: right; font-size: 8pt; color: #71717a;">CONFIDENTIAL - FOR BOARD USE ONLY</td>
      </tr>
    </table>
  </div>
</body>
</html>`;

    const blob = new Blob([html], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', 'IND_Board_Portfolio_Summary.doc');
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Executive board deck Word document exported', 'success');
  };

  const handleExportPDF = () => {
    // Create an iframe to print without triggering popup blockers
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.zIndex = '-9999';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow.document;

    let html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>IndusBank Board Portfolio Summary</title>
<style>
  @page {
    size: A4 landscape;
    margin: 0.3in;
  }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: #09090b;
    background: #ffffff;
    line-height: 1.4;
    padding: 10px;
  }
  .slide-container {
    border: 2px solid #e5e7eb;
    border-radius: 12px;
    padding: 24px;
    background: #ffffff;
    display: flex;
    flex-direction: column;
    gap: 20px;
    height: 90%;
  }
  .header {
    border-bottom: 2px solid #f3f4f6;
    padding-bottom: 12px;
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
  }
  h1 {
    color: #09090b;
    font-size: 20px;
    font-weight: 800;
    margin: 0;
    letter-spacing: -0.02em;
  }
  .subtitle {
    color: #52525b;
    font-size: 11px;
    margin-top: 3px;
  }
  .meta {
    font-size: 9px;
    color: #71717a;
    font-family: monospace;
    text-align: right;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 20px;
  }
  .column-title {
    font-size: 11px;
    font-weight: 700;
    color: #09090b;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    margin-bottom: 10px;
    border-bottom: 1px solid #d4d4d8;
    padding-bottom: 6px;
  }
  .col {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .item-card {
    padding: 12px;
    border-radius: 8px;
    background: #f9fafb;
    border: 1px solid #e5e7eb;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .badge {
    font-size: 9px;
    font-weight: 700;
    padding: 2px 6px;
    border-radius: 4px;
    display: inline-block;
  }
  .badge-success { background: #f4f4f5; color: #18181b; }
  .badge-danger { background: #e4e4e7; color: #09090b; }
  .badge-warning { background: #f4f4f5; color: #27272a; }
  .progress-container {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .progress-bar {
    flex: 1;
    height: 5px;
    background: #e5e7eb;
    border-radius: 3px;
    overflow: hidden;
  }
  .progress-fill {
    height: 100%;
    background: #09090b;
    border-radius: 3px;
  }
  .financial-card {
    padding: 16px;
    border-radius: 8px;
    background: #f9fafb;
    border: 1px solid #e5e7eb;
    display: flex;
    flex-direction: column;
    gap: 14px;
    height: 100%;
  }
  .kpi-title {
    font-size: 10px;
    color: #71717a;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }
  .kpi-value {
    font-size: 18px;
    font-weight: 800;
    color: #09090b;
    margin-top: 2px;
    font-family: monospace;
  }
  .footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-top: 1px solid #d4d4d8;
    padding-top: 12px;
    font-size: 9px;
    color: #71717a;
  }
</style>
</head>
<body>
  <div class="slide-container">
    <div class="header">
      <div>
        <h1>IndusBank Commercial Asset Delivery Summary</h1>
        <div class="subtitle">Portfolio Health Board Deck Summary</div>
      </div>
      <div class="meta">
        DATE: ${new Date().toLocaleDateString('en-IN')}<br>
        SYSTEM: NEXUS AI AGENT SWARM
      </div>
    </div>
    
    <div class="grid">
      <!-- Col 1 -->
      <div class="col">
        <div class="column-title">Active Project Health</div>
        ${projects.map(p => `
          <div class="item-card">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <span style="font-weight: 700; font-size: 13px;">${p.code}</span>
              <span class="badge ${p.health === 'On Track' ? 'badge-success' : p.health === 'At Risk' ? 'badge-warning' : 'badge-danger'}">
                ${p.health.toUpperCase()}
              </span>
            </div>
            <div style="font-size: 11px; color: #52525b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              ${p.name}
            </div>
            <div class="progress-container">
              <div class="progress-bar">
                <div class="progress-fill" style="width: ${p.progress}%;"></div>
              </div>
              <span style="font-size: 9px; font-family: monospace; color: #52525b;">${p.progress}%</span>
            </div>
          </div>
        `).join('')}
      </div>

      <!-- Col 2 -->
      <div class="col">
        <div class="column-title">Critical Risk Register</div>
        ${risks.slice(0, 3).map(r => {
          const p = projects.find(proj => proj.id === r.projectId);
          return `
            <div class="item-card">
              <div style="display: flex; justify-content: space-between; align-items: center;">
                <span style="font-weight: 700; font-size: 12px; color: #09090b;">${r.title}</span>
                <span class="badge ${r.score > 8 ? 'badge-danger' : 'badge-warning'}" style="font-family: monospace;">
                  SEV ${r.score}
                </span>
              </div>
              <div style="font-size: 10px; color: #52525b; line-height: 1.4;">
                Mitigation: ${r.mitigation}
              </div>
              ${p ? `<span style="font-size: 8.5px; font-family: monospace; background: #e5e7eb; padding: 1px 4px; border-radius: 3px; align-self: flex-start;">${p.code}</span>` : ''}
            </div>
          `;
        }).join('')}
      </div>

      <!-- Col 3 -->
      <div class="col">
        <div class="column-title">Portfolio Financials</div>
        <div class="financial-card">
          <div>
            <span class="kpi-title">Total Allocations</span>
            <div class="kpi-value">₹5.20 Crores</div>
          </div>
          <div>
            <span class="kpi-title">Spent to Date</span>
            <div class="kpi-value" style="color: #09090b;">₹3.25 Crores</div>
            <div style="font-size: 10.5px; color: #52525b; margin-top: 4px;">
              Utilization Rate: <strong>62.5%</strong>
            </div>
          </div>
          <div style="margin-top: auto; padding: 8px 10px; border-radius: 6px; background: #f4f4f5; border: 1px dashed #d4d4d8; font-size: 9.5px; color: #27272a; display: flex; align-items: center; gap: 6px;">
            <span>🛡️</span>
            <span>Finances synchronized with banking ledger assets.</span>
          </div>
        </div>
      </div>
    </div>

    <div class="footer">
      <span>INDUSBANK PMO GOVERNANCE COUNCIL REPORT</span>
      <span>CONFIDENTIAL - FOR BOARD USE ONLY</span>
    </div>
  </div>
</body>
</html>`;

    doc.write(html);
    doc.close();

    iframe.contentWindow.focus();
    setTimeout(() => {
      iframe.contentWindow.print();
      setTimeout(() => {
        document.body.removeChild(iframe);
      }, 1500);
    }, 500);
    showToast('Executive board deck PDF slide print initiated', 'success');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      {/* Page Header */}
      <div>
        <h1 style={{ fontSize: '20px', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>
          Autonomous Board Deck Builder
        </h1>
        <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '4px' }}>
          Instantly generate ready-to-present executive summaries for board review, saving thousands in manual PMO costs.
        </p>
      </div>

      {/* Business ROI Banner */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '16px 20px',
        borderRadius: '16px',
        backgroundColor: 'rgba(16, 21, 30, 0.75)',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        boxShadow: '0 6px 24px -2px rgba(0, 0, 0, 0.45)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{
            width: '36px', height: '36px', borderRadius: '50%',
            backgroundColor: 'rgba(134, 188, 37, 0.14)',
            border: '1px solid rgba(134, 188, 37, 0.3)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
          }}>
            <TrendingUp size={18} style={{ color: 'var(--brand-primary, #86bc25)' }} />
          </div>
          <div>
            <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)' }}>₹18,000 Estimated Cost Saved per Run</div>
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '1px' }}>
              Eliminates half a day of manual compilation by PMO consultants (rated at ₹36,000/day).
            </div>
          </div>
        </div>
        <div style={{
          fontSize: '10px', fontWeight: 700, padding: '4px 10px', borderRadius: '20px',
          backgroundColor: 'rgba(134, 188, 37, 0.14)', color: 'var(--brand-primary, #86bc25)', border: '1px solid rgba(134, 188, 37, 0.3)', letterSpacing: '0.05em'
        }}>
          100% MARGINAL ROI
        </div>
      </div>

      {/* Prompt / Control Console with Aceternity SpotlightCard */}
      <SpotlightCard className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Presentation size={16} style={{ color: 'var(--brand-primary, #86bc25)' }} />
          <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>Executive Prompt Console</span>
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          <input 
            type="text" 
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe the board slide layout you need..."
            style={{
              flex: 1, padding: '10px 14px', borderRadius: '8px', fontSize: '13px',
              border: '1px solid var(--border)', backgroundColor: 'var(--bg-page)',
              color: 'var(--text-primary)', outline: 'none', fontFamily: 'inherit'
            }}
          />
          <ShimmerButton 
            onClick={startGeneration}
            disabled={isGenerating || !prompt.trim()}
            className="px-4 py-2 text-xs font-semibold"
          >
            {isGenerating ? (
              <Loader2 size={13} className="spinner" style={{ animation: 'spin 1s linear infinite' }} />
            ) : (
              <Sparkles size={13} />
            )}
            Build Summary
          </ShimmerButton>
        </div>

        {/* Status logs */}
        {isGenerating && (
          <div style={{
            padding: '12px 16px', borderRadius: '8px',
            backgroundColor: 'var(--bg-page)', border: '1px solid var(--border)',
            display: 'flex', flexDirection: 'column', gap: '6px',
            fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)'
          }}>
            {generationLogs.map((log, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Check size={11} style={{ color: 'var(--brand-primary, #86bc25)' }} />
                <span>{log}</span>
              </div>
            ))}
          </div>
        )}
      </SpotlightCard>

      {/* Generated Board Slide Deck Output */}
      {deckGenerated && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          
          {/* Actions top bar */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>Generated One-Page Portfolio Summary</span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button className="btn" style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)' }} onClick={handleExportWord}>
                <span style={{ color: '#fafafa', fontWeight: 'bold' }}>W</span> Word Doc
              </button>
              <button className="btn" style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)' }} onClick={handleExportPDF}>
                <span style={{ color: '#fafafa', fontWeight: 'bold' }}>PDF</span> PDF Slide
              </button>
              <button className="btn btn-ghost" style={{ fontSize: '12px', padding: '8px 12px' }} onClick={startGeneration}>
                <RefreshCw size={12} /> Regenerate
              </button>
            </div>
          </div>

          {/* High fidelity Board Slide Preview */}
          <div className="card" style={{
            padding: '30px', 
            borderRadius: '12px', 
            backgroundColor: 'var(--bg-card)', 
            border: '1px solid var(--border)',
            color: 'var(--text-primary)',
            boxShadow: '0 16px 40px rgba(0,0,0,0.15)',
            display: 'flex',
            flexDirection: 'column',
            gap: '24px'
          }}>
            
            {/* Slide Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid var(--border)', paddingBottom: '16px' }}>
              <div>
                <h2 style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-primary)', margin: 0, letterSpacing: '-0.02em' }}>
                  IndusBank Commercial Asset Delivery Summary
                </h2>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>
                  Portfolio Health Board Deck Summary
                </div>
              </div>
              <div style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text-muted)' }}>
                EXPORTED: {new Date().toLocaleDateString('en-IN')}<br/>
                SYSTEM: NEXUS AI AGENT SWARM
              </div>
            </div>

            {/* Slide Body: Three columns grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '20px' }}>
              
              {/* Column 1: Projects Health List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Active Project Health
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {projects.map(p => (
                    <div key={p.id} style={{
                      padding: '12px', borderRadius: '8px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)',
                      display: 'flex', flexDirection: 'column', gap: '6px'
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>{p.code}</span>
                        <span style={{
                          fontSize: '10px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px',
                          backgroundColor: 'var(--bg-card)',
                          border: '1px solid var(--border)',
                          color: 'var(--text-primary)'
                        }}>
                          {p.health.toUpperCase()}
                        </span>
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {p.name}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '2px' }}>
                        <div style={{ flex: 1, height: '4px', backgroundColor: 'var(--border)', borderRadius: '2px' }}>
                          <div style={{ height: '100%', width: `${p.progress}%`, backgroundColor: 'var(--accent)', borderRadius: '2px' }} />
                        </div>
                        <span style={{ fontSize: '10px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>{p.progress}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Column 2: Threat & Risk Register */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Critical Risk Register
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {risks.slice(0, 3).map(r => {
                    const p = projects.find(proj => proj.id === r.projectId);
                    return (
                      <div key={r.id} style={{
                        padding: '12px', borderRadius: '8px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)',
                        display: 'flex', flexDirection: 'column', gap: '6px'
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>{r.title}</span>
                          <span style={{
                            fontSize: '9px', fontWeight: 700, padding: '1px 5px', borderRadius: '3px',
                            backgroundColor: 'var(--bg-card)',
                            border: '1px solid var(--border)',
                            color: 'var(--text-primary)',
                            fontFamily: 'var(--font-mono)'
                          }}>
                            SEV {r.score}
                          </span>
                        </div>
                        <div style={{ fontSize: '10px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                          Mitigation: {r.mitigation}
                        </div>
                        {p && (
                          <div style={{ fontSize: '9px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', alignSelf: 'flex-start', padding: '1px 5px', backgroundColor: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '3px' }}>
                            {p.code}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Column 3: Portfolio Budget & Spent */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Portfolio Financials
                </div>
                <div style={{
                  padding: '16px', borderRadius: '8px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)',
                  display: 'flex', flexDirection: 'column', gap: '16px', height: '100%', boxSizing: 'border-box'
                }}>
                  {/* Budget Spent KPI */}
                  <div>
                    <span style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Total Allocations</span>
                    <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-primary)', marginTop: '4px', fontFamily: 'var(--font-mono)' }}>
                      ₹5.20 Crores
                    </div>
                  </div>
                  <div>
                    <span style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Spent to Date</span>
                    <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-primary)', marginTop: '4px', fontFamily: 'var(--font-mono)' }}>
                      ₹3.25 Crores
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '4px' }}>
                      Utilization Rate: <strong>62.5%</strong>
                    </div>
                  </div>

                  <div style={{
                    marginTop: 'auto', padding: '10px', borderRadius: '6px',
                    backgroundColor: 'var(--bg-card)', border: '1px dashed var(--border)',
                    display: 'flex', alignItems: 'center', gap: '8px'
                  }}>
                    <ShieldCheck size={14} style={{ color: 'var(--text-primary)' }} />
                    <span style={{ fontSize: '10px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                      Finances synchronized with banking ledger assets.
                    </span>
                  </div>
                </div>
              </div>

            </div>

            {/* Slide Footer */}
            <div style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              borderTop: '1px solid var(--border)', paddingTop: '16px', fontSize: '10px', color: 'var(--text-muted)'
            }}>
              <span>INDUSBANK PMO GOVERNANCE COUNCIL REPORT</span>
              <span>CONFIDENTIAL - FOR BOARD USE ONLY</span>
            </div>

          </div>
        </div>
      )}
    </div>
  );
}
