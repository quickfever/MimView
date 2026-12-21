import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Heart, Search, ArrowUpDown, FolderOpen, X, Captions, ArrowRight } from 'lucide-react';
import { PhotoItem, SortOption } from '../types/photo';
import { PhotoFrame } from './PhotoFrame';
import { formatFileSize, formatPhotoDate } from '../utils/folderLoader';
import { usePhotoDimensions } from '../utils/dimensionsStore';

interface ContactWallStageProps {
  photos: PhotoItem[];
  folderName: string;
  subfolders: string[];
  selectedSubfolder: string;
  onSelectSubfolder: (folder: string) => void;
  favoritesOnly: boolean;
  onToggleFavoritesOnly: () => void;
  favorites: Set<string>;
  onToggleFavorite: (id: string) => void;
  onSelectPhoto: (photo: PhotoItem, orderedContext?: PhotoItem[]) => void;
  onOpenFolder: () => void;
  viewKind?: 'wall' | 'favorites';
  onReturnToStage?: () => void;
}

const INITIAL_PAGE_SIZE = 60;

interface WallTileProps {
  photo: PhotoItem;
  isFav: boolean;
  showLabels: boolean;
  onOpen: (photo: PhotoItem) => void;
  onToggleFavorite: (id: string) => void;
}

const WallTile = memo(
  ({ photo, isFav, showLabels, onOpen, onToggleFavorite }: WallTileProps) => {
    const dims = usePhotoDimensions(photo.id, photo.aspectRatio);
    const width = dims.width ?? photo.width;
    const height = dims.height ?? photo.height;
    const aspectRatio = dims.aspectRatio;
    const metaLabel = width && height ? `${width}×${height}` : formatFileSize(photo.size);

    return (
      <article className="break-inside-avoid group">
        <div
          onClick={() => onOpen(photo)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpen(photo);
            }
          }}
          className="relative rounded-[6px] overflow-hidden bg-[#111115] ring-1 ring-white/[0.08] group-hover:ring-[#F5F5F7]/75 transition-shadow duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F5F5F7]"
          style={{ aspectRatio: `${aspectRatio}` }}
        >
          <PhotoFrame
            photo={photo}
            loading="lazy"
            className="w-full h-full"
            imgClassName="group-hover:scale-[1.02] transition-transform duration-300"
          />

          <div
            className="pointer-events-none absolute inset-0 rounded-[6px] ring-1 ring-inset ring-white/[0.05]"
            aria-hidden="true"
          />

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(photo.id);
            }}
            aria-label={isFav ? `Remove ${photo.title} from saved` : `Save ${photo.title}`}
            className={`absolute top-2 right-2 w-8 h-8 rounded-[5px] flex items-center justify-center transition-opacity duration-150 ${
              isFav
                ? 'bg-[#08080A]/86 text-[#F2B705] opacity-100'
                : 'bg-[#08080A]/76 text-white/85 opacity-0 group-hover:opacity-100 hover:text-white'
            }`}
          >
            <Heart className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
          </button>

          {!showLabels && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 pt-10 pb-2.5 px-3 bg-gradient-to-t from-black/88 via-black/44 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-180 flex items-end justify-between gap-2">
              <span className="font-serif text-xs text-[#F5F5F7] truncate">
                {photo.title}
              </span>
              <span className="font-mono text-[10px] tabular-nums text-[#C8C8D2] whitespace-nowrap shrink-0">
                {metaLabel}
              </span>
            </div>
          )}
        </div>

        {showLabels && (
          <div className="pt-2 px-0.5 pb-1">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-serif text-sm text-[#F5F5F7] truncate">{photo.title}</h2>
              <span className="text-[11px] text-[#8E8E98] font-mono tabular-nums whitespace-nowrap shrink-0">
                {metaLabel}
              </span>
            </div>
            <p className="text-[11px] text-[#787884] truncate">
              {photo.folder} · {formatPhotoDate(photo.lastModified)}
            </p>
          </div>
        )}
      </article>
    );
  }
);
WallTile.displayName = 'WallTile';

