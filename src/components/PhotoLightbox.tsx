import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  ImageOff,
  Play,
  Pause,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { PhotoItem } from '../types/photo';
import { PhotoFrame } from './PhotoFrame';
import { formatFileSize, formatPhotoDate } from '../utils/folderLoader';
import { setPhotoDimensions, usePhotoDimensions } from '../utils/dimensionsStore';
import {
  acquirePhotoUrl,
  peekPhotoUrl,
  predecodePhoto,
  releasePhotoUrl,
} from '../utils/mediaResources';

interface PhotoLightboxProps {
  photos: PhotoItem[];
  activePhotoId: string | null;
  favorites: Set<string>;
  onClose: () => void;
  onNavigate: (photoId: string) => void;
  onToggleFavorite: (id: string) => void;
}

const SLIDESHOW_MS = 3600;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const FILMSTRIP_RADIUS = 4;

export const PhotoLightbox: React.FC<PhotoLightboxProps> = ({
  photos,
  activePhotoId,
  favorites,
  onClose,
  onNavigate,
  onToggleFavorite,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [slideTick, setSlideTick] = useState(0);
  const [imgError, setImgError] = useState(false);
  const [lazySrc, setLazySrc] = useState('');
  const [chromeVisible, setChromeVisible] = useState(true);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const chromeTimerRef = useRef<number | null>(null);
  const dragStateRef = useRef({
    active: false,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    moved: 0,
  });

  const currentIndex = activePhotoId
    ? photos.findIndex((p) => p.id === activePhotoId)
    : -1;
  const photo = currentIndex >= 0 ? photos[currentIndex] : null;
  const dims = usePhotoDimensions(photo?.id, photo?.aspectRatio ?? 4 / 3);
  const displayWidth = dims.width ?? photo?.width;
  const displayHeight = dims.height ?? photo?.height;
  const isLazy = Boolean(photo?.isLazyFile && photo?.file);
  const effectiveSrc = photo ? (isLazy ? lazySrc || peekPhotoUrl(photo) : photo.url) : '';
  const isZoomed = zoom > 1.01;

  // Reset zoom/pan/error cleanly on photo change
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setImgError(false);
    setSlideTick((t) => t + 1);
    if (!activePhotoId) {
      setAutoAdvance(false);
      setLazySrc('');
    }
  }, [activePhotoId]);

  // Auto-fade floating top/bottom scrims after 2.8s of stillness for pure photography view
  useEffect(() => {
    if (!photo) return;
    const wake = () => {
      setChromeVisible(true);
      if (chromeTimerRef.current) window.clearTimeout(chromeTimerRef.current);
      chromeTimerRef.current = window.setTimeout(() => {
        setChromeVisible(false);
      }, 2800);
    };
    wake();
    window.addEventListener('mousemove', wake, { passive: true });
    window.addEventListener('keydown', wake);
    return () => {
      window.removeEventListener('mousemove', wake);
      window.removeEventListener('keydown', wake);
      if (chromeTimerRef.current) window.clearTimeout(chromeTimerRef.current);
    };
  }, [photo?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Acquire 100% untouched original full-resolution Blob URL for the active photo & pre-decode neighbors
  useEffect(() => {
    if (!photo) return;
    let released = false;

    if (photo.isLazyFile && photo.file) {
      const url = acquirePhotoUrl(photo);
      setLazySrc(url);
    } else {
      setLazySrc('');
    }

    if (photos.length > 1) {
      const next = photos[(currentIndex + 1) % photos.length];
      const prev = photos[(currentIndex - 1 + photos.length) % photos.length];
      predecodePhoto(next, 'original');
      predecodePhoto(prev, 'original');
    }

    return () => {
      if (photo.isLazyFile && photo.file && !released) {
        released = true;
        releasePhotoUrl(photo.id);
      }
    };
  }, [photo?.id, currentIndex, photos]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keyboard navigation
  useEffect(() => {
    if (!photo) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        if (isZoomed) {
          setZoom(1);
          setPan({ x: 0, y: 0 });
        } else {
          onClose();
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const next = photos[(currentIndex + 1) % photos.length];
        if (next) onNavigate(next.id);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prev = photos[(currentIndex - 1 + photos.length) % photos.length];
        if (prev) onNavigate(prev.id);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        onToggleFavorite(photo.id);
      } else if (e.key === ' ') {
        e.preventDefault();
        setAutoAdvance((prev) => !prev);
        setSlideTick((t) => t + 1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [photo, currentIndex, photos, onClose, onNavigate, onToggleFavorite, isZoomed]);

  // Slideshow timer
  useEffect(() => {
    if (!autoAdvance || !photo || photos.length <= 1) return;
    const timer = window.setInterval(() => {
      const next = photos[(currentIndex + 1) % photos.length];
      if (next) onNavigate(next.id);
    }, SLIDESHOW_MS);
    return () => window.clearInterval(timer);
  }, [autoAdvance, photo, currentIndex, photos, onNavigate]);

  const clampPan = useCallback((nextX: number, nextY: number, scale: number) => {
    const vp = viewportRef.current;
    if (!vp || scale <= 1.01) return { x: 0, y: 0 };
    const maxX = Math.max(0, ((scale - 1) * vp.clientWidth) / 2);
    const maxY = Math.max(0, ((scale - 1) * vp.clientHeight) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, nextX)),
      y: Math.max(-maxY, Math.min(maxY, nextY)),
    };
  }, []);

  const handleWheelZoom = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      setZoom((prevZoom) => {
        const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prevZoom * factor));
        setPan((prevPan) =>
          nextZoom <= 1.01
            ? { x: 0, y: 0 }
            : clampPan(
                (prevPan.x * nextZoom) / prevZoom,
                (prevPan.y * nextZoom) / prevZoom,
                nextZoom
              )
        );
        return nextZoom <= 1.02 ? 1 : nextZoom;
      });
    },
    [clampPan]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLImageElement>) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      dragStateRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        originX: pan.x,
        originY: pan.y,
        moved: 0,
      };
      if (isZoomed) {
        setIsDragging(true);
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    },
    [isZoomed, pan.x, pan.y]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLImageElement>) => {
      const ds = dragStateRef.current;
      if (!ds.active) return;
      const dx = e.clientX - ds.startX;
      const dy = e.clientY - ds.startY;
      ds.moved = Math.max(ds.moved, Math.hypot(dx, dy));
      if (zoom > 1.01) {
        setPan(clampPan(ds.originX + dx, ds.originY + dy, zoom));
      }
    },
    [zoom, clampPan]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLImageElement>) => {
      const ds = dragStateRef.current;
      if (!ds.active) return;
      ds.active = false;
      setIsDragging(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      if (ds.moved < 5) {
        // Quick click toggles between fit (1×) and crisp detail zoom (2.2×)
        setZoom((prev) => {
          if (prev > 1.05) {
            setPan({ x: 0, y: 0 });
            return 1;
          }
          return 2.2;
        });
      }
    },
    []
  );

  const neighborStrip = useMemo(() => {
    if (photos.length <= 1 || currentIndex < 0) return [];
    const total = photos.length;
    if (total <= FILMSTRIP_RADIUS * 2 + 1) {
      return photos.map((p, idx) => ({ photo: p, index: idx }));
    }
    const items: Array<{ photo: PhotoItem; index: number }> = [];
    for (let delta = -FILMSTRIP_RADIUS; delta <= FILMSTRIP_RADIUS; delta++) {
      const idx = (currentIndex + delta + total) % total;
      items.push({ photo: photos[idx], index: idx });
    }
    return items;
  }, [photos, currentIndex]);

  if (!photo) return null;

  const isFav = favorites.has(photo.id);
  const goPrev = () => {
    const prev = photos[(currentIndex - 1 + photos.length) % photos.length];
    if (prev) onNavigate(prev.id);
  };
  const goNext = () => {
    const next = photos[(currentIndex + 1) % photos.length];
    if (next) onNavigate(next.id);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Viewing ${photo.title}`}
      className="fixed inset-0 z-50 bg-[#050507] flex flex-col select-none"
      onClick={onClose}
    >
      {/* Slim top-edge slideshow progress indicator */}
      {autoAdvance && photos.length > 1 && (
        <div
          className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[2px] bg-white/[0.08]"
          aria-hidden="true"
        >
          <div
            key={`${photo.id}-${slideTick}`}
            className="h-full bg-[#F2B705] lightbox-progress-bar"
          />
        </div>
      )}

      {/* Main unobstructed full-resolution photo viewport */}
      <div
        ref={viewportRef}
        onWheel={handleWheelZoom}
        className="relative flex-1 min-h-0 flex items-center justify-center p-4 md:p-10 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {photos.length > 1 && (
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous photograph"
            className={`fixed left-4 md:left-6 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-[#101015]/82 hover:bg-[#1C1C24] border border-white/[0.12] text-[#F5F5F7] flex items-center justify-center transition-opacity duration-300 ${
              chromeVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        {imgError ? (
          <div className="flex flex-col items-center justify-center gap-3 px-8 py-12 rounded-[6px] bg-[#121216] border border-white/10 text-center max-w-md">
            <ImageOff className="w-8 h-8 text-[#7A7A86]" aria-hidden="true" />
            <p className="font-serif text-lg text-[#F5F5F7]">Unable to display this image</p>
            <p className="text-xs text-[#9A9AA3] font-mono break-all">{photo.name}</p>
          </div>
        ) : effectiveSrc ? (
          <img
            src={effectiveSrc}
            alt={photo.title}
            draggable={false}
            referrerPolicy="no-referrer"
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setPhotoDimensions(photo.id, img.naturalWidth, img.naturalHeight);
              }
            }}
            onError={() => setImgError(true)}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
            className={`max-w-full max-h-full object-contain rounded-[4px] shadow-[0_32px_100px_rgba(0,0,0,0.88)] will-change-transform touch-none ${
              isDragging
                ? 'cursor-grabbing'
                : isZoomed
                ? 'cursor-grab transition-transform duration-150 ease-out'
                : 'cursor-zoom-in transition-transform duration-200 ease-out'
            }`}
          />
        ) : null}

        {photos.length > 1 && (
          <button
            type="button"
            onClick={goNext}
            aria-label="Next photograph"
            className={`fixed right-4 md:right-6 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-[#101015]/82 hover:bg-[#1C1C24] border border-white/[0.12] text-[#F5F5F7] flex items-center justify-center transition-opacity duration-300 ${
              chromeVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Floating top scrim overlay (auto-fades on stillness) */}
      <div
        className={`fixed inset-x-0 top-0 z-30 flex items-start justify-between gap-6 px-6 pt-5 pb-14 bg-gradient-to-b from-[#050507]/90 via-[#050507]/50 to-transparent pointer-events-none transition-opacity duration-300 ${
          chromeVisible ? 'opacity-100' : 'opacity-0'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 pointer-events-auto">
          <h2 className="font-serif text-lg md:text-xl text-[#F5F5F7] truncate leading-tight">
            {photo.title}
          </h2>
          <p className="text-xs text-[#A4A4AE] font-mono tabular-nums truncate mt-0.5">
            {currentIndex + 1} / {photos.length} · {photo.folder} · {formatFileSize(photo.size)}
            {displayWidth && displayHeight ? ` · ${displayWidth}×${displayHeight}` : ''} ·{' '}
            {formatPhotoDate(photo.lastModified)}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 pointer-events-auto">
          <button
            type="button"
            onClick={() => {
              setAutoAdvance((prev) => !prev);
              setSlideTick((t) => t + 1);
            }}
            aria-label={autoAdvance ? 'Pause slideshow' : 'Start slideshow'}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-[6px] border transition-colors whitespace-nowrap shrink-0 ${
              autoAdvance
                ? 'bg-[#F2B705] text-[#08080A] border-[#F2B705]'
                : 'bg-[#101015]/82 text-[#D8D8E0] border-white/[0.12] hover:border-white/28'
            }`}
          >
            {autoAdvance ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {autoAdvance ? 'Playing' : 'Slideshow'}
          </button>

          <button
            type="button"
            onClick={() => {
              if (isZoomed) {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              } else {
                setZoom(2.2);
              }
            }}
            aria-label={isZoomed ? 'Fit to screen' : 'Zoom in'}
            title={isZoomed ? `Reset zoom (${Math.round(zoom * 100)}%)` : 'Zoom in (scroll wheel)'}
            className="h-9 px-2.5 rounded-[6px] bg-[#101015]/82 border border-white/[0.12] hover:border-white/28 text-[#D8D8E0] hover:text-white inline-flex items-center gap-1.5 transition-colors"
          >
            {isZoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
            {isZoomed && (
              <span className="font-mono text-[11px] tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onToggleFavorite(photo.id)}
            aria-label={isFav ? 'Remove from saved' : 'Save photograph'}
            className={`w-9 h-9 rounded-[6px] border flex items-center justify-center transition-colors ${
              isFav
                ? 'bg-[#F2B705]/16 border-[#F2B705]/55 text-[#F2B705]'
                : 'bg-[#101015]/82 border-white/[0.12] hover:border-white/28 text-[#D8D8E0] hover:text-white'
            }`}
          >
            <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close lightbox"
            className="w-9 h-9 rounded-[6px] bg-[#16161D]/90 border border-white/[0.16] hover:bg-[#F5F5F7] hover:text-[#08080A] text-[#F5F5F7] flex items-center justify-center transition-colors ml-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Floating bottom filmstrip neighbor rail + quiet shortcut line */}
      <div
        className={`fixed inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2.5 px-6 pb-4 pt-12 bg-gradient-to-t from-[#050507]/92 via-[#050507]/55 to-transparent pointer-events-none transition-opacity duration-300 ${
          chromeVisible ? 'opacity-100' : 'opacity-0'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {neighborStrip.length > 1 && (
          <div className="flex items-center gap-1.5 pointer-events-auto max-w-full overflow-x-auto py-1">
            {neighborStrip.map(({ photo: thumb }) => {
              const active = thumb.id === photo.id;
              return (
                <button
                  key={thumb.id}
                  type="button"
                  onClick={() => onNavigate(thumb.id)}
                  aria-label={`Jump to ${thumb.title}`}
                  aria-current={active ? 'true' : undefined}
                  className={`relative shrink-0 overflow-hidden rounded-[4px] transition-all duration-150 ${
                    active
                      ? 'w-14 h-10 ring-1 ring-[#F5F5F7] opacity-100 scale-105'
                      : 'w-11 h-8 ring-1 ring-white/10 opacity-55 hover:opacity-95'
                  }`}
                >
                  <PhotoFrame photo={thumb} className="w-full h-full" />
                </button>
              );
            })}
          </div>
        )}

        <div className="w-full flex items-center justify-between gap-4 text-[11px] text-[#7E7E8A]">
          <span className="font-mono truncate">{photo.relativePath}</span>
          <span className="hidden sm:inline font-mono shrink-0">
            Scroll Zoom · Drag Pan · ←/→ Navigate · F Save · Space Slideshow · Esc Close
          </span>
        </div>
      </div>
    </div>
  );
};
