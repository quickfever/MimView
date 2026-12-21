use serde::Serialize;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use tauri::Manager;

const IMAGE_EXTENSIONS: &[&str] = &[
    "jpg", "jpeg", "png", "webp", "gif", "avif", "bmp", "jfif", "ico", "svg",
];

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct NativePhotoRecord {
    id: String,
    name: String,
    path: String,
    folder: String,
    relative_path: String,
    size: u64,
    last_modified: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeFolderScanResult {
    folder_name: String,
    photos: Vec<NativePhotoRecord>,
    skipped_count: u64,
}

fn is_hidden_or_system_name(name: &str) -> bool {
    name.starts_with('.') || name.starts_with('$') || name == "__MACOSX"
}

fn is_supported_image_path(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| IMAGE_EXTENSIONS.contains(&ext.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

/// Normalizes Windows extended-length verbatim prefixes (`\\?\C:\...`) back to
/// standard paths so WebView2 `asset://` URLs and scope checks match consistently.
fn normalize_path(path: &Path) -> PathBuf {
    let raw = path.to_string_lossy();
    if let Some(rest) = raw.strip_prefix(r"\\?\UNC\") {
        return PathBuf::from(format!(r"\\{}", rest));
    }
    if let Some(rest) = raw.strip_prefix(r"\\?\") {
        return PathBuf::from(rest);
    }
    path.to_path_buf()
}

fn canonicalize_normalized(path: &Path) -> Result<PathBuf, String> {
    let canonical = fs::canonicalize(path)
        .map_err(|err| format!("Unable to access path '{}': {}", path.display(), err))?;
    Ok(normalize_path(&canonical))
}

fn folder_display_name(path: &Path) -> String {
    path.file_name()
        .and_then(|n| n.to_str())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .unwrap_or_else(|| "Local Folder".to_string())
}

fn subfolder_label(root: &Path, root_name: &str, file_path: &Path) -> String {
    match file_path.parent().and_then(|p| p.strip_prefix(root).ok()) {
        Some(rel) => {
            let parts: Vec<&str> = rel
                .components()
                .filter_map(|c| c.as_os_str().to_str())
                .filter(|s| !s.is_empty())
                .collect();
            if parts.is_empty() {
                root_name.to_string()
            } else {
                parts.join(" / ")
            }
        }
        None => root_name.to_string(),
    }
}

fn fnv1a_hex(input: &str) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    for byte in input.as_bytes() {
        hash ^= *byte as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{:016x}", hash)
}

fn build_photo_record(
    root: &Path,
    root_name: &str,
    file_path: &Path,
    metadata: &fs::Metadata,
) -> NativePhotoRecord {
    let normalized_file = normalize_path(file_path);
    let path_str = normalized_file.to_string_lossy().to_string();
    let name = normalized_file
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("image")
        .to_string();

    let rel_from_root = normalized_file
        .strip_prefix(root)
        .ok()
        .map(|p| {
            format!(
                "{}/{}",
                root_name,
                p.to_string_lossy().replace('\\', "/")
            )
        })
        .unwrap_or_else(|| name.clone());

    let last_modified = metadata
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    let size = metadata.len();
    let id = format!("tauri-{}-{}", fnv1a_hex(&path_str), last_modified);

    NativePhotoRecord {
        id,
        name,
        path: path_str,
        folder: subfolder_label(root, root_name, &normalized_file),
        relative_path: rel_from_root,
        size,
        last_modified,
    }
}

fn walk_directory(
    dir: &Path,
    root: &Path,
    root_name: &str,
    seen: &mut HashSet<String>,
    photos: &mut Vec<NativePhotoRecord>,
    skipped_count: &mut u64,
) {
    let entries = match fs::read_dir(dir) {
        Ok(iter) => iter,
        Err(_) => {
            *skipped_count += 1;
            return;
        }
    };

    for entry_result in entries {
        let entry = match entry_result {
            Ok(e) => e,
            Err(_) => {
                *skipped_count += 1;
                continue;
            }
        };

        let file_name = entry.file_name();
        let name_str = file_name.to_string_lossy();
        if is_hidden_or_system_name(&name_str) {
            continue;
        }

        // Skip symlinks so recursive scans never loop or escape the selected folder.
        let file_type = match entry.file_type() {
            Ok(ft) => ft,
            Err(_) => {
                *skipped_count += 1;
                continue;
            }
        };
        if file_type.is_symlink() {
            continue;
        }

        let entry_path = entry.path();
        if file_type.is_dir() {
            walk_directory(&entry_path, root, root_name, seen, photos, skipped_count);
        } else if file_type.is_file() {
            if !is_supported_image_path(&entry_path) {
                *skipped_count += 1;
                continue;
            }

            let normalized_key = normalize_path(&entry_path)
                .to_string_lossy()
                .to_ascii_lowercase();
            if !seen.insert(normalized_key) {
                continue;
            }

            match entry.metadata() {
                Ok(meta) => {
                    photos.push(build_photo_record(root, root_name, &entry_path, &meta));
                }
                Err(_) => {
                    *skipped_count += 1;
                }
            }
        }
    }
}

#[tauri::command]
async fn scan_local_folder(
    app: tauri::AppHandle,
    path: String,
) -> Result<NativeFolderScanResult, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("No folder path provided.".to_string());
    }

    let root = canonicalize_normalized(Path::new(trimmed))?;
    if !root.is_dir() {
        return Err("The selected path is not a folder.".to_string());
    }

    app.asset_protocol_scope()
        .allow_directory(&root, true)
        .map_err(|err| format!("Failed to grant folder read access: {}", err))?;

    let root_name = folder_display_name(&root);
    let root_clone = root.clone();
    let root_name_clone = root_name.clone();

    tauri::async_runtime::spawn_blocking(move || {
        let mut seen = HashSet::new();
        let mut photos = Vec::new();
        let mut skipped_count = 0u64;

        walk_directory(
            &root_clone,
            &root_clone,
            &root_name_clone,
            &mut seen,
            &mut photos,
            &mut skipped_count,
        );

        photos.sort_by(|a, b| b.last_modified.cmp(&a.last_modified));

        NativeFolderScanResult {
            folder_name: root_name_clone,
            photos,
            skipped_count,
        }
    })
    .await
    .map_err(|err| format!("Folder scan failed: {}", err))
}

#[tauri::command]
async fn scan_dropped_paths(
    app: tauri::AppHandle,
    paths: Vec<String>,
) -> Result<NativeFolderScanResult, String> {
    if paths.is_empty() {
        return Ok(NativeFolderScanResult {
            folder_name: "Dropped Photos".to_string(),
            photos: Vec::new(),
            skipped_count: 0,
        });
    }

    let mut valid_dirs: Vec<PathBuf> = Vec::new();
    let mut valid_files: Vec<PathBuf> = Vec::new();
    let mut pre_skipped = 0u64;

    for raw in paths {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        let canonical = match canonicalize_normalized(Path::new(trimmed)) {
            Ok(p) => p,
            Err(_) => {
                pre_skipped += 1;
                continue;
            }
        };

        if let Some(name) = canonical.file_name().and_then(|n| n.to_str()) {
            if is_hidden_or_system_name(name) {
                continue;
            }
        }

        if canonical.is_dir() {
            valid_dirs.push(canonical);
        } else if canonical.is_file() {
            if is_supported_image_path(&canonical) {
                valid_files.push(canonical);
            } else {
                pre_skipped += 1;
            }
        }
    }

    let scope = app.asset_protocol_scope();
    for dir in &valid_dirs {
        scope
            .allow_directory(dir, true)
            .map_err(|err| format!("Failed to grant dropped folder access: {}", err))?;
    }
    for file in &valid_files {
        scope
            .allow_file(file)
            .map_err(|err| format!("Failed to grant dropped file access: {}", err))?;
    }

    let folder_name = if valid_dirs.len() == 1 && valid_files.is_empty() {
        folder_display_name(&valid_dirs[0])
    } else {
        "Dropped Photos".to_string()
    };

    let folder_name_clone = folder_name.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut seen = HashSet::new();
        let mut photos = Vec::new();
        let mut skipped_count = pre_skipped;

        for dir in &valid_dirs {
            let dir_name = folder_display_name(dir);
            walk_directory(dir, dir, &dir_name, &mut seen, &mut photos, &mut skipped_count);
        }

        for file in &valid_files {
            let key = normalize_path(file).to_string_lossy().to_ascii_lowercase();
            if !seen.insert(key) {
                continue;
            }
            let parent = file.parent().unwrap_or_else(|| Path::new(""));
            let parent_name = folder_display_name(parent);
            match fs::metadata(file) {
                Ok(meta) => {
                    photos.push(build_photo_record(parent, &parent_name, file, &meta));
                }
                Err(_) => {
                    skipped_count += 1;
                }
            }
        }

        photos.sort_by(|a, b| b.last_modified.cmp(&a.last_modified));

        NativeFolderScanResult {
            folder_name: folder_name_clone,
            photos,
            skipped_count,
        }
    })
    .await
    .map_err(|err| format!("Drop scan failed: {}", err))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            scan_local_folder,
            scan_dropped_paths
        ])
        .run(tauri::generate_context!())
        .expect("error while running MimView");
}
