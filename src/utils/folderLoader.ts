import { FolderLoadResult, PhotoItem } from '../types/photo';

const IMAGE_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'gif',
  'avif',
  'bmp',
  'jfif',
  'ico',
  'svg',
]);

const RENDERABLE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/bmp',
  'image/svg+xml',
  'image/x-icon',
  'image/vnd.microsoft.icon',
]);

interface NativePhotoRecord {
  id: string;
  name: string;
  path: string;
  folder: string;
  relativePath: string;
  size: number;
  lastModified: number;
}

interface NativeFolderScanResult {
  folderName: string;
  photos: NativePhotoRecord[];
  skippedCount: number;
}

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    '__TAURI_INTERNALS__' in window
  );
}

export function hasHiddenOrSystemPath(pathStr: string): boolean {
  const segments = pathStr.replace(/\\/g, '/').split('/').filter(Boolean);
  return segments.some(
    (seg) => seg.startsWith('.') || seg.startsWith('$') || seg === '__MACOSX'
  );
}

export function isSupportedImageFile(filename: string, mimeType?: string): boolean {
  if (hasHiddenOrSystemPath(filename)) {
    return false;
  }
  const dotIdx = filename.lastIndexOf('.');
  if (dotIdx !== -1) {
    const ext = filename.slice(dotIdx + 1).toLowerCase();
    if (IMAGE_EXTENSIONS.has(ext)) {
      return true;
    }
    // Reject known unrenderable formats even if OS reports an image/* MIME (e.g. TIFF, HEIC, PSD, RAW)
    return false;
  }
  return Boolean(mimeType && RENDERABLE_MIME_TYPES.has(mimeType.toLowerCase()));
}

export function cleanPhotoTitle(filename: string): string {
  const withoutExt = filename.replace(/\.[^/.]+$/, '');
  const spaced = withoutExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return spaced || filename;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function formatPhotoDate(timestamp: number): string {
  if (!timestamp) return 'Unknown date';
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(timestamp));
  } catch {
    return 'Unknown date';
  }
}

export function revokePhotoObjectUrls(photos: PhotoItem[]): void {
  for (const photo of photos) {
    if (photo.isObjectUrl && photo.url.startsWith('blob:')) {
      URL.revokeObjectURL(photo.url);
    }
  }
}

function mapNativeScanResult(
  scan: NativeFolderScanResult,
  convertFileSrc: (path: string) => string
): FolderLoadResult {
  const photos: PhotoItem[] = scan.photos.map((entry) => ({
    id: entry.id,
    name: entry.name,
    title: cleanPhotoTitle(entry.name),
    url: convertFileSrc(entry.path),
    isTauriAsset: true,
    isLazyFile: false,
    isObjectUrl: false,
    folder: entry.folder,
    relativePath: entry.relativePath,
    size: entry.size,
    lastModified: entry.lastModified,
    aspectRatio: 4 / 3,
  }));

  photos.sort((a, b) => b.lastModified - a.lastModified);

  return {
    folderName: scan.folderName,
    photos,
    skippedCount: scan.skippedCount,
  };
}

/**
 * Opens a native Windows folder dialog via Tauri v2, registers it with the
 * asset protocol scope, and recursively scans image metadata in Rust.
 */
export async function pickLocalFolderTauri(): Promise<FolderLoadResult | null> {
  const [{ open }, { invoke, convertFileSrc }] = await Promise.all([
    import('@tauri-apps/plugin-dialog'),
    import('@tauri-apps/api/core'),
  ]);

  const selected = await open({
    directory: true,
    multiple: false,
    title: 'Select Photo Folder',
  });

  if (!selected || Array.isArray(selected)) {
    return null;
  }

  const scan = await invoke<NativeFolderScanResult>('scan_local_folder', {
    path: selected,
  });

  return mapNativeScanResult(scan, convertFileSrc);
}

/**
 * Scans native Windows file or folder paths dropped from Windows Explorer inside Tauri v2.
 */
