const fs = require('fs');
let content = fs.readFileSync('src/components/TimelineDashboard.tsx', 'utf-8');

// Update Props
content = content.replace(
  /onConfigChange: \(newConfig: any\) => void;\n}/,
  `onConfigChange: (newConfig: any) => void;
  onImportFullData?: (data: { config?: any, requirements?: any[], columns?: any[] }) => void;
}`
);

// Destructure new prop
content = content.replace(
  /onConfigChange,\n\}: TimelineDashboardProps\)/,
  `onConfigChange,
  onImportFullData,
}: TimelineDashboardProps)`
);

// Change Export payload
const newExportDataStr = `JSON.stringify({ type: "Timeline_Dashboard_Export", config: config || {}, requirements, columns }, null, 2)`;

content = content.replace(/JSON\.stringify\(config \|\| \{\}, null, 2\)/g, newExportDataStr);

// Change Import logic
const oldImportLogic = `if (json && typeof onConfigChange === "function") {
            onConfigChange(json);
          }`;

const newImportLogic = `if (json && typeof json === 'object' && json.type === "Timeline_Dashboard_Export") {
            if (onImportFullData) {
              onImportFullData({
                config: json.config,
                requirements: json.requirements,
                columns: json.columns
              });
            } else if (onConfigChange && json.config) {
              onConfigChange(json.config);
            }
          } else if (json && typeof onConfigChange === "function") {
            onConfigChange(json);
          }`;

content = content.replace(oldImportLogic, newImportLogic); // For Tauri
content = content.replace(`if (json && typeof onConfigChange === "function") {
          onConfigChange(json);
        }`, newImportLogic); // For Web

fs.writeFileSync('src/components/TimelineDashboard.tsx', content, 'utf-8');
