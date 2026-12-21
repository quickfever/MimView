import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderOpen,
  Play,
  Pause,
  Shuffle,
  Heart,
  Maximize,
  Minimize,
  RotateCcw,
  Upload,
  HelpCircle,
} from 'lucide-react';
import { DensityLevel, FolderLoadResult, GalleryMode, PhotoItem } from './types/photo';
import { SAMPLE_FOLDER_NAME, SAMPLE_PHOTOS } from './data/samplePhotos';
import {
  isTauriRuntime,
  loadPathsTauri,
  loadPhotosFromDrop,
  loadPhotosFromFileList,
  pickLocalFolderNative,
  pickLocalFolderTauri,
  revokePhotoObjectUrls,
} from './utils/folderLoader';
import { clearPhotoDimensions } from './utils/dimensionsStore';
import { clearAllPhotoUrls } from './utils/mediaResources';
import { DepthEmergeStage } from './components/DepthEmergeStage';
import { DriftStreamStage } from './components/DriftStreamStage';
import { ContactWallStage } from './components/ContactWallStage';
import { WindowsConceptGuide } from './components/WindowsConceptGuide';
import { PhotoLightbox } from './components/PhotoLightbox';

const NAV_ITEMS: Array<{ id: GalleryMode; label: string }> = [
  { id: 'depth', label: 'Depth Emerge' },
  { id: 'stream', label: 'Drift Stream' },
  { id: 'wall', label: 'Contact Wall' },
  { id: 'favorites', label: 'Favorites' },
];

