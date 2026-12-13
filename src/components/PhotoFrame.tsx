import React, { useEffect, useRef, useState } from 'react';
import { ImageOff } from 'lucide-react';

interface PhotoFrameProps {
  src: string;
  alt: string;
  title?: string;
  className?: string;
  imgClassName?: string;
  onNaturalDimensions?: (width: number, height: number) => void;
  draggable?: boolean;
}

export const PhotoFrame: React.FC<PhotoFrameProps> = ({
  src,
  alt,
  title,
  className = '',
  imgClassName = '',
  onNaturalDimensions,
  draggable = false,
}) => {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [prevSrc, setPrevSrc] = useState(src);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const onNaturalDimensionsRef = useRef(onNaturalDimensions);
  onNaturalDimensionsRef.current = onNaturalDimensions;

  // Reset status immediately during render whenever src changes on a recycled slot
  if (src !== prevSrc) {
    setPrevSrc(src);
    setStatus('loading');
  }

  // Handle already-cached images that finish synchronously before onLoad fires
  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    if (img.complete) {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        setStatus('loaded');
        onNaturalDimensionsRef.current?.(img.naturalWidth, img.naturalHeight);
      } else {
        setStatus('error');
      }
    }
  }, [src]);

  if (status === 'error') {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#16161B] to-[#0E0E12] text-[#8E8E98] p-4 text-center ${className}`}
      >
        <ImageOff className="w-6 h-6 text-[#64646E]" aria-hidden="true" />
        <span className="text-xs font-medium text-[#A4A4AE] truncate max-w-full">
          {title || alt}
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
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        decoding="async"
        draggable={draggable}
        onLoad={(e) => {
          setStatus('loaded');
          const img = e.currentTarget;
          if (onNaturalDimensions && img.naturalWidth > 0 && img.naturalHeight > 0) {
            onNaturalDimensions(img.naturalWidth, img.naturalHeight);
          }
        }}
        onError={() => setStatus('error')}
        className={`w-full h-full object-cover transition-opacity duration-300 ${
          status === 'loaded' ? 'opacity-100' : 'opacity-0'
        } ${imgClassName}`}
      />
    </div>
  );
};