export async function loadPathsTauri(paths: string[]): Promise<FolderLoadResult> {
  const { invoke, convertFileSrc } = await import('@tauri-apps/api/core');
  const scan = await invoke<NativeFolderScanResult>('scan_dropped_paths', {
    paths,
  });
  return mapNativeScanResult(scan, convertFileSrc);
}

function buildPhotoItem(
  file: File,
  relativePath: string,
  rootFolderName: string,
  index: number
): PhotoItem {
  const normalized = relativePath.replace(/\\/g, '/');
  const segments = normalized.split('/').filter(Boolean);
  let subfolder = rootFolderName;
  if (segments.length > 2) {
    subfolder = segments.slice(1, -1).join(' / ');
  } else if (segments.length === 2) {
    subfolder = segments[0];
  }

  return {
    id: `local-${index}-${file.name}-${file.lastModified}-${file.size}`,
    name: file.name,
    title: cleanPhotoTitle(file.name),
    // Keep url empty until a visible frame acquires a Blob URL lazily via mediaResources.
    url: '',
    file,
    isLazyFile: true,
    isObjectUrl: false,
    folder: subfolder,
    relativePath: normalized || file.name,
    size: file.size,
    lastModified: file.lastModified || Date.now(),
    aspectRatio: 4 / 3,
  };
}

/**
 * Loads photos from a FileList returned by `<input type="file" webkitdirectory />`.
 */
export function loadPhotosFromFileList(fileList: FileList): FolderLoadResult {
  const files = Array.from(fileList);
  const firstPath = files[0]?.webkitRelativePath || '';
  const rootFolderName = firstPath.includes('/')
    ? firstPath.split('/')[0]
    : 'Local Photos';

  const photos: PhotoItem[] = [];
  let skippedCount = 0;

  files.forEach((file, idx) => {
    const relPath = file.webkitRelativePath || `${rootFolderName}/${file.name}`;
    if (hasHiddenOrSystemPath(relPath)) {
      return;
    }
    if (isSupportedImageFile(file.name, file.type)) {
      photos.push(buildPhotoItem(file, relPath, rootFolderName, idx));
    } else {
      skippedCount += 1;
    }
  });

  photos.sort((a, b) => b.lastModified - a.lastModified);

  return {
    folderName: rootFolderName,
    photos,
    skippedCount,
  };
}

interface DirectoryHandleLike {
  kind: 'directory' | 'file';
  name: string;
  entries?: () => AsyncIterable<[string, DirectoryHandleLike]>;
  getFile?: () => Promise<File>;
}

interface WindowWithDirectoryPicker extends Window {
  showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<DirectoryHandleLike>;
}

/**
 * Attempts to open a native local folder picker via the browser File System Access API.
 * Returns null if cancelled, or throws `'FALLBACK_REQUIRED'` if unsupported or blocked in an iframe.
 */
export async function pickLocalFolderNative(): Promise<FolderLoadResult | null> {
  const win = window as WindowWithDirectoryPicker;
  if (typeof win.showDirectoryPicker !== 'function') {
    throw new Error('FALLBACK_REQUIRED');
  }

  let dirHandle: DirectoryHandleLike;
  try {
    dirHandle = await win.showDirectoryPicker({ mode: 'read' });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return null;
    }
    throw new Error('FALLBACK_REQUIRED');
  }

  const rootFolderName = dirHandle.name || 'Local Folder';
  const photos: PhotoItem[] = [];
  let skippedCount = 0;
  let counter = 0;

  async function walk(handle: DirectoryHandleLike, prefix: string): Promise<void> {
    if (!handle.entries) return;
    for await (const [entryName, entry] of handle.entries()) {
      if (hasHiddenOrSystemPath(entryName)) continue;
      const nextPath = `${prefix}/${entryName}`;
      if (entry.kind === 'directory') {
        await walk(entry, nextPath);
      } else if (entry.kind === 'file' && entry.getFile) {
        if (isSupportedImageFile(entryName)) {
          try {
            const file = await entry.getFile();
            photos.push(buildPhotoItem(file, nextPath, rootFolderName, counter++));
          } catch {
            skippedCount += 1;
          }
        } else {
          skippedCount += 1;
        }
      }
    }
  }

  await walk(dirHandle, rootFolderName);
  photos.sort((a, b) => b.lastModified - a.lastModified);

  return {
    folderName: rootFolderName,
    photos,
    skippedCount,
  };
}

