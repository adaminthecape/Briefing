use serde::Serialize;
#[cfg(not(target_os = "android"))]
use std::path::{Path, PathBuf};
#[cfg(not(target_os = "android"))]
use std::sync::Arc;
#[cfg(not(target_os = "android"))]
use tauri::{AppHandle, Manager, State};
#[cfg(not(target_os = "android"))]
use tokio::sync::Mutex;
#[cfg(not(target_os = "android"))]
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SttModelInfo {
    pub id: String,
    pub name: String,
    pub size_bytes: Option<u64>,
}

#[cfg(not(target_os = "android"))]
struct CachedModel {
    id: String,
    ctx: Arc<WhisperContext>,
}

pub struct SttState {
    #[cfg(not(target_os = "android"))]
    cached: Arc<Mutex<Option<CachedModel>>>,
}

impl SttState {
    pub fn new() -> Self {
        Self {
            #[cfg(not(target_os = "android"))]
            cached: Arc::new(Mutex::new(None)),
        }
    }
}

#[cfg(not(target_os = "android"))]
fn whisper_models_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data directory: {}", e))?;
    Ok(base.join("models").join("whisper"))
}

#[cfg(not(target_os = "android"))]
fn format_model_name(filename: &str) -> String {
    let stem = filename.strip_suffix(".bin").unwrap_or(filename);
    let clean = stem.strip_prefix("ggml-").unwrap_or(stem);
    clean.to_string()
}

#[cfg(not(target_os = "android"))]
fn scan_models(dir: &Path) -> Result<Vec<SttModelInfo>, String> {
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let entries = std::fs::read_dir(dir)
        .map_err(|e| format!("Failed to read STT models directory {}: {}", dir.display(), e))?;
    let mut models = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
            continue;
        };
        if !ext.eq_ignore_ascii_case("bin") {
            continue;
        }
        let Some(filename) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if filename.starts_with("for-tests-") {
            continue;
        }
        let size_bytes = entry.metadata().ok().map(|m| m.len());
        models.push(SttModelInfo {
            id: filename.to_string(),
            name: format_model_name(filename),
            size_bytes,
        });
    }
    models.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(models)
}

#[cfg(not(target_os = "android"))]
fn validate_model_id(id: &str) -> Result<&str, String> {
    let trimmed = id.trim();
    if trimmed.is_empty()
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains("..")
    {
        return Err(format!("Invalid STT model identifier: \"{}\"", id));
    }
    Ok(trimmed)
}

#[cfg(not(target_os = "android"))]
fn resolve_model_path(dir: &Path, requested: Option<&str>) -> Result<(String, PathBuf), String> {
    if let Some(raw_id) = requested {
        let id = validate_model_id(raw_id)?;
        let path = dir.join(id);
        if !path.is_file() {
            return Err(format!(
                "STT model \"{}\" was not found in {}.",
                id,
                dir.display()
            ));
        }
        return Ok((id.to_string(), path));
    }

    let available = scan_models(dir)?;
    let preferred = ["ggml-tiny.en.bin", "ggml-tiny.bin", "ggml-base.en.bin"];
    for candidate in preferred {
        if available.iter().any(|m| m.id == candidate) {
            return Ok((candidate.to_string(), dir.join(candidate)));
        }
    }
    if let Some(first) = available.into_iter().next() {
        return Ok((first.id.clone(), dir.join(&first.id)));
    }

    Err(format!(
        "No Whisper GGML model (.bin) found in {}. Place a ggml-*.bin model file there.",
        dir.display()
    ))
}

#[cfg(not(target_os = "android"))]
fn load_whisper_context(path_str: &str) -> Result<Arc<WhisperContext>, String> {
    whisper_rs::install_logging_hooks();
    let started = std::time::Instant::now();
    let gpu_params = WhisperContextParameters::default();
    if !gpu_params.use_gpu {
        let ctx = WhisperContext::new_with_params(path_str, gpu_params)
            .map(Arc::new)
            .map_err(|e| format!("Failed to load Whisper model {}: {}", path_str, e))?;
        log::info!(
            "Loaded Whisper model {} on CPU in {}ms",
            path_str,
            started.elapsed().as_millis()
        );
        return Ok(ctx);
    }

    match WhisperContext::new_with_params(path_str, gpu_params) {
        Ok(ctx) => {
            log::info!(
                "Loaded Whisper model {} with GPU enabled in {}ms",
                path_str,
                started.elapsed().as_millis()
            );
            Ok(Arc::new(ctx))
        }
        Err(gpu_err) => {
            log::warn!(
                "Failed to load Whisper model {} with GPU ({}), falling back to CPU",
                path_str,
                gpu_err
            );
            let cpu_started = std::time::Instant::now();
            let mut cpu_params = WhisperContextParameters::default();
            cpu_params.use_gpu(false);
            let ctx = WhisperContext::new_with_params(path_str, cpu_params)
                .map(Arc::new)
                .map_err(|cpu_err| {
                    format!(
                        "Failed to load Whisper model {} (GPU: {}; CPU fallback: {})",
                        path_str, gpu_err, cpu_err
                    )
                })?;
            log::info!(
                "Loaded Whisper model {} on CPU fallback in {}ms",
                path_str,
                cpu_started.elapsed().as_millis()
            );
            Ok(ctx)
        }
    }
}

