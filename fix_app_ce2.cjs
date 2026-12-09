const fs = require('fs');
let lines = fs.readFileSync('src/App.tsx', 'utf-8').split('\n');

let start = -1;
let end = -1;
let count = 0;

for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('<CEDashboard')) {
    start = i;
  }
  if (start !== -1 && lines[i].includes('/>')) {
    end = i;
    // break out unless we found the closing tag for CEDashboard
    // The previous tags inside are not self closing, so the first /> after <CEDashboard is it.
    break;
  }
}

let newLines = lines.slice(0, start + 1);
newLines.push(`                                key={currentTab}`);
newLines.push(`                                requirements={tData.requirements}`);
newLines.push(`                                columns={tData.columns}`);
newLines.push(`                                tabDataMap={tabDataMap}`);
newLines.push(`                                tabs={tabs}`);
newLines.push(`                                configs={activeTabInfo.ceDashboardConfigs || []}`);
newLines.push(`                                onConfigChange={(index, newConfig) => {
                                  const newConfigs = [
                                    ...(activeTabInfo.ceDashboardConfigs || []),
                                  ];
                                  newConfigs[index] = newConfig;
                                  setTabs((prev) =>
                                    prev.map((t) =>
                                      t.id === currentTab
                                        ? {
                                            ...t,
                                            ceDashboardConfigs: newConfigs,
                                          }
                                        : t,
                                    ),
                                  );
                                }}`);
newLines.push(`                                onConfigsChange={(newConfigs) => {
                                  setTabs((prev) =>
                                    prev.map((t) =>
                                      t.id === currentTab
                                        ? {
                                            ...t,
                                            ceDashboardConfigs: newConfigs,
                                          }
                                        : t,
                                    ),
                                  );
                                }}`);
newLines.push(`                                onImportFullData={(data) => {
                                  if (data.configs) {
                                    setTabs((prev) =>
                                      prev.map((t) =>
                                        t.id === currentTab
                                          ? { ...t, ceDashboardConfigs: data.configs }
                                          : t
                                      )
                                    );
                                  }
                                  if (data.requirements || data.columns) {
                                    setTabDataMap((prev) => ({
                                      ...prev,
                                      [currentTab]: {
                                        ...prev[currentTab],
                                        ...(data.requirements ? { requirements: data.requirements } : {}),
                                        ...(data.columns ? { columns: data.columns } : {})
                                      }
                                    }));
                                  }
                                }}`);
newLines.push(`                              />`);

newLines = newLines.concat(lines.slice(end + 1));

fs.writeFileSync('src/App.tsx', newLines.join('\n'), 'utf-8');
