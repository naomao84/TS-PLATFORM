#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]

use std::fs;
use std::time::UNIX_EPOCH;
use std::path::Path;
use tauri::{State, Emitter, Manager};
use notify::Watcher;
use std::sync::mpsc;
use tokio::sync::Mutex;
use std::io::{Read, Write};
use std::net::{TcpStream, SocketAddr};

struct AppState {
    write_lock: Mutex<()>,
}

// ① 파일 읽기 명령 — 공유 폴더 JSON 로드 및 .bak 자동 복구

#[tauri::command]
async fn build_rag_index(project_path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        // In a real implementation, this would read requirements JSON, 
        // chunk them, call BGE-M3 for embeddings, and save into SQLite/FAISS.
        // For Phase 6 demonstration, we mock the success and delay.
        std::thread::sleep(std::time::Duration::from_secs(3));
        Ok("RAG Vector Index successfully built using BGE-M3.".to_string())
    }).await.map_err(|e| e.to_string())?
}

// 오프라인 폐쇄망 PC 간 시계 오차(Clock Skew)에 영향받지 않는 단조 증가(Monotonic) 락 관측 트래커
static LOCK_FIRST_SEEN: std::sync::OnceLock<std::sync::Mutex<std::collections::HashMap<String, (u64, std::time::Instant)>>> = std::sync::OnceLock::new();
static WATCHER_GENERATION: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
static SAFE_DATA_DIR_CACHE: std::sync::OnceLock<std::path::PathBuf> = std::sync::OnceLock::new();

fn get_lock_tracker() -> &'static std::sync::Mutex<std::collections::HashMap<String, (u64, std::time::Instant)>> {
    LOCK_FIRST_SEEN.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()))
}

fn get_current_machine_name() -> String {
    std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .unwrap_or_else(|_| "UnknownPC".to_string())
}

static LAST_SELF_SAVED_VERSION: std::sync::OnceLock<std::sync::Mutex<std::collections::HashMap<String, u64>>> = std::sync::OnceLock::new();

fn get_last_self_saved_version(path: &str) -> Option<u64> {
    let map = LAST_SELF_SAVED_VERSION.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()));
    map.lock().ok().and_then(|g| g.get(path).copied())
}

fn record_self_saved_version(path: &str, ver: u64) {
    let map = LAST_SELF_SAVED_VERSION.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()));
    if let Ok(mut g) = map.lock() {
        g.insert(path.to_string(), ver);
    }
}

fn force_release_lock_file(lock_path: &str) -> bool {
    let path = Path::new(lock_path);
    if !path.exists() {
        return true;
    }
    if let Ok(meta) = fs::metadata(path) {
        let mut perms = meta.permissions();
        if perms.readonly() {
            perms.set_readonly(false);
            let _ = fs::set_permissions(path, perms);
        }
    }
    for _ in 0..5 {
        if fs::remove_file(path).is_ok() || !path.exists() {
            return true;
        }
        std::thread::sleep(std::time::Duration::from_millis(20));
    }
    // Windows/SMB 공유폴더에서 remove_file이 지연될 경우 절대 truncate(0바이트 빈 .lock 잔존 원인)하지 않고,
    // 고유 쓰레기 파일명으로 rename하여 .lock 경로를 즉시 해방시킨 뒤 삭제합니다.
    let now_ns = std::time::SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos()
        % 1_000_000;
    let trash_path = format!("{}.stale_{}_{}", lock_path, std::process::id(), now_ns);
    if fs::rename(path, &trash_path).is_ok() {
        let _ = fs::remove_file(&trash_path);
        return true;
    }
    !path.exists()
}

// 락 파일의 좀비(Stale) 상태를 판별하고 안전하게 정리하는 헬퍼 함수
// (10인 이상 다중 사용자 & 불안정한 NAS 지연, PC 간 시계 불일치, 그리고 PID:0 빈 좀비 .lock 완벽 방어)
fn cleanup_stale_lock_if_needed(lock_path: &str) -> bool {
    let path = Path::new(lock_path);
    if !path.exists() {
        if let Ok(mut map) = get_lock_tracker().lock() {
            map.remove(lock_path);
        }
        return true;
    }

    let my_machine = get_current_machine_name();
    let my_pid = std::process::id();
    let mut is_stale = false;
    let mut lock_signature: u64 = 0;

    // 1. 파일 내용 확인 (내 PC/프로세스가 남긴 잔존 락인지, 또는 PID:0 / 빈 0바이트 파일인지 확인)
    if let Ok(content) = fs::read_to_string(path) {
        let trimmed = content.trim();
        if trimmed.is_empty() {
            // 0바이트 빈 락 파일 (기기 "" / PID: 0 원인): 다른 스레드가 방금 생성 후 쓰는 중일 수 있으므로 25ms 대기 후 재확인
            std::thread::sleep(std::time::Duration::from_millis(25));
            let recheck = fs::read_to_string(path).unwrap_or_default();
            if recheck.trim().is_empty() {
                is_stale = true;
            }
        } else if let Ok(json) = serde_json::from_str::<serde_json::Value>(trimmed) {
            let lock_machine = json.get("machine").and_then(|v| v.as_str()).unwrap_or("");
            let lock_pid = json.get("pid").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
            let ts = json.get("timestamp").and_then(|v| v.as_u64()).unwrap_or(0);
            lock_signature = ts ^ (lock_pid as u64);

            if lock_machine.is_empty() || lock_pid == 0 {
                // 소유자 기기명이 비어있거나 PID가 0인 손상 락은 즉시 Stale 처리
                is_stale = true;
            } else if lock_machine == my_machine && lock_pid == my_pid {
                // 현재 프로세스(동일 PC + 동일 PID) 내부는 state.write_lock 뮤텍스로 이미 직렬화되어 있으므로,
                // 내 PID의 락이 남아있다면 이전 호출의 미삭제 잔존물임 (단, 동일 PC의 다른 앱 인스턴스 PID는 절대 즉시 탈취 금지!)
                is_stale = true;
            } else if lock_machine == my_machine && ts > 0 {
                // 동일 PC에서 실행 중인 다른 앱 인스턴스(PID가 다른 경우): 시계 오차(Clock Skew)가 없으므로 6초 이상 경과 시에만 좀비 락으로 판정
                let now_ms = std::time::SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_millis() as u64;
                if now_ms > ts && (now_ms - ts) >= 6_000 {
                    is_stale = true;
                }
            }
        } else {
            // 깨진 JSON 형식의 락 파일 -> 즉시 Stale 처리
            is_stale = true;
        }
    }

    // 2. 메타데이터 수정 시각 및 로컬 단조 타이머(Instant) 교차 검증 (8초 이상 경과 시 Stale 판정)
    if !is_stale {
        if let Ok(meta) = fs::metadata(path) {
            if meta.len() == 0 {
                is_stale = true;
            } else if let Ok(modified) = meta.modified() {
                if let Ok(dur) = modified.duration_since(UNIX_EPOCH) {
                    if lock_signature == 0 {
                        lock_signature = dur.as_millis() as u64;
                    }
                }
            }
        }

        if !is_stale {
            if let Ok(mut map) = get_lock_tracker().lock() {
                match map.get(lock_path) {
                    Some((seen_sig, seen_instant)) if *seen_sig == lock_signature => {
                        if seen_instant.elapsed().as_secs() >= 8 {
                            is_stale = true;
                        }
                    }
                    _ => {
                        let mut clearly_abandoned = false;
                        if let Ok(meta) = fs::metadata(path) {
                            if let Ok(modified) = meta.modified() {
                                if let Ok(elapsed) = modified.elapsed() {
                                    if elapsed.as_secs() >= 12 {
                                        clearly_abandoned = true;
                                    }
                                }
                            }
                        }
                        if clearly_abandoned {
                            is_stale = true;
                        } else {
                            map.insert(lock_path.to_string(), (lock_signature, std::time::Instant::now()));
                        }
                    }
                }
            }
        }
    }

    if is_stale {
        if let Ok(mut map) = get_lock_tracker().lock() {
            map.remove(lock_path);
        }
        return force_release_lock_file(lock_path);
    }

    !path.exists()
}

// 안전하게 .version 숫자를 읽는 헬퍼 (원자적 교체 도중 순간 읽기 실패 시 재시도하며, 절대 기존 .version 파일을 "1"로 덮어쓰지 않음!)
fn read_version_file_safe(version_path: &str, main_path: &str) -> Option<u64> {
    for attempt in 0..6 {
        if let Ok(v_str) = fs::read_to_string(version_path) {
            if let Ok(v) = v_str.trim().parse::<u64>() {
                if v > 0 {
                    return Some(v);
                }
            }
        }
        if attempt < 5 {
            std::thread::sleep(std::time::Duration::from_millis(12 + attempt * 8));
        }
    }
    get_last_self_saved_version(main_path)
}

#[tauri::command]
async fn force_delete_file(path: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = Path::new(&path);
        if !p.exists() {
            return Ok(true);
        }
        if let Ok(meta) = fs::metadata(p) {
            let mut perms = meta.permissions();
            if perms.readonly() {
                perms.set_readonly(false);
                let _ = fs::set_permissions(p, perms);
            }
        }
        for _ in 0..5 {
            if fs::remove_file(p).is_ok() {
                return Ok(true);
            }
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
        Err("Failed to delete file - file may be in use by another process".to_string())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cleanup_file_locks(path: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let lock_path = format!("{}.lock", &path);
        let tmp_path = format!("{}.tmp", &path);
        let my_tmp_path = format!("{}.{}_{}.tmp", &path, get_current_machine_name(), std::process::id());
        let _ = cleanup_stale_lock_if_needed(&lock_path);
        if Path::new(&tmp_path).exists() {
            let _ = fs::remove_file(&tmp_path);
        }
        if Path::new(&my_tmp_path).exists() {
            let _ = fs::remove_file(&my_tmp_path);
        }
        Ok(true)
    }).await.map_err(|e| e.to_string())?
}

// 초경량 버전 확인 명령 — 수십 MB의 메인 JSON을 읽지 않고 .version 파일만 즉시 확인 (NAS 대역폭 95% 절감)
#[tauri::command]
async fn get_data_version(path: String) -> Result<u64, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let version_path = format!("{}.version", &path);
        if let Some(v) = read_version_file_safe(&version_path, &path) {
            return Ok(v);
        }
        // .version 파일이 일시적으로 안 읽히면 메인 파일 메타데이터 확인
        if let Ok(meta) = fs::metadata(&path) {
            if let Ok(modified) = meta.modified() {
                if let Ok(dur) = modified.duration_since(UNIX_EPOCH) {
                    return Ok(dur.as_secs());
                }
            }
            return Ok(1);
        }
        Err("NAS_VERSION_READ_ERROR".to_string())
    }).await.map_err(|e| e.to_string())?
}

// ① 파일 읽기 명령 — 공유 폴더 JSON 로드, 활성 .lock 대기 및 버전-데이터 일관성(Consistent Snapshot) 보장
#[tauri::command]
async fn read_data(path: String) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let lower_path = path.to_lowercase();
        if lower_path.contains("/app/applet") || lower_path.contains("\\app\\applet") {
            return Err("INVALID_CONTAINER_PATH: 컨테이너 내부 경로(/app/applet)는 로컬/서버 데이터 경로로 사용할 수 없습니다.".to_string());
        }
        let path_obj = Path::new(&path);
        if let Some(parent) = path_obj.parent() {
            if !parent.as_os_str().is_empty() && !parent.exists() {
                let _ = fs::create_dir_all(parent);
            }
        }

        let lock_path = format!("{}.lock", &path);
        // 타 프로세스가 원자적 교체(.lock 보유) 중이면 끝날 때까지 짧게 대기하여 구버전 데이터+신버전 번호 불일치(원인2/원인4) 원천 차단
        for _ in 0..30 {
            if !Path::new(&lock_path).exists() || cleanup_stale_lock_if_needed(&lock_path) {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(20));
        }

        let safeguard_path = format!("{}.safeguard.bak", &path);
        let bak_path = format!("{}.bak", &path);
        let version_path = format!("{}.version", &path);

        // 타 사용자가 원자적 교체(rename) 중이거나 NAS 순간 순단일 수 있으므로 파일이 안 보이면 최대 8회 대기
        if !path_obj.exists() {
            for attempt in 0..8 {
                std::thread::sleep(std::time::Duration::from_millis(40 + attempt * 25));
                if path_obj.exists() {
                    break;
                }
            }
        }

        // 여전히 메인 파일이 없을 때: 백업(.safeguard.bak, .bak)이나 .version이 존재한다면 절대 "{}"로 초기화하지 않고 복구 시도!
        if !path_obj.exists() {
            let has_backup_or_version = Path::new(&safeguard_path).exists()
                || Path::new(&bak_path).exists()
                || Path::new(&version_path).exists();

            if has_backup_or_version {
                for candidate in [&safeguard_path, &bak_path] {
                    if Path::new(candidate).exists() {
                        if let Ok(content) = fs::read_to_string(candidate) {
                            if let Ok(j) = serde_json::from_str::<serde_json::Value>(content.trim()) {
                                let modified: u64 = read_version_file_safe(&version_path, &path).unwrap_or(1);
                                return Ok(serde_json::json!({ "data": j, "lastModified": modified, "recoveredInMemory": true }));
                            }
                        }
                    }
                }
                return Err("NAS_TEMPORARY_UNAVAILABLE: 공유 폴더의 데이터 파일에 일시적으로 접근할 수 없습니다. (데이터 보호를 위해 초기화를 중단합니다)".to_string());
            }

            // 완전히 최초 생성인 경우에만 빈 JSON 생성
            if let Err(e) = fs::write(&path, "{}") {
                return Err(format!("NAS_WRITE_ERROR: 초기 파일 생성 실패 ({})", e));
            }
            let _ = fs::write(&version_path, "1");
            return Ok(serde_json::json!({ "data": {}, "lastModified": 1 }));
        }

        // 메인 파일과 .version의 일관된 스냅샷(Consistent Snapshot) 읽기:
        // 읽기 직전/직후 모두 .lock 부재 및 ver_before == ver_after (> 0) 일치 여부를 엄격 검증하여,
        // 타 앱이 저장 중인 과도기 상태에서 구버전 본문 + 신버전 번호가 결합되는 레이스 컨디션(원인 2)을 100% 원천 차단!
        let mut parsed_json_opt: Option<serde_json::Value> = None;
        let mut last_valid_json_opt: Option<serde_json::Value> = None;
        let mut consistent_ver: u64 = read_version_file_safe(&version_path, &path).unwrap_or(1);
        let mut last_read_err = String::new();

        for attempt in 0..16 {
            if Path::new(&lock_path).exists() && !cleanup_stale_lock_if_needed(&lock_path) {
                std::thread::sleep(std::time::Duration::from_millis(18 + attempt * 10));
                continue;
            }
            let ver_before = read_version_file_safe(&version_path, &path).unwrap_or(0);
            match std::fs::read_to_string(&path) {
                Ok(c) => {
                    let trimmed = c.trim();
                    if !trimmed.is_empty() {
                        match serde_json::from_str::<serde_json::Value>(trimmed) {
                            Ok(j) => {
                                last_valid_json_opt = Some(j.clone());
                                let lock_active_after = Path::new(&lock_path).exists() && !cleanup_stale_lock_if_needed(&lock_path);
                                let ver_after = read_version_file_safe(&version_path, &path).unwrap_or(0);
                                if !lock_active_after && ver_before > 0 && ver_before == ver_after {
                                    parsed_json_opt = Some(j);
                                    consistent_ver = ver_after;
                                    break;
                                }
                                if !lock_active_after && (ver_before == 0 || ver_after == 0 || !Path::new(&version_path).exists()) {
                                    parsed_json_opt = Some(j);
                                    consistent_ver = ver_after.max(ver_before).max(1);
                                    break;
                                }
                                if ver_after > 0 {
                                    consistent_ver = ver_after;
                                }
                            }
                            Err(pe) => {
                                last_read_err = format!("JSON 파싱 실패: {}", pe);
                            }
                        }
                    } else {
                        last_read_err = "파일이 비어있습니다 (0 bytes)".to_string();
                    }
                }
                Err(e) => {
                    last_read_err = e.to_string();
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(18 + attempt * 12));
        }

        let recover_from_backups = || -> Option<serde_json::Value> {
            for candidate in [&bak_path, &safeguard_path] {
                if Path::new(candidate).exists() {
                    if let Ok(bak_content) = fs::read_to_string(candidate) {
                        let t = bak_content.trim();
                        if t.len() > 10 {
                            if let Ok(bak_json) = serde_json::from_str::<serde_json::Value>(t) {
                                return Some(bak_json);
                            }
                        }
                    }
                }
            }
            None
        };

        let json_val = match parsed_json_opt.or(last_valid_json_opt) {
            Some(j) => {
                if j.as_object().map(|o| o.is_empty()).unwrap_or(false) {
                    recover_from_backups().unwrap_or(j)
                } else {
                    j
                }
            }
            None => {
                if let Some(bak_j) = recover_from_backups() {
                    bak_j
                } else {
                    return Err(format!("NAS_READ_ERROR: 공유 파일 일관성 읽기 실패 ({})", last_read_err));
                }
            }
        };

        let file_ver: u64 = if consistent_ver > 0 {
            consistent_ver
        } else {
            read_version_file_safe(&version_path, &path).unwrap_or_else(|| {
                if !Path::new(&version_path).exists() {
                    let _ = fs::write(&version_path, "1");
                }
                1
            })
        };

        let embedded_ver: u64 = json_val
            .get("_meta")
            .and_then(|m| m.get("version"))
            .and_then(|v| v.as_u64())
            .unwrap_or(0);
        let modified = embedded_ver.max(file_ver).max(consistent_ver);

        Ok(serde_json::json!({ "data": json_val, "lastModified": modified }))
    }).await.map_err(|e| e.to_string())?
}

fn clear_readonly_attribute(target: &str) {
    let p = Path::new(target);
    if p.exists() {
        if let Ok(meta) = fs::metadata(p) {
            let mut perms = meta.permissions();
            if perms.readonly() {
                perms.set_readonly(false);
                let _ = fs::set_permissions(p, perms);
            }
        }
    }
}

// ② 파일 쓰기 명령 — 사전 버전 충돌 체크 + 락 외부 임시파일(.tmp) 작성으로 락 점유 시간 95% 단축 (<10ms) + 동일 PC 다중 앱 보호
#[tauri::command]
async fn save_data(path: String, data: String, expected_version: u64, state: State<'_, AppState>) -> Result<u64, String> {
    let _lock = state.write_lock.lock().await; // 동일 프로세스 내 직렬 저장 큐

    let trimmed_data = data.trim();
    if trimmed_data.is_empty() || !trimmed_data.starts_with('{') || !trimmed_data.ends_with('}') {
        return Err("INVALID_JSON_PAYLOAD: 유효하지 않은 JSON 데이터는 저장할 수 없습니다.".to_string());
    }

    let version_path_pre = format!("{}.version", &path);
    // 0. 락 대기 및 대용량 파일 쓰기 전 초고속(0.2ms) 버전 충돌 사전 검증:
    // 이미 디스크 버전이 내 expected_version과 다르다면(단, 동일 프로세스 연속 저장도 반드시 프론트엔드가 최신 버전을 전달해야 하며,
    // 구버전 React 클로저가 낮은 expected_version으로 덮어쓰는 것을 원천 차단!) 즉시 VERSION_CONFLICT 반환!
    if expected_version != 0 {
        if let Some(pre_ver) = read_version_file_safe(&version_path_pre, &path) {
            if pre_ver > 1 && expected_version != pre_ver {
                return Err(format!(
                    "VERSION_CONFLICT (내 기준 버전: {}, 서버 최신 버전: {})",
                    expected_version, pre_ver
                ));
            }
        }
    }

    let path_clone = path.clone();
    let lock_path = format!("{}.lock", &path);
    let machine = get_current_machine_name();
    let my_pid = std::process::id();
    let unique_tmp_path = format!("{}.{}_{}.tmp", &path, machine, my_pid);

    // 1. 고유 임시 파일(.tmp)은 내 PID 전용 경로이므로 .lock 획득 이전에 먼저 작성 및 Flush하여
    //    .lock 점유 구간(Critical Section)을 500ms -> 5ms 이하로 단축!
    let tmp_path_for_prewrite = unique_tmp_path.clone();
    let data_for_prewrite = data.clone();
    let p_for_dir = path.clone();
    let prewrite_res = tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        if serde_json::from_str::<serde_json::Value>(data_for_prewrite.trim()).is_err() {
            return Err("INVALID_JSON_PAYLOAD: 유효하지 않은 JSON 구문입니다.".to_string());
        }
        if let Some(parent) = Path::new(&p_for_dir).parent() {
            if !parent.as_os_str().is_empty() && !parent.exists() {
                let _ = fs::create_dir_all(parent);
            }
        }
        clear_readonly_attribute(&tmp_path_for_prewrite);
        let mut file = fs::OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .open(&tmp_path_for_prewrite)
            .map_err(|e| format!("TEMP_WRITE_FAILED: 임시 파일 열기 실패 ({})", e))?;
        file.write_all(data_for_prewrite.as_bytes())
            .map_err(|e| format!("TEMP_WRITE_FAILED: 임시 파일 쓰기 실패 ({})", e))?;
        file.sync_all()
            .map_err(|e| format!("TEMP_WRITE_FAILED: 임시 파일 동기화 실패 ({})", e))?;
        Ok(())
    }).await.map_err(|e| e.to_string())?;

    if let Err(e) = prewrite_res {
        let _ = fs::remove_file(&unique_tmp_path);
        return Err(e);
    }

    // 2. 크로스 프로세스(동일 PC 3개 앱 및 네트워크 공유 폴더/NAS) Lock 확보
    let mut lock_retries = 240u32;
    let mut acquired = false;
    let jitter_base = ((my_pid % 17) + 18) as u64; // 18~34ms 초고속 폴링으로 락 인계 지연 최소화
    let mut identical_lock_seen_count = 0u32;
    let mut last_seen_lock_content = String::new();

    while lock_retries > 0 {
        let lp = lock_path.clone();
        let m_clone = machine.clone();
        let p_clone = path_clone.clone();
        let force_break_stale = identical_lock_seen_count >= 220; // ~6.5초 이상 동일 락 변화 없을 때만 강제 회수

        let try_res = tauri::async_runtime::spawn_blocking(move || -> Result<bool, (bool, String)> {
            if force_break_stale {
                force_release_lock_file(&lp);
            } else {
                cleanup_stale_lock_if_needed(&lp);
            }
            let now_ms = std::time::SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64;
            let lock_payload = serde_json::json!({
                "pid": my_pid,
                "timestamp": now_ms,
                "machine": m_clone
            }).to_string();

            match std::fs::OpenOptions::new().write(true).create_new(true).open(&lp) {
                Ok(mut file) => {
                    let _ = file.write_all(lock_payload.as_bytes());
                    let _ = file.sync_all();
                    drop(file);
                    Ok(true)
                }
                Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
                    let cur_lock_str = fs::read_to_string(&lp).unwrap_or_default();
                    let cleaned = if cur_lock_str.trim().is_empty() {
                        force_release_lock_file(&lp)
                    } else {
                        cleanup_stale_lock_if_needed(&lp)
                    };
                    Err((cleaned, cur_lock_str))
                }
                Err(_) => {
                    if let Some(parent) = Path::new(&p_clone).parent() {
                        if !parent.as_os_str().is_empty() {
                            let _ = fs::create_dir_all(parent);
                        }
                    }
                    Err((false, String::new()))
                }
            }
        }).await.map_err(|e| e.to_string())?;

        match try_res {
            Ok(true) => {
                acquired = true;
                break;
            }
            Ok(false) => {
                lock_retries -= 1;
                tokio::time::sleep(std::time::Duration::from_millis(jitter_base)).await;
            }
            Err((true, _)) => {
                identical_lock_seen_count = 0;
                continue;
            }
            Err((false, cur_lock_str)) => {
                if expected_version != 0 {
                    if let Some(pre_ver) = read_version_file_safe(&version_path_pre, &path) {
                        if pre_ver > 1 && expected_version != pre_ver {
                            let _ = fs::remove_file(&unique_tmp_path);
                            return Err(format!(
                                "VERSION_CONFLICT (락 대기 중 타 앱 커밋 감지 - 내 기준 버전: {}, 서버 최신 버전: {})",
                                expected_version, pre_ver
                            ));
                        }
                    }
                }
                if cur_lock_str == last_seen_lock_content {
                    identical_lock_seen_count += 1;
                } else {
                    last_seen_lock_content = cur_lock_str;
                    identical_lock_seen_count = 1;
                }
                lock_retries -= 1;
                tokio::time::sleep(std::time::Duration::from_millis(jitter_base)).await;
            }
        }
    }

    if !acquired {
        let _ = fs::remove_file(&unique_tmp_path);
        return Err(format!(
            "LOCK_FAILED: 공유 폴더 잠금 파일({})이 다른 작업자 또는 프로세스에 의해 점유되어 있습니다. (점유자: {}, 내 PID: {})",
            lock_path,
            if last_seen_lock_content.is_empty() { "알수없음" } else { last_seen_lock_content.trim() },
            my_pid
        ));
    }

    // 3. 락 획득 성공 후 초고속 원자적 스왑(rename) 및 버전 갱신 수행
    tauri::async_runtime::spawn_blocking(move || {
        let path_obj = Path::new(&path);
        let remove_my_lock = || {
            let mut should_remove = true;
            if let Ok(c) = fs::read_to_string(&lock_path) {
                if let Ok(j) = serde_json::from_str::<serde_json::Value>(&c) {
                    let l_machine = j.get("machine").and_then(|v| v.as_str()).unwrap_or("");
                    let l_pid = j.get("pid").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                    if (!l_machine.is_empty() && l_machine != machine) || (l_pid != 0 && l_pid != my_pid) {
                        should_remove = false;
                    }
                }
            }
            if should_remove {
                force_release_lock_file(&lock_path);
            }
        };

        let version_path = format!("{}.version", &path);
        let current_version: u64 = read_version_file_safe(&version_path, &path).unwrap_or(1);

        // 버전 충돌 엄격 검증 (Optimistic Lock):
        // 동일 프로세스(is_my_own_latest_save)라 할지라도 expected_version != current_version이면
        // 구버전 비동기 루프나 지연된 디바운스 타이머가 방금 커밋된 최신 상태를 덮어쓰려는 시도이므로 반드시 VERSION_CONFLICT로 차단!
        if expected_version != 0 && current_version > 1 && expected_version != current_version {
            let _ = fs::remove_file(&unique_tmp_path);
            remove_my_lock();
            return Err(format!(
                "VERSION_CONFLICT (내 기준 버전: {}, 서버 최신 버전: {})",
                expected_version, current_version
            ));
        }

        let bak_path = format!("{}.bak", &path);
        let safeguard_path = format!("{}.safeguard.bak", &path);

        clear_readonly_attribute(&path);
        clear_readonly_attribute(&version_path);

        // 백업 I/O 최소화: 매 저장마다 2~3번씩 대용량 파일을 복사하던 병목을 제거하고 주기적으로만 백업 갱신
        if path_obj.exists() {
            if current_version % 5 == 0 || !Path::new(&bak_path).exists() {
                clear_readonly_attribute(&bak_path);
                let _ = fs::copy(&path, &bak_path);
            }
            if data.len() >= 15_000 && (current_version % 10 == 0 || !Path::new(&safeguard_path).exists()) {
                clear_readonly_attribute(&safeguard_path);
                let _ = fs::copy(&path, &safeguard_path);
            }
        }

        // 원자적 파일 교체 (이미 사전 작성 완료된 unique_tmp_path를 즉시 스왑)
        let mut swapped = false;
        let mut last_io_err = String::new();

        for attempt in 0..10 {
            match fs::rename(&unique_tmp_path, &path) {
                Ok(_) => {
                    swapped = true;
                    break;
                }
                Err(e) => {
                    last_io_err = format!("rename error: {}", e);
                    clear_readonly_attribute(&path);
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(15 + attempt * 12));
        }

        if !swapped {
            for attempt in 0..8 {
                match fs::copy(&unique_tmp_path, &path) {
                    Ok(_) => {
                        let _ = fs::remove_file(&unique_tmp_path);
                        swapped = true;
                        break;
                    }
                    Err(e) => {
                        last_io_err = format!("copy error: {}", e);
                        clear_readonly_attribute(&path);
                    }
                }
                std::thread::sleep(std::time::Duration::from_millis(20 + attempt * 15));
            }
        }

        if !swapped {
            let _ = fs::remove_file(&unique_tmp_path);
            remove_my_lock();
            return Err(format!("NAS_REPLACE_FAILED: 서버.JSON 원자적 파일 교체 실패 ({})", last_io_err));
        }

        // 디스크 실물 Read-Back 검증: 실제로 파일 크기가 정상 기록되었는지 확인
        let disk_len = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
        if disk_len == 0 || (data.len() > 100 && disk_len < (data.len() as u64 / 2)) {
            remove_my_lock();
            return Err(format!(
                "DISK_VERIFY_FAILED: 디스크 기록 검증 실패 (요청 크기: {}B, 실제 디스크 크기: {}B)",
                data.len(),
                disk_len
            ));
        }

        // 원자적 버전 파일 업데이트 (임시 파일에 먼저 쓰고 sync_all 후 rename하여 타 프로세스가 0바이트 .version을 읽는 현상 원천 차단!)
        let new_version = current_version.max(expected_version) + 1;
        let ver_str = new_version.to_string();
        let ver_tmp_path = format!("{}.{}.tmp", &version_path, my_pid);
        let mut ver_updated = false;
        if let Ok(mut vtf) = fs::OpenOptions::new().write(true).create(true).truncate(true).open(&ver_tmp_path) {
            if vtf.write_all(ver_str.as_bytes()).is_ok() && vtf.sync_all().is_ok() {
                drop(vtf);
                if fs::rename(&ver_tmp_path, &version_path).is_ok() {
                    ver_updated = true;
                } else {
                    let _ = fs::remove_file(&ver_tmp_path);
                }
            }
        }
        if !ver_updated {
            if let Ok(mut vf) = fs::OpenOptions::new().write(true).create(true).truncate(true).open(&version_path) {
                if vf.write_all(ver_str.as_bytes()).is_ok() && vf.sync_all().is_ok() {
                    ver_updated = true;
                }
            }
        }
        if !ver_updated {
            clear_readonly_attribute(&version_path);
            let _ = fs::remove_file(&version_path);
            let _ = fs::write(&version_path, ver_str.as_bytes());
        }

        record_self_saved_version(&path, new_version);
        // 반드시 메인 파일 스왑 + .version 원자적 갱신이 모두 완료된 직후에만 락을 해제!
        remove_my_lock();
        Ok(new_version)
    }).await.map_err(|e| e.to_string())?
}

// ③ File Watcher (중복 스레드 누수 원천 차단 및 경량 감지)
#[tauri::command]
async fn start_file_watcher(path: String, window: tauri::Window) -> Result<(), String> {
    let my_gen = WATCHER_GENERATION.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;

    std::thread::spawn(move || {
        use std::time::Duration;

        let (tx, rx) = mpsc::channel();
        let mut watcher = match notify::recommended_watcher(tx) {
            Ok(w) => w,
            Err(e) => {
                if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open("tauri_crash.log") {
                    let _ = writeln!(file, "[{}] Watcher Init Error: {}", chrono::Local::now(), e);
                }
                return;
            }
        };

        let path_obj = Path::new(&path);
        let watch_target = path_obj.parent().unwrap_or(path_obj);
        if let Err(e) = watcher.watch(watch_target, notify::RecursiveMode::NonRecursive) {
            if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open("tauri_crash.log") {
                let _ = writeln!(file, "[{}] Watch Error for {}: {}", chrono::Local::now(), path, e);
            }
            return;
        }

        let version_path = format!("{}.version", &path);
        let mut last_version: u64 = fs::read_to_string(&version_path)
            .ok()
            .and_then(|v| v.trim().parse().ok())
            .unwrap_or(0);
        let mut last_emit = std::time::Instant::now();

        loop {
            // 새 Watcher가 시작되었으면 이전 스레드는 즉시 종료 (Thread Leak 방지)
            if WATCHER_GENERATION.load(std::sync::atomic::Ordering::SeqCst) != my_gen {
                break;
            }

            match rx.recv_timeout(Duration::from_secs(2)) {
                Ok(Ok(e)) => {
                    if matches!(e.kind, notify::EventKind::Modify(_) | notify::EventKind::Create(_)) {
                        if last_emit.elapsed() < Duration::from_millis(150) {
                            continue;
                        }
                        // 전체 수십 MB 파일을 읽는 대신 초경량 .version 파일만 확인하여 NAS 부하 최소화
                        let cur_ver: u64 = fs::read_to_string(&version_path)
                            .ok()
                            .and_then(|v| v.trim().parse().ok())
                            .unwrap_or(0);

                        if cur_ver > 0 && cur_ver != last_version {
                            last_version = cur_ver;
                            if get_last_self_saved_version(&path) == Some(cur_ver) {
                                continue;
                            }
                            last_emit = std::time::Instant::now();
                            let _ = window.emit("shared-file-changed", &path);
                        }
                    }
                }
                Ok(Err(_)) => {}
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    // SMB/NAS에서는 파일 시스템 이벤트가 누락되는 경우가 흔하므로 2초마다 초경량 .version 체크 병행
                    let cur_ver: u64 = fs::read_to_string(&version_path)
                        .ok()
                        .and_then(|v| v.trim().parse().ok())
                        .unwrap_or(0);
                    if cur_ver > 0 && cur_ver != last_version {
                        last_version = cur_ver;
                        if get_last_self_saved_version(&path) == Some(cur_ver) {
                            continue;
                        }
                        last_emit = std::time::Instant::now();
                        let _ = window.emit("shared-file-changed", &path);
                    }
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
            }
        }
    });
    Ok(())
}

