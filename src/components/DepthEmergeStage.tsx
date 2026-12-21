import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from 'react';
import { Heart, Maximize2, FolderOpen } from 'lucide-react';
import { DensityLevel, PhotoItem } from '../types/photo';
import { PhotoFrame } from './PhotoFrame';
import { computePhotoSignature, formatFileSize } from '../utils/folderLoader';
import { predecodePhoto } from '../utils/mediaResources';

interface DepthEmergeStageProps {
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

interface DepthSlot {
  slotId: number;
  photoIndex: number;
  z: number; // -1550 (far) to +420 (past camera)
  xRatio: number; // -0.42 to +0.42 of container width
  yRatio: number; // -0.34 to +0.34 of container height
  tiltZ: number; // subtle -3.5deg to +3.5deg organic framing
  laneIndex: number;
}

const Z_MIN = -1550;
const Z_MAX = 420;
const Z_SPAN = Z_MAX - Z_MIN;
const PREDECODE_LOOKAHEAD = 4;

const DENSITY_SLOT_COUNT: Record<DensityLevel, number> = {
  sparse: 7,
  balanced: 11,
  rich: 16,
};

const SPATIAL_LANES: Array<[number, number]> = [
  [-0.31, -0.22],
  [0.29, -0.19],
  [-0.08, 0.24],
  [0.34, 0.21],
  [-0.35, 0.14],
  [0.06, -0.26],
  [-0.19, -0.04],
  [0.21, 0.03],
  [-0.27, 0.27],
  [0.25, -0.28],
  [0.02, 0.04],
  [-0.36, -0.08],
];

function computeLanePosition(laneIdx: number, jitterSeed: number): { xRatio: number; yRatio: number; tiltZ: number } {
  const [baseX, baseY] = SPATIAL_LANES[laneIdx % SPATIAL_LANES.length];
  const s1 = Math.sin(jitterSeed * 12.9898) * 43758.5453;
  const r1 = s1 - Math.floor(s1) - 0.5;
  const s2 = Math.sin(jitterSeed * 78.233) * 24634.6345;
  const r2 = s2 - Math.floor(s2) - 0.5;

  return {
    xRatio: Math.max(-0.41, Math.min(0.41, baseX + r1 * 0.09)),
    yRatio: Math.max(-0.33, Math.min(0.33, baseY + r2 * 0.09)),
    tiltZ: (r1 + r2) * 2.4,
  };
}

interface DepthCardProps {
  slotIndex: number;
  photo: PhotoItem;
  isFav: boolean;
  isHovered: boolean;
  setCardRef: (slotIndex: number, el: HTMLDivElement | null) => void;
  onHoverEnter: (slotIndex: number) => void;
  onHoverLeave: (slotIndex: number) => void;
  onSelectPhoto: (photo: PhotoItem) => void;
  onToggleFavorite: (id: string) => void;
  onUpdateDimensions: (id: string, width: number, height: number) => void;
}

const DepthCard = memo(
  ({
    slotIndex,
    photo,
    isFav,
    isHovered,
    setCardRef,
    onHoverEnter,
    onHoverLeave,
    onSelectPhoto,
    onToggleFavorite,
    onUpdateDimensions,
  }: DepthCardProps) => {
    const isPortrait = photo.aspectRatio < 0.92;
    const isWide = photo.aspectRatio > 1.48;
    const frameWidth = isPortrait ? 250 : isWide ? 390 : 320;
    const frameHeight = Math.round(frameWidth / Math.max(0.65, Math.min(1.85, photo.aspectRatio)));

    return (
      <div
        ref={(el) => setCardRef(slotIndex, el)}
        onMouseEnter={() => onHoverEnter(slotIndex)}
        onMouseLeave={() => onHoverLeave(slotIndex)}
        onClick={() => onSelectPhoto(photo)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectPhoto(photo);
          }
        }}
        aria-label={`Inspect ${photo.title}`}
        style={{
          width: `${frameWidth}px`,
          height: `${frameHeight}px`,
        }}
        className={`group absolute rounded-xl overflow-hidden bg-[#111115] will-change-transform cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F2B705] focus-visible:outline-offset-2 ${
          isHovered
            ? 'ring-1 ring-[#F2B705]/80 shadow-[0_20px_46px_rgba(0,0,0,0.72)]'
            : 'ring-1 ring-white/12 shadow-[0_14px_30px_rgba(0,0,0,0.52)]'
        }`}
      >
        <PhotoFrame
          photo={photo}
          className="w-full h-full"
          onNaturalDimensions={onUpdateDimensions}
        />

        {/* Crisp solid-tint heart button (no per-frame backdrop blur for smoother 3D GPU compositing) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(photo.id);
          }}
          aria-label={isFav ? `Remove ${photo.title} from favorites` : `Save ${photo.title} to favorites`}
          className={`absolute top-2.5 right-2.5 w-9 h-9 rounded-lg flex items-center justify-center transition-opacity duration-150 ${
            isFav
              ? 'bg-[#08080A]/86 text-[#F2B705] opacity-100'
              : 'bg-[#08080A]/76 text-white/85 opacity-0 group-hover:opacity-100 hover:text-white'
          }`}
        >
          <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
        </button>

        {/* Measured scrim caption on hover */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 pt-12 pb-3 px-3.5 bg-gradient-to-t from-black/85 via-black/45 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="font-serif text-sm text-[#F5F5F7] truncate leading-snug">
              {photo.title}
            </p>
            <p className="text-[11px] text-[#C4C4CC] font-mono tabular-nums truncate mt-0.5">
              {photo.folder} · {formatFileSize(photo.size)}
            </p>
          </div>
          <Maximize2 className="w-3.5 h-3.5 text-[#F2B705] shrink-0 mb-0.5" aria-hidden="true" />
        </div>
      </div>
    );
  }
);
DepthCard.displayName = 'DepthCard';

