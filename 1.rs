#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::Manager;
use std::fs;
use std::io::{Read, Write};
use std::net::TcpStream;

// 1. 로컬 데이터 저장 Command (오프라인 상태의 데이터베이스 역할)

#[tauri::command]
fn save_file_direct(path: String, data: Vec<u8>) -> Result<(), String> {
    fs::write(path, data).map_err(|e| e.to_string())
}

#[tauri::command]
fn read_file_direct(path: String) -> Result<Vec<u8>, String> {
    fs::read(path).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_text_file_direct(path: String, data: String) -> Result<(), String> {
    fs::write(path, data).map_err(|e| e.to_string())
}

#[tauri::command]
fn read_text_file_direct(path: String) -> Result<String, String> {
    fs::read_to_string(path).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_local_data(app_handle: tauri::AppHandle, filename: String, data: String) -> Result<(), String> {
    // OS별 앱 전용 데이터 디렉터리 경로 확보 (Tauri v2 API)
    let mut path = app_handle.path().app_data_dir().map_err(|e| e.to_string())?;
    
    // 디렉터리가 존재하지 않을 경우 생성
    if !path.exists() {
        fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    }

    path.push(filename);
    
    // 파일에 데이터 기록 (JSON 등 텍스트 기반 포맷)
    fs::write(&path, data).map_err(|e| e.to_string())?;
    Ok(())
}

// 2. 로컬 데이터 불러오기 Command
#[tauri::command]
fn load_local_data(app_handle: tauri::AppHandle, filename: String) -> Result<String, String> {
    let mut path = app_handle.path().app_data_dir().map_err(|e| e.to_string())?;
    path.push(filename);

    if path.exists() {
        fs::read_to_string(&path).map_err(|e| e.to_string())
    } else {
        // 파일이 없을 경우 빈 상태를 의미하는 null 또는 빈 배열 반환
        Ok("null".to_string())
    }
}

// 3. 로컬 파일 시스템 경로 조회 (프론트엔드에서 절대 경로가 필요할 때 사용)
#[tauri::command]
fn get_app_data_dir(app_handle: tauri::AppHandle) -> Result<String, String> {
    let path = app_handle.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
async fn translate_text_hybrid(text: String, matched_glossary: Vec<String>, model: Option<String>) -> Result<String, String> {
    let mut dynamic_context = String::new();
    if !matched_glossary.is_empty() {
        dynamic_context = format!("\n[참고할 추가 용어]\n{}\n", matched_glossary.join("\n"));
    }
    
    let prompt = format!("다음 원문을 한국어로 번역하세요. 줄바꿈 등의 서식이 있다면 절대로 지우거나 변경하지 말고 그대로 유지하세요.{}\n\n[원문]\n{}", dynamic_context, text);
    let system_prompt = "You are a professional translator. Translate the given text to Korean. Output ONLY the translated Korean text. Do not include any reasoning, analysis, conversational filler, or formatting. If the text has multiple lines or indentation, you MUST preserve them exactly. If the text is already in Korean, return it as is.";
    let target_model = model.unwrap_or_else(|| "gpt-oss-20b".to_string());
    
    tauri::async_runtime::spawn_blocking(move || {
        let payload = serde_json::json!({
            "model": target_model,
            "prompt": prompt,
            "system": system_prompt,
            "stream": false
        });
        let body = payload.to_string();
        
        let host = if TcpStream::connect("127.0.0.1:11434").is_ok() {
            "127.0.0.1:11434"
        } else {
            "localhost:11434"
        };
        let mut stream = TcpStream::connect(host).map_err(|e| format!("Ollama 연결 실패 ({}): {}", host, e))?;
        
        // Use HTTP/1.0 to avoid chunked transfer encoding responses
        let request = format!(
            "POST /api/generate HTTP/1.0\r\n\
             Host: {}\r\n\
             Connection: close\r\n\
             Content-Type: application/json\r\n\
             Content-Length: {}\r\n\
             \r\n\
             {}",
            host,
            body.len(),
            body
        );
        
        stream.write_all(request.as_bytes()).map_err(|e| format!("요청 전송 실패: {}", e))?;
        
        let mut response = String::new();
        stream.read_to_string(&mut response).map_err(|e| format!("응답 수신 실패: {}", e))?;
        
        let parts: Vec<&str> = response.splitn(2, "\r\n\r\n").collect();
        if parts.len() != 2 {
            return Err("Ollama로부터 잘못된 HTTP 응답을 받았습니다.".to_string());
        }
        
        let body_str = parts[1];
        
        // Sometimes HTTP/1.0 might include headers with HTTP/1.1 if the server doesn't downgrade, 
        // but Ollama usually behaves. If chunked encoding is still returned we might have a parsing error,
        // but this is the safest offline-compatible raw TCP approach.
        
        // Basic check for chunked encoding artifact - usually JSON starts with '{'
        let json_start = body_str.find('{').unwrap_or(0);
        let clean_body = &body_str[json_start..];

        let json: serde_json::Value = serde_json::from_str(clean_body).map_err(|e| format!("JSON 파싱 실패: {} (Body: {})", e, clean_body))?;
        
        if let Some(err_msg) = json.get("error").and_then(|v| v.as_str()) {
            return Err(format!("Ollama API 에러: {}", err_msg));
        }

        if let Some(response_text) = json.get("response").and_then(|v| v.as_str()) {
            let mut result = response_text.to_string();
            // Remove <think>...</think> blocks common in reasoning models
            while let Some(start_idx) = result.find("<think>") {
                if let Some(end_idx) = result.find("</think>") {
                    let before = &result[..start_idx];
                    let after = &result[end_idx + "</think>".len()..];
                    result = format!("{}{}", before, after);
                } else {
                    break;
                }
            }
            
            // Handle potentially dirty output that might still have conversational tokens
            if let Some(msg_idx) = result.rfind("<|message|>") {
                result = result[msg_idx + "<|message|>".len()..].to_string();
            } else if result.contains("analysis") {
                // Sometime it outputs <|channel|>analysis... 
                if result.starts_with("<|channel|>") {
                   if let Some(nl_idx) = result.find('\n') {
                       result = result[nl_idx..].to_string();
                   }
                }
            }

            // Clean up common conversational prefixes
            let lower_result = result.trim().to_lowercase();
            if lower_result.starts_with("here is the translation:") {
                result = result.trim()[24..].to_string();
            } else if lower_result.starts_with("translation:") {
                result = result.trim()[12..].to_string();
            }

            // Remove surrounding quotes if present
            let mut final_result = result.trim();
            if final_result.starts_with('"') && final_result.ends_with('"') && final_result.len() >= 2 {
                final_result = &final_result[1..final_result.len()-1];
            } else if final_result.starts_with('\'') && final_result.ends_with('\'') && final_result.len() >= 2 {
                final_result = &final_result[1..final_result.len()-1];
            }

            Ok(final_result.trim().to_string())
        } else {
            Err(format!("번역 응답에 'response' 필드가 없습니다. 전체 응답: {}", clean_body))
        }
    })
    .await
    .map_err(|e| format!("비동기 작업 실행 실패: {}", e))?
}

#[tauri::command]
async fn check_ollama() -> Result<String, String> {
    let host = if TcpStream::connect("127.0.0.1:11434").is_ok() {
        "127.0.0.1:11434"
    } else if TcpStream::connect("localhost:11434").is_ok() {
        "localhost:11434"
    } else {
        let err = TcpStream::connect("127.0.0.1:11434").unwrap_err();
        return Ok(format!("fail: TCP connect failed (127.0.0.1:11434) - {}", err));
    };

    let mut stream = match TcpStream::connect(host) {
        Ok(s) => s,
        Err(e) => return Ok(format!("fail: connect error ({})", e)),
    };

    let request = format!(
        "GET /api/tags HTTP/1.0\r\n\
         Host: {}\r\n\
         Connection: close\r\n\
         \r\n",
        host
    );

    if let Err(e) = stream.write_all(request.as_bytes()) {
        return Ok(format!("fail: write_all error ({})", e));
    }

    let mut response = String::new();
    if let Err(e) = stream.read_to_string(&mut response) {
        return Ok(format!("fail: read_to_string error ({})", e));
    }

    let parts: Vec<&str> = response.splitn(2, "\r\n\r\n").collect();
    let body = if parts.len() == 2 { parts[1] } else { "" };
    let json_start = body.find('{').unwrap_or(0);
    let clean_body = &body[json_start..];

    if response.contains("HTTP/1.1 200") || response.contains("HTTP/1.0 200") {
        let mut models_info = String::new();
        if let Ok(json) = serde_json::from_str::<serde_json::Value>(clean_body) {
            if let Some(models) = json.get("models").and_then(|v| v.as_array()) {
                let model_names: Vec<String> = models.iter().filter_map(|m| m.get("name").and_then(|n| n.as_str()).map(|s| s.to_string())).collect();
                if !model_names.is_empty() {
                    models_info = format!(" (Models: {})", model_names.join(", "));
                } else {
                    models_info = " (No models installed)".to_string();
                }
            }
        }
        Ok(format!("ok: {}{}", host, models_info))
    } else {
        let status_line = response.lines().next().unwrap_or("Empty Response");
        Ok(format!("fail: Invalid HTTP status ({}) - Body: {:.100}", status_line, clean_body))
    }
}

fn main() {
    tauri::Builder::default()
        // 필요한 플러그인 초기화 (파일 시스템, 시스템 다이얼로그 등)
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        // 생성한 커스텀 커맨드 등록
        .invoke_handler(tauri::generate_handler![
            save_local_data,
            load_local_data,
            save_file_direct,
            read_file_direct,
            save_text_file_direct,
            read_text_file_direct,
            get_app_data_dir,
            translate_text_hybrid,
            check_ollama
        ])
        .setup(|_app| {
            // 앱 구동 시 최초로 실행할 오프라인 관련 초기화 로직이 있다면 이곳에 작성
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
