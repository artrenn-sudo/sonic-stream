export interface User {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string;
  bio: string;
  accent_color: string;
  favorite_genres?: string;
  created_at?: string;
}

export interface Playlist {
  id: number;
  user_id: number;
  title: string;
  description: string;
  cover_url: string;
  is_public?: number;
  folder_name?: string;
  created_at: string;
  owner_name?: string;
  preview_covers?: string[];
}

export interface Artist {
  id: number;
  name: string;
  avatar_url: string;
  bio: string;
  spotify_id?: string;
  wikipedia_url?: string;
  followers?: number;
  monthly_listeners?: string | null;
  genres?: string[];
  release_count?: number;
  debut_year?: number | null;
  total_plays?: number;
}

export interface Album {
  id: number;
  title: string;
  artist_id: number;
  cover_url: string;
  release_year: number | null;
  artist_name?: string;
  spotify_id?: string;
  album_group?: string;
  total_tracks?: number;
  release_label?: 'Album' | 'EP' | 'Single';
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
  popularity?: number;
  is_preview?: number;
  youtube_id?: string;
  spotify_id?: string;
  video_url?: string;
  artist_credit?: string;
  primary_artist_name?: string;
  created_at?: string;
  artist_name?: string;
  album_title?: string;
  is_liked?: boolean;
  is_cached?: boolean;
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
  channel?: string;
  duration_sec: number;
  view_count?: number;
  thumbnail: string;
  url: string;
}

export interface SpotifyArtistItem {
  spotify_id: string;
  local_id?: number;
  name: string;
  avatar_url: string;
  followers: number;
  monthly_listeners?: string | null;
  genres: string[];
  bio?: string;
  wikipedia_url?: string;
  release_count?: number;
  debut_year?: number | null;
}

export interface SpotifyAlbumItem {
  spotify_id: string;
  title: string;
  artist_name: string;
  artist_spotify_id: string;
  cover_url: string;
  release_year: number | null;
  album_group?: string;
  total_tracks?: number;
  release_label?: 'Album' | 'EP' | 'Single';
}

export interface SpotifyPlaylistItem {
  id?: string;
  spotify_id: string;
  title: string;
  description?: string;
  cover_url: string;
  preview_covers?: string[];
  owner_name: string;
  track_count: number;
}

export interface SpotifyTrackItem {
  spotify_id: string;
  title: string;
  artist_name: string;
  artist_spotify_id: string;
  album_title: string;
  album_spotify_id: string;
  cover_url: string;
  duration_sec: number;
  popularity?: number;
  play_count?: number;
  chart_rank?: number;
  is_cached?: boolean;
  local_track_id?: number;
  file_url?: string;
}

export interface SpotifySearchResponse {
  configured: boolean;
  artists: SpotifyArtistItem[];
  albums: SpotifyAlbumItem[];
  tracks: SpotifyTrackItem[];
  playlists?: SpotifyPlaylistItem[];
}

export interface SpotifyArtistDetailResponse {
  artist: SpotifyArtistItem;
  topTracks: SpotifyTrackItem[];
  albums: SpotifyAlbumItem[];
  singles: SpotifyAlbumItem[];
  relatedArtists?: SpotifyArtistItem[];
}

export interface SpotifyAlbumDetailResponse {
  album: SpotifyAlbumItem;
  tracks: SpotifyTrackItem[];
}

export interface SpotifyPlaylistDetailResponse {
  playlist: SpotifyPlaylistItem;
  tracks: SpotifyTrackItem[];
}

export interface SpotifyHomeFeedResponse {
  configured: boolean;
  genres: string[];
  topHits: SpotifyTrackItem[];
  recommendedMixes: SpotifyAlbumItem[];
  popularArtists: SpotifyArtistItem[];
  chartPlaylists?: SpotifyPlaylistItem[];
  globalTopHits?: SpotifyTrackItem[];
  communityPlaylists?: SpotifyPlaylistItem[];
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
  relatedArtists?: SpotifyArtistItem[];
}

export interface AlbumDetailResponse {
  album: Album;
  artist: Artist | null;
  tracks: Track[];
}

export type MixTransitionPreset = 'Auto' | 'Fade' | 'Rise' | 'Blend';
export type MixVolumeCurve = 'Smooth crossfade' | 'Overlap' | 'Hard cut';
export type MixCurveShape = 'Smooth' | 'Linear' | 'Fast drop' | 'Fast rise' | 'Hold';
export type MixEqMode = 'None' | 'Center bass swap';

export interface MixTransitionConfig {
  preset: MixTransitionPreset;
  durationSec: number;
  volumeCurve: MixVolumeCurve;
  outgoingCurve?: MixCurveShape;
  incomingCurve?: MixCurveShape;
  eqMode: MixEqMode;
  isCustom: boolean;
}

export interface JamParticipant {
  id: string;
  name: string;
  isHost: boolean;
  joinedAt: string;
}

export interface JamSession {
  code: string;
  hostName: string;
  contextTitle: string;
  currentTrack: Track | null;
  isPlaying: boolean;
  currentTime: number;
  queue: Track[];
  participants: JamParticipant[];
  createdAt: string;
  updatedAt: string;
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
  | { type: 'spotify-artist'; spotifyId: string }
  | { type: 'spotify-album'; spotifyId: string }
  | { type: 'spotify-playlist'; spotifyId: string }
  | { type: 'spotify-chart'; chartId: string }
  | { type: 'likes' }
  | { type: 'lyrics' }
  | { type: 'profile' };
