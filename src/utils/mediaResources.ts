import { PhotoItem } from '../types/photo';
import { setPhotoDimensions } from './dimensionsStore';
import { readImageHeaderSize } from './imageHeader';

interface UrlCacheEntry {
  url: string;
  refs: number;
  lastUsed: number;
  revokeTimer: number | null;
}

interface BitmapCacheEntry {
  bitmap: ImageBitmap;
  naturalWidth: number;
  naturalHeight: number;
  refs: number;
  lastUsed: number;
}

type DecodePriority = 'high' | 'low';

interface DecodeTask {
  photo: PhotoItem;
  priority: DecodePriority;
  gen: number;
  callbacks: Array<(entry: BitmapCacheEntry | null) => void>;
}

const MAX_INACTIVE_WARM_URLS = 40;
const REVOKE_GRACE_MS = 6000;

// In-memory display cache limits: crisp up to 1280px long edge on cards with ZERO disk writes
// and ZERO lossy re-encoding. Lightbox always streams 100% untouched original full resolution.
const MAX_CARD_LONG_EDGE = 1280;
const MAX_CACHED_BITMAPS = 72;
const MAX_CONCURRENT_CARD_DECODES = 2;
const MAX_PENDING_LOW_PRIORITY = 12;

const NON_BITMAP_EXTENSIONS = new Set(['gif', 'svg', 'ico']);

const urlCache = new Map<string, UrlCacheEntry>();
const bitmapCache = new Map<string, BitmapCacheEntry>();
const pendingTasks = new Map<string, DecodeTask>();
const decodeQueue: DecodeTask[] = [];
const failedBitmapIds = new Set<string>();
const predecodedUrlIds = new Set<string>();

let activeCardDecodes = 0;
let cacheGeneration = 0;

function getFileExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
}

export function shouldUseBitmapPipeline(photo: PhotoItem): boolean {
  if (typeof createImageBitmap !== 'function') return false;
  if (!photo.isLazyFile && !photo.isTauriAsset) return false;
  if (failedBitmapIds.has(photo.id)) return false;
  const ext = getFileExtension(photo.name);
  if (NON_BITMAP_EXTENSIONS.has(ext)) return false;
  if (photo.file?.type === 'image/gif' || photo.file?.type === 'image/svg+xml') {
    return false;
  }
  return true;
}

function evictExcessInactiveUrls(): void {
  const inactive: Array<[string, UrlCacheEntry]> = [];
  urlCache.forEach((entry, id) => {
    if (entry.refs <= 0) {
      inactive.push([id, entry]);
    }
  });
  if (inactive.length <= MAX_INACTIVE_WARM_URLS) return;

  inactive.sort((a, b) => a[1].lastUsed - b[1].lastUsed);
  const toDrop = inactive.length - MAX_INACTIVE_WARM_URLS;
  for (let i = 0; i < toDrop; i++) {
    const [id, entry] = inactive[i];
    if (entry.revokeTimer !== null) {
      window.clearTimeout(entry.revokeTimer);
    }
    if (entry.url.startsWith('blob:')) {
      URL.revokeObjectURL(entry.url);
    }
    urlCache.delete(id);
    predecodedUrlIds.delete(id);
  }
}

function evictExcessBitmaps(): void {
  if (bitmapCache.size <= MAX_CACHED_BITMAPS) return;
  const inactive: Array<[string, BitmapCacheEntry]> = [];
  bitmapCache.forEach((entry, id) => {
    if (entry.refs <= 0) {
      inactive.push([id, entry]);
    }
  });
  if (inactive.length === 0) return;

  inactive.sort((a, b) => a[1].lastUsed - b[1].lastUsed);
  const toDrop = Math.min(inactive.length, bitmapCache.size - MAX_CACHED_BITMAPS);
  for (let i = 0; i < toDrop; i++) {
    const [id, entry] = inactive[i];
    try {
      entry.bitmap.close();
    } catch {
      // Ignore already-closed bitmaps
    }
    bitmapCache.delete(id);
  }
}

/**
 * Peeks at an already-allocated URL synchronously without mutating ref counts.
 */
