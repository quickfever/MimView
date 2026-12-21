export type GalleryMode = 'depth' | 'stream' | 'wall' | 'favorites' | 'guide';

export type DensityLevel = 'sparse' | 'balanced' | 'rich';

export type SortOption = 'date' | 'name' | 'size';

export interface PhotoItem {
  id: string;
  name: string;
  title: string;
  /** Direct URL for bundled sample assets or Tauri asset:// streams. Empty until acquired when isLazyFile is true. */
  url: string;
  /** Original File handle for browser-local folders so Blob URLs are allocated lazily on demand. */
  file?: File;
  /** True when url is managed lazily via mediaResources. */
  isLazyFile?: boolean;
  /** True when streamed straight from disk at full quality via Tauri v2 asset protocol. */
  isTauriAsset?: boolean;
  folder: string;
  relativePath: string;
  size: number;
  lastModified: number;
  width?: number;
  height?: number;
  aspectRatio: number; // width / height
  isObjectUrl: boolean;
  subtitle?: string;
}

export interface FolderLoadResult {
  folderName: string;
  photos: PhotoItem[];
  skippedCount: number;
}