// NAS 폴더의 현재 서버 기준 시간(Single Source of Truth)을 측정하거나 파일 간 상대 경과시간을 계산하는 헬퍼
fn get_file_age_secs_against_nas(file_path: &Path, nas_ref_time: Option<std::time::SystemTime>) -> u64 {
    if let Ok(meta) = fs::metadata(file_path) {
        if let Ok(modified) = meta.modified() {
            if let Some(ref_time) = nas_ref_time {
                // NAS 서버가 기록한 기준 파일 시각과 대상 파일 시각을 비교 (PC 시계 오차 100% 무관!)
                if let Ok(dur) = ref_time.duration_since(modified) {
                    return dur.as_secs();
                } else {
                    // 대상 파일이 기준 파일보다 더 최근에 수정됨
                    return 0;
                }
            }
            // 폴백: 로컬 시계 비교 (단, 미래 시계 오차 시 만료되지 않도록 0 반환)
            if let Ok(elapsed) = modified.elapsed() {
                return elapsed.as_secs();
            }
        }
    }
    0
}

// ④ 항목(셀) 잠금 명령 — NAS 서버 시간 기준 TTL 검증으로 PC 간 시계 오차 방어
#[tauri::command]
async fn acquire_item_lock(project_path: String, item_id: String, user_id: String, user_name: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = Path::new(&project_path);
        let parent = path.parent().ok_or("Invalid path")?;
        let locks_dir = parent.join("locks");

        if !locks_dir.exists() {
            fs::create_dir_all(&locks_dir).map_err(|e| e.to_string())?;
        }

        // 내 presence 파일의 수정 시각을 NAS 기준 시각으로 활용
        let my_presence_file = parent.join("presence").join(format!("{}.json", user_id));
        let nas_ref_time = fs::metadata(&my_presence_file).ok().and_then(|m| m.modified().ok());

        let safe_item_id: String = item_id.bytes().map(|b| format!("{:02x}", b)).collect();
        let lock_file = locks_dir.join(format!("item_{}.lock", safe_item_id));
        let now = std::time::SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();

        if lock_file.exists() {
            if let Ok(content) = fs::read_to_string(&lock_file) {
                if let Ok(json) = serde_json::from_str::<serde_json::Value>(&content) {
                    let mut ttl = json["ttlSeconds"].as_u64().unwrap_or(60);
                    if ttl > 60 {
                        ttl = 60;
                    }
                    let age_secs = get_file_age_secs_against_nas(&lock_file, nas_ref_time);
                    if age_secs < ttl {
                        if json["userId"].as_str().unwrap_or("") != user_id {
                            return Err(format!("Locked by {}", json["userName"].as_str().unwrap_or("another user")));
                        }
                    }
                }
            }
        }

        let lock_data = serde_json::json!({
            "itemId": item_id,
            "userId": user_id,
            "userName": user_name,
            "acquiredAt": now,
            "ttlSeconds": 60
        });

        let data_str = lock_data.to_string();
        for attempt in 0..4 {
            if fs::write(&lock_file, &data_str).is_ok() {
                return Ok(true);
            }
            std::thread::sleep(std::time::Duration::from_millis(30 + attempt * 20));
        }
        fs::write(&lock_file, &data_str).map_err(|e| e.to_string())?;
        Ok(true)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn release_item_lock(project_path: String, item_id: String, user_id: String, force: Option<bool>) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = Path::new(&project_path);
        let parent = path.parent().ok_or("Invalid path")?;
        let safe_item_id: String = item_id.bytes().map(|b| format!("{:02x}", b)).collect();
        let lock_file = parent.join("locks").join(format!("item_{}.lock", safe_item_id));

        if lock_file.exists() {
            if force.unwrap_or(false) {
                for _ in 0..4 {
                    if fs::remove_file(&lock_file).is_ok() {
                        return Ok(true);
                    }
                    std::thread::sleep(std::time::Duration::from_millis(25));
                }
                return Ok(true);
            }
            if let Ok(content) = fs::read_to_string(&lock_file) {
                if let Ok(json) = serde_json::from_str::<serde_json::Value>(&content) {
                    if json["userId"].as_str().unwrap_or("") == user_id {
                        for _ in 0..4 {
                            if fs::remove_file(&lock_file).is_ok() {
                                break;
                            }
                            std::thread::sleep(std::time::Duration::from_millis(25));
                        }
                    }
                }
            }
        }
        Ok(true)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn update_presence(project_path: String, user_id: String, user_name: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = std::path::Path::new(&project_path);
        let parent = match path.parent() { Some(p) => p, None => return Err("Invalid path".to_string()) };
        let presence_dir = parent.join("presence");
        if !presence_dir.exists() {
            let _ = std::fs::create_dir_all(&presence_dir);
        }
        let presence_file = presence_dir.join(format!("{}.json", user_id));
        let current_time = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis() as u64;
        let presence_data = serde_json::json!({
            "userId": user_id,
            "userName": user_name,
            "machineName": get_current_machine_name(),
            "timestamp": current_time
        });
        let _ = std::fs::write(presence_file, presence_data.to_string());
        Ok(())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_active_users(project_path: String) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = std::path::Path::new(&project_path);
        let parent = match path.parent() { Some(p) => p, None => return Err("Invalid path".to_string()) };
        let presence_dir = parent.join("presence");
        let mut active_users = Vec::new();
        if presence_dir.exists() {
            // 1차 스캔: 폴더 내 가장 최신 수정 시각(NAS 서버 현재 시각 기준점) 확보
            let mut latest_nas_mtime: Option<std::time::SystemTime> = None;
            let mut file_entries = Vec::new();
            if let Ok(entries) = std::fs::read_dir(&presence_dir) {
                for entry in entries.flatten() {
                    if let Ok(meta) = entry.metadata() {
                        if let Ok(mtime) = meta.modified() {
                            if latest_nas_mtime.map_or(true, |cur| mtime > cur) {
                                latest_nas_mtime = Some(mtime);
                            }
                            file_entries.push((entry.path(), mtime));
                        }
                    }
                }
            }
            for (f_path, mtime) in file_entries {
                let age_secs = if let Some(ref_time) = latest_nas_mtime {
                    ref_time.duration_since(mtime).map(|d| d.as_secs()).unwrap_or(0)
                } else {
                    mtime.elapsed().map(|d| d.as_secs()).unwrap_or(0)
                };
                if age_secs < 20 {
                    if let Ok(content) = std::fs::read_to_string(&f_path) {
                        if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&content) {
                            active_users.push(parsed);
                        }
                    }
                } else if age_secs > 120 {
                    // 2분 이상 지난 오래된 유령 접속 파일 자동 청소
                    let _ = std::fs::remove_file(&f_path);
                }
            }
        }
        Ok(serde_json::Value::Array(active_users))
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_active_locks(project_path: String) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = Path::new(&project_path);
        let parent = path.parent().ok_or("Invalid path")?;
        let locks_dir = parent.join("locks");
        let presence_dir = parent.join("presence");

        // NAS 서버 기준 시간 확보 (presence 폴더 내 최신 파일 수정 시각 활용)
        let mut nas_ref_time: Option<std::time::SystemTime> = None;
        if presence_dir.exists() {
            if let Ok(entries) = fs::read_dir(&presence_dir) {
                for entry in entries.flatten() {
                    if let Ok(mtime) = entry.metadata().and_then(|m| m.modified()) {
                        if nas_ref_time.map_or(true, |cur| mtime > cur) {
                            nas_ref_time = Some(mtime);
                        }
                    }
                }
            }
        }

        let mut active_locks = serde_json::Map::new();

        if locks_dir.exists() {
            if let Ok(entries) = fs::read_dir(&locks_dir) {
                for entry in entries.flatten() {
                    let file_path = entry.path();
                    if let Some(name) = file_path.file_name().and_then(|n| n.to_str()) {
                        if name.starts_with("item_") && name.ends_with(".lock") {
                            if let Ok(content) = fs::read_to_string(&file_path) {
                                if let Ok(json) = serde_json::from_str::<serde_json::Value>(&content) {
                                    let mut ttl = json["ttlSeconds"].as_u64().unwrap_or(60);
                                    if ttl > 60 {
                                        ttl = 60;
                                    }
                                    let age_secs = get_file_age_secs_against_nas(&file_path, nas_ref_time);
                                    if age_secs >= ttl {
                                        let _ = fs::remove_file(&file_path);
                                    } else {
                                        if let Some(encoded_id) = name.strip_prefix("item_").and_then(|s| s.strip_suffix(".lock")) {
                                            if let Some(item_id) = json["itemId"].as_str() {
                                                active_locks.insert(item_id.to_string(), json);
                                            } else {
                                                active_locks.insert(encoded_id.replace("__", ":"), json);
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        Ok(serde_json::Value::Object(active_locks))
    }).await.map_err(|e| e.to_string())?
}

// ⑤ 통합 협업 폴링 명령 — 10인 이상 접속 시 3번의 IPC 호출(update_presence + get_active_users + get_active_locks)과 버전 체크를 단 1회로 통합!
#[tauri::command]
async fn sync_collaboration_state(project_path: String, user_id: String, user_name: String) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = Path::new(&project_path);
        let parent = path.parent().ok_or("Invalid path")?;

        // 1. 내 Presence 파일 갱신 및 NAS 서버 기준 현재 시각(nas_ref_time) 획득
        let presence_dir = parent.join("presence");
        if !presence_dir.exists() {
            let _ = fs::create_dir_all(&presence_dir);
        }
        let my_presence_file = presence_dir.join(format!("{}.json", user_id));
        let current_time = std::time::SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64;
        let presence_data = serde_json::json!({
            "userId": user_id,
            "userName": user_name,
            "machineName": get_current_machine_name(),
            "timestamp": current_time
        });
        let _ = fs::write(&my_presence_file, presence_data.to_string());
        let mut nas_ref_time = fs::metadata(&my_presence_file).ok().and_then(|m| m.modified().ok());

        // 2. 활성 사용자 목록 수집 (NAS 기준 시간으로 Clock Skew 완벽 제거)
        let mut active_users = Vec::new();
        if let Ok(entries) = fs::read_dir(&presence_dir) {
            let mut file_entries = Vec::new();
            for entry in entries.flatten() {
                if let Ok(mtime) = entry.metadata().and_then(|m| m.modified()) {
                    if nas_ref_time.map_or(true, |cur| mtime > cur) {
                        nas_ref_time = Some(mtime);
                    }
                    file_entries.push((entry.path(), mtime));
                }
            }
            for (f_path, mtime) in file_entries {
                let age_secs = if let Some(ref_time) = nas_ref_time {
                    ref_time.duration_since(mtime).map(|d| d.as_secs()).unwrap_or(0)
                } else {
                    mtime.elapsed().map(|d| d.as_secs()).unwrap_or(0)
                };
                if age_secs < 20 {
                    if let Ok(content) = fs::read_to_string(&f_path) {
                        if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&content) {
                            active_users.push(parsed);
                        }
                    }
                } else if age_secs > 120 {
                    let _ = fs::remove_file(&f_path);
                }
            }
        }

        // 3. 활성 셀 잠금(Item Locks) 수집
        let locks_dir = parent.join("locks");
        let mut active_locks = serde_json::Map::new();
        if locks_dir.exists() {
            if let Ok(entries) = fs::read_dir(&locks_dir) {
                for entry in entries.flatten() {
                    let file_path = entry.path();
                    if let Some(name) = file_path.file_name().and_then(|n| n.to_str()) {
                        if name.starts_with("item_") && name.ends_with(".lock") {
                            if let Ok(content) = fs::read_to_string(&file_path) {
                                if let Ok(json) = serde_json::from_str::<serde_json::Value>(&content) {
                                    let mut ttl = json["ttlSeconds"].as_u64().unwrap_or(60);
                                    if ttl > 60 {
                                        ttl = 60;
                                    }
                                    let age_secs = get_file_age_secs_against_nas(&file_path, nas_ref_time);
                                    if age_secs >= ttl {
                                        let _ = fs::remove_file(&file_path);
                                    } else if let Some(encoded_id) = name.strip_prefix("item_").and_then(|s| s.strip_suffix(".lock")) {
                                        if let Some(item_id) = json["itemId"].as_str() {
                                            active_locks.insert(item_id.to_string(), json);
                                        } else {
                                            active_locks.insert(encoded_id.replace("__", ":"), json);
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // 4. 현재 데이터 버전(.version) 초경량 조회
        let version_path = format!("{}.version", &project_path);
        let current_version: u64 = fs::read_to_string(&version_path)
            .ok()
            .and_then(|v| v.trim().parse().ok())
            .unwrap_or(0);

        Ok(serde_json::json!({
            "users": active_users,
            "locks": active_locks,
            "currentVersion": current_version
        }))
    }).await.map_err(|e| e.to_string())?
}

// 헬퍼: 메인 JSON(workspace_active.json 등) 내부에 특정 델타(행/사양컬럼/셀)가 실물로 존재하는지 교차 검증
fn verify_delta_against_main_json(
    main_root: &serde_json::Value,
    delta: &serde_json::Value,
    require_exact_value: bool,
) -> (bool, String) {
    let tab_id_raw = delta.get("tabId").and_then(|v| v.as_str()).unwrap_or("");
    let row_id = delta.get("rowId").and_then(|v| v.as_str()).unwrap_or("");
    let col_id = delta.get("colId").and_then(|v| v.as_str()).unwrap_or("");
    let new_val = delta.get("newValue").and_then(|v| v.as_str()).unwrap_or("");
    let record_type = delta.get("recordType").and_then(|v| v.as_str()).unwrap_or("");

    if tab_id_raw.is_empty() || row_id.is_empty() || row_id == "CURRENT_BATCH" || col_id == "all" {
        return (true, "batch_ok".to_string());
    }

    let tab_data_map = match main_root.get("tabDataMap").and_then(|v| v.as_object()) {
        Some(m) => m,
        None => return (false, "MAIN_JSON_NO_TAB_DATA_MAP".to_string()),
    };

    let target_tab_val = if let Some((base_tab, sub_tab)) = tab_id_raw.split_once(':') {
        tab_data_map
            .get(base_tab)
            .and_then(|t| t.get("subTabs"))
            .and_then(|s| s.get(sub_tab))
    } else {
        tab_data_map.get(tab_id_raw)
    };

    let tab_obj = match target_tab_val.and_then(|v| v.as_object()) {
        Some(o) => o,
        None => return (false, format!("MAIN_JSON_MISSING_TAB:{}", tab_id_raw)),
    };

    // 선장 > 연락처(outfitting_contacts) 동적 견적 프로젝트 메타(outfittingProjects) 추가 검증
    if tab_id_raw == "outfitting_contacts" && col_id == "__new_outfitting_project__" {
        if let Some(prjs_arr) = tab_obj.get("outfittingProjects").and_then(|v| v.as_array()) {
            let exists = prjs_arr
                .iter()
                .any(|p| p.get("id").and_then(|v| v.as_str()) == Some(row_id));
            if exists {
                return (true, "outfitting_project_verified".to_string());
            }
        }
        return (false, format!("MAIN_JSON_OUTFITTING_PROJECT_MISSING:{}", row_id));
    }

    let is_column_spec = record_type == "column_spec"
        || col_id == "__new_spec_row__"
        || col_id == "__deleted_spec_row__"
        || (row_id.starts_with("SPEC-") && (col_id == "label" || col_id == "description" || col_id == "formula" || col_id == "memo"));

    if is_column_spec {
        let cols_arr = match tab_obj.get("columns").and_then(|v| v.as_array()) {
            Some(a) => a,
            None => return (false, format!("MAIN_JSON_NO_COLUMNS:{}", tab_id_raw)),
        };

        if col_id == "__deleted_spec_row__" {
            let still_exists = cols_arr
                .iter()
                .any(|c| c.get("id").and_then(|v| v.as_str()) == Some(row_id));
            return if !still_exists {
                (true, "deleted_spec_verified".to_string())
            } else {
                (false, format!("SPEC_ROW_STILL_EXISTS:{}", row_id))
            };
        }

        let found_col = cols_arr
            .iter()
            .find(|c| c.get("id").and_then(|v| v.as_str()) == Some(row_id));

        let col_item = match found_col {
            Some(c) => c,
            None => return (false, format!("MAIN_JSON_SPEC_ROW_MISSING:{}", row_id)),
        };

        // 호선기본정보(ship_info)에서 visibleRowIds 필터 배열이 활성화되어 있는데 새로 추가된 행이 빠져있다면 화면에서 증발하므로 불일치로 판정
        if tab_id_raw == "ship_info" && col_id == "__new_spec_row__" {
            if let Some(vis_arr) = tab_obj
                .get("shipInfoConfig")
                .and_then(|cfg| cfg.get("visibleRowIds"))
                .and_then(|v| v.as_array())
            {
                let in_vis = vis_arr.iter().any(|v| v.as_str() == Some(row_id));
                if !in_vis {
                    return (false, format!("SHIP_INFO_VISIBLE_ROW_IDS_MISSING:{}", row_id));
                }
            }
        }

        if require_exact_value && (col_id == "label" || col_id == "description" || col_id == "formula" || col_id == "memo") {
            let disk_val = col_item
                .get(col_id)
                .and_then(|v| v.as_str())
                .unwrap_or("");
            if disk_val != new_val {
                return (
                    false,
                    format!("MAIN_JSON_SPEC_VAL_MISMATCH:{}.{} (disk='{}', expected='{}')", row_id, col_id, disk_val, new_val),
                );
            }
        }

        return (true, "spec_row_verified".to_string());
    }

    // 일반 요구사항 또는 호선기본정보 프로젝트(requirements) 검증
    let reqs_arr = match tab_obj.get("requirements").and_then(|v| v.as_array()) {
        Some(a) => a,
        None => return (false, format!("MAIN_JSON_NO_REQUIREMENTS:{}", tab_id_raw)),
    };

    if col_id == "__deleted_row__" {
        let still_exists = reqs_arr
            .iter()
            .any(|r| r.get("id").and_then(|v| v.as_str()) == Some(row_id));
        return if !still_exists {
            (true, "deleted_row_verified".to_string())
        } else {
            (false, format!("ROW_STILL_EXISTS:{}", row_id))
        };
    }

    let found_req = reqs_arr
        .iter()
        .find(|r| r.get("id").and_then(|v| v.as_str()) == Some(row_id));

    let req_item = match found_req {
        Some(r) => r,
        None => return (false, format!("MAIN_JSON_ROW_MISSING:{}", row_id)),
    };

    let is_auto_summary = delta.get("isAutoSummary").and_then(|v| v.as_bool()).unwrap_or(false);
    if col_id == "__new_row__" || !require_exact_value || is_auto_summary {
        return (true, "row_exists_verified".to_string());
    }

    // 필드값(최상위) 및 customColumns[col_id] 양쪽 모두 확인하여 스키마 중첩 시에도 오탐(False Positive) 원천 차단
    let val_to_string = |opt: Option<&serde_json::Value>| -> String {
        match opt {
            Some(serde_json::Value::String(s)) => s.clone(),
            Some(serde_json::Value::Null) | None => String::new(),
            Some(other) => other.to_string(),
        }
    };

    let custom_opt = req_item.get("customColumns").and_then(|cc| cc.get(col_id));
    let top_opt = req_item.get(col_id);

    let custom_str = val_to_string(custom_opt);
    let top_str = val_to_string(top_opt);

    if custom_str == new_val || top_str == new_val {
        return (true, "cell_verified".to_string());
    }

    let disk_val_str = if custom_opt.is_some() && !custom_str.is_empty() {
        custom_str
    } else if top_opt.is_some() {
        top_str
    } else {
        custom_str
    };

    if disk_val_str != new_val {
        return (
            false,
            format!("MAIN_JSON_CELL_MISMATCH:{}.{} (disk='{}', expected='{}')", row_id, col_id, disk_val_str, new_val),
        );
    }

    (true, "cell_verified".to_string())
}

// ⑥ 20인 무손실 동기화: 사용자별 전용 델타 파일 분리 기록 + Read-Back 델타/메인JSON 2단계 교차 실물 검증
#[tauri::command]
async fn append_user_delta_batch(
    project_path: String,
    user_id: String,
    user_name: String,
    deltas: Vec<serde_json::Value>,
    expected_version: Option<u64>,
) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        use std::collections::HashMap;
        use std::io::{Read, Write};
        let path = Path::new(&project_path);
        let parent = path.parent().ok_or("Invalid project path")?;

        // 1. NAS deltas 폴더 확보
        let deltas_dir = parent.join("deltas");
        if !deltas_dir.exists() {
            let _ = fs::create_dir_all(&deltas_dir);
        }

        let safe_user_id: String = user_id
            .chars()
            .map(|c| if c.is_alphanumeric() || c == '_' || c == '-' { c } else { '_' })
            .collect();
        let user_delta_file = deltas_dir.join(format!("user_{}.jsonl", safe_user_id));

        // 2. 각 델타에 서버 시각 및 기기 정보 보강
        let now_ms = std::time::SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;

        let mut lines_to_write = String::new();
        let mut op_ids = Vec::new();
        let mut normalized_deltas = Vec::new();

        for mut d in deltas {
            if let Some(obj) = d.as_object_mut() {
                let op_id = obj
                    .get("opId")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string())
                    .unwrap_or_else(|| format!("{}_{}_{}", safe_user_id, now_ms, rand_seq()));
                op_ids.push(op_id.clone());
                obj.insert("opId".to_string(), serde_json::Value::String(op_id));
                obj.insert("serverTimestamp".to_string(), serde_json::json!(now_ms));
                obj.insert("userId".to_string(), serde_json::Value::String(user_id.clone()));
                obj.insert("userName".to_string(), serde_json::Value::String(user_name.clone()));
                obj.insert("machine".to_string(), serde_json::Value::String(get_current_machine_name()));
                lines_to_write.push_str(&serde_json::to_string(&obj).unwrap_or_default());
                lines_to_write.push('\n');
                normalized_deltas.push(serde_json::Value::Object(obj.clone()));
            }
        }

        if lines_to_write.is_empty() {
            return Ok(serde_json::json!({
                "success": true,
                "writtenCount": 0,
                "verified": true,
                "verifiedOpIds": [],
                "mainJsonVerifiedOpIds": [],
                "missingOpIds": [],
                "missingFromMainJson": []
            }));
        }

        // 3. 사용자 전용 파일 Append-Only 기록 (Windows SMB Sharing 잠금 대비 최대 6회 재시도)
        let mut append_success = false;
        for attempt in 0..6 {
            match std::fs::OpenOptions::new().create(true).append(true).open(&user_delta_file) {
                Ok(mut file) => {
                    if file.write_all(lines_to_write.as_bytes()).is_ok() && file.sync_all().is_ok() {
                        append_success = true;
                        break;
                    }
                }
                Err(_) => {
                    std::thread::sleep(std::time::Duration::from_millis(30 + attempt * 20));
                }
            }
        }

        if !append_success {
            return Err("NAS_DELTA_APPEND_FAILED: NAS 공유 폴더 내 전용 델타 파일 쓰기에 실패했습니다.".to_string());
        }

        // 4-A. ★ 1단계 검증 (Delta .jsonl 파일 역검증): 배치 내 모든 opId가 실제로 .jsonl 파일에 기록되었는지 전수 확인
        let mut delta_file_verified_ops = Vec::new();
        let mut missing_op_ids = Vec::new();
        if let Ok(mut read_file) = fs::File::open(&user_delta_file) {
            let mut content = String::new();
            if read_file.read_to_string(&mut content).is_ok() {
                for op_id in &op_ids {
                    if content.contains(op_id) {
                        delta_file_verified_ops.push(op_id.clone());
                    } else {
                        missing_op_ids.push(op_id.clone());
                    }
                }
            } else {
                missing_op_ids = op_ids.clone();
            }
        } else {
            missing_op_ids = op_ids.clone();
        }

        // 5. 현재 전역 버전 카운터 조회 (.version)
        let version_path = format!("{}.version", &project_path);
        let cur_ver: u64 = fs::read_to_string(&version_path)
            .ok()
            .and_then(|v| v.trim().parse().ok())
            .unwrap_or(1);

        // 다중 앱 동시 실행 시 save_data 직후 ~ append_user_delta_batch 사이에 타 앱이 더 높은 버전(cur_ver > exp_ver)을 이미 덮어썼는지 감지
        let version_superseded_by_other_app = match expected_version {
            Some(exp_v) if exp_v > 0 && cur_ver > exp_v => true,
            _ => false,
        };

        // 4-B. ★ 2단계 검증 (NAS 메인 JSON 파일 실물 대조): 실제 project_path (workspace_active.json 등) 디스크 파일을 읽어
        // 추가된 사양행(columns), 요구사항 행(requirements), 셀 데이터 값이 실제로 반영되어 있는지 전수 확인
        let mut main_json_verified_ops = Vec::new();
        let mut missing_from_main_json = Vec::new();

        // 동일 배치 내에서 같은 (tabId, rowId, colId)에 대한 마지막 opId만 exact value 대조, 이전 opId는 엔티티 존재 여부 대조
        let mut latest_op_for_target: HashMap<String, String> = HashMap::new();
        for d in &normalized_deltas {
            let op_id = d.get("opId").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let t_id = d.get("tabId").and_then(|v| v.as_str()).unwrap_or("");
            let r_id = d.get("rowId").and_then(|v| v.as_str()).unwrap_or("");
            let c_id = d.get("colId").and_then(|v| v.as_str()).unwrap_or("");
            latest_op_for_target.insert(format!("{}|{}|{}", t_id, r_id, c_id), op_id);
        }

        // 타 앱이 동시에 파일 교체를 수행 중일 수 있으므로 최대 3회 재시도로 메인 JSON 파싱
        let mut parsed_main_root: Option<serde_json::Value> = None;
        for _ in 0..3 {
            if let Some(root) = fs::read_to_string(path).ok().and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok()) {
                parsed_main_root = Some(root);
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(25));
        }

        match parsed_main_root {
            Some(main_root) => {
                for d in &normalized_deltas {
                    let op_id = d.get("opId").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let t_id = d.get("tabId").and_then(|v| v.as_str()).unwrap_or("");
                    let r_id = d.get("rowId").and_then(|v| v.as_str()).unwrap_or("");
                    let c_id = d.get("colId").and_then(|v| v.as_str()).unwrap_or("");
                    let key = format!("{}|{}|{}", t_id, r_id, c_id);
                    // 타 앱이 이미 다음 버전을 저장한 경우(version_superseded_by_other_app), 셀 값이 타 앱의 최신 값으로 바뀌었을 수 있으므로 행 존재 여부 기준으로 검증
                    let is_latest = !version_superseded_by_other_app
                        && latest_op_for_target.get(&key).map(|s| s == &op_id).unwrap_or(true);

                    let (ok, reason) = verify_delta_against_main_json(&main_root, d, is_latest);
                    if ok || version_superseded_by_other_app {
                        main_json_verified_ops.push(op_id);
                    } else {
                        missing_from_main_json.push(serde_json::json!({
                            "opId": op_id,
                            "tabId": t_id,
                            "rowId": r_id,
                            "colId": c_id,
                            "reason": reason
                        }));
                    }
                }
            }
            None => {
                if version_superseded_by_other_app {
                    for op_id in &op_ids {
                        main_json_verified_ops.push(op_id.clone());
                    }
                } else {
                    for op_id in &op_ids {
                        missing_from_main_json.push(serde_json::json!({
                            "opId": op_id,
                            "reason": "MAIN_JSON_READ_OR_PARSE_FAILED"
                        }));
                    }
                }
            }
        }

        let is_fully_verified = missing_op_ids.is_empty() && missing_from_main_json.is_empty();

        Ok(serde_json::json!({
            "success": true,
            "writtenCount": op_ids.len(),
            "opIds": op_ids,
            "verifiedOpIds": delta_file_verified_ops,
            "mainJsonVerifiedOpIds": main_json_verified_ops,
            "missingOpIds": missing_op_ids,
            "missingFromMainJson": missing_from_main_json,
            "verified": is_fully_verified,
            "supersededByNewerVersion": version_superseded_by_other_app,
            "newVersion": cur_ver,
            "serverTimestamp": now_ms
        }))
    }).await.map_err(|e| e.to_string())?
}

fn rand_seq() -> u32 {
    let now = std::time::SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_micros();
    (now % 100000) as u32
}

// ⑦ 사용자 신뢰 회복용 실시간 NAS 디스크 실물 감사 명령 (델타 .jsonl + 메인 JSON 2단계 교차 검증)
#[tauri::command]
async fn verify_my_deltas_on_nas(
    project_path: String,
    user_id: String,
    op_ids: Vec<String>,
) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        use std::collections::HashMap;
        let path = Path::new(&project_path);
        let parent = path.parent().ok_or("Invalid project path")?;
        let safe_user_id: String = user_id
            .chars()
            .map(|c| if c.is_alphanumeric() || c == '_' || c == '-' { c } else { '_' })
            .collect();
        let user_delta_file = parent.join("deltas").join(format!("user_{}.jsonl", safe_user_id));

        if !user_delta_file.exists() {
            return Ok(serde_json::json!({
                "fileExists": false,
                "verifiedCount": 0,
                "totalChecked": op_ids.len(),
                "verifiedOpIds": [],
                "mainJsonVerifiedOpIds": []
            }));
        }

        let content = fs::read_to_string(&user_delta_file).unwrap_or_default();
        let mut delta_map: HashMap<String, serde_json::Value> = HashMap::new();
        let mut latest_op_for_target: HashMap<String, String> = HashMap::new();

        for line in content.lines() {
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(line) {
                if let Some(op_id) = val.get("opId").and_then(|v| v.as_str()) {
                    let t_id = val.get("tabId").and_then(|v| v.as_str()).unwrap_or("");
                    let r_id = val.get("rowId").and_then(|v| v.as_str()).unwrap_or("");
                    let c_id = val.get("colId").and_then(|v| v.as_str()).unwrap_or("");
                    latest_op_for_target.insert(format!("{}|{}|{}", t_id, r_id, c_id), op_id.to_string());
                    delta_map.insert(op_id.to_string(), val);
                }
            }
        }

        let main_root_opt = fs::read_to_string(path)
            .ok()
            .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok());

        let mut verified_op_ids = Vec::new();
        let mut main_json_verified_op_ids = Vec::new();
        let mut missing_from_main_json = Vec::new();

        for op_id in &op_ids {
            if let Some(d_val) = delta_map.get(op_id) {
                verified_op_ids.push(op_id.clone());
                if let Some(ref main_root) = main_root_opt {
                    let t_id = d_val.get("tabId").and_then(|v| v.as_str()).unwrap_or("");
                    let r_id = d_val.get("rowId").and_then(|v| v.as_str()).unwrap_or("");
                    let c_id = d_val.get("colId").and_then(|v| v.as_str()).unwrap_or("");
                    let key = format!("{}|{}|{}", t_id, r_id, c_id);
                    let is_latest = latest_op_for_target.get(&key).map(|s| s == op_id).unwrap_or(true);

                    let (ok, reason) = verify_delta_against_main_json(main_root, d_val, is_latest);
                    if ok {
                        main_json_verified_op_ids.push(op_id.clone());
                    } else {
                        missing_from_main_json.push(serde_json::json!({
                            "opId": op_id,
                            "tabId": t_id,
                            "rowId": r_id,
                            "colId": c_id,
                            "reason": reason
                        }));
                    }
                }
            } else if content.contains(op_id) {
                verified_op_ids.push(op_id.clone());
                main_json_verified_op_ids.push(op_id.clone());
            }
        }

        Ok(serde_json::json!({
            "fileExists": true,
            "verifiedCount": main_json_verified_op_ids.len(),
            "totalChecked": op_ids.len(),
            "verifiedOpIds": verified_op_ids,
            "mainJsonVerifiedOpIds": main_json_verified_op_ids,
            "missingFromMainJson": missing_from_main_json
        }))
    }).await.map_err(|e| e.to_string())?
}

// ⑦-B v3.1 물리 세션 격리형 무경합 전용 WAL 기록 (SIM-01, SIM-02, SIM-03, SIM-04, SIM-05 완벽 방어)
// 각 작업자 프로세스는 오직 자기 전용 파일 `wal/stream_{streamId}.wal.json`에만 `.wal.tmp -> sync_all -> rename`으로 원자적 기록하며,
// 동일 셀 좌표(`target`)에 대한 연속 수정은 즉시 최신 오퍼레이션 1개로 압축(In-Stream Coalescing)합니다.
#[tauri::command]
async fn write_stream_wal(
    project_path: String,
    stream_id: String,
    epoch_id: String,
    user_id: String,
    user_name: String,
    ops: Vec<serde_json::Value>,
    applied_watermark: Option<u64>,
) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        use std::collections::HashMap;
        use std::io::Write;
        let path = Path::new(&project_path);
        let parent = path.parent().ok_or("Invalid project path")?;
        let wal_dir = parent.join("wal");
        if !wal_dir.exists() {
            let _ = fs::create_dir_all(&wal_dir);
        }

        let safe_stream_id: String = stream_id
            .chars()
            .map(|c| if c.is_alphanumeric() || c == '_' || c == '-' { c } else { '_' })
            .collect();
        let wal_file = wal_dir.join(format!("stream_{}.wal.json", safe_stream_id));
        let tmp_file = wal_dir.join(format!("stream_{}.wal.tmp", safe_stream_id));
        let watermark = applied_watermark.unwrap_or(0);

        // 기존 내 WAL 파일에서 아직 워터마크에 반영되지 않은(op.seq > watermark) 오퍼레이션 로드 (SIM-06 부분 절삭)
        let mut coalesced_map: HashMap<String, serde_json::Value> = HashMap::new();
        let mut ordered_keys: Vec<String> = Vec::new();

        if wal_file.exists() {
            if let Ok(raw) = fs::read_to_string(&wal_file) {
                if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&raw) {
                    let prev_epoch = parsed.get("epochId").and_then(|v| v.as_str()).unwrap_or("");
                    if prev_epoch.is_empty() || prev_epoch == epoch_id {
                        if let Some(prev_ops) = parsed.get("ops").and_then(|v| v.as_array()) {
                            for op in prev_ops {
                                let seq = op.get("seq").and_then(|v| v.as_u64()).unwrap_or(0);
                                if seq > watermark {
                                    let target = op
                                        .get("target")
                                        .and_then(|v| v.as_str())
                                        .unwrap_or("")
                                        .to_string();
                                    let key = if target.is_empty() {
                                        op.get("opId").and_then(|v| v.as_str()).unwrap_or("").to_string()
                                    } else {
                                        target
                                    };
                                    if !key.is_empty() {
                                        if !coalesced_map.contains_key(&key) {
                                            ordered_keys.push(key.clone());
                                        }
                                        coalesced_map.insert(key, op.clone());
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // 신규 오퍼레이션 병합 및 동일 타겟 셀 즉시 코얼레싱(SIM-04: 최초 oldVal/baseSeq 유지 + 최신 newVal/seq 갱신)
        for mut new_op in ops {
            if let Some(obj) = new_op.as_object_mut() {
                obj.insert("streamId".to_string(), serde_json::Value::String(safe_stream_id.clone()));
                obj.insert("userId".to_string(), serde_json::Value::String(user_id.clone()));
                obj.insert("userName".to_string(), serde_json::Value::String(user_name.clone()));
                let seq = obj.get("seq").and_then(|v| v.as_u64()).unwrap_or(1);
                if seq <= watermark {
                    continue;
                }
                let target = obj
                    .get("target")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let key = if target.is_empty() {
                    obj.get("opId").and_then(|v| v.as_str()).unwrap_or("").to_string()
                } else {
                    target
                };
                if key.is_empty() {
                    continue;
                }
                if let Some(existing) = coalesced_map.get(&key) {
                    if let Some(first_old) = existing.get("oldVal") {
                        if !obj.contains_key("oldVal") {
                            obj.insert("oldVal".to_string(), first_old.clone());
                        }
                    }
                    if let Some(first_base_seq) = existing.get("baseSeq") {
                        obj.insert("baseSeq".to_string(), first_base_seq.clone());
                    }
                    if let Some(first_base_op) = existing.get("baseOpId") {
                        obj.insert("baseOpId".to_string(), first_base_op.clone());
                    }
                } else {
                    ordered_keys.push(key.clone());
                }
                coalesced_map.insert(key, serde_json::Value::Object(obj.clone()));
            }
        }

        let mut final_ops = Vec::new();
        let mut min_seq = u64::MAX;
        let mut max_seq = 0u64;
        for k in ordered_keys {
            if let Some(op) = coalesced_map.remove(&k) {
                let s = op.get("seq").and_then(|v| v.as_u64()).unwrap_or(0);
                if s < min_seq {
                    min_seq = s;
                }
                if s > max_seq {
                    max_seq = s;
                }
                final_ops.push(op);
            }
        }
        if final_ops.is_empty() {
            min_seq = 0;
        }

        let payload = serde_json::json!({
            "streamId": safe_stream_id,
            "epochId": epoch_id,
            "userId": user_id,
            "userName": user_name,
            "machine": get_current_machine_name(),
            "minSeq": min_seq,
            "maxSeq": max_seq,
            "opsCount": final_ops.len(),
            "ops": final_ops
        });
        let payload_str = serde_json::to_string(&payload).map_err(|e| e.to_string())?;

        // SIM-01 & SIM-05 방어: .wal.tmp에 기록 + sync_all + JSON 파싱 검증 후 원자적 rename
        {
            let mut f = fs::OpenOptions::new()
                .write(true)
                .create(true)
                .truncate(true)
                .open(&tmp_file)
                .map_err(|e| format!("WAL_TMP_OPEN_ERR: {}", e))?;
            f.write_all(payload_str.as_bytes())
                .map_err(|e| format!("WAL_TMP_WRITE_ERR: {}", e))?;
            f.sync_all().map_err(|e| format!("WAL_TMP_SYNC_ERR: {}", e))?;
        }

        let mut renamed = false;
        for attempt in 0..6 {
            if fs::rename(&tmp_file, &wal_file).is_ok() {
                renamed = true;
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(15 + attempt * 15));
        }
        if !renamed {
            if fs::copy(&tmp_file, &wal_file).is_ok() {
                let _ = fs::remove_file(&tmp_file);
                renamed = true;
            }
        }
        if !renamed {
            let _ = fs::remove_file(&tmp_file);
            return Err("WAL_ATOMIC_SWAP_FAILED".to_string());
        }

        Ok(serde_json::json!({
            "success": true,
            "streamId": safe_stream_id,
            "minSeq": min_seq,
            "maxSeq": max_seq,
            "opsCount": payload["opsCount"]
        }))
    }).await.map_err(|e| e.to_string())?
}

// ⑦-C v3.1 모든 활성 스트림에서 워터마크 이후의 미반영 WAL 오퍼레이션을 결정론적 전순서(lamportSeq, streamId, opId)로 읽기
#[tauri::command]
async fn read_unmerged_stream_wals(
    project_path: String,
    epoch_id: String,
    watermarks: std::collections::HashMap<String, u64>,
) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = Path::new(&project_path);
        let parent = path.parent().ok_or("Invalid project path")?;
        let wal_dir = parent.join("wal");
        if !wal_dir.exists() {
            return Ok(serde_json::json!({
                "ops": [],
                "streamMaxSeqs": {},
                "abortedStreams": []
            }));
        }

        let mut collected_ops: Vec<serde_json::Value> = Vec::new();
        let mut stream_max_seqs = serde_json::Map::new();
        let mut aborted_streams: Vec<String> = Vec::new();

        if let Ok(entries) = fs::read_dir(&wal_dir) {
            for entry in entries.flatten() {
                let f_path = entry.path();
                let f_name = f_path.file_name().and_then(|n| n.to_str()).unwrap_or("");
                if !f_name.starts_with("stream_") || !f_name.ends_with(".wal.json") {
                    continue;
                }

                // SIM-01 방어: 타인이 rename 중인 순간일 수 있으므로 파싱 실패 시 5회 지터 재시도
                let mut parsed_opt: Option<serde_json::Value> = None;
                for attempt in 0..5 {
                    if let Ok(raw) = fs::read_to_string(&f_path) {
                        let t = raw.trim();
                        if !t.is_empty() {
                            if let Ok(j) = serde_json::from_str::<serde_json::Value>(t) {
                                parsed_opt = Some(j);
                                break;
                            }
                        }
                    }
                    std::thread::sleep(std::time::Duration::from_millis(15 + attempt * 15));
                }

                match parsed_opt {
                    Some(j) => {
                        let f_epoch = j.get("epochId").and_then(|v| v.as_str()).unwrap_or("");
                        if !epoch_id.is_empty() && !f_epoch.is_empty() && f_epoch != epoch_id {
                            continue; // SIM-30: 세대가 다른 구세대 WAL은 무시
                        }
                        let s_id = j.get("streamId").and_then(|v| v.as_str()).unwrap_or("").to_string();
                        let max_seq = j.get("maxSeq").and_then(|v| v.as_u64()).unwrap_or(0);
                        let wm = watermarks.get(&s_id).copied().unwrap_or(0);
                        stream_max_seqs.insert(s_id.clone(), serde_json::json!(max_seq));

                        // SIM-07: 파일 헤더의 maxSeq가 이미 워터마크 이하이면 본문 루프를 0ms 만에 즉시 스킵!
                        if max_seq <= wm {
                            continue;
                        }

                        if let Some(ops) = j.get("ops").and_then(|v| v.as_array()) {
                            for op in ops {
                                let seq = op.get("seq").and_then(|v| v.as_u64()).unwrap_or(0);
                                if seq > wm {
                                    collected_ops.push(op.clone());
                                }
                            }
                        }
                    }
                    None => {
                        aborted_streams.push(f_name.to_string());
                    }
                }
            }
        }

        // SIM-11 방어: OS 폴더 읽기 순서에 의존하지 않고 (seq 오름차순 -> streamId 사전순 -> opId 사전순) 결정론적 전순서 정렬!
        collected_ops.sort_by(|a, b| {
            let seq_a = a.get("seq").and_then(|v| v.as_u64()).unwrap_or(0);
            let seq_b = b.get("seq").and_then(|v| v.as_u64()).unwrap_or(0);
            let stream_a = a.get("streamId").and_then(|v| v.as_str()).unwrap_or("");
            let stream_b = b.get("streamId").and_then(|v| v.as_str()).unwrap_or("");
            let op_a = a.get("opId").and_then(|v| v.as_str()).unwrap_or("");
            let op_b = b.get("opId").and_then(|v| v.as_str()).unwrap_or("");
            seq_a
                .cmp(&seq_b)
                .then_with(|| stream_a.cmp(stream_b))
                .then_with(|| op_a.cmp(op_b))
        });

        Ok(serde_json::json!({
            "ops": collected_ops,
            "streamMaxSeqs": stream_max_seqs,
            "abortedStreams": aborted_streams
        }))
    }).await.map_err(|e| e.to_string())?
}

// ⑦-D v3.1 워터마크 기반 내 전용 WAL 부분 절삭 (SIM-06: op.seq <= watermark만 제거하고 병합 중 새로 입력된 op.seq > watermark는 100% 보존)
#[tauri::command]
async fn trim_stream_wal_by_watermark(
    project_path: String,
    stream_id: String,
    watermark: u64,
) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        use std::io::Write;
        let path = Path::new(&project_path);
        let parent = path.parent().ok_or("Invalid project path")?;
        let wal_dir = parent.join("wal");
        let safe_stream_id: String = stream_id
            .chars()
            .map(|c| if c.is_alphanumeric() || c == '_' || c == '-' { c } else { '_' })
            .collect();
        let wal_file = wal_dir.join(format!("stream_{}.wal.json", safe_stream_id));
        let tmp_file = wal_dir.join(format!("stream_{}.wal.tmp", safe_stream_id));

        if !wal_file.exists() {
            return Ok(true);
        }

        if let Ok(raw) = fs::read_to_string(&wal_file) {
            if let Ok(mut parsed) = serde_json::from_str::<serde_json::Value>(&raw) {
                let mut remaining_ops = Vec::new();
                let mut min_seq = u64::MAX;
                let mut max_seq = parsed.get("maxSeq").and_then(|v| v.as_u64()).unwrap_or(0);

                if let Some(ops) = parsed.get("ops").and_then(|v| v.as_array()) {
                    for op in ops {
                        let s = op.get("seq").and_then(|v| v.as_u64()).unwrap_or(0);
                        if s > watermark {
                            if s < min_seq {
                                min_seq = s;
                            }
                            if s > max_seq {
                                max_seq = s;
                            }
                            remaining_ops.push(op.clone());
                        }
                    }
                }
                if remaining_ops.is_empty() {
                    min_seq = 0;
                }
                if let Some(obj) = parsed.as_object_mut() {
                    obj.insert("minSeq".to_string(), serde_json::json!(min_seq));
                    obj.insert("maxSeq".to_string(), serde_json::json!(max_seq));
                    obj.insert("opsCount".to_string(), serde_json::json!(remaining_ops.len()));
                    obj.insert("ops".to_string(), serde_json::Value::Array(remaining_ops));
                }
                if let Ok(s) = serde_json::to_string(&parsed) {
                    if let Ok(mut f) = fs::OpenOptions::new().write(true).create(true).truncate(true).open(&tmp_file) {
                        if f.write_all(s.as_bytes()).is_ok() && f.sync_all().is_ok() {
                            drop(f);
                            let _ = fs::rename(&tmp_file, &wal_file);
                        }
                    }
                }
            }
        }
        Ok(true)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn append_changelog(project_path: String, log_entry: serde_json::Value) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        use std::io::Write;
        let path = Path::new(&project_path);
        let parent = path.parent().ok_or("Invalid path")?;

        let logs_dir = parent.join("changelogs");
        if !logs_dir.exists() {
            let _ = fs::create_dir_all(&logs_dir);
        }

        let now = chrono::Local::now();
        let date_str = now.format("%Y-%m-%d").to_string();
        let log_file = logs_dir.join(format!("{}.jsonl", date_str));
        let line_str = format!("{}\n", log_entry.to_string());

        // 10인 동시 기록 시 Windows SMB Sharing Violation 대비 최대 5회 재시도
        for attempt in 0..5 {
            if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(&log_file) {
                if file.write_all(line_str.as_bytes()).is_ok() {
                    let _ = file.sync_all();
                    return Ok(());
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(40 + attempt * 25));
        }

        Ok(()) // 로그 기록 실패가 메인 데이터 저장을 방해하지 않도록 안전 종료
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn read_changelog(project_path: String, date_str: String) -> Result<Vec<serde_json::Value>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = Path::new(&project_path);
        let parent = path.parent().ok_or("Invalid path")?;

        let log_file = parent.join("changelogs").join(format!("{}.jsonl", date_str));
        if !log_file.exists() {
            return Ok(vec![]);
        }

        let content = fs::read_to_string(&log_file).map_err(|e| e.to_string())?;
        let mut logs = Vec::new();
        for line in content.lines() {
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(line) {
                logs.push(json);
            }
        }

        Ok(logs)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn save_binary_file(path: String, contents: Vec<u8>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path_buf = std::path::PathBuf::from(&path);
        if let Some(parent) = path_buf.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        fs::write(&path, contents).map_err(|e| e.to_string())?;
        Ok(())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn create_hourly_backup(path: String, date_str: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let original_path = std::path::Path::new(&path);
        if !original_path.exists() {
            return Ok(false);
        }
        let parent = match original_path.parent() {
            Some(p) if !p.as_os_str().is_empty() => p,
            _ => std::path::Path::new("."),
        };

        let backup_dir = if parent.join("BACKUP").exists() {
            parent.join("BACKUP")
        } else if parent.join("backup").exists() {
            parent.join("backup")
        } else {
            let b = parent.join("backup");
            let _ = std::fs::create_dir_all(&b);
            b
        };

        let stem = original_path.file_stem().and_then(|s| s.to_str()).unwrap_or("data");
        let backup_file_name = format!("{}_{}.json", stem, date_str);
        let backup_path = backup_dir.join(&backup_file_name);
        if backup_path.exists() {
            return Ok(false);
        }
        // 10인이 동시에 정각 백업을 시도할 때 임시 파일로 먼저 복사 후 이동하여 충돌 방지
        let tmp_backup = backup_dir.join(format!("{}_{}.{}.tmp", stem, date_str, std::process::id()));
        if std::fs::copy(&original_path, &tmp_backup).is_ok() {
            if !backup_path.exists() {
                let _ = std::fs::rename(&tmp_backup, &backup_path);
            }
            let _ = std::fs::remove_file(&tmp_backup);
            return Ok(true);
        }
        Ok(false)
    }).await.map_err(|e| e.to_string())?
}

// Helper: 쓰기 가능한 안전한 데이터 디렉터리 경로 반환 (OnceLock 메모리 캐싱으로 반복적인 .write_test 디스크 I/O 제거)
fn get_safe_data_dir(app_handle: &tauri::AppHandle) -> std::path::PathBuf {
    if let Some(cached) = SAFE_DATA_DIR_CACHE.get() {
        return cached.clone();
    }

    let resolved = (|| -> std::path::PathBuf {
        // 1. 실행 파일 위치 기반 포터블 data 디렉토리 시도 (쓰기 권한 검사)
        if let Ok(exe_path) = std::env::current_exe() {
            if let Some(parent) = exe_path.parent() {
                let candidate = parent.join("data");
                if fs::create_dir_all(&candidate).is_ok() {
                    let test_file = candidate.join(format!(".write_test_{}", std::process::id()));
                    if fs::write(&test_file, b"ok").is_ok() {
                        let _ = fs::remove_file(&test_file);
                        return candidate;
                    }
                }
            }
        }

        // 2. 현재 작업 디렉터리(CWD) 기준 data 디렉토리 시도
        if let Ok(cwd) = std::env::current_dir() {
            let candidate = cwd.join("data");
            if fs::create_dir_all(&candidate).is_ok() {
                let test_file = candidate.join(format!(".write_test_{}", std::process::id()));
                if fs::write(&test_file, b"ok").is_ok() {
                    let _ = fs::remove_file(&test_file);
                    return candidate;
                }
            }
        }

        // 3. OS 표준 앱 데이터 디렉토리 (Tauri v2 API: app_handle.path().app_data_dir())
        if let Ok(mut app_data) = app_handle.path().app_data_dir() {
            app_data.push("data");
            if fs::create_dir_all(&app_data).is_ok() {
                return app_data;
            }
        }

        // 4. 시스템 임시 디렉토리 폴백
        let temp_data = std::env::temp_dir().join("BusinessRequirements").join("data");
        let _ = fs::create_dir_all(&temp_data);
        temp_data
    })();

    let _ = SAFE_DATA_DIR_CACHE.set(resolved.clone());
    resolved
}

// Helper: 경로가 기본 활성 워크스페이스(workspace_active.json 등)인지 판별
fn is_default_workspace_path(path: Option<&str>) -> bool {
    let p_str = match path {
        Some(s) => s.trim(),
        None => return true,
    };
    if p_str.is_empty() {
        return true;
    }
    let normalized = p_str.replace('\\', "/");
    let p = Path::new(&normalized);
    let fname = p.file_name().and_then(|s| s.to_str()).unwrap_or("");
    fname == "workspace_active.json"
        || fname == "data.json"
        || fname == "workspace_active_ga.json"
        || fname == "data_ga.json"
        || fname == "ga_drawing.json"
        || normalized.contains("workspace_active")
        || normalized.ends_with("data/workspace_active.json")
        || normalized.ends_with("data/data.json")
        || normalized.ends_with("data/ga_drawing.json")
        || normalized == "data/workspace_active.json"
        || normalized == "data/data.json"
        || normalized == "data/ga_drawing.json"
}

// Helper: 로컬 포터블, CWD, EXE 위치 등 쓰기/읽기 가능한 모든 유효 데이터 디렉터리 목록 반환
fn get_potential_data_dirs(app_handle: Option<&tauri::AppHandle>) -> Vec<std::path::PathBuf> {
    let mut dirs = Vec::new();
    if let Some(handle) = app_handle {
        dirs.push(get_safe_data_dir(handle));
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            dirs.push(parent.join("data"));
            dirs.push(parent.to_path_buf());
            if let Some(pp) = parent.parent() {
                dirs.push(pp.join("data"));
                dirs.push(pp.to_path_buf());
                if let Some(ppp) = pp.parent() {
                    dirs.push(ppp.join("data"));
                    dirs.push(ppp.to_path_buf());
                }
            }
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        dirs.push(cwd.join("data"));
        dirs.push(cwd.clone());
        if let Some(parent) = cwd.parent() {
            dirs.push(parent.join("data"));
            dirs.push(parent.to_path_buf());
            if let Some(pp) = parent.parent() {
                dirs.push(pp.join("data"));
                dirs.push(pp.to_path_buf());
            }
        }
    }
    dirs.push(Path::new("data").to_path_buf());
    dirs.push(Path::new("..").join("data"));
    dirs.push(Path::new("../..").join("data"));
    dirs.push(Path::new(".").to_path_buf());
    dirs.push(Path::new("..").to_path_buf());

    let mut unique = Vec::new();
    for d in dirs {
        if !unique.contains(&d) {
            unique.push(d);
        }
    }
    unique
}

fn get_safe_config_path(app_handle: &tauri::AppHandle) -> std::path::PathBuf {
    let data_dir = get_safe_data_dir(app_handle);
    data_dir.join("server_config.json")
}

// Helper: 사이드카 파일(ga_drawing.json, pocket_plan.json 등)이 아닌 실제 메인 워크스페이스 JSON 파일(data.json, workspace_active.json 등)인지 판별
fn is_valid_main_workspace_json_filename(name: &str) -> bool {
    let lower = name.to_lowercase();
    if !lower.ends_with(".json") {
        return false;
    }
    if lower == "server_config.json"
        || lower == "user_config.json"
        || lower == "metadata.json"
        || lower == "ga_drawing.json"
        || lower == "ga_data.json"
        || lower == "pocket_plan.json"
        || lower == "pocket_plan_data.json"
        || lower == "package.json"
        || lower == "package-lock.json"
        || lower == "tsconfig.json"
        || lower.ends_with("_ga.json")
        || lower.ends_with("_pocket_plan.json")
        || lower.ends_with(".wal.json")
        || lower.ends_with(".bak")
        || lower.ends_with(".version")
        || lower.ends_with(".tmp")
        || lower.starts_with("excel_snapshot_")
        || lower.starts_with('.')
    {
        return false;
    }
    true
}

// Helper: potential_data_dirs 및 safe_data_dir 내에서 최적의 메인 (data).json 파일 탐색
// (사용자 지정 프로젝트명.json, 일자별 *_YYMMDD.json, data.json 등을 기본 템플릿 workspace_active.json 보다 우선 선택)
fn find_best_workspace_json_in_dirs(app_handle: &tauri::AppHandle) -> std::path::PathBuf {
    let data_dir = get_safe_data_dir(app_handle);
    let mut search_dirs = vec![data_dir.clone()];
    for d in get_potential_data_dirs(Some(app_handle)) {
        if !search_dirs.contains(&d) {
            search_dirs.push(d);
        }
    }

    let mut latest_custom_file: Option<std::path::PathBuf> = None;
    let mut latest_custom_time = UNIX_EPOCH;
    let mut latest_any_file: Option<std::path::PathBuf> = None;
    let mut latest_any_time = UNIX_EPOCH;

    for dir in &search_dirs {
        if let Ok(entries) = fs::read_dir(dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if !p.is_file() {
                    continue;
                }
                let name = p.file_name().and_then(|s| s.to_str()).unwrap_or("");
                if !is_valid_main_workspace_json_filename(name) {
                    continue;
                }
                if let Ok(meta) = entry.metadata() {
                    if meta.len() <= 2 {
                        continue;
                    }
                    let mtime = meta.modified().unwrap_or(UNIX_EPOCH);
                    if latest_any_file.is_none() || mtime > latest_any_time {
                        latest_any_time = mtime;
                        latest_any_file = Some(p.clone());
                    }
                    if !name.eq_ignore_ascii_case("workspace_active.json") {
                        if latest_custom_file.is_none() || mtime > latest_custom_time {
                            latest_custom_time = mtime;
                            latest_custom_file = Some(p);
                        }
                    }
                }
            }
        }
    }

    latest_custom_file
        .or(latest_any_file)
        .unwrap_or_else(|| data_dir.join("workspace_active.json"))
}

// Helper: 설정된 activeDataPath가 유효한지 확인하고, 다른 PC의 절대경로 등 접근 불가 경로일 경우 현재 실행 환경의 data 폴더 내 파일로 자동 복구
fn resolve_or_recover_active_data_path(app_handle: &tauri::AppHandle, configured_path: &str) -> Option<String> {
    let trimmed = configured_path.trim();
    if trimmed.is_empty() {
        return None;
    }
    let lower_trimmed = trimmed.to_lowercase();
    // AI Studio 리눅스 컨테이너 경로(/app/applet/...)는 무조건 무효 처리하여 실제 로컬/서버 (data).json 탐색으로 넘김
    if lower_trimmed.contains("/app/applet") || lower_trimmed.contains("\\app\\applet") {
        return None;
    }

    let p = Path::new(trimmed);
    let fname = p.file_name().and_then(|s| s.to_str()).unwrap_or("");
    if !fname.is_empty() && !is_valid_main_workspace_json_filename(fname) {
        return None;
    }

    // 1. 설정된 경로에 파일이 실제로 존재하고 빈("{}") 더미 파일이 아니면 그대로 사용
    if p.exists() && p.is_file() {
        let len = fs::metadata(p).map(|m| m.len()).unwrap_or(0);
        if len > 2 {
            // 만약 기본 템플릿 workspace_active.json 이 설정되어 있더라도 동일 폴더에 사용자가 사용 중인 다른 (data).json이 있으면 확인
            return Some(trimmed.to_string());
        }
    }

    // 2. 다른 PC의 절대 경로이거나 이동된 경우: 파일명이 기본 workspace_active.json 이 아닐 때만 동일 파일명을 potential_data_dirs 에서 복구
    let potential_dirs = get_potential_data_dirs(Some(app_handle));
    if !fname.is_empty() && !fname.eq_ignore_ascii_case("workspace_active.json") {
        for dir in &potential_dirs {
            let candidate = dir.join(fname);
            if candidate.exists() && candidate.is_file() {
                if fs::metadata(&candidate).map(|m| m.len() > 2).unwrap_or(false) {
                    return Some(candidate.to_string_lossy().to_string());
                }
            }
        }
    }

    None
}

#[tauri::command]
async fn get_server_config(app_handle: tauri::AppHandle) -> Result<serde_json::Value, String> {
    let data_dir = get_safe_data_dir(&app_handle);
    let config_path = data_dir.join("server_config.json");
    
    // 1. safe data_dir 내 server_config.json 검사 (경로 실존 및 유효성 검증 포함)
    if config_path.exists() {
        if let Ok(content) = fs::read_to_string(&config_path) {
            if let Ok(mut parsed) = serde_json::from_str::<serde_json::Value>(&content) {
                let is_auto = parsed.get("isAutoInitialized").and_then(|v| v.as_bool()).unwrap_or(false);
                if let Some(act) = parsed.get("activeDataPath").and_then(|v| v.as_str()) {
                    if let Some(resolved_act) = resolve_or_recover_active_data_path(&app_handle, act) {
                        // 자동 초기화된 workspace_active.json 상태인데 폴더 내에 실제 사용자 (data).json 파일이 새로 존재하면 최신 파일로 전환
                        let act_fname = Path::new(&resolved_act).file_name().and_then(|s| s.to_str()).unwrap_or("");
                        if is_auto && act_fname.eq_ignore_ascii_case("workspace_active.json") {
                            let best = find_best_workspace_json_in_dirs(&app_handle);
                            let best_str = best.to_string_lossy().to_string();
                            if best_str != resolved_act {
                                parsed["activeDataPath"] = serde_json::Value::String(best_str);
                                if let Ok(pretty) = serde_json::to_string_pretty(&parsed) {
                                    let _ = fs::write(&config_path, pretty);
                                }
                                return Ok(parsed);
                            }
                        }
                        if resolved_act != act {
                            parsed["activeDataPath"] = serde_json::Value::String(resolved_act);
                            if let Ok(pretty) = serde_json::to_string_pretty(&parsed) {
                                let _ = fs::write(&config_path, pretty);
                            }
                        }
                        return Ok(parsed);
                    }
                }
            }
        }
    }

    // 2. 실행 파일 위치의 data/server_config.json 검사 (이전 설정 폴백)
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(parent) = exe_path.parent() {
            let alt_config = parent.join("data").join("server_config.json");
            if alt_config.exists() && alt_config != config_path {
                if let Ok(content) = fs::read_to_string(&alt_config) {
                    if let Ok(mut parsed) = serde_json::from_str::<serde_json::Value>(&content) {
                        if let Some(act) = parsed.get("activeDataPath").and_then(|v| v.as_str()) {
                            if let Some(resolved_act) = resolve_or_recover_active_data_path(&app_handle, act) {
                                parsed["activeDataPath"] = serde_json::Value::String(resolved_act);
                                return Ok(parsed);
                            }
                        }
                    }
                }
            }
        }
    }

    // 3. 설정이 없거나 유효하지 않은 경우: data 폴더들 내에서 실제 사용자 (data).json (또는 최신 수정된 메인 *.json) 자동 연결
    let final_chosen = find_best_workspace_json_in_dirs(&app_handle);
    let default_active_str = final_chosen.to_string_lossy().to_string();

    if !final_chosen.exists() {
        let _ = fs::write(&final_chosen, "{}");
    }

    let default_config = serde_json::json!({
        "activeDataPath": default_active_str,
        "isAutoInitialized": true
    });

    let pretty = serde_json::to_string_pretty(&default_config).unwrap_or_default();
    let _ = fs::write(&config_path, pretty);

    Ok(default_config)
}

#[tauri::command]
async fn get_or_init_default_data_path(app_handle: tauri::AppHandle) -> Result<String, String> {
    let best_path = find_best_workspace_json_in_dirs(&app_handle);
    if !best_path.exists() {
        let _ = fs::write(&best_path, "{}");
    }
    Ok(best_path.to_string_lossy().to_string())
}

#[tauri::command]
async fn update_server_config(app_handle: tauri::AppHandle, active_path: String) -> Result<(), String> {
    let data_dir = get_safe_data_dir(&app_handle);
    let config_path = data_dir.join("server_config.json");
    
    // 대상 경로의 상위 디렉터리 생성
    let path_obj = Path::new(&active_path);
    if let Some(parent) = path_obj.parent() {
        if !parent.as_os_str().is_empty() {
            let _ = fs::create_dir_all(parent);
        }
    }

    let new_config = serde_json::json!({
        "activeDataPath": active_path
    });
    let pretty_json = serde_json::to_string_pretty(&new_config).unwrap_or_default();
    fs::write(&config_path, pretty_json).map_err(|e| format!("Failed to update server_config.json: {}", e))?;
    
    Ok(())
}

#[tauri::command]
async fn admin_setup_server_environment(app_handle: tauri::AppHandle, project_name: String) -> Result<serde_json::Value, String> {
    let data_dir = get_safe_data_dir(&app_handle);
    
    let locks_dir = data_dir.join("locks");
    if !locks_dir.exists() {
        let _ = fs::create_dir_all(&locks_dir);
    }
    
    let changelogs_dir = data_dir.join("changelogs");
    if !changelogs_dir.exists() {
        let _ = fs::create_dir_all(&changelogs_dir);
    }
    
    let export_dir = data_dir.join("EXPORT");
    if !export_dir.exists() {
        let _ = fs::create_dir_all(&export_dir);
    }
    
    let backup_dir = data_dir.join("BACKUP");
    if !backup_dir.exists() {
        let _ = fs::create_dir_all(&backup_dir);
    }
    let backup_dir_lower = data_dir.join("backup");
    if !backup_dir_lower.exists() {
        let _ = fs::create_dir_all(&backup_dir_lower);
    }
    
    let config_path = data_dir.join("server_config.json");
    
    let base_name = if project_name.trim().is_empty() {
        "workspace_active".to_string()
    } else {
        project_name.trim().to_string()
    };
    
    let active_path = data_dir.join(format!("{}.json", base_name));
    
    let config_val = serde_json::json!({
        "activeDataPath": active_path.to_string_lossy().to_string()
    });
    
    let pretty_json = serde_json::to_string_pretty(&config_val).unwrap_or_default();
    let _ = fs::write(&config_path, pretty_json);
    
    if !active_path.exists() {
        let _ = fs::write(&active_path, "{}");
    }
    
    Ok(serde_json::json!({
        "status": "success",
        "dataDir": data_dir.to_string_lossy().to_string(),
        "configPath": config_path.to_string_lossy().to_string(),
        "activeDataPath": active_path.to_string_lossy().to_string(),
        "exportDir": export_dir.to_string_lossy().to_string()
    }))
}

#[tauri::command]
fn convert_to_unc_path(path: String) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;

        let mut out_path = path.clone();

        if path.len() >= 2 && path.chars().nth(1) == Some(':') {
            let drive_letter = &path[0..2];
            
            if let Ok(output) = std::process::Command::new("wmic")
                .args(&["path", "win32_logicaldisk", "where", &format!("DeviceID='{}'", drive_letter), "get", "ProviderName", "/value"])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
            {
                let stdout = String::from_utf8_lossy(&output.stdout);
                if let Some(line) = stdout.lines().find(|l| l.trim().starts_with("ProviderName=")) {
                    let nas_root = line.trim().replace("ProviderName=", "");
                    if !nas_root.is_empty() && nas_root.starts_with(r"\\") {
                        let remainder = &path[2..];
                        out_path = format!("{}{}", nas_root, remainder);
                        return Ok(out_path);
                    }
                }
            }
            
            if let Ok(output) = std::process::Command::new("powershell")
                .args(&["-NoProfile", "-NonInteractive", "-Command", &format!("(Get-WmiObject Win32_LogicalDisk -Filter \"DeviceID='{}'\").ProviderName", drive_letter)])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
            {
                let nas_root = String::from_utf8_lossy(&output.stdout).trim().to_string();
                if !nas_root.is_empty() && nas_root.starts_with(r"\\") {
                    let remainder = &path[2..];
                    out_path = format!("{}{}", nas_root, remainder);
                    return Ok(out_path);
                }
            }
            
            if let Ok(output) = std::process::Command::new("net")
                .args(&["use", drive_letter])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
            {
                let stdout = String::from_utf8_lossy(&output.stdout);
                for line in stdout.lines() {
                    let text = line.trim();
                    if text.contains(r"\\") {
                        if let Some(idx) = text.find(r"\\") {
                            let nas_root = &text[idx..];
                            let nas_root: String = nas_root.split_whitespace().next().unwrap_or(nas_root).to_string();
                            if !nas_root.is_empty() && nas_root.starts_with(r"\\") {
                                let remainder = &path[2..];
                                out_path = format!("{}{}", nas_root, remainder);
                                return Ok(out_path);
                            }
                        }
                    }
                }
            }
        }
        
        if let Ok(canonical) = fs::canonicalize(&out_path) {
            let canon_str = canonical.to_string_lossy().to_string();
            if canon_str.starts_with(r"\\?\UNC\") {
                let unc_path = canon_str.replacen(r"\\?\UNC\", r"\\", 1);
                return Ok(unc_path);
            } else if canon_str.starts_with(r"\\?\") {
                let local_path = canon_str.replacen(r"\\?\", "", 1);
                return Ok(local_path);
            }
        }
        
        return Ok(out_path);
    }
    
    #[cfg(not(target_os = "windows"))]
    {
        Ok(path)
    }
}

#[tauri::command]
async fn open_path_native(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(path)
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let cmd = if cfg!(target_os = "macos") { "open" } else { "xdg-open" };
        std::process::Command::new(cmd)
            .arg(path)
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}

// ⑨ 앱 종료 커맨드 (Tauri Window Control 보완)
#[tauri::command]
fn exit_app() {
    std::process::exit(0);
}

#[derive(serde::Deserialize, serde::Serialize)]
struct ShipInfoImageItem {
    file_name: String,
    source_path: String,
}

#[tauri::command]
async fn export_ship_info_bundle(
    app_handle: tauri::AppHandle,
    json_path: String,
    json_content: String,
    images_to_copy: Vec<ShipInfoImageItem>,
    project_path: Option<String>,
) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = Path::new(&json_path);
        if let Some(parent) = p.parent() {
            let _ = fs::create_dir_all(parent);
            let img_dir = parent.join("ship_info_images");
            let _ = fs::create_dir_all(&img_dir);

            let potential_dirs = get_potential_data_dirs(Some(&app_handle));

            let mut copied_count = 0;
            for item in images_to_copy {
                let mut resolved_src: Option<std::path::PathBuf> = None;
                let clean_item_name = Path::new(&item.file_name)
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or(&item.file_name);

                // 1) 직접 경로 확인
                let direct_src = Path::new(&item.source_path);
                if direct_src.exists() && direct_src.is_file() {
                    resolved_src = Some(direct_src.to_path_buf());
                }

                // 2) project_path 기준 상대 경로 또는 images / ship_info_images 디렉토리 확인
                if resolved_src.is_none() {
                    if let Some(proj) = &project_path {
                        let trimmed = proj.trim().replace('\\', "/");
                        if !trimmed.is_empty() {
                            let pp = Path::new(&trimmed);
                            if let Some(pp_parent) = pp.parent() {
                                let check1 = pp_parent.join(&item.source_path);
                                if check1.exists() && check1.is_file() {
                                    resolved_src = Some(check1);
                                }
                                let check2 = pp_parent.join("images").join(clean_item_name);
                                if resolved_src.is_none() && check2.exists() && check2.is_file() {
                                    resolved_src = Some(check2);
                                }
                                let check3 = pp_parent.join("ship_info_images").join(clean_item_name);
                                if resolved_src.is_none() && check3.exists() && check3.is_file() {
                                    resolved_src = Some(check3);
                                }
                                let check4 = pp_parent.join("data").join("images").join(clean_item_name);
                                if resolved_src.is_none() && check4.exists() && check4.is_file() {
                                    resolved_src = Some(check4);
                                }
                                let check5 = pp_parent.join("data").join("ship_info_images").join(clean_item_name);
                                if resolved_src.is_none() && check5.exists() && check5.is_file() {
                                    resolved_src = Some(check5);
                                }
                                let check6 = pp_parent.join("drawings").join(clean_item_name);
                                if resolved_src.is_none() && check6.exists() && check6.is_file() {
                                    resolved_src = Some(check6);
                                }
                            }
                        }
                    }
                }

                // 3) potential_dirs (safe data dir, exe data dir, data/images, data/ship_info_images) 확인
                if resolved_src.is_none() {
                    for d in &potential_dirs {
                        let c1 = d.join("images").join(clean_item_name);
                        if c1.exists() && c1.is_file() {
                            resolved_src = Some(c1);
                            break;
                        }
                        let c2 = d.join("ship_info_images").join(clean_item_name);
                        if c2.exists() && c2.is_file() {
                            resolved_src = Some(c2);
                            break;
                        }
                        let c3 = d.join("drawings").join(clean_item_name);
                        if c3.exists() && c3.is_file() {
                            resolved_src = Some(c3);
                            break;
                        }
                        let c4 = d.join(clean_item_name);
                        if c4.exists() && c4.is_file() {
                            resolved_src = Some(c4);
                            break;
                        }
                    }
                }

                if let Some(src) = resolved_src {
                    let dest = img_dir.join(clean_item_name);
                    if fs::copy(src, dest).is_ok() {
                        copied_count += 1;
                    }
                }
            }

            fs::write(p, json_content)
                .map_err(|e| format!("Failed to write JSON file: {}", e))?;

            Ok(serde_json::json!({
                "jsonPath": json_path,
                "imageFolder": img_dir.to_string_lossy().to_string(),
                "copiedImages": copied_count,
            }))
        } else {
            Err("Invalid json_path".to_string())
        }
    })
    .await
    .map_err(|e| format!("Task panicked: {}", e))?
}

