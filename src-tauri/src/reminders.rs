use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::sync::{Arc, RwLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_notification::NotificationExt;
use tokio::sync::{Mutex, Notify};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduledReminder {
    pub id: String,
    #[serde(default)]
    pub title: Option<String>,
    pub text: String,
    pub due_at: String,
    pub status: String,
    pub snoozed_until: Option<String>,
    #[serde(default)]
    pub tag: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotificationSettingsPayload {
    pub enabled: bool,
    pub fire_when_closed: bool,
}

impl Default for NotificationSettingsPayload {
    fn default() -> Self {
        Self {
            enabled: true,
            fire_when_closed: true,
        }
    }
}

type FiredKey = (String, String);

pub struct ReminderState {
    reminders: Mutex<Vec<ScheduledReminder>>,
    fired: Mutex<HashSet<FiredKey>>,
    settings: RwLock<NotificationSettingsPayload>,
    notify: Arc<Notify>,
}

impl ReminderState {
    pub fn new() -> Self {
        Self {
            reminders: Mutex::new(Vec::new()),
            fired: Mutex::new(HashSet::new()),
            settings: RwLock::new(NotificationSettingsPayload::default()),
            notify: Arc::new(Notify::new()),
        }
    }

    pub fn should_fire_when_closed(&self) -> bool {
        self.settings
            .read()
            .map(|s| s.fire_when_closed)
            .unwrap_or(true)
    }

    fn notifications_enabled(&self) -> bool {
        self.settings.read().map(|s| s.enabled).unwrap_or(true)
    }
}

fn target_timestamp(reminder: &ScheduledReminder) -> Option<&str> {
    match reminder.status.as_str() {
        "active" => Some(reminder.due_at.as_str()),
        "snoozed" => reminder.snoozed_until.as_deref(),
        _ => None,
    }
}

fn fired_key(reminder: &ScheduledReminder, ts: &str) -> FiredKey {
    (reminder.id.clone(), ts.to_string())
}

#[tauri::command]
pub async fn sync_reminders(
    reminders: Vec<ScheduledReminder>,
    state: State<'_, ReminderState>,
) -> Result<(), String> {
    let active_keys: HashSet<FiredKey> = reminders
        .iter()
        .filter_map(|r| target_timestamp(r).map(|ts| fired_key(r, ts)))
        .collect();

    {
        let mut guard = state.reminders.lock().await;
        *guard = reminders;
    }
    {
        let mut fired = state.fired.lock().await;
        fired.retain(|key| active_keys.contains(key));
    }

    state.notify.notify_one();
    Ok(())
}

#[tauri::command]
pub fn set_notification_settings(
    settings: NotificationSettingsPayload,
    state: State<'_, ReminderState>,
) -> Result<(), String> {
    let mut guard = state
        .settings
        .write()
        .map_err(|_| "Failed to acquire notification settings lock".to_string())?;
    *guard = settings;
    drop(guard);
    state.notify.notify_one();
    Ok(())
}

async fn check_and_fire_due_reminders(app: &AppHandle) {
    let state = app.state::<ReminderState>();
    if !state.notifications_enabled() {
        return;
    }

    let snapshot = state.reminders.lock().await.clone();
    let now = Utc::now();
    let mut newly_due = Vec::new();

    {
        let mut fired = state.fired.lock().await;
        for reminder in snapshot {
            let Some(ts) = target_timestamp(&reminder) else {
                continue;
            };
            let Ok(parsed) = DateTime::parse_from_rfc3339(ts) else {
                continue;
            };
            if parsed.with_timezone(&Utc) <= now {
                let key = fired_key(&reminder, ts);
                if fired.insert(key) {
                    newly_due.push(reminder);
                }
            }
        }
    }

    for reminder in newly_due {
        let title = reminder
            .title
            .as_deref()
            .filter(|t| !t.trim().is_empty())
            .unwrap_or("Reminder");
        if let Err(err) = app
            .notification()
            .builder()
            .title(title)
            .body(&reminder.text)
            .show()
        {
            log::warn!("Failed to show OS notification for reminder {}: {}", reminder.id, err);
        }
        if let Err(err) = app.emit("reminder:fired", &reminder) {
            log::warn!("Failed to emit reminder:fired event for {}: {}", reminder.id, err);
        }
    }
}

pub fn spawn_scheduler(app: AppHandle) {
    let notify = Arc::clone(&app.state::<ReminderState>().notify);
    tauri::async_runtime::spawn(async move {
        loop {
            check_and_fire_due_reminders(&app).await;
            tokio::select! {
                _ = tokio::time::sleep(Duration::from_secs(15)) => {}
                _ = notify.notified() => {}
            }
        }
    });
}

#[cfg(not(target_os = "android"))]
pub fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

    let show_item = MenuItem::with_id(app, "show", "Show", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show_item, &quit_item])?;

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}
