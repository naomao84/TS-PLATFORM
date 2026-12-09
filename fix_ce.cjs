const fs = require('fs');
let content = fs.readFileSync('src/components/CEDashboard.tsx', 'utf-8');

// Update Props
content = content.replace(
  /onConfigsChange\?: \(newConfigs: any\[\]\) => void;\n}/,
  `onConfigsChange?: (newConfigs: any[]) => void;
  onImportFullData?: (data: { configs?: any[], requirements?: any[], columns?: any[] }) => void;
}`
);

// Destructure new prop
content = content.replace(
  /onConfigsChange,\n\}: CEDashboardProps\)/,
  `onConfigsChange,
  onImportFullData,
}: CEDashboardProps)`
);

// Change Export payload
const oldExportDataStr = `JSON.stringify(configs, null, 2)`;
const newExportDataStr = `JSON.stringify({ type: "CE_Dashboard_Export", configs, requirements, columns }, null, 2)`;

content = content.replace(/JSON\.stringify\(configs, null, 2\)/g, newExportDataStr);

// Change Import logic Tauri
const oldTauriImportLogic = `if (Array.isArray(json) && typeof onConfigsChange === "function") {
            onConfigsChange(json);
          } else {
             alert("유효하지 않은 CE Config 배열 포맷입니다.");
          }`;

const newImportLogic = `if (json && typeof json === 'object' && json.type === "CE_Dashboard_Export") {
            if (onImportFullData) {
              onImportFullData({
                configs: json.configs,
                requirements: json.requirements,
                columns: json.columns
              });
            } else if (onConfigsChange && json.configs) {
              onConfigsChange(json.configs);
            }
          } else if (Array.isArray(json) && typeof onConfigsChange === "function") {
            onConfigsChange(json);
          } else {
             alert("유효하지 않은 CE Config 포맷입니다.");
          }`;

content = content.replace(oldTauriImportLogic, newImportLogic);

// Change Import logic Web
const oldWebImportLogic = `if (Array.isArray(json) && typeof onConfigsChange === "function") {
          onConfigsChange(json);
        } else {
           alert("유효하지 않은 CE Config 배열 포맷입니다.");
        }`;
content = content.replace(oldWebImportLogic, newImportLogic);

fs.writeFileSync('src/components/CEDashboard.tsx', content, 'utf-8');