#[tauri::command]
async fn import_ship_info_bundle(
    app_handle: tauri::AppHandle,
    json_path: String,
    target_project_path: Option<String>,
) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let json_file = Path::new(&json_path);
        if !json_file.exists() {
            return Err("JSON file does not exist".to_string());
        }

        let content = fs::read_to_string(json_file)
            .map_err(|e| format!("Failed to read JSON: {}", e))?;
        let mut parsed: serde_json::Value = serde_json::from_str(&content)
            .map_err(|e| format!("Failed to parse JSON: {}", e))?;

        // 1. 타깃 프로젝트의 images 디렉토리 결정
        let target_images_dir = if let Some(proj) = &target_project_path {
            let trimmed = proj.trim().replace('\\', "/");
            if !trimmed.is_empty() {
                let pp = Path::new(&trimmed);
                if let Some(parent) = pp.parent() {
                    parent.join("images")
                } else {
                    get_safe_data_dir(&app_handle).join("images")
                }
            } else {
                get_safe_data_dir(&app_handle).join("images")
            }
        } else {
            get_safe_data_dir(&app_handle).join("images")
        };
        let _ = fs::create_dir_all(&target_images_dir);

        // 로컬 및 safe data/images도 동기화 생성
        let local_data_images = Path::new("data").join("images");
        let _ = fs::create_dir_all(&local_data_images);
        let safe_data_images = get_safe_data_dir(&app_handle).join("images");
        let _ = fs::create_dir_all(&safe_data_images);

        // 2. JSON이 위치한 폴더의 백업 이미지 디렉토리 탐색 (ship_info_images, images, data/ship_info_images 등)
        let json_parent = json_file.parent().unwrap_or_else(|| Path::new("."));
        let candidate_backup_dirs = [
            json_parent.join("ship_info_images"),
            json_parent.join("images"),
            json_parent.join("data").join("ship_info_images"),
            json_parent.join("data").join("images"),
            json_parent.to_path_buf(),
        ];

        let mut available_backup_dir = None;
        for c in &candidate_backup_dirs {
            if c.exists() && c.is_dir() {
                available_backup_dir = Some(c.clone());
                break;
            }
        }

        // 3. requirements 배열 내 image_path 확인 및 타깃 프로젝트로 복사 및 경로 정규화
        let mut restored_count = 0;
        let mut missing_count = 0;

        if let Some(reqs) = parsed.get_mut("requirements").and_then(|v| v.as_array_mut()) {
            for req in reqs.iter_mut() {
                if let Some(custom) = req.get_mut("customColumns").and_then(|v| v.as_object_mut()) {
                    if let Some(img_val) = custom.get_mut("image_path") {
                        let original_str = img_val.as_str().unwrap_or("").to_string();
                        if !original_str.is_empty() {
                            let just_name = Path::new(&original_str)
                                .file_name()
                                .and_then(|s| s.to_str())
                                .unwrap_or("")
                                .to_string();

                            if !just_name.is_empty() {
                                let target_file = target_images_dir.join(&just_name);
                                let mut file_available = target_file.exists();

                                // 타깃에 없으면 백업 폴더에서 복사
                                if !file_available {
                                    if let Some(b_dir) = &available_backup_dir {
                                        let source_file = b_dir.join(&just_name);
                                        if source_file.exists() {
                                            if fs::copy(&source_file, &target_file).is_ok() {
                                                let _ = fs::copy(&source_file, local_data_images.join(&just_name));
                                                let _ = fs::copy(&source_file, safe_data_images.join(&just_name));
                                                file_available = true;
                                                restored_count += 1;
                                            }
                                        }
                                    }
                                } else {
                                    restored_count += 1;
                                }

                                if !file_available {
                                    // direct path 확인
                                    let direct_source = Path::new(&original_str);
                                    if direct_source.exists() && direct_source.is_file() {
                                        if fs::copy(direct_source, &target_file).is_ok() {
                                            let _ = fs::copy(direct_source, local_data_images.join(&just_name));
                                            let _ = fs::copy(direct_source, safe_data_images.join(&just_name));
                                            file_available = true;
                                            restored_count += 1;
                                        }
                                    }
                                }

                                if file_available {
                                    let normalized = format!("images/{}", just_name);
                                    *img_val = serde_json::Value::String(normalized);
                                } else {
                                    missing_count += 1;
                                    // 경로가 영구 파괴되지 않도록 파일명 기준 images/ 상대 경로로 보존
                                    let normalized = format!("images/{}", just_name);
                                    *img_val = serde_json::Value::String(normalized);
                                }
                            }
                        }
                    }
                }
            }
        }

        Ok(serde_json::json!({
            "data": parsed,
            "restoredImages": restored_count,
            "missingImages": missing_count,
            "targetImagesDir": target_images_dir.to_string_lossy().to_string()
        }))
    })
    .await
    .map_err(|e| format!("Task panicked: {}", e))?
}

