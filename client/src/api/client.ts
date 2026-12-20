import type {
  AlbumDetailResponse,
  Artist,
  ArtistDetailResponse,
  DiscoverResult,
  HomeResponse,
  JamSession,
  Playlist,
  PlaylistDetailResponse,
  SearchResponse,
  SpotifyAlbumDetailResponse,
  SpotifyArtistDetailResponse,
  SpotifyHomeFeedResponse,
  SpotifyPlaylistDetailResponse,
  SpotifySearchResponse,
  SpotifyTrackItem,
  Track,
  User,
} from '../types/music';

function resolveApiBase(): string {
  const configured = (
    import.meta.env.VITE_API_BASE as string | undefined
  )?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    const { protocol, port, origin } = window.location;
    if (
      (protocol === 'http:' || protocol === 'https:') &&
      port !== '5173' &&
      origin &&
      origin !== 'null'
    ) {
      return origin;
    }
  }
  return 'http://localhost:4000';
}

export const API_BASE = resolveApiBase();
export const TOKEN_STORAGE_KEY = 'sonic_stream_token';

export function resolveMediaUrl(url: string | undefined | null): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  return `${API_BASE}${url.startsWith('/') ? '' : '/'}${url}`;
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors.
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export const api = {
  getHome: () => request<HomeResponse>('/api/home'),

  register: (
    username: string,
    password: string,
    displayName: string,
    favoriteGenres?: string[]
  ) =>
    request<{ token: string; user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username,
        password,
        display_name: displayName,
        favorite_genres: favoriteGenres || [],
      }),
    }),

  login: (username: string, password: string) =>
    request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  getMe: () => request<{ user: User }>('/api/auth/me'),

  updateProfile: (payload: {
    display_name: string;
    bio: string;
    accent_color: string;
    avatar_url?: string;
    favorite_genres?: string[] | string;
  }) =>
    request<{ user: User }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  uploadAvatar: (file: File) => {
    const formData = new FormData();
    formData.append('avatar', file);
    return request<{ user: User }>('/api/profile/avatar', {
      method: 'POST',
      body: formData,
    });
  },

  getPlaylist: (id: number) => request<PlaylistDetailResponse>(`/api/playlists/${id}`),

  createPlaylist: (title: string, description: string) =>
    request<{ playlist: Playlist }>('/api/playlists', {
      method: 'POST',
      body: JSON.stringify({ title, description }),
    }),

  updatePlaylist: (
    id: number,
    title: string,
    description: string,
    extra?: { is_public?: boolean; folder_name?: string }
  ) =>
    request<{ playlist: Playlist }>(`/api/playlists/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ title, description, ...extra }),
    }),

  deletePlaylist: (id: number) =>
    request<{ deleted: boolean }>(`/api/playlists/${id}`, {
      method: 'DELETE',
    }),

  getArtist: (id: number) => request<ArtistDetailResponse>(`/api/artists/${id}`),

  resolveArtist: (name: string) =>
    request<{ type: 'artist' | 'spotify-artist'; id?: number; spotifyId?: string }>(
      `/api/artists/resolve?name=${encodeURIComponent(name)}`
    ),

  getPlaylists: () => request<{ playlists: Playlist[] }>('/api/playlists'),

  getAlbum: (id: number) => request<AlbumDetailResponse>(`/api/albums/${id}`),

  getLikes: () => request<{ tracks: Track[] }>('/api/likes'),

  toggleLike: (trackId: number) =>
    request<{ liked: boolean }>(`/api/likes/${trackId}`, {
      method: 'POST',
    }),

  search: (query: string) =>
    request<SearchResponse>(`/api/search?q=${encodeURIComponent(query)}`),

  uploadTrack: (formData: FormData) =>
    request<{ track: Track }>('/api/tracks/upload', {
      method: 'POST',
      body: formData,
    }),

  addTrackToPlaylist: (playlistId: number, trackId: number) =>
    request<{ added: boolean; duplicate?: boolean; message?: string }>(
      `/api/playlists/${playlistId}/tracks`,
      {
        method: 'POST',
        body: JSON.stringify({ track_id: trackId }),
      }
    ),

  removeTrackFromPlaylist: (playlistId: number, trackId: number) =>
    request<{ removed: boolean }>(`/api/playlists/${playlistId}/tracks/${trackId}`, {
      method: 'DELETE',
    }),

  getDownloadUrl: (trackId: number) => `${API_BASE}/api/tracks/${trackId}/download`,

  getTrackLyrics: (trackId: number) =>
    request<{ lyrics: string }>(`/api/tracks/${trackId}/lyrics`),

  upgradeTrackFull: (trackId: number) =>
    request<{ track: Track; upgraded: boolean }>(`/api/tracks/${trackId}/upgrade-full`, {
      method: 'POST',
    }),

  fetchTrackVideo: (
    trackId: number,
    quality: '360' | '480' | '720' | '1080' = '720',
    force = false
  ) =>
    request<{ video_url: string; quality?: string; cached: boolean }>(
      `/api/tracks/${trackId}/fetch-video`,
      {
        method: 'POST',
        body: JSON.stringify({ quality, force }),
      }
    ),

  spotifySearch: (query: string, limit = 8) =>
    request<SpotifySearchResponse>(
      `/api/spotify/search?q=${encodeURIComponent(query)}&limit=${limit}`
    ),

  getSpotifyArtist: (spotifyId: string) =>
    request<SpotifyArtistDetailResponse>(
      `/api/spotify/artists/${encodeURIComponent(spotifyId)}`
    ),

  getSpotifyAlbum: (spotifyId: string) =>
    request<SpotifyAlbumDetailResponse>(
      `/api/spotify/albums/${encodeURIComponent(spotifyId)}`
    ),

  getSpotifyPlaylist: (spotifyId: string) =>
    request<SpotifyPlaylistDetailResponse>(
      `/api/spotify/playlists/${encodeURIComponent(spotifyId)}`
    ),

  getChartPlaylist: (chartId: string) =>
    request<SpotifyPlaylistDetailResponse>(
      `/api/spotify/charts/${encodeURIComponent(chartId)}`
    ),

  playSpotifyTrack: (item: SpotifyTrackItem & { album_id?: number }) =>
    request<{ track: Track; cached: boolean }>('/api/spotify/play', {
      method: 'POST',
      body: JSON.stringify(item),
    }),

  ensureSpotifyTrack: (item: SpotifyTrackItem) =>
    request<{ track: Track }>('/api/spotify/ensure-track', {
      method: 'POST',
      body: JSON.stringify(item),
    }),

  getSpotifyRecommendations: (seedQuery: string, excludeTitles: string[] = [], limit = 6) =>
    request<{ tracks: SpotifyTrackItem[] }>(
      `/api/spotify/recommendations?q=${encodeURIComponent(
        seedQuery
      )}&exclude=${encodeURIComponent(excludeTitles.join('||'))}&limit=${limit}`
    ),

  getSpotifyHomeFeed: (genres?: string) =>
    request<SpotifyHomeFeedResponse>(
      `/api/spotify/home-feed${genres ? `?genres=${encodeURIComponent(genres)}` : ''}`
    ),

  createJam: (payload: {
    hostName?: string;
    contextTitle?: string;
    currentTrack?: Track | null;
    isPlaying?: boolean;
    currentTime?: number;
    queue?: Track[];
  }) =>
    request<{ session: JamSession }>('/api/jam/create', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getJam: (code: string, joinName?: string) =>
    request<{ session: JamSession }>(
      `/api/jam/${encodeURIComponent(code)}${
        joinName ? `?joinName=${encodeURIComponent(joinName)}` : ''
      }`
    ),

  syncJam: (
    code: string,
    payload: {
      currentTrack?: Track | null;
      isPlaying?: boolean;
      currentTime?: number;
      queue?: Track[];
      participantName?: string;
      leave?: boolean;
    }
  ) =>
    request<{ session: JamSession }>(`/api/jam/${encodeURIComponent(code)}/sync`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  recordHistory: (trackId: number) =>
    request<{ recorded: boolean }>(`/api/history/${trackId}`, {
      method: 'POST',
    }),

  getStats: () =>
    request<{ recentlyPlayed: Track[]; topTracks?: Track[]; topArtists?: Artist[] }>(
      '/api/stats'
    ),

  discoverSearch: (query: string, limit = 15) =>
    request<{ results: DiscoverResult[] }>(
      `/api/discover/search?q=${encodeURIComponent(query)}&limit=${limit}`
    ),

  discoverImport: (item: {
    videoId: string;
    title: string;
    artist: string;
    duration_sec: number;
    thumbnail: string;
  }) =>
    request<{ track: Track; cached: boolean }>('/api/discover/import', {
      method: 'POST',
      body: JSON.stringify(item),
    }),
};
