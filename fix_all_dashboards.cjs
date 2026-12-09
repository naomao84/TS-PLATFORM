const fs = require('fs');
let lines = fs.readFileSync('src/App.tsx', 'utf-8').split('\n');

let start = -1;
let end = -1;

for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('{hasStats && (')) {
    start = i;
  }
  if (start !== -1 && lines[i].includes('</div>')) {
    if (lines[i+1].includes('{hasSpreadsheet && (')) {
      end = i;
      break;
    }
  }
}

let newBlock = `                            {hasStats && (
                              <StatsDashboard
                                key={currentTab}
                                requirements={tData.requirements}
                                columns={tData.columns}
                                openComingSoonModal={handleOpenComingSoon}
                                onDashboardFilter={setDashboardFilter}
                                configs={tData.statsCardConfigs}
                                onConfigsChange={(newConfigs) => {
                                  setTabDataMap((prev) => ({
                                    ...prev,
                                    [currentTab]: {
                                      ...prev[currentTab],
                                      statsCardConfigs: newConfigs,
                                    },
                                  }));
                                }}
                              />
                            )}

                            {hasTimeline && (
                              <TimelineDashboard
                                key={currentTab}
                                requirements={tData.requirements}
                                columns={tData.columns}
                                config={tData.timelineConfig}
                                onConfigChange={(newConfig) => {
                                  setTabDataMap((prev) => ({
                                    ...prev,
                                    [currentTab]: {
                                      ...prev[currentTab],
                                      timelineConfig: newConfig,
                                    },
                                  }));
                                }}
                                onDashboardFilter={setDashboardFilter}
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
                              />
                            )}

                            {hasCE && (
                              <CEDashboard
                                key={currentTab}
                                requirements={tData.requirements}
                                columns={tData.columns}
                                tabDataMap={tabDataMap}
                                tabs={tabs}
                                configs={activeTabInfo.ceDashboardConfigs || []}
                                onConfigChange={(index, newConfig) => {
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
                                }}
                                onConfigsChange={(newConfigs) => {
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
                              />
                            )}
`;

let newLines = lines.slice(0, start).concat(newBlock.split('\n')).concat(lines.slice(end));

fs.writeFileSync('src/App.tsx', newLines.join('\n'), 'utf-8');
