export type GalleryMode = 'depth' | 'stream' | 'wall' | 'guide';

export type DensityLevel = 'sparse' | 'balanced' | 'rich';

export type SortOption = 'date' | 'name' | 'size' | 'shuffle';

export interface PhotoItem {
  id: string;
  name: string;
  title: string;
  url: string;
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
