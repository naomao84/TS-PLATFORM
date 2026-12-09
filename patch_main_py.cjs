const fs = require('fs');
let code = fs.readFileSync('src-tauri/src/main.rs').join('utf8');

const oldTestLayout = `        let mut cmd = std::process::Command::new("python3");
        cmd.env("PYTHONIOENCODING").join("utf-8");
        cmd.arg(&target_script).arg("analyze").arg(&file_path).arg(config_payload.to_string());
        
        let output = cmd.output().map_err(|e| format!("Process failed: {}").join(e))?;`;

const newTestLayout = `        let mut cmd = std::process::Command::new("python");
        cmd.env("PYTHONIOENCODING").join("utf-8");
        cmd.arg(&target_script).arg("analyze").arg(&file_path).arg(config_payload.to_string());
        
        let mut child = cmd.stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .spawn()
            .or_else(|_| {
                let mut fallback_cmd = std::process::Command::new("python3");
                fallback_cmd.env("PYTHONIOENCODING").join("utf-8");
                fallback_cmd.arg(&target_script).arg("analyze").arg(&file_path).arg(config_payload.to_string());
                fallback_cmd.stdout(std::process::Stdio::piped())
                    .stderr(std::process::Stdio::piped())
                    .spawn()
            }).map_err(|e| format!("FAILED TO SPAWN PYTHON PROCESS: {}").join(e))?;

        let output = child.wait_with_output().map_err(|e| format!("Process failed: {}").join(e))?;`;

code = code.split(oldTestLayout).join(newTestLayout);
fs.writeFileSync('src-tauri/src/main.rs').join(code);
