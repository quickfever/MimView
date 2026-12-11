import React from 'react';
import { ArrowRight, FolderOpen, Layers, Rows3, LayoutGrid } from 'lucide-react';
import { GalleryMode } from '../types/photo';

interface WindowsConceptGuideProps {
  onSelectMode: (mode: GalleryMode) => void;
  onOpenFolder: () => void;
}

const MOTION_ARCHETYPES: Array<{
  num: string;
  title: string;
  mode: GalleryMode;
  icon: React.ComponentType<{ className?: string }>;
  summary: string;
  bestFor: string;
}> = [
  {
    num: '01.',
    title: 'Depth Emerge',
    mode: 'depth',
    icon: Layers,
    summary:
      'Photographs spawn deep in a darkroom 3D field and glide forward out of the screen toward you, fanning gently past the camera in staggered spatial lanes so frames never pile up.',
    bestFor: 'Ambient second-monitor viewing, reliving trip archives, and hands-free visual discovery.',
  },
  {
    num: '02.',
    title: 'Drift Stream',
    mode: 'stream',
    icon: Rows3,
    summary:
      'Three counter-moving horizontal filmstrip rows flow continuously across the viewport. Hovering any row pauses just that lane while the rest keep drifting.',
    bestFor: 'Scanning hundreds of local folder photos rapidly without clicking through single slides.',
  },
  {
    num: '03.',
    title: 'Contact Wall',
    mode: 'wall',
    icon: LayoutGrid,
    summary:
      'A classic high-density masonry contact sheet with instant filename search, subfolder switching, sorting by date or size, and one-key favorite curation.',
    bestFor: 'Finding a specific shot or reviewing the keepers you starred during automatic playback.',
  },
];

const WINDOWS_DELIVERY_PATHS = [
  {
    num: '01.',
    approach: 'Use Right Now in Windows Edge or Chrome',
    footprint: '0 MB install · 100% local in browser',
    details:
      'This tool already reads local Windows folders (including nested subfolders) directly on your machine—nothing is uploaded. Click Select Folder or drag a folder from Windows Explorer onto the window. To run it like a standalone desktop app, open Edge menu → Apps → Install this site as an app.',
  },
  {
    num: '02.',
    approach: 'Native Windows Desktop App (Tauri v2 + Rust)',
    footprint: '~8 MB .exe · Uses Windows WebView2',
    details:
      'Wrap this exact React kinetic gallery inside Tauri. Rust scans 50,000+ local photos in milliseconds, generates a disk-backed thumbnail cache in AppData so RAW/HEIC/4K files never stutter, watches your Pictures folder for new files live, and adds an "Open in Aperture Drift" Windows Explorer context menu item.',
  },
  {
    num: '03.',
    approach: 'Ambient Screensaver or Living Frame (.scr / Kiosk)',
    footprint: 'Fullscreen F11 · Auto-hiding HUD',
    details:
      'Point the Depth Emerge stage at C:\\Users\\You\\Pictures in borderless fullscreen mode. Controls fade away automatically after 3.5 seconds of mouse stillness, turning an idle desktop monitor or living-room display into an endless, living photograph exhibition.',
  },
];

const SHORTCUTS = [
  { key: 'Space', action: 'Pause or resume automatic motion' },
  { key: 'Mouse Wheel', action: 'Scrub forward or backward through 3D depth' },
  { key: 'Hover Frame', action: 'Slow stream and hold a photograph steady to inspect' },
  { key: 'Click Frame', action: 'Open unobstructed high-resolution lightbox' },
  { key: 'F (in Lightbox)', action: 'Save or unsave current photograph to Favorites' },
  { key: 'F11 / Fullscreen', action: 'Enter borderless darkroom view with auto-hiding controls' },
];