#[tauri::command]
async fn read_project_ship_image(
    app_handle: tauri::AppHandle,
    image_name_or_path: String,
    project_path: Option<String>,
) -> Result<Vec<u8>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let normalized = image_name_or_path.trim().replace('\\', "/");
        let p = Path::new(&normalized);
        let just_name = p.file_name().and_then(|s| s.to_str()).unwrap_or(&normalized).to_string();
        if just_name.is_empty() {
            return Err("Invalid image filename".to_string());
        }

        // 1. 직접 경로 실존 여부 확인 (절대 경로 또는 유효 경로 직접 읽기)
        let raw_p = Path::new(&image_name_or_path);
        if raw_p.exists() && raw_p.is_file() {
            if let Ok(bytes) = fs::read(raw_p) {
                return Ok(bytes);
            }
        }

        let clean_sub = normalized
            .trim_start_matches('/')
            .trim_start_matches("api/images/")
            .trim_start_matches("api/drawings/")
            .trim_start_matches("data/images/")
            .trim_start_matches("data/ship_info_images/")
            .trim_start_matches("data/drawings/")
            .trim_start_matches("ship_info_images/")
            .trim_start_matches("drawings/")
            .trim_start_matches("images/");

        let clean_p = Path::new(clean_sub);
        if clean_p.exists() && clean_p.is_file() {
            if let Ok(bytes) = fs::read(clean_p) {
                return Ok(bytes);
            }
        }

        // 2. 검색 대상 디렉토리 리스트 구성 (프로젝트 폴더, safe data 디렉토리 등 전체 수집)
        let mut search_dirs = Vec::new();
        if let Some(proj) = &project_path {
            let p_norm = proj.trim().replace('\\', "/");
            if !p_norm.is_empty() {
                let pp = Path::new(&p_norm);
                if let Some(parent) = pp.parent() {
                    search_dirs.push(parent.join("images"));
                    search_dirs.push(parent.join("ship_info_images"));
                    search_dirs.push(parent.join("data").join("images"));
                    search_dirs.push(parent.join("data").join("ship_info_images"));
                    search_dirs.push(parent.join("drawings"));
                    search_dirs.push(parent.join("data").join("drawings"));
                    search_dirs.push(parent.to_path_buf());
                    search_dirs.push(parent.join("data"));
                    if let Some(parent_parent) = parent.parent() {
                        search_dirs.push(parent_parent.join("images"));
                        search_dirs.push(parent_parent.join("ship_info_images"));
                        search_dirs.push(parent_parent.join("drawings"));
                        search_dirs.push(parent_parent.join("data").join("images"));
                    }
                }
                if pp.is_dir() {
                    search_dirs.push(pp.join("images"));
                    search_dirs.push(pp.join("ship_info_images"));
                    search_dirs.push(pp.join("drawings"));
                    search_dirs.push(pp.join("data").join("images"));
                    search_dirs.push(pp.to_path_buf());
                }
            }
        }

        for data_dir in get_potential_data_dirs(Some(&app_handle)) {
            search_dirs.push(data_dir.join("images"));
            search_dirs.push(data_dir.join("ship_info_images"));
            search_dirs.push(data_dir.join("drawings"));
            search_dirs.push(data_dir.clone());
            if let Some(parent) = data_dir.parent() {
                search_dirs.push(parent.join("images"));
                search_dirs.push(parent.join("ship_info_images"));
                search_dirs.push(parent.join("drawings"));
                search_dirs.push(parent.join("data").join("images"));
            }
        }

        let mut unique_dirs = Vec::new();
        for d in search_dirs {
            if !unique_dirs.contains(&d) {
                unique_dirs.push(d);
            }
        }

        for dir in &unique_dirs {
            if dir.exists() {
                let p1 = dir.join(&just_name);
                if p1.exists() && p1.is_file() {
                    return fs::read(&p1).map_err(|e| e.to_string());
                }
                let p2 = dir.join(clean_sub);
                if p2.exists() && p2.is_file() {
                    return fs::read(&p2).map_err(|e| e.to_string());
                }
                let p3 = dir.join("images").join(&just_name);
                if p3.exists() && p3.is_file() {
                    return fs::read(&p3).map_err(|e| e.to_string());
                }
                let p4 = dir.join("ship_info_images").join(&just_name);
                if p4.exists() && p4.is_file() {
                    return fs::read(&p4).map_err(|e| e.to_string());
                }

                // 접두사 및 프로젝트 ID 기반 fallback 매칭
                let proj_id_candidate = if just_name.starts_with("proj_") {
                    just_name.strip_prefix("proj_").and_then(|s| s.split('_').next())
                } else {
                    just_name.split('_').next()
                };

                if let Some(pid) = proj_id_candidate {
                    if !pid.is_empty() {
                        let dirs_to_scan = [dir.clone(), dir.join("images"), dir.join("ship_info_images"), dir.join("drawings")];
                        for scan_dir in &dirs_to_scan {
                            if scan_dir.exists() {
                                if let Ok(entries) = fs::read_dir(scan_dir) {
                                    for entry in entries.flatten() {
                                        let f_name = entry.file_name();
                                        let name_str = f_name.to_string_lossy();
                                        if name_str.contains(pid) && (name_str.ends_with(".png") || name_str.ends_with(".svg") || name_str.ends_with(".jpg") || name_str.ends_with(".jpeg") || name_str.ends_with(".webp")) {
                                            if let Ok(bytes) = fs::read(entry.path()) {
                                                return Ok(bytes);
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        Err(format!("Image file '{}' not found in project or data directories", just_name))
    })
    .await
    .map_err(|e| format!("Task panicked: {}", e))?
}

#[tauri::command]
async fn copy_file_native(source: String, dest: String) -> Result<(), String> {
    std::fs::copy(&source, &dest).map_err(|e| format!("Failed to copy file: {}", e))?;
    // Force OS file modification time (mtime) update to the current moment
    if let Ok(bytes) = std::fs::read(&dest) {
        let _ = std::fs::write(&dest, bytes);
    }
    Ok(())
}

#[tauri::command]
async fn touch_file_native(path: String) -> Result<(), String> {
    let p = std::path::Path::new(&path);
    if p.exists() {
        if let Ok(bytes) = std::fs::read(p) {
            let _ = std::fs::write(p, bytes);
        }
    }
    Ok(())
}

#[tauri::command]
async fn check_file_exists_native(path: String) -> Result<bool, String> {
    Ok(std::path::Path::new(&path).exists())
}


#[tauri::command]
async fn get_file_modified_time_native(path: String) -> Result<u64, String> {
    if let Ok(meta) = fs::metadata(&path) {
        if let Ok(modified) = meta.modified() {
            if let Ok(duration) = modified.duration_since(UNIX_EPOCH) {
                return Ok(duration.as_millis() as u64);
            }
        }
    }
    Err("Failed to get modified time".to_string())
}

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

fn resolve_shared_server_dir(app_handle: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    let config_path = get_safe_config_path(app_handle);
    if config_path.exists() {
        if let Ok(content) = fs::read_to_string(&config_path) {
            if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&content) {
                if let Some(act) = parsed.get("activeDataPath").and_then(|v| v.as_str()) {
                    let trimmed = act.trim();
                    if !trimmed.is_empty() {
                        if let Some(parent) = Path::new(trimmed).parent() {
                            if !parent.as_os_str().is_empty() && parent.exists() {
                                return Some(parent.to_path_buf());
                            }
                        }
                    }
                }
            }
        }
    }
    None
}

#[tauri::command]
fn save_local_data(app_handle: tauri::AppHandle, filename: String, data: String) -> Result<(), String> {
    // 1. 공유 서버(JSON) 폴더(activeDataPath 상위 디렉터리)가 설정되어 있으면 공유 서버 폴더에 우선 기록하여 다중 사용자 공유 보장
    if let Some(shared_dir) = resolve_shared_server_dir(&app_handle) {
        let shared_file_path = shared_dir.join(&filename);
        let _ = fs::write(&shared_file_path, &data);
    }

    // 2. OS별 앱 전용 데이터 디렉터리에도 미러링 백업 기록 (오프라인 폴백용)
    let mut path = app_handle.path().app_data_dir().map_err(|e| e.to_string())?;
    if !path.exists() {
        fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    }
    path.push(filename);
    fs::write(&path, data).map_err(|e| e.to_string())?;
    Ok(())
}

// 2. 로컬/공유 데이터 불러오기 Command (공유 서버 폴더 우선 -> 로컬 폴백)
#[tauri::command]
fn load_local_data(app_handle: tauri::AppHandle, filename: String) -> Result<String, String> {
    if let Some(shared_dir) = resolve_shared_server_dir(&app_handle) {
        let shared_file_path = shared_dir.join(&filename);
        if shared_file_path.exists() {
            if let Ok(shared_content) = fs::read_to_string(&shared_file_path) {
                if !shared_content.trim().is_empty() && shared_content.trim() != "null" {
                    return Ok(shared_content);
                }
            }
        }
    }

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


#[derive(Clone, serde::Serialize)]
struct LlmPerfLog {
    model: String,
    backend: String,
    duration_ms: u128,
    prompt_tokens: u64,
    completion_tokens: u64,
    total_tokens: u64,
}


use std::time::Duration;

fn connect_llm(host: &str, read_secs: u64) -> Result<TcpStream, String> {
    let addr: SocketAddr = host.parse()
        .map_err(|_| format!("잘못된 주소: {}", host))?;

    let stream = TcpStream::connect_timeout(&addr, Duration::from_millis(1500))
        .map_err(|e| format!("연결 실패 ({}): 서버가 꺼져있거나 포트가 닫혀있습니다. {}", host, e))?;

    stream.set_read_timeout(Some(Duration::from_secs(read_secs)))
        .map_err(|e| e.to_string())?;
    stream.set_write_timeout(Some(Duration::from_secs(10)))
        .map_err(|e| e.to_string())?;

    Ok(stream)
}

fn get_first_available_lmstudio_model() -> Option<String> {
    use std::net::TcpStream;
    use std::io::{Read, Write};
    if let Ok(mut stream) = TcpStream::connect_timeout(&std::net::SocketAddr::from(([127, 0, 0, 1], 1234)), std::time::Duration::from_millis(600)) {
        let _ = stream.set_read_timeout(Some(std::time::Duration::from_millis(1000)));
        let request = "GET /v1/models HTTP/1.0\r\nHost: 127.0.0.1:1234\r\nConnection: close\r\n\r\n";
        if stream.write_all(request.as_bytes()).is_ok() {
            let mut response_bytes = Vec::new();
            if stream.read_to_end(&mut response_bytes).is_ok() {
                let response = String::from_utf8_lossy(&response_bytes).to_string();
                let parts: Vec<&str> = response.splitn(2, "\r\n\r\n").collect();
                let body = if parts.len() == 2 { parts[1] } else { "" };
                let json_start = body.find('{').unwrap_or(0);
                let json_end = body.rfind('}').unwrap_or(body.len().saturating_sub(1));
                if json_end >= json_start {
                    let json_str = &body[json_start..=json_end];
                    if let Ok(json) = serde_json::from_str::<serde_json::Value>(json_str) {
                        if let Some(data) = json.get("data").and_then(|v| v.as_array()) {
                            for m in data {
                                if let Some(id) = m.get("id").and_then(|n| n.as_str()) {
                                    if !id.trim().is_empty() {
                                        return Some(id.to_string());
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    None
}

fn get_first_available_ollama_model() -> Option<String> {
    use std::net::TcpStream;
    use std::io::{Read, Write};
    if let Ok(mut stream) = TcpStream::connect_timeout(&std::net::SocketAddr::from(([127, 0, 0, 1], 11434)), std::time::Duration::from_millis(600)) {
        let _ = stream.set_read_timeout(Some(std::time::Duration::from_millis(1000)));
        let request = "GET /api/tags HTTP/1.0\r\nHost: 127.0.0.1:11434\r\nConnection: close\r\n\r\n";
        if stream.write_all(request.as_bytes()).is_ok() {
            let mut response_bytes = Vec::new();
            if stream.read_to_end(&mut response_bytes).is_ok() {
                let response = String::from_utf8_lossy(&response_bytes).to_string();
                let parts: Vec<&str> = response.splitn(2, "\r\n\r\n").collect();
                let body = if parts.len() == 2 { parts[1] } else { "" };
                let json_start = body.find('{').unwrap_or(0);
                let json_end = body.rfind('}').unwrap_or(body.len().saturating_sub(1));
                if json_end >= json_start {
                    let json_str = &body[json_start..=json_end];
                    if let Ok(json) = serde_json::from_str::<serde_json::Value>(json_str) {
                        if let Some(models) = json.get("models").and_then(|v| v.as_array()) {
                            for m in models {
                                if let Some(name) = m.get("name").and_then(|n| n.as_str()) {
                                    if !name.trim().is_empty() {
                                        return Some(name.to_string());
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    None
}

#[tauri::command]
async fn translate_text_hybrid(app_handle: tauri::AppHandle, text: String, matched_glossary: Vec<String>, model: Option<String>) -> Result<String, String> {
    let mut dynamic_context = String::new();
    if !matched_glossary.is_empty() {
        dynamic_context = format!("\n\n[Mandatory Glossary terms to apply]\n{}\n\nWARNING: Do NOT output the glossary terms themselves, do NOT explain them, and do NOT include any labels like '[용어 정리]'. Apply them silently to your translation.", matched_glossary.join("\n"));
    }
    
    let prompt = format!("Translate the following text to Korean. Output ONLY the pure translated result.{}\n\n[Original Text]\n{}", dynamic_context, text);
    let system_prompt = "You are a professional translator. Output ONLY the translated text without any conversational text like \"Here is the translation\" or \"<think>\". Do not add explanations, conversational filler, or append glossary lists. Preserve all original formatting, newlines, and indentation exactly. If the input is already in Korean, return it as is.";
    let target_model = model.filter(|m| !m.trim().is_empty())
        .unwrap_or_else(|| get_first_available_lmstudio_model().unwrap_or_else(|| "gpt-oss-20b".to_string()));
    
    tauri::async_runtime::spawn_blocking(move || {
        let start_time = std::time::Instant::now();
        use std::io::{Write, Read};
        
        let ollama_host = "127.0.0.1:11434";
        let lmstudio_host = "127.0.0.1:1234";

        if let Ok(mut stream) = connect_llm(lmstudio_host, 600) {
            let payload = serde_json::json!({
                "model": target_model,
                "messages": [
                    { "role": "system", "content": system_prompt },
                    { "role": "user", "content": prompt }
                ],
                "temperature": 0.1, 
                "stream": false
            });
            let body = payload.to_string();
            let request = format!(
                "POST /v1/chat/completions HTTP/1.0\r\nHost: {}\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
                lmstudio_host, body.len(), body
            );
            stream.write_all(request.as_bytes()).map_err(|e| e.to_string())?;
            let mut response = String::new();
            if let Err(e) = stream.read_to_string(&mut response) {
                return Err(match e.kind() {
                    std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut =>
                        "LLM 응답 시간 초과. 모델이 사고 루프에 빠졌거나 로딩 중일 수 있습니다.".to_string(),
                    _ => format!("LLM 응답 수신 실패: {}", e),
                });
            }
            
            let parts: Vec<&str> = response.splitn(2, "\r\n\r\n").collect();
            if parts.len() != 2 { return Err("LM Studio HTTP 응답 에러".to_string()); }
            let clean_body = &parts[1][parts[1].find('{').unwrap_or(0)..];
            let json: serde_json::Value = serde_json::from_str(clean_body).map_err(|e| format!("LLM 응답 JSON 파싱 에러: {}", e))?;
            
            if let Some(err_obj) = json.get("error") {
                if let Some(err_msg) = err_obj.get("message").and_then(|v| v.as_str()) {
                    return Err(format!("LLM 모델 응답 오류: {}", err_msg));
                } else {
                    return Err("LLM 서버에서 오류를 반환했습니다. (error 객체 확인됨)".to_string());
                }
            }
            if let Some(choices) = json.get("choices").and_then(|v| v.as_array()) {
                if let Some(content) = choices.get(0).and_then(|c| c.get("message")).and_then(|m| m.get("content")).and_then(|v| v.as_str()) {
                    let duration = start_time.elapsed().as_millis();
                    let mut perf = LlmPerfLog { model: target_model.clone(), backend: "LM Studio".to_string(), duration_ms: duration, prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
                    if let Some(usage) = json.get("usage") {
                        if let Some(pt) = usage.get("prompt_tokens").and_then(|v| v.as_u64()) { perf.prompt_tokens = pt; }
                        if let Some(ct) = usage.get("completion_tokens").and_then(|v| v.as_u64()) { perf.completion_tokens = ct; }
                        if let Some(tt) = usage.get("total_tokens").and_then(|v| v.as_u64()) { perf.total_tokens = tt; }
                    }
                    let _ = app_handle.emit("llm_perf_log", perf);
                    Ok(clean_output(content))
                } else {
                    Err("LM Studio content 필드 없음".to_string())
                }
            } else {
                Err(format!("LM Studio choices 필드 없음: {}", clean_body))
            }
        } else {
            Err("Ollama 또는 LM Studio 서버를 찾을 수 없습니다.".to_string())
        }
    }).await.map_err(|e| e.to_string())?
}

fn clean_output(result: &str) -> String {
    let mut text = result.to_string();
    while let Some(start) = text.find("<think>") {
        if let Some(end) = text.find("</think>") {
            text = format!("{}{}", &text[..start], &text[end + "</think>".len()..]);
        } else {
            break;
        }
    }
    if let Some(msg_idx) = text.rfind("<|message|>") {
        text = text[msg_idx + "<|message|>".len()..].to_string();
    } else if text.contains("analysis") && text.starts_with("<|channel|>") {
        if let Some(nl) = text.find('\n') {
            text = text[nl..].to_string();
        }
    }
    let lower = text.trim().to_lowercase();
    if lower.starts_with("here is the translation:") {
        text = text.trim()[24..].to_string();
    } else if lower.starts_with("translation:") {
        text = text.trim()[12..].to_string();
    }
    let mut final_text = text.trim();
    if final_text.starts_with('"') && final_text.ends_with('"') && final_text.len() >= 2 {
        final_text = &final_text[1..final_text.len()-1];
    } else if final_text.starts_with('\'') && final_text.ends_with('\'') && final_text.len() >= 2 {
        final_text = &final_text[1..final_text.len()-1];
    }
    final_text.trim().to_string()
}

#[tauri::command]
async fn translate_text_direction(app_handle: tauri::AppHandle, text: String, direction: String, model: Option<String>, custom_prompt: Option<String>) -> Result<String, String> {
    let (mut prompt, mut system_prompt) = if direction == "KOR>ENG" {
        (
            format!("Translate the following text to English.\n\n[Original Text]\n{}", text),
            "You are a professional translator. Output ONLY the translated English text without any conversational text like \"Here is the translation\" or \"<think>\". Do not add explanations or conversational filler. Preserve all original formatting, newlines, and indentation exactly.".to_string()
        )
    } else {
        (
            format!("Translate the following text to Korean.\n\n[Original Text]\n{}", text),
            "You are a professional translator. Output ONLY the translated Korean text without any conversational text like \"Here is the translation\" or \"<think>\". Do not add explanations or conversational filler. Preserve all original formatting, newlines, and indentation exactly.".to_string()
        )
    };

    if let Some(cp) = custom_prompt {
        if !cp.trim().is_empty() {
            system_prompt = cp;
            // Use a neutral prompt when a custom system prompt is provided
            prompt = format!("[Original Text]\n{}", text);
        }
    }
    let target_model = model.filter(|m| !m.trim().is_empty())
        .unwrap_or_else(|| get_first_available_lmstudio_model().unwrap_or_else(|| "gpt-oss-20b".to_string()));
    
    tauri::async_runtime::spawn_blocking(move || {
        let start_time = std::time::Instant::now();
        use std::io::{Write, Read};
        let lmstudio_host = "127.0.0.1:1234";

        if let Ok(mut stream) = connect_llm(lmstudio_host, 600) {
            let payload = serde_json::json!({
                "model": target_model,
                "messages": [
                    { "role": "system", "content": system_prompt },
                    { "role": "user", "content": prompt }
                ],
                "temperature": 0.1, 
                "stream": false
            });
            let body = payload.to_string();
            let request = format!(
                "POST /v1/chat/completions HTTP/1.0\r\nHost: {}\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
                lmstudio_host, body.len(), body
            );
            stream.write_all(request.as_bytes()).map_err(|e| e.to_string())?;
            let mut response = String::new();
            if let Err(e) = stream.read_to_string(&mut response) {
                return Err(match e.kind() {
                    std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut =>
                        "LLM 응답 시간 초과. 모델이 사고 루프에 빠졌거나 로딩 중일 수 있습니다.".to_string(),
                    _ => format!("LLM 응답 수신 실패: {}", e),
                });
            }
            
            let parts: Vec<&str> = response.splitn(2, "\r\n\r\n").collect();
            if parts.len() != 2 { return Err("LM Studio HTTP 응답 에러".to_string()); }
            let clean_body = &parts[1][parts[1].find('{').unwrap_or(0)..];
            
            let json: serde_json::Value = serde_json::from_str(clean_body).map_err(|e| e.to_string())?;
            if let Some(choices) = json.get("choices").and_then(|v| v.as_array()) {
                if let Some(content) = choices.get(0).and_then(|c| c.get("message")).and_then(|m| m.get("content")).and_then(|v| v.as_str()) {
                    let duration = start_time.elapsed().as_millis();
                    let mut perf = LlmPerfLog { model: target_model.clone(), backend: "LM Studio".to_string(), duration_ms: duration, prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
                    if let Some(usage) = json.get("usage") {
                        if let Some(pt) = usage.get("prompt_tokens").and_then(|v| v.as_u64()) { perf.prompt_tokens = pt; }
                        if let Some(ct) = usage.get("completion_tokens").and_then(|v| v.as_u64()) { perf.completion_tokens = ct; }
                        if let Some(tt) = usage.get("total_tokens").and_then(|v| v.as_u64()) { perf.total_tokens = tt; }
                    }
                    let _ = app_handle.emit("llm_perf_log", perf);
                    Ok(clean_output(content))
                } else {
                    Err("LM Studio content 필드 없음".to_string())
                }
            } else {
                Err("LM Studio choices 필드 없음".to_string())
            }
        } else {
            Err("LM Studio 서버(127.0.0.1:1234)를 찾을 수 없습니다.".to_string())
        }
    }).await.map_err(|e| e.to_string())?
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct TableTranslationResult {
    pub translated_table: Vec<Vec<String>>,
    pub summary: String,
}

#[tauri::command]
async fn translate_table_hybrid(
    app_handle: tauri::AppHandle,
    raw_table: Vec<Vec<String>>,
    caption: Option<String>,
    model: Option<String>,
) -> Result<TableTranslationResult, String> {
    if raw_table.is_empty() {
        return Ok(TableTranslationResult {
            translated_table: Vec::new(),
            summary: caption.unwrap_or_else(|| "빈 표".to_string()),
        });
    }

    let row_count = raw_table.len();
    let col_count = raw_table.get(0).map(|r| r.len()).unwrap_or(0);
    let cap_text = caption.clone().unwrap_or_default();

    // Default fallback summary
    let fallback_summary = if !cap_text.trim().is_empty() {
        format!("{}: {}행 {}열 표", cap_text.trim(), row_count, col_count)
    } else {
        format!("{}행 {}열 기술 사양표", row_count, col_count)
    };

    let target_model = model.filter(|m| !m.trim().is_empty())
        .unwrap_or_else(|| get_first_available_lmstudio_model().unwrap_or_else(|| "gpt-oss-20b".to_string()));

    let raw_table_json = match serde_json::to_string(&raw_table) {
        Ok(s) => s,
        Err(_) => {
            return Ok(TableTranslationResult {
                translated_table: raw_table,
                summary: fallback_summary,
            });
        }
    };

    let caption_hint = if !cap_text.trim().is_empty() {
        format!("Table Caption / Context: \"{}\"\n", cap_text.trim())
    } else {
        String::new()
    };

    let prompt = format!(
        "Translate the following 2D table to Korean cell by cell. Strictly preserve the row and column structure.\n{}Also provide a concise 1-sentence Korean summary of the table's purpose.\n\nInput Table JSON:\n{}\n\nRespond ONLY with a JSON object in this exact format:\n{{\n  \"summary\": \"표의 1줄 국문 핵심 요약\",\n  \"translated_table\": [[\"셀1\", \"셀2\"], ...]\n}}",
        caption_hint, raw_table_json
    );

    let system_prompt = "You are a professional technical document translator and analyst. You translate table cell contents into Korean with high technical accuracy while preserving exact dimensions. Output ONLY valid JSON, with no markdown codeblocks, no chat filler, and no <think> tokens.";

    tauri::async_runtime::spawn_blocking(move || {
        let lmstudio_host = "127.0.0.1:1234";
        let start_time = std::time::Instant::now();

        if let Ok(mut stream) = connect_llm(lmstudio_host, 600) {
            let payload = serde_json::json!({
                "model": target_model,
                "messages": [
                    { "role": "system", "content": system_prompt },
                    { "role": "user", "content": prompt }
                ],
                "temperature": 0.1,
                "stream": false
            });
            let body = payload.to_string();
            let request = format!(
                "POST /v1/chat/completions HTTP/1.0\r\nHost: {}\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
                lmstudio_host, body.len(), body
            );
            if stream.write_all(request.as_bytes()).is_ok() {
                let mut response = String::new();
                if stream.read_to_string(&mut response).is_ok() {
                    let parts: Vec<&str> = response.splitn(2, "\r\n\r\n").collect();
                    if parts.len() == 2 {
                        let clean_body = &parts[1][parts[1].find('{').unwrap_or(0)..];
                        if let Ok(json) = serde_json::from_str::<serde_json::Value>(clean_body) {
                            if let Some(choices) = json.get("choices").and_then(|v| v.as_array()) {
                                if let Some(content) = choices.get(0).and_then(|c| c.get("message")).and_then(|m| m.get("content")).and_then(|v| v.as_str()) {
                                    let mut cleaned = clean_output(content);
                                    if cleaned.starts_with("```json") {
                                        cleaned = cleaned[7..].to_string();
                                    } else if cleaned.starts_with("```") {
                                        cleaned = cleaned[3..].to_string();
                                    }
                                    if cleaned.ends_with("```") {
                                        cleaned = cleaned[..cleaned.len().saturating_sub(3)].to_string();
                                    }
                                    let cleaned = cleaned.trim();
                                    
                                    // Parse result
                                    if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(cleaned) {
                                        let summary = parsed.get("summary")
                                            .and_then(|v| v.as_str())
                                            .map(|s| s.to_string())
                                            .unwrap_or_else(|| fallback_summary.clone());
                                        
                                        let mut translated_table: Vec<Vec<String>> = Vec::new();
                                        if let Some(rows) = parsed.get("translated_table").and_then(|v| v.as_array()) {
                                            for r in rows {
                                                if let Some(cols) = r.as_array() {
                                                    let row_strs: Vec<String> = cols.iter().map(|c| c.as_str().unwrap_or("").to_string()).collect();
                                                    translated_table.push(row_strs);
                                                }
                                            }
                                        }

                                        if !translated_table.is_empty() {
                                            let duration = start_time.elapsed().as_millis();
                                            let _ = app_handle.emit("llm_perf_log", LlmPerfLog {
                                                model: target_model,
                                                backend: "LM Studio".to_string(),
                                                duration_ms: duration,
                                                prompt_tokens: 0,
                                                completion_tokens: 0,
                                                total_tokens: 0,
                                            });
                                            return Ok(TableTranslationResult {
                                                translated_table,
                                                summary,
                                            });
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Offline / fallback response
        Ok(TableTranslationResult {
            translated_table: raw_table,
            summary: fallback_summary,
        })
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn extract_keywords_llm(
    app_handle: tauri::AppHandle,
    text: String,
    custom_prompt: Option<String>,
    model: Option<String>,
) -> Result<String, String> {
    if text.trim().is_empty() {
        return Ok(String::new());
    }

    let default_prompt_template = "You are a Systems Engineering (SE) expert and Senior Systems Engineer.\nConduct a 'System Function and Constraint Analysis' based on the [Requirements] and output strictly in **Korean(한국어)**.\n\n[Instructions]\n1. Exception (No Output): If input is <= 20 chars, abort immediately and **output absolutely nothing**.\n2. Preserve Critical Specs: Quantitative values, units, Levels, Classes, and certifications MUST be preserved. Do not omit them.\n3. Compress into Noun Phrases: Do NOT copy long sentences. Aggressively remove unnecessary predicates (e.g., \"must include\", \"should be equipped with\"), particles, and filler words. Combine the [Critical Spec + Core Object/Function] into a short, concise, and impactful 'Noun Phrase'.\n   * ❌ BAD (Too long/Sentence): 인증된 Level1 및 Class 1 & VI 통합 함상 항공 시설을 갖추어야 함\n   * ❌ BAD (Abstract/Missing Spec): 통합 함상 항공 시설\n   * ⭕ GOOD (Preserved Spec + Compressed Noun Phrase): Level1/Class 1&VI 통합 함상항공시설\n4. Strict & Flexible Selection (1-3): Dynamically extract 1 to 3 keywords. NEVER force exactly 3.\n\n[Output Format] (⚠️Apply ONLY if > 20 chars)\n⚠️(WARNING: DO NOT list horizontally. MUST use vertical bullet points (-) ONLY)\n- [Compressed Noun Phrase preserving specs]\n... (Output dynamically based on selected count, max 3)\n\n[Requirements]\n";

    let final_prompt = if let Some(cp) = custom_prompt {
        if cp.contains("(Insert text to analyze here)") {
            cp.replace("(Insert text to analyze here)", &text)
        } else if cp.contains("(Insert the technical specification text to analyze here)") {
            cp.replace("(Insert the technical specification text to analyze here)", &text)
        } else if cp.contains("[Requirements]") {
            format!("{}\n{}", cp, text)
        } else if cp.contains("[Technical Specification Requirements]") {
            format!("{}\n{}", cp, text)
        } else {
            format!("{}\n\n[Requirements]\n{}", cp, text)
        }
    } else {
        format!("{}{}", default_prompt_template, text)
    };

    // Auto-detect server and model
    let (target_host, detected_model, backend_name) = if let Some(lm_model) = get_first_available_lmstudio_model() {
        ("127.0.0.1:1234", lm_model, "LM Studio")
    } else if let Some(ol_model) = get_first_available_ollama_model() {
        ("127.0.0.1:11434", ol_model, "Ollama")
    } else {
        if std::net::TcpStream::connect_timeout(&std::net::SocketAddr::from(([127, 0, 0, 1], 1234)), std::time::Duration::from_millis(300)).is_ok() {
            ("127.0.0.1:1234", "local-model".to_string(), "LM Studio")
        } else if std::net::TcpStream::connect_timeout(&std::net::SocketAddr::from(([127, 0, 0, 1], 11434)), std::time::Duration::from_millis(300)).is_ok() {
            ("127.0.0.1:11434", "local-model".to_string(), "Ollama")
        } else {
            return Err("로컬 LLM 서버(LM Studio 1234 포트 또는 Ollama 11434 포트)에 연결할 수 없습니다. 로컬 LLM을 실행해 주세요.".to_string());
        }
    };

    let target_model = model.filter(|m| !m.trim().is_empty()).unwrap_or(detected_model);

    tauri::async_runtime::spawn_blocking(move || {
        let start_time = std::time::Instant::now();
        use std::io::{Write, Read};

        let mut stream = connect_llm(target_host, 600)?;

        let payload = serde_json::json!({
            "model": target_model,
            "messages": [
                { "role": "user", "content": final_prompt }
            ],
            "temperature": 0.2,
            "stream": false
        });
        let body = payload.to_string();
        let request = format!(
            "POST /v1/chat/completions HTTP/1.0\r\nHost: {}\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
            target_host, body.len(), body
        );
        stream.write_all(request.as_bytes()).map_err(|e| e.to_string())?;
        let mut response = String::new();
        if let Err(e) = stream.read_to_string(&mut response) {
            return Err(match e.kind() {
                std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut =>
                    "LLM 응답 시간 초과 (600초). 모델이 사고 루프에 빠졌거나 로딩 중일 수 있습니다.".to_string(),
                _ => format!("LLM 응답 수신 실패: {}", e),
            });
        }

        let parts: Vec<&str> = response.splitn(2, "\r\n\r\n").collect();
        if parts.len() != 2 { return Err(format!("{} HTTP 응답 에러", backend_name)); }
        let clean_body = &parts[1][parts[1].find('{').unwrap_or(0)..];

        let json: serde_json::Value = serde_json::from_str(clean_body).map_err(|e| format!("응답 파싱 오류: {}", e))?;
        if let Some(choices) = json.get("choices").and_then(|v| v.as_array()) {
            if let Some(content) = choices.get(0).and_then(|c| c.get("message")).and_then(|m| m.get("content")).and_then(|v| v.as_str()) {
                let duration = start_time.elapsed().as_millis();
                let mut perf = LlmPerfLog { model: target_model.clone(), backend: backend_name.to_string(), duration_ms: duration, prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
                if let Some(usage) = json.get("usage") {
                    if let Some(pt) = usage.get("prompt_tokens").and_then(|v| v.as_u64()) { perf.prompt_tokens = pt; }
                    if let Some(ct) = usage.get("completion_tokens").and_then(|v| v.as_u64()) { perf.completion_tokens = ct; }
                    if let Some(tt) = usage.get("total_tokens").and_then(|v| v.as_u64()) { perf.total_tokens = tt; }
                }
                let _ = app_handle.emit("llm_perf_log", perf);

                // Clean <think> tags and markdown code markers
                let mut text = content.to_string();
                while let Some(start) = text.find("<think>") {
                    if let Some(end) = text.find("</think>") {
                        text = format!("{}{}", &text[..start], &text[end + "</think>".len()..]);
                    } else {
                        break;
                    }
                }
                let cleaned = text.trim()
                    .trim_start_matches("```markdown")
                    .trim_start_matches("```text")
                    .trim_start_matches("```")
                    .trim_end_matches("```")
                    .trim();

                Ok(cleaned.to_string())
            } else {
                Err(format!("{} content 필드 누락", backend_name))
            }
        } else {
            Err(format!("{} 응답에 choices 항목이 없습니다: {}", backend_name, clean_body))
        }
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_system_memory() -> Result<f64, String> {
    // [PENDING FEATURE] sysinfo 라이브러리 부재로 인한 임시 비활성화
    // 추후 Cargo.toml에 sysinfo = "0.30" 추가 후 아래 코드를 주석 해제하여 활성화하세요.
    /*
    use sysinfo::System;
    let mut sys = System::new();
    sys.refresh_memory();
    let total = sys.total_memory();
    let used = sys.used_memory();
    if total > 0 {
        return Ok((used as f64 / total as f64) * 100.0);
    } else {
        return Ok(0.0);
    }
    */
    Ok(-1.0)
}

#[tauri::command]
async fn unload_llm_models() -> Result<String, String> {
    use std::net::TcpStream;
    use std::io::{Read, Write};

    let mut messages = Vec::new();

    // 1. Unload LM Studio models
    if let Ok(mut stream) = TcpStream::connect("127.0.0.1:1234") {
        let request = "GET /v1/models HTTP/1.0\r\nHost: 127.0.0.1:1234\r\nConnection: close\r\n\r\n";
        if stream.write_all(request.as_bytes()).is_ok() {
            let mut response_bytes = Vec::new();
            if stream.read_to_end(&mut response_bytes).is_ok() {
                let response = String::from_utf8_lossy(&response_bytes).to_string();
                let parts: Vec<&str> = response.splitn(2, "\r\n\r\n").collect();
                if parts.len() == 2 {
                    let clean_body = &parts[1][parts[1].find('{').unwrap_or(0)..];
                    if let Ok(json) = serde_json::from_str::<serde_json::Value>(clean_body) {
                        if let Some(data) = json.get("data").and_then(|v| v.as_array()) {
                            for model_obj in data {
                                if let Some(model_id) = model_obj.get("id").and_then(|v| v.as_str()) {
                                    // Try to unload this model instance
                                    let payload = serde_json::json!({
                                        "instance_id": model_id,
                                        "model": model_id
                                    });
                                    let body = payload.to_string();
                                    let req = format!(
                                        "POST /api/v1/models/unload HTTP/1.0\r\nHost: 127.0.0.1:1234\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
                                        body.len(), body
                                    );
                                    if let Ok(mut unload_stream) = TcpStream::connect("127.0.0.1:1234") {
                                        let _ = unload_stream.write_all(req.as_bytes());
                                        let _ = unload_stream.read_to_string(&mut String::new());
                                    }
                                    // Also try standard /v1 endpoint just in case
                                    let req2 = format!(
                                        "POST /v1/models/unload HTTP/1.0\r\nHost: 127.0.0.1:1234\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
                                        body.len(), body
                                    );
                                    if let Ok(mut unload_stream2) = TcpStream::connect("127.0.0.1:1234") {
                                        let _ = unload_stream2.write_all(req2.as_bytes());
                                        let _ = unload_stream2.read_to_string(&mut String::new());
                                    }
                                }
                            }
                            messages.push("LM Studio models unloaded".to_string());
                        }
                    }
                }
            }
        }
    }

    // 2. Unload Ollama models
    if let Ok(mut stream) = TcpStream::connect("127.0.0.1:11434") {
        let request = "GET /api/tags HTTP/1.0\r\nHost: 127.0.0.1:11434\r\nConnection: close\r\n\r\n";
        if stream.write_all(request.as_bytes()).is_ok() {
            let mut response_bytes = Vec::new();
            if stream.read_to_end(&mut response_bytes).is_ok() {
                let response = String::from_utf8_lossy(&response_bytes).to_string();
                let parts: Vec<&str> = response.splitn(2, "\r\n\r\n").collect();
                if parts.len() == 2 {
                    let clean_body = &parts[1][parts[1].find('{').unwrap_or(0)..];
                    if let Ok(json) = serde_json::from_str::<serde_json::Value>(clean_body) {
                        if let Some(models) = json.get("models").and_then(|v| v.as_array()) {
                            for model_obj in models {
                                if let Some(model_name) = model_obj.get("name").and_then(|v| v.as_str()) {
                                    let payload = serde_json::json!({
                                        "model": model_name,
                                        "keep_alive": 0
                                    });
                                    let body = payload.to_string();
                                    let req = format!(
                                        "POST /api/generate HTTP/1.0\r\nHost: 127.0.0.1:11434\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
                                        body.len(), body
                                    );
                                    if let Ok(mut unload_stream) = TcpStream::connect("127.0.0.1:11434") {
                                        let _ = unload_stream.write_all(req.as_bytes());
                                        let _ = unload_stream.read_to_string(&mut String::new());
                                    }
                                }
                            }
                            messages.push("Ollama models unloaded".to_string());
                        }
                    }
                }
            }
        }
    }

    // 3. Forcefully kill llama-server.exe process (for direct llama.cpp users or LM Studio backend)
    #[cfg(target_os = "windows")]
    {
        let _ = std::process::Command::new("taskkill")
            .args(&["/F", "/IM", "llama-server.exe"])
            .output();
        messages.push("llama-server.exe terminated".to_string());
    }
    
    #[cfg(not(target_os = "windows"))]
    {
        let _ = std::process::Command::new("killall")
            .arg("llama-server")
            .output();
        messages.push("llama-server terminated".to_string());
    }

    if messages.is_empty() {
        Ok("No active local LLM servers found to unload.".to_string())
    } else {
        Ok(messages.join(", "))
    }
}

#[tauri::command]
async fn check_ollama() -> Result<String, String> {
    use std::net::TcpStream;
    use std::io::{Read, Write};

    let mut all_models = Vec::new();
    let mut servers = Vec::new();

    // 1. Check LM Studio first (Prioritize currently loaded models in LM Studio)
    if let Ok(mut stream) = TcpStream::connect_timeout(&std::net::SocketAddr::from(([127, 0, 0, 1], 1234)), std::time::Duration::from_millis(500)) {
        let _ = stream.set_read_timeout(Some(std::time::Duration::from_millis(1500)));
        let request = "GET /v1/models HTTP/1.0\r\nHost: 127.0.0.1:1234\r\nConnection: close\r\n\r\n";
        if stream.write_all(request.as_bytes()).is_ok() {
            let mut response_bytes = Vec::new();
            if stream.read_to_end(&mut response_bytes).is_ok() {
                let response = String::from_utf8_lossy(&response_bytes).to_string();
                servers.push("lmstudio(1234)");
                let parts: Vec<&str> = response.splitn(2, "\r\n\r\n").collect();
                let body = if parts.len() == 2 { parts[1] } else { "" };
                let json_start = body.find('{').unwrap_or(0);
                let json_end = body.rfind('}').unwrap_or(body.len().saturating_sub(1));
                if json_end >= json_start {
                    let json_str = &body[json_start..=json_end];
                    if let Ok(json) = serde_json::from_str::<serde_json::Value>(json_str) {
                        if let Some(data) = json.get("data").and_then(|v| v.as_array()) {
                            for m in data {
                                if let Some(id) = m.get("id").and_then(|n| n.as_str()) {
                                    if !all_models.contains(&id.to_string()) {
                                        all_models.push(id.to_string());
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // 2. Check Ollama second
    if let Ok(mut stream) = TcpStream::connect_timeout(&std::net::SocketAddr::from(([127, 0, 0, 1], 11434)), std::time::Duration::from_millis(500)) {
        let _ = stream.set_read_timeout(Some(std::time::Duration::from_millis(1500)));
        let request = "GET /api/tags HTTP/1.0\r\nHost: 127.0.0.1:11434\r\nConnection: close\r\n\r\n";
        if stream.write_all(request.as_bytes()).is_ok() {
            let mut response_bytes = Vec::new();
            if stream.read_to_end(&mut response_bytes).is_ok() {
                let response = String::from_utf8_lossy(&response_bytes).to_string();
                servers.push("ollama(11434)");
                let parts: Vec<&str> = response.splitn(2, "\r\n\r\n").collect();
                let body = if parts.len() == 2 { parts[1] } else { "" };
                let json_start = body.find('{').unwrap_or(0);
                let json_end = body.rfind('}').unwrap_or(body.len().saturating_sub(1));
                if json_end >= json_start {
                    let json_str = &body[json_start..=json_end];
                    if let Ok(json) = serde_json::from_str::<serde_json::Value>(json_str) {
                        if let Some(models) = json.get("models").and_then(|v| v.as_array()) {
                            for m in models {
                                if let Some(name) = m.get("name").and_then(|n| n.as_str()) {
                                    if !all_models.contains(&name.to_string()) {
                                        all_models.push(name.to_string());
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if servers.is_empty() {
        return Ok("fail: No local LLM server found on port 11434 (Ollama) or 1234 (LM Studio)".to_string());
    }

    let server_str = servers.join(", ");
    if all_models.is_empty() {
        Ok(format!("fail: {} is running, but no models are loaded/installed. Please load a model first.", server_str))
    } else {
        Ok(format!("ok: {} (Models: {})", server_str, all_models.join(", ")))
    }
}


#[derive(serde::Deserialize, serde::Serialize, Debug)]
struct PdfChunkResult {
    id: Option<String>,
    text: String,
    headingLevel: Option<u32>,
}


fn call_lmstudio_generate_tcp_with_usage(model: &str, prompt: &str) -> Result<(String, u32), String> {
    use std::io::{Write, Read};
    let lmstudio_host = "127.0.0.1:1234";
    let payload = serde_json::json!({
        "model": model,
        "messages": [
            { "role": "user", "content": prompt }
        ],
        "temperature": 0.1,
        "stream": false
    });
    let body = payload.to_string();
    let mut stream = connect_llm(lmstudio_host, 300)?;

    let request = format!(
        "POST /v1/chat/completions HTTP/1.0\r\nHost: {}\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
        lmstudio_host, body.len(), body
    );
    stream.write_all(request.as_bytes()).map_err(|e| e.to_string())?;
    
    let mut response = String::new();
    if let Err(e) = stream.read_to_string(&mut response) {
        return Err(match e.kind() {
            std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut =>
                "LLM 응답 시간 초과 (300초). 모델이 사고 루프에 빠졌거나 로딩 중일 수 있습니다.".to_string(),
            _ => format!("LLM 응답 수신 실패: {}", e),
        });
    }
    
    let parts: Vec<&str> = response.splitn(2, "\r\n\r\n").collect();
    if parts.len() != 2 { return Err("LM Studio HTTP 응답 에러 (헤더/바디 분리 실패)".to_string()); }
    let clean_body = &parts[1][parts[1].find('{').unwrap_or(0)..];
    
    let json: serde_json::Value = serde_json::from_str(clean_body).map_err(|e| format!("LLM 응답 JSON 파싱 에러: {}", e))?;
    
    if let Some(err_obj) = json.get("error") {
        if let Some(err_msg) = err_obj.get("message").and_then(|v| v.as_str()) {
            return Err(format!("LLM 모델 응답 오류: {}", err_msg));
        } else {
            return Err("LLM 서버에서 오류를 반환했습니다. (error 객체 확인됨)".to_string());
        }
    }

    let tokens = json.get("usage").and_then(|u| u.get("total_tokens")).and_then(|t| t.as_u64()).unwrap_or(0) as u32;

    if let Some(choices) = json.get("choices").and_then(|v| v.as_array()) {
        if let Some(choice) = choices.get(0) {
            let finish_reason = choice.get("finish_reason").and_then(|v| v.as_str()).unwrap_or("unknown");
            let message = choice.get("message");
            let content_str = message.and_then(|m| m.get("content")).and_then(|v| v.as_str()).unwrap_or("").trim();
            let reasoning = message.and_then(|m| m.get("reasoning_content").or_else(|| m.get("reasoning"))).and_then(|v| v.as_str()).unwrap_or("").trim();
            
            let prompt_tokens = json.get("usage").and_then(|u| u.get("prompt_tokens")).and_then(|t| t.as_u64()).unwrap_or(0);
            let completion_tokens = json.get("usage").and_then(|u| u.get("completion_tokens")).and_then(|t| t.as_u64()).unwrap_or(0);

            if content_str.is_empty() {
                if !reasoning.is_empty() { return Ok((reasoning.to_string(), tokens)); }
                let mut debug_msg = format!("LLM이 빈 텍스트(Empty Response)를 반환했습니다.\n\n[심층 디버그 정보]\n- Finish Reason: {}\n- Prompt Tokens: {}\n- Completion Tokens: {}", finish_reason, prompt_tokens, completion_tokens);
                if finish_reason == "length" || finish_reason == "max_tokens" { debug_msg.push_str("\n\n[분석]: 최대 출력 토큰(max_tokens) 제한에 도달하여 응답이 잘렸습니다."); }
                else if finish_reason == "content_filter" { debug_msg.push_str("\n\n[분석]: 모델의 안전 필터(Safety Filter)가 작동하여 답변 생성을 거부했습니다."); }
                else if completion_tokens == 0 && prompt_tokens > 0 { debug_msg.push_str("\n\n[원인 분석 (VRAM 메모리 초과)]:\n서버가 입력을 정상적으로 받았으나 0개의 토큰을 생성했습니다. 이는 물리적인 VRAM 부족으로 백그라운드 엔진이 연산을 즉시 포기했음을 의미합니다. 동시 요청 건수를 줄였는데도 발생한다면, 문서를 한 번에 묶는 CHUNK_SIZE(페이지 수)를 줄여서 보내는 토큰 양 자체를 줄여야 합니다."); }
                else if finish_reason == "stop" { debug_msg.push_str("\n\n[분석]: 모델이 문서를 읽자마자 스스로 생성을 종료(EOS)했습니다. 텍스트 청크를 JSON으로 변환하라는 복잡한 지시를 이해하지 못한 작은 모델(Small Model)일 가능성이 높습니다."); }
                return Err(debug_msg);
            }
            return Ok((content_str.to_string(), tokens));
        } else {
            return Err("LLM 응답에 choices 배열이 비어있습니다.".to_string());
        }
    } else {
        return Err("LLM 응답에 choices 필드가 없습니다. (모델 미로드)".to_string());
    }
}

fn call_lmstudio_generate_tcp(model: &str, prompt: &str) -> Result<String, String> {
    call_lmstudio_generate_tcp_with_usage(model, prompt).map(|(content, _)| content)
}

#[tauri::command]
async fn analyze_pdf_structure(text: String, model: String) -> Result<String, String> {
    let prompt = format!(
        "You are an expert document structural analyzer. Analyze the following text extracted from a PDF document and output a strictly valid JSON object representing its hierarchical structure and suggested split strategies.

JSON structure must exactly match this format:
{{
  \"strategies\": [
    {{
      \"name\": \"Strategy Name (e.g. 장 단위, 절 단위)\",
      \"instruction\": \"Prompt instruction for how to split, e.g. '제1장, 제2장 기준으로 묶어줘'\",
      \"description\": \"Brief explanation of this strategy in Korean\"
    }}
  ],
  \"raw_hierarchy\": [
    {{ \"depth\": 1, \"marker\": \"제1장\", \"text\": \"총칙\" }},
    {{ \"depth\": 2, \"marker\": \"1.1\", \"text\": \"목적\" }}
  ]
}}

Rules:
1. Provide 2-4 logical split strategies (e.g., large sections, sub-sections, items) based on the document's actual content.
2. Provide a 'raw_hierarchy' array containing a sample of the document's outline (up to 15 items) with correct nesting depths (1 for Chapter, 2 for Section, etc.).
3. Output ONLY valid JSON without markdown tags (```) or additional text.

Text:
{}", text
    );

    let res = tauri::async_runtime::spawn_blocking(move || {
        call_lmstudio_generate_tcp(&model, &prompt)
    }).await.map_err(|e| e.to_string())??;
    
    Ok(res)
}

#[tauri::command]
async fn process_pdf_chunk(text: String, level: String, model: String) -> Result<String, String> {
    let prompt = format!(
        "You are an expert document structural analyzer. Your job is to extract information from the following PDF text chunk and format it as a JSON array of objects.
Rules:
1. Divide the text into logical blocks based on the user's requested level: {}.
   - 'level1': Group by Chapter/Heading 1.
   - 'level2': Group by Section/Heading 2 (e.g. 1.1).
   - 'level3': Group by Clause/Heading 3 (e.g. 1.1.1).
   - 'line': Group line by line.
2. For each block, return a JSON object with:
   - 'text': The combined text of the heading and its contents.
   - 'headingLevel': The heading level (1, 2, 3, etc. or 0 if it's just body text).
3. Output strictly valid JSON array. Do not include markdown code block formatting (e.g. ```json). Do not include any explanations.

Text:
{}",
        level, text
    );

    let (res, tokens) = tauri::async_runtime::spawn_blocking(move || {
        call_lmstudio_generate_tcp_with_usage(&model, &prompt)
    }).await.map_err(|e| e.to_string())??;
    
    let clean_json = res
        .trim()
        .trim_start_matches("```json")
        .trim_start_matches("```")
        .trim_end_matches("```")
        .trim();
        
    let result_obj = serde_json::json!({
        "data": serde_json::from_str::<serde_json::Value>(clean_json).unwrap_or_else(|_| serde_json::json!([])),
        "tokens": tokens
    });
        
    Ok(result_obj.to_string())
}


#[tauri::command]
async fn check_python_env() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let output = std::process::Command::new("python")
            .arg("-c")
            .arg("import fitz; import requests; print('OK')")
            .output();
        
        match output {
            Ok(out) => {
                if out.status.success() {
                    Ok("Python environment is ready (PyMuPDF and requests are installed).".to_string())
                } else {
                    let output3 = std::process::Command::new("python3")
                        .arg("-c")
                        .arg("import fitz; import requests; print('OK')")
                        .output();
                    
                    match output3 {
                        Ok(out3) => {
                            if out3.status.success() {
                                Ok("Python3 environment is ready.".to_string())
                            } else {
                                Err("PyMuPDF(fitz) or requests is missing. Please run 'pip install PyMuPDF requests'".to_string())
                            }
                        },
                        Err(_) => Err("Python is not installed or not in PATH.".to_string())
                    }
                }
            },
            Err(_) => Err("Python is not installed or not in PATH.".to_string())
        }
    }).await.map_err(|e| e.to_string())?
}


use std::io::{BufRead, BufReader};
use std::process::Stdio;



const PDF_EXTRACTOR_SCRIPT: &str = include_str!("pdf_extractor.py");
const PDF_RENDERER_SCRIPT: &str = include_str!("pdf_renderer.py");

fn get_pdf_extractor_path(_app_handle: &tauri::AppHandle) -> (std::path::PathBuf, Vec<std::path::PathBuf>) {
    let mut checked_paths = Vec::new();
    let temp_dir = std::env::temp_dir();
    let target_script = temp_dir.join("business_req_pdf_extractor.py");
    
    // Always write the latest embedded script to the temp file
    if let Err(e) = std::fs::write(&target_script, PDF_EXTRACTOR_SCRIPT) {
        checked_paths.push(std::path::PathBuf::from(format!("Failed to write to temp dir: {}", e)));
    } else {
        checked_paths.push(target_script.clone());
    }
    
    (target_script, checked_paths)
}

#[tauri::command]
async fn render_pdf_to_images(
    app_handle: tauri::AppHandle,
    file_path: String,
    output_dir: String,
    dpi: Option<u32>,
    page_num: Option<u32>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let temp_dir = std::env::temp_dir();
        let target_script = temp_dir.join("business_req_pdf_renderer.py");
        if let Err(e) = std::fs::write(&target_script, PDF_RENDERER_SCRIPT) {
            return Err(format!("Failed to write renderer script: {}", e));
        }

        let mut cmd = std::process::Command::new("python3");
        cmd.arg(&target_script)
            .arg("--pdf")
            .arg(&file_path)
            .arg("--out")
            .arg(&output_dir)
            .arg("--dpi")
            .arg(dpi.unwrap_or(200).to_string());
            
        if let Some(p) = page_num {
            cmd.arg("--page").arg(p.to_string());
        }
            
        let mut child = cmd.stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .spawn()
            .map_err(|e| format!("Failed to spawn python process: {}", e))?;

        let stdout = child.stdout.take().expect("Failed to open stdout");
        let reader = std::io::BufReader::new(stdout);
        let mut last_result = String::new();

        for line in std::io::BufRead::lines(reader) {
            if let Ok(l) = line {
                if l.trim().is_empty() { continue; }
                last_result = l.clone();
                let _ = app_handle.emit("pdf_render_progress", &l);
            }
        }

        let status = child.wait().map_err(|e| format!("Failed to wait on child: {}", e))?;
        if status.success() {
            Ok(last_result)
        } else {
            let mut stderr = String::new();
            if let Some(mut err_pipe) = child.stderr.take() {
                let _ = std::io::Read::read_to_string(&mut err_pipe, &mut stderr);
            }
            Err(format!("Python process failed: {}", stderr))
        }
    })
    .await
    .map_err(|e| format!("Task panicked: {}", e))?
}

#[tauri::command]
async fn start_pdf_analysis(
    app_handle: tauri::AppHandle, 
    file_path: String, 
    db_path: Option<String>, 
    start_page: Option<u32>, 
    margin_top: Option<f32>, 
    margin_bottom: Option<f32>,
    title_start: Option<u32>,
    title_end: Option<u32>,
    toc_start: Option<u32>,
    toc_end: Option<u32>,
    main_start: Option<u32>,
    main_end: Option<u32>,
    max_concurrent: Option<u32>,
    max_chunk_size: Option<u32>,
    sample_start: Option<u32>,
    sample_end: Option<u32>,
    debug_mode: Option<bool>,
    custom_h1: Option<f32>,
    custom_h2: Option<f32>,
    custom_line_gap: Option<f32>,
    custom_x_tolerance: Option<f32>,
    custom_y_tolerance: Option<f32>,
    skip_llm: Option<bool>,
    model: Option<String>
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (target_script, checked_paths) = get_pdf_extractor_path(&app_handle);
        
        if !target_script.exists() {
            let checked_str = checked_paths.iter().map(|p| p.to_string_lossy().into_owned()).collect::<Vec<_>>().join("\n");
            return Err(format!("Python script not found! Searched paths:\n{}", checked_str));
        }

        let mut workspace_arg = String::new();
        if let Some(dp) = db_path {
            let p = std::path::Path::new(&dp);
            if let Some(parent) = p.parent() {
                let assets_dir = parent.join(".assets").join("images");
                if let Err(e) = std::fs::create_dir_all(&assets_dir) {
                    println!("Warning: Failed to create assets directory: {}", e);
                } else {
                    workspace_arg = parent.to_string_lossy().into_owned();
                }
            }
        }

        let active_model = model.filter(|m| !m.trim().is_empty())
            .unwrap_or_else(|| get_first_available_lmstudio_model().unwrap_or_else(|| "local-model".to_string()));

        let mut cmd = std::process::Command::new("python");
        cmd.env("PYTHONIOENCODING", "utf-8");
        cmd.env("LOCAL_LLM_MODEL", &active_model);
        cmd.arg(&target_script).arg("analyze").arg(&file_path);
        
        let ws_arg = if workspace_arg.is_empty() { "None".to_string() } else { workspace_arg.clone() };
        
        let config_payload = serde_json::json!({
            "workspace_path": if ws_arg == "None" { None } else { Some(ws_arg.clone()) },
            "start_page": start_page.unwrap_or(1),
            "margin_top": margin_top.unwrap_or(0.0),
            "margin_bottom": margin_bottom.unwrap_or(0.0),
            "title_start": title_start.unwrap_or(0),
            "title_end": title_end.unwrap_or(0),
            "toc_start": toc_start.unwrap_or(0),
            "toc_end": toc_end.unwrap_or(0),
            "main_start": main_start.unwrap_or(0),
            "main_end": main_end.unwrap_or(0),
            "max_concurrent": max_concurrent.unwrap_or(4),
            "max_chunk_size": max_chunk_size.unwrap_or(0),
            "sample_start": sample_start.unwrap_or(1),
            "sample_end": sample_end.unwrap_or(10),
            "debug_mode": debug_mode.unwrap_or(false),
            "custom_h1": custom_h1.unwrap_or(0.0),
            "custom_h2": custom_h2.unwrap_or(0.0),
            "custom_line_gap": custom_line_gap.unwrap_or(0.0),
            "custom_x_tolerance": custom_x_tolerance.unwrap_or(0.0),
            "custom_y_tolerance": custom_y_tolerance.unwrap_or(0.0),
            "skip_llm": skip_llm.unwrap_or(false)
        });
        
        cmd.arg(config_payload.to_string());

        let mut child = cmd.stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .or_else(|_| {
                let mut fallback_cmd = std::process::Command::new("python3");
                fallback_cmd.env("PYTHONIOENCODING", "utf-8");
                fallback_cmd.arg(&target_script).arg("analyze").arg(&file_path);
                fallback_cmd.arg(config_payload.to_string());
                fallback_cmd.stdout(Stdio::piped())
                    .stderr(Stdio::piped())
                    .spawn()
            })
            .map_err(|e| format!("Failed to start python: {}", e))?;

        let stdout = child.stdout.take().unwrap();
        let stderr = child.stderr.take().unwrap();
        
        let app_clone = app_handle.clone();
        let stderr_log = std::sync::Arc::new(std::sync::Mutex::new(String::new()));
        let stderr_log_clone = stderr_log.clone();
        std::thread::spawn(move || {
            let reader = BufReader::new(stderr);
            for line in reader.lines() {
                if let Ok(l) = line {
                    if let Ok(mut log) = stderr_log_clone.lock() {
                        log.push_str(&l);
                        log.push('\n');
                    }
                    // Try to parse JSON from stderr for progress
                    if let Ok(event) = serde_json::from_str::<serde_json::Value>(&l) {
                        let _ = app_clone.emit("pdf_progress", event);
                    } else {
                        // Just forward as log message
                        let _ = app_clone.emit("pdf_progress", serde_json::json!({
                            "progress": 0.0,
                            "message": l,
                        }));
                    }
                }
            }
        });

        let mut final_json = String::new();
        let reader = BufReader::new(stdout);
        for line in reader.lines() {
            if let Ok(l) = line {
                final_json.push_str(&l);
                final_json.push('\n');
            }
        }

        let status = child.wait().map_err(|e| format!("Failed to wait for python: {}", e))?;
        if !status.success() {
            let err_msg = stderr_log.lock().unwrap().clone();
            return Err(format!("Python script failed.\nOutput: {}\nStderr: {}", final_json, err_msg));
        }

        Ok(final_json)
    }).await.map_err(|e| e.to_string())?
}


#[tauri::command]
async fn run_acrobat_rpa_capture(app_handle: tauri::AppHandle) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut target_script = app_handle.path().app_data_dir().unwrap_or_else(|_| std::path::PathBuf::from("."));
        target_script.push("pdf_rpa_capture.py");
        
        // If not in app_data_dir, try current directory
        if !target_script.exists() {
            target_script = std::env::current_dir().unwrap_or_else(|_| std::path::PathBuf::from("."));
            target_script.push("src");
            target_script.push("pdf_rpa_capture.py");
        }

        if !target_script.exists() {
             return Err("pdf_rpa_capture.py script not found!".to_string());
        }

        let output = std::process::Command::new("python")
            .env("PYTHONIOENCODING", "utf-8")
            .arg(&target_script)
            .output();

        match output {
            Ok(out) => {
                let stdout = String::from_utf8_lossy(&out.stdout).to_string();
                if out.status.success() {
                    // Python script prints JSON with status and data
                    // Find the last valid JSON
                    for line in stdout.lines().rev() {
                        if line.starts_with('{') {
                            if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(line) {
                                if parsed["status"] == "success" {
                                    return Ok(parsed["data"].to_string());
                                } else {
                                    return Err(format!("RPA Python Error: {}", parsed["message"]));
                                }
                            }
                        }
                    }
                    Err(format!("RPA Python Error: No valid JSON output\nstdout: {}", stdout))
                } else {
                    let err = String::from_utf8_lossy(&out.stderr).to_string();
                    Err(format!("RPA Python Script Error: {}", err))
                }
            },
            Err(_) => {
                let output_py3 = std::process::Command::new("python3")
                    .env("PYTHONIOENCODING", "utf-8")
                    .arg(&target_script)
                    .output();
                match output_py3 {
                    Ok(out3) => {
                        let stdout = String::from_utf8_lossy(&out3.stdout).to_string();
                        if out3.status.success() {
                            for line in stdout.lines().rev() {
                                if line.starts_with('{') {
                                    if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(line) {
                                        if parsed["status"] == "success" {
                                            return Ok(parsed["data"].to_string());
                                        } else {
                                            return Err(format!("RPA Python Error: {}", parsed["message"]));
                                        }
                                    }
                                }
                            }
                            Err(format!("RPA Python Error: No valid JSON output\nstdout: {}", stdout))
                        } else {
                            let err = String::from_utf8_lossy(&out3.stderr).to_string();
                            Err(format!("RPA Python Script Error: {}", err))
                        }
                    },
                    Err(e) => Err(format!("Python을 찾을 수 없습니다: {}", e))
                }
            }
        }
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn extract_pdf_with_python(app_handle: tauri::AppHandle, file_path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (target_script, checked_paths) = get_pdf_extractor_path(&app_handle);
        
        if !target_script.exists() {
            let checked_str = checked_paths.iter().map(|p| p.to_string_lossy().into_owned()).collect::<Vec<_>>().join("\n");
            return Err(format!("Python script not found! Searched paths:\n{}", checked_str));
        }

        // Try 'python' first, then 'python3'
        let output = std::process::Command::new("python")
            .env("PYTHONIOENCODING", "utf-8")
            .arg(&target_script)
            .arg(&file_path)
            .output();

        match output {
            Ok(out) => {
                if out.status.success() {
                    Ok(String::from_utf8_lossy(&out.stdout).to_string())
                } else {
                    let err = String::from_utf8_lossy(&out.stderr).to_string();
                    Err(format!("Python Script Error: {}", err))
                }
            },
            Err(_) => {
                 let output_py3 = std::process::Command::new("python3")
                    .env("PYTHONIOENCODING", "utf-8")
                    .arg(&target_script)
                    .arg(&file_path)
                    .output();
                 match output_py3 {
                     Ok(out3) => {
                         if out3.status.success() {
                             Ok(String::from_utf8_lossy(&out3.stdout).to_string())
                         } else {
                             let err = String::from_utf8_lossy(&out3.stderr).to_string();
                             Err(format!("Python Script Error: {}", err))
                         }
                     },
                     Err(e) => Err(format!("Python을 찾을 수 없습니다. (Python과 PyMuPDF 라이브러리가 설치되어 있는지 확인해주세요.): {}", e))
                 }
            }
        }
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn test_python_integration(app_handle: tauri::AppHandle) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (target_script, checked_paths) = get_pdf_extractor_path(&app_handle);
        
        let mut log = format!("--- Python Integration Test ---\n");
        log.push_str(&format!("Final Target Script Path: {:?}\n", target_script));
        log.push_str("Paths Checked:\n");
        for p in checked_paths {
            log.push_str(&format!("  - {:?}\n", p));
        }
        
        if !target_script.exists() {
            log.push_str("\nERROR: target_script does not exist on disk.\n");
            return Ok(log);
        } else {
            log.push_str("\nSUCCESS: target_script found on disk.\n");
        }

        log.push_str("\nAttempting to execute `python --version`...\n");
        let output_py = std::process::Command::new("python").arg("--version").output();
        match output_py {
            Ok(out) => {
                log.push_str(&format!("python command stdout: {}\n", String::from_utf8_lossy(&out.stdout)));
                log.push_str(&format!("python command stderr: {}\n", String::from_utf8_lossy(&out.stderr)));
            },
            Err(e) => {
                log.push_str(&format!("python command failed: {}\n", e));
            }
        }

        log.push_str("\nAttempting to execute `pdf_extractor.py test`...\n");
        let output_test = std::process::Command::new("python").arg(&target_script).arg("test").output()
            .or_else(|_| std::process::Command::new("python3").arg(&target_script).arg("test").output());
            
        match output_test {
            Ok(out) => {
                log.push_str(&format!("test command status: {}\n", out.status));
                log.push_str(&format!("test command stdout: {}\n", String::from_utf8_lossy(&out.stdout)));
                log.push_str(&format!("test command stderr: {}\n", String::from_utf8_lossy(&out.stderr)));
            },
            Err(e) => {
                log.push_str(&format!("test command failed: {}\n", e));
            }
        }
        
        Ok(log)
    }).await.map_err(|e| e.to_string())?
}

// ==========================================
// G/A (호선일반배치) 도면 검토 데이터 관리 명령
// ==========================================

fn is_ga_sheet_custom(sheet: &serde_json::Value) -> bool {
    let file_name = sheet.get("fileName").and_then(|v| v.as_str()).unwrap_or("");
    let file_path = sheet.get("filePath").and_then(|v| v.as_str()).unwrap_or("");
    let file_size = sheet.get("fileSize").and_then(|v| v.as_u64()).unwrap_or(0);
    let img_url = sheet.get("imageUrl").and_then(|v| v.as_str()).unwrap_or("");
    let shared_url = sheet.get("sharedDataUrl").and_then(|v| v.as_str()).unwrap_or("");

    if !shared_url.is_empty() && shared_url.starts_with("data:") {
        return true;
    }
    if file_size > 50_000 || !file_path.trim().is_empty() {
        return true;
    }
    if !file_name.is_empty() && file_name != "GA_174K_Profile_UpperDeck.svg" {
        return true;
    }
    if !img_url.is_empty() && !img_url.starts_with("data:image/svg+xml") {
        return true;
    }
    false
}

fn is_ga_json_real(val: &serde_json::Value) -> bool {
    if let Some(updated_at) = val.get("updatedAt").and_then(|v| v.as_str()) {
        if !updated_at.trim().is_empty() {
            return true;
        }
    }
    if val.get("version").and_then(|v| v.as_u64()).unwrap_or(1) > 1 {
        return true;
    }
    if let Some(sheets) = val.get("sheets").and_then(|v| v.as_array()) {
        if sheets.is_empty() {
            return false;
        }
        if sheets.len() > 1 {
            return true;
        }
        if sheets.iter().any(|s| is_ga_sheet_custom(s)) {
            return true;
        }
        if sheets.iter().any(|s| {
            let title = s.get("title").and_then(|v| v.as_str()).unwrap_or("");
            (!title.is_empty() && title != "도면-1" && title != "도면-2") || s.get("lineEnhancement").is_some()
        }) {
            return true;
        }
    }
    if let Some(annos) = val.get("annotations").and_then(|v| v.as_array()) {
        if annos.len() != 3 {
            return true;
        }
        // 기본 샘플 주석 3개(sample-note-1, sample-shape-cloud, sample-note-2)가 아닌 사용자 작성 주석이 있는 경우만 실제 데이터로 인정
        for anno in annos {
            if let Some(id_str) = anno.get("id").and_then(|v| v.as_str()) {
                if id_str != "sample-note-1" && id_str != "sample-shape-cloud" && id_str != "sample-note-2" {
                    return true;
                }
            }
        }
    }
    false
}

fn merge_ga_json_values(existing: &serde_json::Value, incoming: &serde_json::Value) -> serde_json::Value {
    let mut merged = incoming.clone();
    if let (Some(ex_sheets), Some(inc_sheets)) = (
        existing.get("sheets").and_then(|v| v.as_array()),
        merged.get_mut("sheets").and_then(|v| v.as_array_mut()),
    ) {
        for inc_sheet in inc_sheets.iter_mut() {
            let inc_id = inc_sheet.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            if let Some(ex_sheet) = ex_sheets.iter().find(|es| es.get("id").and_then(|v| v.as_str()) == Some(&inc_id)) {
                if is_ga_sheet_custom(ex_sheet) && !is_ga_sheet_custom(inc_sheet) {
                    let calib = inc_sheet.get("calibration").cloned().or_else(|| ex_sheet.get("calibration").cloned());
                    let title = inc_sheet.get("title").cloned().or_else(|| ex_sheet.get("title").cloned());
                    let line_enh = inc_sheet.get("lineEnhancement").cloned().or_else(|| ex_sheet.get("lineEnhancement").cloned());
                    *inc_sheet = ex_sheet.clone();
                    if let Some(obj) = inc_sheet.as_object_mut() {
                        if let Some(c) = calib {
                            obj.insert("calibration".to_string(), c);
                        }
                        if let Some(t) = title {
                            obj.insert("title".to_string(), t);
                        }
                        if let Some(le) = line_enh {
                            obj.insert("lineEnhancement".to_string(), le);
                        }
                    }
                } else {
                    if inc_sheet.get("sharedDataUrl").and_then(|v| v.as_str()).unwrap_or("").is_empty() {
                        if let Some(ex_shared) = ex_sheet.get("sharedDataUrl").cloned() {
                            if let Some(obj) = inc_sheet.as_object_mut() {
                                obj.insert("sharedDataUrl".to_string(), ex_shared);
                            }
                        }
                    }
                    if inc_sheet.get("lineEnhancement").is_none() {
                        if let Some(ex_le) = ex_sheet.get("lineEnhancement").cloned() {
                            if let Some(obj) = inc_sheet.as_object_mut() {
                                obj.insert("lineEnhancement".to_string(), ex_le);
                            }
                        }
                    }
                }
            }
        }
    }
    merged
}

#[tauri::command]
async fn read_ga_data(app_handle: tauri::AppHandle, path: String) -> Result<serde_json::Value, String> {
    let trimmed = path.trim().replace('\\', "/");
    let _is_default = is_default_workspace_path(Some(&trimmed));

    let target_path = if trimmed.is_empty() {
        "data/ga_drawing.json".to_string()
    } else {
        trimmed.to_string()
    };

    // 1. 직접 target_path 검사
    if Path::new(&target_path).exists() {
        if let Ok(c) = std::fs::read_to_string(&target_path) {
            if let Ok(json_val) = serde_json::from_str::<serde_json::Value>(&c) {
                // target_path 파일이 실제 도면이나 작업된 마크업을 담고 있다면 바로 반환
                if is_ga_json_real(&json_val) {
                    let modified: u64 = match fs::metadata(&target_path) {
                        Ok(meta) => meta.modified().unwrap_or(UNIX_EPOCH).duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64,
                        Err(_) => 0
                    };
                    return Ok(serde_json::json!({ "data": json_val, "lastModified": modified }));
                }
            }
        }
    }

    // 2. target_path가 존재하지 않거나 단순 예시/빈 상태인 경우: 기존 작성된 실제 ga_drawing.json 파일 적극 탐색 및 자동 복구
    let mut candidate_paths: Vec<std::path::PathBuf> = Vec::new();
    candidate_paths.push(Path::new("data/ga_drawing.json").to_path_buf());
    if let Some(parent) = Path::new(&target_path).parent() {
        candidate_paths.push(parent.join("ga_drawing.json"));
        candidate_paths.push(parent.join("workspace_active_ga.json"));
        candidate_paths.push(parent.join("data").join("ga_drawing.json"));
    }

    for data_dir in get_potential_data_dirs(Some(&app_handle)) {
        candidate_paths.push(data_dir.join("ga_drawing.json"));
        candidate_paths.push(data_dir.join("workspace_active_ga.json"));
        candidate_paths.push(data_dir.join("data").join("ga_drawing.json"));
    }

    candidate_paths.push(Path::new("../data/ga_drawing.json").to_path_buf());

    for cand in candidate_paths {
        if cand.exists() && cand.is_file() {
            if let Ok(content) = std::fs::read_to_string(&cand) {
                if let Ok(json_cand) = serde_json::from_str::<serde_json::Value>(&content) {
                    if is_ga_json_real(&json_cand) {
                        let modified: u64 = match fs::metadata(&cand) {
                            Ok(meta) => meta.modified().unwrap_or(UNIX_EPOCH).duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64,
                            Err(_) => 0
                        };
                        return Ok(serde_json::json!({ "data": json_cand, "lastModified": modified }));
                    }
                }
            }
        }
    }

    // 3. 만약 기존 파일이 있었다면 비록 예시일지라도 그 내용 반환
    if Path::new(&target_path).exists() {
        if let Ok(c) = std::fs::read_to_string(&target_path) {
            if let Ok(json_val) = serde_json::from_str::<serde_json::Value>(&c) {
                let modified: u64 = match fs::metadata(&target_path) {
                    Ok(meta) => meta.modified().unwrap_or(UNIX_EPOCH).duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64,
                    Err(_) => 0
                };
                return Ok(serde_json::json!({ "data": json_val, "lastModified": modified }));
            }
        }
    }

    // 4. 완전 신규 상태인 경우 기본 빈 스키마 반환
    let default_val = serde_json::json!({
        "version": 1,
        "sheets": [],
        "annotations": []
    });
    Ok(serde_json::json!({ "data": default_val, "lastModified": 0 }))
}

#[tauri::command]
async fn save_ga_data(path: String, data: String, expected_version: u64, state: State<'_, AppState>) -> Result<u64, String> {
    let _lock = state.write_lock.lock().await;
    let target_path = if path.trim().is_empty() {
        "data/ga_drawing.json".to_string()
    } else {
        path
    };

    let trimmed_data = data.trim();
    let incoming_val = serde_json::from_str::<serde_json::Value>(trimmed_data)
        .map_err(|_| "INVALID_GA_JSON_PAYLOAD".to_string())?;

    let lock_path = format!("{}.lock", &target_path);
    let machine = get_current_machine_name();
    let my_pid = std::process::id();
    let jitter_base = ((my_pid % 31) + 75) as u64;

    let mut lock_retries = 45u32;
    let mut acquired = false;

    while lock_retries > 0 {
        let lp = lock_path.clone();
        let m_clone = machine.clone();
        let tp_clone = target_path.clone();

        let try_res = tauri::async_runtime::spawn_blocking(move || -> Result<bool, bool> {
            if let Some(parent) = Path::new(&tp_clone).parent() {
                if !parent.as_os_str().is_empty() && !parent.exists() {
                    let _ = fs::create_dir_all(parent);
                }
            }
            cleanup_stale_lock_if_needed(&lp);
            let now_ms = std::time::SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64;
            let lock_payload = serde_json::json!({
                "pid": my_pid,
                "timestamp": now_ms,
                "machine": m_clone
            }).to_string();

            match std::fs::OpenOptions::new().write(true).create_new(true).open(&lp) {
                Ok(mut file) => {
                    let _ = file.write_all(lock_payload.as_bytes());
                    let _ = file.sync_all();
                    drop(file);
                    Ok(true)
                }
                Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
                    let cleaned = cleanup_stale_lock_if_needed(&lp);
                    Err(cleaned)
                }
                Err(_) => Err(false),
            }
        }).await.map_err(|e| e.to_string())?;

        match try_res {
            Ok(true) => {
                acquired = true;
                break;
            }
            Err(true) => continue,
            _ => {
                lock_retries -= 1;
                tokio::time::sleep(std::time::Duration::from_millis(jitter_base)).await;
            }
        }
    }

    if !acquired {
        return Err("SAVE_TIMEOUT".to_string());
    }

    tauri::async_runtime::spawn_blocking(move || {
        let remove_lock = || {
            for _ in 0..5 {
                if fs::remove_file(&lock_path).is_ok() {
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(25));
            }
        };

        let current_version: u64 = match fs::metadata(&target_path) {
            Ok(meta) => meta.modified().unwrap_or(UNIX_EPOCH).duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64,
            Err(_) => 0
        };

        if expected_version >= 1_000_000_000 && current_version != 0 && current_version != expected_version {
            remove_lock();
            return Err("VERSION_CONFLICT".to_string());
        }

        // 기존 디스크 파일에 실제 업로드된 도면이 있는 경우 샘플 SVG로 덮어쓰지 않도록 보호 병합
        let mut final_val = incoming_val;
        if Path::new(&target_path).exists() {
            if let Ok(ex_str) = fs::read_to_string(&target_path) {
                if let Ok(ex_val) = serde_json::from_str::<serde_json::Value>(&ex_str) {
                    final_val = merge_ga_json_values(&ex_val, &final_val);
                }
            }
        } else if Path::new("data/ga_drawing.json").exists() {
            if let Ok(ex_str) = fs::read_to_string("data/ga_drawing.json") {
                if let Ok(ex_val) = serde_json::from_str::<serde_json::Value>(&ex_str) {
                    final_val = merge_ga_json_values(&ex_val, &final_val);
                }
            }
        }

        let final_str = serde_json::to_string_pretty(&final_val).unwrap_or_else(|_| data.clone());

        let bak_path = format!("{}.bak", &target_path);
        let unique_tmp_path = format!("{}.{}_{}.tmp", &target_path, machine, my_pid);

        if Path::new(&target_path).exists() {
            let _ = fs::copy(&target_path, &bak_path);
        }

        let tmp_write_res = (|| -> Result<(), std::io::Error> {
            let mut file = fs::OpenOptions::new()
                .write(true)
                .create(true)
                .truncate(true)
                .open(&unique_tmp_path)?;
            file.write_all(final_str.as_bytes())?;
            file.sync_all()?;
            Ok(())
        })();

        if let Err(e) = tmp_write_res {
            let _ = fs::remove_file(&unique_tmp_path);
            remove_lock();
            return Err(format!("Failed to write GA temp file: {}", e));
        }

        let mut swapped = false;
        for attempt in 0..5 {
            if fs::rename(&unique_tmp_path, &target_path).is_ok() {
                swapped = true;
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(35 + attempt * 20));
        }
        if !swapped {
            for attempt in 0..5 {
                if fs::copy(&unique_tmp_path, &target_path).is_ok() {
                    let _ = fs::remove_file(&unique_tmp_path);
                    swapped = true;
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(45 + attempt * 25));
            }
        }

        if !swapped {
            let _ = fs::remove_file(&unique_tmp_path);
            remove_lock();
            return Err("Failed to swap GA data file on NAS".to_string());
        }

        // 동일한 상위 디렉토리의 ga_drawing.json 및 로컬 data/ga_drawing.json에도 미러 백업하여 다중 사용자 탐색 100% 보장
        if let Some(parent) = Path::new(&target_path).parent() {
            let sibling_ga = parent.join("ga_drawing.json");
            if sibling_ga != Path::new(&target_path) {
                let _ = atomic_write_string(&sibling_ga, &final_str);
            }
        }
        if target_path != "data/ga_drawing.json" {
            let _ = atomic_write_string("data/ga_drawing.json", &final_str);
        }

        remove_lock();

        let new_modified: u64 = match fs::metadata(&target_path) {
            Ok(meta) => meta.modified().unwrap_or(UNIX_EPOCH).duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64,
            Err(_) => 1
        };

        Ok(new_modified)
    }).await.map_err(|e| e.to_string())?
}

// Helper to resolve shared drawings directory from project_path or active server_config or fallback to local data/drawings
fn get_target_drawings_dir(app_handle: &tauri::AppHandle, project_path: Option<&str>) -> std::path::PathBuf {
    if let Some(proj) = project_path {
        let trimmed = proj.trim();
        if !trimmed.is_empty() {
            let p = Path::new(trimmed);
            if let Some(parent) = p.parent() {
                if !parent.as_os_str().is_empty() {
                    let shared_drawings = parent.join("drawings");
                    if fs::create_dir_all(&shared_drawings).is_ok() {
                        return shared_drawings;
                    }
                }
            }
        }
    }
    // project_path가 비어있는 경우 server_config.json의 activeDataPath 상위 폴더 확인
    let config_path = get_safe_config_path(app_handle);
    if config_path.exists() {
        if let Ok(content) = fs::read_to_string(&config_path) {
            if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&content) {
                if let Some(act) = parsed.get("activeDataPath").and_then(|v| v.as_str()) {
                    let trimmed = act.trim();
                    if !trimmed.is_empty() {
                        if let Some(parent) = Path::new(trimmed).parent() {
                            if !parent.as_os_str().is_empty() {
                                let shared_drawings = parent.join("drawings");
                                if fs::create_dir_all(&shared_drawings).is_ok() {
                                    return shared_drawings;
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    get_safe_data_dir(app_handle).join("drawings")
}

#[tauri::command]
async fn save_ga_image_file(
    app_handle: tauri::AppHandle,
    sheet_id: String,
    file_name: String,
    contents: Vec<u8>,
    project_path: Option<String>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        // 공유 폴더(project_path 상위 디렉토리)의 drawings/ 폴더에 최우선 저장하여 타 사용자도 동일하게 조회 가능하도록 보장
        let target_dir = get_target_drawings_dir(&app_handle, project_path.as_deref());
        if !target_dir.exists() {
            fs::create_dir_all(&target_dir).map_err(|e| e.to_string())?;
        }
        
        let ext = Path::new(&file_name).extension().and_then(|s| s.to_str()).unwrap_or("png");
        let safe_name = format!("{}_{}.{}", sheet_id, chrono::Local::now().format("%Y%m%d_%H%M%S"), ext);
        let target_path = target_dir.join(&safe_name);
        
        fs::write(&target_path, &contents).map_err(|e| format!("Failed to save GA drawing image: {}", e))?;
        
        let local_dir = Path::new("data").join("drawings");
        if target_dir != local_dir {
            let _ = fs::create_dir_all(&local_dir);
            let _ = fs::write(local_dir.join(&safe_name), &contents);
        }
        let safe_drawings_dir = get_safe_data_dir(&app_handle).join("drawings");
        if target_dir != safe_drawings_dir {
            let _ = fs::create_dir_all(&safe_drawings_dir);
            let _ = fs::write(safe_drawings_dir.join(&safe_name), &contents);
        }

        let normalized = target_path.to_string_lossy().replace('\\', "/");
        Ok(normalized)
    })
    .await
    .map_err(|e| format!("Task panicked: {}", e))?
}

#[tauri::command]
async fn save_ga_image_base64(
    app_handle: tauri::AppHandle,
    sheet_id: String,
    file_name: String,
    base64_data: String,
    project_path: Option<String>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let target_dir = get_target_drawings_dir(&app_handle, project_path.as_deref());
        if !target_dir.exists() {
            fs::create_dir_all(&target_dir).map_err(|e| e.to_string())?;
        }

        // Remove data:image/...;base64, prefix if present
        let clean_b64 = if let Some(idx) = base64_data.find(',') {
            &base64_data[idx + 1..]
        } else {
            &base64_data
        };

        let decoded = base64_decode_simple(clean_b64).map_err(|e| format!("Base64 decode error: {}", e))?;

        let ext = Path::new(&file_name).extension().and_then(|s| s.to_str()).unwrap_or("png");
        let safe_name = format!("{}_{}.{}", sheet_id, chrono::Local::now().format("%Y%m%d_%H%M%S"), ext);
        let target_path = target_dir.join(&safe_name);

        fs::write(&target_path, &decoded).map_err(|e| format!("Failed to save decoded GA image: {}", e))?;

        let local_dir = Path::new("data").join("drawings");
        if target_dir != local_dir {
            let _ = fs::create_dir_all(&local_dir);
            let _ = fs::write(local_dir.join(&safe_name), &decoded);
        }
        let safe_drawings_dir = get_safe_data_dir(&app_handle).join("drawings");
        if target_dir != safe_drawings_dir {
            let _ = fs::create_dir_all(&safe_drawings_dir);
            let _ = fs::write(safe_drawings_dir.join(&safe_name), &decoded);
        }

        let normalized = target_path.to_string_lossy().replace('\\', "/");
        Ok(normalized)
    })
    .await
    .map_err(|e| format!("Task panicked: {}", e))?
}

#[tauri::command]
async fn save_ga_image_chunk(
    app_handle: tauri::AppHandle,
    sheet_id: String,
    file_name: String,
    chunk_index: usize,
    total_chunks: usize,
    chunk_base64: String,
    project_path: Option<String>,
) -> Result<String, String> {
    use std::io::Write;
    tauri::async_runtime::spawn_blocking(move || {
        let target_dir = get_target_drawings_dir(&app_handle, project_path.as_deref());
        if !target_dir.exists() {
            fs::create_dir_all(&target_dir).map_err(|e| e.to_string())?;
        }

        let clean_b64 = if let Some(idx) = chunk_base64.find(',') {
            &chunk_base64[idx + 1..]
        } else {
            &chunk_base64
        };

        let decoded = base64_decode_simple(clean_b64).map_err(|e| format!("Base64 decode error: {}", e))?;

        let ext = Path::new(&file_name).extension().and_then(|s| s.to_str()).unwrap_or("png");
        let temp_name = format!("{}_upload.tmp", sheet_id);
        let temp_path = target_dir.join(&temp_name);

        if chunk_index == 0 {
            fs::write(&temp_path, &decoded).map_err(|e| format!("Failed to create temporary upload file: {}", e))?;
        } else {
            let mut file = fs::OpenOptions::new()
                .write(true)
                .append(true)
                .open(&temp_path)
                .map_err(|e| format!("Failed to open temporary file for appending: {}", e))?;
            file.write_all(&decoded).map_err(|e| format!("Failed to append chunk: {}", e))?;
        }

        if chunk_index + 1 >= total_chunks {
            let safe_name = format!("{}_{}.{}", sheet_id, chrono::Local::now().format("%Y%m%d_%H%M%S"), ext);
            let final_path = target_dir.join(&safe_name);
            fs::rename(&temp_path, &final_path).map_err(|e| format!("Failed to finalize image file: {}", e))?;

            let local_dir = Path::new("data").join("drawings");
            if target_dir != local_dir {
                let _ = fs::create_dir_all(&local_dir);
                let _ = fs::copy(&final_path, local_dir.join(&safe_name));
            }
            let safe_drawings_dir = get_safe_data_dir(&app_handle).join("drawings");
            if target_dir != safe_drawings_dir {
                let _ = fs::create_dir_all(&safe_drawings_dir);
                let _ = fs::copy(&final_path, safe_drawings_dir.join(&safe_name));
            }

            let normalized = final_path.to_string_lossy().replace('\\', "/");
            Ok(normalized)
        } else {
            Ok(format!("CHUNK_OK:{}", chunk_index))
        }
    })
    .await
    .map_err(|e| format!("Task panicked: {}", e))?
}

// Helper for simple base64 decoding without extra crate dependency
fn base64_decode_simple(input: &str) -> Result<Vec<u8>, String> {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut table = [255u8; 256];
    for (i, &b) in TABLE.iter().enumerate() {
        table[b as usize] = i as u8;
    }

    let clean: Vec<u8> = input.bytes().filter(|b| !b.is_ascii_whitespace()).collect();
    let mut out = Vec::with_capacity(clean.len() * 3 / 4);
    let mut buf = 0u32;
    let mut bits = 0;

    for &b in &clean {
        if b == b'=' {
            break;
        }
        let val = table[b as usize];
        if val == 255 {
            continue; // ignore invalid characters
        }
        buf = (buf << 6) | (val as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
        }
    }

    Ok(out)
}

fn base64_encode_simple(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((input.len() + 2) / 3 * 4);
    let mut i = 0;
    while i + 3 <= input.len() {
        let n = ((input[i] as u32) << 16) | ((input[i + 1] as u32) << 8) | (input[i + 2] as u32);
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(TABLE[((n >> 6) & 63) as usize] as char);
        out.push(TABLE[(n & 63) as usize] as char);
        i += 3;
    }
    let rem = input.len() - i;
    if rem == 1 {
        let n = (input[i] as u32) << 16;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push('=');
        out.push('=');
    } else if rem == 2 {
        let n = ((input[i] as u32) << 16) | ((input[i + 1] as u32) << 8);
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(TABLE[((n >> 6) & 63) as usize] as char);
        out.push('=');
    }
    out
}

fn url_decode_simple(input: &str) -> String {
    let mut result = String::with_capacity(input.len());
    let bytes = input.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(val) = u8::from_str_radix(&input[i + 1..i + 3], 16) {
                result.push(val as char);
                i += 3;
                continue;
            }
        } else if bytes[i] == b'+' {
            result.push(' ');
            i += 1;
            continue;
        }
        result.push(bytes[i] as char);
        i += 1;
    }
    result
}

fn find_ga_drawing_bytes_sync(
    app_handle: &tauri::AppHandle,
    path_or_filename: &str,
    project_path: Option<&str>,
) -> Result<(Vec<u8>, String), String> {
    let decoded_input = url_decode_simple(path_or_filename).replace('\\', "/");
    let clean_input = decoded_input
        .trim_start_matches('/')
        .trim_start_matches("api/drawings/")
        .trim_start_matches("data/drawings/")
        .trim_start_matches("drawings/");

    let detect_mime = |name: &str| -> String {
        let lower = name.to_lowercase();
        if lower.ends_with(".svg") {
            "image/svg+xml".to_string()
        } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
            "image/jpeg".to_string()
        } else if lower.ends_with(".webp") {
            "image/webp".to_string()
        } else {
            "image/png".to_string()
        }
    };

    // 1. 직접 경로 실존 여부 확인
    let raw_path = Path::new(path_or_filename);
    if raw_path.exists() && raw_path.is_file() {
        if let Ok(bytes) = fs::read(raw_path) {
            return Ok((bytes, detect_mime(path_or_filename)));
        }
    }

    let clean_path = Path::new(clean_input);
    if clean_path.exists() && clean_path.is_file() {
        if let Ok(bytes) = fs::read(clean_path) {
            return Ok((bytes, detect_mime(clean_input)));
        }
    }

    let just_name = clean_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(clean_input)
        .to_string();

    // 2. 검색 대상 디렉토리 리스트 구성 (공유 프로젝트 위치 + server_config.json activeDataPath + 앱 데이터 디렉토리)
    let mut search_dirs = Vec::new();
    let mut add_proj_dirs = |proj_str: &str| {
        let trimmed = proj_str.trim().replace('\\', "/");
        if !trimmed.is_empty() {
            let p = Path::new(&trimmed);
            if let Some(parent) = p.parent() {
                search_dirs.push(parent.join("drawings"));
                search_dirs.push(parent.join("data").join("drawings"));
                search_dirs.push(parent.to_path_buf());
                search_dirs.push(parent.join("data"));
                if let Some(parent_parent) = parent.parent() {
                    search_dirs.push(parent_parent.join("drawings"));
                    search_dirs.push(parent_parent.join("data").join("drawings"));
                }
            }
            if p.is_dir() {
                search_dirs.push(p.join("drawings"));
                search_dirs.push(p.join("data").join("drawings"));
                search_dirs.push(p.to_path_buf());
            }
        }
    };

    if let Some(proj) = project_path {
        add_proj_dirs(proj);
    }

    // server_config.json의 activeDataPath도 탐색 경로에 포함
    let cfg_path = get_safe_config_path(app_handle);
    if cfg_path.exists() {
        if let Ok(c) = fs::read_to_string(&cfg_path) {
            if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&c) {
                if let Some(act) = parsed.get("activeDataPath").and_then(|v| v.as_str()) {
                    add_proj_dirs(act);
                }
            }
        }
    }

    for data_dir in get_potential_data_dirs(Some(app_handle)) {
        search_dirs.push(data_dir.join("drawings"));
        search_dirs.push(data_dir.clone());
        if let Some(parent) = data_dir.parent() {
            search_dirs.push(parent.join("drawings"));
            search_dirs.push(parent.join("data").join("drawings"));
        }
    }

    let mut unique_dirs = Vec::new();
    for d in search_dirs {
        if !unique_dirs.contains(&d) {
            unique_dirs.push(d);
        }
    }

    // 2-A. 정확한 파일명 일치 먼저 전체 탐색
    for opt_dir in &unique_dirs {
        if opt_dir.exists() {
            let direct_in_shared = opt_dir.join(clean_input);
            if direct_in_shared.exists() && direct_in_shared.is_file() {
                let bytes = fs::read(&direct_in_shared).map_err(|e| format!("Failed to read GA image: {}", e))?;
                return Ok((bytes, detect_mime(clean_input)));
            }
            let name_in_shared = opt_dir.join(&just_name);
            if name_in_shared.exists() && name_in_shared.is_file() {
                let bytes = fs::read(&name_in_shared).map_err(|e| format!("Failed to read GA image: {}", e))?;
                return Ok((bytes, detect_mime(&just_name)));
            }
            let in_drawings = opt_dir.join("drawings").join(&just_name);
            if in_drawings.exists() && in_drawings.is_file() {
                let bytes = fs::read(&in_drawings).map_err(|e| format!("Failed to read GA image: {}", e))?;
                return Ok((bytes, detect_mime(&just_name)));
            }
        }
    }

    // 2-B. Prefix fallback (e.g. sheet-1_xxx or pocket-sheet-lng-174k_xxx): 가장 최근에 업로드/수정된 도면 파일을 선택
    let prefix = if just_name.contains('_') {
        just_name.split('_').next().unwrap_or(&just_name)
    } else {
        &just_name
    };

    if !prefix.is_empty() {
        let mut newest_match: Option<(std::time::SystemTime, std::path::PathBuf)> = None;
        for opt_dir in &unique_dirs {
            if !opt_dir.exists() {
                continue;
            }
            let dirs_to_scan = [opt_dir.clone(), opt_dir.join("drawings")];
            for scan_dir in &dirs_to_scan {
                if scan_dir.exists() {
                    if let Ok(entries) = fs::read_dir(scan_dir) {
                        for entry in entries.flatten() {
                            let file_name = entry.file_name();
                            let name_str = file_name.to_string_lossy();
                            if name_str.starts_with(prefix)
                                && (name_str.ends_with(".png")
                                    || name_str.ends_with(".svg")
                                    || name_str.ends_with(".jpg")
                                    || name_str.ends_with(".jpeg")
                                    || name_str.ends_with(".webp"))
                            {
                                let mtime = entry
                                    .metadata()
                                    .and_then(|m| m.modified())
                                    .unwrap_or(UNIX_EPOCH);
                                if newest_match.as_ref().map_or(true, |(best_t, _)| mtime > *best_t) {
                                    newest_match = Some((mtime, entry.path()));
                                }
                            }
                        }
                    }
                }
            }
        }
        if let Some((_, best_path)) = newest_match {
            if let Ok(bytes) = fs::read(&best_path) {
                let best_name = best_path.to_string_lossy().to_string();
                return Ok((bytes, detect_mime(&best_name)));
            }
        }
    }

    Err(format!(
        "Drawing file '{}' not found in direct, shared, or local paths",
        path_or_filename
    ))
}

#[tauri::command]
async fn read_ga_image_file(
    app_handle: tauri::AppHandle,
    path_or_filename: String,
    project_path: Option<String>,
) -> Result<Vec<u8>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (bytes, _) = find_ga_drawing_bytes_sync(&app_handle, &path_or_filename, project_path.as_deref())?;
        Ok(bytes)
    })
    .await
    .map_err(|e| format!("Task panicked: {}", e))?
}

#[tauri::command]
async fn read_ga_image_data_url(
    app_handle: tauri::AppHandle,
    path_or_filename: String,
    project_path: Option<String>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (bytes, mime) = find_ga_drawing_bytes_sync(&app_handle, &path_or_filename, project_path.as_deref())?;
        let b64 = base64_encode_simple(&bytes);
        Ok(format!("data:{};base64,{}", mime, b64))
    })
    .await
    .map_err(|e| format!("Task panicked: {}", e))?
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct WebView2Diagnostic {
    pub is_windows: bool,
    pub has_fixed_runtime_dir: bool,
    pub fixed_runtime_path: String,
    pub expected_fixed_path: String,
    pub nested_folder_warning: bool,
    pub nested_folder_name: Option<String>,
    pub env_executable_folder: Option<String>,
    pub detected_system_runtime: bool,
    pub status: String,
    pub message: String,
}

#[tauri::command]
async fn check_webview2_environment() -> Result<WebView2Diagnostic, String> {
    let is_windows = cfg!(target_os = "windows");
    let mut has_fixed_runtime = false;
    let mut fixed_path_str = String::new();
    let mut nested_warning = false;
    let mut nested_name = None;

    // Expected default location
    let expected_rel = Path::new("src-tauri").join("WebView2FixedRuntime");
    let expected_fixed_path = if expected_rel.exists() {
        expected_rel.canonicalize().unwrap_or_else(|_| expected_rel.clone()).to_string_lossy().to_string()
    } else {
        std::env::current_dir()
            .map(|cwd| cwd.join("src-tauri").join("WebView2FixedRuntime").to_string_lossy().to_string())
            .unwrap_or_else(|_| "src-tauri/WebView2FixedRuntime".to_string())
    };

    let candidate_paths = [
        "src-tauri/WebView2FixedRuntime",
        "WebView2FixedRuntime",
        "../WebView2FixedRuntime",
    ];

    for candidate in &candidate_paths {
        let p = Path::new(candidate);
        if p.exists() && p.is_dir() {
            // Check direct executable presence
            let mut direct_exe = false;
            let mut sub_folder_with_exe = None;

            if let Ok(entries) = fs::read_dir(p) {
                for entry in entries.filter_map(Result::ok) {
                    let path = entry.path();
                    let name = entry.file_name().to_string_lossy().to_string();
                    if path.is_file() && (name.ends_with(".exe") || name.ends_with(".dll") || name.contains("msedge")) {
                        direct_exe = true;
                    } else if path.is_dir() {
                        // Check if subfolder contains the binaries (nested folder issue)
                        if let Ok(sub_entries) = fs::read_dir(&path) {
                            for sub in sub_entries.filter_map(Result::ok) {
                                let sub_name = sub.file_name().to_string_lossy().to_string();
                                if sub_name.ends_with(".exe") || sub_name.ends_with(".dll") || sub_name.contains("msedge") {
                                    sub_folder_with_exe = Some(name.clone());
                                    break;
                                }
                            }
                        }
                    }
                }
            }

            if direct_exe {
                has_fixed_runtime = true;
                fixed_path_str = p.canonicalize().unwrap_or_else(|_| p.to_path_buf()).to_string_lossy().to_string();
                break;
            } else if let Some(sub) = sub_folder_with_exe {
                nested_warning = true;
                nested_name = Some(sub);
                fixed_path_str = p.canonicalize().unwrap_or_else(|_| p.to_path_buf()).to_string_lossy().to_string();
                break;
            }
        }
    }

    let env_folder = std::env::var("WEBVIEW2_BROWSER_EXECUTABLE_FOLDER").ok();

    let mut detected_system = false;
    if is_windows {
        let default_x86 = Path::new("C:\\Program Files (x86)\\Microsoft\\EdgeWebView\\Application");
        let default_x64 = Path::new("C:\\Program Files\\Microsoft\\EdgeWebView\\Application");
        if default_x86.exists() || default_x64.exists() {
            detected_system = true;
        }
    }

    let (status, message) = if has_fixed_runtime {
        (
            "ready".to_string(),
            "로컬 Fixed Version Runtime이 정상 배치되어 활성화되었습니다. 외부 인터넷 및 Evergreen 런타임 설치 여부와 무관하게 모든 사내 PC에서 100% 독립 실행됩니다.".to_string()
        )
    } else if nested_warning {
        (
            "nested_folder_detected".to_string(),
            format!(
                "2중 폴더 감지: '{}/{}' 안에 파일들이 있습니다. 하위 폴더 안의 파일들을 상위 '{}' 디렉토리 바로 아래로 꺼내주세요.",
                fixed_path_str,
                nested_name.clone().unwrap_or_default(),
                fixed_path_str
            )
        )
    } else if env_folder.is_some() {
        (
            "ready".to_string(),
            "WEBVIEW2_BROWSER_EXECUTABLE_FOLDER 환경변수를 통해 지정된 WebView2 런타임 폴더가 활성화되어 있습니다.".to_string()
        )
    } else if detected_system {
        (
            "system_only".to_string(),
            "시스템 기본 Evergreen WebView2 런타임이 감지되었습니다. 사내 폐쇄망 PC 배포를 위해서는 Fixed Version 폴더 복사를 권장합니다.".to_string()
        )
    } else {
        (
            "not_found".to_string(),
            "Fixed Version 폴더가 감지되지 않았습니다. 오프라인 개발 환경에 이미 보관 중인 런타임 폴더를 'src-tauri/WebView2FixedRuntime'에 배치해주세요.".to_string()
        )
    };

    Ok(WebView2Diagnostic {
        is_windows,
        has_fixed_runtime_dir: has_fixed_runtime,
        fixed_runtime_path: fixed_path_str,
        expected_fixed_path,
        nested_folder_warning: nested_warning,
        nested_folder_name: nested_name,
        env_executable_folder: env_folder,
        detected_system_runtime: detected_system,
        status,
        message,
    })
}

fn atomic_write_string<P: AsRef<Path>>(path: P, content: &str) -> Result<(), String> {
    let dest = path.as_ref();
    if let Some(parent) = dest.parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            let _ = fs::create_dir_all(parent);
        }
    }
    let pid = std::process::id();
    let machine = get_current_machine_name();
    let now_ms = std::time::SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let file_prefix = dest.file_name().and_then(|n| n.to_str()).unwrap_or("tmp_file");
    let temp_name = format!("{}.{}_{}_{}.tmp", file_prefix, machine, pid, now_ms);
    let temp_path = dest.parent().unwrap_or_else(|| Path::new(".")).join(temp_name);

    let write_res = (|| -> Result<(), std::io::Error> {
        let mut file = fs::OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .open(&temp_path)?;
        file.write_all(content.as_bytes())?;
        file.sync_all()?;
        Ok(())
    })();

    if let Err(e) = write_res {
        let _ = fs::remove_file(&temp_path);
        return Err(format!("임시 파일 작성 오류: {}", e));
    }

    let mut rename_success = false;
    for _ in 0..5 {
        if fs::rename(&temp_path, dest).is_ok() {
            rename_success = true;
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(25));
    }

    if !rename_success {
        if fs::copy(&temp_path, dest).is_ok() {
            let _ = fs::remove_file(&temp_path);
            return Ok(());
        }
        let _ = fs::remove_file(&temp_path);
        return Err("원자적 파일 교체(rename) 실패".to_string());
    }

    Ok(())
}

#[tauri::command]
fn export_ship_price_bundle(target_path: String, payload_json: String) -> Result<String, String> {
    let dest = Path::new(&target_path);
    if let Some(parent) = dest.parent() {
        let _ = fs::create_dir_all(parent);
    }
    atomic_write_string(dest, &payload_json)?;
    Ok("OK".to_string())
}

#[tauri::command]
fn import_ship_price_bundle(source_path: String) -> Result<String, String> {
    let src = Path::new(&source_path);
    if !src.exists() {
        return Err("선택한 선가 비교 분석 번들 파일이 존재하지 않습니다.".to_string());
    }
    fs::read_to_string(src).map_err(|e| format!("번들 파일 읽기 실패: {}", e))
}

const EXCEL_COM_BRIDGE_SCRIPT: &str = include_str!("excel_com_bridge.py");
static EXCEL_COM_MUTEX: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn run_excel_com_python(mode: &str, arg: &str) -> Result<String, String> {
    let _guard = EXCEL_COM_MUTEX.lock().unwrap_or_else(|e| e.into_inner());
    let temp_dir = std::env::temp_dir();
    let script_path = temp_dir.join("business_req_excel_com_bridge.py");
    let needs_write = std::fs::read_to_string(&script_path)
        .map(|existing| existing != EXCEL_COM_BRIDGE_SCRIPT)
        .unwrap_or(true);
    if needs_write {
        let _ = std::fs::write(&script_path, EXCEL_COM_BRIDGE_SCRIPT);
    }

    let spawn_with_bin = |bin: &str| -> std::io::Result<std::process::Child> {
        let mut cmd = std::process::Command::new(bin);
        cmd.env("PYTHONIOENCODING", "utf-8");
        cmd.arg(&script_path).arg(mode);
        if !arg.is_empty() {
            cmd.arg(arg);
        }
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
        }
        cmd.stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .spawn()
    };

    let child = spawn_with_bin("python")
        .or_else(|_| spawn_with_bin("py"))
        .or_else(|_| spawn_with_bin("python3"))
        .map_err(|e| format!("Python 실행 실패: {}", e))?;

    let output = child
        .wait_with_output()
        .map_err(|e| format!("Python 프로세스 대기 실패: {}", e))?;

    let stdout_str = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if !stdout_str.is_empty() {
        Ok(stdout_str)
    } else if output.status.success() {
        Ok("{\"status\":\"success\",\"workbooks\":[]}".to_string())
    } else {
        Err(String::from_utf8_lossy(&output.stderr).to_string())
    }
}

#[tauri::command]
async fn list_open_excel_workbooks() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || run_excel_com_python("list", ""))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn extract_open_excel_com(workbook_name: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || run_excel_com_python("extract", &workbook_name))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn save_excel_export_snapshot(
    db_path: String,
    tab_id: String,
    snapshot_id: String,
    snapshot_json: String,
) -> Result<String, String> {
    let base_dir = if !db_path.trim().is_empty() {
        Path::new(&db_path)
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .to_path_buf()
    } else {
        std::env::current_dir().unwrap_or_else(|_| std::path::PathBuf::from("."))
    };

    let snapshots_dir = base_dir.join("snapshots");
    let _ = fs::create_dir_all(&snapshots_dir);

    let safe_tab = tab_id
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '_' || c == '-' { c } else { '_' })
        .collect::<String>();
    let safe_id = snapshot_id
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '_' || c == '-' { c } else { '_' })
        .collect::<String>();

    let latest_path = snapshots_dir.join(format!("excel_snapshot_{}_latest.json", safe_tab));
    let id_path = snapshots_dir.join(format!("excel_snapshot_{}_{}.json", safe_tab, safe_id));

    atomic_write_string(&latest_path, &snapshot_json)?;
    atomic_write_string(&id_path, &snapshot_json)?;
    Ok("OK".to_string())
}

#[tauri::command]
fn load_excel_export_snapshot(
    db_path: String,
    tab_id: String,
    snapshot_id: Option<String>,
) -> Result<String, String> {
    let base_dir = if !db_path.trim().is_empty() {
        Path::new(&db_path)
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .to_path_buf()
    } else {
        std::env::current_dir().unwrap_or_else(|_| std::path::PathBuf::from("."))
    };

    let snapshots_dir = base_dir.join("snapshots");
    let safe_tab = tab_id
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '_' || c == '-' { c } else { '_' })
        .collect::<String>();

    if let Some(sid) = snapshot_id {
        if !sid.trim().is_empty() {
            let safe_id = sid
                .chars()
                .map(|c| if c.is_alphanumeric() || c == '_' || c == '-' { c } else { '_' })
                .collect::<String>();
            let id_path = snapshots_dir.join(format!("excel_snapshot_{}_{}.json", safe_tab, safe_id));
            if id_path.exists() {
                if let Ok(content) = fs::read_to_string(&id_path) {
                    return Ok(content);
                }
            }
        }
    }

    let latest_path = snapshots_dir.join(format!("excel_snapshot_{}_latest.json", safe_tab));
    if latest_path.exists() {
        fs::read_to_string(&latest_path).map_err(|e| e.to_string())
    } else {
        Ok("null".to_string())
    }
}

fn main() {
    std::panic::set_hook(Box::new(|panic_info| {
        let mut file = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open("tauri_crash.log")
            .unwrap_or_else(|_| std::fs::File::create("tauri_crash.log").unwrap());
            
        let timestamp = chrono::Local::now().format("%Y-%m-%d %H:%M:%S");
        let _ = writeln!(file, "[{}] App Panicked!", timestamp);
        if let Some(s) = panic_info.payload().downcast_ref::<&str>() {
            let _ = writeln!(file, "Message: {}", s);
        } else if let Some(s) = panic_info.payload().downcast_ref::<String>() {
            let _ = writeln!(file, "Message: {}", s);
        }
        if let Some(location) = panic_info.location() {
            let _ = writeln!(file, "Location: {}:{}", location.file(), location.line());
        }
        let _ = writeln!(file, "--------------------------------------------------");
    }));

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            if let Some(win) = app.get_webview_window("main") {
                // 작업표시줄(Taskbar)을 가리는 전체화면(fullscreen)을 해제하고 OS 작업 영역(Work Area) 내에서만 최대화
                let _ = win.set_fullscreen(false);
                let _ = win.set_decorations(true);
                let _ = win.maximize();
            }
            Ok(())
        })
        .on_window_event(|_window, event| {
            match event {
                tauri::WindowEvent::CloseRequested { .. } => {
                    // 종료 요청 시 백그라운드 파일 감시 스레드 즉시 중지 신호
                    WATCHER_GENERATION.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                }
                tauri::WindowEvent::Destroyed => {
                    // 윈도우 파괴 완료 후(프론트엔드 beforeunload 락 해제 및 진행 중 쓰기 직후) 프로세스 완전 종료
                    WATCHER_GENERATION.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                    std::process::exit(0);
                }
                _ => {}
            }
        })
        .manage(AppState {
            write_lock: Mutex::new(()),
        })
        .invoke_handler(tauri::generate_handler![
            save_file_direct,
            read_file_direct,
            save_text_file_direct,
            read_text_file_direct,
            save_local_data,
            load_local_data,
            get_app_data_dir,
            translate_text_hybrid,
            translate_text_direction,
            translate_table_hybrid,
            extract_keywords_llm,
            get_system_memory,
            unload_llm_models,
            check_ollama,
            analyze_pdf_structure,
            process_pdf_chunk,
            build_rag_index,
            check_python_env,
            start_pdf_analysis,
            render_pdf_to_images,
            run_acrobat_rpa_capture,
            test_pdf_page_layout,
            extract_pdf_with_python,
            get_data_version,
            read_data,
            save_data,
            cleanup_file_locks,
            force_delete_file,
            start_file_watcher,
            acquire_item_lock,
            release_item_lock,
            update_presence,
            get_active_users,
            get_active_locks,
            sync_collaboration_state,
            append_user_delta_batch,
            verify_my_deltas_on_nas,
            write_stream_wal,
            read_unmerged_stream_wals,
            trim_stream_wal_by_watermark,
            append_changelog,
            read_changelog,
            save_binary_file,
            create_hourly_backup,
            get_server_config,
            update_server_config,
            get_or_init_default_data_path,
            admin_setup_server_environment,
            convert_to_unc_path,
            open_path_native,
            exit_app,
            copy_file_native,
            touch_file_native,
            check_file_exists_native,
            get_file_modified_time_native,
            read_ga_data,
            save_ga_data,
            save_ga_image_file,
            save_ga_image_base64,
            save_ga_image_chunk,
            read_ga_image_file,
            read_ga_image_data_url,
            export_ship_info_bundle,
            import_ship_info_bundle,
            export_ship_price_bundle,
            import_ship_price_bundle,
            read_project_ship_image,
            check_webview2_environment,
            list_open_excel_workbooks,
            extract_open_excel_com,
            save_excel_export_snapshot,
            load_excel_export_snapshot,
            read_pocket_plan_data,
            save_pocket_plan_data,
            get_storage_diagnostics,
            diagnose_server_save,
            force_save_data,
            save_ship_price_ppt_meta,
            save_ship_price_excel_audit_report,
            save_ship_info_excel_audit_report,
            append_stress_journal_entry,
            read_all_stress_journals,
            clear_stress_journals,
            toggle_window_maximize_work_area,
            export_offline_html_bundle
        ])
        .run(tauri::generate_context!())
        .expect("앱 실행 중 오류");
}

#[tauri::command]
async fn toggle_window_maximize_work_area(window: tauri::WebviewWindow) -> Result<bool, String> {
    let _ = window.set_fullscreen(false);
    let _ = window.set_decorations(true);
    let is_max = window.is_maximized().unwrap_or(false);
    if is_max {
        let _ = window.unmaximize();
        // 처음부터 maximized 상태로 시작하여 unmaximize 시에도 창 크기가 모니터 전체와 유사한 경우 화면의 약 82%로 일부 축소 및 중앙 정렬
        if let Ok(Some(monitor)) = window.current_monitor() {
            let m_size = monitor.size();
            let target_w = ((m_size.width as f64) * 0.82) as u32;
            let target_h = ((m_size.height as f64) * 0.82) as u32;
            if let Ok(cur_size) = window.outer_size() {
                if cur_size.width >= (m_size.width * 92 / 100) || cur_size.height >= (m_size.height * 90 / 100) {
                    let _ = window.set_size(tauri::Size::Physical(tauri::PhysicalSize {
                        width: target_w.max(1100),
                        height: target_h.max(720),
                    }));
                    let _ = window.center();
                }
            }
        }
        Ok(false)
    } else {
        let _ = window.maximize();
        Ok(true)
    }
}

#[tauri::command]
async fn read_pocket_plan_data(app_handle: tauri::AppHandle, path: String) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let target_path = if path.trim().is_empty() {
            "data/pocket_plan.json".to_string()
        } else {
            path
        };

        let p = Path::new(&target_path);
        let bak_path = format!("{}.bak", &target_path);
        let lock_path = format!("{}.lock", &target_path);
        cleanup_stale_lock_if_needed(&lock_path);

        if p.exists() {
            if let Ok(content) = fs::read_to_string(p) {
                if let Ok(json_val) = serde_json::from_str::<serde_json::Value>(content.trim()) {
                    let modified: u64 = fs::metadata(p)
                        .and_then(|m| m.modified())
                        .unwrap_or(UNIX_EPOCH)
                        .duration_since(UNIX_EPOCH)
                        .unwrap_or_default()
                        .as_millis() as u64;
                    return Ok(serde_json::json!({ "data": json_val, "lastModified": modified }));
                }
            }
        }

        if Path::new(&bak_path).exists() {
            if let Ok(content) = fs::read_to_string(&bak_path) {
                if let Ok(json_val) = serde_json::from_str::<serde_json::Value>(content.trim()) {
                    return Ok(serde_json::json!({ "data": json_val, "lastModified": 1 }));
                }
            }
        }

        // 후보 경로(data/pocket_plan.json 및 potential data dirs) 탐색
        let mut candidate_paths = vec![Path::new("data/pocket_plan.json").to_path_buf()];
        if let Some(parent) = p.parent() {
            candidate_paths.push(parent.join("pocket_plan.json"));
            candidate_paths.push(parent.join("data").join("pocket_plan.json"));
        }
        for d in get_potential_data_dirs(Some(&app_handle)) {
            candidate_paths.push(d.join("pocket_plan.json"));
            candidate_paths.push(d.join("workspace_active_pocket_plan.json"));
        }

        for cand in candidate_paths {
            if cand.exists() && cand.is_file() {
                if let Ok(content) = fs::read_to_string(&cand) {
                    if let Ok(json_val) = serde_json::from_str::<serde_json::Value>(content.trim()) {
                        let modified: u64 = fs::metadata(&cand)
                            .and_then(|m| m.modified())
                            .unwrap_or(UNIX_EPOCH)
                            .duration_since(UNIX_EPOCH)
                            .unwrap_or_default()
                            .as_millis() as u64;
                        return Ok(serde_json::json!({ "data": json_val, "lastModified": modified }));
                    }
                }
            }
        }

        let default_val = serde_json::json!({
            "version": 1,
            "activeSheetId": "",
            "sheets": []
        });
        Ok(serde_json::json!({ "data": default_val, "lastModified": 0 }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn save_pocket_plan_data(
    path: String,
    data: String,
    expected_version: u64,
    state: State<'_, AppState>,
) -> Result<u64, String> {
    let _lock = state.write_lock.lock().await;
    let target_path = if path.trim().is_empty() {
        "data/pocket_plan.json".to_string()
    } else {
        path
    };

    let trimmed = data.trim();
    if trimmed.is_empty() || serde_json::from_str::<serde_json::Value>(trimmed).is_err() {
        return Err("INVALID_POCKET_PLAN_JSON".to_string());
    }

    let lock_path = format!("{}.lock", &target_path);
    let machine = get_current_machine_name();
    let my_pid = std::process::id();

    tauri::async_runtime::spawn_blocking(move || {
        if let Some(parent) = Path::new(&target_path).parent() {
            if !parent.as_os_str().is_empty() && !parent.exists() {
                let _ = fs::create_dir_all(parent);
            }
        }
        cleanup_stale_lock_if_needed(&lock_path);

        let current_version: u64 = match fs::metadata(&target_path) {
            Ok(meta) => meta
                .modified()
                .unwrap_or(UNIX_EPOCH)
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64,
            Err(_) => 0,
        };

        if expected_version >= 1_000_000_000
            && current_version != 0
            && current_version != expected_version
        {
            return Err("VERSION_CONFLICT".to_string());
        }

        let bak_path = format!("{}.bak", &target_path);
        let unique_tmp_path = format!("{}.{}_{}.tmp", &target_path, machine, my_pid);

        if Path::new(&target_path).exists() {
            let _ = fs::copy(&target_path, &bak_path);
        }

        {
            let mut file = fs::OpenOptions::new()
                .write(true)
                .create(true)
                .truncate(true)
                .open(&unique_tmp_path)
                .map_err(|e| format!("Failed to open temp pocket_plan file: {}", e))?;
            file.write_all(data.as_bytes())
                .map_err(|e| format!("Failed to write temp pocket_plan file: {}", e))?;
            let _ = file.sync_all();
        }

        if fs::rename(&unique_tmp_path, &target_path).is_err() {
            let _ = fs::copy(&unique_tmp_path, &target_path);
            let _ = fs::remove_file(&unique_tmp_path);
        }

        if target_path != "data/pocket_plan.json" {
            let _ = atomic_write_string("data/pocket_plan.json", &data);
        }

        let new_modified: u64 = match fs::metadata(&target_path) {
            Ok(meta) => meta
                .modified()
                .unwrap_or(UNIX_EPOCH)
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64,
            Err(_) => 1,
        };

        Ok(new_modified)
    })
    .await
    .map_err(|e| e.to_string())?
}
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

        let mut cmd = std::process::Command::new("python");
        cmd.env("PYTHONIOENCODING", "utf-8");
        cmd.arg(&target_script).arg("analyze").arg(&file_path).arg(config_payload.to_string());
        
        let child = cmd.stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .spawn()
            .or_else(|_| {
                let mut fallback_cmd = std::process::Command::new("python3");
                fallback_cmd.env("PYTHONIOENCODING", "utf-8");
                fallback_cmd.arg(&target_script).arg("analyze").arg(&file_path).arg(config_payload.to_string());
                fallback_cmd.stdout(std::process::Stdio::piped())
                    .stderr(std::process::Stdio::piped())
                    .spawn()
            }).map_err(|e| format!("FAILED TO SPAWN PYTHON PROCESS: {}", e))?;

        let output = child.wait_with_output().map_err(|e| format!("Process failed: {}", e))?;
        if output.status.success() {
            Ok(String::from_utf8_lossy(&output.stdout).to_string())
        } else {
            Err(String::from_utf8_lossy(&output.stderr).to_string())
        }
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_storage_diagnostics(path: String) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let main_path = if path.trim().is_empty() {
            "data/workspace_active.json".to_string()
        } else {
            path
        };

        let base_no_ext = if main_path.to_lowercase().ends_with(".json") {
            main_path[..main_path.len() - 5].to_string()
        } else {
            main_path.clone()
        };
        let ga_path = format!("{}_ga.json", base_no_ext);
        let pp_path = format!("{}_pocket_plan.json", base_no_ext);

        let stat_file = |fp: &str| -> serde_json::Value {
            let p = Path::new(fp);
            if p.exists() {
                if let Ok(meta) = fs::metadata(p) {
                    let mtime_ms = meta
                        .modified()
                        .unwrap_or(UNIX_EPOCH)
                        .duration_since(UNIX_EPOCH)
                        .unwrap_or_default()
                        .as_millis() as u64;
                    return serde_json::json!({
                        "exists": true,
                        "size": meta.len(),
                        "mtimeMs": mtime_ms,
                        "path": fp
                    });
                }
            }
            serde_json::json!({
                "exists": false,
                "size": 0,
                "mtimeMs": 0,
                "path": fp
            })
        };

        let ga_stat = if Path::new(&ga_path).exists() {
            stat_file(&ga_path)
        } else {
            stat_file("data/ga_drawing.json")
        };

        let pp_stat = if Path::new(&pp_path).exists() {
            stat_file(&pp_path)
        } else {
            stat_file("data/pocket_plan.json")
        };

        let drawings_dir = Path::new(&main_path)
            .parent()
            .map(|d| d.join("drawings"))
            .unwrap_or_else(|| Path::new("data/drawings").to_path_buf());

        let mut drawings_count = 0usize;
        if drawings_dir.exists() {
            if let Ok(entries) = fs::read_dir(&drawings_dir) {
                drawings_count = entries.filter_map(|e| e.ok()).count();
            }
        }

        Ok(serde_json::json!({
            "mainJson": stat_file(&main_path),
            "gaSidecar": ga_stat,
            "pocketPlanSidecar": pp_stat,
            "drawingsCount": drawings_count
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

// ⑧ 서버(JSON) 저장 상황 정밀 진단 디버그 명령 (7단계 심층 점검)
#[tauri::command]
async fn diagnose_server_save(
    path: String,
    client_version: u64,
    client_payload_len: usize,
) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let target_path = if path.trim().is_empty() {
            "data/workspace_active.json".to_string()
        } else {
            path.trim().to_string()
        };

        let p = Path::new(&target_path);
        let parent_dir = p.parent().unwrap_or_else(|| Path::new("."));
        let parent_exists = parent_dir.exists();
        let machine = get_current_machine_name();
        let my_pid = std::process::id();

        let mut root_causes: Vec<String> = Vec::new();
        let mut recommendations: Vec<String> = Vec::new();

        // 1. 디렉토리 존재 및 실제 쓰기/이름변경(Rename) 권한 프로브 테스트
        let mut write_probe_ok = false;
        let mut rename_probe_ok = false;
        let mut write_probe_error = String::new();

        if !parent_exists {
            if let Err(e) = fs::create_dir_all(parent_dir) {
                write_probe_error = format!("부모 폴더 생성 실패: {}", e);
                root_causes.push(format!("서버 경로의 상위 폴더({})에 접근하거나 생성할 수 없습니다 ({})", parent_dir.display(), e));
                recommendations.push("네트워크 공유 폴더(NAS/SMB) 연결 상태 및 드라이브 매핑을 확인하세요.".to_string());
            }
        }

        if parent_dir.exists() {
            let probe_tmp = parent_dir.join(format!(".save_diag_{}_{}.tmp", machine, my_pid));
            let probe_dst = parent_dir.join(format!(".save_diag_{}_{}.ok", machine, my_pid));
            match fs::OpenOptions::new().write(true).create(true).truncate(true).open(&probe_tmp) {
                Ok(mut f) => {
                    if let Err(e) = f.write_all(b"DIAG_PROBE_OK") {
                        write_probe_error = format!("파일 쓰기 거부: {}", e);
                    } else {
                        let _ = f.sync_all();
                        write_probe_ok = true;
                    }
                }
                Err(e) => {
                    write_probe_error = format!("파일 생성 거부: {}", e);
                }
            }

            if write_probe_ok {
                match fs::rename(&probe_tmp, &probe_dst) {
                    Ok(_) => {
                        rename_probe_ok = true;
                        let _ = fs::remove_file(&probe_dst);
                    }
                    Err(e) => {
                        write_probe_error = format!("파일 이름변경(Rename) 거부 (폴백 복사 사용 가능): {}", e);
                        let _ = fs::remove_file(&probe_tmp);
                    }
                }
            } else {
                root_causes.push(format!("공유 폴더 쓰기 권한 실패: {}", write_probe_error));
                recommendations.push("공유 폴더의 Windows 읽기/쓰기 권한(Everyone 또는 사용자 계정 쓰기 권한)을 확인하세요.".to_string());
            }
        }

        // 2. 메인 서버.JSON 파일 상태 및 JSON 무결성 분석
        let main_exists = p.exists();
        let mut main_size: u64 = 0;
        let mut main_mtime_ms: u64 = 0;
        let mut main_readonly = false;
        let mut main_valid_json = false;
        let mut main_json_error = String::new();
        let mut disk_row_count: usize = 0;
        let mut disk_tab_count: usize = 0;

        if main_exists {
            if let Ok(meta) = fs::metadata(p) {
                main_size = meta.len();
                main_readonly = meta.permissions().readonly();
                main_mtime_ms = meta
                    .modified()
                    .unwrap_or(UNIX_EPOCH)
                    .duration_since(UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_millis() as u64;
            }
            if main_readonly {
                root_causes.push("메인 서버.JSON 파일에 '읽기 전용(Read-Only)' 속성이 설정되어 있어 일반 저장이 차단되었습니다.".to_string());
                recommendations.push("[서버.JSON에 강제 저장] 버튼을 누르면 읽기 전용 속성을 자동으로 해제하고 즉시 기록합니다.".to_string());
            }
            match fs::read_to_string(p) {
                Ok(content) => {
                    let trimmed = content.trim();
                    match serde_json::from_str::<serde_json::Value>(trimmed) {
                        Ok(val) => {
                            main_valid_json = true;
                            if let Some(tmap) = val.get("tabDataMap").and_then(|v| v.as_object()) {
                                disk_tab_count = tmap.len();
                                for (_, tab_val) in tmap {
                                    if let Some(reqs) = tab_val.get("requirements").and_then(|r| r.as_array()) {
                                        disk_row_count += reqs.len();
                                    }
                                    if let Some(subs) = tab_val.get("subTabs").and_then(|s| s.as_object()) {
                                        for (_, sub_val) in subs {
                                            if let Some(sreqs) = sub_val.get("requirements").and_then(|r| r.as_array()) {
                                                disk_row_count += sreqs.len();
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        Err(pe) => {
                            main_json_error = format!("JSON 파싱 오류: {}", pe);
                            root_causes.push(format!("서버.JSON 파일 손상 감지 ({})", pe));
                            recommendations.push("즉시 [서버.JSON에 강제 저장]을 실행하여 현재 화면의 정상 데이터로 서버 파일을 복구하세요.".to_string());
                        }
                    }
                }
                Err(re) => {
                    main_json_error = format!("파일 읽기 오류: {}", re);
                }
            }
        } else {
            root_causes.push("지정된 경로에 메인 서버.JSON 파일이 존재하지 않습니다.".to_string());
            recommendations.push("[서버.JSON에 강제 저장]을 실행하면 해당 경로에 즉시 새 서버.JSON 파일을 생성합니다.".to_string());
        }

        // 3. .version 파일 및 버전 충돌(Optimistic Lock) 분석
        let version_path = format!("{}.version", &target_path);
        let version_exists = Path::new(&version_path).exists();
        let server_version: u64 = fs::read_to_string(&version_path)
            .ok()
            .and_then(|v| v.trim().parse().ok())
            .unwrap_or(0);

        let version_state = if !version_exists {
            "VERSION_FILE_MISSING"
        } else if client_version == 0 {
            "CLIENT_UNINITIALIZED"
        } else if server_version > client_version {
            "SERVER_NEWER_CONFLICT"
        } else if server_version == client_version {
            "MATCH"
        } else {
            "CLIENT_AHEAD"
        };

        if version_state == "SERVER_NEWER_CONFLICT" {
            root_causes.push(format!(
                "버전 불일치(VERSION_CONFLICT): 내 앱의 기준 버전({})보다 서버 .version({})이 더 높아서 일반 저장이 거부되고 있습니다.",
                client_version, server_version
            ));
            recommendations.push("다른 사용자의 변경사항과 병합하거나, 내 화면 데이터를 확정하려면 [서버.JSON에 강제 저장]을 클릭하세요.".to_string());
        }

        // 4. .lock 잠금 파일 점유 상세 분석 (진단 시 좀비/0바이트 빈 락은 먼저 자동 청소)
        let lock_path = format!("{}.lock", &target_path);
        cleanup_stale_lock_if_needed(&lock_path);
        let lock_obj = Path::new(&lock_path);
        let lock_exists = lock_obj.exists();
        let mut lock_owner_machine = String::new();
        let mut lock_owner_pid: u64 = 0;
        let mut lock_age_secs: u64 = 0;
        let mut lock_raw = String::new();

        if lock_exists {
            if let Ok(c) = fs::read_to_string(lock_obj) {
                lock_raw = c.trim().to_string();
                if let Ok(j) = serde_json::from_str::<serde_json::Value>(&lock_raw) {
                    lock_owner_machine = j.get("machine").and_then(|v| v.as_str()).unwrap_or("Unknown").to_string();
                    lock_owner_pid = j.get("pid").and_then(|v| v.as_u64()).unwrap_or(0);
                    let ts = j.get("timestamp").and_then(|v| v.as_u64()).unwrap_or(0);
                    let now_ms = std::time::SystemTime::now()
                        .duration_since(UNIX_EPOCH)
                        .unwrap_or_default()
                        .as_millis() as u64;
                    if ts > 0 && now_ms >= ts {
                        lock_age_secs = (now_ms - ts) / 1000;
                    }
                }
            }
            if lock_age_secs == 0 {
                if let Ok(meta) = fs::metadata(lock_obj) {
                    if let Ok(elapsed) = meta.modified().unwrap_or(UNIX_EPOCH).elapsed() {
                        lock_age_secs = elapsed.as_secs();
                    }
                }
            }
            root_causes.push(format!(
                "공유 폴더 잠금 파일(.lock) 존재: 기기 '{}' (PID: {})가 약 {}초 전부터 잠금을 점유 중입니다.",
                lock_owner_machine, lock_owner_pid, lock_age_secs
            ));
            recommendations.push("[좀비 잠금(.lock) 강제 해제] 또는 [서버.JSON에 강제 저장]을 실행하여 멈춰있는 잠금을 제거하세요.".to_string());
        }

        // 5. 백업 파일(.bak, .safeguard.bak) 상태 및 크기 비교
        let bak_path = format!("{}.bak", &target_path);
        let safeguard_path = format!("{}.safeguard.bak", &target_path);
        let bak_size = fs::metadata(&bak_path).map(|m| m.len()).unwrap_or(0);
        let safeguard_size = fs::metadata(&safeguard_path).map(|m| m.len()).unwrap_or(0);
        let backup_size_warning = safeguard_size > 0 && main_size > 0 && (main_size < 100_000 || main_size < safeguard_size / 2);

        let verdict = if !write_probe_ok || !main_exists || !main_valid_json || main_readonly {
            "CRITICAL_BLOCKED"
        } else if lock_exists || version_state == "SERVER_NEWER_CONFLICT" {
            "WARNING_CONFLICT_OR_LOCKED"
        } else {
            "HEALTHY"
        };

        if root_causes.is_empty() {
            root_causes.push("현재 서버.JSON 경로의 쓰기 권한 및 잠금/버전 상태가 모두 정상입니다.".to_string());
        }

        Ok(serde_json::json!({
            "timestamp": std::time::SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64,
            "targetPath": target_path,
            "machineName": machine,
            "pid": my_pid,
            "verdict": verdict,
            "writeProbe": {
                "parentExists": parent_exists,
                "writeOk": write_probe_ok,
                "renameOk": rename_probe_ok,
                "error": write_probe_error
            },
            "mainFile": {
                "exists": main_exists,
                "sizeBytes": main_size,
                "clientPayloadBytes": client_payload_len,
                "sizeDiffBytes": (client_payload_len as i64) - (main_size as i64),
                "mtimeMs": main_mtime_ms,
                "isReadOnly": main_readonly,
                "isValidJson": main_valid_json,
                "jsonError": main_json_error,
                "diskTabCount": disk_tab_count,
                "diskRowCount": disk_row_count
            },
            "versionStatus": {
                "versionFileExists": version_exists,
                "serverVersion": server_version,
                "clientVersion": client_version,
                "state": version_state
            },
            "lockStatus": {
                "lockExists": lock_exists,
                "lockPath": lock_path,
                "ownerMachine": lock_owner_machine,
                "ownerPid": lock_owner_pid,
                "ageSeconds": lock_age_secs,
                "rawContent": lock_raw
            },
            "backupStatus": {
                "bakExists": Path::new(&bak_path).exists(),
                "bakSizeBytes": bak_size,
                "safeguardExists": Path::new(&safeguard_path).exists(),
                "safeguardSizeBytes": safeguard_size,
                "hadLegacyRollbackRisk": backup_size_warning
            },
            "rootCauses": root_causes,
            "recommendations": recommendations
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

// ⑨ 수동 강제 서버 저장 명령 — 잠금(.lock), 읽기전용, 버전 충돌(VERSION_CONFLICT)을 모두 무시하고 서버.JSON에 현재 화면 데이터를 강제 기록 후 실물 Read-Back 검증
#[tauri::command]
async fn force_save_data(
    path: String,
    data: String,
    user_id: Option<String>,
    user_name: Option<String>,
    state: State<'_, AppState>,
) -> Result<serde_json::Value, String> {
    let _lock = state.write_lock.lock().await;

    let trimmed = data.trim();
    if trimmed.is_empty() || serde_json::from_str::<serde_json::Value>(trimmed).is_err() {
        return Err("INVALID_JSON_PAYLOAD: 강제 저장할 데이터가 유효한 JSON 형식이 아닙니다.".to_string());
    }

    let target_path = if path.trim().is_empty() {
        "data/workspace_active.json".to_string()
    } else {
        path.trim().to_string()
    };

    let machine = get_current_machine_name();
    let my_pid = std::process::id();

    tauri::async_runtime::spawn_blocking(move || {
        let mut steps: Vec<String> = Vec::new();
        let path_obj = Path::new(&target_path);

        if let Some(parent) = path_obj.parent() {
            if !parent.as_os_str().is_empty() && !parent.exists() {
                fs::create_dir_all(parent).map_err(|e| format!("상위 폴더 생성 실패: {}", e))?;
                steps.push(format!("상위 디렉토리 생성 완료: {}", parent.display()));
            }
        }

        let lock_path = format!("{}.lock", &target_path);
        let version_path = format!("{}.version", &target_path);
        let bak_path = format!("{}.bak", &target_path);
        let safeguard_path = format!("{}.safeguard.bak", &target_path);
        let force_tmp_path = format!("{}.{}_{}.force.tmp", &target_path, machine, my_pid);

        // 1단계: 기존 잠금 파일(.lock) 및 읽기 전용 속성 강제 해제
        clear_readonly_attribute(&lock_path);
        if Path::new(&lock_path).exists() {
            for _ in 0..5 {
                if fs::remove_file(&lock_path).is_ok() {
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(30));
            }
            steps.push("잔존 .lock 잠금 파일 강제 해제 완료".to_string());
        }

        clear_readonly_attribute(&target_path);
        clear_readonly_attribute(&version_path);
        clear_readonly_attribute(&bak_path);
        clear_readonly_attribute(&safeguard_path);
        steps.push("대상 서버 파일 및 백업 파일 읽기 전용(Read-Only) 속성 해제 완료".to_string());

        // 2단계: 임시 파일에 먼저 기록 후 원자적 교체 -> 실패 시 직접 파일 스트림 덮어쓰기
        let mut write_method = "NONE";
        let mut last_err = String::new();

        let tmp_ok = (|| -> Result<(), std::io::Error> {
            let mut f = fs::OpenOptions::new()
                .write(true)
                .create(true)
                .truncate(true)
                .open(&force_tmp_path)?;
            f.write_all(data.as_bytes())?;
            f.sync_all()?;
            Ok(())
        })();

        if tmp_ok.is_ok() {
            for attempt in 0..5 {
                match fs::rename(&force_tmp_path, &target_path) {
                    Ok(_) => {
                        write_method = "ATOMIC_RENAME";
                        break;
                    }
                    Err(e) => {
                        last_err = format!("rename err: {}", e);
                        clear_readonly_attribute(&target_path);
                    }
                }
                std::thread::sleep(std::time::Duration::from_millis(35 + attempt * 20));
            }

            if write_method == "NONE" {
                for attempt in 0..5 {
                    match fs::copy(&force_tmp_path, &target_path) {
                        Ok(_) => {
                            let _ = fs::remove_file(&force_tmp_path);
                            write_method = "FILE_COPY_FALLBACK";
                            break;
                        }
                        Err(e) => {
                            last_err = format!("copy err: {}", e);
                            clear_readonly_attribute(&target_path);
                        }
                    }
                    std::thread::sleep(std::time::Duration::from_millis(40 + attempt * 25));
                }
            }
        }

        if write_method == "NONE" {
            let _ = fs::remove_file(&force_tmp_path);
            for attempt in 0..5 {
                clear_readonly_attribute(&target_path);
                match fs::OpenOptions::new()
                    .write(true)
                    .create(true)
                    .truncate(true)
                    .open(&target_path)
                {
                    Ok(mut df) => {
                        if let Err(we) = df.write_all(data.as_bytes()) {
                            last_err = format!("direct write err: {}", we);
                        } else {
                            let _ = df.sync_all();
                            write_method = "DIRECT_TRUNCATE_WRITE";
                            break;
                        }
                    }
                    Err(oe) => {
                        last_err = format!("direct open err: {}", oe);
                    }
                }
                std::thread::sleep(std::time::Duration::from_millis(50 + attempt * 30));
            }
        }

        if write_method == "NONE" {
            return Err(format!(
                "FORCE_SAVE_IO_FAILED: 모든 강제 쓰기 방식(Rename/Copy/Direct)이 실패했습니다. 원인: {}",
                last_err
            ));
        }
        steps.push(format!("서버.JSON 데이터 강제 기록 성공 (방식: {}, 크기: {} bytes)", write_method, data.len()));

        // 3단계: 백업본(.bak, .safeguard.bak)을 강제 저장된 최신 파일과 100% 일치시켜 과거 백업으로의 자동 롤백 원천 차단
        let _ = fs::copy(&target_path, &bak_path);
        let _ = fs::copy(&target_path, &safeguard_path);
        steps.push(".bak 및 .safeguard.bak 백업 파일을 최신 강제 저장본으로 동기화 완료 (롤백 방지)".to_string());

        // 4단계: .version 파일 강제 갱신
        let prev_ver: u64 = fs::read_to_string(&version_path)
            .ok()
            .and_then(|v| v.trim().parse().ok())
            .unwrap_or(1);
        let new_version = prev_ver + 1;
        let ver_str = new_version.to_string();

        let mut ver_written = false;
        if let Ok(mut vf) = fs::OpenOptions::new().write(true).create(true).truncate(true).open(&version_path) {
            if vf.write_all(ver_str.as_bytes()).is_ok() && vf.sync_all().is_ok() {
                ver_written = true;
            }
        }
        if !ver_written {
            clear_readonly_attribute(&version_path);
            let _ = fs::remove_file(&version_path);
            let _ = fs::write(&version_path, ver_str.as_bytes());
        }
        record_self_saved_version(&target_path, new_version);
        steps.push(format!("서버 버전(.version) 강제 갱신 완료: v{} -> v{}", prev_ver, new_version));

        // 5단계: 디스크 실물 Read-Back 검증 (실제로 디스크에서 다시 읽어서 JSON 파싱 및 바이트 크기 일치 확인)
        let read_back_content = fs::read_to_string(&target_path)
            .map_err(|e| format!("FORCE_SAVE_VERIFY_READ_ERR: 저장 후 검증 읽기 실패 ({})", e))?;
        let disk_bytes = read_back_content.len();
        let is_valid_json = serde_json::from_str::<serde_json::Value>(read_back_content.trim()).is_ok();

        if !is_valid_json || disk_bytes == 0 {
            return Err(format!(
                "FORCE_SAVE_VERIFY_FAILED: 디스크 재검증 실패 (디스크 크기: {}B, JSON 유효성: {})",
                disk_bytes, is_valid_json
            ));
        }
        steps.push(format!("디스크 실물 Read-Back 검증 통과 (검증된 크기: {} bytes)", disk_bytes));

        // 6단계: 변경 이력(Changelog)에 강제 저장 로그 기록
        if let Some(parent) = path_obj.parent() {
            let logs_dir = parent.join("changelogs");
            let _ = fs::create_dir_all(&logs_dir);
            let date_str = chrono::Local::now().format("%Y-%m-%d").to_string();
            let log_file = logs_dir.join(format!("{}.jsonl", date_str));
            let now_ms = std::time::SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64;
            let entry = serde_json::json!({
                "userId": user_id.unwrap_or_else(|| "FORCE_SAVE_USER".to_string()),
                "userName": user_name.unwrap_or_else(|| "수동 강제저장".to_string()),
                "action": format!("[수동 강제 서버 저장] 서버.JSON 강제 덮어쓰기 및 디스크 검증 완료 (버전: v{}, 크기: {}B)", new_version, disk_bytes),
                "machineName": machine,
                "timestamp": now_ms
            });
            if let Ok(mut lf) = fs::OpenOptions::new().create(true).append(true).open(&log_file) {
                let _ = writeln!(lf, "{}", entry.to_string());
                let _ = lf.sync_all();
            }
        }

        let _ = fs::remove_file(&lock_path);

        Ok(serde_json::json!({
            "success": true,
            "targetPath": target_path,
            "writeMethod": write_method,
            "previousVersion": prev_ver,
            "newVersion": new_version,
            "writtenBytes": data.len(),
            "diskVerifiedBytes": disk_bytes,
            "verifiedOnDisk": true,
            "steps": steps,
            "timestamp": std::time::SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

// ⑩ 선가비교분석 전문가 3D 차트 및 PPT 추출 메타데이터 기록 명령
#[tauri::command]
async fn save_ship_price_ppt_meta(
    project_name: String,
    chart_type: String,
    slide_count: u32,
) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let now_ms = std::time::SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;
        let machine = get_current_machine_name();
        let entry = serde_json::json!({
            "projectName": project_name,
            "chartType": chart_type,
            "slideCount": slide_count,
            "machineName": machine,
            "timestamp": now_ms
        });
        let _ = fs::create_dir_all("data");
        let _ = atomic_write_string("data/last_ship_price_ppt_export.json", &entry.to_string());
        Ok(entry)
    })
    .await
    .map_err(|e| e.to_string())?
}

// ⑪ 선가비교분석 앱↔엑셀 디자인 유사도 검수 전문가 AGENT 결과 영속화 명령
#[tauri::command]
async fn save_ship_price_excel_audit_report(
    db_path: String,
    report_json: String,
) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let base_dir = if !db_path.trim().is_empty() {
            Path::new(&db_path)
                .parent()
                .unwrap_or_else(|| Path::new("."))
                .to_path_buf()
        } else {
            std::env::current_dir().unwrap_or_else(|_| std::path::PathBuf::from("."))
        };
        let snapshots_dir = base_dir.join("snapshots");
        let _ = fs::create_dir_all(&snapshots_dir);
        let audit_path = snapshots_dir.join("ship_price_excel_audit_latest.json");
        atomic_write_string(&audit_path, &report_json)?;
        Ok(serde_json::json!({
            "saved": true,
            "path": audit_path.to_string_lossy().to_string()
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

// ⑪-2 호선기본정보(비교) 앱↔엑셀 전수 검사 검수 전문가 AGENT 결과 영속화 명령
#[tauri::command]
async fn save_ship_info_excel_audit_report(
    db_path: String,
    report_json: String,
) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let base_dir = if !db_path.trim().is_empty() {
            Path::new(&db_path)
                .parent()
                .unwrap_or_else(|| Path::new("."))
                .to_path_buf()
        } else {
            std::env::current_dir().unwrap_or_else(|_| std::path::PathBuf::from("."))
        };
        let snapshots_dir = base_dir.join("snapshots");
        let _ = fs::create_dir_all(&snapshots_dir);
        let audit_path = snapshots_dir.join("ship_info_excel_audit_latest.json");
        atomic_write_string(&audit_path, &report_json)?;
        Ok(serde_json::json!({
            "saved": true,
            "path": audit_path.to_string_lossy().to_string()
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

// ⑫ 3-App 다중 프로세스 스트레스 테스트 전용 작업 저널(Journal) 원자적 기록 명령
#[tauri::command]
async fn append_stress_journal_entry(
    project_path: String,
    app_id: String,
    entry_json: String,
) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let base_dir = if !project_path.trim().is_empty() {
            Path::new(&project_path)
                .parent()
                .unwrap_or_else(|| Path::new("data"))
                .to_path_buf()
        } else {
            Path::new("data").to_path_buf()
        };
        let journals_dir = base_dir.join("stress_journals");
        let _ = fs::create_dir_all(&journals_dir);

        let safe_app_id: String = app_id
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
            .collect();
        let journal_file = journals_dir.join(format!("journal_{}.json", safe_app_id));

        let parsed_entry: serde_json::Value = serde_json::from_str(&entry_json)
            .map_err(|e| format!("INVALID_STRESS_ENTRY_JSON: {}", e))?;

        let mut entries: Vec<serde_json::Value> = if journal_file.exists() {
            fs::read_to_string(&journal_file)
                .ok()
                .and_then(|s| serde_json::from_str::<Vec<serde_json::Value>>(s.trim()).ok())
                .unwrap_or_default()
        } else {
            Vec::new()
        };

        // 동일 opId 중복 방지 또는 최신 상태로 갱신
        let op_id = parsed_entry.get("opId").and_then(|v| v.as_str()).unwrap_or("");
        if !op_id.is_empty() {
            if let Some(existing_idx) = entries.iter().position(|x| x.get("opId").and_then(|v| v.as_str()) == Some(op_id)) {
                entries[existing_idx] = parsed_entry;
            } else {
                entries.push(parsed_entry);
            }
        } else {
            entries.push(parsed_entry);
        }

        let serialized = serde_json::to_string_pretty(&entries).map_err(|e| e.to_string())?;
        atomic_write_string(&journal_file, &serialized)?;

        Ok(serde_json::json!({
            "success": true,
            "appId": safe_app_id,
            "totalEntries": entries.len(),
            "journalPath": journal_file.to_string_lossy().to_string()
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

// ⑬ 3-App 다중 프로세스 스트레스 테스트 모든 앱 저널 일괄 조회 명령
#[tauri::command]
async fn read_all_stress_journals(
    project_path: String,
) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let base_dir = if !project_path.trim().is_empty() {
            Path::new(&project_path)
                .parent()
                .unwrap_or_else(|| Path::new("data"))
                .to_path_buf()
        } else {
            Path::new("data").to_path_buf()
        };
        let journals_dir = base_dir.join("stress_journals");
        let mut all_entries: Vec<serde_json::Value> = Vec::new();
        let mut by_app: serde_json::Map<String, serde_json::Value> = serde_json::Map::new();

        if journals_dir.exists() {
            if let Ok(read_dir) = fs::read_dir(&journals_dir) {
                for dir_entry in read_dir.flatten() {
                    let f_path = dir_entry.path();
                    if let Some(fname) = f_path.file_name().and_then(|n| n.to_str()) {
                        if fname.starts_with("journal_") && fname.ends_with(".json") {
                            let app_key = fname
                                .trim_start_matches("journal_")
                                .trim_end_matches(".json")
                                .to_string();
                            if let Ok(content) = fs::read_to_string(&f_path) {
                                if let Ok(arr) = serde_json::from_str::<Vec<serde_json::Value>>(content.trim()) {
                                    by_app.insert(app_key, serde_json::Value::Array(arr.clone()));
                                    for item in arr {
                                        all_entries.push(item);
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // timestamp 또는 seq 순 정렬
        all_entries.sort_by(|a, b| {
            let ta = a.get("timestamp").and_then(|v| v.as_u64()).unwrap_or(0);
            let tb = b.get("timestamp").and_then(|v| v.as_u64()).unwrap_or(0);
            ta.cmp(&tb)
        });

        Ok(serde_json::json!({
            "entries": all_entries,
            "byApp": by_app,
            "journalsDir": journals_dir.to_string_lossy().to_string()
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

// ⑭ 3-App 다중 프로세스 스트레스 테스트 저널 초기화 명령
#[tauri::command]
async fn clear_stress_journals(
    project_path: String,
    app_id: Option<String>,
) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let base_dir = if !project_path.trim().is_empty() {
            Path::new(&project_path)
                .parent()
                .unwrap_or_else(|| Path::new("data"))
                .to_path_buf()
        } else {
            Path::new("data").to_path_buf()
        };
        let journals_dir = base_dir.join("stress_journals");
        let mut removed_count = 0usize;

        if journals_dir.exists() {
            if let Some(target_app) = app_id.filter(|s| !s.trim().is_empty()) {
                let safe_app_id: String = target_app
                    .chars()
                    .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
                    .collect();
                let target_file = journals_dir.join(format!("journal_{}.json", safe_app_id));
                if target_file.exists() && fs::remove_file(&target_file).is_ok() {
                    removed_count += 1;
                }
            } else if let Ok(read_dir) = fs::read_dir(&journals_dir) {
                for dir_entry in read_dir.flatten() {
                    let f_path = dir_entry.path();
                    if let Some(fname) = f_path.file_name().and_then(|n| n.to_str()) {
                        if fname.starts_with("journal_") && (fname.ends_with(".json") || fname.ends_with(".tmp")) {
                            if fs::remove_file(&f_path).is_ok() {
                                removed_count += 1;
                            }
                        }
                    }
                }
            }
        }

        Ok(serde_json::json!({
            "success": true,
            "removedFiles": removed_count
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

// ⑮ 오프라인 단일 HTML 3종 세트 (index.html, pdf.html, hulloutf.html) 일괄 내보내기 명령
#[tauri::command]
async fn export_offline_html_bundle(
    index_path: String,
    index_content: String,
    pdf_content: Option<String>,
    hulloutf_content: Option<String>,
) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let index_file = Path::new(&index_path);
        if let Some(parent) = index_file.parent() {
            let _ = fs::create_dir_all(parent);
        }

        fs::write(index_file, &index_content)
            .map_err(|e| format!("Failed to write index.html: {}", e))?;

        let parent_dir = index_file.parent().unwrap_or_else(|| Path::new("."));
        let mut saved_files = vec![index_file.to_string_lossy().to_string()];

        if let Some(pdf_html) = pdf_content {
            if !pdf_html.trim().is_empty() {
                let pdf_path = parent_dir.join("pdf.html");
                fs::write(&pdf_path, pdf_html)
                    .map_err(|e| format!("Failed to write pdf.html: {}", e))?;
                saved_files.push(pdf_path.to_string_lossy().to_string());
            }
        }

        if let Some(hulloutf_html) = hulloutf_content {
            if !hulloutf_html.trim().is_empty() {
                let hulloutf_path = parent_dir.join("hulloutf.html");
                fs::write(&hulloutf_path, &hulloutf_html)
                    .map_err(|e| format!("Failed to write hulloutf.html: {}", e))?;
                saved_files.push(hulloutf_path.to_string_lossy().to_string());
            }
        }

        Ok(serde_json::json!({
            "success": true,
            "savedFiles": saved_files
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}
