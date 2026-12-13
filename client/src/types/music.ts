export interface User {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string;
  bio: string;
  accent_color: string;
  created_at?: string;
}

export interface Playlist {
  id: number;
  user_id: number;
  title: string;
  description: string;
  cover_url: string;
  created_at: string;
  owner_name?: string;
  preview_covers?: string[];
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

export interface Track {
  id: number;
  title: string;
  artist_id: number;
  album_id: number | null;
  file_url: string;
  cover_url: string;
  canvas_gif_url: string;
  duration_sec: number;
  genre: string;
  lyrics: string;
  play_count: number;
  is_preview?: number;
  youtube_id?: string;
  created_at?: string;
  artist_name?: string;
  album_title?: string;
  is_liked?: boolean;
}

export interface SearchResponse {
  tracks: Track[];
  artists: Artist[];
  albums: Album[];
  playlists: Playlist[];
}

export interface DiscoverResult {
  videoId: string;
  title: string;
  artist: string;
  duration_sec: number;
  thumbnail: string;
  url: string;
}

export interface HomeResponse {
  playlists: Playlist[];
  artists: Artist[];
  albums: Album[];
}

export interface PlaylistDetailResponse {
  playlist: Playlist;
  tracks: Track[];
}

export interface ArtistDetailResponse {
  artist: Artist;
  tracks: Track[];
  albums: Album[];
}

export interface AlbumDetailResponse {
  album: Album;
  artist: Artist | null;
  tracks: Track[];
}

export interface FeaturedTrack {
  id?: number;
  title: string;
  artist: string;
  subtitle: string;
  accentGradient: string;
  lyricsPreview: string[];
  durationSec: number;
  fileUrl?: string;
  isLiked?: boolean;
}

export type RouteView =
  | { type: 'home' }
  | { type: 'search'; query: string }
  | { type: 'playlist'; id: number }
  | { type: 'artist'; id: number }
  | { type: 'album'; id: number }
  | { type: 'likes' }
  | { type: 'lyrics' }
  | { type: 'profile' };
