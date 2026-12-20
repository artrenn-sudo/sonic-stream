import { useEffect } from 'react';
import { ArrowDownCircle, ExternalLink, Laptop, Monitor, X } from 'lucide-react';

interface DownloadAppModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type DetectedPlatform = 'windows' | 'macos' | 'other';

function detectVisitorPlatform(): DetectedPlatform {
  if (typeof navigator === 'undefined') return 'other';
  const ua = `${navigator.userAgent || ''} ${navigator.platform || ''}`.toLowerCase();
  if (ua.includes('mac')) return 'macos';
  if (ua.includes('win')) return 'windows';
  return 'other';
}

const DEFAULT_REPO_RELEASES = 'https://github.com/artrenn-sudo/sonic-stream/releases';

function resolveReleaseLinks() {
  const envReleases = (
    import.meta.env.VITE_RELEASES_URL as string | undefined
  )?.trim();
  const latestPageUrl = envReleases || `${DEFAULT_REPO_RELEASES}/latest`;
  const downloadBase = latestPageUrl.endsWith('/latest')
    ? `${latestPageUrl}/download`
    : `${latestPageUrl.replace(/\/+$/, '')}`;

  const winUrl =
    (import.meta.env.VITE_WIN_INSTALLER_URL as string | undefined)?.trim() ||
    `${downloadBase}/SonicStream.Setup.1.0.0.exe`;
  const macArmUrl =
    (import.meta.env.VITE_MAC_ARM64_URL as string | undefined)?.trim() ||
    `${downloadBase}/SonicStream-1.0.0-arm64.dmg`;
  const macIntelUrl =
    (import.meta.env.VITE_MAC_X64_URL as string | undefined)?.trim() ||
    `${downloadBase}/SonicStream-1.0.0-x64.dmg`;

  return {
    latestPageUrl,
    winUrl,
    macArmUrl,
    macIntelUrl,
  };
}

export function DownloadAppModal({ isOpen, onClose }: DownloadAppModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const detected = detectVisitorPlatform();
  const { latestPageUrl, winUrl, macArmUrl, macIntelUrl } = resolveReleaseLinks();

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl bg-[#181818] border border-white/10 shadow-[0_24px_64px_rgba(0,0,0,0.85)] overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 pt-6 pb-4 flex items-start justify-between gap-4 border-b border-white/10">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#1DB954] mb-1">
              Desktop Client
            </p>
            <h2 className="text-xl font-extrabold text-white tracking-tight">
              Install SonicStream for Desktop
            </h2>
            <p className="text-xs text-zinc-400 mt-1">
              Standalone builds include bundled high-fidelity audio/video caching, Floating Mini-Player, and System Tray controls.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close download modal"
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Platform Cards */}
        <div className="p-6 space-y-4">
          {/* Windows Card */}
          <div
            className={`rounded-xl p-4 border transition-colors ${
              detected === 'windows'
                ? 'bg-[#202020] border-[#1DB954]/50'
                : 'bg-[#141414] border-white/10'
            }`}
          >
            <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center text-white">
                  <Monitor className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-white">Windows 10 / 11</h3>
                    {detected === 'windows' && (
                      <span className="px-2 py-0.5 rounded-full bg-[#1DB954]/15 text-[#1DB954] text-[10px] font-bold uppercase tracking-wide">
                        Recommended
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-400">64-bit standalone NSIS installer</p>
                </div>
              </div>

              <a
                href={winUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-4 rounded-full bg-[#1DB954] hover:opacity-90 text-black text-xs font-extrabold inline-flex items-center gap-1.5 transition-opacity"
              >
                <ArrowDownCircle className="w-4 h-4" />
                <span>SonicStream Setup 1.0.0.exe</span>
              </a>
            </div>

            <p className="text-[11px] text-zinc-400">
              If Windows SmartScreen appears, click <span className="text-zinc-200 font-semibold">More info -&gt; Run anyway</span>.
            </p>
          </div>

          {/* macOS Card */}
          <div
            className={`rounded-xl p-4 border transition-colors ${
              detected === 'macos'
                ? 'bg-[#202020] border-[#1DB954]/50'
                : 'bg-[#141414] border-white/10'
            }`}
          >
            <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center text-white">
                  <Laptop className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-white">macOS</h3>
                    {detected === 'macos' && (
                      <span className="px-2 py-0.5 rounded-full bg-[#1DB954]/15 text-[#1DB954] text-[10px] font-bold uppercase tracking-wide">
                        Recommended
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-400">Standalone disk image (.dmg)</p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <a
                  href={macArmUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`h-9 px-3.5 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors ${
                    detected === 'macos'
                      ? 'bg-[#1DB954] hover:opacity-90 text-black'
                      : 'bg-white/10 hover:bg-white/20 text-white'
                  }`}
                >
                  <ArrowDownCircle className="w-3.5 h-3.5" />
                  <span>Apple Silicon (M1-M4) .dmg</span>
                </a>
                <a
                  href={macIntelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-9 px-3.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <ArrowDownCircle className="w-3.5 h-3.5" />
                  <span>Intel .dmg</span>
                </a>
              </div>
            </div>

            <p className="text-[11px] text-zinc-400">
              Drag to Applications, then run{' '}
              <code className="px-1.5 py-0.5 rounded bg-black/60 text-zinc-200 font-mono text-[10.5px]">
                xattr -cr /Applications/SonicStream.app
              </code>{' '}
              once in Terminal.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-[#121212] border-t border-white/10 flex items-center justify-between gap-3">
          <span className="text-[11px] text-zinc-400">
            Version 1.0.0
          </span>
          <a
            href={latestPageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-bold text-zinc-300 hover:text-white inline-flex items-center gap-1.5 transition-colors"
          >
            <span>Open Releases Page</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
