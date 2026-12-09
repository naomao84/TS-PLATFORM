#!/bin/bash
sed -i 's/if (!dbPath || !isTauri) return;/const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));\n    if (!dbPath || !isTauri) return;/' src/App.tsx
