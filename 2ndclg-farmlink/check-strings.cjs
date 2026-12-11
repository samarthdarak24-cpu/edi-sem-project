const fs = require('fs');
const text = fs.readFileSync('src/components/dashboard/PaymentsPage.tsx', 'utf8');
const lines = text.split('\n');
let inString = false;
let stringChar = '';
let startLine = 0;
let startCol = 0;

for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  for (let j = 0; j < line.length; j++) {
    const c = line.charAt(j);
    const prev = j > 0 ? line.charAt(j-1) : '';
    if (!inString && (c === '"' || c === "'" || c === '`')) {
      inString = true;
      stringChar = c;
      startLine = i + 1;
      startCol = j + 1;
    } else if (inString && c === stringChar && prev !== '\\') {
      inString = false;
    }
  }
}

console.log('Unterminated string started at line', startLine, 'col', startCol, 'char:', stringChar);
if (startLine > 0) {
  const line = lines[startLine - 1];
  console.log('Line content:', line.substring(Math.max(0, startCol - 20), startCol + 20));
}
