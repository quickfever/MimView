import { PhotoItem } from '../types/photo';

interface UrlCacheEntry {
  url: string;
  refs: number;
  lastUsed: number;
  revokeTimer: number | null;
}

const MAX_INACTIVE_WARM_URLS = 64;
const REVOKE_GRACE_MS = 6000;
const MAX_CONCURRENT_DECODES = 4;

const urlCache = new Map<string, UrlCacheEntry>();
const predecodedIds = new Set<string>();
const pendingDecodeIds = new Set<string>();
let activeDecodes = 0;
let decodeGeneration = 0;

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
    predecodedIds.delete(id);
  }
}

/**
 * Returns a live display URL for a PhotoItem, allocating a Blob URL lazily for
 * browser-local File entries and tracking active consumer references.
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
 * Decrements the active consumer reference for a lazy PhotoItem URL.
 * Unused URLs stay warm briefly in a bounded LRU cache before revocation.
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
        predecodedIds.delete(photoId);
      }
    }, REVOKE_GRACE_MS);
    evictExcessInactiveUrls();
  }
}

/**
 * Immediately revokes all cached lazy Blob URLs and resets pre-decode tracking.
 * Call when replacing the loaded folder or unmounting the application.
 */
export function clearAllPhotoUrls(): void {
  decodeGeneration += 1;
  urlCache.forEach((entry) => {
    if (entry.revokeTimer !== null) {
      window.clearTimeout(entry.revokeTimer);
    }
    if (entry.url.startsWith('blob:')) {
      URL.revokeObjectURL(entry.url);
    }
  });
  urlCache.clear();
  predecodedIds.clear();
  pendingDecodeIds.clear();
}

/**
 * Offscreen pre-decodes an upcoming full-resolution photograph using img.decode()
 * so entering frames appear crisp immediately without GPU frame hitches or blank pops.
 */
export function predecodePhoto(
  photo: PhotoItem | undefined,
  onDimensions?: (id: string, width: number, height: number) => void
): void {
  if (!photo) return;
  if (predecodedIds.has(photo.id) || pendingDecodeIds.has(photo.id)) return;
  if (activeDecodes >= MAX_CONCURRENT_DECODES) return;

  const isLazy = Boolean(photo.isLazyFile && photo.file);
  const src = isLazy ? acquirePhotoUrl(photo) : photo.url;
  if (!src) return;

  const gen = decodeGeneration;
  pendingDecodeIds.add(photo.id);
  activeDecodes += 1;

  const img = new Image();
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  img.src = src;

  const finish = () => {
    pendingDecodeIds.delete(photo.id);
    activeDecodes = Math.max(0, activeDecodes - 1);
    if (gen === decodeGeneration) {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        predecodedIds.add(photo.id);
        onDimensions?.(photo.id, img.naturalWidth, img.naturalHeight);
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
