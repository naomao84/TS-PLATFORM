const fs = require('fs');
let content = fs.readFileSync('src/App.tsx', 'utf-8');

const timelineReplacement = `onDashboardFilter={setDashboardFilter}
                                onImportFullData={(data) => {
                                  if (data.config) {
                                    setTabDataMap((prev) => ({
                                      ...prev,
                                      [currentTab]: {
                                        ...prev[currentTab],
                                        timelineConfig: data.config,
                                      },
                                    }));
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

content = content.replace(/onDashboardFilter=\{setDashboardFilter\}\n\s*\/>/, timelineReplacement);

const ceReplacement = `onConfigsChange={(newConfigs) => {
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

content = content.replace(/onConfigsChange=\{\(newConfigs\) => \{[\s\S]*?\}\}\n\s*\/>/, ceReplacement);

fs.writeFileSync('src/App.tsx', content, 'utf-8');
