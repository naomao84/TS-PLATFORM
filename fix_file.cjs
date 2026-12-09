const fs = require('fs');

function fixFile(filePath, isCe) {
  let content = fs.readFileSync(filePath, 'utf-8');

  // Regex for handleExportConfig(s)
  const exportRegex = isCe 
    ? /const handleExportConfigs = \(\) => {[\s\S]*?downloadAnchorNode\.remove\(\);\n  };/
    : /const handleExportConfig = \(\) => {[\s\S]*?downloadAnchorNode\.remove\(\);\n  };/;

  const importRegex = isCe
    ? /const handleImportConfigs = \(e: React\.ChangeEvent<HTMLInputElement>\) => {[\s\S]*?e\.target\.value = "";\n  };/
    : /const handleImportConfig = \(e: React\.ChangeEvent<HTMLInputElement>\) => {[\s\S]*?e\.target\.value = "";\n  };/;
    
  const newExport = isCe 
    ? `const handleExportConfigs = async () => {
    try {
      const { save } = await import("@tauri-apps/plugin-dialog");
      const { writeTextFile } = await import("@tauri-apps/plugin-fs");
      const filePath = await save({
        filters: [{ name: 'JSON', extensions: ['json'] }],
        defaultPath: 'ce_dashboard_configs.json',
      });
      if (filePath) {
        await writeTextFile(filePath, JSON.stringify(configs, null, 2));
      }
    } catch (e) {
      console.error(e);
      alert("저장 중 오류가 발생했습니다.");
    }
  };`
    : `const handleExportConfig = async () => {
    try {
      const { save } = await import("@tauri-apps/plugin-dialog");
      const { writeTextFile } = await import("@tauri-apps/plugin-fs");
      const filePath = await save({
        filters: [{ name: 'JSON', extensions: ['json'] }],
        defaultPath: 'timeline_dashboard_config.json',
      });
      if (filePath) {
        await writeTextFile(filePath, JSON.stringify(config || {}, null, 2));
      }
    } catch (e) {
      console.error(e);
      alert("저장 중 오류가 발생했습니다.");
    }
  };`;

  const newImport = isCe
    ? `const handleImportConfigs = async () => {
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const { readTextFile } = await import("@tauri-apps/plugin-fs");
      const filePath = await open({
        multiple: false,
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (filePath && typeof filePath === 'string') {
        const content = await readTextFile(filePath);
        const json = JSON.parse(content);
        if (Array.isArray(json) && typeof onConfigsChange === "function") {
          onConfigsChange(json);
        } else {
           alert("유효하지 않은 CE Config 배열 포맷입니다.");
        }
      }
    } catch (err) {
      console.error(err);
      alert("유효하지 않은 JSON 파일입니다.");
    }
  };`
    : `const handleImportConfig = async () => {
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const { readTextFile } = await import("@tauri-apps/plugin-fs");
      const filePath = await open({
        multiple: false,
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (filePath && typeof filePath === 'string') {
        const content = await readTextFile(filePath);
        const json = JSON.parse(content);
        if (json && typeof onConfigChange === "function") {
          onConfigChange(json);
        }
      }
    } catch (err) {
      console.error(err);
      alert("유효하지 않은 JSON 파일입니다.");
    }
  };`;

  content = content.replace(exportRegex, newExport);
  content = content.replace(importRegex, newImport);

  // For the button, we need to change it from an <label> with <input type="file"> to just a button.
  if (isCe) {
    const btnRegex = /<label className="flex items-center gap-1 px-3 py-1\.5 text-xs font-semibold text-brand-on-surface-variant bg-brand-surface-high hover:bg-brand-surface-highest hover:text-brand-on-surface border border-brand-outline-variant rounded-md cursor-pointer transition-colors shadow-sm">[\s\S]*?<input type="file" accept="\.json" className="hidden" onChange={handleImportConfigs} \/>\n\s*<\/label>/;
    const newBtn = `<button onClick={handleImportConfigs} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-brand-on-surface-variant bg-brand-surface-high hover:bg-brand-surface-highest hover:text-brand-on-surface border border-brand-outline-variant rounded-md transition-colors shadow-sm">
            <Upload className="w-3.5 h-3.5" />
            불러오기(JSON)
          </button>`;
    content = content.replace(btnRegex, newBtn);
  } else {
    const btnRegex = /<label className="flex items-center gap-1 px-3 py-1\.5 text-xs font-semibold text-slate-400 hover:text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md cursor-pointer transition-colors">[\s\S]*?<input type="file" accept="\.json" className="hidden" onChange={handleImportConfig} \/>\n\s*<\/label>/;
    const newBtn = `<button onClick={handleImportConfig} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-400 hover:text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md transition-colors">
            <Upload className="w-3.5 h-3.5" />
            불러오기
          </button>`;
    content = content.replace(btnRegex, newBtn);
  }

  fs.writeFileSync(filePath, content, 'utf-8');
}

fixFile('src/components/CEDashboard.tsx', true);
fixFile('src/components/TimelineDashboard.tsx', false);
