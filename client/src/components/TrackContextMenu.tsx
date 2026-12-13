import { useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Disc3,
  Download,
  Heart,
  ListEnd,
  ListPlus,
  Mic2,
  Play,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import type { Playlist, Track } from '../types/music';

interface TrackContextMenuProps {
  track: Track | null;
  position: { x: number; y: number } | null;
  userPlaylists: Playlist[];
  canRemoveFromPlaylist?: boolean;
  onClose: () => void;
  onPlayNext: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onAddToPlaylist: (playlist: Playlist, track: Track) => void;
  onRemoveFromPlaylist?: (track: Track) => void;
  onGoToArtist: (artistId: number) => void;
  onGoToAlbum: (albumId: number) => void;
  onToggleLike: (track: Track) => void;
}

export function TrackContextMenu({
  track,
  position,
  userPlaylists,
  canRemoveFromPlaylist,
  onClose,
  onPlayNext,
  onAddToQueue,
  onAddToPlaylist,
  onRemoveFromPlaylist,
  onGoToArtist,
  onGoToAlbum,
  onToggleLike,
}: TrackContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [playlistSubmenuOpen, setPlaylistSubmenuOpen] = useState(false);

  useEffect(() => {
    setPlaylistSubmenuOpen(false);
  }, [track, position]);

  useEffect(() => {
    if (!track || !position) return;

    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [track, position, onClose]);

  if (!track || !position) return null;

  const left = Math.min(position.x, window.innerWidth - 230);
  const top = Math.min(position.y, window.innerHeight - 320);

  return (
    <div
      ref={menuRef}
      style={{ left, top }}
      className="fixed z-50 w-52 rounded-lg bg-[#282828] border border-white/10 shadow-2xl py-1.5 text-xs text-neutral-200 select-none"
    >
      <button
        type="button"
        onClick={() => {
          onPlayNext(track);
          onClose();
        }}
        className="w-full px-3 py-2 hover:bg-white/10 flex items-center gap-2.5 text-left cursor-pointer"
      >
        <Play className="w-3.5 h-3.5" />
        <span>Play Next</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onAddToQueue(track);
          onClose();
        }}
        className="w-full px-3 py-2 hover:bg-white/10 flex items-center gap-2.5 text-left cursor-pointer"
      >
        <ListEnd className="w-3.5 h-3.5" />
        <span>Add to Queue</span>
      </button>

      <div
        className="relative"
        onMouseEnter={() => setPlaylistSubmenuOpen(true)}
        onMouseLeave={() => setPlaylistSubmenuOpen(false)}
      >
        <button
          type="button"
          onClick={() => setPlaylistSubmenuOpen((prev) => !prev)}
          className="w-full px-3 py-2 hover:bg-white/10 flex items-center justify-between text-left cursor-pointer"
        >
          <span className="flex items-center gap-2.5">
            <ListPlus className="w-3.5 h-3.5" />
            <span>Add to Playlist</span>
          </span>
          <ChevronRight className="w-3.5 h-3.5 text-neutral-400" />
        </button>

        {playlistSubmenuOpen && (
          <div className="absolute left-full top-0 ml-1 w-48 max-h-56 overflow-y-auto dark-scrollbar rounded-lg bg-[#282828] border border-white/10 shadow-2xl py-1.5">
            {userPlaylists.length === 0 ? (
              <div className="px-3 py-2 text-[11px] text-neutral-400">
                No playlists yet
              </div>
            ) : (
              userPlaylists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    onAddToPlaylist(pl, track);
                    onClose();
                  }}
                  className="w-full px-3 py-2 hover:bg-white/10 text-left truncate cursor-pointer"
                >
                  {pl.title}
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {canRemoveFromPlaylist && onRemoveFromPlaylist && (
        <button
          type="button"
          onClick={() => {
            onRemoveFromPlaylist(track);
            onClose();
          }}
          className="w-full px-3 py-2 hover:bg-white/10 text-red-300 flex items-center gap-2.5 text-left cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Remove from this Playlist</span>
        </button>
      )}

      <div className="my-1 h-px bg-white/10" />

      {track.artist_id && (
        <button
          type="button"
          onClick={() => {
            onGoToArtist(track.artist_id);
            onClose();
          }}
          className="w-full px-3 py-2 hover:bg-white/10 flex items-center gap-2.5 text-left cursor-pointer"
        >
          <Mic2 className="w-3.5 h-3.5" />
          <span>Go to Artist</span>
        </button>
      )}

      {track.album_id && (
        <button
          type="button"
          onClick={() => {
            onGoToAlbum(track.album_id as number);
            onClose();
          }}
          className="w-full px-3 py-2 hover:bg-white/10 flex items-center gap-2.5 text-left cursor-pointer"
        >
          <Disc3 className="w-3.5 h-3.5" />
          <span>Go to Album</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          onToggleLike(track);
          onClose();
        }}
        className="w-full px-3 py-2 hover:bg-white/10 flex items-center gap-2.5 text-left cursor-pointer"
      >
        <Heart
          className={`w-3.5 h-3.5 ${track.is_liked ? 'fill-[#1DB954] text-[#1DB954]' : ''}`}
        />
        <span>{track.is_liked ? 'Unlike' : 'Like'}</span>
      </button>

      <a
        href={api.getDownloadUrl(track.id)}
        download
        onClick={onClose}
        className="w-full px-3 py-2 hover:bg-white/10 flex items-center gap-2.5 text-left cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Download MP3</span>
      </a>
    </div>
  );
}
