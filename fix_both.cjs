const fs = require('fs');

function processFile(filePath, isCe) {
  let content = fs.readFileSync(filePath, 'utf-8');

  // Replace Export
  const exportRegex = isCe 
    ? /const handleExportConfigs = async \(\) => \{[\s\S]*?alert\("저장 중 오류가 발생했습니다\."\);\n\s*\}\n\s*\};\n/
    : /const handleExportConfig = async \(\) => \{[\s\S]*?alert\("저장 중 오류가 발생했습니다\."\);\n\s*\}\n\s*\};\n/;
    
  const newExport = isCe 
    ? `const handleExportConfigs = async () => {
    const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
    if (isTauri) {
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
    } else {
      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(configs, null, 2));
      const downloadAnchorNode = document.createElement("a");
      downloadAnchorNode.setAttribute("href", dataStr);
      downloadAnchorNode.setAttribute("download", "ce_dashboard_configs.json");
      document.body.appendChild(downloadAnchorNode);
      downloadAnchorNode.click();
      downloadAnchorNode.remove();
    }
  };`
    : `const handleExportConfig = async () => {
    const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
    if (isTauri) {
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
    } else {
      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(config || {}, null, 2));
      const downloadAnchorNode = document.createElement("a");
      downloadAnchorNode.setAttribute("href", dataStr);
      downloadAnchorNode.setAttribute("download", "timeline_dashboard_config.json");
      document.body.appendChild(downloadAnchorNode);
      downloadAnchorNode.click();
      downloadAnchorNode.remove();
    }
  };`;

  content = content.replace(exportRegex, newExport + "\n");

  // Replace Import
  const importRegex = isCe
    ? /const handleImportConfigs = async \(\) => \{[\s\S]*?alert\("유효하지 않은 JSON 파일입니다\."\);\n\s*\}\n\s*\};\n/
    : /const handleImportConfig = async \(\) => \{[\s\S]*?alert\("유효하지 않은 JSON 파일입니다\."\);\n\s*\}\n\s*\};\n/;

  const newImportBodyWeb = isCe
    ? `const handleImportConfigsWeb = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target?.result as string);
        if (Array.isArray(json) && typeof onConfigsChange === "function") {
          onConfigsChange(json);
        } else {
           alert("유효하지 않은 CE Config 배열 포맷입니다.");
        }
      } catch (err) {
        alert("유효하지 않은 JSON 파일입니다.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };`
    : `const handleImportConfigWeb = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target?.result as string);
        if (json && typeof onConfigChange === "function") {
          onConfigChange(json);
        }
      } catch (err) {
        alert("유효하지 않은 JSON 파일입니다.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };`;

  const newImport = isCe
    ? `const handleImportConfigs = async () => {
    const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
    if (isTauri) {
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
    } else {
      document.getElementById("web-import-ce")?.click();
    }
  };

  ${newImportBodyWeb}`
    : `const handleImportConfig = async () => {
    const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
    if (isTauri) {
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
    } else {
      document.getElementById("web-import-timeline")?.click();
    }
  };

  ${newImportBodyWeb}`;

  content = content.replace(importRegex, newImport + "\n");

  // Add the hidden input
  if (isCe) {
    if (!content.includes('id="web-import-ce"')) {
       content = content.replace(/(<button onClick=\{handleImportConfigs\}[\s\S]*?<\/button>)/, `$1\n          <input id="web-import-ce" type="file" accept=".json" className="hidden" onChange={handleImportConfigsWeb} />`);
    }
  } else {
    if (!content.includes('id="web-import-timeline"')) {
       content = content.replace(/(<button onClick=\{handleImportConfig\}[\s\S]*?<\/button>)/, `$1\n          <input id="web-import-timeline" type="file" accept=".json" className="hidden" onChange={handleImportConfigWeb} />`);
    }
  }

  fs.writeFileSync(filePath, content, 'utf-8');
}

processFile('src/components/CEDashboard.tsx', true);
processFile('src/components/TimelineDashboard.tsx', false);

