const fs = require('fs');
const content = fs.readFileSync('src/components/dashboard/PaymentsPage.tsx', 'utf8');
const lines = content.split('\n');

let braces = 0;
let parens = 0;
let brackets = 0;

for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  for (const ch of line) {
    if (ch === '{') braces++;
    else if (ch === '}') braces--;
    else if (ch === '(') parens++;
    else if (ch === ')') parens--;
    else if (ch === '[') brackets++;
    else if (ch === ']') brackets--;
  }
}

console.log('Braces balance:', braces);
console.log('Parens balance:', parens);
console.log('Brackets balance:', brackets);
