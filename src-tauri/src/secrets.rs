#[cfg(not(target_os = "android"))]
const KEYRING_SERVICE: &str = "agent-pipeline";

#[cfg(not(target_os = "android"))]
pub fn resolve_secret_value(key: &str) -> Result<Option<String>, String> {
    let trimmed = key.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    let entry = keyring::Entry::new(KEYRING_SERVICE, trimmed)
        .map_err(|e| format!("Failed to open keyring entry {}: {}", trimmed, e))?;
    match entry.get_password() {
        Ok(secret) if !secret.trim().is_empty() => return Ok(Some(secret)),
        Ok(_) | Err(keyring::Error::NoEntry) => {}
        Err(e) => return Err(format!("Failed to read secret {}: {}", trimmed, e)),
    }
    match std::env::var(trimmed) {
        Ok(val) if !val.trim().is_empty() => Ok(Some(val)),
        _ => Ok(None),
    }
}

#[cfg(not(target_os = "android"))]
#[tauri::command]
pub fn get_secret(key: String) -> Result<Option<String>, String> {
    let trimmed = key.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    let entry = keyring::Entry::new(KEYRING_SERVICE, trimmed)
        .map_err(|e| format!("Failed to open keyring entry {}: {}", trimmed, e))?;
    match entry.get_password() {
        Ok(secret) => Ok(Some(secret)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("Failed to read secret {}: {}", trimmed, e)),
    }
}

#[cfg(not(target_os = "android"))]
#[tauri::command]
pub fn set_secret(key: String, value: String) -> Result<(), String> {
    let trimmed_key = key.trim();
    if trimmed_key.is_empty() {
        return Err("Secret key name cannot be empty".to_string());
    }
    let entry = keyring::Entry::new(KEYRING_SERVICE, trimmed_key)
        .map_err(|e| format!("Failed to open keyring entry {}: {}", trimmed_key, e))?;
    entry
        .set_password(&value)
        .map_err(|e| format!("Failed to save secret {}: {}", trimmed_key, e))
}

#[cfg(not(target_os = "android"))]
#[tauri::command]
pub fn delete_secret(key: String) -> Result<(), String> {
    let trimmed = key.trim();
    if trimmed.is_empty() {
        return Ok(());
    }
    let entry = keyring::Entry::new(KEYRING_SERVICE, trimmed)
        .map_err(|e| format!("Failed to open keyring entry {}: {}", trimmed, e))?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("Failed to delete secret {}: {}", trimmed, e)),
    }
}

#[cfg(target_os = "android")]
mod android_keystore {
    use jni::objects::{JClass, JObject, JString, JValue};
    use jni::{JNIEnv, JavaVM};

    fn take_java_exception(env: &mut JNIEnv, fallback: String) -> String {
        if let Ok(true) = env.exception_check() {
            if let Ok(throwable) = env.exception_occurred() {
                let _ = env.exception_clear();
                if let Ok(msg_val) = env.call_method(&throwable, "toString", "()Ljava/lang/String;", &[]) {
                    if let Ok(msg_obj) = msg_val.l() {
                        let msg_jstr = JString::from(msg_obj);
                        if let Ok(java_str) = env.get_string(&msg_jstr) {
                            return java_str.into();
                        }
                    }
                }
            } else {
                let _ = env.exception_clear();
            }
        }
        fallback
    }

    fn with_keystore<F, R>(f: F) -> Result<R, String>
    where
        F: FnOnce(&mut JNIEnv, &JClass, &JObject) -> Result<R, String>,
    {
        let ctx = ndk_context::android_context();
        let vm = unsafe { JavaVM::from_raw(ctx.vm().cast()) }
            .map_err(|e| format!("Failed to access Android JavaVM: {}", e))?;
        let mut env = vm
            .attach_current_thread()
            .map_err(|e| format!("Failed to attach thread to Android JVM: {}", e))?;
        let context_obj = unsafe { JObject::from_raw(ctx.context().cast()) };

        let class_loader = env
            .call_method(&context_obj, "getClassLoader", "()Ljava/lang/ClassLoader;", &[])
            .map_err(|e| take_java_exception(&mut env, format!("Failed to get ClassLoader: {}", e)))?
            .l()
            .map_err(|e| format!("Invalid ClassLoader object: {}", e))?;

        let class_name = env
            .new_string("com.adam.agent_pipeline.SecureKeystore")
            .map_err(|e| format!("Failed to allocate class name string: {}", e))?;
        let cls_obj = env
            .call_method(
                &class_loader,
                "loadClass",
                "(Ljava/lang/String;)Ljava/lang/Class;",
                &[JValue::Object(&class_name)],
            )
            .map_err(|e| take_java_exception(&mut env, format!("Failed to load SecureKeystore: {}", e)))?
            .l()
            .map_err(|e| format!("Invalid SecureKeystore class object: {}", e))?;

        let cls = JClass::from(cls_obj);
        f(&mut env, &cls, &context_obj)
    }

