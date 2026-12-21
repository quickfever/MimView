import React, { useEffect, useState } from 'react';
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

export const PhotoLightbox: React.FC<PhotoLightboxProps> = ({
  photos,
  activePhotoId,
  favorites,
  onClose,
  onNavigate,
  onToggleFavorite,
}) => {
  const [isZoomed, setIsZoomed] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [lazySrc, setLazySrc] = useState('');

  const currentIndex = activePhotoId
    ? photos.findIndex((p) => p.id === activePhotoId)
    : -1;
  const photo = currentIndex >= 0 ? photos[currentIndex] : null;
  const dims = usePhotoDimensions(photo?.id, photo?.aspectRatio ?? 4 / 3);
  const displayWidth = dims.width ?? photo?.width;
  const displayHeight = dims.height ?? photo?.height;
  const isLazy = Boolean(photo?.isLazyFile && photo?.file);
  const effectiveSrc = photo ? (isLazy ? lazySrc || peekPhotoUrl(photo) : photo.url) : '';

  useEffect(() => {
    setIsZoomed(false);
    setImgError(false);
    if (!activePhotoId) {
      setAutoAdvance(false);
      setLazySrc('');
    }
  }, [activePhotoId]);

  // Acquire full-quality lazy Blob URL for the active photo and pre-decode neighbors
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

  useEffect(() => {
    if (!photo) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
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
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [photo, currentIndex, photos, onClose, onNavigate, onToggleFavorite]);

  useEffect(() => {
    if (!autoAdvance || !photo || photos.length <= 1) return;
    const timer = window.setInterval(() => {
      const next = photos[(currentIndex + 1) % photos.length];
      if (next) onNavigate(next.id);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [autoAdvance, photo, currentIndex, photos, onNavigate]);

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
      className="fixed inset-0 z-50 bg-[#050507]/96 backdrop-blur-xl flex flex-col"
      onClick={onClose}
    >
      {/* Top bar */}
      <div
        className="flex items-center justify-between gap-6 px-6 py-4 border-b border-white/10 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <h2 className="font-serif text-lg md:text-xl text-[#F5F5F7] truncate leading-tight">
            {photo.title}
          </h2>
          <p className="text-xs text-[#9A9AA3] font-mono tabular-nums truncate mt-0.5">
            {currentIndex + 1} / {photos.length} · {photo.folder} · {formatFileSize(photo.size)}
            {displayWidth && displayHeight ? ` · ${displayWidth}×${displayHeight}` : ''} ·{' '}
            {formatPhotoDate(photo.lastModified)}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setAutoAdvance((prev) => !prev)}
            aria-label={autoAdvance ? 'Pause slideshow' : 'Start slideshow'}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              autoAdvance
                ? 'bg-[#F2B705] text-[#08080A] border-[#F2B705]'
                : 'bg-[#121216] text-[#D2D2DA] border-white/10 hover:border-white/25'
            }`}
          >
            {autoAdvance ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {autoAdvance ? 'Playing' : 'Slideshow'}
          </button>

          <button
            type="button"
            onClick={() => setIsZoomed((prev) => !prev)}
            aria-label={isZoomed ? 'Fit to screen' : 'Zoom in'}
            className="w-10 h-10 rounded-lg bg-[#121216] border border-white/10 hover:border-white/25 text-[#D2D2DA] hover:text-white flex items-center justify-center transition-colors"
          >
            {isZoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => onToggleFavorite(photo.id)}
            aria-label={isFav ? 'Remove from saved' : 'Save photograph'}
            className={`w-10 h-10 rounded-lg border flex items-center justify-center transition-colors ${
              isFav
                ? 'bg-[#F2B705]/15 border-[#F2B705]/60 text-[#F2B705]'
                : 'bg-[#121216] border-white/10 hover:border-white/25 text-[#D2D2DA] hover:text-white'
            }`}
          >
            <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close lightbox"
            className="w-10 h-10 rounded-lg bg-[#18181E] border border-white/15 hover:bg-white hover:text-[#08080A] text-[#F5F5F7] flex items-center justify-center transition-colors ml-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main unobstructed photo viewport */}
      <div
        className="relative flex-1 min-h-0 flex items-center justify-center p-6 md:p-12 overflow-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {photos.length > 1 && (
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous photograph"
            className="fixed left-4 md:left-6 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-[#121216]/90 hover:bg-[#1E1E26] border border-white/12 text-[#F5F5F7] flex items-center justify-center transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        {imgError ? (
          <div className="flex flex-col items-center justify-center gap-3 px-8 py-12 rounded-xl bg-[#121216] border border-white/10 text-center max-w-md">
            <ImageOff className="w-8 h-8 text-[#7A7A86]" aria-hidden="true" />
            <p className="font-serif text-lg text-[#F5F5F7]">Unable to display this image</p>
            <p className="text-xs text-[#9A9AA3] font-mono break-all">{photo.name}</p>
          </div>
        ) : effectiveSrc ? (
          <img
            src={effectiveSrc}
            alt={photo.title}
            referrerPolicy="no-referrer"
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setPhotoDimensions(photo.id, img.naturalWidth, img.naturalHeight);
              }
            }}
            onError={() => setImgError(true)}
            onClick={() => setIsZoomed((prev) => !prev)}
            className={`rounded-lg shadow-[0_32px_100px_rgba(0,0,0,0.85)] transition-transform duration-300 ${
              isZoomed
                ? 'max-w-none cursor-zoom-out scale-100'
                : 'max-w-full max-h-full object-contain cursor-zoom-in'
            }`}
          />
        ) : null}

        {photos.length > 1 && (
          <button
            type="button"
            onClick={goNext}
            aria-label="Next photograph"
            className="fixed right-4 md:right-6 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-[#121216]/90 hover:bg-[#1E1E26] border border-white/12 text-[#F5F5F7] flex items-center justify-center transition-colors"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Quiet bottom filename & keyboard reference */}
      <div
        className="flex items-center justify-between gap-4 px-6 py-3 border-t border-white/8 text-xs text-[#8E8E98] shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="font-mono truncate">{photo.relativePath}</span>
        <span className="hidden sm:inline font-mono shrink-0">
          ←/→ Navigate · F Save · Space Slideshow · Esc Close
        </span>
      </div>
    </div>
  );
};
