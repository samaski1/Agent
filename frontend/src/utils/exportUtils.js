// Utility to export tabular state data to CSV, PDF, and Word formats

export function escapeExportHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

export function safeCsvCell(value) {
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  let text = String(value ?? '');
  // Spreadsheet applications can execute formulas in cells opened from CSV.
  let index = 0;
  while (index < text.length && (text.charCodeAt(index) <= 32 || text.charCodeAt(index) === 127)) index++;
  if ((text[index] && '=+-@'.includes(text[index])) || text.charCodeAt(0) === 9 || text.charCodeAt(0) === 13) text = "'" + text;
  return /[,"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function downloadCSV(filename, headers, rows) {
  if (!rows || !rows.length) {
    console.warn('No data available to export');
    return;
  }

  // Combine headers and rows
  const csvContent = [];
  csvContent.push(headers.map(h => safeCsvCell(String(h).toUpperCase())).join(','));

  rows.forEach(row => {
    const values = headers.map(header => {
      return safeCsvCell(row[header]);
    });
    csvContent.push(values.join(','));
  });

  const blob = new Blob([csvContent.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${filename}.csv`);
  link.style.visibility = 'hidden';
  
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function downloadWord(filename, title, headers, rows, subtitle = '') {
  if (!rows || !rows.length) {
    console.warn('No data available to export');
    return;
  }

  // Choose best orientation based on column count (Landscape for wide reports)
  const orientation = headers.length > 5 ? 'landscape' : 'portrait';
  const margin = orientation === 'landscape' ? '0.5in' : '1in';

  // Generate word-friendly HTML structure with standard page borders and responsive table rules
  let html = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
<head>
<meta charset="utf-8">
<title>${escapeExportHtml(title)}</title>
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
    size: A4 ${orientation};
    margin: ${margin};
  }
  body { 
    font-family: 'Segoe UI', Arial, sans-serif; 
    color: #18181b; 
    line-height: 1.4; 
    padding: 0;
    margin: 0;
    width: 100%;
  }
  h1 { 
    color: #000000; 
    font-size: 22pt; 
    font-weight: bold; 
    border-bottom: 2px solid #e4e4e7; 
    padding-bottom: 6px; 
    margin-bottom: 4px; 
    margin-top: 0;
  }
  .subtitle { 
    color: #52525b; 
    font-size: 11pt; 
    margin-bottom: 12px; 
    font-style: italic; 
  }
  .date { 
    color: #71717a; 
    font-size: 9pt; 
    margin-bottom: 20px; 
    font-family: Consolas, monospace; 
  }
  table { 
    border-collapse: collapse; 
    width: 100%; 
    margin-top: 10px; 
    margin-bottom: 15px; 
  }
  th { 
    background-color: #f4f4f5; 
    color: #18181b; 
    padding: 6px 8px; 
    border: 1px solid #e4e4e7; 
    text-align: left; 
    font-weight: bold; 
    font-size: 9.5pt; 
    word-wrap: break-word;
  }
  td { 
    padding: 6px 8px; 
    border: 1px solid #e4e4e7; 
    font-size: 9pt; 
    color: #27272a; 
    word-wrap: break-word;
  }
  tr:nth-child(even) { 
    background-color: #fafafa; 
  }
</style>
</head>
<body>
  <h1>${escapeExportHtml(title)}</h1>
  ${subtitle ? `<div class="subtitle">${escapeExportHtml(subtitle)}</div>` : ''}
  <div class="date">Export Date: ${new Date().toLocaleString('en-IN')}</div>
  
  <table>
    <thead>
      <tr>
        ${headers.map(h => `<th>${escapeExportHtml(String(h).toUpperCase())}</th>`).join('')}
      </tr>
    </thead>
    <tbody>
      ${rows.map(row => `
        <tr>
          ${headers.map(header => {
            let val = row[header];
            if (val === null || val === undefined) val = '';
            if (typeof val === 'boolean') val = val ? 'Yes' : 'No';
            return `<td>${escapeExportHtml(val)}</td>`;
          }).join('')}
        </tr>
      `).join('')}
    </tbody>
  </table>
</body>
</html>`;

  const blob = new Blob([html], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${filename}.doc`);
  link.style.visibility = 'hidden';
  
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function downloadPDF(title, headers, rows, subtitle = '') {
  if (!rows || !rows.length) {
    console.warn('No data available to export');
    return;
  }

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
  const orientation = headers.length > 5 ? 'landscape' : 'portrait';
  const padding = orientation === 'landscape' ? '15px' : '25px';

  // Render printable markup with landscape support
  let html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>${escapeExportHtml(title)}</title>
<style>
  @page {
    size: A4 ${orientation};
    margin: 0.4in;
  }
  @media print {
    body { background: white; color: #000000; margin: 0; padding: 0; }
  }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: #18181b;
    line-height: 1.4;
    padding: ${padding};
  }
  .header {
    border-bottom: 2px solid #e4e4e7;
    padding-bottom: 12px;
    margin-bottom: 18px;
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
  }
  h1 {
    color: #000000;
    font-size: 22px;
    font-weight: 800;
    margin: 0;
    letter-spacing: -0.02em;
  }
  .subtitle {
    color: #52525b;
    font-size: 12px;
    margin-top: 3px;
  }
  .meta {
    font-size: 9px;
    color: #71717a;
    font-family: monospace;
    text-align: right;
  }
  table {
    border-collapse: collapse;
    width: 100%;
    margin-top: 12px;
    margin-bottom: 18px;
  }
  th {
    background-color: #f4f4f5;
    color: #18181b;
    padding: 8px 10px;
    border: 1px solid #e4e4e7;
    text-align: left;
    font-weight: 700;
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    word-wrap: break-word;
  }
  td {
    padding: 8px 10px;
    border: 1px solid #e4e4e7;
    font-size: 11px;
    color: #27272a;
    word-wrap: break-word;
  }
  tr:nth-child(even) {
    background-color: #fafafa;
  }
  .footer {
    border-top: 1px solid #e4e4e7;
    padding-top: 12px;
    margin-top: 25px;
    text-align: center;
    font-size: 9px;
    color: #71717a;
  }
</style>
</head>
<body>
  <div class="header">
    <div>
      <h1>${escapeExportHtml(title)}</h1>
      ${subtitle ? `<div class="subtitle">${escapeExportHtml(subtitle)}</div>` : ''}
    </div>
    <div class="meta">
      DATE: ${new Date().toLocaleDateString('en-IN')}<br>
      TIME: ${new Date().toLocaleTimeString('en-IN')}
    </div>
  </div>
  
  <table>
    <thead>
      <tr>
        ${headers.map(h => `<th>${escapeExportHtml(String(h).toUpperCase())}</th>`).join('')}
      </tr>
    </thead>
    <tbody>
      ${rows.map(row => `
        <tr>
          ${headers.map(header => {
            let val = row[header];
            if (val === null || val === undefined) val = '';
            if (typeof val === 'boolean') val = val ? 'Yes' : 'No';
            return `<td>${escapeExportHtml(val)}</td>`;
          }).join('')}
        </tr>
      `).join('')}
    </tbody>
  </table>

  <div class="footer">
    Nexus PMO Agent Platform - System Generated Health Report
  </div>
</body>
</html>`;

  doc.write(html);
  doc.close();

  // Print automatically
  iframe.contentWindow.focus();
  setTimeout(() => {
    iframe.contentWindow.print();
    // Clean up iframe after printing
    setTimeout(() => {
      document.body.removeChild(iframe);
    }, 1500);
  }, 500);
}
