import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Heart, FolderOpen } from 'lucide-react';
import { DensityLevel, PhotoItem } from '../types/photo';
import { PhotoFrame } from './PhotoFrame';
import { computePhotoSignature, formatFileSize } from '../utils/folderLoader';
import { predecodePhoto } from '../utils/mediaResources';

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

interface LaneCard {
  uid: number;
  photoIndex: number;
  width: number;
}

const GAP_PX = 16;
const PREDECODE_LOOKAHEAD = 5;
const LANE_DIRECTIONS: Array<-1 | 1> = [-1, 1, -1];
const LANE_BASE_SPEEDS = [46, 36, 52];

function getCardWidth(photo: PhotoItem, rowHeight: number): number {
  const clampedRatio = Math.max(0.68, Math.min(1.85, photo.aspectRatio || 4 / 3));
  return Math.round(rowHeight * clampedRatio);
}

function getLaneHeights(density: DensityLevel): [number, number, number] {
  const scale = density === 'sparse' ? 1.12 : density === 'rich' ? 0.88 : 1;
  return [
    Math.round(186 * scale),
    Math.round(234 * scale),
    Math.round(186 * scale),
  ];
}

interface StreamCardProps {
  photo: PhotoItem;
  width: number;
  height: number;
  isFav: boolean;
  onSelectPhoto: (photo: PhotoItem) => void;
  onToggleFavorite: (id: string) => void;
  onUpdateDimensions: (id: string, width: number, height: number) => void;
}