const DENSITY_OPTIONS: Array<{ id: DensityLevel; label: string }> = [
  { id: 'sparse', label: 'Sparse' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'rich', label: 'Rich' },
];

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export default function App() {
  const [mode, setMode] = useState<GalleryMode>('depth');
  const [photos, setPhotos] = useState<PhotoItem[]>(SAMPLE_PHOTOS);
  const [folderName, setFolderName] = useState<string>(SAMPLE_FOLDER_NAME);
  const [isLocalFolder, setIsLocalFolder] = useState<boolean>(false);

  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [speed, setSpeed] = useState<number>(1.0);
  const [density, setDensity] = useState<DensityLevel>('balanced');
  const [selectedSubfolder, setSelectedSubfolder] = useState<string>('all');
  const [favoritesOnly, setFavoritesOnly] = useState<boolean>(false);
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set());
  const [activeLightboxId, setActiveLightboxId] = useState<string | null>(null);
  const [lightboxOrderIds, setLightboxOrderIds] = useState<string[] | null>(null);

  const [isLoadingFolder, setIsLoadingFolder] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [hudVisible, setHudVisible] = useState<boolean>(true);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const directoryInputRef = useRef<HTMLInputElement | null>(null);
  const photosRef = useRef<PhotoItem[]>(photos);
  const dragDepthRef = useRef<number>(0);
  const noticeTimerRef = useRef<number | null>(null);
  const hudTimerRef = useRef<number | null>(null);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  // Clean up object URLs and timers on unmount
  useEffect(() => {
    return () => {
      revokePhotoObjectUrls(photosRef.current);
      clearAllPhotoUrls();
      clearPhotoDimensions();
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    };
  }, []);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
    }, 4200);
  }, []);

  const applyLoadedFolder = useCallback(
    (result: FolderLoadResult) => {
      if (result.photos.length === 0) {
        showNotice(`No supported image files found in "${result.folderName}".`);
        return;
      }

      // Revoke old local blob URLs, GPU bitmaps, and cached dimensions before replacing
      revokePhotoObjectUrls(photosRef.current);
      clearAllPhotoUrls();
      clearPhotoDimensions();

      setPhotos(result.photos);
      setFolderName(result.folderName);
      setIsLocalFolder(true);
      setSelectedSubfolder('all');
      setFavoritesOnly(false);
      setFavorites(new Set());
      setActiveLightboxId(null);
      setLightboxOrderIds(null);

      if (mode === 'guide') {
        setMode('depth');
      }

      const skippedNote =
        result.skippedCount > 0 ? ` (${result.skippedCount} non-image files skipped)` : '';
      showNotice(`Loaded ${result.photos.length} photos from ${result.folderName}${skippedNote}`);
    },
    [mode, showNotice]
  );

  const handleSelectFolder = useCallback(async () => {
    setIsLoadingFolder(true);
    try {
      if (isTauriRuntime()) {
        const result = await pickLocalFolderTauri();
        if (result) {
          applyLoadedFolder(result);
        }
        return;
      }

      const result = await pickLocalFolderNative();
      if (result) {
        applyLoadedFolder(result);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'FALLBACK_REQUIRED') {
        // Seamlessly fall back to webkitdirectory input (works in iframes & all desktop browsers)
        directoryInputRef.current?.click();
      } else {
        showNotice('Could not open that folder. Try dragging the folder directly onto this window.');
      }
    } finally {
      setIsLoadingFolder(false);
    }
  }, [applyLoadedFolder, showNotice]);

  const handleDirectoryInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (files && files.length > 0) {
        const result = loadPhotosFromFileList(files);
        applyLoadedFolder(result);
      }
      // Reset value so the same folder can be re-selected later
      e.target.value = '';
    },
    [applyLoadedFolder]
  );

  const handleResetToSample = useCallback(() => {
    revokePhotoObjectUrls(photosRef.current);
    clearAllPhotoUrls();
    clearPhotoDimensions();
    setPhotos(SAMPLE_PHOTOS);
    setFolderName(SAMPLE_FOLDER_NAME);
    setIsLocalFolder(false);
    setSelectedSubfolder('all');
    setFavoritesOnly(false);
    setFavorites(new Set());
    setActiveLightboxId(null);
    setLightboxOrderIds(null);
    showNotice('Switched back to the curated showcase reel');
  }, [showNotice]);

  // Native Windows Explorer drag-and-drop listener inside Tauri v2
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    let unlisten: (() => void) | undefined;

    (async () => {
      try {
        const { getCurrentWebview } = await import('@tauri-apps/api/webview');
        const webview = getCurrentWebview();
        const detach = await webview.onDragDropEvent(async (event) => {
          const payload = event.payload;
          if (payload.type === 'enter' || payload.type === 'over') {
            setIsDraggingFiles(true);
          } else if (payload.type === 'leave') {
            setIsDraggingFiles(false);
          } else if (payload.type === 'drop') {
            setIsDraggingFiles(false);
            if (payload.paths && payload.paths.length > 0) {
              setIsLoadingFolder(true);
              try {
                const result = await loadPathsTauri(payload.paths);
                if (active) {
                  applyLoadedFolder(result);
                }
              } catch {
                if (active) {
                  showNotice('Unable to read dropped folder. Try Select Folder instead.');
                }
              } finally {
                if (active) {
                  setIsLoadingFolder(false);
                }
              }
            }
          }
        });
        if (active) {
          unlisten = detach;
        } else {
          detach();
        }
      } catch {
        // Fallback silently if webview drag-drop API is unavailable
      }
    })();

    return () => {
      active = false;
      unlisten?.();
    };
  }, [applyLoadedFolder, showNotice]);

  // Drag-and-drop full Windows folders directly onto the stage
  const handleDragEnter = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFiles(true);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingFiles(false);
    }
  }, []);

  const handleDrop = useCallback(
    async (e: React.DragEvent<HTMLDivElement>) => {
      if (!e.dataTransfer || !e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDraggingFiles(false);

      setIsLoadingFolder(true);
      try {
        const result = await loadPhotosFromDrop(e.dataTransfer);
        applyLoadedFolder(result);
      } catch {
        showNotice('Unable to read dropped files. Please try Select Folder instead.');
      } finally {
        setIsLoadingFolder(false);
      }
    },
    [applyLoadedFolder, showNotice]
  );

  const handleToggleFavorite = useCallback((id: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleShuffle = useCallback(() => {
    setPhotos((prev) => shuffleArray(prev));
    showNotice('Shuffled photograph order');
  }, [showNotice]);

  // Fullscreen management + auto-hiding HUD in kinetic modes
  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await (rootRef.current || document.documentElement).requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      showNotice('Fullscreen is restricted by the current browser frame');
    }
  }, [showNotice]);

  useEffect(() => {
    const onFullscreenChange = () => {
      const fs = Boolean(document.fullscreenElement);
      setIsFullscreen(fs);
      setHudVisible(true);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  // Auto-hide controls after 3.5s of stillness when in fullscreen kinetic view
  useEffect(() => {
    if (!isFullscreen || (mode !== 'depth' && mode !== 'stream')) {
      setHudVisible(true);
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
      return;
    }

    const wakeHud = () => {
      setHudVisible(true);
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
      hudTimerRef.current = window.setTimeout(() => {
        setHudVisible(false);
      }, 3500);
    };

    wakeHud();
    window.addEventListener('mousemove', wakeHud, { passive: true });
    window.addEventListener('keydown', wakeHud);
    return () => {
      window.removeEventListener('mousemove', wakeHud);
      window.removeEventListener('keydown', wakeHud);
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    };
  }, [isFullscreen, mode]);

  // Global keyboard shortcuts when lightbox is closed
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeLightboxId) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === ' ' && (mode === 'depth' || mode === 'stream')) {
        // Allow Space to activate focused buttons/links normally
        if (target && (target.tagName === 'BUTTON' || target.tagName === 'A' || target.getAttribute('role') === 'button')) {
          return;
        }
        e.preventDefault();
        setIsPlaying((prev) => !prev);
      } else if (e.key.toLowerCase() === 's' && (mode === 'depth' || mode === 'stream')) {
        e.preventDefault();
        handleShuffle();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeLightboxId, mode, handleShuffle]);

  const subfolders = useMemo(() => {
    const set = new Set<string>();
    photos.forEach((p) => {
      if (p.folder) set.add(p.folder);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [photos]);

  const visiblePhotos = useMemo(() => {
    return photos.filter((photo) => {
      if (selectedSubfolder !== 'all' && photo.folder !== selectedSubfolder) {
        return false;
      }
      if (favoritesOnly && !favorites.has(photo.id)) {
        return false;
      }
      return true;
    });
  }, [photos, selectedSubfolder, favoritesOnly, favorites]);

  const favoritePhotos = useMemo(() => {
    return photos.filter((photo) => {
      if (!favorites.has(photo.id)) return false;
      if (selectedSubfolder !== 'all' && photo.folder !== selectedSubfolder) {
        return false;
      }
      return true;
    });
  }, [photos, selectedSubfolder, favorites]);

  const activeCollection = mode === 'favorites' ? favoritePhotos : visiblePhotos;

  const lightboxPhotos = useMemo(() => {
    if (!lightboxOrderIds) return activeCollection;
    const byId = new Map(activeCollection.map((p) => [p.id, p]));
    const ordered: PhotoItem[] = [];
    for (const id of lightboxOrderIds) {
      const match = byId.get(id);
      if (match) ordered.push(match);
    }
    return ordered;
  }, [activeCollection, lightboxOrderIds]);

  // Clear or advance lightbox if the active photo was filtered out (e.g., unfavorited while Saved Only is active)
  useEffect(() => {
    if (!activeLightboxId) return;
    const stillExists = lightboxPhotos.some((p) => p.id === activeLightboxId);
    if (!stillExists) {
      if (lightboxPhotos.length > 0) {
        setActiveLightboxId(lightboxPhotos[0].id);
      } else {
        setActiveLightboxId(null);
        setLightboxOrderIds(null);
      }
    }
  }, [activeLightboxId, lightboxPhotos]);

  const handleOpenLightbox = useCallback((photo: PhotoItem, orderedContext?: PhotoItem[]) => {
    setLightboxOrderIds(orderedContext ? orderedContext.map((p) => p.id) : null);
    setActiveLightboxId(photo.id);
  }, []);

  const handleCloseLightbox = useCallback(() => {
    setActiveLightboxId(null);
    setLightboxOrderIds(null);
  }, []);

  const isKineticMode = mode === 'depth' || mode === 'stream';

  return (
    <div
      ref={rootRef}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative h-screen w-screen overflow-hidden flex flex-col bg-[#08080A] text-[#F5F5F7]"
    >
      {/* Hidden directory input for universal local folder loading (including iframes) */}
      <input
        ref={directoryInputRef}
        type="file"
        multiple
        accept="image/*"
        onChange={handleDirectoryInputChange}
        className="hidden"
        aria-hidden="true"
        webkitdirectory=""
      />

      {/* Seamless Floating Top Bar in Kinetic Modes; Solid Hairline Bar in Wall/Favorites/Guide */}
      <header
        className={`flex items-center justify-between gap-6 px-6 md:px-8 h-16 shrink-0 transition-opacity duration-300 z-30 ${
          isKineticMode
            ? 'absolute inset-x-0 top-0 bg-gradient-to-b from-[#08080A]/88 via-[#08080A]/45 to-transparent'
            : 'relative border-b border-white/[0.08] bg-[#08080A]/92 backdrop-blur-md'
        } ${hudVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
      >
        {/* Zone 1: Minimalist aperture mark + wordmark */}
        <button
          type="button"
          onClick={() => setMode('depth')}
          className="inline-flex items-center gap-2.5 text-[17px] font-semibold tracking-tight text-[#F5F5F7] hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#F5F5F7] rounded"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect
              x="3"
              y="4"
              width="13"
              height="11"
              rx="2.2"
              stroke="rgba(245,245,247,0.45)"
              strokeWidth="1.75"
            />
            <rect
              x="8"
              y="9"
              width="13"
              height="11"
              rx="2.2"
              fill="#08080A"
              stroke="#F2B705"
              strokeWidth="1.9"
            />
          </svg>
          <span>MimView</span>
        </button>

        {/* Zone 2: Focused photo-mode navigation */}
        <nav
          aria-label="Gallery views"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const active = mode === item.id;
            const showCount = item.id === 'favorites' && favorites.size > 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setMode(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative py-1 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#F5F5F7] rounded ${
                  active
                    ? 'text-[#F5F5F7]'
                    : 'text-[#8E8E98] hover:text-[#F5F5F7]'
                }`}
              >
                <span>{item.label}</span>
                {showCount && (
                  <span className="font-mono text-[11px] tabular-nums text-[#F2B705]">
                    {favorites.size}
                  </span>
                )}
                {active && (
                  <span
                    className={`absolute inset-x-0 h-[1.5px] bg-[#F2B705] ${
                      isKineticMode ? '-bottom-[3px]' : '-bottom-[19px]'
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Quiet Guide icon + crisp warm-ivory primary CTA */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMode(mode === 'guide' ? 'depth' : 'guide')}
            aria-label="Windows Guide"
            title="Windows Guide & Shortcuts"
            aria-pressed={mode === 'guide'}
            className={`w-9 h-9 rounded-[6px] inline-flex items-center justify-center transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-[#F5F5F7] ${
              mode === 'guide'
                ? 'text-[#F2B705] bg-white/[0.08]'
                : 'text-[#9A9AA3] hover:text-[#F5F5F7] hover:bg-white/[0.06]'
            }`}
          >
            <HelpCircle className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleSelectFolder}
            disabled={isLoadingFolder}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#08080A] bg-[#F5F5F7] hover:bg-white disabled:opacity-60 rounded-[6px] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F5F5F7]"
          >
            <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
            {isLoadingFolder ? 'Scanning...' : 'Select Folder'}
          </button>
        </div>
      </header>

      {/* Mobile compact view switcher (only on < md screens) */}
      <div
        className={`md:hidden flex items-center justify-between gap-2 px-4 py-2 border-b border-white/[0.08] bg-[#0C0C10]/95 backdrop-blur-md overflow-x-auto shrink-0 z-20 ${
          isKineticMode ? 'mt-16' : ''
        } ${hudVisible ? '' : 'hidden'}`}
      >
        {NAV_ITEMS.map((item) => {
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setMode(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-[5px] transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-white/12 text-[#F5F5F7]'
                  : 'text-[#8E8E98] hover:text-[#F5F5F7]'
              }`}
            >
              {item.label}
              {item.id === 'favorites' && favorites.size > 0 ? ` (${favorites.size})` : ''}
            </button>
          );
        })}
      </div>

      {/* Primary Stage Viewport */}
      <main className="relative flex-1 min-h-0 w-full">
        {mode === 'depth' && (
          <DepthEmergeStage
            photos={visiblePhotos}
            isPlaying={isPlaying}
            speed={speed}
            density={density}
            favorites={favorites}
            onToggleFavorite={handleToggleFavorite}
            onSelectPhoto={handleOpenLightbox}
            onOpenFolder={handleSelectFolder}
          />
        )}

        {mode === 'stream' && (
          <DriftStreamStage
            photos={visiblePhotos}
            isPlaying={isPlaying}
            speed={speed}
            density={density}
            favorites={favorites}
            onToggleFavorite={handleToggleFavorite}
            onSelectPhoto={handleOpenLightbox}
            onOpenFolder={handleSelectFolder}
          />
        )}

        {(mode === 'wall' || mode === 'favorites') && (
          <ContactWallStage
            photos={mode === 'favorites' ? favoritePhotos : visiblePhotos}
            folderName={folderName}
            subfolders={subfolders}
            selectedSubfolder={selectedSubfolder}
            onSelectSubfolder={setSelectedSubfolder}
            favoritesOnly={mode === 'favorites' ? true : favoritesOnly}
            onToggleFavoritesOnly={() => setFavoritesOnly((prev) => !prev)}
            favorites={favorites}
            onToggleFavorite={handleToggleFavorite}
            onSelectPhoto={handleOpenLightbox}
            onOpenFolder={handleSelectFolder}
            viewKind={mode === 'favorites' ? 'favorites' : 'wall'}
            onReturnToStage={() => setMode('depth')}
          />
        )}

        {mode === 'guide' && (
          <WindowsConceptGuide
            onSelectMode={(nextMode) => setMode(nextMode)}
            onOpenFolder={handleSelectFolder}
          />
        )}

        {/* Quiet Folder Context Indicator beneath the Floating Top Bar */}
        {isKineticMode && (
          <div
            className={`pointer-events-auto absolute top-4 md:top-[68px] left-6 md:left-8 z-20 flex items-center gap-3 transition-opacity duration-300 ${
              hudVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            <div className="text-xs text-[#C6C6CE]/90 flex items-center gap-2">
              <span className="font-medium text-[#F5F5F7] max-w-[180px] sm:max-w-[260px] truncate">
                {folderName}
              </span>
              <span aria-hidden="true" className="text-[#5E5E68]">
                ·
              </span>
              <span className="font-mono tabular-nums text-[#9A9AA3] whitespace-nowrap">
                {visiblePhotos.length} {visiblePhotos.length === 1 ? 'photo' : 'photos'}
              </span>
              {!isLocalFolder && (
                <>
                  <span aria-hidden="true" className="hidden sm:inline text-[#5E5E68]">
                    ·
                  </span>
                  <span className="hidden sm:inline text-[#8A8A96]">
                    Drop any folder here
                  </span>
                </>
              )}
            </div>

            {isLocalFolder && (
              <button
                type="button"
                onClick={handleResetToSample}
                title="Return to curated showcase reel"
                className="inline-flex items-center gap-1 text-xs text-[#8E8E98] hover:text-[#F5F5F7] transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                Showcase
              </button>
            )}
          </div>
        )}

        {/* Floating Kinetic Playback Dock (Depth & Stream modes only) */}
        {isKineticMode && (
          <div
            className={`absolute bottom-5 inset-x-0 z-20 flex justify-center px-4 pointer-events-none transition-opacity duration-300 ${
              hudVisible ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <div className="pointer-events-auto flex items-center gap-2 sm:gap-3 px-3 sm:px-3.5 py-2 bg-[#101015]/86 backdrop-blur-xl border border-white/[0.11] rounded-lg shadow-[0_18px_52px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.06)] max-w-full overflow-x-auto">
              {/* Play / Pause (primary amber focal control) */}
              <button
                type="button"
                onClick={() => setIsPlaying((prev) => !prev)}
                aria-label={isPlaying ? 'Pause automatic movement' : 'Resume automatic movement'}
                className="inline-flex items-center justify-center w-9 h-9 rounded-[6px] bg-[#F2B705] text-[#08080A] hover:bg-[#f6c52e] transition-colors shrink-0"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>

              {/* Speed slider (double-click readout to reset 1.0×) */}
              <div className="flex items-center gap-2.5 pl-1 pr-2.5 border-r border-white/10 shrink-0">
                <label
                  htmlFor="drift-speed"
                  className="text-xs text-[#9A9AA3] whitespace-nowrap"
                >
                  Speed
                </label>
                <input
                  id="drift-speed"
                  type="range"
                  min={0.3}
                  max={2.4}
                  step={0.1}
                  value={speed}
                  onChange={(e) => setSpeed(parseFloat(e.target.value))}
                  className="gallery-slider w-20 sm:w-24 cursor-pointer"
                />
                <button
                  type="button"
                  onDoubleClick={() => setSpeed(1.0)}
                  onClick={() => {
                    if (speed !== 1.0) setSpeed(1.0);
                  }}
                  title="Reset speed to 1.0×"
                  className="font-mono text-xs tabular-nums text-[#D8D8E0] hover:text-white w-8 text-right transition-colors"
                >
                  {speed.toFixed(1)}×
                </button>
              </div>

              {/* Density segmented control */}
              <div
                role="group"
                aria-label="Gallery density"
                className="hidden sm:flex items-center gap-0.5 p-0.5 bg-white/[0.05] rounded-lg shrink-0"
              >
                {DENSITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDensity(opt.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      density === opt.id
                        ? 'bg-white/14 text-[#F5F5F7]'
                        : 'text-[#8E8E98] hover:text-[#F5F5F7]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Subfolder dropdown when multiple subfolders exist */}
              {subfolders.length > 1 && (
                <select
                  value={selectedSubfolder}
                  onChange={(e) => setSelectedSubfolder(e.target.value)}
                  aria-label="Filter by subfolder"
                  className="hidden lg:block max-w-[140px] px-2.5 py-1.5 text-xs text-[#D8D8E0] bg-white/[0.05] border border-white/10 rounded-lg focus:outline-none focus:border-[#F2B705]/70 cursor-pointer truncate"
                >
                  <option value="all" className="bg-[#121216]">
                    All Folders
                  </option>
                  {subfolders.map((sub) => (
                    <option key={sub} value={sub} className="bg-[#121216]">
                      {sub}
                    </option>
                  ))}
                </select>
              )}

              {/* Shuffle */}
              <button
                type="button"
                onClick={handleShuffle}
                aria-label="Shuffle photograph order"
                title="Shuffle order (S)"
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[#C6C6CE] hover:text-white hover:bg-white/[0.08] transition-colors shrink-0"
              >
                <Shuffle className="w-4 h-4" />
              </button>

              {/* Favorites Filter */}
              <button
                type="button"
                onClick={() => setFavoritesOnly((prev) => !prev)}
                aria-label={favoritesOnly ? 'Show all photographs' : 'Show saved photographs only'}
                title="Filter saved photographs"
                className={`inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  favoritesOnly
                    ? 'bg-[#F2B705]/18 text-[#F2B705]'
                    : 'text-[#C6C6CE] hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                <Heart className={`w-4 h-4 ${favoritesOnly ? 'fill-current' : ''}`} />
                {favorites.size > 0 && (
                  <span className="font-mono tabular-nums">{favorites.size}</span>
                )}
              </button>

              {/* Fullscreen */}
              <button
                type="button"
                onClick={handleToggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen exhibition'}
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[#C6C6CE] hover:text-white hover:bg-white/[0.08] transition-colors shrink-0"
              >
                {isFullscreen ? (
                  <Minimize className="w-4 h-4" />
                ) : (
                  <Maximize className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        )}

        {/* Quiet Transient Notice */}
        {notice && (
          <div
            role="status"
            aria-live="polite"
            className={`pointer-events-none absolute right-6 z-40 px-4 py-2.5 text-xs font-medium text-[#F5F5F7] bg-[#14141A]/94 border border-white/[0.12] rounded-[6px] shadow-xl backdrop-blur-md ${
              isKineticMode ? 'top-[68px]' : 'top-5'
            }`}
          >
            {notice}
          </div>
        )}
      </main>

      {/* Drag-and-Drop Windows Folder Overlay */}
      {isDraggingFiles && (
        <div className="fixed inset-0 z-50 bg-[#08080A]/90 backdrop-blur-md flex items-center justify-center p-6 pointer-events-none">
          <div className="max-w-md w-full border border-dashed border-[#F5F5F7]/50 bg-[#111116]/92 rounded-xl p-10 text-center">
            <Upload className="w-9 h-9 text-[#F2B705] mx-auto mb-4" aria-hidden="true" />
            <p className="font-serif text-2xl text-[#F5F5F7] mb-2">
              Drop your local photo folder
            </p>
            <p className="text-sm text-[#9A9AA3]">
              Subfolders are scanned automatically and every image stays 100% local on your computer.
            </p>
          </div>
        </div>
      )}

      {/* High-Resolution Inspection Lightbox */}
      <PhotoLightbox
        photos={lightboxPhotos}
        activePhotoId={activeLightboxId}
        favorites={favorites}
        onClose={handleCloseLightbox}
        onNavigate={(id) => setActiveLightboxId(id)}
        onToggleFavorite={handleToggleFavorite}
      />
    </div>
  );
}
