import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { PhotoItem } from '../types/photo';
import { setPhotoDimensions } from '../utils/dimensionsStore';
import {
  acquirePhotoUrl,
  hasCachedCardBitmap,
  peekPhotoUrl,
  releasePhotoUrl,
  requestCardBitmap,
  shouldUseBitmapPipeline,
} from '../utils/mediaResources';

interface PhotoFrameProps {
  photo: PhotoItem;
  alt?: string;
  className?: string;
  imgClassName?: string;
  loading?: 'lazy' | 'eager';
  draggable?: boolean;
}

const PhotoFrameInner: React.FC<PhotoFrameProps> = ({
  photo,
  alt,
  className = '',
  imgClassName = '',
  loading = 'eager',
  draggable = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [inView, setInView] = useState<boolean>(
    loading !== 'lazy' || typeof IntersectionObserver === 'undefined'
  );
  const [useFallbackImg, setUseFallbackImg] = useState<boolean>(
    () => !shouldUseBitmapPipeline(photo)
  );
  const [lazySrc, setLazySrc] = useState<string>(() => peekPhotoUrl(photo));
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>(() =>
    shouldUseBitmapPipeline(photo) && hasCachedCardBitmap(photo.id) ? 'loaded' : 'loading'
  );
  const [wasCached, setWasCached] = useState<boolean>(
    () => shouldUseBitmapPipeline(photo) && hasCachedCardBitmap(photo.id)
  );
  const [prevPhotoId, setPrevPhotoId] = useState<string>(photo.id);

  const displayAlt = alt ?? photo.title;
  const wantBitmap = !useFallbackImg && shouldUseBitmapPipeline(photo);
  const isLazyUrl = Boolean(photo.isLazyFile && photo.file);

  // Reset synchronously when a pooled card slot switches to a different photo (zero stale flash)
  if (photo.id !== prevPhotoId) {
    setPrevPhotoId(photo.id);
    const nextCanBitmap = shouldUseBitmapPipeline(photo);
    const cachedHit = nextCanBitmap && hasCachedCardBitmap(photo.id);
    setUseFallbackImg(!nextCanBitmap);
    setWasCached(cachedHit);
    setStatus(cachedHit ? 'loaded' : 'loading');
    setLazySrc(nextCanBitmap ? '' : peekPhotoUrl(photo));
  }

  // Gate lazy Contact Wall tiles so off-screen images never consume decode queue bandwidth
  useEffect(() => {
    if (loading !== 'lazy' || inView) return;
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '420px' }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [loading, inView]);

  // Fast lossless in-memory ImageBitmap path (ZERO disk writes, crisp up to 1280px, off-main-thread decode)
  useLayoutEffect(() => {
    if (!inView || !wantBitmap) return;
    let active = true;

    const detach = requestCardBitmap(photo, 'high', (entry) => {
      if (!active) return;
      if (!entry) {
        // Fall back seamlessly to direct <img> URL if ImageBitmap decoding isn't supported for this file
        setUseFallbackImg(true);
        setWasCached(false);
        setStatus('loading');
        return;
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const bm = entry.bitmap;
        if (canvas.width !== bm.width || canvas.height !== bm.height) {
          canvas.width = bm.width;
          canvas.height = bm.height;
        }
        const ctx = canvas.getContext('2d', { alpha: true });
        if (ctx) {
          ctx.clearRect(0, 0, bm.width, bm.height);
          ctx.drawImage(bm, 0, 0);
        }
      }
      setStatus('loaded');
    });

    return () => {
      active = false;
      detach();
    };
  }, [inView, wantBitmap, photo.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fallback / showcase / animated GIF / SVG <img> path with ref-counted lazy Blob URLs
  useEffect(() => {
    if (!inView || wantBitmap) return;
    if (!isLazyUrl) return;
    const allocated = acquirePhotoUrl(photo);
    setLazySrc(allocated);
    return () => {
      releasePhotoUrl(photo.id);
    };
  }, [inView, wantBitmap, photo.id, isLazyUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  const effectiveSrc = wantBitmap ? '' : isLazyUrl ? lazySrc : photo.url;

  useEffect(() => {
    if (wantBitmap || !effectiveSrc) return;
    const img = imgRef.current;
    if (!img) return;
    if (img.complete) {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        setStatus('loaded');
        setPhotoDimensions(photo.id, img.naturalWidth, img.naturalHeight);
      } else {
        setStatus('error');
      }
    }
  }, [wantBitmap, effectiveSrc, photo.id]);

  if (status === 'error') {
    return (
      <div
        ref={containerRef}
        className={`flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#16161B] to-[#0E0E12] text-[#8E8E98] p-4 text-center ${className}`}
      >
        <ImageOff className="w-6 h-6 text-[#64646E]" aria-hidden="true" />
        <span className="text-xs font-medium text-[#A4A4AE] truncate max-w-full">
          {photo.title || displayAlt}
        </span>
      </div>
    );
  }

  const revealClass = wasCached ? '' : 'transition-opacity duration-150 ease-out';

  return (
    <div ref={containerRef} className={`relative overflow-hidden bg-[#111115] ${className}`}>
      {status === 'loading' && (
        <div
          className="absolute inset-0 bg-gradient-to-br from-[#18181F] via-[#121217] to-[#0D0D11]"
          aria-hidden="true"
        />
      )}

      {wantBitmap ? (
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={displayAlt}
          className={`w-full h-full object-cover ${revealClass} ${
            status === 'loaded' ? 'opacity-100' : 'opacity-0'
          } ${imgClassName}`}
        />
      ) : (
        inView &&
        effectiveSrc && (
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
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setPhotoDimensions(photo.id, img.naturalWidth, img.naturalHeight);
              }
            }}
            onError={() => setStatus('error')}
            className={`w-full h-full object-cover ${revealClass} ${
              status === 'loaded' ? 'opacity-100' : 'opacity-0'
            } ${imgClassName}`}
          />
        )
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
    prev.draggable === next.draggable
  );
});
