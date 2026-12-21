import React, { memo, useEffect, useRef, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { PhotoItem } from '../types/photo';
import { acquirePhotoUrl, releasePhotoUrl } from '../utils/mediaResources';

interface PhotoFrameProps {
  photo: PhotoItem;
  alt?: string;
  className?: string;
  imgClassName?: string;
  loading?: 'lazy' | 'eager';
  onNaturalDimensions?: (photoId: string, width: number, height: number) => void;
  draggable?: boolean;
}

const PhotoFrameInner: React.FC<PhotoFrameProps> = ({
  photo,
  alt,
  className = '',
  imgClassName = '',
  loading = 'eager',
  onNaturalDimensions,
  draggable = false,
}) => {
  const isLazy = Boolean(photo.isLazyFile && photo.file);
  const [lazySrc, setLazySrc] = useState<string>('');
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [prevPhotoId, setPrevPhotoId] = useState<string>(photo.id);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const onNaturalDimensionsRef = useRef(onNaturalDimensions);
  onNaturalDimensionsRef.current = onNaturalDimensions;

  const effectiveSrc = isLazy ? lazySrc : photo.url;
  const displayAlt = alt ?? photo.title;

  // Reset status immediately during render when a pooled slot switches to a new photo
  if (photo.id !== prevPhotoId) {
    setPrevPhotoId(photo.id);
    setStatus('loading');
    if (isLazy) {
      setLazySrc('');
    }
  }

  // Acquire ref-counted lazy Blob URL only while this frame is mounted
  useEffect(() => {
    if (!isLazy) return;
    const allocated = acquirePhotoUrl(photo);
    setLazySrc(allocated);
    return () => {
      releasePhotoUrl(photo.id);
    };
  }, [photo.id, isLazy]); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle already-cached / pre-decoded images that complete synchronously
  useEffect(() => {
    if (!effectiveSrc) return;
    const img = imgRef.current;
    if (!img) return;
    if (img.complete) {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        setStatus('loaded');
        onNaturalDimensionsRef.current?.(photo.id, img.naturalWidth, img.naturalHeight);
      } else {
        setStatus('error');
      }
    }
  }, [effectiveSrc, photo.id]);

  if (status === 'error') {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#16161B] to-[#0E0E12] text-[#8E8E98] p-4 text-center ${className}`}
      >
        <ImageOff className="w-6 h-6 text-[#64646E]" aria-hidden="true" />
        <span className="text-xs font-medium text-[#A4A4AE] truncate max-w-full">
          {photo.title || displayAlt}
        </span>
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-[#121216] ${className}`}>
      {status === 'loading' && (
        <div
          className="absolute inset-0 bg-gradient-to-br from-[#16161C] via-[#121216] to-[#0C0C0F]"
          aria-hidden="true"
        />
      )}
      {effectiveSrc && (
        <img
          ref={imgRef}
          src={effectiveSrc}
          alt={displayAlt}
          loading={loading}
          referrerPolicy="no-referrer"
          decoding="async"
          draggable={draggable}
          onLoad={(e) => {
            setStatus('loaded');
            const img = e.currentTarget;
            if (onNaturalDimensionsRef.current && img.naturalWidth > 0 && img.naturalHeight > 0) {
              onNaturalDimensionsRef.current(photo.id, img.naturalWidth, img.naturalHeight);
            }
          }}
          onError={() => setStatus('error')}
          className={`w-full h-full object-cover transition-opacity duration-200 ${
            status === 'loaded' ? 'opacity-100' : 'opacity-0'
          } ${imgClassName}`}
        />
      )}
    </div>
  );
};

export const PhotoFrame = memo(PhotoFrameInner, (prev, next) => {
  return (
    prev.photo.id === next.photo.id &&
    prev.photo.url === next.photo.url &&
    prev.photo.title === next.photo.title &&
    prev.className === next.className &&
    prev.imgClassName === next.imgClassName &&
    prev.loading === next.loading &&
    prev.draggable === next.draggable &&
    prev.onNaturalDimensions === next.onNaturalDimensions
  );
});