    pub fn get_secret(key: &str) -> Result<Option<String>, String> {
        with_keystore(|env, cls, context_obj| {
            let jkey = env
                .new_string(key)
                .map_err(|e| format!("Failed to allocate key string: {}", e))?;
            let result = env
                .call_static_method(
                    cls,
                    "getSecret",
                    "(Landroid/content/Context;Ljava/lang/String;)Ljava/lang/String;",
                    &[JValue::Object(context_obj), JValue::Object(&jkey)],
                )
                .map_err(|e| take_java_exception(env, format!("Android Keystore read failed: {}", e)))?
                .l()
                .map_err(|e| format!("Invalid secret string object: {}", e))?;

            if result.is_null() {
                return Ok(None);
            }
            let jstr = JString::from(result);
            let value = env
                .get_string(&jstr)
                .map_err(|e| format!("Failed to decode secret string: {}", e))?;
            Ok(Some(value.into()))
        })
    }

    pub fn set_secret(key: &str, value: &str) -> Result<(), String> {
        with_keystore(|env, cls, context_obj| {
            let jkey = env
                .new_string(key)
                .map_err(|e| format!("Failed to allocate key string: {}", e))?;
            let jval = env
                .new_string(value)
                .map_err(|e| format!("Failed to allocate secret string: {}", e))?;
            env.call_static_method(
                cls,
                "setSecret",
                "(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;)V",
                &[
                    JValue::Object(context_obj),
                    JValue::Object(&jkey),
                    JValue::Object(&jval),
                ],
            )
            .map_err(|e| take_java_exception(env, format!("Android Keystore write failed: {}", e)))?;
            Ok(())
        })
    }

    pub fn delete_secret(key: &str) -> Result<(), String> {
        with_keystore(|env, cls, context_obj| {
            let jkey = env
                .new_string(key)
                .map_err(|e| format!("Failed to allocate key string: {}", e))?;
            env.call_static_method(
                cls,
                "deleteSecret",
                "(Landroid/content/Context;Ljava/lang/String;)V",
                &[JValue::Object(context_obj), JValue::Object(&jkey)],
            )
            .map_err(|e| take_java_exception(env, format!("Android Keystore delete failed: {}", e)))?;
            Ok(())
        })
    }
}

#[cfg(target_os = "android")]
pub fn resolve_secret_value(key: &str) -> Result<Option<String>, String> {
    let trimmed = key.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    if let Some(secret) = android_keystore::get_secret(trimmed)? {
        if !secret.trim().is_empty() {
            return Ok(Some(secret));
        }
    }
    match std::env::var(trimmed) {
        Ok(val) if !val.trim().is_empty() => Ok(Some(val)),
        _ => Ok(None),
    }
}

#[cfg(target_os = "android")]
#[tauri::command]
pub fn get_secret(key: String) -> Result<Option<String>, String> {
    let trimmed = key.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    android_keystore::get_secret(trimmed)
}

#[cfg(target_os = "android")]
#[tauri::command]
pub fn set_secret(key: String, value: String) -> Result<(), String> {
    let trimmed_key = key.trim();
    if trimmed_key.is_empty() {
        return Err("Secret key name cannot be empty".to_string());
    }
    android_keystore::set_secret(trimmed_key, &value)
}

#[cfg(target_os = "android")]
#[tauri::command]
pub fn delete_secret(key: String) -> Result<(), String> {
    let trimmed = key.trim();
    if trimmed.is_empty() {
        return Ok(());
    }
    android_keystore::delete_secret(trimmed)
}
