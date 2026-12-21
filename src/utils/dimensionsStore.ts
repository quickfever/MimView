import { useSyncExternalStore } from 'react';

export interface PhotoDimensions {
  width: number;
  height: number;
  aspectRatio: number;
}

const dimsMap = new Map<string, PhotoDimensions>();
const listenersById = new Map<string, Set<() => void>>();

function notifyPhoto(id: string): void {
  const listeners = listenersById.get(id);
  if (!listeners) return;
  listeners.forEach((cb) => cb());
}

export function getPhotoDimensions(id: string): PhotoDimensions | undefined {
  return dimsMap.get(id);
}

export function setPhotoDimensions(id: string, width: number, height: number): void {
  if (width <= 0 || height <= 0 || !Number.isFinite(width) || !Number.isFinite(height)) {
    return;
  }
  const existing = dimsMap.get(id);
  if (existing && existing.width === width && existing.height === height) {
    return;
  }
  dimsMap.set(id, {
    width,
    height,
    aspectRatio: width / height,
  });
  notifyPhoto(id);
}

export function clearPhotoDimensions(): void {
  const previousIds = Array.from(listenersById.keys());
  dimsMap.clear();
  for (const id of previousIds) {
    notifyPhoto(id);
  }
}

export function subscribePhotoDimensions(id: string, listener: () => void): () => void {
  let set = listenersById.get(id);
  if (!set) {
    set = new Set();
    listenersById.set(id, set);
  }
  set.add(listener);
  return () => {
    const current = listenersById.get(id);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      listenersById.delete(id);
    }
  };
}

/**
 * Subscribes a single card/tile/lightbox to only its own natural dimensions,
 * preventing whole-gallery re-renders and re-sorting while images stream in.
 */
export function usePhotoDimensions(
  id: string | undefined,
  fallbackAspectRatio = 4 / 3
): PhotoDimensions | { width?: number; height?: number; aspectRatio: number } {
  const snapshot = useSyncExternalStore(
    (onStoreChange) => (id ? subscribePhotoDimensions(id, onStoreChange) : () => {}),
    () => (id ? dimsMap.get(id) : undefined),
    () => undefined
  );
  return snapshot ?? { aspectRatio: fallbackAspectRatio };
}
