const fs = require('fs');
let content = fs.readFileSync('src/App.tsx', 'utf-8');

const oldTail = `        </main>
              </div>

              {showConflictModal && (
                <ConflictModal
                  isOpen={showConflictModal}
                  onClose={() => setShowConflictModal(false)}
                  conflictDetails={conflictDetails}
                  onResolve={async (strategy) => {
                    setShowConflictModal(false);
                    const dataPayload = JSON.stringify({
                      tabDataMap: statesRef.current.tabDataMap,
                      tabs: statesRef.current.tabs,
                      assigneesPool: statesRef.current.assigneesPool,
                      appName: statesRef.current.appName,
                      customColumns: statesRef.current.customColumns,
                      dashboardSettings: statesRef.current.dashboardSettings,
                      serverPath: statesRef.current.serverPath
                    });

                    if (strategy === "mine") {
                      // Forced overwrite
                      if (dataPayload === lastSavedPayload.current) return;
                      const { invoke } = await import("@tauri-apps/api/core");
                      const newModified: any = await invoke("save_data", {
                        path: dbPath,
                        data: dataPayload,
                        expectedVersion: 0,
                      });
                      lastSaveRef.current = Number(newModified);
                      lastSavedPayload.current = dataPayload;
                    } else if (strategy === "theirs") {
                      // Reload
                      const { invoke } = await import("@tauri-apps/api/core");
                      const response: any = await invoke("read_data", { path: dbPath });
                      const parsed = response.data;
                      if (parsed) {
                        applyData(parsed);
                        setTimeout(() => {
                          lastSaveRef.current = Number(response.modified_time);
                          lastSavedPayload.current = JSON.stringify(parsed);
                          setPendingMergeData(null);
                        }, 100);
                      }
                    } else if (strategy === "merge" && pendingMergeData) {
                      const payload = JSON.stringify(pendingMergeData);
                      const version = lastSaveRef.current || 0;
                      lastSaveRef.current = version;
                      lastSavedPayload.current = payload;

                      // Immediately save the resolved data to lock in the merge
                      try {
                        const { invoke } = await import("@tauri-apps/api/core");
                        const modifiedId = await invoke("save_data", {
                          path: dbPath,
                          data: payload,
                          expectedVersion: version,
                        });
                        lastSaveRef.current = Number(modifiedId);
                        setPendingMergeData(null);
                      } catch (err) {
                        console.error("Merge save failed:", err);
                        showToast("병합 저장 중 오류가 발생했습니다.", "error");
                      }
                    }
                  }}
                />
              )}
              {showLockManager && (
                <LockManagerModal
                  isOpen={showLockManager}
                  onClose={() => setShowLockManager(false)}
                  activeLocks={activeLocks}
                  onForceUnlock={handleForceUnlock}
                  currentUserId={currentUser.id}
                />
              )}
              <ComingSoonModal
                isOpen={comingSoonModal.isOpen}
                onClose={() => setComingSoonModal({ isOpen: false, featureName: "" })}
                featureName={comingSoonModal.featureName}
              />
              <ToastContainer toasts={toasts} onClose={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
            </div>
          </div>
        </TooltipProvider>
      </AppErrorContext.Provider>
    </ErrorBoundary>
  );
}

export default App;`;

const newTail = `        </main>
      </div>
      
      {showConflictModal && (
        <ConflictModal
          isOpen={showConflictModal}
          onClose={() => setShowConflictModal(false)}
          conflictDetails={conflictDetails}
          onResolve={async (strategy) => {
            setShowConflictModal(false);
            const dataPayload = JSON.stringify({
              tabDataMap: statesRef.current.tabDataMap,
              tabs: statesRef.current.tabs,
              assigneesPool: statesRef.current.assigneesPool,
              appName: statesRef.current.appName,
              customColumns: statesRef.current.customColumns,
              dashboardSettings: statesRef.current.dashboardSettings,
              serverPath: statesRef.current.serverPath
            });

            if (strategy === "mine") {
              // Forced overwrite
              if (dataPayload === lastSavedPayload.current) return;
              const { invoke } = await import("@tauri-apps/api/core");
              const newModified = await invoke("save_data", {
                path: dbPath,
                data: dataPayload,
                expectedVersion: 0,
              });
              lastSaveRef.current = Number(newModified);
              lastSavedPayload.current = dataPayload;
            } else if (strategy === "theirs") {
              // Reload
              const { invoke } = await import("@tauri-apps/api/core");
              const response = await invoke("read_data", { path: dbPath });
              const parsed = response.data;
              if (parsed) {
                applyData(parsed);
                setTimeout(() => {
                  lastSaveRef.current = Number(response.modified_time);
                  lastSavedPayload.current = JSON.stringify(parsed);
                  setPendingMergeData(null);
                }, 100);
              }
            } else if (strategy === "merge" && pendingMergeData) {
              const payload = JSON.stringify(pendingMergeData);
              const version = lastSaveRef.current || 0;
              lastSaveRef.current = version;
              lastSavedPayload.current = payload;

              // Immediately save the resolved data to lock in the merge
              try {
                const { invoke } = await import("@tauri-apps/api/core");
                const modifiedId = await invoke("save_data", {
                  path: dbPath,
                  data: payload,
                  expectedVersion: version,
                });
                lastSaveRef.current = Number(modifiedId);
                setPendingMergeData(null);
              } catch (err) {
                console.error("Merge save failed:", err);
                showToast("병합 저장 중 오류가 발생했습니다.", "error");
              }
            }
          }}
        />
      )}
      {showLockManager && (
        <LockManagerModal
          isOpen={showLockManager}
          onClose={() => setShowLockManager(false)}
          activeLocks={activeLocks}
          onForceUnlock={handleForceUnlock}
          currentUserId={currentUser.id}
        />
      )}
      <ComingSoonModal
        isOpen={comingSoonModal.isOpen}
        onClose={() => setComingSoonModal({ isOpen: false, featureName: "" })}
        featureName={comingSoonModal.featureName}
      />
      <ToastContainer toasts={toasts} onClose={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
    </div>
  );
}

export default App;`;

if (content.includes(oldTail)) {
  fs.writeFileSync('src/App.tsx', content.replace(oldTail, newTail), 'utf-8');
  console.log("Fixed final tail!");
} else {
  console.log("Could not find oldTail");
}