interface WebkitEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
  file?: (success: (f: File) => void, error?: () => void) => void;
  createReader?: () => {
    readEntries: (success: (entries: WebkitEntry[]) => void, error?: () => void) => void;
  };
}

function readAllDirectoryEntries(reader: {
  readEntries: (success: (entries: WebkitEntry[]) => void, error?: () => void) => void;
}): Promise<WebkitEntry[]> {
  return new Promise((resolve) => {
    const collected: WebkitEntry[] = [];
    const readNext = () => {
      reader.readEntries(
        (batch) => {
          if (!batch.length) {
            resolve(collected);
          } else {
            collected.push(...batch);
            readNext();
          }
        },
        () => resolve(collected)
      );
    };
    readNext();
  });
}

/**
 * Recursively loads images from browser drag-and-drop DataTransfer items (supports full Windows folders).
 */
export async function loadPhotosFromDrop(dataTransfer: DataTransfer): Promise<FolderLoadResult> {
  const items = Array.from(dataTransfer.items || []);
  const entries: WebkitEntry[] = [];

  for (const item of items) {
    const maybeEntry = (item as DataTransferItem & { webkitGetAsEntry?: () => WebkitEntry | null })
      .webkitGetAsEntry?.();
    if (maybeEntry) {
      entries.push(maybeEntry);
    }
  }

  if (entries.length === 0 && dataTransfer.files.length > 0) {
    return loadPhotosFromFileList(dataTransfer.files);
  }

  const rootFolderName =
    entries.length === 1 && entries[0].isDirectory ? entries[0].name : 'Dropped Photos';
  const photos: PhotoItem[] = [];
  let skippedCount = 0;
  let counter = 0;

  async function traverse(entry: WebkitEntry): Promise<void> {
    if (hasHiddenOrSystemPath(entry.name)) return;
    if (entry.isFile && entry.file) {
      if (!isSupportedImageFile(entry.name)) {
        skippedCount += 1;
        return;
      }
      await new Promise<void>((resolve) => {
        entry.file!(
          (file) => {
            const rel = entry.fullPath.replace(/^\/+/, '');
            photos.push(buildPhotoItem(file, rel, rootFolderName, counter++));
            resolve();
          },
          () => {
            skippedCount += 1;
            resolve();
          }
        );
      });
    } else if (entry.isDirectory && entry.createReader) {
      const reader = entry.createReader();
      const children = await readAllDirectoryEntries(reader);
      for (const child of children) {
        await traverse(child);
      }
    }
  }

  for (const entry of entries) {
    await traverse(entry);
  }

  photos.sort((a, b) => b.lastModified - a.lastModified);

  return {
    folderName: rootFolderName,
    photos,
    skippedCount,
  };
}

/**
 * Computes a fast, order-sensitive signature of photo IDs so animation stages
 * only reset when the photo set or order changes, not when natural dimensions load.
 */
export function computePhotoSignature(photos: PhotoItem[]): string {
  let hash = 2166136261;
  for (let i = 0; i < photos.length; i++) {
    const id = photos[i].id;
    for (let j = 0; j < id.length; j++) {
      hash ^= id.charCodeAt(j);
      hash = Math.imul(hash, 16777619);
    }
    hash ^= 124;
    hash = Math.imul(hash, 16777619);
  }
  return `${photos.length}:${hash >>> 0}`;
}