export function peekPhotoUrl(photo: PhotoItem): string {
  if (!photo.isLazyFile || !photo.file) {
    return photo.url;
  }
  return urlCache.get(photo.id)?.url ?? '';
}

/**
 * Returns a live display URL for a PhotoItem (always 100% original full resolution).
 * Allocates a Blob URL lazily for browser-local File entries with ref counting.
 */
export function acquirePhotoUrl(photo: PhotoItem): string {
  if (!photo.isLazyFile || !photo.file) {
    return photo.url;
  }

  const existing = urlCache.get(photo.id);
  if (existing) {
    if (existing.revokeTimer !== null) {
      window.clearTimeout(existing.revokeTimer);
      existing.revokeTimer = null;
    }
    existing.refs += 1;
    existing.lastUsed = performance.now();
    return existing.url;
  }

  const url = URL.createObjectURL(photo.file);
  urlCache.set(photo.id, {
    url,
    refs: 1,
    lastUsed: performance.now(),
    revokeTimer: null,
  });
  evictExcessInactiveUrls();
  return url;
}

/**
 * Decrements the active consumer reference for a lazy PhotoItem Blob URL.
 */
export function releasePhotoUrl(photoId: string): void {
  const entry = urlCache.get(photoId);
  if (!entry) return;

  entry.refs = Math.max(0, entry.refs - 1);
  entry.lastUsed = performance.now();

  if (entry.refs === 0 && entry.revokeTimer === null) {
    entry.revokeTimer = window.setTimeout(() => {
      const current = urlCache.get(photoId);
      if (current && current.refs === 0) {
        if (current.url.startsWith('blob:')) {
          URL.revokeObjectURL(current.url);
        }
        urlCache.delete(photoId);
        predecodedUrlIds.delete(photoId);
      }
    }, REVOKE_GRACE_MS);
    evictExcessInactiveUrls();
  }
}

/**
 * Synchronously peeks and acquires a cached in-memory ImageBitmap if already decoded.
 * Returns null if not yet cached. Caller must call releaseCardBitmap(id) on unmount/change.
 */
export function acquireCachedCardBitmap(photoId: string): BitmapCacheEntry | null {
  const entry = bitmapCache.get(photoId);
  if (!entry) return null;
  entry.refs += 1;
  entry.lastUsed = performance.now();
  return entry;
}

/**
 * Decrements the active consumer reference for a cached card ImageBitmap.
 */
export function releaseCardBitmap(photoId: string): void {
  const entry = bitmapCache.get(photoId);
  if (!entry) return;
  entry.refs = Math.max(0, entry.refs - 1);
  entry.lastUsed = performance.now();
  evictExcessBitmaps();
}

async function decodeToCardBitmap(photo: PhotoItem): Promise<BitmapCacheEntry> {
  let blob: Blob;
  if (photo.file) {
    blob = photo.file;
  } else if (photo.url) {
    const res = await fetch(photo.url);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    blob = await res.blob();
  } else {
    throw new Error('Missing photo source');
  }

  // Fast header read lets Chromium decode large JPEGs/PNGs/WebPs directly at display scale in RAM
  // without ever allocating a giant 96–192 MB full-res bitmap or writing anything to disk.
  const header = await readImageHeaderSize(blob);
  let bitmap: ImageBitmap;
  let naturalWidth = header?.width ?? 0;
  let naturalHeight = header?.height ?? 0;

  if (header && Math.max(header.width, header.height) > MAX_CARD_LONG_EDGE) {
    const scale = MAX_CARD_LONG_EDGE / Math.max(header.width, header.height);
    const targetW = Math.max(1, Math.round(header.width * scale));
    const targetH = Math.max(1, Math.round(header.height * scale));
    bitmap = await createImageBitmap(blob, {
      imageOrientation: 'from-image',
      resizeWidth: targetW,
      resizeHeight: targetH,
      resizeQuality: 'high',
    });
  } else if (header) {
    bitmap = await createImageBitmap(blob, {
      imageOrientation: 'from-image',
    });
  } else {
    // Unknown header format: decode once, then downscale in RAM only if oversized.
    const full = await createImageBitmap(blob, {
      imageOrientation: 'from-image',
    });
    naturalWidth = full.width;
    naturalHeight = full.height;
    if (Math.max(full.width, full.height) > MAX_CARD_LONG_EDGE) {
      const scale = MAX_CARD_LONG_EDGE / Math.max(full.width, full.height);
      const targetW = Math.max(1, Math.round(full.width * scale));
      const targetH = Math.max(1, Math.round(full.height * scale));
      try {
        bitmap = await createImageBitmap(full, 0, 0, full.width, full.height, {
          resizeWidth: targetW,
          resizeHeight: targetH,
          resizeQuality: 'high',
        });
        full.close();
      } catch {
        bitmap = full;
      }
    } else {
      bitmap = full;
    }
  }

  return {
    bitmap,
    naturalWidth: naturalWidth || bitmap.width,
    naturalHeight: naturalHeight || bitmap.height,
    refs: 0,
    lastUsed: performance.now(),
  };
}