export const WindowsConceptGuide: React.FC<WindowsConceptGuideProps> = ({
  onSelectMode,
  onOpenFolder,
}) => {
  return (
    <div className="w-full h-full overflow-y-auto bg-[#08080A]">
      <div className="max-w-[1160px] mx-auto px-6 md:px-10 pt-12 pb-28">
        {/* Hero Editorial Intro */}
        <section className="pb-12 border-b border-white/10">
          <p className="text-xs text-[#9A9AA3] font-mono mb-3">
            Windows Kinetic Photo Viewer · Architecture & Concept Blueprint
          </p>
          <h1 className="font-serif text-4xl md:text-5xl font-normal tracking-tight text-[#F5F5F7] max-w-3xl leading-[1.12] [text-wrap:balance]">
            Turn any local Windows photo folder into a living exhibition.
          </h1>
          <p className="mt-5 text-base text-[#B0B0BA] max-w-2xl leading-relaxed">
            Traditional Windows photo viewers force you to click Next one file at a time, so thousands
            of memories stay buried in folders. Aperture Drift flips the model: point it at a local
            directory and let photographs emerge continuously out of depth while you watch, scrub,
            and star favorites effortlessly.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onOpenFolder}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#F2B705] text-[#08080A] rounded-lg hover:bg-[#f6c52e] transition-colors whitespace-nowrap shrink-0"
            >
              <FolderOpen className="w-4 h-4" />
              Try With Your Local Folder
            </button>
            <button
              type="button"
              onClick={() => onSelectMode('depth')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-[#F5F5F7] bg-[#14141A] hover:bg-[#1C1C24] border border-white/12 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Return to 3D Depth Stage
              <ArrowRight className="w-4 h-4 text-[#F2B705]" />
            </button>
          </div>
        </section>

        {/* Section 1: Three Motion Modes */}
        <section className="py-12 border-b border-white/10">
          <div className="mb-8">
            <h2 className="text-xl md:text-2xl font-semibold tracking-tight text-[#F5F5F7]">
              Three Automatic Viewing Modes
            </h2>
            <p className="text-sm text-[#9A9AA3] mt-1.5 max-w-xl">
              Each mode solves a different way of experiencing a large local archive without manual clicking.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {MOTION_ARCHETYPES.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="flex flex-col justify-between pt-6 border-t border-white/12"
                >
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <span className="font-mono text-xs text-[#F2B705] tabular-nums">
                        {item.num}
                      </span>
                      <Icon className="w-4 h-4 text-[#8E8E98]" aria-hidden="true" />
                    </div>
                    <h3 className="font-serif text-2xl text-[#F5F5F7] mb-3">{item.title}</h3>
                    <p className="text-sm text-[#A8A8B2] leading-relaxed mb-4">{item.summary}</p>
                    <p className="text-xs text-[#7E7E8A] leading-relaxed">
                      <span className="text-[#C8C8D2]">Best for:</span> {item.bestFor}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectMode(item.mode)}
                    className="mt-6 inline-flex items-center gap-1.5 text-xs font-medium text-[#F2B705] hover:text-[#ffd043] transition-colors self-start"
                  >
                    Open {item.title}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Section 2: How to Build & Run on Windows */}
        <section className="py-12 border-b border-white/10">
          <div className="mb-8">
            <h2 className="text-xl md:text-2xl font-semibold tracking-tight text-[#F5F5F7]">
              Recommended Windows Build Paths
            </h2>
            <p className="text-sm text-[#9A9AA3] mt-1.5 max-w-2xl">
              Start immediately in your browser, or wrap the exact same interface into a lightweight native Windows executable.
            </p>
          </div>

          <div className="space-y-8">
            {WINDOWS_DELIVERY_PATHS.map((path) => (
              <div
                key={path.approach}
                className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-8 pt-6 border-t border-white/8"
              >
                <div className="md:col-span-5">
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-mono text-xs text-[#F2B705] tabular-nums">
                      {path.num}
                    </span>
                    <h3 className="text-base font-semibold text-[#F5F5F7]">{path.approach}</h3>
                  </div>
                  <p className="mt-1.5 pl-7 text-xs font-mono text-[#8E8E98]">
                    {path.footprint}
                  </p>
                </div>
                <p className="md:col-span-7 text-sm text-[#A8A8B2] leading-relaxed">
                  {path.details}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Section 3: Performance & Keyboard Triage */}
        <section className="pt-12 grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-5">
            <h2 className="text-xl md:text-2xl font-semibold tracking-tight text-[#F5F5F7]">
              Designed for Thousands of Photos
            </h2>
            <p className="mt-3 text-sm text-[#A8A8B2] leading-relaxed">
              The key technical trick behind smooth kinetic galleries is <span className="text-[#F5F5F7]">DOM pooling</span>.
              Even if your Windows folder holds 4,000 images, Depth Emerge only mounts 7–16 active
              frames on the GPU at once and recycles each card as it glides past the camera,
              keeping animations locked to 60fps.
            </p>
          </div>

          <div className="lg:col-span-7">
            <h3 className="text-sm font-medium text-[#D2D2DA] mb-4">
              Playback & Triage Controls
            </h3>
            <div className="divide-y divide-white/8 border-y border-white/10">
              {SHORTCUTS.map((row) => (
                <div
                  key={row.key}
                  className="py-3 flex items-center justify-between gap-4 text-sm"
                >
                  <span className="font-mono text-xs text-[#F2B705] whitespace-nowrap">
                    {row.key}
                  </span>
                  <span className="text-[#A8A8B2] text-right">{row.action}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