const StreamCard = memo(
  ({
    photo,
    width,
    height,
    isFav,
    onSelectPhoto,
    onToggleFavorite,
    onUpdateDimensions,
  }: StreamCardProps) => {
    return (
      <div
        onClick={() => onSelectPhoto(photo)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectPhoto(photo);
          }
        }}
        style={{ width: `${width}px`, height: `${height}px` }}
        className="group relative shrink-0 rounded-xl overflow-hidden bg-[#121216] ring-1 ring-white/10 hover:ring-[#F2B705]/75 transition-shadow duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F2B705]"
      >
        <PhotoFrame
          photo={photo}
          className="w-full h-full"
          imgClassName="group-hover:scale-[1.03] transition-transform duration-300"
          onNaturalDimensions={onUpdateDimensions}
        />

        {/* Solid-tint heart button avoids expensive per-frame backdrop-blur on streaming lanes */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(photo.id);
          }}
          aria-label={isFav ? `Unfavorite ${photo.title}` : `Favorite ${photo.title}`}
          className={`absolute top-2 right-2 w-8 h-8 rounded-lg flex items-center justify-center transition-opacity duration-150 ${
            isFav
              ? 'bg-[#08080A]/86 text-[#F2B705] opacity-100'
              : 'bg-[#08080A]/76 text-white/85 opacity-0 group-hover:opacity-100 hover:text-white'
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
  }
);
StreamCard.displayName = 'StreamCard';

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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const trackRefs = useRef<Array<HTMLDivElement | null>>([null, null, null]);

  const globalCursorRef = useRef<number>(0);
  const uidCounterRef = useRef<number>(1);
  const offsetsRef = useRef<[number, number, number]>([0, -420, 0]);
  const pendingDeltaRef = useRef<[number, number, number]>([0, 0, 0]);
  const hoveredLaneRef = useRef<number | null>(null);

  const isPlayingRef = useRef(isPlaying);
  const speedRef = useRef(speed);
  const photosRef = useRef(photos);
  const densityRef = useRef(density);
  const onUpdateDimensionsRef = useRef(onUpdateDimensions);

  isPlayingRef.current = isPlaying;
  speedRef.current = speed;
  photosRef.current = photos;
  densityRef.current = density;
  onUpdateDimensionsRef.current = onUpdateDimensions;

  const [viewportBucket, setViewportBucket] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.ceil(window.innerWidth / 320) * 320 : 1440
  );
  const [lanes, setLanes] = useState<[LaneCard[], LaneCard[], LaneCard[]]>([[], [], []]);
  const lanesRef = useRef<[LaneCard[], LaneCard[], LaneCard[]]>([[], [], []]);

  useEffect(() => {
    lanesRef.current = lanes;
  }, [lanes]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (!width) return;
      const bucket = Math.ceil(width / 320) * 320;
      setViewportBucket((prev) => (bucket > prev ? bucket : prev));
    });

    observer.observe(el);
    return () => observer.disconnect();
  }, [photos.length]);

  const laneHeights = getLaneHeights(density);
  const photoSignature = useMemo(() => computePhotoSignature(photos), [photos]);

  useEffect(() => {
    hoveredLaneRef.current = null;
    const currentPhotos = photosRef.current;
    if (currentPhotos.length === 0) {
      lanesRef.current = [[], [], []];
      setLanes([[], [], []]);
      return;
    }

    const viewportW = Math.max(
      containerRef.current?.clientWidth || 0,
      viewportBucket,
      1280
    );
    const targetTrackWidth = viewportW + 1000;
    const heights = getLaneHeights(density);

    globalCursorRef.current = 0;

    const pullNextPhotoIndex = () => {
      const idx = globalCursorRef.current % currentPhotos.length;
      globalCursorRef.current = (idx + 1) % currentPhotos.length;
      return idx;
    };

    const nextLanes: [LaneCard[], LaneCard[], LaneCard[]] = [[], [], []];
    const nextOffsets: [number, number, number] = [0, 0, 0];

    for (let laneIdx = 0; laneIdx < 3; laneIdx++) {
      const rowHeight = heights[laneIdx];
      let filledWidth = 0;
      const cards: LaneCard[] = [];

      while (filledWidth < targetTrackWidth || cards.length < 7) {
        const photoIndex = pullNextPhotoIndex();
        const width = getCardWidth(currentPhotos[photoIndex], rowHeight);
        cards.push({ uid: uidCounterRef.current++, photoIndex, width });
        filledWidth += width + GAP_PX;
      }

      nextLanes[laneIdx] = cards;

      if (LANE_DIRECTIONS[laneIdx] === 1) {
        const firstTwoWidth = cards[0].width + GAP_PX + cards[1].width + GAP_PX;
        nextOffsets[laneIdx] = -firstTwoWidth;
      } else {
        nextOffsets[laneIdx] = laneIdx === 2 ? -140 : 0;
      }
    }

    offsetsRef.current = nextOffsets;
    pendingDeltaRef.current = [0, 0, 0];
    lanesRef.current = nextLanes;
    setLanes(nextLanes);

    // Pre-decode upcoming photos right behind the initial lanes
    for (let k = 0; k < Math.min(PREDECODE_LOOKAHEAD, currentPhotos.length); k++) {
      predecodePhoto(
        currentPhotos[(globalCursorRef.current + k) % currentPhotos.length],
        onUpdateDimensionsRef.current
      );
    }
  }, [photoSignature, density, viewportBucket]);

  useLayoutEffect(() => {
    for (let laneIdx = 0; laneIdx < 3; laneIdx++) {
      if (pendingDeltaRef.current[laneIdx] !== 0) {
        offsetsRef.current[laneIdx] += pendingDeltaRef.current[laneIdx];
        pendingDeltaRef.current[laneIdx] = 0;
      }
      const trackEl = trackRefs.current[laneIdx];
      if (trackEl) {
        trackEl.style.transform = `translate3d(${offsetsRef.current[laneIdx].toFixed(2)}px, 0, 0)`;
      }
    }
  }, [lanes]);

  useEffect(() => {
    if (photos.length === 0) return;

    let rafId = 0;
    let lastTime = performance.now();

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const currentPhotos = photosRef.current;
      const currentLanes = lanesRef.current;
      const heights = getLaneHeights(densityRef.current);

      if (isPlayingRef.current && !prefersReduced && currentPhotos.length > 0) {
        const lanesToRecycle: Array<{ laneIdx: number; direction: -1 | 1 }> = [];

        for (let laneIdx = 0; laneIdx < 3; laneIdx++) {
          if (hoveredLaneRef.current === laneIdx) continue;
          const laneCards = currentLanes[laneIdx];
          if (!laneCards || laneCards.length === 0) continue;

          const dir = LANE_DIRECTIONS[laneIdx];
          const velocity = LANE_BASE_SPEEDS[laneIdx] * speedRef.current;
          offsetsRef.current[laneIdx] += dir * velocity * dt;

          const trackEl = trackRefs.current[laneIdx];
          if (trackEl) {
            trackEl.style.transform = `translate3d(${offsetsRef.current[laneIdx].toFixed(2)}px, 0, 0)`;
          }

          if (pendingDeltaRef.current[laneIdx] !== 0) continue;

          if (dir === -1) {
            const firstW = laneCards[0].width;
            if (-offsetsRef.current[laneIdx] >= firstW + GAP_PX + 24) {
              lanesToRecycle.push({ laneIdx, direction: -1 });
            }
          } else {
            if (offsetsRef.current[laneIdx] >= -32) {
              lanesToRecycle.push({ laneIdx, direction: 1 });
            }
          }
        }

        if (lanesToRecycle.length > 0) {
          const updated: [LaneCard[], LaneCard[], LaneCard[]] = [
            currentLanes[0],
            currentLanes[1],
            currentLanes[2],
          ];

          for (const { laneIdx, direction } of lanesToRecycle) {
            const rowHeight = heights[laneIdx];
            const list = [...updated[laneIdx]];
            if (list.length === 0) continue;

            const nextPhotoIdx = globalCursorRef.current % currentPhotos.length;
            globalCursorRef.current = (nextPhotoIdx + 1) % currentPhotos.length;
            const nextWidth = getCardWidth(currentPhotos[nextPhotoIdx], rowHeight);

            if (direction === -1) {
              const removed = list.shift()!;
              pendingDeltaRef.current[laneIdx] += removed.width + GAP_PX;
              list.push({
                uid: uidCounterRef.current++,
                photoIndex: nextPhotoIdx,
                width: nextWidth,
              });
            } else {
              list.pop();
              pendingDeltaRef.current[laneIdx] -= nextWidth + GAP_PX;
              list.unshift({
                uid: uidCounterRef.current++,
                photoIndex: nextPhotoIdx,
                width: nextWidth,
              });
            }

            updated[laneIdx] = list;
          }

          // Pre-decode next upcoming photos ahead of the conveyor cursor
          for (let k = 0; k < Math.min(PREDECODE_LOOKAHEAD, currentPhotos.length); k++) {
            predecodePhoto(
              currentPhotos[(globalCursorRef.current + k) % currentPhotos.length],
              onUpdateDimensionsRef.current
            );
          }

          lanesRef.current = updated;
          setLanes(updated);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [photos.length]);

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

  return (
    <div
      ref={containerRef}
      onMouseLeave={() => {
        hoveredLaneRef.current = null;
      }}
      className="relative w-full h-full flex flex-col justify-center gap-4 overflow-hidden py-4 select-none bg-[#08080A]"
      aria-label="Continuous panoramic photo filmstream"
    >
      {lanes.map((laneCards, laneIdx) => {
        const rowHeight = laneHeights[laneIdx];

        return (
          <div
            key={laneIdx}
            onMouseEnter={() => {
              hoveredLaneRef.current = laneIdx;
            }}
            onMouseLeave={() => {
              if (hoveredLaneRef.current === laneIdx) {
                hoveredLaneRef.current = null;
              }
            }}
            className="relative w-full overflow-hidden"
            style={{ height: `${rowHeight}px` }}
          >
            <div
              ref={(el) => {
                trackRefs.current[laneIdx] = el;
              }}
              className="flex items-center gap-4 w-max h-full will-change-transform"
            >
              {laneCards.map((card) => {
                const photo = photos[card.photoIndex % photos.length];
                if (!photo) return null;

                return (
                  <StreamCard
                    key={card.uid}
                    photo={photo}
                    width={card.width}
                    height={rowHeight}
                    isFav={favorites.has(photo.id)}
                    onSelectPhoto={onSelectPhoto}
                    onToggleFavorite={onToggleFavorite}
                    onUpdateDimensions={onUpdateDimensions}
                  />
                );
              })}
            </div>
          </div>
        );
      })}

      <div
        className="pointer-events-none absolute inset-y-0 left-0 w-20 bg-gradient-to-r from-[#08080A] to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-20 bg-gradient-to-l from-[#08080A] to-transparent"
        aria-hidden="true"
      />
    </div>
  );
};
