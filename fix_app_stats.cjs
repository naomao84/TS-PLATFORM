const fs = require('fs');
let lines = fs.readFileSync('src/App.tsx', 'utf-8').split('\n');

for (let i = 2300; i < 2350; i++) {
  if (lines[i] && lines[i].includes('ceDashboardConfigs: newConfigs,')) {
    // If it's inside StatsDashboard, change it back to statsCardConfigs
    // Look up a few lines to confirm
    let isStats = false;
    for(let j = i; j > i - 20; j--) {
      if(lines[j].includes('<StatsDashboard')) {
        isStats = true;
        break;
      }
    }
    if (isStats) {
      lines[i] = lines[i].replace('ceDashboardConfigs', 'statsCardConfigs');
      // Also remove onImportFullData from StatsDashboard
      let removeStart = -1;
      let removeEnd = -1;
      for(let j = i; j < i + 30; j++) {
        if(lines[j].includes('onImportFullData={(data) => {')) {
          removeStart = j;
          for(let k = j; k < j + 30; k++) {
            if(lines[k].includes('}}')) {
              removeEnd = k;
              break;
            }
          }
          break;
        }
      }
      if(removeStart !== -1 && removeEnd !== -1) {
        lines.splice(removeStart, removeEnd - removeStart + 1);
      }
    }
  }
}

fs.writeFileSync('src/App.tsx', lines.join('\n'), 'utf-8');
