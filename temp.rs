#[tauri::command]
async fn test_pdf_page_layout(
    app_handle: tauri::AppHandle,
    file_path: String,
    page_num: u32,
    custom_h1: f32,
    custom_h2: f32,
    custom_line_gap: f32,
    custom_x_tolerance: f32,
    custom_y_tolerance: f32
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (target_script, _) = get_pdf_extractor_path(&app_handle);
        
        let config_payload = serde_json::json!({
            "workspace_path": None::<String>,
            "start_page": page_num,
            "margin_top": 0.0,
            "margin_bottom": 0.0,
            "title_start": 0,
            "title_end": 0,
            "toc_start": 0,
            "toc_end": 0,
            "main_start": page_num,
            "main_end": page_num,
            "max_concurrent": 1,
            "max_chunk_size": 1,
            "sample_start": page_num,
            "sample_end": page_num,
            "debug_mode": true,
            "custom_h1": custom_h1,
            "custom_h2": custom_h2,
            "custom_line_gap": custom_line_gap,
            "custom_x_tolerance": custom_x_tolerance,
            "custom_y_tolerance": custom_y_tolerance,
            "skip_llm": true
        });

        let mut cmd = std::process::Command::new("python3");
        cmd.env("PYTHONIOENCODING", "utf-8");
        cmd.arg(&target_script).arg("analyze").arg(&file_path).arg(config_payload.to_string());
        
        let output = cmd.output().map_err(|e| format!("Process failed: {}", e))?;
        if output.status.success() {
            Ok(String::from_utf8_lossy(&output.stdout).to_string())
        } else {
            Err(String::from_utf8_lossy(&output.stderr).to_string())
        }
    }).await.map_err(|e| e.to_string())?
}
