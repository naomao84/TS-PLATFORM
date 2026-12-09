const fs = require('fs');

function cleanFile(filePath) {
  let content = fs.readFileSync(filePath, 'utf-8');
  
  // Clean up the malformed block:
  // "        reader.readAsText(file);\n    e.target.value = "";\n  };\n"
  content = content.replace(/        reader\.readAsText\(file\);\n    e\.target\.value = "";\n  };\n/g, "");

  fs.writeFileSync(filePath, content, 'utf-8');
}

cleanFile('src/components/CEDashboard.tsx');