#[cfg(not(target_os = "android"))]
#[tauri::command]
pub fn stt_list_models(app: AppHandle) -> Result<Vec<SttModelInfo>, String> {
    let dir = whisper_models_dir(&app)?;
    scan_models(&dir)
}

#[cfg(target_os = "android")]
#[tauri::command]
pub fn stt_list_models() -> Result<Vec<SttModelInfo>, String> {
    Ok(Vec::new())
}

#[cfg(not(target_os = "android"))]
#[tauri::command]
pub async fn stt_transcribe(
    app: AppHandle,
    state: State<'_, SttState>,
    request: tauri::ipc::Request<'_>,
) -> Result<String, String> {
    let raw_bytes = match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => bytes.as_slice(),
        tauri::ipc::InvokeBody::Json(_) => {
            return Err("stt_transcribe expects raw float32 PCM bytes.".to_string());
        }
    };

    if raw_bytes.is_empty() {
        return Ok(String::new());
    }
    if raw_bytes.len() % 4 != 0 {
        return Err(format!(
            "Audio buffer byte length ({}) must be a multiple of 4 (float32 PCM).",
            raw_bytes.len()
        ));
    }

    let samples: Vec<f32> = raw_bytes
        .chunks_exact(4)
        .map(|chunk| f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]))
        .collect();

    let requested_model = request
        .headers()
        .get("x-stt-model")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let language = request
        .headers()
        .get("x-stt-language")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let dir = whisper_models_dir(&app)?;
    let (model_id, model_path) = resolve_model_path(&dir, requested_model.as_deref())?;

    let cached_arc = Arc::clone(&state.cached);
    let ctx = {
        let mut guard = cached_arc.lock().await;
        if let Some(existing) = guard.as_ref()
            && existing.id == model_id
        {
            Arc::clone(&existing.ctx)
        } else {
            // Drop any previously loaded model before loading the new one to save RAM on mobile.
            *guard = None;
            let path_str = model_path.to_string_lossy().to_string();
            let loaded = tokio::task::spawn_blocking(move || load_whisper_context(&path_str))
            .await
            .map_err(|e| format!("Whisper model load task failed: {}", e))??;

            *guard = Some(CachedModel {
                id: model_id,
                ctx: Arc::clone(&loaded),
            });
            loaded
        }
    };

    tokio::task::spawn_blocking(move || {
        let started = std::time::Instant::now();
        let sample_count = samples.len();
        let mut whisper_state = ctx
            .create_state()
            .map_err(|e| format!("Failed to create Whisper state: {}", e))?;

        let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
        // let threads = std::thread::available_parallelism()
        //     .map(|n| n.get().min(4) as i32)
        //     .unwrap_or(4);
        // params.set_n_threads(threads);
        params.set_n_threads(4);
        params.set_print_progress(false);
        params.set_print_realtime(false);
        params.set_print_special(false);
        params.set_print_timestamps(false);
        params.set_translate(false);

        match language.as_deref() {
            Some("auto") => params.set_language(None),
            Some(lang) => params.set_language(Some(lang)),
            None => params.set_language(Some("en")),
        }

        whisper_state
            .full(params, &samples)
            .map_err(|e| format!("Whisper transcription failed: {}", e))?;

        log::info!(
            "Whisper transcribed {} samples ({:.2}s audio) in {}ms",
            sample_count,
            sample_count as f64 / 16000.0,
            started.elapsed().as_millis()
        );

        let mut out = String::new();
        for segment in whisper_state.as_iter() {
            let text = segment.to_string();
            let trimmed = text.trim();
            if !trimmed.is_empty() {
                if !out.is_empty() {
                    out.push(' ');
                }
                out.push_str(trimmed);
            }
        }
        Ok(out)
    })
    .await
    .map_err(|e| format!("Whisper transcription task failed: {}", e))?
}

#[cfg(target_os = "android")]
#[tauri::command]
pub async fn stt_transcribe() -> Result<String, String> {
    Err("Desktop Whisper STT is not used on Android; use tauri-plugin-stt.".to_string())
}