function trimLowPriorityQueue(): void {
  let lowCount = 0;
  for (let i = 0; i < decodeQueue.length; i++) {
    if (decodeQueue[i].priority === 'low') lowCount += 1;
  }
  while (lowCount > MAX_PENDING_LOW_PRIORITY) {
    const idx = decodeQueue.findIndex((t) => t.priority === 'low');
    if (idx === -1) break;
    const [dropped] = decodeQueue.splice(idx, 1);
    pendingTasks.delete(dropped.photo.id);
    lowCount -= 1;
  }
}

function pumpDecodeQueue(): void {
  while (activeCardDecodes < MAX_CONCURRENT_CARD_DECODES && decodeQueue.length > 0) {
    const task = decodeQueue.shift()!;
    if (task.gen !== cacheGeneration) {
      pendingTasks.delete(task.photo.id);
      continue;
    }

    activeCardDecodes += 1;
    decodeToCardBitmap(task.photo)
      .then((entry) => {
        pendingTasks.delete(task.photo.id);
        activeCardDecodes = Math.max(0, activeCardDecodes - 1);

        if (task.gen !== cacheGeneration) {
          try {
            entry.bitmap.close();
          } catch {
            // ignore
          }
          pumpDecodeQueue();
          return;
        }

        // Record true full-resolution dimensions without re-rendering the entire gallery
        setPhotoDimensions(task.photo.id, entry.naturalWidth, entry.naturalHeight);

        const existing = bitmapCache.get(task.photo.id);
        const stored = existing ?? entry;
        if (existing) {
          try {
            entry.bitmap.close();
          } catch {
            // ignore
          }
        } else {
          bitmapCache.set(task.photo.id, entry);
        }

        // Increment ref count for each waiting high-priority mounted consumer
        const activeCallbacks = task.callbacks;
        if (activeCallbacks.length > 0) {
          for (const cb of activeCallbacks) {
            stored.refs += 1;
            stored.lastUsed = performance.now();
            cb(stored);
          }
        } else {
          stored.lastUsed = performance.now();
        }
        evictExcessBitmaps();
        pumpDecodeQueue();
      })
      .catch(() => {
        pendingTasks.delete(task.photo.id);
        activeCardDecodes = Math.max(0, activeCardDecodes - 1);
        if (task.gen === cacheGeneration) {
          failedBitmapIds.add(task.photo.id);
          for (const cb of task.callbacks) {
            cb(null);
          }
        }
        pumpDecodeQueue();
      });
  }
}

/**
 * Checks if a card ImageBitmap is already warm in memory without altering ref counts.
 */
export function hasCachedCardBitmap(photoId: string): boolean {
  return bitmapCache.has(photoId);
}

/**
 * Queues an off-main-thread, zero-disk-write decode for a card PhotoItem.
 * Visible frames use 'high' priority and jump ahead of lookahead 'low' pre-decodes.
 */
