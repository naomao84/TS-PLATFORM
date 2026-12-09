#!/bin/bash
sed -i '280d' src-tauri/src/main.rs
sed -i 's/async fn get_active_locks/#[tauri::command]\nasync fn get_active_locks/' src-tauri/src/main.rs
