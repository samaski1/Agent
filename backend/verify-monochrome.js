const fs = require('fs');
const path = require('path');

function getFiles(dir) {
  let results = [];
  const list = fs.readdirSync(dir);
  list.forEach(file => {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat && stat.isDirectory()) {
      results = results.concat(getFiles(fullPath));
    } else if (file.endsWith('.jsx') || file.endsWith('.css') || file.endsWith('.js')) {
      results.push(fullPath);
    }
  });
  return results;
}

const hexRegex = /#[0-9a-fA-F]{3,6}\b/g;
const rgbRegex = /rgba?\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g;
const colorLiteralRegex = /(?:color|background|backgroundColor|borderColor|borderLeftColor|fill|stroke)\s*:\s*['"]([a-zA-Z]+)['"]/g;
const forbiddenColors = new Set(['red','green','blue','orange','yellow','purple','cyan','emerald','amber','indigo','violet','magenta','lime']);

const files = getFiles(path.join(__dirname, '../frontend/src'));
const findings = [];

files.forEach(file => {
  const content = fs.readFileSync(file, 'utf8');
  let hexCount = 0;
  let rgbCount = 0;
  let literalCount = 0;

  let m;
  while ((m = hexRegex.exec(content)) !== null) {
    let h = m[0].replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length === 6) {
      const r = parseInt(h.substr(0, 2), 16);
      const g = parseInt(h.substr(2, 2), 16);
      const b = parseInt(h.substr(4, 2), 16);
      if (Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b)) > 18) {
        hexCount++;
      }
    }
  }

  while ((m = rgbRegex.exec(content)) !== null) {
    const r = parseInt(m[1], 10);
    const g = parseInt(m[2], 10);
    const b = parseInt(m[3], 10);
    if (Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b)) > 18) {
      rgbCount++;
    }
  }

  while ((m = colorLiteralRegex.exec(content)) !== null) {
    const color = m[1].toLowerCase();
    if (forbiddenColors.has(color)) {
      literalCount++;
    }
  }

  if (hexCount > 0 || rgbCount > 0 || literalCount > 0) {
    findings.push({
      file: path.relative(path.join(__dirname, '..'), file),
      hex: hexCount,
      rgb: rgbCount,
      literals: literalCount
    });
  }
});

console.log('--- MONOCHROME AUDIT REPORT ---');
console.log('Total files scanned in frontend/src:', files.length);
console.log('Files with violations:', findings.length);
if (findings.length > 0) {
  console.log(JSON.stringify(findings, null, 2));
  process.exit(1);
} else {
  console.log('PASSED: 100% Monochrome verified across all frontend source files!');
  process.exit(0);
}
