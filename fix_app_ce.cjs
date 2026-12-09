const fs = require('fs');
let lines = fs.readFileSync('src/App.tsx', 'utf-8').split('\n');

const ceReplacement = `                                onConfigsChange={(newConfigs) => {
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
                                }}
                                onImportFullData={(data) => {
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
                                }}
                              />`;

// Replace lines 2414 to 2427 (0-indexed 2413 to 2426) roughly, we will just find it programmatically
const content = fs.readFileSync('src/App.tsx', 'utf-8');

const regex = /onConfigsChange=\{\(newConfigs\) => \{\s*setTabs\(\(prev\) =>\s*prev\.map\(\(t\) =>\s*t\.id === currentTab\s*\?\ \{\s*\.\.\.t,\s*ceDashboardConfigs: newConfigs,\s*\}\s*:\ t,\s*\),\s*\);\s*\}\}\s*\/>/;

fs.writeFileSync('src/App.tsx', content.replace(regex, ceReplacement), 'utf-8');
