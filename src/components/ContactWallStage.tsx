import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Heart, Search, ArrowUpDown, FolderOpen, X } from 'lucide-react';
import { PhotoItem, SortOption } from '../types/photo';
import { PhotoFrame } from './PhotoFrame';
import { formatFileSize, formatPhotoDate } from '../utils/folderLoader';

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
  onUpdateDimensions: (id: string, width: number, height: number) => void;
  onOpenFolder: () => void;
}

const INITIAL_PAGE_SIZE = 60;

interface WallTileProps {
  photo: PhotoItem;
  isFav: boolean;
  onOpen: (photo: PhotoItem) => void;
  onToggleFavorite: (id: string) => void;
  onUpdateDimensions: (id: string, width: number, height: number) => void;
}

const WallTile = memo(
  ({ photo, isFav, onOpen, onToggleFavorite, onUpdateDimensions }: WallTileProps) => {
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
          className="relative rounded-xl overflow-hidden bg-[#121216] ring-1 ring-white/10 group-hover:ring-[#F2B705]/70 transition-shadow duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F2B705]"
          style={{ aspectRatio: `${photo.aspectRatio}` }}
        >
          <PhotoFrame
            photo={photo}
            loading="lazy"
            className="w-full h-full"
            imgClassName="group-hover:scale-[1.02] transition-transform duration-300"
            onNaturalDimensions={onUpdateDimensions}
          />

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(photo.id);
            }}
            aria-label={isFav ? `Remove ${photo.title} from saved` : `Save ${photo.title}`}
            className={`absolute top-2.5 right-2.5 w-9 h-9 rounded-lg flex items-center justify-center transition-opacity duration-150 ${
              isFav
                ? 'bg-[#08080A]/86 text-[#F2B705] opacity-100'
                : 'bg-[#08080A]/76 text-white/85 opacity-0 group-hover:opacity-100 hover:text-white'
            }`}
          >
            <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
          </button>
        </div>

        <div className="pt-2.5 px-0.5 flex items-baseline justify-between gap-3">
          <h2 className="font-serif text-sm text-[#F5F5F7] truncate">{photo.title}</h2>
          <span className="text-[11px] text-[#8E8E98] font-mono tabular-nums whitespace-nowrap shrink-0">
            {photo.width && photo.height
              ? `${photo.width}×${photo.height}`
              : formatFileSize(photo.size)}
          </span>
        </div>
        <p className="px-0.5 text-xs text-[#7E7E88] truncate">
          {photo.folder} · {formatPhotoDate(photo.lastModified)}
        </p>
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
  onUpdateDimensions,
  onOpenFolder,
}) => {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('date');
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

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
  }, [folderName, selectedSubfolder, favoritesOnly, query, sortBy]);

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
      <div className="max-w-[1440px] mx-auto px-6 md:px-10 pt-8 pb-24">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-white/10">
          <div>
            <p className="text-xs text-[#9A9AA3] font-mono tabular-nums mb-1.5">
              {folderName} · {filteredPhotos.length} {filteredPhotos.length === 1 ? 'photograph' : 'photographs'}
              {favorites.size > 0 ? ` · ${favorites.size} saved` : ''}
            </p>
            <h1 className="font-serif text-3xl md:text-4xl font-normal tracking-tight text-[#F5F5F7] [text-wrap:balance]">
              Contact Wall
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1 sm:flex-initial">
              <Search
                className="w-4 h-4 text-[#8E8E98] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter by filename..."
                aria-label="Filter photos by filename"
                className="w-full pl-9 pr-8 py-2 text-sm bg-[#121216] text-[#F5F5F7] placeholder-[#72727C] border border-white/10 rounded-lg focus:outline-none focus:border-[#F2B705]/70 transition-colors"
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

            <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#D2D2DA] bg-[#121216] border border-white/10 rounded-lg">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#8E8E98]" aria-hidden="true" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort photographs"
                className="bg-transparent text-xs text-[#F5F5F7] focus:outline-none cursor-pointer"
              >
                <option value="date" className="bg-[#121216]">Newest First</option>
                <option value="name" className="bg-[#121216]">Filename A–Z</option>
                <option value="size" className="bg-[#121216]">Largest File</option>
              </select>
            </label>

            <button
              type="button"
              onClick={onToggleFavoritesOnly}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                favoritesOnly
                  ? 'bg-[#F2B705] text-[#08080A] border-[#F2B705]'
                  : 'bg-[#121216] text-[#D2D2DA] border-white/10 hover:border-white/25'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-current' : ''}`} />
              Saved Only
            </button>
          </div>
        </div>

        {subfolders.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto py-4 border-b border-white/8">
            <button
              type="button"
              onClick={() => onSelectSubfolder('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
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
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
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
            <p className="font-serif text-xl text-[#F5F5F7] mb-2">No matching photographs</p>
            <p className="text-sm text-[#9A9AA3] mb-6">
              Try clearing your search filter or select another local folder from Windows Explorer.
            </p>
            <button
              type="button"
              onClick={onOpenFolder}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#F2B705] text-[#08080A] rounded-lg hover:bg-[#f6c52e] transition-colors"
            >
              <FolderOpen className="w-4 h-4" />
              Select Folder
            </button>
          </div>
        ) : (
          <>
            <div className="mt-8 columns-1 sm:columns-2 lg:columns-3 xl:columns-4 gap-5 space-y-5">
              {displayedPhotos.map((photo) => (
                <WallTile
                  key={photo.id}
                  photo={photo}
                  isFav={favorites.has(photo.id)}
                  onOpen={handleOpenTile}
                  onToggleFavorite={onToggleFavorite}
                  onUpdateDimensions={onUpdateDimensions}
                />
              ))}
            </div>

            {hasMore && (
              <div ref={sentinelRef} className="mt-12 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + INITIAL_PAGE_SIZE)}
                  className="px-5 py-2.5 text-sm font-medium text-[#F5F5F7] bg-[#14141A] hover:bg-[#1C1C24] border border-white/12 rounded-lg transition-colors"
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
