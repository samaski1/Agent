// Utility to export tabular state data to CSV, PDF, and Word formats

export function downloadCSV(filename, headers, rows) {
  if (!rows || !rows.length) {
    console.warn('No data available to export');
    return;
  }

  // Combine headers and rows
  const csvContent = [];
  csvContent.push(headers.map(h => h.toUpperCase()).join(','));

  rows.forEach(row => {
    const values = headers.map(header => {
      let value = row[header];
      if (value === null || value === undefined) {
        value = '';
      }
      let stringVal = String(value);
      if (stringVal.includes(',') || stringVal.includes('"') || stringVal.includes('\n')) {
        stringVal = `"${stringVal.replace(/"/g, '""')}"`;
      }
      return stringVal;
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
<title>${title}</title>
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
    color: #1a202c; 
    line-height: 1.4; 
    padding: 0;
    margin: 0;
    width: 100%;
  }
  h1 { 
    color: #4f46e5; 
    font-size: 22pt; 
    font-weight: bold; 
    border-bottom: 2px solid #e2e8f0; 
    padding-bottom: 6px; 
    margin-bottom: 4px; 
    margin-top: 0;
  }
  .subtitle { 
    color: #4a5568; 
    font-size: 11pt; 
    margin-bottom: 12px; 
    font-style: italic; 
  }
  .date { 
    color: #718096; 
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
    background-color: #f7fafc; 
    color: #4a5568; 
    padding: 6px 8px; 
    border: 1px solid #cbd5e0; 
    text-align: left; 
    font-weight: bold; 
    font-size: 9.5pt; 
    word-wrap: break-word;
  }
  td { 
    padding: 6px 8px; 
    border: 1px solid #cbd5e0; 
    font-size: 9pt; 
    color: #2d3748; 
    word-wrap: break-word;
  }
  tr:nth-child(even) { 
    background-color: #f8fafc; 
  }
</style>
</head>
<body>
  <h1>${title}</h1>
  ${subtitle ? `<div class="subtitle">${subtitle}</div>` : ''}
  <div class="date">Export Date: ${new Date().toLocaleString('en-IN')}</div>
  
  <table>
    <thead>
      <tr>
        ${headers.map(h => `<th>${h.toUpperCase()}</th>`).join('')}
      </tr>
    </thead>
    <tbody>
      ${rows.map(row => `
        <tr>
          ${headers.map(header => {
            let val = row[header];
            if (val === null || val === undefined) val = '';
            if (typeof val === 'boolean') val = val ? 'Yes' : 'No';
            return `<td>${String(val)}</td>`;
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
<title>${title}</title>
<style>
  @page {
    size: A4 ${orientation};
    margin: 0.4in;
  }
  @media print {
    body { background: white; color: #111827; margin: 0; padding: 0; }
  }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: #1f2937;
    line-height: 1.4;
    padding: ${padding};
  }
  .header {
    border-bottom: 2px solid #e5e7eb;
    padding-bottom: 12px;
    margin-bottom: 18px;
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
  }
  h1 {
    color: #4f46e5;
    font-size: 22px;
    font-weight: 800;
    margin: 0;
    letter-spacing: -0.02em;
  }
  .subtitle {
    color: #4b5563;
    font-size: 12px;
    margin-top: 3px;
  }
  .meta {
    font-size: 9px;
    color: #9ca3af;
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
    background-color: #f3f4f6;
    color: #374151;
    padding: 8px 10px;
    border: 1px solid #e5e7eb;
    text-align: left;
    font-weight: 700;
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    word-wrap: break-word;
  }
  td {
    padding: 8px 10px;
    border: 1px solid #e5e7eb;
    font-size: 11px;
    color: #4b5563;
    word-wrap: break-word;
  }
  tr:nth-child(even) {
    background-color: #f9fafb;
  }
  .footer {
    border-top: 1px solid #e5e7eb;
    padding-top: 12px;
    margin-top: 25px;
    text-align: center;
    font-size: 9px;
    color: #9ca3af;
  }
</style>
</head>
<body>
  <div class="header">
    <div>
      <h1>${title}</h1>
      ${subtitle ? `<div class="subtitle">${subtitle}</div>` : ''}
    </div>
    <div class="meta">
      DATE: ${new Date().toLocaleDateString('en-IN')}<br>
      TIME: ${new Date().toLocaleTimeString('en-IN')}
    </div>
  </div>
  
  <table>
    <thead>
      <tr>
        ${headers.map(h => `<th>${h.toUpperCase()}</th>`).join('')}
      </tr>
    </thead>
    <tbody>
      ${rows.map(row => `
        <tr>
          ${headers.map(header => {
            let val = row[header];
            if (val === null || val === undefined) val = '';
            if (typeof val === 'boolean') val = val ? 'Yes' : 'No';
            return `<td>${String(val)}</td>`;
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
