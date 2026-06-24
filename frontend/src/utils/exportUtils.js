// Utility to export tabular state data to CSV format

export function downloadCSV(filename, headers, rows) {
  if (!rows || !rows.length) {
    console.warn('No data available to export');
    return;
  }

  // Combine headers and rows
  const csvContent = [];
  csvContent.push(headers.join(','));

  rows.forEach(row => {
    const values = headers.map(header => {
      let value = row[header];
      
      // Handle null/undefined
      if (value === null || value === undefined) {
        value = '';
      }
      
      // Escape commas, quotes, and newlines
      let stringVal = String(value);
      if (stringVal.includes(',') || stringVal.includes('"') || stringVal.includes('\n')) {
        stringVal = `"${stringVal.replace(/"/g, '""')}"`;
      }
      
      return stringVal;
    });
    csvContent.push(values.join(','));
  });

  // Create downloadable blob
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
