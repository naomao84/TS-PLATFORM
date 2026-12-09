const fs = require('fs');
let lines = fs.readFileSync('src/App.tsx', 'utf-8').split('\n');

let inStats = false;
let inTimeline = false;
let newLines = [];

for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('<StatsDashboard')) {
    inStats = true;
  }
  if (lines[i].includes('<TimelineDashboard')) {
    inTimeline = true;
  }
  
  if (inStats && lines[i].includes('onImportFullData={')) {
    // Skip this block in StatsDashboard
    let brackets = 0;
    while (i < lines.length) {
      brackets += (lines[i].match(/\{/g) || []).length;
      brackets -= (lines[i].match(/\}/g) || []).length;
      if (brackets === 0) {
        break;
      }
      i++;
    }
    continue; // Skip the closing line too
  }
  
  newLines.push(lines[i]);
  
  if (inStats && lines[i].includes('/>')) {
    inStats = false;
  }
  if (inTimeline && lines[i].includes('/>')) {
    inTimeline = false;
  }
}

fs.writeFileSync('src/App.tsx', newLines.join('\n'), 'utf-8');
