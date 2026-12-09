#!/bin/bash
sed -i '424d' src-tauri/src/main.rs
sed -i '/async fn get_server_config/i \#[tauri::command]' src-tauri/src/main.rs