export const ContactWallStage: React.FC<ContactWallStageProps> = ({
  photos,
  folderName,
  subfolders,
  selectedSubfolder,
  onSelectSubfolder,
  favoritesOnly,
  onToggleFavoritesOnly,
  favorites,
  onToggleFavorite,
  onSelectPhoto,
  onOpenFolder,
  viewKind = 'wall',
  onReturnToStage,
}) => {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('date');
  const [showLabels, setShowLabels] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const isFavoritesView = viewKind === 'favorites';

  const filteredPhotos = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? photos.filter(
          (p) =>
            p.title.toLowerCase().includes(q) ||
            p.name.toLowerCase().includes(q) ||
            p.folder.toLowerCase().includes(q)
        )
      : [...photos];

    if (sortBy === 'name') {
      list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    } else if (sortBy === 'date') {
      list.sort((a, b) => b.lastModified - a.lastModified);
    } else if (sortBy === 'size') {
      list.sort((a, b) => b.size - a.size);
    }
    return list;
  }, [photos, query, sortBy]);

  const filteredPhotosRef = useRef(filteredPhotos);
  filteredPhotosRef.current = filteredPhotos;

  const handleOpenTile = useCallback(
    (photo: PhotoItem) => {
      onSelectPhoto(photo, filteredPhotosRef.current);
    },
    [onSelectPhoto]
  );

  useEffect(() => {
    setVisibleLimit(INITIAL_PAGE_SIZE);
  }, [folderName, selectedSubfolder, favoritesOnly, query, sortBy, viewKind]);

  // Progressive infinite loading as the user scrolls near the bottom
  const hasMore = visibleLimit < filteredPhotos.length;
  useEffect(() => {
    if (!hasMore || typeof IntersectionObserver === 'undefined') return;
    const node = sentinelRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleLimit((prev) => prev + INITIAL_PAGE_SIZE);
        }
      },
      { rootMargin: '600px' }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, filteredPhotos.length]);

  const displayedPhotos = filteredPhotos.slice(0, visibleLimit);

  return (
    <div className="w-full h-full overflow-y-auto bg-[#08080A]">
      <div className="max-w-[1480px] mx-auto px-6 md:px-10 pt-8 pb-24">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-5 border-b border-white/[0.08]">
          <div>
            <p className="text-xs text-[#8E8E98] font-mono tabular-nums mb-1.5">
              {folderName} · {filteredPhotos.length}{' '}
              {filteredPhotos.length === 1 ? 'photograph' : 'photographs'}
              {!isFavoritesView && favorites.size > 0 ? ` · ${favorites.size} saved` : ''}
            </p>
            <h1 className="font-serif text-3xl md:text-4xl font-normal tracking-tight text-[#F5F5F7] [text-wrap:balance]">
              {isFavoritesView ? 'Favorites' : 'Contact Wall'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[210px] flex-1 sm:flex-initial">
              <Search
                className="w-3.5 h-3.5 text-[#8E8E98] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter by filename..."
                aria-label="Filter photos by filename"
                className="w-full pl-8 pr-8 py-2 text-xs bg-[#111116] text-[#F5F5F7] placeholder-[#6E6E78] border border-white/[0.09] rounded-[6px] focus:outline-none focus:border-white/30 transition-colors"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E8E98] hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#D2D2DA] bg-[#111116] border border-white/[0.09] rounded-[6px]">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#8E8E98]" aria-hidden="true" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort photographs"
                className="bg-transparent text-xs text-[#F5F5F7] focus:outline-none cursor-pointer"
              >
                <option value="date" className="bg-[#111116]">Newest First</option>
                <option value="name" className="bg-[#111116]">Filename A–Z</option>
                <option value="size" className="bg-[#111116]">Largest File</option>
              </select>
            </label>

            <button
              type="button"
              onClick={() => setShowLabels((prev) => !prev)}
              aria-pressed={showLabels}
              title={showLabels ? 'Switch to clean wall' : 'Show captions beneath tiles'}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-[6px] border transition-colors whitespace-nowrap shrink-0 ${
                showLabels
                  ? 'bg-white/14 text-[#F5F5F7] border-white/25'
                  : 'bg-[#111116] text-[#B8B8C2] border-white/[0.09] hover:border-white/20 hover:text-[#F5F5F7]'
              }`}
            >
              <Captions className="w-3.5 h-3.5" aria-hidden="true" />
              {showLabels ? 'Labeled' : 'Clean'}
            </button>

            {!isFavoritesView && (
              <button
                type="button"
                onClick={onToggleFavoritesOnly}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-[6px] border transition-colors whitespace-nowrap shrink-0 ${
                  favoritesOnly
                    ? 'bg-[#F2B705]/15 text-[#F2B705] border-[#F2B705]/50'
                    : 'bg-[#111116] text-[#B8B8C2] border-white/[0.09] hover:border-white/20 hover:text-[#F5F5F7]'
                }`}
              >
                <Heart className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-current' : ''}`} />
                Saved
              </button>
            )}
          </div>
        </div>

        {subfolders.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto py-3.5 border-b border-white/[0.06]">
            <button
              type="button"
              onClick={() => onSelectSubfolder('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-[5px] transition-colors whitespace-nowrap shrink-0 ${
                selectedSubfolder === 'all'
                  ? 'bg-white/12 text-[#F5F5F7]'
                  : 'text-[#8E8E98] hover:text-[#F5F5F7]'
              }`}
            >
              All Folders
            </button>
            {subfolders.map((sub) => (
              <button
                key={sub}
                type="button"
                onClick={() => onSelectSubfolder(sub)}
                className={`px-3 py-1.5 text-xs font-medium rounded-[5px] transition-colors whitespace-nowrap shrink-0 ${
                  selectedSubfolder === sub
                    ? 'bg-white/12 text-[#F5F5F7]'
                    : 'text-[#8E8E98] hover:text-[#F5F5F7]'
                }`}
              >
                {sub}
              </button>
            ))}
          </div>
        )}

        {displayedPhotos.length === 0 ? (
          <div className="py-24 text-center">
            <p className="font-serif text-2xl text-[#F5F5F7] mb-2">
              {isFavoritesView ? 'No saved favorites yet' : 'No matching photographs'}
            </p>
            <p className="text-sm text-[#8E8E98] max-w-md mx-auto mb-6">
              {isFavoritesView
                ? 'Star any photograph while watching Depth Emerge, Drift Stream, or inside the Lightbox to collect your keepers here.'
                : 'Try clearing your search filter or select another local folder from Windows Explorer.'}
            </p>
            {isFavoritesView && onReturnToStage ? (
              <button
                type="button"
                onClick={onReturnToStage}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#F5F5F7] text-[#08080A] rounded-[6px] hover:bg-white transition-colors"
              >
                Explore Depth Emerge
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenFolder}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#F5F5F7] text-[#08080A] rounded-[6px] hover:bg-white transition-colors"
              >
                <FolderOpen className="w-4 h-4" />
                Select Folder
              </button>
            )}
          </div>
        ) : (
          <>
            <div
              className={`mt-7 columns-1 sm:columns-2 lg:columns-3 xl:columns-4 ${
                showLabels ? 'gap-5 space-y-5' : 'gap-3.5 space-y-3.5'
              }`}
            >
              {displayedPhotos.map((photo) => (
                <WallTile
                  key={photo.id}
                  photo={photo}
                  isFav={favorites.has(photo.id)}
                  showLabels={showLabels}
                  onOpen={handleOpenTile}
                  onToggleFavorite={onToggleFavorite}
                />
              ))}
            </div>

            {hasMore && (
              <div ref={sentinelRef} className="mt-12 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + INITIAL_PAGE_SIZE)}
                  className="px-5 py-2.5 text-sm font-medium text-[#F5F5F7] bg-[#14141A] hover:bg-[#1C1C24] border border-white/12 rounded-[6px] transition-colors"
                >
                  Load More ({filteredPhotos.length - visibleLimit} remaining)
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
