cat << 'INNER_EOF' > check_ollama.rs
#[tauri::command]
async fn check_ollama() -> Result<String, String> {
    use std::net::TcpStream;
    use std::io::{Read, Write};

    // Check Ollama
    if let Ok(mut stream) = TcpStream::connect("127.0.0.1:11434") {
        let request = "GET /api/tags HTTP/1.0\r\nHost: 127.0.0.1:11434\r\nConnection: close\r\n\r\n";
        if stream.write_all(request.as_bytes()).is_ok() {
            let mut response = String::new();
            if stream.read_to_string(&mut response).is_ok() {
                let parts: Vec<&str> = response.splitn(2, "\r\n\r\n").collect();
                let body = if parts.len() == 2 { parts[1] } else { "" };
                let json_start = body.find('{').unwrap_or(0);
                let clean_body = &body[json_start..];
                if let Ok(json) = serde_json::from_str::<serde_json::Value>(clean_body) {
                    if let Some(models) = json.get("models").and_then(|v| v.as_array()) {
                        let model_names: Vec<String> = models.iter().filter_map(|m| m.get("name").and_then(|n| n.as_str()).map(|s| s.to_string())).collect();
                        let models_info = if !model_names.is_empty() {
                            format!(" (Models: {})", model_names.join(", "))
                        } else {
                            " (No models installed)".to_string()
                        };
                        return Ok(format!("ok: ollama:127.0.0.1:11434{}", models_info));
                    }
                }
            }
        }
    }

    // Check LM Studio
    if let Ok(mut stream) = TcpStream::connect("127.0.0.1:1234") {
        let request = "GET /v1/models HTTP/1.0\r\nHost: 127.0.0.1:1234\r\nConnection: close\r\n\r\n";
        if stream.write_all(request.as_bytes()).is_ok() {
            let mut response = String::new();
            if stream.read_to_string(&mut response).is_ok() {
                let parts: Vec<&str> = response.splitn(2, "\r\n\r\n").collect();
                let body = if parts.len() == 2 { parts[1] } else { "" };
                let json_start = body.find('{').unwrap_or(0);
                let clean_body = &body[json_start..];
                if let Ok(json) = serde_json::from_str::<serde_json::Value>(clean_body) {
                    if let Some(data) = json.get("data").and_then(|v| v.as_array()) {
                        let model_names: Vec<String> = data.iter().filter_map(|m| m.get("id").and_then(|n| n.as_str()).map(|s| s.to_string())).collect();
                        let models_info = if !model_names.is_empty() {
                            format!(" (Models: {})", model_names.join(", "))
                        } else {
                            " (No models installed)".to_string()
                        };
                        return Ok(format!("ok: lmstudio:127.0.0.1:1234{}", models_info));
                    }
                }
            }
        }
    }

    Ok("fail: No local LLM server found on port 11434 (Ollama) or 1234 (LM Studio)".to_string())
}
INNER_EOF
