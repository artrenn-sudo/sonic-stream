export interface Playlist {
  id: number;
  user_id: number;
  title: string;
  description: string;
  cover_url: string;
  created_at: string;
  owner_name?: string;
}

export interface Artist {
  id: number;
  name: string;
  avatar_url: string;
  bio: string;
}

export interface Album {
  id: number;
  title: string;
  artist_id: number;
  cover_url: string;
  release_year: number | null;
  artist_name?: string;
}

export interface HomeResponse {
  playlists: Playlist[];
  artists: Artist[];
  albums: Album[];
}

export interface FeaturedTrack {
  title: string;
  artist: string;
  subtitle: string;
  accentGradient: string;
  lyricsPreview: string[];
  durationSec: number;
}
