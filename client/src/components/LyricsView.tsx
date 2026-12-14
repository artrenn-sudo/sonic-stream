import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Mic2 } from 'lucide-react';
import { api } from '../api/client';
import { usePlayer } from '../context/PlayerContext';
import type { RouteView } from '../types/music';
import { parseLyrics } from '../utils/lrcParser';
import { ClickableArtists } from './ClickableArtists';

interface LyricsViewProps {
  onNavigate: (view: RouteView) => void;
}

export function LyricsView({ onNavigate }: LyricsViewProps) {
  const { currentTrack, currentTime, ambientColor, seek, updateTrackLyrics } = usePlayer();
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const [fetchingLyrics, setFetchingLyrics] = useState(false);

  useEffect(() => {
    if (!currentTrack || (currentTrack.lyrics && currentTrack.lyrics.trim())) {
      setFetchingLyrics(false);
      return;
    }

    let active = true;
    setFetchingLyrics(true);
    api
      .getTrackLyrics(currentTrack.id)
      .then(({ lyrics }) => {
        if (active && lyrics) {
          updateTrackLyrics(currentTrack.id, lyrics);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setFetchingLyrics(false);
      });

    return () => {
      active = false;
    };
  }, [currentTrack?.id, currentTrack?.lyrics, updateTrackLyrics]);

  const parsed = useMemo(
    () => parseLyrics(currentTrack?.lyrics),
    [currentTrack?.lyrics]
  );

  const activeIndex = useMemo(() => {
    if (!parsed.isSynced || parsed.lines.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < parsed.lines.length; i++) {
      const t = parsed.lines[i].timeSec;
      if (t !== null && currentTime >= t) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [parsed, currentTime]);

  useEffect(() => {
    if (activeIndex >= 0 && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeIndex]);

  if (!currentTrack) {
    return (
      <main className="flex-1 min-w-0 bg-[#121212] rounded-lg flex items-center justify-center p-8">
        <div className="text-center max-w-sm">
          <Mic2 className="w-10 h-10 text-neutral-500 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-white mb-1">No track playing</h2>
          <p className="text-xs text-neutral-400">
            Start playing a song to view synced or formatted lyrics here.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main
      className="flex-1 min-w-0 bg-[#121212] rounded-lg overflow-y-auto dark-scrollbar"
      style={{
        background: `linear-gradient(180deg, ${ambientColor}45 0%, #121212 50%, #121212 100%)`,
      }}
    >
      <div className="max-w-3xl mx-auto px-8 py-12">
        <div className="mb-8">
          <span className="text-xs font-bold uppercase tracking-widest text-neutral-300">
            {parsed.isSynced ? 'Synced Lyrics' : 'Lyrics'}
          </span>
          <h1 className="text-2xl sm:text-4xl font-black text-white mt-1 truncate">
            {currentTrack.title}
          </h1>
          <ClickableArtists
            artistText={currentTrack.artist_name || 'Artist'}
            artistId={currentTrack.artist_id}
            onNavigate={onNavigate}
            className="text-sm text-neutral-300 mt-1 block"
          />
        </div>

        {fetchingLyrics ? (
          <div className="rounded-xl bg-black/25 border border-white/10 p-8 flex flex-col items-center justify-center gap-2 text-center">
            <Loader2 className="w-7 h-7 animate-spin" style={{ color: 'var(--accent-color)' }} />
            <p className="text-sm font-medium text-neutral-300">
              Fetching synced lyrics...
            </p>
          </div>
        ) : parsed.lines.length === 0 ? (
          <div className="rounded-xl bg-black/25 border border-white/10 p-8 text-center">
            <Mic2 className="w-8 h-8 text-neutral-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-neutral-300">
              No lyrics available for this track yet.
            </p>
          </div>
        ) : parsed.isSynced ? (
          <div className="space-y-4 py-6">
            {parsed.lines.map((line, idx) => {
              const isActive = idx === activeIndex;
              const isPast = idx < activeIndex;
              return (
                <button
                  key={`${line.timeSec}-${idx}`}
                  ref={isActive ? activeLineRef : undefined}
                  type="button"
                  onClick={() => {
                    if (line.timeSec !== null) seek(line.timeSec);
                  }}
                  className={`block w-full text-left text-2xl sm:text-3xl font-bold leading-snug transition-all duration-200 cursor-pointer hover:text-white ${
                    isActive
                      ? 'text-white scale-[1.01] origin-left'
                      : isPast
                        ? 'text-white/40'
                        : 'text-white/60'
                  }`}
                >
                  {line.text}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="space-y-3 py-4">
            {parsed.lines.map((line, idx) => (
              <p
                key={idx}
                className="text-xl sm:text-2xl font-bold text-white/90 leading-relaxed"
              >
                {line.text}
              </p>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
