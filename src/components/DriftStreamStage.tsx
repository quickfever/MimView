import React, { useMemo, useState } from 'react';
import { Heart, ChevronRight, FolderOpen } from 'lucide-react';
import { DensityLevel, PhotoItem } from '../types/photo';
import { PhotoFrame } from './PhotoFrame';
import { formatFileSize } from '../utils/folderLoader';

interface DriftStreamStageProps {
  photos: PhotoItem[];
  isPlaying: boolean;
  speed: number;
  density: DensityLevel;
  favorites: Set<string>;
  onToggleFavorite: (id: string) => void;
  onSelectPhoto: (photo: PhotoItem) => void;
  onUpdateDimensions: (id: string, width: number, height: number) => void;
  onOpenFolder: () => void;
}

const LANE_BATCH_LIMIT = 45;

export const DriftStreamStage: React.FC<DriftStreamStageProps> = ({
  photos,
  isPlaying,
  speed,
  density,
  favorites,
  onToggleFavorite,
  onSelectPhoto,
  onUpdateDimensions,
  onOpenFolder,
}) => {
  const [hoveredLane, setHoveredLane] = useState<number | null>(null);
  const [batchOffset, setBatchOffset] = useState(0);

  // Slice a manageable rolling window if folder has hundreds/thousands of images
  const windowedPhotos = useMemo(() => {
    if (photos.length <= LANE_BATCH_LIMIT) return photos;
    const result: PhotoItem[] = [];
    for (let i = 0; i < LANE_BATCH_LIMIT; i++) {
      result.push(photos[(batchOffset + i) % photos.length]);
    }
    return result;
  }, [photos, batchOffset]);

  // Split into 3 balanced lanes, guaranteeing enough items per lane for seamless loop
  const lanes = useMemo(() => {
    if (windowedPhotos.length === 0) return [[], [], []];
    const buckets: PhotoItem[][] = [[], [], []];
    windowedPhotos.forEach((p, idx) => {
      buckets[idx % 3].push(p);
    });

    // Ensure every lane has at least 6 items so the marquee seamlessly fills wide 1440px+ viewports
    return buckets.map((bucket, laneIdx) => {
      const source = bucket.length > 0 ? bucket : windowedPhotos;
      const expanded: PhotoItem[] = [];
      let cursor = laneIdx;
      while (expanded.length < Math.max(8, source.length)) {
        expanded.push(source[cursor % source.length]);
        cursor += 1;
      }
      return expanded;
    });
  }, [windowedPhotos]);

  if (photos.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full px-6 text-center">
        <p className="font-serif text-2xl text-[#F5F5F7] mb-2">No photographs in this stream</p>
        <p className="text-sm text-[#9A9AA3] max-w-md mb-6">
          Adjust your filters or choose a local folder from your computer.
        </p>
        <button
          type="button"
          onClick={onOpenFolder}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#F2B705] text-[#08080A] rounded-lg hover:bg-[#f6c52e] transition-colors whitespace-nowrap shrink-0"
        >
          <FolderOpen className="w-4 h-4" />
          Select Local Folder
        </button>
      </div>
    );
  }

  const baseDurations = [54, 66, 48];
  const heightScale = density === 'sparse' ? 1.12 : density === 'rich' ? 0.88 : 1;
  const laneHeights = [
    Math.round(186 * heightScale),
    Math.round(234 * heightScale),
    Math.round(186 * heightScale),
  ];

  return (
    <div className="relative w-full h-full flex flex-col justify-center gap-4 overflow-hidden py-4 select-none bg-[#08080A]">
      {lanes.map((lanePhotos, laneIdx) => {
        const directionClass = laneIdx === 1 ? 'animate-drift-right' : 'animate-drift-left';
        const durationSec = Math.max(12, Math.round(baseDurations[laneIdx] / Math.max(0.25, speed)));
        const paused = !isPlaying || hoveredLane === laneIdx;
        const rowHeight = laneHeights[laneIdx];

        return (
          <div
            key={laneIdx}
            onMouseEnter={() => setHoveredLane(laneIdx)}
            onMouseLeave={() => setHoveredLane(null)}
            className="relative w-full overflow-hidden"
            style={{ height: `${rowHeight}px` }}
          >
            <div
              className={`flex items-center gap-4 w-max h-full will-change-transform ${directionClass} ${
                paused ? 'drift-paused' : ''
              }`}
              style={{ '--drift-duration': `${durationSec}s` } as React.CSSProperties}
            >
              {/* Render twice for seamless -50% infinite loop */}
              {[0, 1].map((dup) => (
                <div key={dup} className="flex items-center gap-4 h-full shrink-0">
                  {lanePhotos.map((photo, itemIdx) => {
                    const clampedRatio = Math.max(0.68, Math.min(1.85, photo.aspectRatio));
                    const cardWidth = Math.round(rowHeight * clampedRatio);
                    const isFav = favorites.has(photo.id);

                    return (
                      <div
                        key={`${laneIdx}-${dup}-${photo.id}-${itemIdx}`}
                        onClick={() => onSelectPhoto(photo)}
                        role="button"
                        tabIndex={dup === 0 ? 0 : -1}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectPhoto(photo);
                          }
                        }}
                        style={{ width: `${cardWidth}px`, height: `${rowHeight}px` }}
                        className="group relative shrink-0 rounded-xl overflow-hidden bg-[#121216] ring-1 ring-white/10 hover:ring-[#F2B705]/75 transition-all duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F2B705]"
                      >
                        <PhotoFrame
                          src={photo.url}
                          alt={photo.title}
                          title={photo.title}
                          className="w-full h-full"
                          imgClassName="group-hover:scale-[1.03] transition-transform duration-300"
                          onNaturalDimensions={(w, h) => onUpdateDimensions(photo.id, w, h)}
                        />

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFavorite(photo.id);
                          }}
                          aria-label={isFav ? `Unfavorite ${photo.title}` : `Favorite ${photo.title}`}
                          className={`absolute top-2 right-2 w-8 h-8 rounded-lg flex items-center justify-center backdrop-blur-md transition-opacity duration-150 ${
                            isFav
                              ? 'bg-[#08080A]/80 text-[#F2B705] opacity-100'
                              : 'bg-[#08080A]/65 text-white/80 opacity-0 group-hover:opacity-100 hover:text-white'
                          }`}
                        >
                          <Heart className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
                        </button>

                        <div className="pointer-events-none absolute inset-x-0 bottom-0 pt-10 pb-2.5 px-3 bg-gradient-to-t from-black/85 via-black/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                          <p className="font-serif text-xs text-[#F5F5F7] truncate">{photo.title}</p>
                          <p className="text-[11px] text-[#C4C4CC] font-mono tabular-nums truncate">
                            {photo.folder} · {formatFileSize(photo.size)}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        );
      })}

      {/* Soft left/right edge fade masks */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 w-20 bg-gradient-to-r from-[#08080A] to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-20 bg-gradient-to-l from-[#08080A] to-transparent"
        aria-hidden="true"
      />

      {/* Cycle button for very large local folders (>45 photos) */}
      {photos.length > LANE_BATCH_LIMIT && (
        <div className="absolute top-4 right-6 z-20">
          <button
            type="button"
            onClick={() => setBatchOffset((prev) => (prev + LANE_BATCH_LIMIT) % photos.length)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#F5F5F7] bg-[#141419]/90 hover:bg-[#1E1E26] border border-white/12 rounded-lg backdrop-blur-md transition-colors whitespace-nowrap shrink-0"
          >
            <span className="font-mono tabular-nums text-[#9A9AA3]">
              {batchOffset + 1}–{Math.min(photos.length, batchOffset + LANE_BATCH_LIMIT)} / {photos.length}
            </span>
            <span>Next Reel</span>
            <ChevronRight className="w-3.5 h-3.5 text-[#F2B705]" />
          </button>
        </div>
      )}
    </div>
  );
};
