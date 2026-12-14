mod reminders;
mod secrets;
mod stt;

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::time::Duration;
use tauri::Emitter;

#[tauri::command]
fn get_env_var(key: String) -> Result<String, String> {
    std::env::var(&key).map_err(|_| format!("Environment variable {} not found", key))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LlmToolDefinition {
    name: String,
    description: String,
    parameters: serde_json::Value,
}

#[derive(Deserialize, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct LlmToolCall {
    id: String,
    name: String,
    arguments: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LlmChatMessage {
    role: String,
    content: String,
    tool_calls: Option<Vec<LlmToolCall>>,
    tool_call_id: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LlmChatRequest {
    base_url: String,
    api_key_ref: String,
    model: String,
    messages: Vec<LlmChatMessage>,
    tools: Vec<LlmToolDefinition>,
    timeout_ms: u64,
    thinking: Option<serde_json::Value>,
    stream_id: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LlmChatReply {
    content: String,
    reasoning: Option<String>,
    reasoning_tokens: Option<u64>,
    tool_calls: Vec<LlmToolCall>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LlmDeltaEvent {
    stream_id: String,
    text: String,
}

#[derive(Default)]
struct PartialToolCall {
    id: String,
    name: String,
    arguments: String,
}

/// Merges OpenAI-style SSE chat chunks into a final reply, mirroring `readChatStream` in `src/core/llm/openai.ts`.
#[derive(Default)]
struct ChatStreamAccumulator {
    content: String,
    reasoning: Option<String>,
    reasoning_tokens: Option<u64>,
    tool_calls: BTreeMap<u64, PartialToolCall>,
    saw_delta: bool,
}

impl ChatStreamAccumulator {
    fn apply_chunk(&mut self, chunk: &serde_json::Value, on_delta: &mut dyn FnMut(&str)) -> Result<(), String> {
        if let Some(message) = chunk.get("error") {
            let detail = message.get("message").and_then(|m| m.as_str()).unwrap_or("unknown error");
            return Err(format!("The AI provider reported an error: {}", detail));
        }

        if let Some(tokens) = chunk
            .get("usage")
            .and_then(|u| u.get("completion_tokens_details"))
            .and_then(|d| d.get("reasoning_tokens"))
            .and_then(|t| t.as_u64())
        {
            self.reasoning_tokens = Some(tokens);
        }

        let Some(delta) = chunk.get("choices").and_then(|c| c.get(0)).and_then(|c| c.get("delta")) else {
            return Ok(());
        };
        self.saw_delta = true;

        if let Some(text) = delta.get("content").and_then(|c| c.as_str()) {
            if !text.is_empty() {
                self.content.push_str(text);
                on_delta(text);
            }
        }

        if let Some(text) = delta.get("reasoning").and_then(|r| r.as_str()) {
            self.reasoning.get_or_insert_with(String::new).push_str(text);
        }

        if let Some(calls) = delta.get("tool_calls").and_then(|t| t.as_array()) {
            for call in calls {
                let index = call.get("index").and_then(|i| i.as_u64()).unwrap_or(0);
                let entry = self.tool_calls.entry(index).or_default();
                if let Some(id) = call.get("id").and_then(|v| v.as_str()).filter(|v| !v.is_empty()) {
                    entry.id = id.to_string();
                }
                if let Some(func) = call.get("function") {
                    if let Some(name) = func.get("name").and_then(|v| v.as_str()).filter(|v| !v.is_empty()) {
                        entry.name = name.to_string();
                    }
                    if let Some(args) = func.get("arguments").and_then(|v| v.as_str()) {
                        entry.arguments.push_str(args);
                    }
                }
            }
        }

        Ok(())
    }

    fn into_reply(self) -> Result<LlmChatReply, String> {
        if !self.saw_delta {
            return Err("The AI provider returned an unexpected response.".to_string());
        }
        let tool_calls = self
            .tool_calls
            .into_values()
            .filter(|call| !call.name.is_empty())
            .map(|call| LlmToolCall {
                id: call.id,
                name: call.name,
                arguments: call.arguments,
            })
            .collect();
        Ok(LlmChatReply {
            content: self.content,
            reasoning: self.reasoning,
            reasoning_tokens: self.reasoning_tokens,
            tool_calls,
        })
    }
}

/// Handles one SSE line. Returns `true` when the `[DONE]` sentinel is reached.
fn process_sse_line(line: &[u8], accumulator: &mut ChatStreamAccumulator, on_delta: &mut dyn FnMut(&str)) -> Result<bool, String> {
    let text = String::from_utf8_lossy(line);
    let Some(data) = text.trim().strip_prefix("data:") else {
        return Ok(false);
    };
    let data = data.trim();
    if data == "[DONE]" {
        return Ok(true);
    }
    if data.is_empty() {
        return Ok(false);
    }
    let chunk: serde_json::Value =
        serde_json::from_str(data).map_err(|e| format!("Failed to parse AI stream chunk: {}", e))?;
    accumulator.apply_chunk(&chunk, on_delta)?;
    Ok(false)
}

#[cfg(test)]
mod stream_tests {
    use super::*;

    fn feed(lines: &[&str], on_delta: &mut dyn FnMut(&str)) -> Result<LlmChatReply, String> {
        let mut acc = ChatStreamAccumulator::default();
        for line in lines {
            if process_sse_line(line.as_bytes(), &mut acc, on_delta)? {
                break;
            }
        }
        acc.into_reply()
    }

    #[test]
    fn reports_content_deltas_and_joins_them() {
        let mut seen: Vec<String> = Vec::new();
        let reply = feed(
            &[
                ": keep-alive",
                "event: message",
                "",
                r#"data: {"choices":[{"delta":{"content":"Hel"}}]}"#,
                r#"data: {"choices":[{"delta":{"content":"lo"}}]}"#,
                "data: [DONE]",
                r#"data: {"choices":[{"delta":{"content":"ignored"}}]}"#,
            ],
            &mut |text| seen.push(text.to_string()),
        )
        .unwrap();

        assert_eq!(seen, vec!["Hel", "lo"]);
        assert_eq!(reply.content, "Hello");
    }

    #[test]
    fn merges_tool_call_fragments_by_index_and_drops_nameless_calls() {
        let reply = feed(
            &[
                r#"data: {"choices":[{"delta":{"tool_calls":[{"index":1,"id":"call_b","function":{"name":"move_task","arguments":""}}]}}]}"#,
                r#"data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_a","function":{"name":"search_tasks","arguments":"{\"query\":"}}]}}]}"#,
                r#"data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\"x\"}"}}]}}]}"#,
                r#"data: {"choices":[{"delta":{"tool_calls":[{"index":1,"function":{"arguments":"{}"}}]}}]}"#,
                r#"data: {"choices":[{"delta":{"tool_calls":[{"index":2,"function":{"arguments":"{}"}}]}}]}"#,
                "data: [DONE]",
            ],
            &mut |_| {},
        )
        .unwrap();

        let calls: Vec<(&str, &str, &str)> = reply
            .tool_calls
            .iter()
            .map(|c| (c.id.as_str(), c.name.as_str(), c.arguments.as_str()))
            .collect();
        assert_eq!(
            calls,
            vec![
                ("call_a", "search_tasks", r#"{"query":"x"}"#),
                ("call_b", "move_task", "{}"),
            ]
        );
    }

    #[test]
    fn reads_reasoning_tokens_from_the_usage_chunk() {
        let reply = feed(
            &[
                r#"data: {"choices":[{"delta":{"content":"ok"}}]}"#,
                r#"data: {"choices":[],"usage":{"completion_tokens_details":{"reasoning_tokens":42}}}"#,
                "data: [DONE]",
            ],
            &mut |_| {},
        )
        .unwrap();

        assert_eq!(reply.reasoning_tokens, Some(42));
    }

    #[test]
    fn surfaces_provider_error_chunks() {
        let err = feed(
            &[r#"data: {"error":{"message":"model not found"}}"#],
            &mut |_| {},
        )
        .err()
        .unwrap();

        assert!(err.contains("model not found"), "unexpected error: {err}");
    }

    #[test]
    fn rejects_a_stream_with_no_deltas() {
        assert!(feed(&["data: [DONE]"], &mut |_| {}).is_err());
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LlmListModelsRequest {
    base_url: String,
    api_key_ref: String,
    timeout_ms: u64,
}

fn format_reqwest_error(err: &reqwest::Error, base_url: &str, timeout_ms: u64) -> String {
    if err.is_timeout() {
        return format!("The AI provider did not respond within {} ms.", timeout_ms);
    }
    if err.is_connect() {
        return format!("Cannot reach the AI provider at {} ({}).", base_url, err);
    }
    format!("AI request failed: {}", err)
}

#[tauri::command]
async fn llm_list_models(request: LlmListModelsRequest) -> Result<Vec<String>, String> {
    let api_key = secrets::resolve_secret_value(&request.api_key_ref)?;
    let base = request.base_url.trim_end_matches('/');
    let url = format!("{}/models", base);
    let client = reqwest::Client::builder()
        .timeout(Duration::from_millis(request.timeout_ms))
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {}", e))?;

    let mut req = client.get(&url);
    if let Some(key) = api_key {
        req = req.bearer_auth(key);
    }
    let response = req
        .send()
        .await
        .map_err(|e| format_reqwest_error(&e, &request.base_url, request.timeout_ms))?;

    let status = response.status();
    if !status.is_success() {
        let body = response.text().await.unwrap_or_default();
        let snippet: String = body.chars().take(200).collect();
        return Err(format!("The AI provider returned HTTP {}: {}", status.as_u16(), snippet));
    }

    let payload: serde_json::Value = response
        .json()
        .await
        .map_err(|e| format!("Failed to parse models response: {}", e))?;
    let mut ids: Vec<String> = payload
        .get("data")
        .and_then(|d| d.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| item.get("id").and_then(|v| v.as_str()).map(String::from))
                .collect()
        })
        .unwrap_or_default();
    ids.sort();
    Ok(ids)
}

#[tauri::command]
async fn llm_chat(app: tauri::AppHandle, request: LlmChatRequest) -> Result<LlmChatReply, String> {
    let api_key = secrets::resolve_secret_value(&request.api_key_ref)?
        .ok_or_else(|| format!("Missing API key for credential ref \"{}\".", request.api_key_ref))?;

    let wire_messages: Vec<serde_json::Value> = request
        .messages
        .iter()
        .map(|msg| match msg.role.as_str() {
            "assistant" => {
                let mut obj = serde_json::json!({
                    "role": "assistant",
                    "content": msg.content,
                });
                if let Some(calls) = &msg.tool_calls
                    && !calls.is_empty()
                {
                    let wire_calls: Vec<serde_json::Value> = calls
                        .iter()
                        .map(|c| {
                            serde_json::json!({
                                "id": c.id,
                                "type": "function",
                                "function": {
                                    "name": c.name,
                                    "arguments": c.arguments,
                                }
                            })
                        })
                        .collect();
                    obj["tool_calls"] = serde_json::Value::Array(wire_calls);
                }
                obj
            }
            "tool" => serde_json::json!({
                "role": "tool",
                "tool_call_id": msg.tool_call_id.clone().unwrap_or_default(),
                "content": msg.content,
            }),
            _ => serde_json::json!({
                "role": msg.role,
                "content": msg.content,
            }),
        })
        .collect();

    let mut body = serde_json::json!({
        "model": request.model,
        "messages": wire_messages,
        "stream": true,
        "stream_options": { "include_usage": true },
    });

    if !request.tools.is_empty() {
        let wire_tools: Vec<serde_json::Value> = request
            .tools
            .iter()
            .map(|t| {
                serde_json::json!({
                    "type": "function",
                    "function": {
                        "name": t.name,
                        "description": t.description,
                        "parameters": t.parameters,
                    }
                })
            })
            .collect();
        body["tools"] = serde_json::Value::Array(wire_tools);
        body["tool_choice"] = serde_json::json!("required");
    }

    if let Some(thinking) = &request.thinking {
        let effort = match thinking {
            serde_json::Value::Bool(false) => serde_json::json!("none"),
            other => other.clone(),
        };
        body["reasoning_effort"] = effort;
    }

    let base = request.base_url.trim_end_matches('/');
    let url = format!("{}/chat/completions", base);
    let client = reqwest::Client::builder()
        .timeout(Duration::from_millis(request.timeout_ms))
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {}", e))?;

    let mut response = client
        .post(&url)
        .bearer_auth(api_key)
        .json(&body)
        .send()
        .await
        .map_err(|e| format_reqwest_error(&e, &request.base_url, request.timeout_ms))?;

    let status = response.status();
    if !status.is_success() {
        let err_body = response.text().await.unwrap_or_default();
        let snippet: String = err_body.chars().take(200).collect();
        return Err(format!("The AI provider returned HTTP {}: {}", status.as_u16(), snippet));
    }

    let stream_id = request.stream_id.clone();
    let mut on_delta = |text: &str| {
        if let Some(id) = &stream_id {
            let _ = app.emit(
                "llm:delta",
                LlmDeltaEvent {
                    stream_id: id.clone(),
                    text: text.to_string(),
                },
            );
        }
    };

    let mut accumulator = ChatStreamAccumulator::default();
    let mut pending: Vec<u8> = Vec::new();
    let mut finished = false;
    while let Some(bytes) = response
        .chunk()
        .await
        .map_err(|e| format_reqwest_error(&e, &request.base_url, request.timeout_ms))?
    {
        pending.extend_from_slice(&bytes);
        while let Some(pos) = pending.iter().position(|b| *b == b'\n') {
            let line: Vec<u8> = pending.drain(..=pos).collect();
            if process_sse_line(&line, &mut accumulator, &mut on_delta)? {
                finished = true;
                break;
            }
        }
        if finished {
            break;
        }
    }
    if !finished && !pending.is_empty() {
        process_sse_line(&pending, &mut accumulator, &mut on_delta)?;
    }

    accumulator.into_reply()
}

#[tauri::command]
fn open_in_file_explorer(path: String) -> Result<(), String> {
    let target = std::path::Path::new(&path);
    if !target.exists() {
        return Err(format!("Folder does not exist: {}", path));
    }

    #[cfg(target_os = "windows")]
    let mut cmd = {
        let mut c = std::process::Command::new("explorer");
        c.arg(&path);
        c
    };

    #[cfg(target_os = "macos")]
    let mut cmd = {
        let mut c = std::process::Command::new("open");
        c.arg(&path);
        c
    };

    #[cfg(all(unix, not(target_os = "macos")))]
    let mut cmd = {
        let mut c = std::process::Command::new("xdg-open");
        c.arg(&path);
        c
    };

    cmd.spawn()
        .map(|_| ())
        .map_err(|e| format!("Failed to open file explorer: {}", e))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FetchedArticlePage {
    html: String,
    final_url: String,
    content_type: Option<String>,
}

#[tauri::command]
async fn fetch_article(url: String) -> Result<FetchedArticlePage, String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("http://") || trimmed.starts_with("https://")) {
        return Err("Only http:// and https:// URLs are supported.".to_string());
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .user_agent("AudioBriefingReader/1.0 (local-desktop-fetch)")
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {}", e))?;

    let response = client
        .get(trimmed)
        .header(
            "Accept",
            "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1",
        )
        .send()
        .await
        .map_err(|e| format!("Failed to fetch article: {}", e))?;

    let status = response.status();
    if !status.is_success() {
        return Err(format!("Upstream returned HTTP {}.", status.as_u16()));
    }

    let final_url = response.url().to_string();
    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.split(';').next().unwrap_or(s).trim().to_lowercase());

    if let Some(ref mime) = content_type {
        if mime != "text/html" && mime != "application/xhtml+xml" && mime != "text/plain" {
            return Err(format!("Unsupported content type: {}", mime));
        }
    }

    const MAX_BYTES: usize = 3 * 1024 * 1024;
    if let Some(len) = response.content_length() {
        if len as usize > MAX_BYTES {
            return Err("Article exceeds 3 MB size limit.".to_string());
        }
    }

    let bytes = response
        .bytes()
        .await
        .map_err(|e| format!("Failed to read article body: {}", e))?;
    if bytes.len() > MAX_BYTES {
        return Err("Article exceeds 3 MB size limit.".to_string());
    }

    let body = String::from_utf8_lossy(&bytes).into_owned();
    let html = if content_type.as_deref() == Some("text/plain") {
        let escaped = body.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
        format!("<!doctype html><html><body><article><pre>{}</pre></article></body></html>", escaped)
    } else {
        body
    };

    Ok(FetchedArticlePage {
        html,
        final_url,
        content_type,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .setup(|app| {
            app.handle().plugin(
                tauri_plugin_log::Builder::default()
                    .level(log::LevelFilter::Info)
                    .build(),
            )?;
            #[cfg(not(target_os = "android"))]
            reminders::setup_tray(app)?;
            reminders::spawn_scheduler(app.handle().clone());
            Ok(())
        })
        .manage(stt::SttState::new())
        .manage(reminders::ReminderState::new())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_notification::init());

    #[cfg(not(target_os = "android"))]
    let builder = builder.on_window_event(|window, event| {
        if let tauri::WindowEvent::CloseRequested { api, .. } = event {
            use tauri::Manager;
            if window
                .app_handle()
                .state::<reminders::ReminderState>()
                .should_fire_when_closed()
            {
                api.prevent_close();
                let _ = window.hide();
            }
        }
    });

    #[cfg(target_os = "android")]
    let builder = builder.plugin(tauri_plugin_stt::init());

    builder
        .invoke_handler(tauri::generate_handler![
            get_env_var,
            secrets::get_secret,
            secrets::set_secret,
            secrets::delete_secret,
            llm_chat,
            llm_list_models,
            open_in_file_explorer,
            stt::stt_list_models,
            stt::stt_transcribe,
            reminders::sync_reminders,
            reminders::set_notification_settings,
            fetch_article
        ])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
