const fs = require('fs');

function cleanFile(filePath) {
  let content = fs.readFileSync(filePath, 'utf-8');
  
  // Remove all handleExportConfigs and handleImportConfigs blocks entirely
  content = content.replace(/const handleExportConfigs = [^{]*\{[\s\S]*?alert\("저장 중 오류가 발생했습니다."\);\n\s*\}\n\s*\};\n/g, "");
  content = content.replace(/const handleImportConfigs = [^{]*\{[\s\S]*?alert\("유효하지 않은 JSON 파일입니다."\);\n\s*\}\n\s*\};\n/g, "");
  
  content = content.replace(/const handleExportConfigs = \(\) => \{[\s\S]*?downloadAnchorNode\.remove\(\);\n\s*\};\n/g, "");
  content = content.replace(/const handleImportConfigs = \(e: React\.ChangeEvent<HTMLInputElement>\) => \{[\s\S]*?e\.target\.value = "";\n\s*\};\n/g, "");

  fs.writeFileSync(filePath, content, 'utf-8');
}

cleanFile('src/components/CEDashboard.tsx');