export const DepthEmergeStage: React.FC<DepthEmergeStageProps> = ({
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
  const slotCount = DENSITY_SLOT_COUNT[density];
  const stageRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);

  const slotsRef = useRef<DepthSlot[]>([]);
  const nextPhotoCursorRef = useRef<number>(0);
  const seedCounterRef = useRef<number>(1);
  const hoveredSlotRef = useRef<number | null>(null);
  const [hoveredSlotId, setHoveredSlotId] = useState<number | null>(null);
  const [slotPhotoIndices, setSlotPhotoIndices] = useState<number[]>([]);

  const mouseTargetRef = useRef({ x: 0, y: 0 });
  const mouseCurrentRef = useRef({ x: 0, y: 0 });
  const wheelImpulseRef = useRef(0);

  const isPlayingRef = useRef(isPlaying);
  const speedRef = useRef(speed);
  const photosRef = useRef(photos);
  const onUpdateDimensionsRef = useRef(onUpdateDimensions);

  isPlayingRef.current = isPlaying;
  speedRef.current = speed;
  photosRef.current = photos;
  onUpdateDimensionsRef.current = onUpdateDimensions;

  const setCardRef = useCallback((slotIndex: number, el: HTMLDivElement | null) => {
    cardRefs.current[slotIndex] = el;
  }, []);

  const handleCardHoverEnter = useCallback((slotIndex: number) => {
    hoveredSlotRef.current = slotIndex;
    setHoveredSlotId(slotIndex);
  }, []);

  const handleCardHoverLeave = useCallback((slotIndex: number) => {
    if (hoveredSlotRef.current === slotIndex) {
      hoveredSlotRef.current = null;
      setHoveredSlotId(null);
    }
  }, []);

  const photoSignature = useMemo(() => computePhotoSignature(photos), [photos]);

  // Initialize / rebuild slots only when photo list/order or density changes
  useEffect(() => {
    hoveredSlotRef.current = null;
    setHoveredSlotId(null);

    const currentPhotos = photosRef.current;
    const count = currentPhotos.length;
    if (count === 0) {
      slotsRef.current = [];
      setSlotPhotoIndices([]);
      return;
    }

    const initialSlots: DepthSlot[] = [];
    const indices: number[] = [];

    for (let i = 0; i < slotCount; i++) {
      const z = Z_MIN + (i / slotCount) * Z_SPAN;
      const photoIdx = i % count;
      const pos = computeLanePosition(i, seedCounterRef.current++);
      initialSlots.push({
        slotId: i,
        photoIndex: photoIdx,
        z,
        xRatio: pos.xRatio,
        yRatio: pos.yRatio,
        tiltZ: pos.tiltZ,
        laneIndex: i,
      });
      indices.push(photoIdx);
    }

    slotsRef.current = initialSlots;
    nextPhotoCursorRef.current = slotCount % count;
    setSlotPhotoIndices(indices);

    // Pre-decode the first few upcoming photos ahead of the active tunnel slots
    for (let k = 0; k < Math.min(PREDECODE_LOOKAHEAD, count); k++) {
      predecodePhoto(
        currentPhotos[(nextPhotoCursorRef.current + k) % count],
        onUpdateDimensionsRef.current
      );
    }
  }, [photoSignature, slotCount]);

  // Position newly mounted cards synchronously before first paint
  useLayoutEffect(() => {
    const stageEl = stageRef.current;
    const stageW = stageEl ? stageEl.clientWidth : 1280;
    const stageH = stageEl ? stageEl.clientHeight : 760;
    const slots = slotsRef.current;

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const el = cardRefs.current[i];
      if (!el) continue;
      const progress = (slot.z - Z_MIN) / Z_SPAN;
      let opacity = 1;
      if (progress < 0.18) {
        opacity = progress / 0.18;
      } else if (progress > 0.8) {
        opacity = Math.max(0, 1 - (progress - 0.8) / 0.2);
      }
      const xPx = slot.xRatio * stageW;
      const yPx = slot.yRatio * stageH;
      const rotZ = slot.tiltZ * (1 - progress * 0.5);
      el.style.transform = `translate3d(${xPx.toFixed(1)}px, ${yPx.toFixed(1)}px, ${slot.z.toFixed(1)}px) rotateZ(${rotZ.toFixed(2)}deg) scale(1)`;
      el.style.opacity = opacity.toFixed(3);
      el.style.zIndex = String(Math.round(slot.z - Z_MIN));
      el.style.pointerEvents = opacity > 0.22 ? 'auto' : 'none';
    }
  }, [slotPhotoIndices]);

  // 60fps direct-transform RAF loop
  useEffect(() => {
    if (photos.length === 0) return;

    let rafId = 0;
    let lastTime = performance.now();

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const tick = (now: number) => {
      const rawDt = Math.min((now - lastTime) / 1000, 0.06);
      lastTime = now;

      const currentPhotos = photosRef.current;
      const len = currentPhotos.length;
      if (len === 0) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      const stageEl = stageRef.current;
      const stageW = stageEl ? stageEl.clientWidth : 1280;
      const stageH = stageEl ? stageEl.clientHeight : 760;

      mouseCurrentRef.current.x += (mouseTargetRef.current.x - mouseCurrentRef.current.x) * 0.06;
      mouseCurrentRef.current.y += (mouseTargetRef.current.y - mouseCurrentRef.current.y) * 0.06;

      if (cameraRef.current) {
        const rotY = mouseCurrentRef.current.x * 4.5;
        const rotX = -mouseCurrentRef.current.y * 3.2;
        cameraRef.current.style.transform = `rotateX(${rotX.toFixed(3)}deg) rotateY(${rotY.toFixed(3)}deg)`;
      }

      const hoverSlowdown = hoveredSlotRef.current !== null ? 0.14 : 1;
      const autoVelocity = isPlayingRef.current && !prefersReduced ? 175 * speedRef.current * hoverSlowdown : 0;

      const scrubDelta = wheelImpulseRef.current * 0.22;
      wheelImpulseRef.current *= 0.82;
      if (Math.abs(wheelImpulseRef.current) < 0.2) wheelImpulseRef.current = 0;

      const dz = autoVelocity * rawDt + scrubDelta;
      const slots = slotsRef.current;
      let recycledAny = false;
      const updatedIndices: number[] = [];

      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        const isHovered = hoveredSlotRef.current === slot.slotId;

        if (!isHovered) {
          slot.z += dz;
        }

        if (slot.z > Z_MAX) {
          slot.z = Z_MIN + ((slot.z - Z_MAX) % Z_SPAN);
          const nextIdx = nextPhotoCursorRef.current % len;
          nextPhotoCursorRef.current = (nextIdx + 1) % len;
          slot.photoIndex = nextIdx;
          slot.laneIndex = (slot.laneIndex + 5) % SPATIAL_LANES.length;
          const pos = computeLanePosition(slot.laneIndex, seedCounterRef.current++);
          slot.xRatio = pos.xRatio;
          slot.yRatio = pos.yRatio;
          slot.tiltZ = pos.tiltZ;
          recycledAny = true;

          // Pre-decode upcoming photos offscreen before they recycle in
          for (let k = 0; k < Math.min(PREDECODE_LOOKAHEAD, len); k++) {
            predecodePhoto(
              currentPhotos[(nextPhotoCursorRef.current + k) % len],
              onUpdateDimensionsRef.current
            );
          }
        } else if (slot.z < Z_MIN) {
          slot.z = Z_MAX - ((Z_MIN - slot.z) % Z_SPAN);
          const prevIdx = (nextPhotoCursorRef.current - 1 + len) % len;
          nextPhotoCursorRef.current = prevIdx;
          slot.photoIndex = prevIdx;
          recycledAny = true;
          predecodePhoto(
            currentPhotos[(prevIdx - 1 + len) % len],
            onUpdateDimensionsRef.current
          );
        }

        updatedIndices.push(slot.photoIndex);

        const progress = (slot.z - Z_MIN) / Z_SPAN;
        let opacity = 1;
        if (progress < 0.18) {
          opacity = progress / 0.18;
        } else if (progress > 0.8) {
          opacity = Math.max(0, 1 - (progress - 0.8) / 0.2);
        }
        if (isHovered) {
          opacity = 1;
        }

        const el = cardRefs.current[i];
        if (el) {
          const xPx = slot.xRatio * stageW;
          const yPx = slot.yRatio * stageH;
          const zDisplay = isHovered ? Math.min(220, Math.max(-180, slot.z + 90)) : slot.z;
          const rotZ = isHovered ? 0 : slot.tiltZ * (1 - progress * 0.5);
          const scaleHover = isHovered ? 1.04 : 1;

          el.style.transform = `translate3d(${xPx.toFixed(1)}px, ${yPx.toFixed(1)}px, ${zDisplay.toFixed(1)}px) rotateZ(${rotZ.toFixed(2)}deg) scale(${scaleHover})`;
          el.style.opacity = opacity.toFixed(3);
          el.style.zIndex = isHovered ? '2000' : String(Math.round(slot.z - Z_MIN));
          el.style.pointerEvents = opacity > 0.22 ? 'auto' : 'none';
        }
      }

      if (recycledAny) {
        setSlotPhotoIndices(updatedIndices);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [photos.length, slotCount]);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    mouseTargetRef.current = { x: nx, y: ny };
  }, []);

  const handleMouseLeave = useCallback(() => {
    mouseTargetRef.current = { x: 0, y: 0 };
    hoveredSlotRef.current = null;
    setHoveredSlotId(null);
  }, []);

  const handleWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    wheelImpulseRef.current = Math.max(-420, Math.min(420, wheelImpulseRef.current + e.deltaY * 1.15));
  }, []);

  if (photos.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full px-6 text-center">
        <p className="font-serif text-2xl text-[#F5F5F7] mb-2">No photographs match this filter</p>
        <p className="text-sm text-[#9A9AA3] max-w-md mb-6">
          Clear your subfolder or favorites filter, or open another local folder to start the depth stream.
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
      ref={stageRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onWheel={handleWheel}
      className="relative w-full h-full overflow-hidden select-none"
      style={{
        perspective: '1120px',
        perspectiveOrigin: '50% 50%',
        background:
          'radial-gradient(circle at 50% 48%, #15151B 0%, #0B0B0F 52%, #060608 100%)',
      }}
      aria-label="3D emerging photo gallery stage"
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage:
            'radial-gradient(circle at center, rgba(255,255,255,0.6) 0.5px, transparent 0.5px)',
          backgroundSize: '48px 48px',
        }}
        aria-hidden="true"
      />

      <div
        ref={cameraRef}
        className="absolute inset-0 flex items-center justify-center will-change-transform"
        style={{ transformStyle: 'preserve-3d' }}
      >
        {slotPhotoIndices.map((photoIdx, slotIndex) => {
          const photo = photos[photoIdx % photos.length];
          if (!photo) return null;

          return (
            <DepthCard
              key={slotIndex}
              slotIndex={slotIndex}
              photo={photo}
              isFav={favorites.has(photo.id)}
              isHovered={hoveredSlotId === slotIndex}
              setCardRef={setCardRef}
              onHoverEnter={handleCardHoverEnter}
              onHoverLeave={handleCardHoverLeave}
              onSelectPhoto={onSelectPhoto}
              onToggleFavorite={onToggleFavorite}
              onUpdateDimensions={onUpdateDimensions}
            />
          );
        })}
      </div>

      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at center, transparent 58%, rgba(5,5,7,0.72) 100%)',
        }}
        aria-hidden="true"
      />
    </div>
  );
};
