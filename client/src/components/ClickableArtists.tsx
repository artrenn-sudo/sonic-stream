import { api } from '../api/client';
import type { RouteView } from '../types/music';

interface ClickableArtistsProps {
  artistText: string | undefined | null;
  artistId?: number | null;
  artistSpotifyId?: string | null;
  className?: string;
  onNavigate: (view: RouteView) => void;
}

function splitArtistCredits(raw: string): string[] {
  const parts = raw
    .split(',')
    .flatMap((chunk) => chunk.split(/\s+(?:feat\.?|ft\.?|featuring)\s+/i))
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : [raw.trim()];
}

export function ClickableArtists({
  artistText,
  artistId,
  artistSpotifyId,
  className = '',
  onNavigate,
}: ClickableArtistsProps) {
  const text = (artistText || '').trim();
  if (!text) {
    return <span className={className}>Artist</span>;
  }

  const names = splitArtistCredits(text);

  const handleArtistClick = async (
    e: React.MouseEvent,
    name: string,
    index: number
  ) => {
    e.stopPropagation();

    if (index === 0) {
      if (artistSpotifyId) {
        onNavigate({ type: 'spotify-artist', spotifyId: artistSpotifyId });
        return;
      }
      if (artistId && artistId > 0) {
        onNavigate({ type: 'artist', id: artistId });
        return;
      }
    }

    try {
      const resolved = await api.resolveArtist(name);
      if (resolved.type === 'artist' && resolved.id) {
        onNavigate({ type: 'artist', id: resolved.id });
      } else if (resolved.type === 'spotify-artist' && resolved.spotifyId) {
        onNavigate({ type: 'spotify-artist', spotifyId: resolved.spotifyId });
      }
    } catch {
      if (artistId && artistId > 0) {
        onNavigate({ type: 'artist', id: artistId });
      }
    }
  };

  return (
    <span className={className}>
      {names.map((name, idx) => (
        <span key={`${name}-${idx}`}>
          {idx > 0 && <span className="text-neutral-500">, </span>}
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => handleArtistClick(e, name, idx)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleArtistClick(
                  e as unknown as React.MouseEvent,
                  name,
                  idx
                );
              }
            }}
            className="hover:underline hover:text-white cursor-pointer transition-colors"
          >
            {name}
          </span>
        </span>
      ))}
    </span>
  );
}