export function requestCardBitmap(
  photo: PhotoItem,
  priority: DecodePriority,
  onReady?: (entry: BitmapCacheEntry | null) => void
): () => void {
  let resolved = false;
  let released = false;

  const cached = bitmapCache.get(photo.id);
  if (cached) {
    if (onReady) {
      resolved = true;
      cached.refs += 1;
      cached.lastUsed = performance.now();
      onReady(cached);
    }
    return () => {
      if (onReady && resolved && !released) {
        released = true;
        releaseCardBitmap(photo.id);
      }
    };
  }

  const wrappedCallback = onReady
    ? (entry: BitmapCacheEntry | null) => {
        if (released) {
          if (entry) {
            releaseCardBitmap(photo.id);
          }
          return;
        }
        resolved = true;
        onReady(entry);
      }
    : null;

  const existingTask = pendingTasks.get(photo.id);
  if (existingTask) {
    if (priority === 'high' && existingTask.priority === 'low') {
      existingTask.priority = 'high';
      const idx = decodeQueue.indexOf(existingTask);
      if (idx > 0) {
        decodeQueue.splice(idx, 1);
        decodeQueue.unshift(existingTask);
      }
    }
    if (wrappedCallback) {
      existingTask.callbacks.push(wrappedCallback);
    }
    return () => {
      if (!wrappedCallback || released) return;
      released = true;
      if (resolved) {
        releaseCardBitmap(photo.id);
      } else {
        const idx = existingTask.callbacks.indexOf(wrappedCallback);
        if (idx !== -1) {
          existingTask.callbacks.splice(idx, 1);
        }
      }
    };
  }

  const task: DecodeTask = {
    photo,
    priority,
    gen: cacheGeneration,
    callbacks: wrappedCallback ? [wrappedCallback] : [],
  };
  pendingTasks.set(photo.id, task);

  if (priority === 'high') {
    const firstLowIdx = decodeQueue.findIndex((t) => t.priority === 'low');
    if (firstLowIdx === -1) {
      decodeQueue.push(task);
    } else {
      decodeQueue.splice(firstLowIdx, 0, task);
    }
  } else {
    decodeQueue.push(task);
    trimLowPriorityQueue();
  }

  pumpDecodeQueue();

  return () => {
    if (!wrappedCallback || released) return;
    released = true;
    if (resolved) {
      releaseCardBitmap(photo.id);
    } else {
      const idx = task.callbacks.indexOf(wrappedCallback);
      if (idx !== -1) {
        task.callbacks.splice(idx, 1);
      }
    }
  };
}

/**
 * Offscreen pre-decodes an upcoming photo strictly in memory.
 * Cards use the bounded ImageBitmap cache; full-resolution mode warms the browser cache for Lightbox.
 */
export function predecodePhoto(
  photo: PhotoItem | undefined,
  mode: 'card' | 'original' = 'card'
): void {
  if (!photo) return;

  if (mode === 'card' && shouldUseBitmapPipeline(photo)) {
    if (!bitmapCache.has(photo.id) && !pendingTasks.has(photo.id)) {
      requestCardBitmap(photo, 'low');
    }
    return;
  }

  if (predecodedUrlIds.has(photo.id)) return;
  const isLazy = Boolean(photo.isLazyFile && photo.file);
  const src = isLazy ? acquirePhotoUrl(photo) : photo.url;
  if (!src) return;

  const gen = cacheGeneration;
  predecodedUrlIds.add(photo.id);

  const img = new Image();
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  img.src = src;

  const finish = () => {
    if (gen === cacheGeneration) {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        setPhotoDimensions(photo.id, img.naturalWidth, img.naturalHeight);
      }
      if (isLazy) {
        releasePhotoUrl(photo.id);
      }
    }
  };

  if (typeof img.decode === 'function') {
    img.decode().then(finish, finish);
  } else {
    img.onload = finish;
    img.onerror = finish;
  }
}

/**
 * Releases all cached Blob URLs and GPU ImageBitmaps when switching folders or unmounting.
 */
export function clearAllPhotoUrls(): void {
  cacheGeneration += 1;
  decodeQueue.length = 0;
  pendingTasks.clear();
  failedBitmapIds.clear();
  predecodedUrlIds.clear();

  bitmapCache.forEach((entry) => {
    try {
      entry.bitmap.close();
    } catch {
      // ignore
    }
  });
  bitmapCache.clear();

  urlCache.forEach((entry) => {
    if (entry.revokeTimer !== null) {
      window.clearTimeout(entry.revokeTimer);
    }
    if (entry.url.startsWith('blob:')) {
      URL.revokeObjectURL(entry.url);
    }
  });
  urlCache.clear();
}
